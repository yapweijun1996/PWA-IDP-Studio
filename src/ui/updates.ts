import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { createUpdateController } from './updateController';

// The controller owns the single reload. Leave the overlay on screen through fast cached activations.
export const updates = createUpdateController(
  options => registerSW({ ...options, onNeedReload() {} }),
  Date.now, () => window.setTimeout(() => window.location.reload(), 500),
);
export const useUpdateState = () => useSyncExternalStore(updates.subscribe, updates.getState);
