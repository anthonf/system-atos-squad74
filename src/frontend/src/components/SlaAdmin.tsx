import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { listarConfiguracoesSla, salvarConfiguracaoSla, type ConfiguracaoSlaDto, type SalvarConfiguracaoSlaInput } from '../api';

const priorities = ['Baixa', 'Media', 'Alta', 'Urgente'] as const;
const blank = (): SalvarConfiguracaoSlaInput => ({ produto: '', categoria: '', prioridade: 'Media', tempoResposta: 60, tempoResolucao: 480, ativo: true });

export default function SlaAdmin() {
  const { t } = useTranslation();
  const [rules, setRules] = useState<ConfiguracaoSlaDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [filters, setFilters] = useState({ search: '', produto: '', categoria: '', prioridade: '', ativo: '' });
  const [editing, setEditing] = useState<ConfiguracaoSlaDto | null | undefined>();
  const [form, setForm] = useState(blank);
  const [invalid, setInvalid] = useState(false);
  const [formError, setFormError] = useState('');
  const [pending, setPending] = useState<{ id?: number; body: SalvarConfiguracaoSlaInput }>();
  const [saving, setSaving] = useState(false);
  const mutation = useRef<AbortController>();
  useEffect(() => () => mutation.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    listarConfiguracoesSla(controller.signal).then(data => { if (!controller.signal.aborted) setRules(data); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);
  const label = (key: string) => t(`slaAdmin.${key}`);
  const duration = (minutes: number) => minutes % 1440 === 0 ? t('slaAdmin.days', { value: minutes / 1440 })
    : minutes % 60 === 0 ? t('slaAdmin.hours', { value: minutes / 60 }) : t('slaAdmin.minutes', { value: minutes });
  const open = (rule: ConfiguracaoSlaDto | null) => { setEditing(rule); setForm(rule ? { ...rule } : blank()); setInvalid(false); setFormError(''); };
  const valid = form.produto.trim().length > 0 && form.produto.trim().length <= 100 && form.categoria.trim().length > 0 && form.categoria.trim().length <= 100
    && Number.isInteger(form.tempoResposta) && form.tempoResposta > 0 && form.tempoResposta <= 2147483647
    && Number.isInteger(form.tempoResolucao) && form.tempoResolucao >= form.tempoResposta && form.tempoResolucao <= 2147483647;
  const save = async () => {
    if (!pending || saving) return;
    const controller = new AbortController(); mutation.current = controller;
    setSaving(true); setFormError(''); setError('');
    try {
      const result = await salvarConfiguracaoSla(pending.id, pending.body, controller.signal);
      if (controller.signal.aborted) return;
      setRules(previous => [...previous.filter(r => r.id !== result.id), result]);
      setEditing(undefined); setPending(undefined); toast.success(label('success'));
    } catch (e) {
      if (!controller.signal.aborted) {
        const message = e instanceof Error ? e.message : t('api.generic');
        if (editing !== undefined) setFormError(message); else setError(message);
        setPending(undefined);
      }
    } finally { if (!controller.signal.aborted) setSaving(false); }
  };
  const visible = rules.filter(r => `${r.produto} ${r.categoria} ${label(r.prioridade)}`.toLocaleLowerCase().includes(filters.search.toLocaleLowerCase())
    && (!filters.produto || r.produto === filters.produto) && (!filters.categoria || r.categoria === filters.categoria)
    && (!filters.prioridade || r.prioridade === filters.prioridade) && (!filters.ativo || String(r.ativo) === filters.ativo));
  return <Stack spacing={3}>
    <Stack direction="row" justifyContent="space-between" gap={2} flexWrap="wrap">
      <Typography variant="h5" component="h1">{label('title')}</Typography>
      <Stack direction="row" spacing={1}>
        <Button disabled={loading || saving} onClick={() => setRetry(n => n + 1)}>{t('common.refresh')}</Button>
        <Button variant="contained" disabled={loading || saving || !!error} onClick={() => open(null)}>{label('create')}</Button>
      </Stack>
    </Stack>
    <Alert severity="info">{label('criteria')} {label('impact')}</Alert>
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} flexWrap="wrap" useFlexGap>
      <TextField label={label('search')} value={filters.search} onChange={e => setFilters({ ...filters, search: e.target.value })} />
      {(['produto', 'categoria', 'prioridade', 'ativo'] as const).map(key => <TextField key={key} select sx={{ minWidth: 150 }}
        label={label(({ produto: 'product', categoria: 'category', prioridade: 'priority', ativo: 'status' })[key])}
        value={filters[key]} onChange={e => setFilters({ ...filters, [key]: e.target.value })}>
        <MenuItem value="">{label('all')}</MenuItem>
        {(key === 'ativo' ? ['true', 'false'] : key === 'prioridade' ? [...priorities] : [...new Set(rules.map(r => r[key]))].sort()).map(value =>
          <MenuItem key={value} value={value}>{key === 'ativo' ? label(value === 'true' ? 'active' : 'inactive') : key === 'prioridade' ? label(value) : value}</MenuItem>)}
      </TextField>)}
    </Stack>
    {loading ? <Box role="status" aria-label={t('common.loading')}><CircularProgress /></Box> : error ?
      <Alert severity="error" action={<Button onClick={() => setRetry(n => n + 1)}>{t('common.tryAgain')}</Button>}>{error}</Alert> :
      visible.length === 0 ? <Alert severity="info">{label('empty')}</Alert> :
        <TableContainer component={Paper}><Table aria-label={label('title')}>
          <TableHead><TableRow>{['product', 'category', 'priority', 'response', 'resolution', 'status', 'edit'].map(key => <TableCell key={key}>{label(key)}</TableCell>)}</TableRow></TableHead>
          <TableBody>{visible.map(rule => <TableRow key={rule.id}>
            <TableCell>{rule.produto}</TableCell><TableCell>{rule.categoria}</TableCell><TableCell>{label(rule.prioridade)}</TableCell>
            <TableCell>{duration(rule.tempoResposta)}</TableCell><TableCell>{duration(rule.tempoResolucao)}</TableCell>
            <TableCell><Chip size="small" color={rule.ativo ? 'success' : 'default'} label={label(rule.ativo ? 'active' : 'inactive')} /></TableCell>
            <TableCell><Stack direction="row" spacing={1}>
              <Button disabled={saving} onClick={() => open(rule)}>{label('edit')}</Button>
              <Button disabled={saving} onClick={() => setPending({ id: rule.id, body: { ...rule, ativo: !rule.ativo } })}>{label(rule.ativo ? 'deactivate' : 'activate')}</Button>
            </Stack></TableCell>
          </TableRow>)}</TableBody>
        </Table></TableContainer>}
    <Dialog open={editing !== undefined} onClose={() => { if (!saving) setEditing(undefined); }} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={e => { e.preventDefault(); setInvalid(!valid); if (valid) setPending({ id: editing?.id, body: form }); }}>
        <DialogTitle>{label(editing ? 'editTitle' : 'create')}</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          {formError && <Alert severity="error" action={<Button onClick={() => { setEditing(undefined); setRetry(n => n + 1); }}>{t('common.refresh')}</Button>}>{formError}</Alert>}
          {invalid && <Alert severity="error">{label('invalid')}</Alert>}
          {(['produto', 'categoria'] as const).map(key => <TextField key={key} required disabled={!!editing || saving} label={label(key === 'produto' ? 'product' : 'category')}
            inputProps={{ maxLength: 100 }} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} />)}
          <TextField select label={label('priority')} disabled={!!editing || saving} value={form.prioridade} onChange={e => setForm({ ...form, prioridade: e.target.value as typeof form.prioridade })}>
            {priorities.map(p => <MenuItem key={p} value={p}>{label(p)}</MenuItem>)}
          </TextField>
          {(['tempoResposta', 'tempoResolucao'] as const).map(key => <TextField key={key} required type="number" disabled={saving}
            label={label(key === 'tempoResposta' ? 'response' : 'resolution')} inputProps={{ min: 1, max: 2147483647, step: 1 }} value={form[key]}
            onChange={e => setForm({ ...form, [key]: Number(e.target.value) })} />)}
          <TextField select label={label('status')} disabled={saving} value={String(form.ativo)} onChange={e => setForm({ ...form, ativo: e.target.value === 'true' })}>
            <MenuItem value="true">{label('active')}</MenuItem><MenuItem value="false">{label('inactive')}</MenuItem>
          </TextField>
        </Stack></DialogContent>
        <DialogActions><Button disabled={saving} onClick={() => setEditing(undefined)}>{t('common.cancel')}</Button><Button type="submit" variant="contained" disabled={saving}>{label('save')}</Button></DialogActions>
      </Box>
    </Dialog>
    <Dialog open={!!pending} onClose={() => { if (!saving) setPending(undefined); }} aria-labelledby="sla-confirm-title">
      <DialogTitle id="sla-confirm-title">{label('confirm')}</DialogTitle><DialogContent>
        {pending && <Typography sx={{ mb: 2 }}>{pending.body.produto} / {pending.body.categoria} / {label(pending.body.prioridade)} — {label(pending.body.ativo ? 'active' : 'inactive')}<br />
          {label('response')}: {duration(pending.body.tempoResposta)}<br />{label('resolution')}: {duration(pending.body.tempoResolucao)}</Typography>}
        {label('impact')}
      </DialogContent>
      <DialogActions><Button disabled={saving} onClick={() => setPending(undefined)}>{t('common.cancel')}</Button><Button disabled={saving} onClick={() => void save()}>{saving ? t('common.loading') : label('save')}</Button></DialogActions>
    </Dialog>
  </Stack>;
}
