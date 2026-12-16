import { BUILD_ID } from './version';

const devServer = import.meta.env.DEV && !import.meta.env.TEST;
export type UpdatePhase = 'starting' | 'ready' | 'checking' | 'available' | 'updating' | 'failed' | 'unsupported';
export interface UpdateState { target?: string; phase: UpdatePhase; lastChecked: number | null; message: string }

export interface RegisterOptions {
  immediate?: boolean;
  onNeedRefresh?: () => void;
  onRegisteredSW?: (url: string | undefined, registration: ServiceWorkerRegistration | undefined) => void;
  onRegisterError?: (error: unknown) => void;
}
export type RegisterFn = (options: RegisterOptions) => (reloadPage?: boolean) => Promise<void>;

/** Minimum gap between automatic update checks (pwa:sw-install-integrity rule 3). */
export const AUTO_CHECK_INTERVAL_MS = 10 * 60 * 1000;

/** Explicit, user-controlled Service Worker update lifecycle. Nothing activates without `apply()`. */
export const ACTIVATION_TIMEOUT_MS = 15_000;

export function createUpdateController(register: RegisterFn, now: () => number = Date.now, reload: () => void = () => window.location.reload()) {
  let state: UpdateState = { phase: 'starting', lastChecked: null, message: 'Starting…' };
  let registration: ServiceWorkerRegistration | undefined;
  let activate: ((reload?: boolean) => Promise<void>) | undefined;
  let started = false;
  let pendingCheck = false;
  let checking = false;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<UpdateState>) => { state = { ...state, ...patch }; listeners.forEach(l => l()); };
  const waiting = () => state.phase === 'available' || state.phase === 'updating';

  const markAvailable = () => {
    if (state.phase === 'updating') return;
    set({ phase: 'available', message: 'A new version is ready to install.' });
    // Ask the actual installed candidate. The server may already have moved to another release.
    const worker = registration?.waiting;
    if (!worker?.postMessage || typeof MessageChannel === 'undefined') return;
    const channel = new MessageChannel();
    const timeout = setTimeout(() => channel.port1.close(), 3000);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timeout);
      channel.port1.close();
      if (worker === registration?.waiting && waiting() && typeof data?.version === 'string' && /^\d+\.\d+\.\d+$/.test(data.version)) {
        set({ target: data.version });
      }
    };
    try { worker.postMessage({ type: 'GET_VERSION' }, [channel.port2]); }
    catch { clearTimeout(timeout); channel.port1.close(); }
  };

  function start() {
    if (started) return;
    started = true;
    // Vite handles source changes live and does not install a service worker.
    if (devServer) {
      set({ phase: 'ready', message: 'Development server · Live reload enabled.' });
      return;
    }
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) { set({ phase: 'unsupported', message: 'Updates are not supported in this browser.' }); return; }
    activate = register({
      immediate: true,
      onNeedRefresh: markAvailable,
      onRegisteredSW: (_url, reg) => {
        registration = reg;
        if (!waiting()) set({ phase: 'ready', message: 'You are on the latest known version.' });
        if (reg?.waiting) markAvailable();
        if (pendingCheck) { pendingCheck = false; void check({ silent: true }); }
        else queueMicrotask(() => { if (state.phase === 'ready' && !checking && (state.lastChecked === null || now() - state.lastChecked >= AUTO_CHECK_INTERVAL_MS)) void check({ silent: true }); });
      },
      onRegisterError: e => set({ phase: 'failed', message: `Service worker registration failed: ${String((e as Error)?.message ?? e)}` }),
    });
    if (typeof document !== 'undefined') {
      const autoCheck = () => {
        if (document.visibilityState === 'visible' && !waiting() && (state.lastChecked === null || now() - state.lastChecked >= AUTO_CHECK_INTERVAL_MS)) void check({ silent: true });
      };
      document.addEventListener('visibilitychange', autoCheck);
      window.addEventListener('online', autoCheck);
      window.setInterval(autoCheck, AUTO_CHECK_INTERVAL_MS);
    }
  }

  async function check({ silent = false }: { silent?: boolean } = {}) {
    if (checking || state.phase === 'checking' || state.phase === 'updating') return;
    if (state.phase === 'unsupported') return;
    if (!registration && !devServer) { if (silent) pendingCheck = true; else set({ phase: 'failed', message: 'The service worker is not registered yet. Reload the page and try again.' }); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { if (!silent) set({ phase: 'failed', message: 'You are offline. Connect to the internet to check for updates.' }); return; }
    const previous = state;
    checking = true;
    if (!silent) set({ phase: 'checking', message: 'Checking for updates…' });
    try {
      if (!registration) {
        const result = await fetch(import.meta.env.BASE_URL + 'build-info.json', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (!result.ok) throw new Error('Development server unavailable');
        const info = await result.json();
        if (!info.build || !info.version) throw new Error('Missing build identity');
        if (info.build === BUILD_ID) set({ phase: 'ready', lastChecked: now(), message: 'Development build is up to date.' });
        else set({ phase: 'available', target: info.version, lastChecked: now(), message: 'Development server restarted.' });
        return;
      }
      await registration.update();
      const installing = registration.installing;
      if (installing) {
        set({ phase: 'checking', message: 'Downloading the update…' });
        // Keep the ES2022 runtime baseline (Promise.withResolvers requires newer browsers).
        await new Promise<void>(resolve => {
          const settled = () => { if (installing.state === 'installed' || installing.state === 'redundant' || installing.state === 'activated') { installing.removeEventListener('statechange', settled); resolve(); } };
          installing.addEventListener('statechange', settled); settled();
        });
      }
      if (installing?.state === 'redundant' && !registration.waiting) throw new Error('Update download failed');
      if (registration.waiting || state.phase === 'available') markAvailable();
      else set({ phase: 'ready', target: undefined, lastChecked: now(), message: 'You are on the latest version.' });
      set({ lastChecked: now() });
    } catch (e) {
      if (silent) set({ phase: previous.phase === 'checking' ? 'ready' : previous.phase, message: previous.message });
      else set({ phase: 'failed', message: `Could not check for updates: ${String((e as Error)?.message ?? e)}` });
    } finally { checking = false; }
  }

  async function apply() {
    if (state.phase === 'updating') return;
    if (devServer && state.phase === 'available') {
      set({ phase: 'updating', message: 'Reloading development build…' });
      reload();
      return;
    }
    if (!activate) return;
    set({ phase: 'updating', message: 'Installing the latest version…' });
    // Reload exactly once, only after the new worker has taken control.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controlled = new Promise<void>((resolve, reject) => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
      timer = setTimeout(() => reject(new Error('the new version did not activate in time')), ACTIVATION_TIMEOUT_MS);
    });
    try {
      await activate(false); // asks the waiting worker to take over; we own the reload
      await controlled;
      clearTimeout(timer);
      reload();
    } catch (e) {
      clearTimeout(timer);
      set({ phase: 'failed', message: `Update failed: ${String((e as Error)?.message ?? e)}` });
    }
  }

  return {
    start, check, apply,
    getState: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
