import { describe, expect, it } from 'vitest';
import { formatBytes, isAllowedFile, MAX_FILE_BYTES, MAX_FILES, validateNewFiles } from './attachments';

const file = (name: string, size = 1000, type = '') => new File([new Uint8Array(size)], name, { type });

describe('isAllowedFile', () => {
  it('aceita imagens, PDF, Office, TXT e CSV', () => {
    for (const name of ['foto.png', 'foto.JPG', 'laudo.pdf', 'cartas.docx', 'planilha.xlsx', 'log.txt', 'dados.csv']) {
      expect(isAllowedFile({ name, type: '' })).toBe(true);
    }
  });

  it('recusa executáveis, SVG e arquivos sem extensão', () => {
    for (const name of ['virus.exe', 'script.js', 'imagem.svg', 'pagina.html', 'semextensao']) {
      expect(isAllowedFile({ name, type: '' })).toBe(false);
    }
  });

  it('recusa extensão permitida com tipo incompatível', () => {
    expect(isAllowedFile({ name: 'foto.png', type: 'application/x-msdownload' })).toBe(false);
  });
});

describe('validateNewFiles', () => {
  it('aceita arquivos válidos', () => {
    const { accepted, issues } = validateNewFiles([], [file('a.png', 10, 'image/png'), file('b.pdf', 10, 'application/pdf')]);
    expect(accepted).toHaveLength(2);
    expect(issues).toHaveLength(0);
  });

  it('recusa arquivo vazio, grande demais e de tipo não permitido, dizendo o motivo', () => {
    const { accepted, issues } = validateNewFiles([], [file('vazio.png', 0), file('grande.pdf', MAX_FILE_BYTES + 1), file('x.exe', 10)]);
    expect(accepted).toHaveLength(0);
    expect(issues.map((i) => i.key)).toEqual(['validation.attachEmpty', 'validation.attachSize', 'validation.attachType']);
  });

  it(`aceita no máximo ${MAX_FILES} arquivos no total`, () => {
    const existing = Array.from({ length: MAX_FILES - 1 }, (_, i) => file(`f${i}.txt`, 10 + i));
    const { accepted, issues } = validateNewFiles(existing, [file('novo1.txt', 99), file('novo2.txt', 98)]);
    expect(accepted).toHaveLength(1);
    expect(issues).toEqual([{ key: 'validation.attachMax', params: { max: MAX_FILES } }]);
  });

  it('ignora o mesmo arquivo escolhido duas vezes', () => {
    const a = file('a.txt', 10);
    const { accepted } = validateNewFiles([a], [file('a.txt', 10)]);
    expect(accepted).toHaveLength(0);
  });
});

describe('formatBytes', () => {
  it('formata B, KB e MB', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(1.5 * 1024 * 1024, 'en-US')).toBe('1.5 MB');
  });
});
