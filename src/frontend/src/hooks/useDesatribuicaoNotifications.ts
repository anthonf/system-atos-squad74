import { useCallback, useEffect, useState } from 'react';
import { listarNotificacoesDesatribuicao, lerNotificacaoDesatribuicao, type NotificacaoDesatribuicaoDto } from '../api';
import { usePeriodicRevalidation } from './usePeriodicRevalidation';
import { notifyApiError } from '../notify';
import { useTranslation } from 'react-i18next';
export function useDesatribuicaoNotifications() {
  const { t } = useTranslation();
  const [itens, setItens] = useState<NotificacaoDesatribuicaoDto[]>([]);
  const [erro, setErro] = useState(false);
  const carregar = useCallback(async (signal?: AbortSignal) => {
    try { const dados = await listarNotificacoesDesatribuicao(signal); if (!signal?.aborted) { setItens(dados); setErro(false); } }
    catch { if (!signal?.aborted) setErro(true); }
  }, []);
  useEffect(() => { const c = new AbortController(); void carregar(c.signal); return () => c.abort(); }, [carregar]);
  usePeriodicRevalidation(carregar, true);
  const ler = async (id: string) => {
    try { await lerNotificacaoDesatribuicao(id); await carregar(); return true; }
    catch(e) { notifyApiError(e, t('detail.actionError')); return false; }
  };
  return { itens, erro, ler, carregar };
}
