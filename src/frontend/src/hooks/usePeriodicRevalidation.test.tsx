import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { useEffect, useRef } from 'react';
import { usePeriodicRevalidation, REVALIDATION_INTERVAL_MS } from './usePeriodicRevalidation';

function TestComponent({ callback, enabled = true, intervalMs = REVALIDATION_INTERVAL_MS }: { callback: () => void; enabled?: boolean; intervalMs?: number }) {
  const callbackRef = useRef(callback);
  useEffect(() => { callbackRef.current = callback; }, [callback]);
  usePeriodicRevalidation(() => callbackRef.current(), enabled, intervalMs);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  Object.defineProperty(document, 'hidden', { value: false, configurable: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('usePeriodicRevalidation (segurança de atualização assíncrona)', () => {
  it('cancela a consulta anterior quando o contexto do callback muda', async () => {
    let liberar = () => {};
    const anterior = vi.fn((_signal: AbortSignal) => new Promise<void>((resolve) => { liberar = resolve; }));
    const atual = vi.fn(async (_signal: AbortSignal) => {});
    function Probe({ callback }: { callback: (signal: AbortSignal) => Promise<void> }) {
      usePeriodicRevalidation(callback, true, 1000);
      return null;
    }
    const view = render(<Probe callback={anterior} />);
    await act(async () => { vi.advanceTimersByTime(1000); });
    const signal = anterior.mock.calls[0][0];
    view.rerender(<Probe callback={atual} />);
    expect(signal.aborted).toBe(true);
    await act(async () => liberar());
    expect(atual).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(atual).toHaveBeenCalledOnce();
  });

  it('não chama o callback enquanto a aba está oculta', () => {
    const callback = vi.fn();
    render(<TestComponent callback={callback} />);

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    vi.advanceTimersByTime(REVALIDATION_INTERVAL_MS);
    expect(callback).not.toHaveBeenCalled();
  });

  it('retomada chama o callback após a aba ficar visível novamente', async () => {
    const callback = vi.fn();
    render(<TestComponent callback={callback} />);

    vi.advanceTimersByTime(REVALIDATION_INTERVAL_MS);
    await act(async () => {});
    expect(callback).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    await act(async () => { fireEvent(document, new Event('visibilitychange')); });
    vi.advanceTimersByTime(REVALIDATION_INTERVAL_MS);
    await act(async () => {});
    expect(callback).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    await act(async () => { fireEvent(document, new Event('visibilitychange')); });
    await act(async () => {});
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('não sobrepõe requisições enquanto uma está em andamento', async () => {
    let liberar: () => void = () => {};
    const callback = vi.fn(() => new Promise<void>((resolve) => { liberar = resolve; }));
    render(<TestComponent callback={callback} intervalMs={1000} />);

    vi.advanceTimersByTime(1000);
    expect(callback).toHaveBeenCalledTimes(1);

    // O intervalo se esgota enquanto a requisição ainda está em voo: não deve disparar novamente.
    vi.advanceTimersByTime(1000);
    expect(callback).toHaveBeenCalledTimes(1);

    await act(async () => liberar());
    // Após concluir, o próximo intervalo dispara normalmente.
    vi.advanceTimersByTime(1000);
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('não chama o callback após desmontagem, mesmo com timers pendentes', () => {
    const callback = vi.fn();
    const { unmount } = render(<TestComponent callback={callback} />);

    vi.advanceTimersByTime(REVALIDATION_INTERVAL_MS);
    expect(callback).toHaveBeenCalledTimes(1);

    unmount();

    vi.advanceTimersByTime(REVALIDATION_INTERVAL_MS);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('invalida requisições em voo quando o componente desmonta', async () => {
    let liberar: () => void = () => {};
    const callback = vi.fn(() => new Promise<void>((resolve) => { liberar = resolve; }));
    const { unmount } = render(<TestComponent callback={callback} intervalMs={1000} />);

    vi.advanceTimersByTime(1000);
    expect(callback).toHaveBeenCalledTimes(1);

    // Desmonta enquanto a requisição está em voo.
    unmount();

    // Mesmo ao liberar a promise antiga, nenhum efeito colateral deve ocorrer.
    await act(async () => liberar());
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
