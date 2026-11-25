// Modal de filtros da fila (DS: "Modais — filtros, cadastro/edição e detalhes").
import React, { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { useTranslation } from 'react-i18next';
import { DATE_FORMAT } from '../../dates';
import type { Dayjs } from '../../dates';
import { STATUS } from '../../data';
import type { StatusKey } from '../../types';
import { NO_FILTERS } from './useApp';
import type { TicketFilters } from './useApp';

interface FiltersDialogProps {
  value: TicketFilters;
  produtos: string[];
  onApply: (filters: TicketFilters) => void;
  onClose: () => void;
}

export default function FiltersDialog({ value, produtos, onApply, onClose }: FiltersDialogProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<TicketFilters>(value);
  const set = <K extends keyof TicketFilters>(key: K, v: TicketFilters[K]) => setDraft((d) => ({ ...d, [key]: v }));

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="filters-title">
      <DialogTitle id="filters-title" sx={{ fontSize: 16, fontWeight: 600 }}>{t('tickets.filters')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField select size="small" fullWidth label={t('tickets.filterStatus')} value={draft.status} onChange={(e) => set('status', e.target.value as StatusKey | 'todos')}>
            <MenuItem value="todos">{t('tickets.allStatus')}</MenuItem>
            {(Object.keys(STATUS) as StatusKey[]).map((k) => <MenuItem key={k} value={k}>{t(`status.${k}`)}</MenuItem>)}
          </TextField>
          <TextField select size="small" fullWidth label={t('tickets.filterProduct')} value={draft.produto} onChange={(e) => set('produto', e.target.value)}>
            <MenuItem value="todos">{t('tickets.allProducts')}</MenuItem>
            {produtos.map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
          </TextField>
          <DatePicker label={t('tickets.openedFrom')} value={draft.dateFrom} onChange={(v: Dayjs | null) => set('dateFrom', v)} format={DATE_FORMAT}
            maxDate={draft.dateTo ?? undefined} slotProps={{ textField: { size: 'small', fullWidth: true }, field: { clearable: true, onClear: () => set('dateFrom', null) } }} />
          <DatePicker label={t('tickets.openedTo')} value={draft.dateTo} onChange={(v: Dayjs | null) => set('dateTo', v)} format={DATE_FORMAT}
            minDate={draft.dateFrom ?? undefined} slotProps={{ textField: { size: 'small', fullWidth: true }, field: { clearable: true, onClear: () => set('dateTo', null) } }} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={() => setDraft(NO_FILTERS)}>{t('tickets.clearFilters')}</Button>
        <Button variant="outlined" onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="contained" onClick={() => { onApply(draft); onClose(); }}>{t('tickets.applyFilters')}</Button>
      </DialogActions>
    </Dialog>
  );
}
