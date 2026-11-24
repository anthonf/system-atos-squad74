import { AttachFile, Close } from '@mui/icons-material';
import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ANEXO_ACCEPT,
  ANEXO_TAMANHO_MAX,
  ANEXO_TOTAL_ENVIO_MAX,
  ANEXOS_POR_ENVIO_MAX,
  formatarBytes,
  validarArquivosAnexo,
  type ErroValidacaoAnexo,
} from '../attachments';

interface AttachmentPickerProps {
  arquivos: File[];
  onArquivosChange: (arquivos: File[]) => void;
  disabled?: boolean;
}

export default function AttachmentPicker({ arquivos, onArquivosChange, disabled }: AttachmentPickerProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [erros, setErros] = useState<ErroValidacaoAnexo[]>([]);
  const opcoes = {
    max: ANEXOS_POR_ENVIO_MAX,
    size: formatarBytes(ANEXO_TAMANHO_MAX),
    total: formatarBytes(ANEXO_TOTAL_ENVIO_MAX),
  };

  const aoSelecionar = (evento: ChangeEvent<HTMLInputElement>) => {
    const novos = Array.from(evento.target.files ?? []);
    evento.target.value = '';
    if (novos.length === 0) return;
    const encontrados = validarArquivosAnexo(novos, arquivos);
    setErros(encontrados);
    if (encontrados.length === 0) onArquivosChange([...arquivos, ...novos]);
  };

  return (
    <Box>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ANEXO_ACCEPT}
        onChange={aoSelecionar}
        disabled={disabled}
        aria-label={t('attachments.add')}
        style={{ display: 'none' }}
      />
      <Button
        component="label"
        size="small"
        variant="outlined"
        disabled={disabled || arquivos.length >= ANEXOS_POR_ENVIO_MAX}
        startIcon={<AttachFile fontSize="small" />}
        onClick={() => inputRef.current?.click()}
      >
        {t('attachments.add')}
      </Button>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
        {t('attachments.hint', opcoes)} {t('attachments.types')}
      </Typography>
      {arquivos.length > 0 && (
        <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} sx={{ mt: 0.5 }}>
          {arquivos.map((arquivo, indice) => (
            <Chip
              key={`${arquivo.name}-${arquivo.size}-${arquivo.lastModified}-${indice}`}
              size="small"
              label={`${arquivo.name} · ${formatarBytes(arquivo.size)}`}
              disabled={disabled}
              onDelete={() => {
                setErros([]);
                onArquivosChange(arquivos.filter((_, i) => i !== indice));
              }}
              deleteIcon={<Close />}
              aria-label={t('attachments.remove', { name: arquivo.name })}
            />
          ))}
        </Stack>
      )}
      {erros.map((erro) => (
        <Typography key={erro} variant="caption" color="error" component="p" role="alert">
          {t(erro, opcoes)}
        </Typography>
      ))}
    </Box>
  );
}
