// <ColumnSelector />: escolha das colunas visíveis da tabela; a escolha é persistida por tela (ver useApp.ts).
import React from 'react';
import { Button, Checkbox, FormControlLabel, FormGroup, Popover, Stack, Typography } from '@mui/material';
import { ViewColumnOutlined } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import ActionIconButton from '../Options/ActionIconButton';
import { useColumnSelectorPanel } from './useApp';

export interface SelectableColumn {
  id: string;
  label: string;
  /** Coluna que não pode ser ocultada. */
  required?: boolean;
}

interface ColumnSelectorProps {
  columns: SelectableColumn[];
  value: string[];
  onChange: (ids: string[]) => void;
  onReset: () => void;
}

export default function ColumnSelector({ columns, value, onChange, onReset }: ColumnSelectorProps) {
  const { t } = useTranslation();
  const { anchor, open, openPanel, closePanel } = useColumnSelectorPanel();

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <>
      <ActionIconButton label={t('columns.button')} icon={<ViewColumnOutlined fontSize="small" />} active={open}
        aria-haspopup="dialog" aria-expanded={open} onClick={(e) => openPanel(e.currentTarget)} />
      <Popover open={open} anchorEl={anchor} onClose={closePanel}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { p: 2, minWidth: 240 }, role: 'dialog', 'aria-label': t('columns.title') }}>
        <Typography variant="h2" sx={{ mb: 1 }}>{t('columns.title')}</Typography>
        <FormGroup>
          {columns.map((c) => (
            <FormControlLabel key={c.id} label={c.label} disabled={c.required}
              control={<Checkbox size="small" checked={value.includes(c.id)} onChange={() => toggle(c.id)} />} />
          ))}
        </FormGroup>
        <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1 }}>
          <Button size="small" onClick={onReset}>{t('columns.restore')}</Button>
        </Stack>
      </Popover>
    </>
  );
}
