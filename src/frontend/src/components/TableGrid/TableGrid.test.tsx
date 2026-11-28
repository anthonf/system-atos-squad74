// <TableGrid />: ordenação (asc -> desc -> sem ordem) e paginação.
import React from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider } from '@mui/material/styles';
import i18n from '../../i18n';
import { buildTheme } from '../../theme';
import TableGrid from './index';
import type { TableGridColumn } from './index';

interface Row { id: string; nome: string; idade: number }

const ROWS: Row[] = [
  { id: '1', nome: 'Carla', idade: 41 },
  { id: '2', nome: 'Ana', idade: 29 },
  { id: '3', nome: 'Bruno', idade: 35 },
];
const COLUMNS: TableGridColumn<Row>[] = [
  { id: 'nome', header: 'Nome', sortValue: (r) => r.nome, render: (r) => r.nome },
  { id: 'idade', header: 'Idade', sortValue: (r) => r.idade, render: (r) => String(r.idade) },
];

const renderGrid = (rows: Row[] = ROWS) => render(
  <ThemeProvider theme={buildTheme('light')}>
    <TableGrid<Row> rows={rows} columns={COLUMNS} getRowId={(r) => r.id} ariaLabel="Pessoas" initialRowsPerPage={5} />
  </ThemeProvider>,
);

/** Nomes na ordem em que aparecem na tabela (ignora a linha do cabeçalho). */
const names = () => screen.getAllByRole('row').slice(1).map((row: HTMLElement) => row.textContent?.match(/Ana|Bruno|Carla/)?.[0]);

describe('TableGrid', () => {
  beforeAll(async () => { await i18n.changeLanguage('pt'); });

  it('mostra as linhas na ordem recebida', () => {
    renderGrid();
    expect(names()).toEqual(['Carla', 'Ana', 'Bruno']);
  });

  it('ordena ao clicar no cabeçalho: crescente, decrescente e volta ao original', async () => {
    const u = userEvent.setup();
    renderGrid();

    await u.click(screen.getByRole('button', { name: 'Nome' }));
    expect(names()).toEqual(['Ana', 'Bruno', 'Carla']);

    await u.click(screen.getByRole('button', { name: 'Nome' }));
    expect(names()).toEqual(['Carla', 'Bruno', 'Ana']);

    await u.click(screen.getByRole('button', { name: 'Nome' }));
    expect(names()).toEqual(['Carla', 'Ana', 'Bruno']);
  });

  it('ordena números pelo valor e não pelo texto', async () => {
    const u = userEvent.setup();
    renderGrid();
    await u.click(screen.getByRole('button', { name: 'Idade' }));
    expect(names()).toEqual(['Ana', 'Bruno', 'Carla']); // 29, 35, 41
  });

  it('pagina: 5 linhas por página, com o total no rodapé', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: String(i), nome: `Pessoa ${i}`, idade: i }));
    renderGrid(many);
    expect(screen.getAllByRole('row').length - 1).toBe(5);
    expect(screen.getByText('1–5 de 12')).toBeInTheDocument();
  });
});
