// Estado e cálculos dos relatórios: filtros combináveis (grupo, produto, categoria, período), totais por produto/categoria
// e chamados em risco de SLA. Tudo (indicadores, gráfico e tabelas) é calculado a partir dos chamados já filtrados.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { CATEGORIES, PRODUCTS } from '../../data';
import { DATE_FORMAT } from '../../dates';
import type { Dayjs } from '../../dates';
import type { Role, Session, Ticket } from '../../types';
import type { FilterChip } from '../FilterChips';
import { isAtRisk } from '../ui';
import { ALL, applyReportFilters, countActiveFilters, NO_REPORT_FILTERS } from './filters';
import type { ReportFilters } from './filters';

interface Params {
  tickets: Ticket[];
  role: Role;
  user: Session;
}

export function useReports({ tickets, role, user }: Params) {
  const { t } = useTranslation();
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down('sm')); // celular: barras horizontais, sem rótulo inclinado

  // O cliente só enxerga o próprio grupo: esse filtro é fixo e não é limpo por "Limpar filtros".
  const isClient = role === 'cliente';
  const base: ReportFilters = { ...NO_REPORT_FILTERS, empresa: isClient ? (user.empresa ?? ALL) : ALL };
  const [filters, setFilters] = useState<ReportFilters>(base);
  const set = <K extends keyof ReportFilters>(key: K, value: ReportFilters[K]) => setFilters((f) => ({ ...f, [key]: value }));
  const setDate = (key: 'dateFrom' | 'dateTo', value: Dayjs | null) => set(key, value && value.isValid() ? value : null);

  const scoped = useMemo(() => applyReportFilters(tickets, filters), [tickets, filters]);

  // Com produto/categoria selecionados, gráfico e tabela mostram só o escolhido.
  const porProduto = PRODUCTS.filter((p) => filters.produto === ALL || p === filters.produto)
    .map((p) => ({ nome: p, total: scoped.filter((x) => x.produto === p).length }));
  const porCategoria = CATEGORIES.filter((c) => filters.categoria === ALL || c === filters.categoria)
    .map((c) => ({ nome: c, total: scoped.filter((x) => x.categoria === c).length }))
    .sort((a, b) => b.total - a.total);
  const resolvidos = scoped.filter((x) => ['resolvido', 'fechado'].includes(x.status)).length;
  const emRisco = scoped.filter(isAtRisk);
  const chartSummary = porProduto.map((p) => `${p.nome}: ${p.total}`).join('; ');

  const active = countActiveFilters(filters, isClient ? { empresa: base.empresa } : {});
  const chips: FilterChip[] = [];
  if (!isClient && filters.empresa !== ALL) chips.push({ key: 'empresa', label: `${t('reports.group')}: ${filters.empresa}`, onRemove: () => set('empresa', ALL) });
  if (filters.produto !== ALL) chips.push({ key: 'produto', label: `${t('reports.filters.product')}: ${filters.produto}`, onRemove: () => set('produto', ALL) });
  if (filters.categoria !== ALL) chips.push({ key: 'categoria', label: `${t('reports.filters.category')}: ${filters.categoria}`, onRemove: () => set('categoria', ALL) });
  if (filters.dateFrom) chips.push({ key: 'from', label: `${t('reports.filters.dateFrom')}: ${filters.dateFrom.format(DATE_FORMAT)}`, onRemove: () => set('dateFrom', null) });
  if (filters.dateTo) chips.push({ key: 'to', label: `${t('reports.filters.dateTo')}: ${filters.dateTo.format(DATE_FORMAT)}`, onRemove: () => set('dateTo', null) });

  return {
    isClient, filters, set, setDate, clear: () => setFilters(base), hasFilters: active > 0, chips,
    scoped, porProduto, porCategoria, resolvidos, emRisco, compact, chartSummary, isEmpty: scoped.length === 0,
  };
}
