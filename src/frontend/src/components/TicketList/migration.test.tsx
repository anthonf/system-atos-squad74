import React from 'react';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { ticketFixture } from '../../test/fixtures';
import { buildTheme } from '../../theme';
import type { Session } from '../../types';
import TicketList from './index';
import { useTicketList, type TicketListProps } from './useApp';

const user: Session = { usuarioId: 1, grupoEmpresaId: 1, nome: 'Cliente', empresa: 'Banco', role: 'cliente' };
const props = (extra: Partial<TicketListProps> = {}): TicketListProps => ({
  tickets: [ticketFixture()], role: 'cliente', user, loading: false, error: false,
  onRefresh: vi.fn().mockResolvedValue(undefined), onOpen: vi.fn(), onNew: vi.fn(), ...extra,
});

beforeEach(async () => { localStorage.clear(); await i18n.changeLanguage('pt'); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('atualizar chama a integração existente e acompanha o carregamento da API', () => {
  const input = props({ loading: true });
  const { result } = renderHook(() => useTicketList(input));
  act(() => { void result.current.refresh(); });
  expect(input.onRefresh).toHaveBeenCalledOnce();
  expect(result.current.refreshing).toBe(true);
});

it('exporta apenas o filtro do grupo autorizado e neutraliza fórmulas no CSV', async () => {
  const ticket = ticketFixture({ assunto: '=1+1; "teste"', grupoEmpresaId: 1 });
  const input = props({ tickets: [ticket, ticketFixture({ id: 'OUTRO-GRUPO', grupoEmpresaId: 2, empresa: ticket.empresa }), ticketFixture({ id: 'OUTRO-FILTRO' })] });
  const createObjectURL = vi.fn((_blob: Blob) => 'blob:export');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const { result } = renderHook(() => useTicketList(input));
  act(() => result.current.setQ(ticket.id));
  act(() => result.current.exportCsv());
  const blob = createObjectURL.mock.calls[0][0] as Blob;
  const csv = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
  expect(csv).toContain(ticket.id);
  expect(csv).toContain('"\'=1+1; ""teste"""');
  expect(csv).not.toContain('OUTRO-GRUPO');
  expect(csv).not.toContain('OUTRO-FILTRO');
  expect(csv.split('\r\n')).toHaveLength(2);
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:export');
});

it('oferece produtos reais e aplica os filtros somente ao confirmar o modal', () => {
  render(<ThemeProvider theme={buildTheme('light')}>
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <TicketList {...props({ tickets: [ticketFixture({ produto: 'Produto real' }), ticketFixture({ id: 'SEGUNDO', produto: 'Outro produto' }), ticketFixture({ id: 'EXTERNO', grupoEmpresaId: 2, produto: 'Produto de outro grupo' })] })} />
    </LocalizationProvider>
  </ThemeProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
  const dialog = screen.getByRole('dialog', { name: 'Filtros' });
  fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: 'Produto' }));
  expect(screen.queryByRole('option', { name: 'Produto de outro grupo' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('option', { name: 'Produto real' }));
  expect(screen.getByText('SEGUNDO')).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Aplicar' }));
  expect(screen.queryByRole('button', { name: i18n.t('tickets.openTicket', { id: 'SEGUNDO' }) })).not.toBeInTheDocument();
});
