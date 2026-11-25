// <Options />: barra de ações do template de tela do DS.
// Botão primário à esquerda; busca rápida e ações secundárias (recarregar, filtro, colunas, exportar) à direita.
import React from 'react';
import { Button, InputAdornment, Stack, TextField } from '@mui/material';
import { Search } from '@mui/icons-material';
import ActionIconButton from './ActionIconButton';

export interface OptionsAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  /** Para botões que abrem painel/modal. */
  haspopup?: 'dialog';
}

interface OptionsProps {
  primary?: { label: string; icon?: React.ReactNode; onClick: () => void };
  search?: { value: string; onChange: (value: string) => void; placeholder: string; ariaLabel: string };
  actions?: OptionsAction[];
  /** Elementos extras no fim da barra (ex.: <ColumnSelector />). */
  endSlot?: React.ReactNode;
}

export default function Options({ primary, search, actions = [], endSlot }: OptionsProps) {
  return (
    <Stack direction={{ xs: 'column', md: 'row' }} alignItems={{ xs: 'stretch', md: 'center' }} justifyContent="space-between" spacing={1.5} sx={{ mb: 1.5 }}>
      {primary ? <Button variant="contained" startIcon={primary.icon} onClick={primary.onClick} sx={{ alignSelf: { xs: 'stretch', md: 'auto' } }}>{primary.label}</Button> : <span />}

      <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0, flex: { md: '0 1 560px' } }}>
        {search && (
          <TextField
            value={search.value} onChange={(e) => search.onChange(e.target.value)} placeholder={search.placeholder}
            size="small" fullWidth type="search" inputProps={{ 'aria-label': search.ariaLabel }}
            InputProps={{ startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> }}
            sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', height: 42 } }}
          />
        )}
        {actions.map((a) => (
          <ActionIconButton key={a.id} label={a.label} icon={a.icon} active={a.active} onClick={a.onClick} aria-haspopup={a.haspopup} />
        ))}
        {endSlot}
      </Stack>
    </Stack>
  );
}
