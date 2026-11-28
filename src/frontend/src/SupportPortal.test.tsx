import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { consultarChamado, listarChamados, chamadoDtoParaTicket } from './api';
import { ApiError } from './http';
import { ticketFixture } from './test/fixtures';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Session } from './types';
import i18n from './i18n';
import SupportPortal from './SupportPortal';

const auth = vi.hoisted(() => ({
  state: { status: 'restoring', session: null as Session | null },
  listeners: new Set<() => void>(),
  restore: vi.fn(),
  epoch: 0,
  version: 0,
}));
vi.mock('./auth', () => ({
  getAuthState: () => auth.state,
  subscribeAuth: (listener: () => void) => { auth.listeners.add(listener); return () => auth.listeners.delete(listener); },
  restoreSession: auth.restore,
  logout: vi.fn(),
  ativarFuncionario: vi.fn(),
  getAuthEpoch: () => auth.epoch,
  getTokenVersion: () => auth.version,
}));
vi.mock('./components/Login', () => ({ default: () => <div>Login público</div> }));
vi.mock('./components/Layout', () => ({ Sidebar: () => <div>Menu protegido</div>, TopBar: () => null }));
vi.mock('./components/TicketList', () => ({ default: () => <div>Chamados protegidos</div>, NewTicketModal: () => null }));
vi.mock('./components/TicketDetail', () => ({ default: () => <div>Detalhe carregado</div> }));
vi.mock('./api', async (importOriginal) => ({
  ...await importOriginal<typeof import('./api')>(),
  consultarChamado: vi.fn(), listarChamados: vi.fn(), chamadoDtoParaTicket: vi.fn(),
}));
vi.mock('./components/Reports', () => ({ default: () => null }));
vi.mock('./components/UserAdmin', () => ({ default: () => <div>Admin protegido</div> }));
vi.mock('./components/SlaAdmin', () => ({ default: () => <div>SLA administrativo protegido</div> }));
beforeEach(async () => {
  await i18n.changeLanguage('pt');
  auth.state = { status: 'restoring', session: null };
  auth.epoch = 0;
  auth.version = 0;
  auth.listeners.clear(); auth.restore.mockClear();
  vi.mocked(listarChamados).mockResolvedValue([]);
  vi.mocked(consultarChamado).mockReset().mockRejectedValue(new ApiError('Inexistente', 404));
  vi.mocked(chamadoDtoParaTicket).mockReturnValue(ticketFixture());
});

it.each(['cliente', 'agente', 'supervisor', 'admin'] as const)('restringe /sla ao administrador: %s', async role => {
  auth.state = { status: 'authenticated', session: { usuarioId: 1, role, nome: 'Usuário', empresa: null } };
  render(<MemoryRouter initialEntries={['/sla']}><SupportPortal /></MemoryRouter>);
  if (role === 'admin') expect(await screen.findByText('SLA administrativo protegido')).toBeInTheDocument();
  else {
    expect(await screen.findByText('Chamados protegidos')).toBeInTheDocument();
    expect(screen.queryByText('SLA administrativo protegido')).not.toBeInTheDocument();
  }
});

it.each([0, 500, 503])('mantém a rota após erro %s sem cache e permite nova tentativa', async (status) => {
  auth.state = { status: 'authenticated', session: { usuarioId: 1, grupoEmpresaId: 1, role: 'cliente', nome: 'Cliente', empresa: 'Nome atualizado' } };
  vi.mocked(consultarChamado).mockRejectedValueOnce(new ApiError('Temporário', status))
    .mockResolvedValueOnce({ chamado: {} as never, interacoes: [] });
  render(<MemoryRouter initialEntries={['/chamados/AC-2026-00214']}><SupportPortal /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: i18n.t('common.tryAgain') }));
  expect(screen.queryByText('Chamados protegidos')).not.toBeInTheDocument();
  expect(await screen.findByText('Detalhe carregado')).toBeInTheDocument();
});

it('nega acesso local a grupo diferente com o mesmo nome', async () => {
  auth.state = { status: 'authenticated', session: { usuarioId: 1, grupoEmpresaId: 2, role: 'cliente', nome: 'Cliente', empresa: ticketFixture().empresa } };
  vi.mocked(consultarChamado).mockResolvedValueOnce({ chamado: {} as never, interacoes: [] });
  render(<MemoryRouter initialEntries={['/chamados/AC-2026-00214']}><SupportPortal /></MemoryRouter>);
  expect(await screen.findByText('Chamados protegidos')).toBeInTheDocument();
  expect(screen.queryByText('Detalhe carregado')).not.toBeInTheDocument();
});
it('não expõe login nem telas protegidas enquanto restaura; conserva a rota após restaurar', async () => {
  render(<MemoryRouter initialEntries={['/usuarios']}><SupportPortal /></MemoryRouter>);
  expect(screen.queryByText('Menu protegido')).not.toBeInTheDocument();
  expect(screen.queryByText('Admin protegido')).not.toBeInTheDocument();
  expect(screen.queryByText('Login público')).not.toBeInTheDocument();
  expect(auth.restore).toHaveBeenCalled();
  act(() => {
    auth.state = { status: 'authenticated', session: { usuarioId: 1, role: 'admin', nome: 'Servidor', empresa: null } };
    auth.listeners.forEach(listener => listener());
  });
  expect(screen.getByText('Menu protegido')).toBeInTheDocument();
  expect(await screen.findByText('Admin protegido')).toBeInTheDocument();
});
it('abre /ativar sem sessão, sem passar pelo login', async () => {
  auth.state = { status: 'anonymous', session: null };
  render(<MemoryRouter initialEntries={['/ativar?token=convite']}><SupportPortal /></MemoryRouter>);

  expect(await screen.findByRole('heading', { name: 'Defina sua primeira senha' })).toBeInTheDocument();
  expect(screen.queryByText('Login público')).not.toBeInTheDocument();
});

it('falha na restauração mostra somente o login', () => {
  render(<MemoryRouter initialEntries={['/usuarios']}><SupportPortal /></MemoryRouter>);
  act(() => {
    auth.state = { status: 'anonymous', session: null };
    auth.listeners.forEach(listener => listener());
  });
  expect(screen.getByText('Login público')).toBeInTheDocument();
  expect(screen.queryByText('Menu protegido')).not.toBeInTheDocument();
});

it.each(['/usuarios', '/rota-inexistente', '/chamados/inexistente'])(
  'mantem navegacao interna e retorna a lista para cliente em %s', async (path) => {
    auth.state = { status: 'authenticated', session: { usuarioId: 2, role: 'cliente', nome: 'Cliente', empresa: 'Empresa' } };
    render(<MemoryRouter initialEntries={[path]}><SupportPortal /></MemoryRouter>);
    expect(await screen.findByText('Chamados protegidos')).toBeInTheDocument();
    expect(screen.queryByText('Admin protegido')).not.toBeInTheDocument();
    expect(screen.queryByText('Login público')).not.toBeInTheDocument();
  },
);

it('exibe ativacao mesmo com restauracao pendente', async () => {
  render(<MemoryRouter initialEntries={['/ativar#token=convite']}><SupportPortal /></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'Defina sua primeira senha' })).toBeInTheDocument();
  expect(screen.queryByText('Login público')).not.toBeInTheDocument();
});

it.each(['/chamados', '/chamados/AC-2026-00214'])(
  'polling aguarda a requisicao e cancela ao desmontar em %s', async (path) => {
    vi.useFakeTimers();
    let unmount = () => {};
    try {
      auth.state = { status: 'authenticated', session: { usuarioId: 1, role: 'admin', nome: 'Equipe', empresa: null } };
      vi.mocked(listarChamados).mockResolvedValue(path === '/chamados' ? [] : [{} as never]);
      vi.mocked(consultarChamado).mockResolvedValue({ chamado: {} as never, interacoes: [] });
      const rendered = render(<MemoryRouter initialEntries={[path]}><SupportPortal /></MemoryRouter>);
      unmount = rendered.unmount;
      await act(async () => {});
      vi.mocked(chamadoDtoParaTicket).mockClear();
      const consulta = path === '/chamados' ? vi.mocked(listarChamados) : vi.mocked(consultarChamado);
      consulta.mockClear();
      let resolver = (_value: unknown) => {};
      const pendente = new Promise<never>((resolve) => { resolver = (value) => resolve(value as never); });
      consulta.mockReturnValue(pendente);
      await act(async () => { vi.advanceTimersByTime(60_000); });
      const signal = consulta.mock.calls[0][1]?.signal;
      await act(async () => { vi.advanceTimersByTime(60_000); });
      expect(consulta).toHaveBeenCalledTimes(1);
      unmount();
      expect(signal?.aborted).toBe(true);
      await act(async () => { resolver(path === '/chamados' ? [{}] : { chamado: {}, interacoes: [] }); });
      expect(chamadoDtoParaTicket).not.toHaveBeenCalled();
    } finally {
      unmount();
      vi.useRealTimers();
    }
  },
);

it('cancela a lista inicial ao navegar para o detalhe e ignora sua resposta antiga', async () => {
  auth.state = { status: 'authenticated', session: { usuarioId: 1, role: 'admin', nome: 'Equipe', empresa: null } };
  let resolver = (_value: unknown) => {};
  vi.mocked(listarChamados).mockReturnValue(new Promise((resolve) => { resolver = value => resolve(value as never); }));
  vi.mocked(listarChamados).mockClear();
  vi.mocked(chamadoDtoParaTicket).mockClear();
  vi.mocked(consultarChamado).mockResolvedValue({ chamado: {} as never, interacoes: [] });
  function Navegar() {
    const navigate = useNavigate();
    return <button onClick={() => navigate('/chamados/AC-2026-00214')}>Navegar para detalhe</button>;
  }
  const view = render(<MemoryRouter initialEntries={['/chamados']}><Navegar /><SupportPortal /></MemoryRouter>);
  await act(async () => {});
  const signal = vi.mocked(listarChamados).mock.calls[0][1]?.signal;
  fireEvent.click(screen.getByRole('button', { name: 'Navegar para detalhe' }));
  expect(await screen.findByText('Detalhe carregado')).toBeInTheDocument();
  expect(signal?.aborted).toBe(true);
  vi.mocked(chamadoDtoParaTicket).mockClear();
  await act(async () => { resolver([{}]); });
  expect(chamadoDtoParaTicket).not.toHaveBeenCalled();
  view.unmount();
});
