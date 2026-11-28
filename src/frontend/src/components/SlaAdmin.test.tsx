import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import i18n from '../i18n';
import { buildTheme } from '../theme';
import { listarConfiguracoesSla, salvarConfiguracaoSla, type ConfiguracaoSlaDto } from '../api';
import SlaAdmin from './SlaAdmin';

vi.mock('../api', async original => ({ ...await original<typeof import('../api')>(), listarConfiguracoesSla: vi.fn(), salvarConfiguracaoSla: vi.fn() }));
const rule: ConfiguracaoSlaDto = { id: 1, produto: 'Support', categoria: 'Acesso', prioridade: 'Media', tempoResposta: 60, tempoResolucao: 480, ativo: true, versao: 3 };
const renderPage = () => render(<ThemeProvider theme={buildTheme('light')}><SlaAdmin /></ThemeProvider>);

beforeEach(async () => {
  vi.clearAllMocks(); await i18n.changeLanguage('pt');
  vi.mocked(listarConfiguracoesSla).mockResolvedValue([rule]);
  vi.mocked(salvarConfiguracaoSla).mockImplementation(async (id, body) => ({ ...body, id: id ?? 2, versao: 4 }));
});

describe('Configuração administrativa de SLA', () => {
  it('lista prazos legíveis, filtra e apresenta ausência de resultados', async () => {
    renderPage();
    expect(await screen.findByText('Support')).toBeInTheDocument();
    expect(screen.getByText('1 h')).toBeInTheDocument();
    expect(screen.getByText('8 h')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'inexistente' } });
    expect(screen.getByText('Nenhuma regra encontrada.')).toBeInTheDocument();
  });

  it('cadastra somente após confirmação e valida relação entre prazos', async () => {
    renderPage(); await screen.findByText('Support');
    fireEvent.click(screen.getByRole('button', { name: 'Nova regra' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Produto/), { target: { value: 'Produto novo' } });
    fireEvent.change(within(dialog).getByLabelText(/Categoria/), { target: { value: 'Categoria nova' } });
    fireEvent.change(within(dialog).getByLabelText(/Resolução/), { target: { value: '30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(await within(dialog).findByText(/Informe campos válidos/)).toBeInTheDocument();
    expect(salvarConfiguracaoSla).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/Resolução/), { target: { value: '120' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    const confirm = screen.getByRole('dialog', { name: 'Confirmar alteração' });
    expect(salvarConfiguracaoSla).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvarConfiguracaoSla).toHaveBeenCalledWith(undefined, expect.objectContaining({ produto: 'Produto novo', tempoResposta: 60, tempoResolucao: 120 }), expect.any(AbortSignal)));
    expect(await screen.findByText('Produto novo')).toBeInTheDocument();
  });

  it('envia versão na edição e não muda situação antes de confirmar a API', async () => {
    renderPage(); await screen.findByText('Support');
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText(/Produto/)).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Primeira resposta/), { target: { value: '120' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Confirmar alteração' })).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvarConfiguracaoSla).toHaveBeenCalledWith(1, expect.objectContaining({ versao: 3, tempoResposta: 120 }), expect.any(AbortSignal)));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    vi.mocked(salvarConfiguracaoSla).mockRejectedValueOnce(new Error('A categoria deve manter pelo menos uma regra ativa.'));
    fireEvent.click(screen.getByRole('button', { name: 'Desativar' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Confirmar alteração' })).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('A categoria deve manter pelo menos uma regra ativa.')).toBeInTheDocument();
    expect(salvarConfiguracaoSla).toHaveBeenLastCalledWith(1, expect.objectContaining({ ativo: false, versao: 4 }), expect.any(AbortSignal));
  });

  it('oferece nova tentativa após falha de comunicação', async () => {
    vi.mocked(listarConfiguracoesSla).mockRejectedValueOnce(new Error('Sem conexão'));
    renderPage(); expect(await screen.findByText('Sem conexão')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Support')).toBeInTheDocument();
  });
});
