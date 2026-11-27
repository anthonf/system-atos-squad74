// Filtros dos relatórios (RF08): grupo empresarial, produto, categoria e período (data inicial e final).
// Os filtros se combinam (E lógico) e alimentam indicadores, gráficos e tabelas.
import { dayjs } from '../../dates';
import type { Dayjs } from '../../dates';
import type { Ticket } from '../../types';

/** Valor de "sem filtro" nos seletores. */
export const ALL = 'todos';

export interface ReportFilters {
  empresa: string;
  produto: string;
  categoria: string;
  dateFrom: Dayjs | null;
  dateTo: Dayjs | null;
}

export const NO_REPORT_FILTERS: ReportFilters = { empresa: ALL, produto: ALL, categoria: ALL, dateFrom: null, dateTo: null };

/** Chamados que atendem a TODOS os filtros ativos. O período considera o dia inteiro nas duas pontas (início e fim inclusos). */
export function applyReportFilters(tickets: Ticket[], filters: ReportFilters): Ticket[] {
  return tickets.filter((t) => {
    if (filters.empresa !== ALL && t.empresa !== filters.empresa) return false;
    if (filters.produto !== ALL && t.produto !== filters.produto) return false;
    if (filters.categoria !== ALL && t.categoria !== filters.categoria) return false;
    const opened = dayjs(t.abertura);
    if (filters.dateFrom && opened.isBefore(filters.dateFrom.startOf('day'))) return false;
    if (filters.dateTo && opened.isAfter(filters.dateTo.endOf('day'))) return false;
    return true;
  });
}

/** Quantos filtros estão ativos (período conta como um filtro por data preenchida). `locked` ignora filtros fixos (ex.: empresa do cliente). */
export function countActiveFilters(filters: ReportFilters, locked: Partial<ReportFilters> = {}): number {
  const differs = <K extends keyof ReportFilters>(key: K) => !(key in locked) && filters[key] !== NO_REPORT_FILTERS[key];
  return (['empresa', 'produto', 'categoria', 'dateFrom', 'dateTo'] as const).filter(differs).length;
}
