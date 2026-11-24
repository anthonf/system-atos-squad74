// Peças reutilizáveis: marca, chips de status, SLA, cartões de indicador.
import React from 'react';
import type { SxProps, Theme } from '@mui/material/styles';
import type { SvgIconComponent } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { Box, Chip, Paper, Skeleton, Stack, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { WarningAmberRounded } from '@mui/icons-material';
import { STATUS, PRIORITY } from '../data';
import { formatDateTime } from '../dates';
import { MONO } from '../tokens';
import type { PriorityKey, ResultadoSla, SlaEstadoApi, StatusKey, Ticket, ToneKey } from '../types';

/** Texto só para leitores de tela (equivalente ao .sr-only). */
export const visuallyHidden = {
  border: 0, clip: 'rect(0 0 0 0)', height: '1px', margin: '-1px', overflow: 'hidden',
  padding: 0, position: 'absolute', whiteSpace: 'nowrap', width: '1px',
} as const;

export function ViewSkeleton() {
  return (
    <Box sx={{ maxWidth: 1152 }} aria-hidden>
      <Skeleton width={220} height={34} />
      <Skeleton width={320} height={22} sx={{ mb: 4 }} />
      <Stack spacing={1.5}>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} variant="rounded" height={48} />)}</Stack>
    </Box>
  );
}

export function BrandMark({ onDark, width = 150 }: { onDark?: boolean; width?: number }) {
  const { t } = useTranslation();
  return (
    <Box
      component="img"
      src={onDark ? '/atos-capital-logo-white.png' : '/atos-capital-logo.png'}
      alt={t('brand.alt')}
      sx={{ width, height: 'auto', display: 'block' }}
    />
  );
}

export function Eyebrow({ children, color = 'primary.main', sx }: { children: React.ReactNode; color?: string; sx?: SxProps<Theme> }) {
  return (
    <Typography variant="overline" component="span" sx={[{ display: 'block', color, mb: 0.5 }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {children}
    </Typography>
  );
}

export function StatusChip({ status }: { status: StatusKey }) {
  const { atos } = useTheme();
  const { t } = useTranslation();
  const s = STATUS[status];
  const tone = atos.tones[s.tone];
  return (
    <Chip
      size="small"
      label={t(`status.${status}`)}
      icon={<Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: tone.fg, ml: '8px !important' }} />}
      sx={{ bgcolor: tone.bg, color: tone.fg, height: 24 }}
    />
  );
}

export function PriorityLabel({ level }: { level: PriorityKey }) {
  const { atos } = useTheme();
  const { t } = useTranslation();
  const p = PRIORITY[level];
  return <Typography variant="body2" sx={{ color: atos.tones[p.tone].fg, fontWeight: 600, fontSize: 12 }}>{t(`priority.${level}`)}</Typography>;
}

export const isOpenTicket = (t: Ticket) => !['resolvido', 'fechado'].includes(t.status);

const SLA_TONE: Record<SlaEstadoApi, ToneKey> = {
  Pendente: 'info', Cumprido: 'success', Violado: 'error', Indeterminado: 'muted',
};
const SLA_LABEL: Record<SlaEstadoApi, string> = {
  Pendente: 'sla.states.pendente', Cumprido: 'sla.states.cumprido',
  Violado: 'sla.states.violado', Indeterminado: 'sla.states.indeterminado',
};
const RISK_RATIO = 0.2;

export function SlaStateBadge({ estado }: { estado: SlaEstadoApi }) {
  const { atos } = useTheme();
  const { t } = useTranslation();
  const tone = atos.tones[SLA_TONE[estado]];
  return (
    <Chip
      size="small"
      label={t(SLA_LABEL[estado])}
      icon={<Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: tone.fg, ml: '8px !important' }} />}
      sx={{ bgcolor: tone.bg, color: tone.fg, height: 22 }}
    />
  );
}

/** Prazo pendente próximo do vencimento, sempre a partir da apuração oficial. */
export function slaResultadoEmRisco(resultado: ResultadoSla, avaliadoEm: string, inicioEm: string): boolean {
  if (resultado.estado !== 'Pendente' || !resultado.prazo) return false;
  const prazo = Date.parse(resultado.prazo);
  const avaliado = Date.parse(avaliadoEm);
  const inicio = Date.parse(inicioEm);
  if (![prazo, avaliado, inicio].every(Number.isFinite)) return false;
  const janela = prazo - inicio;
  if (janela <= 0) return false;
  return prazo - avaliado <= janela * RISK_RATIO;
}

/** Violação registrada pela apuração oficial, inclusive em chamados concluídos. */
export const hasSlaViolation = (t: Ticket) => Boolean(t.apuracaoSla
  && [t.apuracaoSla.resposta, t.apuracaoSla.resolucao].some((r) => r.estado === 'Violado'));

/** Risco de vencimento futuro: somente chamados ativos com prazo pendente próximo. */
export function isAtRisk(t: Ticket) {
  if (!isOpenTicket(t)) return false;
  if (t.apuracaoSla) {
    const { resposta, resolucao, avaliadoEm, ciclos } = t.apuracaoSla;
    const inicio = ciclos[0]?.inicioEm ?? t.abertura;
    return slaResultadoEmRisco(resposta, avaliadoEm, inicio)
      || slaResultadoEmRisco(resolucao, avaliadoEm, inicio);
  }
  // Fallback somente para respostas legadas sem `apuracaoSla`.
  return t.slaTotal > 0 && t.slaRestante / t.slaTotal < RISK_RATIO;
}

function SlaDuration({ seconds }: { seconds: number }) {
  const { t } = useTranslation();
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return <>{t('sla.durationSeconds', { seconds: total })}</>;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainingSeconds = total % 60;
  return <>{hours > 0
    ? t('sla.durationHours', { hours, minutes, seconds: remainingSeconds })
    : t('sla.durationMinutes', { minutes, seconds: remainingSeconds })}</>;
}

function SlaResult({ title, resultado, momentLabel }: { title: string; resultado: ResultadoSla; momentLabel: string }) {
  const { t } = useTranslation();
  const prazo = resultado.prazo ? formatDateTime(resultado.prazo) : t('sla.notInformed');
  const momento = resultado.momentoEfetivo ? formatDateTime(resultado.momentoEfetivo) : null;
  const motivo = resultado.estado === 'Indeterminado' && resultado.motivo
    ? t(`sla.reasons.${resultado.motivo}`, { defaultValue: resultado.motivo })
    : null;
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>{title}</Typography>
        <SlaStateBadge estado={resultado.estado} />
      </Stack>
      <Typography variant="caption" component="div" sx={{ mt: 0.5 }}>{t('sla.deadline', { date: prazo })}</Typography>
      {momento && (
        <Typography variant="caption" component="div" sx={{ fontFamily: MONO }}>
          {t('sla.effectiveAt', { label: momentLabel, date: momento })}
        </Typography>
      )}
      {resultado.estado === 'Violado' && resultado.atrasoSegundos != null && (
        <Typography variant="caption" component="div" sx={{ color: 'error.main', fontWeight: 600 }}>
          {t('sla.lateBy')} <SlaDuration seconds={resultado.atrasoSegundos} />
        </Typography>
      )}
      {resultado.estado === 'Cumprido' && resultado.antecedenciaSegundos != null && resultado.antecedenciaSegundos > 0 && (
        <Typography variant="caption" component="div" sx={{ color: 'success.main' }}>
          {t('sla.aheadBy')} <SlaDuration seconds={resultado.antecedenciaSegundos} />
        </Typography>
      )}
      {motivo && <Typography variant="caption" component="div" sx={{ color: 'text.disabled' }}>{motivo}</Typography>}
    </Box>
  );
}

export function SlaBar({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation();
  const apuracao = ticket.apuracaoSla;
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1} mb={1}>
        <Typography variant="caption" sx={{ fontWeight: 500, color: 'text.secondary' }}>{t('sla.title')}</Typography>
        {apuracao && (
          <Typography sx={{ fontFamily: MONO, fontSize: 11, color: 'text.disabled' }}>
            {t('sla.evaluatedAt', { date: formatDateTime(apuracao.avaliadoEm) })}
          </Typography>
        )}
      </Stack>
      {apuracao ? (
        <Stack spacing={1.25}>
          <SlaResult title={t('sla.response')} resultado={apuracao.resposta} momentLabel={t('sla.respondedAt')} />
          <SlaResult title={t('sla.resolution')} resultado={apuracao.resolucao} momentLabel={t('sla.resolvedAt')} />
          {!apuracao.historicoCompleto && (
            <Stack direction="row" alignItems="center" spacing={0.5} sx={{ color: 'warning.main' }}>
              <WarningAmberRounded sx={{ fontSize: 14 }} />
              <Typography variant="caption">{t('sla.incompleteHistory')}</Typography>
            </Stack>
          )}
        </Stack>
      ) : (
        <Typography variant="caption" color="text.disabled">{t('sla.unavailable')}</Typography>
      )}
    </Box>
  );
}

interface StatTileProps {
  label: string;
  value: React.ReactNode;
  detail: React.ReactNode;
  tone?: ToneKey | 'neutral';
  icon: SvgIconComponent;
}

export function StatTile({ label, value, detail, tone = 'muted', icon: Icon }: StatTileProps) {
  const { atos } = useTheme();
  const c = tone === 'neutral' ? { fg: atos.textPrimary, bg: atos.surfaceAlt } : atos.tones[tone];
  const valueColor = tone === 'muted' || tone === 'neutral' ? 'text.primary' : c.fg;
  return (
    <Paper variant="outlined" sx={{ p: 2.25, minHeight: 112, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <Box>
        <Typography variant="caption" sx={{ fontWeight: 500, color: 'text.secondary' }}>{label}</Typography>
        <Typography sx={{ fontSize: 26, fontWeight: 600, color: valueColor, letterSpacing: '-0.6px', my: 0.5 }}>{value}</Typography>
        <Typography variant="caption">{detail}</Typography>
      </Box>
      <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: tone === 'muted' || tone === 'neutral' ? atos.surfaceAlt : c.bg, color: tone === 'muted' || tone === 'neutral' ? 'text.secondary' : c.fg, flexShrink: 0 }}>
        <Icon sx={{ fontSize: 20 }} />
      </Box>
    </Paper>
  );
}
