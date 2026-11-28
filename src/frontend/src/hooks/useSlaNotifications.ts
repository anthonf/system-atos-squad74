import { useCallback, useEffect, useRef, useState } from 'react';
import { listarNotificacoesSla, marcarNotificacaoSlaLida, marcarTodasNotificacoesSlaLidas, type PaginaNotificacoesSlaDto } from '../api';
import { getAuthEpoch, getTokenVersion } from '../auth';
import { usePeriodicRevalidation } from './usePeriodicRevalidation';

/** Instancia por usuario/papel; sequencia, abort e epoch impedem respostas de sessoes anteriores. */
export function useSlaNotifications() {
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<PaginaNotificacoesSlaDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const seq = useRef(0);
  const montado = useRef(false);
  const mutacao = useRef<AbortController | null>(null);

  const carregar = useCallback(async (signal?: AbortSignal) => {
    if (mutacao.current) return;
    const pedido = ++seq.current;
    const epoch = getAuthEpoch(); const versao = getTokenVersion();
    const atual = () => montado.current && !signal?.aborted && pedido === seq.current
      && epoch === getAuthEpoch() && versao === getTokenVersion();
    setLoading(true);
    try {
      const resultado = await listarNotificacoesSla(pagina, { signal });
      if (atual()) { setDados(resultado); setErro(false); }
    } catch {
      if (atual()) setErro(true);
    } finally {
      if (montado.current && !signal?.aborted && pedido === seq.current && epoch === getAuthEpoch()) setLoading(false);
    }
  }, [pagina]);

  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; seq.current++; mutacao.current?.abort(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void carregar(controller.signal);
    return () => { controller.abort(); seq.current++; };
  }, [carregar]);
  const revalidar = useCallback((signal: AbortSignal) => carregar(signal), [carregar]);
  usePeriodicRevalidation(revalidar);

  const marcar = async (id?: string): Promise<boolean> => {
    if (mutacao.current) return false;
    const controller = new AbortController();
    mutacao.current = controller;
    seq.current++; // invalida polling iniciado antes da leitura persistida
    const epoch = getAuthEpoch(); const versao = getTokenVersion();
    const atual = () => montado.current && !controller.signal.aborted
      && epoch === getAuthEpoch() && versao === getTokenVersion();
    setOcupado(true);
    let confirmada = false;
    try {
      if (id) await marcarNotificacaoSlaLida(id, { signal: controller.signal });
      else await marcarTodasNotificacoesSlaLidas({ signal: controller.signal });
      if (!atual()) return false;
      confirmada = true;
      setDados(prev => {
        if (!prev) return prev;
        const lidas = prev.itens.filter(n => !n.lidaEm && (!id || n.id === id)).length;
        return { ...prev, naoLidas: id ? Math.max(0, prev.naoLidas - lidas) : 0,
          itens: prev.itens.map(n => !id || n.id === id ? { ...n, lidaEm: n.lidaEm ?? new Date().toISOString() } : n) };
      });
      setErro(false);
      return true;
    } catch {
      if (atual()) setErro(true);
      return false;
    } finally {
      mutacao.current = null;
      if (montado.current && !controller.signal.aborted && epoch === getAuthEpoch()) {
        setOcupado(false); setLoading(false);
        if (confirmada || versao !== getTokenVersion()) void carregar();
      }
    }
  };
  return { dados, pagina, setPagina, loading, erro, ocupado, recarregar: carregar, marcar };
}
