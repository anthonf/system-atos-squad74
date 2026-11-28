import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { expect, it, vi } from 'vitest';
import { Workbook } from 'exceljs-community';
import i18n from '../i18n';
import { ticketFixture } from '../test/fixtures';
import { buildTheme } from '../theme';
import Reports from './Reports';

vi.mock('recharts', () => ({ ResponsiveContainer: () => null, BarChart: () => null, Bar: () => null, CartesianGrid: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null }));

it('combina filtros, inclui as datas limite e limpa todos os filtros', async () => {
  await i18n.changeLanguage('pt');
  const tickets = [
    ticketFixture({ id: 'A', empresa: 'Grupo A', produto: 'Produto A', categoria: 'Categoria A', abertura: '2025-05-10T12:00:00' }),
    ticketFixture({ id: 'B', empresa: 'Grupo A', produto: 'Produto A', categoria: 'Categoria A', abertura: '2025-05-11T12:00:00' }),
    ticketFixture({ id: 'C', empresa: 'Grupo B', produto: 'Produto B', categoria: 'Categoria B', abertura: '2025-05-10T12:00:00' }),
  ];
  render(<ThemeProvider theme={buildTheme('light')}><Reports tickets={tickets} role="supervisor" user={{ role: 'supervisor', nome: 'Supervisor', empresa: null }} /></ThemeProvider>);
  const select = (label: string, option: string) => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: option }));
  };
  select('Grupo empresa', 'Grupo A');
  select('Produto', 'Produto A');
  select('Categoria', 'Categoria A');
  fireEvent.change(screen.getByLabelText('Data inicial'), { target: { value: '2025-05-10' } });
  fireEvent.change(screen.getByLabelText('Data final'), { target: { value: '2025-05-10' } });
  expect(screen.getByRole('img', { name: /Produto A: 1/ })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Data final'), { target: { value: '2025-05-09' } });
  expect(screen.getByText(/A data final deve ser/)).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Nenhum chamado');
  fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
  expect(screen.getByRole('img', { name: /Produto A: 2.*Produto B: 1/ })).toBeInTheDocument();
  expect(screen.getByLabelText('Data inicial')).toHaveValue('');
});

it('exporta apenas chamados filtrados e autorizados com a apuração oficial de SLA', async () => {
  await i18n.changeLanguage('pt');
  const resultado = { prazo: '2025-05-10T13:00:00Z', momentoEfetivo: null, estado: 'Violado' as const, atrasoSegundos: 30, antecedenciaSegundos: null, motivo: null };
  const tickets = [
    ticketFixture({ id: 'AUTORIZADO', grupoEmpresaId: 1, produto: 'Produto A', assunto: '=1+1; "teste"', apuracaoSla: { avaliadoEm: '2025-05-10T14:00:00Z', resposta: resultado, resolucao: { ...resultado, estado: 'Pendente' }, historicoCompleto: true, ciclos: [] } }),
    ticketFixture({ id: 'OUTRO-PRODUTO', grupoEmpresaId: 1, produto: 'Produto B' }),
    ticketFixture({ id: 'OUTRO-GRUPO', grupoEmpresaId: 2, produto: 'Produto A' }),
  ];
  const createObjectURL = vi.fn((_blob: Blob) => 'blob:report');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  try {
    render(<ThemeProvider theme={buildTheme('light')}><Reports tickets={tickets} role="cliente" user={{ role: 'cliente', nome: 'Cliente', empresa: 'Banco', grupoEmpresaId: 1 }} /></ThemeProvider>);
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Produto' }));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Produto A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exportar relatório' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledOnce());
    const blob = createObjectURL.mock.calls[0][0];
    const buffer = await new Promise<ArrayBuffer>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as ArrayBuffer); reader.readAsArrayBuffer(blob); });
    const workbook = new Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.worksheets[0];
    expect(sheet.rowCount).toBe(2);
    expect(sheet.getCell('A2').value).toBe('AUTORIZADO');
    expect(sheet.getCell('B2').value).toBe('=1+1; "teste"');
    expect(sheet.getCell('J2').value).toBe('Violado');
    expect(sheet.getCell('M2').value).toBe('Pendente');
    expect(sheet.getCell('K2').value).toBeInstanceOf(Date);
    expect(sheet.getCell('K2').numFmt).toBe('dd/mm/yyyy hh:mm');
    expect(sheet.getCell('J2').fill).toMatchObject({ fgColor: { argb: 'FFFCE8E8' } });
    expect(sheet.getCell('A1').font.bold).toBe(true);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(sheet.autoFilter).toBeTruthy();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:report');
    fireEvent.change(screen.getByLabelText('Data inicial'), { target: { value: '2099-01-01' } });
    expect(screen.getByRole('button', { name: 'Exportar relatório' })).toBeDisabled();
  } finally {
    click.mockRestore();
    vi.unstubAllGlobals();
  }
});
