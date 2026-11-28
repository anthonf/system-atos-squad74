import { useState } from 'react';
import { Alert, Badge, Box, Button, Chip, Divider, IconButton, LinearProgress, List, ListItemButton, Popover, Stack, Typography } from '@mui/material';
import { NotificationsNone } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { Session } from '../types';
import { parseApiDate, formatDateTime } from '../dates';
import { useDesatribuicaoNotifications } from '../hooks/useDesatribuicaoNotifications';
import { useSlaNotifications } from '../hooks/useSlaNotifications';
import { visuallyHidden } from './ui';

export default function SlaNotifications({ session }: { session: Session }) {
  if (session.role === 'cliente') return null;
  // Remonta imediatamente na troca de identidade; nunca exibe dados do usuario anterior.
  return <NotificationCenter key={`${session.usuarioId}:${session.role}`} />;
}

function NotificationCenter() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { dados, pagina, setPagina, loading, erro, ocupado, recarregar, marcar } = useSlaNotifications();
  const desatribuicoes = useDesatribuicaoNotifications();
  const naoLidas = (dados?.naoLidas ?? 0) + desatribuicoes.itens.filter(n => !n.lidaEm).length;
  const paginas = Math.max(1, Math.ceil((dados?.total ?? 0) / 20));
  return <>
    <IconButton aria-label={naoLidas ? t('a11y.notificationsUnread', { n: naoLidas }) : t('notifications.title')}
      aria-haspopup="dialog" aria-expanded={Boolean(anchor)} aria-controls={anchor ? 'sla-notifications' : undefined}
      onClick={e => setAnchor(e.currentTarget)}
      sx={{ border: 1, borderColor: 'divider', width: { xs: 44, md: 36 }, height: { xs: 44, md: 36 } }}>
      <Badge color="primary" badgeContent={naoLidas} max={99}><NotificationsNone fontSize="small" /></Badge>
    </IconButton>
    <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      PaperProps={{ role: 'dialog', id: 'sla-notifications', 'aria-label': t('notifications.title'), sx: { width: 'min(400px, calc(100vw - 24px))', mt: 1 } }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1.5, gap: 1 }}>
        <Box><Typography component="h2" variant="subtitle2">{t('notifications.title')}</Typography>
          <Typography variant="caption">{t('notifications.history')}</Typography></Box>
        <Button size="small" disabled={ocupado || naoLidas === 0} onClick={() => { void marcar(); for (const n of desatribuicoes.itens.filter(n => !n.lidaEm)) void desatribuicoes.ler(n.id); }}>{t('notifications.markAll')}</Button>
      </Stack>
      {loading && <LinearProgress aria-label={t('common.loading')} />}
      <Divider />
      {erro && <Alert severity="error" action={<Button color="inherit" size="small" disabled={ocupado} onClick={() => void recarregar()}>{t('common.tryAgain')}</Button>}>
        {t('notifications.loadError')}
      </Alert>}
      {!loading && !erro && !dados?.itens.length && !desatribuicoes.itens.length && !desatribuicoes.erro && <Typography sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>{t('notifications.empty')}</Typography>}
      {desatribuicoes.erro && <Alert severity="error" action={<Button onClick={() => void desatribuicoes.carregar()}>{t('common.tryAgain')}</Button>}>{t('detail.loadError')}</Alert>}
      <List disablePadding aria-label={t('unassign.title')} sx={{ maxHeight: 240, overflowY: 'auto' }}>
        {desatribuicoes.itens.map(n => <ListItemButton key={n.id} divider sx={{ display: 'block', bgcolor: n.lidaEm ? 'transparent' : 'action.hover' }} onClick={async () => {
          if (await desatribuicoes.ler(n.id)) { setAnchor(null); navigate('/solicitacoes'); }
        }}>
          <Typography fontWeight={n.lidaEm ? 400 : 700}>{n.codigoPublico} · {t('unassign.title')}</Typography>
          <Typography>{t(`unassign.${n.evento}`)}</Typography>
          <Typography variant="caption">{formatDateTime(parseApiDate(n.criadoEm))}</Typography>
        </ListItemButton>)}
      </List>
      <List disablePadding sx={{ maxHeight: 'min(440px, 60vh)', overflowY: 'auto' }} aria-label={t('notifications.history')}>
        {dados?.pagina === pagina && dados.itens.map(n => <ListItemButton key={n.id} disabled={ocupado || loading}
          onClick={async () => {
            if (await marcar(n.id)) { setAnchor(null); navigate(`/chamados/${encodeURIComponent(n.codigoPublico)}`); }
          }} divider sx={{ display: 'block', px: 2, py: 1.5, bgcolor: n.lidaEm ? 'transparent' : 'action.hover' }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography sx={{ fontWeight: n.lidaEm ? 400 : 700, fontSize: 13 }}>{n.codigoPublico}</Typography>
            <Chip size="small" color={n.nivel === 'Estouro' ? 'error' : 'warning'} label={t(n.nivel === 'Estouro' ? 'notifications.breached' : 'notifications.near')} />
            {!n.lidaEm && <Box component="span" sx={visuallyHidden}>{t('a11y.unread')}</Box>}
          </Stack>
          <Typography sx={{ mt: 0.75, fontSize: 13 }}>{t(n.dimensao === 'Resposta' ? 'sla.response' : 'sla.resolution')}</Typography>
          <Typography variant="caption" display="block">{t('notifications.deadline', { date: formatDateTime(parseApiDate(n.prazo)) })}</Typography>
          <Typography variant="caption" display="block">{t('notifications.recorded', { date: formatDateTime(parseApiDate(n.criadoEm)) })}</Typography>
          {n.cancelada && <Typography variant="caption" display="block">{t('notifications.cancelled')}</Typography>}
        </ListItemButton>)}
      </List>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1 }}>
        <Button disabled={pagina <= 1 || loading || ocupado} onClick={() => setPagina(p => p - 1)}>{t('notifications.previous')}</Button>
        <Typography variant="caption" aria-live="polite">{t('notifications.page', { page: pagina, total: paginas })}</Typography>
        <Button disabled={pagina >= paginas || loading || ocupado} onClick={() => setPagina(p => p + 1)}>{t('notifications.next')}</Button>
      </Stack>
    </Popover>
  </>;
}
