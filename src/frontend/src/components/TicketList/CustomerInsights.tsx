// Resumo do cliente (visão "Meus chamados"): chamados por status e últimas atualizações.
import React from 'react';
import { Box, Paper, Stack, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { AccessTime, BarChartOutlined, CheckCircleOutline } from '@mui/icons-material';
import { formatDateTime } from '../../dates';
import type { Ticket } from '../../types';
import { Eyebrow } from '../ui';

export default function CustomerInsights({ tickets }: { tickets: Ticket[] }) {
  const { atos } = useTheme();
  const { t } = useTranslation();
  const doing = tickets.filter((x) => ['aberto', 'em_andamento'].includes(x.status)).length;
  const waiting = tickets.filter((x) => x.status === 'aguardando_cliente').length;
  const done = tickets.filter((x) => ['resolvido', 'fechado'].includes(x.status)).length;
  const groups = [
    { label: t('tickets.insights.inService'), value: doing, color: atos.warning },
    { label: t('tickets.insights.waitingYou'), value: waiting, color: atos.purple },
    { label: t('tickets.insights.done'), value: done, color: atos.textMuted },
  ];
  const total = Math.max(1, doing + waiting + done);
  const updates = tickets.slice(0, 2).map((x) => {
    const last = x.mensagens[x.mensagens.length - 1];
    const name = last ? last.autor.split(' ')[0] : '';
    return {
      id: x.id,
      titulo: last ? t(last.tipo === 'agente' ? 'tickets.insights.replied' : 'tickets.insights.wrote', { name }) : t('tickets.insights.registered'),
      quando: formatDateTime(last ? last.data : x.abertura),
      agente: Boolean(last && last.tipo === 'agente'),
    };
  });

  return (
    <Box component="section" aria-label={t('tickets.insights.region')} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '2fr 3fr' }, gap: 2, mt: 3 }}>
      <Paper variant="outlined" sx={{ p: 2.5 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Box><Eyebrow>{t('tickets.insights.overview')}</Eyebrow><Typography variant="h2">{t('tickets.insights.byStatus')}</Typography></Box>
          <Box sx={{ width: 36, height: 36, display: 'grid', placeItems: 'center', borderRadius: 2, bgcolor: atos.brandSoft, color: 'primary.main' }}><BarChartOutlined fontSize="small" /></Box>
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.5, mt: 2.5 }}>
          {groups.map((g) => (
            <Box key={g.label}>
              <Stack direction="row" alignItems="center" spacing={0.75}>
                <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: g.color }} />
                <Typography variant="caption">{g.label}</Typography>
              </Stack>
              <Typography sx={{ fontSize: 18, fontWeight: 600 }}>{g.value}</Typography>
            </Box>
          ))}
        </Box>
        <Stack direction="row" spacing={0.5} sx={{ mt: 2, height: 6, borderRadius: 3, overflow: 'hidden' }} aria-hidden>
          {groups.map((g) => (g.value > 0 ? <Box key={g.label} sx={{ flex: g.value / total, bgcolor: g.color }} /> : null))}
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2.5 }}>
        <Eyebrow>{t('tickets.insights.followUp')}</Eyebrow>
        <Typography variant="h2">{t('tickets.insights.recentUpdates')}</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75, mt: 2 }}>
          {updates.length === 0 && <Typography color="text.disabled">{t('tickets.insights.none')}</Typography>}
          {updates.map((u) => (
            <Stack key={u.id} direction="row" spacing={1.25} alignItems="center" sx={{ p: 1.5, borderRadius: 2, bgcolor: atos.surfaceAlt }}>
              <Box sx={{ width: 30, height: 30, display: 'grid', placeItems: 'center', borderRadius: '50%', flexShrink: 0, bgcolor: u.agente ? atos.warningBg : atos.successBg, color: u.agente ? atos.warning : atos.success }}>
                {u.agente ? <AccessTime sx={{ fontSize: 16 }} /> : <CheckCircleOutline sx={{ fontSize: 16 }} />}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography noWrap sx={{ fontSize: 12, fontWeight: 600 }}>{u.titulo}</Typography>
                <Typography variant="caption">{u.id} · {u.quando}</Typography>
              </Box>
            </Stack>
          ))}
        </Box>
      </Paper>
    </Box>
  );
}

