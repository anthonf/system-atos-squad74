// <ResumeBar />: cards de totalizadores (contagens, somas) do template de tela do DS.
import React from 'react';
import { Box } from '@mui/material';
import type { SvgIconComponent } from '@mui/icons-material';
import type { ToneKey } from '../../types';
import { StatTile } from '../ui';

export interface ResumeItem {
  id: string;
  label: string;
  value: React.ReactNode;
  detail: React.ReactNode;
  tone?: ToneKey | 'neutral';
  icon: SvgIconComponent;
}

export default function ResumeBar({ items, ariaLabel }: { items: ResumeItem[]; ariaLabel: string }) {
  return (
    <Box component="section" aria-label={ariaLabel}
      sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fit, minmax(220px, 1fr))' }, gap: 1.5, mb: 3 }}>
      {items.map(({ id, ...item }) => <StatTile key={id} {...item} />)}
    </Box>
  );
}
