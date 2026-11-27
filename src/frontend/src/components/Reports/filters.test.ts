import { describe, expect, it } from 'vitest';
import { dayjs } from '../../dates';
import type { Ticket } from '../../types';
import { ALL, applyReportFilters, countActiveFilters, NO_REPORT_FILTERS } from './filters';
import type { ReportFilters } from './filters';

const ticket = (id: string, empresa: string, produto: string, categoria: string, abertura: string): Ticket => ({
  id, empresa, contato: 'x', produto, categoria, prioridade: 'media', status: 'aberto', agente: null,
  slaTotal: 10, slaRestante: 5, abertura, mensagens: [], notas: [],
});

const TICKETS: Ticket[] = [
  ticket('1', 'Banco A', 'Portal', 'Login', '2026-09-10T10:00:00'),
  ticket('2', 'Banco A', 'Portal', 'Pagamentos', '2026-09-20T23:30:00'),
  ticket('3', 'Banco B', 'App', 'Login', '2026-10-01T08:00:00'),
  ticket('4', 'Banco B', 'App', 'Relatórios', '2026-10-15T12:00:00'),
];
const ids = (list: Ticket[]) => list.map((t) => t.id);
const withFilters = (patch: Partial<ReportFilters>): ReportFilters => ({ ...NO_REPORT_FILTERS, ...patch });

describe('applyReportFilters', () => {
  it('sem filtros devolve tudo', () => {
    expect(ids(applyReportFilters(TICKETS, NO_REPORT_FILTERS))).toEqual(['1', '2', '3', '4']);
  });

  it('filtra por grupo empresarial, produto e categoria', () => {
    expect(ids(applyReportFilters(TICKETS, withFilters({ empresa: 'Banco B' })))).toEqual(['3', '4']);
    expect(ids(applyReportFilters(TICKETS, withFilters({ produto: 'Portal' })))).toEqual(['1', '2']);
    expect(ids(applyReportFilters(TICKETS, withFilters({ categoria: 'Login' })))).toEqual(['1', '3']);
  });

  it('combina os filtros (E lógico)', () => {
    expect(ids(applyReportFilters(TICKETS, withFilters({ empresa: 'Banco A', categoria: 'Login' })))).toEqual(['1']);
    expect(ids(applyReportFilters(TICKETS, withFilters({ produto: 'App', categoria: 'Pagamentos' })))).toEqual([]);
  });

  it('período: data inicial e final inclusive, o dia inteiro', () => {
    const f = withFilters({ dateFrom: dayjs('2026-09-20'), dateTo: dayjs('2026-10-01') });
    expect(ids(applyReportFilters(TICKETS, f))).toEqual(['2', '3']); // 20/09 23:30 entra; 01/10 08:00 entra
  });

  it('só data inicial ou só data final', () => {
    expect(ids(applyReportFilters(TICKETS, withFilters({ dateFrom: dayjs('2026-10-01') })))).toEqual(['3', '4']);
    expect(ids(applyReportFilters(TICKETS, withFilters({ dateTo: dayjs('2026-09-10') })))).toEqual(['1']);
  });

  it('período sem chamados devolve lista vazia', () => {
    expect(applyReportFilters(TICKETS, withFilters({ dateFrom: dayjs('2027-01-01') }))).toEqual([]);
  });
});

describe('countActiveFilters', () => {
  it('conta só os filtros diferentes do padrão', () => {
    expect(countActiveFilters(NO_REPORT_FILTERS)).toBe(0);
    expect(countActiveFilters(withFilters({ produto: 'App', dateFrom: dayjs('2026-09-01') }))).toBe(2);
  });

  it('ignora filtros fixos (empresa do cliente)', () => {
    expect(countActiveFilters(withFilters({ empresa: 'Banco A' }), { empresa: 'Banco A' })).toBe(0);
  });

  it('ALL é o valor de "sem filtro"', () => {
    expect(NO_REPORT_FILTERS.empresa).toBe(ALL);
  });
});
