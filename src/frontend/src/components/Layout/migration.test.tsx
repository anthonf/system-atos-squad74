import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { buildTheme } from '../../theme';
import type { Session } from '../../types';
import { Sidebar, TopBar } from '../Layout';

vi.mock('../SlaNotifications', () => ({ default: ({ session }: { session: Session }) => <span>Alertas reais: {session.nome}</span> }));
const session: Session = { usuarioId: 1, grupoEmpresaId: null, nome: 'Admin Teste', email: 'admin@atos.com', empresa: null, role: 'admin' };
beforeEach(async () => { await i18n.changeLanguage('pt'); });

it('mantém a configuração de SLA no grupo administrativo', () => {
  render(<MemoryRouter><ThemeProvider theme={buildTheme('light')}>
    <Sidebar session={session} mobileOpen={false} onMobileClose={vi.fn()} />
  </ThemeProvider></MemoryRouter>);
  expect(screen.getAllByRole('link', { name: i18n.t('slaAdmin.title') })[0]).toHaveAttribute('href', '/sla');
  expect(screen.getAllByRole('link', { name: i18n.t('nav.users') })[0]).toHaveAttribute('href', '/usuarios');
});

it('preserva o papel supervisor sem oferecer rotas administrativas', () => {
  render(<MemoryRouter><ThemeProvider theme={buildTheme('dark')}>
    <Sidebar session={{ ...session, role: 'supervisor' }} mobileOpen={false} onMobileClose={vi.fn()} />
  </ThemeProvider></MemoryRouter>);
  expect(screen.queryByRole('link', { name: i18n.t('slaAdmin.title') })).not.toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: i18n.t('nav.queue') }).length).toBeGreaterThan(0);
});

it('aciona o logout real, a troca de tema e mantém as notificações existentes', () => {
  const onLogout = vi.fn();
  const setThemeMode = vi.fn();
  render(<ThemeProvider theme={buildTheme('light')}>
    <TopBar session={session} themeMode="light" setThemeMode={setThemeMode} onLogout={onLogout} onOpenNav={vi.fn()} />
  </ThemeProvider>);
  expect(screen.getByText('Alertas reais: Admin Teste')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: i18n.t('nav.themeDark') }));
  expect(setThemeMode).toHaveBeenCalledWith('dark');
  fireEvent.click(screen.getByRole('button', { name: i18n.t('nav.userMenu', { name: session.nome }) }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Sair' }));
  expect(onLogout).toHaveBeenCalledOnce();
});
