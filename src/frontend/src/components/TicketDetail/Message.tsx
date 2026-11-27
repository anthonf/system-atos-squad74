// Uma mensagem da conversa (ou nota interna), com os anexos enviados.
import React from 'react';
import { Box, Link, Paper, Stack, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { InsertDriveFileOutlined } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { formatBytes, isImageAttachment } from '../../attachments';
import { formatDateTime } from '../../dates';
import { MONO } from '../../theme';
import type { Attachment } from '../../types';

interface MessageProps {
  autor: string;
  data: string;
  texto: string;
  anexos?: Attachment[];
  tint?: boolean;
  note?: boolean;
}

export default function Message({ autor, data, texto, anexos, tint, note }: MessageProps) {
  const { atos } = useTheme();
  const { t, i18n } = useTranslation();
  return (
    <Paper variant="outlined" sx={{ p: 2, bgcolor: tint ? atos.surfaceAlt : 'background.paper', ...(note && { borderLeft: 3, borderLeftColor: 'text.disabled' }) }}>
      <Stack direction="row" justifyContent="space-between" mb={0.75}>
        <Typography sx={{ fontWeight: 600, fontSize: 13 }}>{autor}</Typography>
        <Typography sx={{ fontFamily: MONO, fontSize: 11, color: 'text.secondary' }}>{formatDateTime(data)}</Typography>
      </Stack>
      <Typography sx={{ lineHeight: 1.55 }}>{texto}</Typography>

      {anexos && anexos.length > 0 && (
        <Box component="ul" aria-label={t('attachments.sent')} sx={{ listStyle: 'none', p: 0, m: 0, mt: 1.5, display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {anexos.map((a) => (
            <Box component="li" key={a.id}>
              {isImageAttachment(a) ? (
                <Link href={a.url} target="_blank" rel="noopener noreferrer" aria-label={t('attachments.openImage', { name: a.name })}>
                  <Box component="img" src={a.url} alt={a.name}
                    sx={{ display: 'block', maxWidth: 220, maxHeight: 140, objectFit: 'cover', borderRadius: 1, border: 1, borderColor: 'divider' }} />
                </Link>
              ) : (
                <Link href={a.url} download={a.name} underline="hover"
                  sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, p: 1, border: 1, borderColor: 'divider', borderRadius: 1, color: 'text.primary', maxWidth: 260 }}>
                  <InsertDriveFileOutlined fontSize="small" aria-hidden />
                  <Box component="span" sx={{ fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</Box>
                  <Typography variant="caption" component="span">{formatBytes(a.size, i18n.language)}</Typography>
                </Link>
              )}
            </Box>
          ))}
        </Box>
      )}
    </Paper>
  );
}
