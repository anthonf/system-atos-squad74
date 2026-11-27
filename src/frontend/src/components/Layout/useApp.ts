// Estado do menu lateral (grupos recolhíveis) e da barra superior (menus de notificação, idioma e usuário).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SvgIconComponent } from '@mui/icons-material';
import { BarChartOutlined, ConfirmationNumberOutlined, HeadsetMicOutlined, ManageAccountsOutlined, SettingsOutlined, ShieldOutlined } from '@mui/icons-material';
import type { Session } from '../../types';

export interface NavItem { path: string; label: string; icon: SvgIconComponent }
export interface NavGroup { id: string; label: string; icon: SvgIconComponent; items: NavItem[] }

/** Grupos do menu por papel: equipe e administrador veem "Suporte"; só o administrador vê "Administrativo". */
export function useNavGroups(session: Session) {
  const { t } = useTranslation();
  const isClient = session.role === 'cliente';
  const groups: NavGroup[] = [
    {
      id: 'support', label: t('nav.groups.support'), icon: HeadsetMicOutlined,
      items: [
        { path: '/chamados', label: isClient ? t('nav.myTickets') : t('nav.queue'), icon: isClient ? ConfirmationNumberOutlined : HeadsetMicOutlined },
        ...(!isClient ? [{ path: '/solicitacoes', label: t('unassign.title'), icon: ConfirmationNumberOutlined }] : []),
        { path: '/relatorios', label: t('nav.reports'), icon: BarChartOutlined },
      ],
    },
    ...(session.role === 'admin'
      ? [{ id: 'admin', label: t('nav.groups.admin'), icon: SettingsOutlined, items: [{ path: '/sla', label: t('slaAdmin.title'), icon: ShieldOutlined }, { path: '/usuarios', label: t('nav.users'), icon: ManageAccountsOutlined }] }]
      : []),
  ];

  const [closed, setClosed] = useState<string[]>([]); // todos começam abertos
  const isOpen = (id: string) => !closed.includes(id);
  const toggle = (id: string) => setClosed((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  return { groups, isOpen, toggle };
}

/** Abre/fecha um menu ancorado (notificações, idioma, usuário). */
export function useAnchorMenu() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return { anchor, open: Boolean(anchor), openMenu: (el: HTMLElement) => setAnchor(el), closeMenu: () => setAnchor(null) };
}
