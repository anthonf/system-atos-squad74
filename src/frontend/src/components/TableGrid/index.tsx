// <TableGrid />: tabela do template de tela do DS — paginação, ordenação, seleção opcional e coluna de Ações no fim.
// Cabeçalho = table.headerBg, linhas alternadas = table.rowAlt (tokens do tema).
import React from 'react';
import {
  Checkbox, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TableSortLabel,
} from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { useTableGrid } from './useApp';

/** Estilo `sx` como objeto simples (sem array/função), para poder compor várias fontes de estilo. */
export type SxObject = Exclude<SxProps<Theme>, ReadonlyArray<unknown> | ((theme: Theme) => unknown)>;

export interface TableGridColumn<T> {
  id: string;
  header: string;
  render: (row: T) => React.ReactNode;
  /** Se informado, a coluna pode ser ordenada. */
  sortValue?: (row: T) => string | number;
  /** Esconde a coluna abaixo deste ponto de quebra (mobile). */
  hideBelow?: 'sm' | 'md';
  nowrap?: boolean;
  align?: 'left' | 'right';
  width?: number | string;
  cellSx?: SxObject;
}

interface TableGridProps<T> {
  rows: T[];
  columns: TableGridColumn<T>[];
  getRowId: (row: T) => string;
  ariaLabel: string;
  /** Ids das colunas visíveis (vindo do <ColumnSelector />); sem isso, todas. */
  visibleColumnIds?: string[];
  onRowClick?: (row: T) => void;
  rowSx?: (row: T) => SxObject;
  selectable?: boolean;
  onSelectionChange?: (ids: string[]) => void;
  /** Coluna de Ações no fim da tabela. */
  actionsHeader?: string;
  renderActions?: (row: T) => React.ReactNode;
  resetPageKey?: string;
  initialRowsPerPage?: number;
}

const hideSx = (below?: 'sm' | 'md') => (below === 'sm' ? { display: { xs: 'none', sm: 'table-cell' } } : below === 'md' ? { display: { xs: 'none', md: 'table-cell' } } : {});

export default function TableGrid<T>({
  rows, columns, getRowId, ariaLabel, visibleColumnIds, onRowClick, rowSx, selectable, onSelectionChange,
  actionsHeader, renderActions, resetPageKey, initialRowsPerPage,
}: TableGridProps<T>) {
  const { t } = useTranslation();
  const shown = visibleColumnIds ? columns.filter((c) => visibleColumnIds.includes(c.id)) : columns;
  const grid = useTableGrid<T>({ rows, columns: shown, getRowId, resetPageKey, initialRowsPerPage, onSelectionChange });
  const headCell = { fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' as const, color: 'text.secondary' };

  return (
    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <TableContainer>
        <Table size="medium" aria-label={ariaLabel} sx={{ '& th, & td': { px: { xs: 1, sm: 2 } } }}>
          <TableHead>
            <TableRow>
              {selectable && (
                <TableCell padding="checkbox" sx={headCell}>
                  <Checkbox size="small" checked={grid.allSelected} indeterminate={grid.someSelected} onChange={grid.togglePage}
                    inputProps={{ 'aria-label': t('grid.selectAll') }} />
                </TableCell>
              )}
              {shown.map((c) => {
                const active = grid.sort?.id === c.id;
                return (
                  <TableCell key={c.id} align={c.align} width={c.width} sortDirection={active ? grid.sort!.dir : false} sx={{ ...headCell, ...hideSx(c.hideBelow) }}>
                    {c.sortValue ? (
                      <TableSortLabel active={active} direction={active ? grid.sort!.dir : 'asc'} onClick={() => grid.toggleSort(c.id)}>
                        {c.header}
                      </TableSortLabel>
                    ) : c.header}
                  </TableCell>
                );
              })}
              {renderActions && <TableCell align="right" sx={headCell}>{actionsHeader ?? t('grid.actions')}</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {grid.visible.map((row) => {
              const id = getRowId(row);
              return (
                <TableRow key={id} hover selected={grid.selected.includes(id)} onClick={onRowClick ? () => onRowClick(row) : undefined}
                  sx={[{ cursor: onRowClick ? 'pointer' : 'default', '& td': { py: 1.5 } }, ...(rowSx ? [rowSx(row)] : [])]}>
                  {selectable && (
                    <TableCell padding="checkbox" onClick={(e) => e.stopPropagation()}>
                      <Checkbox size="small" checked={grid.selected.includes(id)} onChange={() => grid.toggleRow(id)}
                        inputProps={{ 'aria-label': t('grid.selectRow', { id }) }} />
                    </TableCell>
                  )}
                  {shown.map((c) => (
                    <TableCell key={c.id} align={c.align} sx={[{ whiteSpace: c.nowrap ? 'nowrap' : 'normal' }, hideSx(c.hideBelow), ...(c.cellSx ? [c.cellSx] : [])]}>
                      {c.render(row)}
                    </TableCell>
                  ))}
                  {renderActions && <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>{renderActions(row)}</TableCell>}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      <TablePagination component="div" count={grid.total} page={grid.page} onPageChange={(_, p) => grid.setPage(p)}
        rowsPerPage={grid.rowsPerPage} onRowsPerPageChange={(e) => grid.setRowsPerPage(Number(e.target.value))}
        rowsPerPageOptions={[5, 10, 25]} labelRowsPerPage={t('grid.rowsPerPage')}
        getItemAriaLabel={(type: 'first' | 'last' | 'next' | 'previous') => t(`grid.pagination.${type}`)}
        labelDisplayedRows={({ from, to, count }) => t('grid.displayedRows', { from, to, total: count })}
        sx={{ borderTop: 1, borderColor: 'divider', '& .MuiTablePagination-toolbar': { minHeight: 48 } }} />
    </Paper>
  );
}
