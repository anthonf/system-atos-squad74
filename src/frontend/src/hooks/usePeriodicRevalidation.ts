import { useEffect, useRef } from 'react';

export const REVALIDATION_INTERVAL_MS = 60_000;

/**
 * Revalida dados oficiais enquanto a tela está visível, sem sobrepor requisições.
 *
 * Segurança contra estado obsoleto:
 *  - `disposed` é definido no desmontamento e invalida qualquer nova execução.
 *  - `requestId` é incrementado toda vez que o efeito é reconfigurado (troca de
 *    rota/sessão/desmontamento). Uma invocação de timer capturada antes da troca
 *    é ignorada ao detectar que `requestId` mudou, impedindo que um callback
 *    antigo rode após a tela ter sido desmontada ou o contexto ter mudado.
 *  - `running` impede sobreposição de requisições quando o intervalo é menor que
 *    o tempo de resposta da API.
 *
 * O timer e o listener de visibilidade são sempre removidos no cleanup.
 */
export function usePeriodicRevalidation(
  callback: (signal: AbortSignal) => void | Promise<void>,
  enabled = true,
  intervalMs = REVALIDATION_INTERVAL_MS,
) {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    let running = false;
    let disposed = false;
    let requestId = 0;
    let controller: AbortController | undefined;

    const pararTimer = () => {
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    };

    const revalidar = async () => {
      if (disposed || running || document.visibilityState === 'hidden') return;
      const meuId = ++requestId;
      if (disposed || meuId !== requestId) return;
      running = true;
      controller = new AbortController();
      try {
        if (disposed || meuId !== requestId) return;
        await callbackRef.current(controller.signal);
      } catch {
        // A tela que revalida já trata e apresenta os próprios erros.
      } finally {
        if (meuId === requestId) running = false;
      }
    };

    const iniciarTimer = () => {
      if (timer === undefined) timer = setInterval(() => void revalidar(), intervalMs);
    };

    const aoTrocarVisibilidade = () => {
      if (document.visibilityState === 'hidden') {
        pararTimer();
        return;
      }
      void revalidar();
      iniciarTimer();
    };

    iniciarTimer();
    document.addEventListener('visibilitychange', aoTrocarVisibilidade);
    return () => {
      disposed = true;
      requestId++; // invalida qualquer invocação de timer ainda em voo
      controller?.abort();
      pararTimer();
      document.removeEventListener('visibilitychange', aoTrocarVisibilidade);
    };
  }, [enabled, intervalMs, callback]);
}
