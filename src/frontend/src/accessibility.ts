import { useEffect, useState } from 'react';

const KEY = 'atos.accessibility';
const defaults = { contrast: false, size: 100 };

function initial() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (typeof value?.contrast === 'boolean' && Number.isInteger(value?.size) && value.size >= 100 && value.size <= 150 && value.size % 10 === 0) return value as typeof defaults;
  } catch { /* Preferências inválidas ou armazenamento indisponível. */ }
  return defaults;
}

export function useAccessibility() {
  const [settings, setSettings] = useState(initial);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* Armazenamento indisponível. */ }
  }, [settings]);
  return {
    ...settings,
    toggleContrast: () => setSettings(s => ({ ...s, contrast: !s.contrast })),
    increase: () => setSettings(s => ({ ...s, size: Math.min(150, s.size + 10) })),
    decrease: () => setSettings(s => ({ ...s, size: Math.max(100, s.size - 10) })),
    reset: () => setSettings(defaults),
  };
}
export type AccessibilitySettings = ReturnType<typeof useAccessibility>;
