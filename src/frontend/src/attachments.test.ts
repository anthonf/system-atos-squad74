import { describe, expect, it } from 'vitest';
import {
  ANEXO_TAMANHO_MAX,
  formatarBytes,
  validarArquivosAnexo,
} from './attachments';

const arquivo = (nome: string, tamanho = 10, ultimaAlteracao = 1) => {
  const dados = new File(['x'], nome, { type: 'application/octet-stream' });
  Object.defineProperty(dados, 'size', { value: tamanho });
  Object.defineProperty(dados, 'lastModified', { value: ultimaAlteracao });
  return dados;
};

describe('validarArquivosAnexo', () => {
  it('aceita arquivos dentro dos limites', () => {
    expect(validarArquivosAnexo([arquivo('relatorio.txt')])).toEqual([]);
  });

  it('rejeita extensão fora da allowlist', () => {
    expect(validarArquivosAnexo([arquivo('script.exe')])).toContain('attachments.errors.extension');
  });

  it('rejeita arquivo vazio e acima do limite individual', () => {
    expect(validarArquivosAnexo([arquivo('vazio.txt', 0)])).toContain('attachments.errors.empty');
    expect(validarArquivosAnexo([arquivo('grande.txt', ANEXO_TAMANHO_MAX + 1)])).toContain('attachments.errors.size');
  });

  it('rejeita quantidade, total e duplicidade', () => {
    const quatro = [
      arquivo('a.txt', 10, 1), arquivo('b.txt', 10, 2),
      arquivo('c.txt', 10, 3), arquivo('d.txt', 10, 4),
    ];
    const erros = validarArquivosAnexo([arquivo('e.txt', 10, 5),arquivo('a.txt', 10, 1)], quatro);
    expect(erros).toContain('attachments.errors.count');
    expect(erros).toContain('attachments.errors.duplicate');
    expect(validarArquivosAnexo([arquivo('total.txt', 26 * 1024 * 1024)])).toContain('attachments.errors.total');
  });

  it('rejeita nomes com caminho ou terminação inválida', () => {
    expect(validarArquivosAnexo([arquivo('../segredo.txt')])).toContain('attachments.errors.name');
    expect(validarArquivosAnexo([arquivo('relatorio.txt.')])).toContain('attachments.errors.name');
  });

  it('formata tamanhos legíveis', () => {
    expect(formatarBytes(512)).toBe('512 B');
    expect(formatarBytes(2048)).toBe('2 KB');
    expect(formatarBytes(10 * 1024 * 1024)).toBe('10 MB');
  });
});
