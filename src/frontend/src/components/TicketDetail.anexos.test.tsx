import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider } from '@mui/material/styles';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { baixarAnexo, type AnexoDto } from '../api';
import i18n from '../i18n';
import { AGENTE_SESSION, ticketFixture } from '../test/fixtures';
import { buildTheme } from '../theme';
import TicketDetail from './TicketDetail';

vi.mock('../api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../api')>();
  return { ...original, baixarAnexo: vi.fn() };
});

const anexo: AnexoDto = {
  id: 7,
  interacaoId: 3,
  nomeArquivo: 'relatorio.txt',
  tipoMime: 'text/plain',
  tamanhoBytes: 12,
  criadoEm: '2026-11-23T12:00:00Z',
};

beforeAll(async () => { await i18n.changeLanguage('pt'); });
beforeEach(() => vi.resetAllMocks());

it('mostra anexos da mensagem e baixa com autenticação', async () => {
  const ticket = ticketFixture({
    mensagens: [{
      autor: 'Fernanda Duarte', autorId: 1, tipo: 'cliente', tipoInteracao: 'Publica',
      data: '2026-11-23T12:00:00Z', texto: 'Segue o relatório.', anexos: [anexo],
    }],
  });
  const u = userEvent.setup();

  render(
    <ThemeProvider theme={buildTheme('light')}>
      <TicketDetail ticket={ticket} user={AGENTE_SESSION} role="agente" onBack={vi.fn()} onUpdate={vi.fn()} />
    </ThemeProvider>,
  );

  expect(screen.getByLabelText('Anexar arquivos')).toBeInTheDocument();
  await u.click(screen.getByRole('button', { name: /Baixar relatorio\.txt/ }));
  expect(baixarAnexo).toHaveBeenCalledWith(ticket.id, anexo);
});
