import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { listarConfiguracoesSla, listarEspecialidadesAgente, salvarEspecialidadesAgente, type ConfiguracaoSlaDto, type FuncionarioListaDto } from '../../api';

export default function EspecialidadesDialog({ agente, close }: { agente: FuncionarioListaDto; close: () => void }) {
  const { t } = useTranslation();
  const [rules, setRules] = useState<ConfiguracaoSlaDto[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoaded(false); setError('');
    Promise.all([listarConfiguracoesSla(controller.signal), listarEspecialidadesAgente(agente.id, controller.signal)])
      .then(([data, ids]) => { if (!controller.signal.aborted) { setRules(data); setSelected(ids); setLoaded(true); } })
      .catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : t('api.generic')); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [agente.id, retry, t]);
  const save = async () => {
    setSaving(true); setError('');
    try { await salvarEspecialidadesAgente(agente.id, selected); toast.success(t('specialties.success')); close(); }
    catch (e) { setConfirm(false); setError(e instanceof Error ? e.message : t('api.generic')); setSaving(false); }
  };
  return <>
    <Dialog open onClose={() => { if (!saving && !confirm) close(); }} fullWidth maxWidth="sm">
      <DialogTitle>{t('specialties.title', { name: agente.nome })}</DialogTitle>
      <DialogContent>
        {loading ? <CircularProgress aria-label={t('common.loading')} /> : <Stack spacing={1}>
          {error && <Alert severity="error" action={!loaded ? <Button onClick={() => setRetry(n => n + 1)}>{t('common.tryAgain')}</Button> : undefined}>{error}</Alert>}
          {loaded && rules.length === 0 && <Typography>{t('specialties.empty')}</Typography>}
          {rules.map(rule => <FormControlLabel key={rule.id} control={<Checkbox checked={selected.includes(rule.id)} disabled={saving} onChange={e => setSelected(ids => e.target.checked ? [...ids, rule.id] : ids.filter(id => id !== rule.id))} />} label={`${rule.produto} — ${rule.categoria} — ${t(`slaAdmin.${rule.prioridade}`)}${rule.ativo ? '' : ` (${t('slaAdmin.inactive')})`}`} />)}
        </Stack>}
      </DialogContent>
      <DialogActions><Button disabled={saving} onClick={close}>{t('specialties.cancel')}</Button><Button variant="contained" disabled={loading || saving || !loaded} onClick={() => setConfirm(true)}>{t('specialties.save')}</Button></DialogActions>
    </Dialog>
    <Dialog open={confirm} onClose={() => { if (!saving) setConfirm(false); }}>
      <DialogTitle>{t('specialties.confirmTitle')}</DialogTitle>
      <DialogContent>{t('specialties.confirmText', { count: selected.length })}</DialogContent>
      <DialogActions><Button disabled={saving} onClick={() => setConfirm(false)}>{t('specialties.cancel')}</Button><Button disabled={saving} onClick={() => void save()}>{saving ? t('specialties.saving') : t('specialties.confirm')}</Button></DialogActions>
    </Dialog>
  </>;
}
