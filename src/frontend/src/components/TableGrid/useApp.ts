// Estado e regras do <TableGrid />: ordenação, paginação e seleção.
import { useEffect, useMemo, useState } from 'react';

export type SortDir = 'asc' | 'desc';
export interface SortState { id: string; dir: SortDir }

interface SortableColumn<T> { id: string; sortValue?: (row: T) => string | number }

interface Params<T> {
  rows: T[];
  columns: SortableColumn<T>[];
  getRowId: (row: T) => string;
  initialRowsPerPage?: number;
  /** Quando muda (ex.: filtros), volta para a primeira página. */
  resetPageKey?: string;
  onSelectionChange?: (ids: string[]) => void;
}

export function useTableGrid<T>({ rows, columns, getRowId, initialRowsPerPage = 10, resetPageKey, onSelectionChange }: Params<T>) {
  const [sort, setSort] = useState<SortState | null>(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(initialRowsPerPage);
  const [selected, setSelected] = useState<string[]>([]);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const get = columns.find((c) => c.id === sort.id)?.sortValue;
    if (!get) return rows;
    const factor = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      const cmp = typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
      return cmp * factor;
    });
  }, [rows, columns, sort]);

  useEffect(() => { setPage(0); }, [resetPageKey, rows.length]);

  const lastPage = Math.max(0, Math.ceil(sorted.length / rowsPerPage) - 1);
  const safePage = Math.min(page, lastPage);
  const visible = sorted.slice(safePage * rowsPerPage, safePage * rowsPerPage + rowsPerPage);

  /** asc -> desc -> sem ordenação. */
  const toggleSort = (id: string) => setSort((cur) => {
    if (!cur || cur.id !== id) return { id, dir: 'asc' };
    return cur.dir === 'asc' ? { id, dir: 'desc' } : null;
  });

  const updateSelection = (ids: string[]) => { setSelected(ids); onSelectionChange?.(ids); };
  const pageIds = visible.map(getRowId);
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const someSelected = pageIds.some((id) => selected.includes(id)) && !allSelected;
  const toggleRow = (id: string) => updateSelection(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const togglePage = () => updateSelection(allSelected ? selected.filter((id) => !pageIds.includes(id)) : Array.from(new Set([...selected, ...pageIds])));

  return {
    sort, toggleSort, page: safePage, setPage, rowsPerPage,
    setRowsPerPage: (n: number) => { setRowsPerPage(n); setPage(0); },
    visible, total: sorted.length, selected, allSelected, someSelected, toggleRow, togglePage,
  };
}
