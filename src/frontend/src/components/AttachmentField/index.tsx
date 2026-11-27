// Anexar arquivos ou imagens à resposta. Valida na hora de escolher (tipo, tamanho, quantidade) e mostra cada
// problema sob o campo (LineErrorForm). Estado em useApp.ts.
import React, { useId } from 'react';
import { Box, Button, IconButton, Paper, Stack, Typography } from '@mui/material';
import { AttachFile, Close, InsertDriveFileOutlined } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { ACCEPT_ATTR, formatBytes, MAX_FILE_MB, MAX_FILES } from '../../attachments';
import LineErrorForm from '../form/LineErrorForm';
import { useAttachmentField } from './useApp';

interface AttachmentFieldProps {
  value: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
}

export default function AttachmentField({ value, onChange, disabled }: AttachmentFieldProps) {
  const { t, i18n } = useTranslation();
  const hintId = useId();
  const f = useAttachmentField(value, onChange);

  return (
    <Box>
      <input ref={f.inputRef} type="file" multiple hidden accept={ACCEPT_ATTR} onChange={(e) => f.onFiles(e.target.files)} tabIndex={-1} />
      <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" useFlexGap>
        <Button variant="outlined" size="small" startIcon={<AttachFile />} onClick={f.pick} disabled={disabled || value.length >= MAX_FILES} aria-describedby={hintId}>
          {t('attachments.add')}
        </Button>
        <Typography id={hintId} variant="caption">{t('attachments.hint', { max: MAX_FILES, size: MAX_FILE_MB })}</Typography>
      </Stack>

      {f.issues.map((issue, i) => <LineErrorForm key={`${issue.key}-${i}`} error={issue.key} params={issue.params} />)}

      {value.length > 0 && (
        <Box component="ul" aria-label={t('attachments.selected', { n: value.length, max: MAX_FILES })}
          sx={{ listStyle: 'none', p: 0, m: 0, mt: 1.25, display: 'grid', gap: 1 }}>
          {value.map((file, index) => (
            <Box component="li" key={`${file.name}-${file.size}`}>
              <Paper variant="outlined" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, p: 0.75, pr: 0.5 }}>
                {f.previews[index]
                  ? <Box component="img" src={f.previews[index]!} alt="" sx={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 1 }} />
                  : <Box aria-hidden sx={{ width: 40, height: 40, display: 'grid', placeItems: 'center', color: 'text.secondary' }}><InsertDriveFileOutlined /></Box>}
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography noWrap title={file.name} sx={{ fontSize: 13, fontWeight: 500 }}>{file.name}</Typography>
                  <Typography variant="caption">{formatBytes(file.size, i18n.language)}</Typography>
                </Box>
                <IconButton size="small" aria-label={t('attachments.remove', { name: file.name })} onClick={() => f.remove(index)} disabled={disabled}>
                  <Close fontSize="small" />
                </IconButton>
              </Paper>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
