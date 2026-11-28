import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { listarNotificacoesDesatribuicao, listarNotificacoesSla, marcarNotificacaoSlaLida, marcarTodasNotificacoesSlaLidas, type PaginaNotificacoesSlaDto } from '../api';
import { buildTheme } from '../theme';
import type { Session, ThemeMode } from '../types';
import i18n from '../i18n';
import SlaNotifications from './SlaNotifications';

const auth = vi.hoisted(() => ({ epoch: 1, version: 1 }));
vi.mock('../auth', () => ({ getAuthEpoch: () => auth.epoch, getTokenVersion: () => auth.version }));
vi.mock('../api', () => ({ listarNotificacoesDesatribuicao: vi.fn(), lerNotificacaoDesatribuicao: vi.fn(), listarNotificacoesSla: vi.fn(), marcarNotificacaoSlaLida: vi.fn(), marcarTodasNotificacoesSlaLidas: vi.fn() }));
const session: Session = { usuarioId: 1, role: 'agente', nome: 'Equipe', empresa: null };
let pagina: PaginaNotificacoesSlaDto;
function Location() { return <div data-testid="location">{useLocation().pathname}</div>; }
const tree = (user = session, mode: ThemeMode = 'light') => <MemoryRouter><ThemeProvider theme={buildTheme(mode)}>
  <SlaNotifications session={user} /><Location />
</ThemeProvider></MemoryRouter>;
const abrir = () => fireEvent.click(screen.getByRole('button', { name: /notificações/i }));

beforeEach(async () => {
  vi.resetAllMocks(); vi.mocked(listarNotificacoesDesatribuicao).mockResolvedValue([]); auth.epoch = 1; auth.version = 1;
  await i18n.changeLanguage('pt');
  pagina = { pagina: 1, tamanho: 20, total: 2, naoLidas: 2, itens: [
    { id: 'id-resposta', codigoPublico: 'SA-RESP', dimensao: 'Resposta', nivel: 'Preventivo',
      prazo: '2026-11-23T14:00:00Z', criadoEm: '2026-11-23T13:48:00Z', lidaEm: null, cancelada: false },
    { id: 'id-resolucao', codigoPublico: 'SA-RESOL', dimensao: 'Resolucao', nivel: 'Estouro',
      prazo: '2026-11-23T13:00:00Z', criadoEm: '2026-11-23T13:01:00Z', lidaEm: null, cancelada: true },
  ] };
  vi.mocked(listarNotificacoesSla).mockImplementation(async () => pagina);
  vi.mocked(marcarNotificacaoSlaLida).mockImplementation(async (id) => {
    pagina = { ...pagina, naoLidas: 1, itens: pagina.itens.map(n => n.id === id ? { ...n, lidaEm: '2026-11-23T15:00:00Z' } : n) };
  });
  vi.mocked(marcarTodasNotificacoesSlaLidas).mockImplementation(async () => {
    pagina = { ...pagina, naoLidas: 0, itens: pagina.itens.map(n => ({ ...n, lidaEm: '2026-11-23T15:00:00Z' })) };
  });
});
afterEach(() => vi.useRealTimers());

it.each(['agente', 'supervisor', 'admin'] as const)('sino, contador e historico de resposta/resolucao para %s', async (role) => {
  render(tree({ ...session, role }));
  await screen.findByRole('button', { name: i18n.t('a11y.notificationsUnread', { n: 2 }) });
  abrir();
  expect(screen.getByRole('dialog', { name: 'Notificações' })).toBeInTheDocument();
  expect(screen.getByText('Proximidade')).toBeInTheDocument();
  expect(screen.getByText('Estouro')).toBeInTheDocument();
  expect(screen.getByText('SLA de resposta')).toBeInTheDocument();
  expect(screen.getByText('SLA de resolução')).toBeInTheDocument();
  expect(screen.getByText('Alerta histórico cancelado')).toBeInTheDocument();
  expect(marcarNotificacaoSlaLida).not.toHaveBeenCalled();
  expect(marcarTodasNotificacoesSlaLidas).not.toHaveBeenCalled();
});

it.each<ThemeMode>(['light', 'dark'])('leitura persistida e navegacao para o chamado no tema %s', async (mode) => {
  render(tree(session, mode));
  await screen.findByRole('button', { name: i18n.t('a11y.notificationsUnread', { n: 2 }) }); abrir();
  fireEvent.click(screen.getByRole('button', { name: /SA-RESP/ }));
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/chamados/SA-RESP'));
  expect(marcarNotificacaoSlaLida).toHaveBeenCalledWith('id-resposta', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  expect(await screen.findByRole('button', { name: i18n.t('a11y.notificationsUnread', { n: 1 }) })).toBeInTheDocument();
});

it('cliente nao recebe sino nem dispara consulta de notificacoes internas', () => {
  render(tree({ ...session, role: 'cliente' }));
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(listarNotificacoesSla).not.toHaveBeenCalled();
});

it('marca todas como lidas somente apos confirmacao da API', async () => {
  let confirmar = () => {};
  vi.mocked(marcarTodasNotificacoesSlaLidas).mockImplementationOnce(() => new Promise<void>(resolve => {
    confirmar = () => { pagina = { ...pagina, naoLidas: 0 }; resolve(); };
  }));
  render(tree()); await screen.findByRole('button', { name: i18n.t('a11y.notificationsUnread', { n: 2 }) }); abrir();
  fireEvent.click(screen.getByRole('button', { name: 'Marcar tudo como lido' }));
  expect(screen.getByLabelText(i18n.t('a11y.notificationsUnread', { n: 2 }))).toBeInTheDocument();
  await act(async () => confirmar());
  await waitFor(() => expect(screen.queryByLabelText(i18n.t('a11y.notificationsUnread', { n: 2 }))).not.toBeInTheDocument());
});

it('pagina historico mantendo o contador global de nao lidas', async () => {
  pagina = { ...pagina, total: 21, naoLidas: 21 };
  vi.mocked(listarNotificacoesSla).mockImplementation(async (p) => p === 2
    ? { ...pagina, pagina: 2, itens: [{ ...pagina.itens[0], id: 'outra', codigoPublico: 'SA-PAGINA-2' }] } : pagina);
  render(tree()); await screen.findByRole('button', { name: i18n.t('a11y.notificationsUnread', { n: 21 }) }); abrir();
  fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
  expect(await screen.findByText('SA-PAGINA-2')).toBeInTheDocument();
  expect(screen.queryByText('SA-RESP')).not.toBeInTheDocument();
  expect(screen.getByLabelText(i18n.t('a11y.notificationsUnread', { n: 21 }))).toBeInTheDocument();
  expect(listarNotificacoesSla).toHaveBeenLastCalledWith(2, expect.objectContaining({ signal: expect.any(AbortSignal) }));
});

it('erro de consulta permite tentar novamente sem inventar notificacoes', async () => {
  vi.mocked(listarNotificacoesSla).mockRejectedValueOnce(new Error('Offline'));
  render(tree()); abrir();
  expect(await screen.findByText('Não foi possível atualizar as notificações. Tente novamente.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(await screen.findByText('SA-RESP')).toBeInTheDocument();
});

it('falha ao registrar leitura mantem nao lida e permite nova tentativa', async () => {
  vi.mocked(marcarNotificacaoSlaLida).mockRejectedValueOnce(new Error('Offline'));
  render(tree()); await screen.findByRole('button', { name: i18n.t('a11y.notificationsUnread', { n: 2 }) }); abrir();
  fireEvent.click(screen.getByRole('button', { name: /SA-RESP/ }));
  expect(await screen.findByText('Não foi possível atualizar as notificações. Tente novamente.')).toBeInTheDocument();
  expect(screen.getByLabelText(i18n.t('a11y.notificationsUnread', { n: 2 }))).toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent('/');
});

it('polling nao sobrepoe requisicoes e aborta a consulta ao desmontar', async () => {
  vi.useFakeTimers();
  const view = render(tree()); await act(async () => {});
  let resolver = (_p: PaginaNotificacoesSlaDto) => {};
  vi.mocked(listarNotificacoesSla).mockReturnValueOnce(new Promise(resolve => { resolver = resolve; }));
  vi.mocked(listarNotificacoesSla).mockClear();
  await act(async () => { vi.advanceTimersByTime(60_000); });
  const signal = vi.mocked(listarNotificacoesSla).mock.calls[0][1]?.signal;
  await act(async () => { vi.advanceTimersByTime(60_000); });
  expect(listarNotificacoesSla).toHaveBeenCalledTimes(1);
  view.unmount(); expect(signal?.aborted).toBe(true);
  await act(async () => resolver(pagina));
});

it('polling antigo nao restaura contador depois de marcar notificacoes como lidas', async () => {
  vi.useFakeTimers(); render(tree()); await act(async () => {}); abrir();
  const antigo = pagina;
  let resolver = (_p: PaginaNotificacoesSlaDto) => {};
  vi.mocked(listarNotificacoesSla).mockReturnValueOnce(new Promise(resolve => { resolver = resolve; }));
  await act(async () => { vi.advanceTimersByTime(60_000); });
  fireEvent.click(screen.getByRole('button', { name: 'Marcar tudo como lido' }));
  await act(async () => {});
  await act(async () => resolver(antigo));
  expect(screen.queryByLabelText(i18n.t('a11y.notificationsUnread', { n: 2 }))).not.toBeInTheDocument();
});

it('troca de sessao remove imediatamente dados antigos e ignora resposta em voo', async () => {
  let resolver = (_p: PaginaNotificacoesSlaDto) => {};
  vi.mocked(listarNotificacoesSla).mockReturnValueOnce(new Promise(resolve => { resolver = resolve; }));
  const view = render(tree()); await act(async () => {});
  const signal = vi.mocked(listarNotificacoesSla).mock.calls[0][1]?.signal;
  const antigo = pagina;
  auth.epoch++;
  pagina = { ...pagina, itens: [], total: 0, naoLidas: 0 };
  view.rerender(tree({ ...session, usuarioId: 99 }));
  await act(async () => {});
  expect(signal?.aborted).toBe(true);
  await act(async () => resolver(antigo)); abrir();
  expect(screen.queryByText('SA-RESP')).not.toBeInTheDocument();
  expect(screen.getByText('Nenhuma notificação.')).toBeInTheDocument();
});
