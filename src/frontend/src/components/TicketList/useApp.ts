// Estado e regras da tela "Fila / Meus chamados": filtros, busca, totalizadores, colunas e exportação.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { DATE_FORMAT, dayjs, formatDateTime } from '../../dates';
import type { Dayjs } from '../../dates';
import type { Role, Session, StatusKey, Ticket } from '../../types';
import type { FilterChip } from '../FilterChips';
import { useColumnPreferences } from '../ColumnSelector/useApp';
import { isAtRisk, isOpenTicket } from '../ui';

export interface TicketFilters {
  status: StatusKey | 'todos';
  produto: string;
  dateFrom: Dayjs | null;
  dateTo: Dayjs | null;
}

export const NO_FILTERS: TicketFilters = { status: 'todos', produto: 'todos', dateFrom: null, dateTo: null };

const TEAM_COLUMNS = ['ticket', 'title', 'company', 'opened', 'priority', 'agent', 'status'];
const CLIENT_COLUMNS = TEAM_COLUMNS.filter((id) => id !== 'company');
const REQUIRED_COLUMNS = ['ticket', 'status'];
const DEFAULT_VISIBLE = ['ticket', 'title', 'company', 'priority', 'agent', 'status']; // "opened" começa oculta

interface Params {
  tickets: Ticket[];
  role: Role;
  user: Session;
}

export function useTicketList({ tickets, role, user }: Params) {
  const { t } = useTranslation();
  const isClient = role === 'cliente';
  const [filters, setFilters] = useState<TicketFilters>(NO_FILTERS);
  const [q, setQ] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const allColumnIds = isClient ? CLIENT_COLUMNS : TEAM_COLUMNS;
  const columns = useColumnPreferences('tickets', allColumnIds, REQUIRED_COLUMNS, DEFAULT_VISIBLE.filter((id) => allColumnIds.includes(id)));

  const scoped = isClient ? tickets.filter((x) => x.empresa === user.empresa) : tickets;

  const filtered = useMemo(() => scoped.filter((x) => {
    if (filters.status !== 'todos' && x.status !== filters.status) return false;
    if (filters.produto !== 'todos' && x.produto !== filters.produto) return false;
    if (q && !`${x.id} ${x.empresa} ${x.categoria} ${x.produto} ${x.assunto || ''}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (filters.dateFrom && dayjs(x.abertura).isBefore(filters.dateFrom.startOf('day'))) return false;
    if (filters.dateTo && dayjs(x.abertura).isAfter(filters.dateTo.endOf('day'))) return false;
    return true;
  }), [scoped, filters, q]);

  const stats = {
    total: scoped.length,
    open: scoped.filter(isOpenTicket).length,
    inService: scoped.filter((x) => x.status === 'em_andamento').length,
    risk: scoped.filter(isAtRisk).length,
  };

  const chips: FilterChip[] = [];
  if (filters.status !== 'todos') chips.push({ key: 'status', label: t(`status.${filters.status}`), onRemove: () => setFilters((f) => ({ ...f, status: 'todos' })) });
  if (filters.produto !== 'todos') chips.push({ key: 'produto', label: filters.produto, onRemove: () => setFilters((f) => ({ ...f, produto: 'todos' })) });
  if (q) chips.push({ key: 'q', label: `"${q}"`, onRemove: () => setQ('') });
  if (filters.dateFrom) chips.push({ key: 'from', label: `${t('tickets.openedFrom')}: ${filters.dateFrom.format(DATE_FORMAT)}`, onRemove: () => setFilters((f) => ({ ...f, dateFrom: null })) });
  if (filters.dateTo) chips.push({ key: 'to', label: `${t('tickets.openedTo')}: ${filters.dateTo.format(DATE_FORMAT)}`, onRemove: () => setFilters((f) => ({ ...f, dateTo: null })) });

  const clearAll = () => { setFilters(NO_FILTERS); setQ(''); };
  const refresh = () => { setRefreshing(true); setTimeout(() => setRefreshing(false), 500); };

  /** Exporta a lista filtrada em CSV (separador ";" e BOM, para abrir direto no Excel). */
  const exportCsv = () => {
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const header = ['id', 'titulo', 'categoria', 'produto', 'empresa', 'prioridade', 'status', 'agente', 'abertura'];
    const lines = filtered.map((x) => [x.id, x.assunto ?? '', x.categoria, x.produto, x.empresa, t(`priority.${x.prioridade}`), t(`status.${x.status}`), x.agente ?? '', formatDateTime(x.abertura)].map(cell).join(';'));
    const blob = new Blob(['\uFEFF' + [header.map(cell).join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chamados-${dayjs().format('YYYY-MM-DD')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(t('tickets.exported', { n: filtered.length }));
  };

  return {
    isClient, canOpen: true, // equipe e administrador (e o cliente, se existir) abrem chamados
    filters, setFilters, q, setQ, filtersOpen, openFilters: () => setFiltersOpen(true), closeFilters: () => setFiltersOpen(false),
    refreshing, refresh, exportCsv, columns, allColumnIds, requiredColumnIds: REQUIRED_COLUMNS,
    scoped, filtered, stats, chips, clearAll,
    resetPageKey: JSON.stringify([filters.status, filters.produto, q, filters.dateFrom?.valueOf(), filters.dateTo?.valueOf()]),
  };
}
