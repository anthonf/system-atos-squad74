import { afterEach, expect, it, vi } from 'vitest';
import { send } from './http';

afterEach(() => vi.unstubAllGlobals());

it('preserva o cancelamento HTTP como AbortError', async () => {
  const aborted = new DOMException('Cancelado', 'AbortError');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(aborted));
  await expect(send('/api/chamados', { signal: AbortSignal.abort() })).rejects.toBe(aborted);
});

it('mantem falha de rede como ApiError', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Rede indisponivel')));
  await expect(send('/api/chamados', {})).rejects.toMatchObject({ name: 'ApiError', status: 0 });
});
