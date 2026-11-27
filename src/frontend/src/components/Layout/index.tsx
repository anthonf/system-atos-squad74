// Casca da aplicação no padrão do DS: menu lateral (Drawer) e barra superior (AppBar).
// Menu: rótulo "SERVIÇOS", grupos recolhíveis. Topo: idioma, tema, notificações e usuário (com Sair).
import React from 'react';
import {
  AppBar, Avatar, Badge, Box, Breadcrumbs, Button, Collapse, Divider, Drawer, IconButton, List, ListItemButton, ListItemIcon,
  ListItemText, Menu, MenuItem, Popover, Stack, Toolbar, Typography,
} from '@mui/material';
import { NavLink } from 'react-router-dom';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import {
  Close, DarkModeOutlined, ExpandLess, ExpandMore, LightModeOutlined, Logout, Menu as MenuIcon, NotificationsNone, ShieldOutlined,
} from '@mui/icons-material';
import { MONO } from '../../theme';
import type { AppNotification, Session, ThemeMode } from '../../types';
import LanguageSwitcher from '../LanguageSwitcher';
import { BrandMark, visuallyHidden } from '../ui';
import { useAnchorMenu, useNavGroups } from './useApp';

export const DRAWER_WIDTH = 256;

/* ------------------------------- Menu lateral ------------------------------ */

interface SidebarContentProps {
  session: Session;
  onClose?: () => void;
}

function SidebarContent({ session, onClose }: SidebarContentProps) {
  const { atos } = useTheme();
  const { t } = useTranslation();
  const nav = useNavGroups(session);
  const soft = { color: atos.menuText, opacity: 0.75 };

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', color: atos.menuText }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ px: 2.5, pt: 3, pb: 2.5, borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
        <Box>
          <BrandMark onDark width={150} />
          <Stack direction="row" alignItems="center" spacing={0.75} mt={1.5} sx={soft}>
            <ShieldOutlined sx={{ fontSize: 13 }} />
            <Typography variant="caption" sx={{ color: 'inherit' }}>{t('nav.secure')}</Typography>
          </Stack>
        </Box>
        {onClose && <IconButton aria-label={t('nav.closeMenu')} onClick={onClose} sx={{ color: atos.menuText, mt: -0.5, mr: -1 }}><Close /></IconButton>}
      </Stack>

      <Typography variant="overline" component="p" sx={{ ...soft, px: 3, mt: 2.5, mb: 0.5, fontSize: 12, letterSpacing: '0.12em' }}>{t('nav.services')}</Typography>
      <List component="nav" aria-label={t('a11y.mainMenu')} sx={{ px: 1.5 }}>
        {nav.groups.map((group) => {
          const GroupIcon = group.icon;
          const open = nav.isOpen(group.id);
          return (
            <Box key={group.id} sx={{ mb: 0.5 }}>
              <ListItemButton onClick={() => nav.toggle(group.id)} aria-expanded={open} aria-controls={`nav-group-${group.id}`}
                sx={{ borderRadius: 2, color: atos.menuText, '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' } }}>
                <ListItemIcon sx={{ minWidth: 36, color: 'inherit' }}><GroupIcon fontSize="small" /></ListItemIcon>
                <ListItemText primary={group.label} primaryTypographyProps={{ fontSize: 14, fontWeight: 600 }} />
                {open ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" />}
              </ListItemButton>
              <Collapse in={open} timeout="auto" unmountOnExit>
                <List disablePadding id={`nav-group-${group.id}`}>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <ListItemButton key={item.path} component={NavLink} to={item.path} onClick={onClose}
                        sx={{
                          borderRadius: 2, mb: 0.25, pl: 4.5, color: atos.menuText, opacity: 0.85,
                          '&.active, &.active:hover': { bgcolor: 'rgba(255,255,255,0.16)', opacity: 1 },
                          '&:hover': { bgcolor: 'rgba(255,255,255,0.08)', opacity: 1 },
                        }}>
                        <ListItemIcon sx={{ minWidth: 32, color: 'inherit' }}><Icon fontSize="small" /></ListItemIcon>
                        <ListItemText primary={item.label} primaryTypographyProps={{ fontSize: 13, fontWeight: 500 }} />
                      </ListItemButton>
                    );
                  })}
                </List>
              </Collapse>
            </Box>
          );
        })}
      </List>
    </Box>
  );
}

interface SidebarProps {
  session: Session;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export function Sidebar({ session, mobileOpen, onMobileClose }: SidebarProps) {
  const { atos } = useTheme();
  const paper = { width: DRAWER_WIDTH, maxWidth: '88vw', background: atos.menuGradient, border: 0, boxSizing: 'border-box', '& *:focus-visible': { outlineColor: '#ffffff' } };
  return (
    <>
      <Drawer variant="temporary" open={mobileOpen} onClose={onMobileClose} ModalProps={{ keepMounted: true }}
        sx={{ display: { xs: 'block', md: 'none' }, '& .MuiDrawer-paper': paper }}>
        <SidebarContent session={session} onClose={onMobileClose} />
      </Drawer>
      <Drawer variant="permanent" open
        sx={{ display: { xs: 'none', md: 'block' }, width: DRAWER_WIDTH, flexShrink: 0, '& .MuiDrawer-paper': paper }}>
        <SidebarContent session={session} />
      </Drawer>
    </>
  );
}

/* ------------------------------ Barra superior ----------------------------- */

interface TopBarProps {
  session: Session;
  notifications: AppNotification[];
  unreadCount: number;
  onOpenNav: () => void;
  onMarkAllRead: () => void;
  onMarkOneRead: (id: number) => void;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  onLogout: () => void;
}

export function TopBar({ session, notifications, unreadCount, onOpenNav, onMarkAllRead, onMarkOneRead, themeMode, setThemeMode, onLogout }: TopBarProps) {
  const { t } = useTranslation();
  const bell = useAnchorMenu();
  const userMenu = useAnchorMenu();
  const initials = session.nome.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  const context = session.role === 'cliente' ? session.empresa : t(`nav.context.${session.role}`);
  const iconBtn = { border: 1, borderColor: 'divider', width: { xs: 44, md: 36 }, height: { xs: 44, md: 36 } };

  return (
    <AppBar position="sticky" color="inherit" elevation={0} sx={{ bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
      <Toolbar sx={{ minHeight: 66, px: { xs: 1.5, md: 5 }, gap: { xs: 1, md: 2 } }}>
        <IconButton aria-label={t('nav.openMenu')} onClick={onOpenNav} sx={{ display: { md: 'none' }, ml: -0.5 }}><MenuIcon /></IconButton>
        <Box sx={{ display: { xs: 'none', sm: 'block', md: 'none' } }}><BrandMark onDark={themeMode === 'dark'} width={110} /></Box>

        <Breadcrumbs separator="•" sx={{ display: { xs: 'none', md: 'block' }, '& .MuiBreadcrumbs-separator': { color: 'primary.main', fontSize: 10 } }}>
          <Typography variant="caption">{t('nav.breadcrumbRoot')}</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>{context}</Typography>
        </Breadcrumbs>

        <Stack direction="row" alignItems="center" spacing={{ xs: 0.75, md: 1.25 }} sx={{ ml: 'auto' }}>
          <LanguageSwitcher variant="menu" />
          <IconButton aria-label={themeMode === 'light' ? t('nav.themeDark') : t('nav.themeLight')} title={themeMode === 'light' ? t('nav.themeDark') : t('nav.themeLight')}
            onClick={() => setThemeMode(themeMode === 'light' ? 'dark' : 'light')} sx={iconBtn}>
            {themeMode === 'light' ? <DarkModeOutlined fontSize="small" /> : <LightModeOutlined fontSize="small" />}
          </IconButton>
          <IconButton aria-label={unreadCount > 0 ? t('a11y.notificationsUnread', { n: unreadCount }) : t('notifications.title')}
            aria-haspopup="dialog" aria-expanded={bell.open} onClick={(e) => bell.openMenu(e.currentTarget)} sx={iconBtn}>
            <Badge color="primary" variant="dot" invisible={unreadCount === 0}><NotificationsNone fontSize="small" /></Badge>
          </IconButton>

          <Button onClick={(e) => userMenu.openMenu(e.currentTarget)} aria-haspopup="menu" aria-expanded={userMenu.open} aria-label={t('nav.userMenu', { name: session.nome })}
            sx={{ textTransform: 'none', color: 'text.primary', px: 0.5, minWidth: 0, gap: 1.25 }}>
            <Avatar aria-hidden sx={{ width: 32, height: 32, fontSize: 12, fontWeight: 700, color: (th) => th.atos.onBrand, bgcolor: (th) => th.atos.brandPrimary }}>{initials}</Avatar>
            <Box sx={{ display: { xs: 'none', sm: 'block' }, textAlign: 'left' }}>
              <Typography sx={{ fontSize: 12, fontWeight: 600, lineHeight: 1.3, textTransform: 'uppercase' }}>{session.nome}</Typography>
              <Typography variant="caption" sx={{ display: 'block', textTransform: 'uppercase', lineHeight: 1.2 }}>{t(`nav.roleLabels.${session.role}`)}</Typography>
            </Box>
          </Button>
        </Stack>

        <Menu open={userMenu.open} anchorEl={userMenu.anchor} onClose={userMenu.closeMenu}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
          <Box sx={{ px: 2, py: 1.25, maxWidth: 280 }}>
            <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{session.nome}</Typography>
            <Typography variant="caption" sx={{ display: 'block', overflowWrap: 'anywhere' }}>{session.role === 'cliente' ? session.empresa : session.email}</Typography>
          </Box>
          <Divider />
          <MenuItem onClick={() => { userMenu.closeMenu(); onLogout(); }}>
            <ListItemIcon><Logout fontSize="small" /></ListItemIcon>
            {t('nav.logout')}
          </MenuItem>
        </Menu>

        <Popover open={bell.open} anchorEl={bell.anchor} onClose={bell.closeMenu}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          PaperProps={{ sx: { width: 'min(320px, calc(100vw - 24px))', mt: 1 } }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2, py: 1.5 }}>
            <Typography variant="h3" sx={{ fontSize: 13 }}>{t('notifications.title')}</Typography>
            {unreadCount > 0 && <Button size="small" onClick={onMarkAllRead} sx={{ minHeight: 0, fontSize: 12 }}>{t('notifications.markAll')}</Button>}
          </Stack>
          <Divider />
          {notifications.length === 0 ? (
            <Typography sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>{t('notifications.empty')}</Typography>
          ) : (
            <List disablePadding sx={{ maxHeight: 340, overflow: 'auto' }}>
              {notifications.map((n) => (
                <ListItemButton key={n.id} onClick={() => onMarkOneRead(n.id)} divider sx={{ alignItems: 'flex-start', gap: 1.25, bgcolor: n.lida ? 'transparent' : 'action.hover' }}>
                  <Box aria-hidden sx={{ width: 7, height: 7, borderRadius: '50%', mt: 0.9, flexShrink: 0, bgcolor: n.lida ? 'transparent' : 'primary.main' }} />
                  {!n.lida && <Box component="span" sx={visuallyHidden}>{t('a11y.unread')}: </Box>}
                  <ListItemText primary={n.texto} secondary={n.data}
                    primaryTypographyProps={{ fontSize: 13, fontWeight: n.lida ? 400 : 600 }}
                    secondaryTypographyProps={{ fontFamily: MONO, fontSize: 12 }} />
                </ListItemButton>
              ))}
            </List>
          )}
        </Popover>
      </Toolbar>
    </AppBar>
  );
}
