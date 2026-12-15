import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

const accents = ['blue', 'teal', 'violet'] as const;
type Accent = typeof accents[number];
interface Display {
  zh: boolean;
  accent: Accent;
}
const defaults: Display = { zh: false, accent: 'blue' };
const key = 'idp-studio.display';
function load(): Display {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || '{}');
    return { zh: stored.zh === true, accent: accents.includes(stored.accent) ? stored.accent : 'blue' };
  } catch { return defaults; }
}
const Context = createContext({ ...defaults, update: (_change: Partial<Display>) => {} });
export function DisplayProvider({ children }: { children: ReactNode }) {
  const [display, set] = useState(load);
  useLayoutEffect(() => {
    document.documentElement.lang = display.zh ? 'zh-Hans' : 'en';
    document.documentElement.dataset.accent = display.accent;
    try { localStorage.setItem(key, JSON.stringify(display)); } catch { /* Session only. */ }
  }, [display]);
  return <Context.Provider value={{ ...display, update: change => set(prev => ({ ...prev, ...change })) }}>{children}</Context.Provider>;
}

export function useLocale() {
  const { zh, accent, update } = useContext(Context);
  return { zh, accent, update, resetDisplay: () => update(defaults),
    t: (english: string, chinese: string) => zh ? chinese : english,
    dateLocale: zh ? 'zh-CN' : undefined,
  };
}
