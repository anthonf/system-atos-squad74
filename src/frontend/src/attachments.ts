// Anexos de arquivos/imagens na resposta ao cliente: regras de validação e utilitários.
import type { Attachment } from './types';

export const MAX_FILES = 5;
export const MAX_FILE_MB = 25; // limite por arquivo (para 20 MB, troque aqui)
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;

/** Imagens (sem SVG, que pode carregar script), PDF, Word, Excel, TXT e CSV. */
const ALLOWED_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'txt', 'csv'];
const ALLOWED_MIME = new Set([
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain', 'text/csv', 'application/csv', 'application/vnd.ms-excel',
]);
/** Valor do atributo `accept` do <input type="file">. */
export const ACCEPT_ATTR = [...ALLOWED_EXT.map((e) => `.${e}`), ...ALLOWED_MIME].join(',');

/** Problema encontrado ao anexar; `key` é uma chave de tradução (validation.*). */
export interface FileIssue {
  key: string;
  params: Record<string, unknown>;
}

const extensionOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');

export function isAllowedFile(file: Pick<File, 'name' | 'type'>): boolean {
  if (!ALLOWED_EXT.includes(extensionOf(file.name))) return false;
  return file.type === '' || ALLOWED_MIME.has(file.type); // alguns sistemas não informam o tipo
}

/** Separa o que pode ser anexado do que deve ser recusado (com o motivo de cada recusa). */
export function validateNewFiles(existing: File[], incoming: File[]): { accepted: File[]; issues: FileIssue[] } {
  const accepted: File[] = [];
  const issues: FileIssue[] = [];
  let limitReported = false;

  for (const file of incoming) {
    const duplicate = [...existing, ...accepted].some((f) => f.name === file.name && f.size === file.size);
    if (duplicate) continue;
    if (file.size === 0) { issues.push({ key: 'validation.attachEmpty', params: { name: file.name } }); continue; }
    if (file.size > MAX_FILE_BYTES) { issues.push({ key: 'validation.attachSize', params: { name: file.name, size: MAX_FILE_MB } }); continue; }
    if (!isAllowedFile(file)) { issues.push({ key: 'validation.attachType', params: { name: file.name } }); continue; }
    if (existing.length + accepted.length >= MAX_FILES) {
      if (!limitReported) { issues.push({ key: 'validation.attachMax', params: { max: MAX_FILES } }); limitReported = true; }
      continue;
    }
    accepted.push(file);
  }
  return { accepted, issues };
}

export function formatBytes(bytes: number, locale = 'pt-BR'): string {
  const nf = (n: number, digits: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${nf(bytes / 1024, 0)} KB`;
  return `${nf(bytes / (1024 * 1024), 1)} MB`;
}

export const isImageFile = (file: Pick<File, 'type'>) => file.type.startsWith('image/');
export const isImageAttachment = (a: Pick<Attachment, 'mime'>) => a.mime.startsWith('image/');

/** Converte um arquivo escolhido em anexo da mensagem (por enquanto só em memória: object URL). */
export function toAttachment(file: File): Attachment {
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { id, name: file.name, size: file.size, mime: file.type, url: URL.createObjectURL(file) };
}
