import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { baixarAnexo, enviarAnexos, type AnexoDto } from './api';
import i18n from './i18n';
import { downloadAuthed, uploadMultipart } from './upload';

vi.mock('./upload', () => ({ uploadMultipart: vi.fn(), downloadAuthed: vi.fn() }));

const anexo: AnexoDto = {
  id: 7,
  interacaoId: 3,
  nomeArquivo: 'relatorio.txt',
  tipoMime: 'text/plain',
  tamanhoBytes: 12,
  criadoEm: '2026-11-23T12:00:00Z',
};

beforeAll(async () => { await i18n.changeLanguage('pt'); });

beforeEach(() => { vi.resetAllMocks(); });

describe('anexos na API', () => {
  it('envia multipart com arquivos e interação', async () => {
    vi.mocked(uploadMultipart).mockResolvedValue([]);
    const arquivo = new File(['conteudo'], 'relatorio.txt', { type: 'text/plain' });

    await enviarAnexos('CH-0001', [arquivo], 42);

    expect(uploadMultipart).toHaveBeenCalledTimes(1);
    const [caminho, dados] = vi.mocked(uploadMultipart).mock.calls[0];
    expect(caminho).toBe('/api/chamados/CH-0001/anexos');
    expect(dados.getAll('arquivos')).toEqual([arquivo]);
    expect(dados.get('interacaoId')).toBe('42');
  });

  it('não envia arquivo inválido', async () => {
    await expect(enviarAnexos('CH-0001', [new File(['x'], 'virus.exe')]))
      .rejects.toMatchObject({ status: 400 });
    expect(uploadMultipart).not.toHaveBeenCalled();
  });

  it('baixa o anexo autenticado e dispara o download com o nome do DTO', async () => {
    vi.mocked(downloadAuthed).mockResolvedValue(new Response(new Blob(['conteudo'])));
    const criar = vi.fn(() => 'blob:teste');
    const revogar = vi.fn();
    const clicar = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const criarOriginal = URL.createObjectURL;
    const revogarOriginal = URL.revokeObjectURL;
    URL.createObjectURL = criar;
    URL.revokeObjectURL = revogar;
    vi.useFakeTimers();

    try {
      await baixarAnexo('CH-0001', anexo);
      expect(downloadAuthed).toHaveBeenCalledWith('/api/chamados/CH-0001/anexos/7');
      expect(criar).toHaveBeenCalledTimes(1);
      expect(clicar).toHaveBeenCalledTimes(1);
      expect(document.querySelector('a')).toBeNull();
      vi.advanceTimersByTime(1000);
      expect(revogar).toHaveBeenCalledWith('blob:teste');
    } finally {
      vi.useRealTimers();
      URL.createObjectURL = criarOriginal;
      URL.revokeObjectURL = revogarOriginal;
      clicar.mockRestore();
    }
  });
});
