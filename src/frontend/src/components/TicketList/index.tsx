// Fila / "Meus chamados" — template de tela do DS: título, <ResumeBar />, <Options />, chips de filtro e <TableGrid />.
// Só renderização; estado e regras em useApp.ts.
import React from 'react';
import { Box, Button, IconButton, Paper, Tooltip, Typography, Stack, CircularProgress } from '@mui/material';
import { useTranslation } from 'react-i18next';
import {
  Add, AccessTime, ChevronRight, ConfirmationNumberOutlined, FileDownloadOutlined, HeadsetMicOutlined, InboxOutlined, Refresh,
  Search, Tune,
} from '@mui/icons-material';
import { STATUS } from '../../data';
import { dayjs, formatDateTime } from '../../dates';
import type { StatusKey, Ticket } from '../../types';
import ColumnSelector from '../ColumnSelector';
import FilterChips from '../FilterChips';
import Options from '../Options';
import ResumeBar from '../ResumeBar';
import TableGrid from '../TableGrid';
import type { TableGridColumn } from '../TableGrid';
import { Eyebrow, hasSlaViolation, isAtRisk, PriorityLabel, SlaStateBadge, StatusChip, visuallyHidden } from '../ui';
import CustomerInsights from './CustomerInsights';
import FiltersDialog from './FiltersDialog';
import { useTicketList } from './useApp';

import type { TicketListProps } from './useApp';
export { NewTicketModal } from './NewTicketModal';

const PRIORITY_RANK = { alta: 3, media: 2, baixa: 1 } as const;
const STATUS_ORDER = Object.keys(STATUS) as StatusKey[];

export default function TicketList(props: TicketListProps) {
  const { t } = useTranslation();
  const { onOpen, onNew, loading, error } = props;
  const l = useTicketList(props);

  const allColumns: TableGridColumn<Ticket>[] = [
    {
      id: 'ticket', header: t('tickets.table.ticket'), nowrap: true, sortValue: (x) => x.id,
      render: (x) => (
        <>
          <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary' }}>{x.id}</Typography>
          {isAtRisk(x) && <Box component="span" sx={visuallyHidden}> — {t('sla.atRisk')}</Box>}
        </>
      ),
    },
    {
      id: 'title', header: t('tickets.table.categoryProduct'), sortValue: (x) => x.assunto || x.categoria,
      render: (x) => (
        <Box sx={{ fontWeight: 600 }}>
          {x.assunto || `${x.categoria} · ${x.produto}`}
          {x.assunto && <Typography variant="caption" component="div" sx={{ fontWeight: 400 }}>{x.categoria} · {x.produto}</Typography>}
          <Box sx={{ display: { xs: 'block', sm: 'none' }, mt: 0.5 }}><PriorityLabel level={x.prioridade} /></Box>
        </Box>
      ),
    },
    { id: 'company', header: t('tickets.table.company'), hideBelow: 'md', sortValue: (x) => x.empresa, render: (x) => <Box sx={{ color: 'text.secondary' }}>{x.empresa}</Box> },
    { id: 'opened', header: t('tickets.table.opened'), hideBelow: 'md', nowrap: true, sortValue: (x) => dayjs(x.abertura).valueOf(), render: (x) => formatDateTime(x.abertura) },
    { id: 'priority', header: t('tickets.table.priority'), hideBelow: 'sm', sortValue: (x) => PRIORITY_RANK[x.prioridade], render: (x) => <PriorityLabel level={x.prioridade} /> },
    { id: 'agent', header: t('tickets.table.agent'), hideBelow: 'md', sortValue: (x) => x.agente ?? '', render: (x) => <Box sx={{ color: 'text.secondary' }}>{x.agente || t('tickets.table.noAgent')}</Box> },
    { id: 'status', header: t('tickets.table.status'), sortValue: (x) => STATUS_ORDER.indexOf(x.status), render: (x) => <Stack spacing={0.5} alignItems="flex-start"><StatusChip status={x.status} />{hasSlaViolation(x) && <SlaStateBadge estado="Violado" />}</Stack> },
  ];
  const columns = allColumns.filter((c) => l.allColumnIds.includes(c.id));

  const selectable = columns.map((c) => ({ id: c.id, label: c.header, required: l.requiredColumnIds.includes(c.id) }));
  const noResults = l.scoped.length === 0 || l.filtered.length === 0;

  return (
    <Box sx={{ maxWidth: 1152 }}>
      <Box sx={{ mb: 3 }}>
        <Eyebrow>{l.isClient ? t('tickets.eyebrowClient') : t('tickets.eyebrowTeam')}</Eyebrow>
        <Typography variant="h1">{l.isClient ? t('tickets.titleClient') : t('tickets.titleTeam')}</Typography>
        <Typography color="text.secondary" mt={0.5}>{l.isClient ? t('tickets.subtitleClient') : t('tickets.subtitleTeam')}</Typography>
      </Box>

      <ResumeBar ariaLabel={t('tickets.statsRegion')} items={[
        { id: 'total', label: t('tickets.total'), value: l.stats.total, detail: l.isClient ? t('tickets.totalClient') : t('tickets.totalTeam'), tone: 'neutral', icon: ConfirmationNumberOutlined },
        { id: 'open', label: t('tickets.open'), value: l.stats.open, detail: t('tickets.inService', { n: l.stats.inService }), tone: 'info', icon: HeadsetMicOutlined },
        { id: 'risk', label: t('tickets.nearSla'), value: l.stats.risk, detail: t('tickets.nearSlaDetail'), tone: l.stats.risk ? 'error' : 'neutral', icon: AccessTime },
      ]} />

      <Box role="status" sx={visuallyHidden}>{t('tickets.resultsCount', { n: l.filtered.length })}</Box>

      <Options
        primary={l.canOpen ? { label: t('tickets.openNew'), icon: <Add />, onClick: onNew } : undefined}
        search={{ value: l.q, onChange: l.setQ, placeholder: t('tickets.searchPlaceholder'), ariaLabel: t('tickets.searchAria') }}
        actions={[
          { id: 'refresh', label: t('tickets.refresh'), onClick: l.refresh, icon: <Refresh fontSize="small" sx={l.refreshing ? { animation: 'spin 1s linear infinite', '@keyframes spin': { to: { transform: 'rotate(360deg)' } } } : undefined} /> },
          { id: 'filters', label: t('tickets.filters'), onClick: l.openFilters, icon: <Tune fontSize="small" />, active: l.chips.some((c) => c.key !== 'q'), haspopup: 'dialog' },
          { id: 'export', label: t('tickets.export'), onClick: l.exportCsv, icon: <FileDownloadOutlined fontSize="small" /> },
        ]}
        endSlot={<ColumnSelector columns={selectable} value={l.columns.visible} onChange={l.columns.setVisible} onReset={l.columns.reset} />}
      />

      <FilterChips filters={l.chips} />

      {error && <Paper variant="outlined" sx={{ p: 2, mb: 1.5, borderColor: 'error.main' }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
          <Typography color="error">{t('tickets.loadError')}</Typography>
          <Button onClick={l.refresh} startIcon={<Refresh />}>{t('common.tryAgain')}</Button>
        </Stack>
      </Paper>}
      {loading && l.scoped.length === 0 && !error ? (
        <Paper variant="outlined" sx={{ py: 6, textAlign: 'center' }}>
          <CircularProgress size={24} /><Typography mt={1.5}>{t('common.loading')}</Typography>
        </Paper>
      ) : noResults ? (
        <Paper variant="outlined" sx={{ py: 8, textAlign: 'center' }}>
          {l.scoped.length === 0 ? <InboxOutlined sx={{ fontSize: 30, color: 'text.disabled' }} /> : <Search sx={{ fontSize: 28, color: 'text.disabled' }} />}
          <Typography sx={{ fontWeight: 500, mt: 1 }}>
            {l.scoped.length === 0 ? (l.isClient ? t('tickets.emptyClientTitle') : t('tickets.emptyTeamTitle')) : t('tickets.notFoundTitle')}
          </Typography>
          <Typography color="text.secondary" mt={0.5}>
            {l.scoped.length === 0 ? (l.isClient ? t('tickets.emptyClientText') : t('tickets.emptyTeamText')) : t('tickets.notFoundText')}
          </Typography>
          {l.scoped.length === 0 && l.canOpen && <Button variant="contained" startIcon={<Add />} onClick={onNew} sx={{ mt: 2 }}>{t('tickets.openNew')}</Button>}
          {l.scoped.length > 0 && <Button variant="outlined" sx={{ mt: 2 }} onClick={l.clearAll}>{t('tickets.clearFilters')}</Button>}
        </Paper>
      ) : (
        <TableGrid<Ticket>
          rows={l.filtered} columns={columns} visibleColumnIds={l.columns.visible} getRowId={(x) => x.id}
          ariaLabel={t('tickets.table.label')} resetPageKey={l.resetPageKey} onRowClick={(x) => onOpen(x.id)}
          rowSx={(x) => ({ '& td:first-of-type': { borderLeft: 3, borderLeftStyle: 'solid', borderLeftColor: isAtRisk(x) ? 'error.main' : 'transparent' } })}
          renderActions={(x) => (
            <Tooltip title={t('tickets.openTicket', { id: x.id })}>
              <IconButton size="small" aria-label={t('tickets.openTicket', { id: x.id })} onClick={() => onOpen(x.id)}><ChevronRight /></IconButton>
            </Tooltip>
          )}
        />
      )}

      {l.filtersOpen && <FiltersDialog value={l.filters} produtos={l.produtos} onApply={l.setFilters} onClose={l.closeFilters} />}

      {l.isClient && l.scoped.length > 0 && <CustomerInsights tickets={l.scoped} />}
    </Box>
  );
}
