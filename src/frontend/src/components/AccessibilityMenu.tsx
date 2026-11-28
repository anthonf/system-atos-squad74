import { useState } from 'react';
import { AccessibilityNew } from '@mui/icons-material';
import { Fab, ListItemText, Menu, MenuItem, Switch } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { AccessibilitySettings } from '../accessibility';

export default function AccessibilityMenu(settings: AccessibilitySettings) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return <>
    <Fab size="small" color="primary" aria-label={t('accessibility.menu')} title={t('accessibility.menu')}
      aria-haspopup="menu" aria-expanded={Boolean(anchor)} onClick={e => setAnchor(e.currentTarget)}
      sx={{ position: 'fixed', left: 16, bottom: 16, zIndex: 1200 }}><AccessibilityNew /></Fab>
    <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
      anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      slotProps={{ paper: { sx: { maxHeight: 'calc(100dvh - 32px)', maxWidth: 'calc(100vw - 32px)' } } }}
      MenuListProps={{ 'aria-label': t('accessibility.menu') }}>
      <MenuItem role="menuitemcheckbox" aria-checked={settings.contrast} onClick={settings.toggleContrast}>
        <ListItemText>{t('accessibility.contrast')}</ListItemText><Switch checked={settings.contrast} tabIndex={-1} aria-hidden />
      </MenuItem>
      <MenuItem disabled={settings.size >= 150} onClick={settings.increase}>{t('accessibility.increase')}</MenuItem>
      <MenuItem disabled={settings.size <= 100} onClick={settings.decrease}>{t('accessibility.decrease')}</MenuItem>
      <MenuItem disabled>{t('accessibility.size', { size: settings.size })}</MenuItem>
      <MenuItem onClick={settings.reset}>{t('accessibility.reset')}</MenuItem>
    </Menu>
  </>;
}
