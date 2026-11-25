// Botão quadrado só com ícone, usado na barra de ações (recarregar, filtro, colunas, exportar).
import React from 'react';
import { IconButton, Tooltip } from '@mui/material';

interface ActionIconButtonProps extends Omit<React.ComponentProps<typeof IconButton>, 'children'> {
  label: string;
  icon: React.ReactNode;
  /** Destaque (ex.: filtro ativo). */
  active?: boolean;
}

export default function ActionIconButton({ label, icon, active, sx, ...rest }: ActionIconButtonProps) {
  return (
    <Tooltip title={label}>
      <IconButton
        aria-label={label}
        {...rest}
        sx={[
          {
            width: 42, height: 42, borderRadius: 2, border: 1, flexShrink: 0, bgcolor: 'background.paper',
            borderColor: active ? 'primary.main' : 'divider', color: active ? 'primary.main' : 'text.secondary',
          },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        {icon}
      </IconButton>
    </Tooltip>
  );
}
