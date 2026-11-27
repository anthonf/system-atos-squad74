// Chips de filtro: filtros ativos, alinhados à direita, cada um removível.
import React from 'react';
import { Chip, Stack } from '@mui/material';
import { Cancel } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';

export interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export default function FilterChips({ filters }: { filters: FilterChip[] }) {
  const { t } = useTranslation();
  if (filters.length === 0) return null;
  return (
    <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1} justifyContent="flex-end" sx={{ mb: 1.5 }}>
      {filters.map((f) => (
        <Chip key={f.key} label={f.label} onDelete={f.onRemove} size="small" variant="outlined"
          deleteIcon={<Cancel titleAccess={t('grid.removeFilter', { name: f.label })} />} />
      ))}
    </Stack>
  );
}
