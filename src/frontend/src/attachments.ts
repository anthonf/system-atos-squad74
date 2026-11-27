export interface AnexoDto {
  id: number;
  interacaoId: number;
  nomeArquivo: string;
  tipoMime: string;
  tamanhoBytes: number;
  criadoEm: string;
}

export const ANEXO_TAMANHO_MAX = 10 * 1024 * 1024;
export const ANEXOS_POR_ENVIO_MAX = 5;
export const ANEXO_TOTAL_ENVIO_MAX = 25 * 1024 * 1024;

export const ANEXO_EXTENSOES = [
  '.png', '.jpg', '.jpeg', '.gif', '.webp',
  '.pdf', '.txt', '.log', '.csv', '.docx', '.xlsx', '.pptx',
] as const;

export const ANEXO_ACCEPT = ANEXO_EXTENSOES.join(',');

function extensao(nome: string): string {
  const ponto = nome.lastIndexOf('.');
  return ponto < 0 ? '' : nome.slice(ponto).toLowerCase();
}

function chaveArquivo(arquivo: File): string {
  return `${arquivo.name}\u0000${arquivo.size}\u0000${arquivo.lastModified}`;
}

function nomeValido(nome: string): boolean {
  return nome.trim().length > 0
    && !/[\u0000-\u001F/\\]/.test(nome)
    && !nome.endsWith('.')
    && !nome.endsWith(' ');
}

export type ErroValidacaoAnexo =
  | 'attachments.errors.count'
  | 'attachments.errors.size'
  | 'attachments.errors.total'
  | 'attachments.errors.extension'
  | 'attachments.errors.empty'
  | 'attachments.errors.name'
  | 'attachments.errors.duplicate';

export function validarArquivosAnexo(arquivos: File[], selecionados: File[] = []): ErroValidacaoAnexo[] {
  const erros = new Set<ErroValidacaoAnexo>();
  const chaves = new Set(selecionados.map(chaveArquivo));
  let tamanhoTotal = selecionados.reduce((total, arquivo) => total + arquivo.size, 0);

  if (selecionados.length + arquivos.length > ANEXOS_POR_ENVIO_MAX) erros.add('attachments.errors.count');

  for (const arquivo of arquivos) {
    if (arquivo.size === 0) erros.add('attachments.errors.empty');
    if (arquivo.size > ANEXO_TAMANHO_MAX) erros.add('attachments.errors.size');
    if (!ANEXO_EXTENSOES.includes(extensao(arquivo.name) as typeof ANEXO_EXTENSOES[number])) {
      erros.add('attachments.errors.extension');
    }
    if (!nomeValido(arquivo.name)) erros.add('attachments.errors.name');

    const chave = chaveArquivo(arquivo);
    if (chaves.has(chave)) erros.add('attachments.errors.duplicate');
    chaves.add(chave);
    tamanhoTotal += arquivo.size;
  }

  if (tamanhoTotal > ANEXO_TOTAL_ENVIO_MAX) erros.add('attachments.errors.total');
  return [...erros];
}

export function formatarBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes % (1024 * 1024) === 0 ? 0 : 1)} MB`;
}
