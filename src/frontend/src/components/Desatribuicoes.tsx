import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, Paper, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { decidirDesatribuicao, listarDesatribuicoes, solicitarDesatribuicao, type DesatribuicaoDto } from '../api';
import { usePeriodicRevalidation } from '../hooks/usePeriodicRevalidation';
import { notifyApiError } from '../notify';
import { formatDateTime, parseApiDate } from '../dates';
import type { Session } from '../types';

export default function Desatribuicoes({ session, codigo, podeSolicitar = false }: { session: Session; codigo?: string; podeSolicitar?: boolean }) {
  const { t } = useTranslation();
  const [itens, setItens] = useState<DesatribuicaoDto[]>([]);
  const [justificativa, setJustificativa] = useState('');
  const [form, setForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState(false);
  const gestor = session.role === 'admin' || session.role === 'supervisor';
  const carregar = useCallback(async (signal?: AbortSignal) => {
    try {
      const dados = await listarDesatribuicoes(codigo, signal);
      if (!signal?.aborted) { setItens(dados); setErro(false); }
    } catch { if (!signal?.aborted) setErro(true); }
  }, [codigo]);
  useEffect(() => { const c = new AbortController(); void carregar(c.signal); return () => c.abort(); }, [carregar]);
  usePeriodicRevalidation(carregar, true);
  const executar = async (acao: () => Promise<unknown>) => {
    setBusy(true);
    try { await acao(); setForm(false); setJustificativa(''); await carregar(); }
    catch (e) { notifyApiError(e, t('detail.actionError')); await carregar(); }
    finally { setBusy(false); }
  };
  return <Paper variant="outlined" sx={{ p: 2, my: 2 }}>
    <Stack spacing={2}>
      <Typography variant="h2">{t('unassign.title')}</Typography>
      {erro && <Alert severity="error" action={<Button onClick={() => void carregar()}>{t('common.tryAgain')}</Button>}>{t('detail.loadError')}</Alert>}
      {podeSolicitar && !form && !erro && !itens.some(p => p.estado === 'Pendente') && <Button disabled={busy} onClick={() => setForm(true)}>{t('unassign.request')}</Button>}
      {form && codigo && <Stack component="form" spacing={1} onSubmit={e => { e.preventDefault(); if (justificativa.trim()) void executar(() => solicitarDesatribuicao(codigo, justificativa.trim())); }}>
        <TextField label={t('unassign.reason')} required multiline minRows={3} inputProps={{ maxLength: 2000 }} value={justificativa} onChange={e => setJustificativa(e.target.value)} disabled={busy} />
        <Button type="submit" disabled={busy || !justificativa.trim()}>{t('unassign.request')}</Button>
        <Button disabled={busy} onClick={() => setForm(false)}>{t('common.cancel')}</Button>
      </Stack>}
      {!itens.length && !erro && <Typography color="text.secondary">{t('unassign.empty')}</Typography>}
      {itens.map(p => <Box key={p.id} sx={{ borderTop: 1, borderColor: 'divider', pt: 1 }}>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
          <Typography fontWeight={600}>{p.codigoPublico}</Typography><Chip size="small" label={t(`unassign.${p.estado}`)} />
        </Stack>
        <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', my: 1 }}>{p.justificativa}</Typography>
        <Typography variant="caption">{t('unassign.audit', { requester: p.solicitanteNome ?? p.solicitanteId, date: formatDateTime(parseApiDate(p.criadoEm)) })}</Typography>
        {p.decididoEm && <Typography variant="caption" display="block">{t('unassign.decision', { decider: p.decisorNome ?? p.decisorId, date: formatDateTime(parseApiDate(p.decididoEm)) })}</Typography>}
        {gestor && p.estado === 'Pendente' && <Stack direction="row" spacing={1}>
          <Button disabled={busy} onClick={() => void executar(() => decidirDesatribuicao(p.id, true))}>{t('unassign.accept')}</Button>
          <Button disabled={busy} onClick={() => void executar(() => decidirDesatribuicao(p.id, false))}>{t('unassign.reject')}</Button>
        </Stack>}
      </Box>)}
    </Stack>
  </Paper>;
}
