import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { beforeEach, expect, it, vi } from 'vitest';
import { decidirDesatribuicao, listarDesatribuicoes, solicitarDesatribuicao, type DesatribuicaoDto } from '../api';
import i18n from '../i18n';
import { buildTheme } from '../theme';
import { AGENTE_SESSION, GESTOR_SESSION } from '../test/fixtures';
import Desatribuicoes from './Desatribuicoes';
vi.mock('../api', () => ({ decidirDesatribuicao: vi.fn(), listarDesatribuicoes: vi.fn(), solicitarDesatribuicao: vi.fn() }));
const pendente: DesatribuicaoDto = { id: 'req', chamadoId: 1, codigoPublico: 'SA-1', solicitanteId: 2, solicitanteNome: 'Agente', decisorNome: null, justificativa: 'Troca de especialidade', estado: 'Pendente', decisorId: null, criadoEm: '2026-11-27T10:00:00Z', decididoEm: null };
beforeEach(async () => { vi.resetAllMocks(); await i18n.changeLanguage('pt'); vi.mocked(listarDesatribuicoes).mockResolvedValue([]); });
it.each(['light', 'dark'] as const)('exige justificativa e envia solicitação no tema %s', async mode => {
  vi.mocked(solicitarDesatribuicao).mockResolvedValue(pendente);
  render(<ThemeProvider theme={buildTheme(mode)}><Desatribuicoes session={AGENTE_SESSION} codigo="SA-1" podeSolicitar /></ThemeProvider>);
  await screen.findByText('Nenhuma solicitação.');
  fireEvent.click(screen.getByRole('button', { name: 'Solicitar desatribuição' }));
  const enviar = screen.getByRole('button', { name: 'Solicitar desatribuição' });
  expect(enviar).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Justificativa/), { target: { value: '  Preciso de apoio  ' } });
  fireEvent.click(enviar);
  await waitFor(() => expect(solicitarDesatribuicao).toHaveBeenCalledWith('SA-1', 'Preciso de apoio'));
});
it('pendente impede nova solicitação e agente não tem ações de decisão', async () => {
  vi.mocked(listarDesatribuicoes).mockResolvedValue([pendente]);
  render(<Desatribuicoes session={AGENTE_SESSION} codigo="SA-1" podeSolicitar />);
  await screen.findByText('Pendente');
  expect(screen.queryByRole('button', { name: 'Solicitar desatribuição' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Aceitar' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Recusar' })).not.toBeInTheDocument();
});
it.each([true, false])('gestor decide aceitar=%s e recarrega estado oficial', async aceitar => {
  vi.mocked(listarDesatribuicoes).mockResolvedValue([pendente]);
  vi.mocked(decidirDesatribuicao).mockImplementation(async () => { const p = { ...pendente, estado: aceitar ? 'Aceita' as const : 'Recusada' as const }; vi.mocked(listarDesatribuicoes).mockResolvedValue([p]); return p; });
  render(<Desatribuicoes session={GESTOR_SESSION} />);
  fireEvent.click(await screen.findByRole('button', { name: aceitar ? 'Aceitar' : 'Recusar' }));
  await screen.findByText(aceitar ? 'Aceita' : 'Recusada');
  expect(decidirDesatribuicao).toHaveBeenCalledWith('req', aceitar);
});
it.each([['en', 'Pending', 'Accept'], ['es', 'Pendiente', 'Aceptar']])('traduz estado e ações para %s', async (lang, estado, acao) => {
  await i18n.changeLanguage(lang); vi.mocked(listarDesatribuicoes).mockResolvedValue([pendente]);
  render(<Desatribuicoes session={GESTOR_SESSION} />);
  await screen.findByText(estado); expect(screen.getByRole('button', { name: acao })).toBeInTheDocument();
});
