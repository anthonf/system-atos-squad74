// Seletor de idioma (PT / EN / ES). `variant="menu"`: botão de ícone com menu (barra superior); padrão: grupo de botões (login).
import React, { useState } from 'react';
import { IconButton, Menu, MenuItem, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { TranslateOutlined } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { LANGS, LANG_NAMES } from '../i18n';
import type { Lang } from '../i18n';

interface LanguageSwitcherProps {
  variant?: 'buttons' | 'menu';
}

export default function LanguageSwitcher({ variant = 'buttons' }: LanguageSwitcherProps) {
  const { t, i18n } = useTranslation();
  const current: Lang = (LANGS as readonly string[]).includes(i18n.language) ? (i18n.language as Lang) : 'pt';
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const change = (lang: Lang) => { void i18n.changeLanguage(lang); setAnchor(null); };

  if (variant === 'menu') {
    return (
      <>
        <IconButton aria-label={`${t('common.language')}: ${LANG_NAMES[current]}`} aria-haspopup="menu" aria-expanded={Boolean(anchor)}
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{ border: 1, borderColor: 'divider', width: { xs: 44, md: 36 }, height: { xs: 44, md: 36 } }}>
          <TranslateOutlined fontSize="small" />
        </IconButton>
        <Menu open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
          {LANGS.map((l) => (
            <MenuItem key={l} selected={l === current} lang={l} onClick={() => change(l)}>{LANG_NAMES[l]}</MenuItem>
          ))}
        </Menu>
      </>
    );
  }

  return (
    <ToggleButtonGroup exclusive size="small" value={current} aria-label={t('common.language')}
      onChange={(_, value: Lang | null) => { if (value) void i18n.changeLanguage(value); }}
      sx={{ '& .MuiToggleButton-root': { px: 1.25, py: 0.25, fontSize: 11, fontWeight: 700, minHeight: 28 } }}>
      {LANGS.map((l) => (
        <ToggleButton key={l} value={l} aria-label={LANG_NAMES[l]} title={LANG_NAMES[l]}>{l.toUpperCase()}</ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
