// Estado do <ColumnSelector />: colunas visíveis, persistidas por tela no localStorage ("atos:columns:<tela>").
import { useCallback, useState } from 'react';

const storageKey = (screenId: string) => `atos:columns:${screenId}`;

function readStored(screenId: string, allowed: string[]): string[] | null {
  try {
    const raw = window.localStorage.getItem(storageKey(screenId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const ids = parsed.filter((x): x is string => typeof x === 'string' && allowed.includes(x));
    return ids.length > 0 ? ids : null;
  } catch {
    return null; // localStorage indisponível ou JSON inválido
  }
}

/**
 * Colunas visíveis de uma tela. `requiredIds` nunca podem ser ocultadas; `defaultIds` é o padrão
 * (ou todas, se omitido). O que o usuário escolher fica salvo para a próxima visita.
 */
export function useColumnPreferences(screenId: string, allIds: string[], requiredIds: string[] = [], defaultIds?: string[]) {
  const defaults = defaultIds ?? allIds;
  const normalize = useCallback(
    (ids: string[]) => allIds.filter((id) => ids.includes(id) || requiredIds.includes(id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allIds.join('|'), requiredIds.join('|')],
  );
  const [visible, setVisibleState] = useState<string[]>(() => normalize(readStored(screenId, allIds) ?? defaults));

  const persist = useCallback((ids: string[]) => {
    const next = normalize(ids);
    setVisibleState(next);
    try { window.localStorage.setItem(storageKey(screenId), JSON.stringify(next)); } catch { /* ignora */ }
  }, [normalize, screenId]);

  const reset = useCallback(() => {
    setVisibleState(normalize(defaults));
    try { window.localStorage.removeItem(storageKey(screenId)); } catch { /* ignora */ }
  }, [normalize, defaults, screenId]);

  return { visible, setVisible: persist, reset };
}

/** Abertura/fechamento do painel do seletor. */
export function useColumnSelectorPanel() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return { anchor, open: Boolean(anchor), openPanel: (el: HTMLElement) => setAnchor(el), closePanel: () => setAnchor(null) };
}
