// Estado do <AttachmentField />: escolha/remoção de arquivos, prévias de imagem e problemas de validação.
import { useEffect, useMemo, useRef, useState } from 'react';
import { isImageFile, validateNewFiles } from '../../attachments';
import type { FileIssue } from '../../attachments';

export function useAttachmentField(value: File[], onChange: (files: File[]) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [issues, setIssues] = useState<FileIssue[]>([]);

  // Prévia das imagens escolhidas; as URLs temporárias são liberadas quando a lista muda ou o campo sai da tela.
  const previews = useMemo(() => value.map((f) => (isImageFile(f) ? URL.createObjectURL(f) : null)), [value]);
  useEffect(() => () => previews.forEach((u) => { if (u) URL.revokeObjectURL(u); }), [previews]);

  const pick = () => inputRef.current?.click();

  const onFiles = (list: FileList | null) => {
    if (!list) return;
    const { accepted, issues: found } = validateNewFiles(value, Array.from(list));
    setIssues(found);
    if (accepted.length > 0) onChange([...value, ...accepted]);
    if (inputRef.current) inputRef.current.value = ''; // permite escolher o mesmo arquivo de novo depois de remover
  };

  const remove = (index: number) => { setIssues([]); onChange(value.filter((_, i) => i !== index)); };

  return { inputRef, issues, previews, pick, onFiles, remove };
}
