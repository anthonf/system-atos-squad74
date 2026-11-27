import React from 'react';
import { ChevronRight, Close, Refresh } from '@mui/icons-material';
import { Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, Typography } from '@mui/material';
import { TITULO_MAX } from '../../api';
import AttachmentPicker from '../AttachmentPicker';
import FormTextField from '../form/FormTextField';
import { Eyebrow } from '../ui';
import { useNewTicketModal, type NewTicketForm, type NewTicketModalProps } from './useApp';

export function NewTicketModal(props: NewTicketModalProps) {
  const { onClose } = props;
  const { t, fullScreen, carregando, erroOpcoes, control, handleSubmit, setValue, isSubmitting, titulo, anexos, produtos, categorias, onSubmit, carregarOpcoes } = useNewTicketModal(props);

  return (
    <Dialog open onClose={isSubmitting ? undefined : onClose} fullWidth maxWidth="xs" fullScreen={fullScreen} aria-labelledby="new-ticket-title"
      PaperProps={{ component: 'form', onSubmit: handleSubmit(onSubmit), noValidate: true }}>
      <DialogTitle sx={{ pb: 1 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Box><Eyebrow>{t('newTicket.eyebrow')}</Eyebrow><Typography id="new-ticket-title" variant="h2" sx={{ fontSize: 18 }}>{t('newTicket.title')}</Typography></Box>
          <IconButton aria-label={t('common.close')} onClick={onClose} disabled={isSubmitting}><Close /></IconButton>
        </Stack>
      </DialogTitle>
      <DialogContent>
        {carregando ? (
          <Stack alignItems="center" spacing={1.5} sx={{ py: 5 }}>
            <CircularProgress size={24} />
            <Typography variant="body2" color="text.secondary">{t('newTicket.loadingOptions')}</Typography>
          </Stack>
        ) : erroOpcoes ? (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography color="text.secondary">{t('newTicket.loadError')}</Typography>
            <Button variant="outlined" startIcon={<Refresh />} onClick={carregarOpcoes} sx={{ alignSelf: 'flex-start' }}>{t('common.tryAgain')}</Button>
          </Stack>
        ) : (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Box>
              <FormTextField<NewTicketForm> name="titulo" control={control} required autoFocus fullWidth size="small"
                label={t('newTicket.fields.title')} placeholder={t('newTicket.fields.titlePlaceholder')}
                inputProps={{ maxLength: TITULO_MAX + 50 }} errorParams={{ max: TITULO_MAX }} />
              <Typography variant="caption" component="div" sx={{ textAlign: 'right', mt: 0.25 }}>{titulo.length}/{TITULO_MAX}</Typography>
            </Box>
            <FormTextField<NewTicketForm> name="produto" control={control} select required fullWidth size="small"
              label={t('newTicket.fields.product')} onValueChange={() => setValue('categoria', '')}>
              {produtos.map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
            </FormTextField>
            <FormTextField<NewTicketForm> name="categoria" control={control} select required fullWidth size="small"
              label={t('newTicket.fields.category')}>
              {categorias.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
            </FormTextField>
            <FormTextField<NewTicketForm> name="descricao" control={control} required multiline minRows={4} fullWidth size="small"
              label={t('newTicket.fields.description')} placeholder={t('newTicket.fields.descriptionPlaceholder')} />
            <AttachmentPicker arquivos={anexos} onArquivosChange={(arquivos) => setValue('anexos', arquivos)} disabled={isSubmitting} />
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button variant="outlined" onClick={onClose} disabled={isSubmitting}>{t('common.cancel')}</Button>
        <Button type="submit" variant="contained" disabled={isSubmitting || carregando || erroOpcoes}
          startIcon={isSubmitting ? <CircularProgress size={14} color="inherit" /> : null} endIcon={!isSubmitting && <ChevronRight />}>
          {isSubmitting ? t('newTicket.submitting') : t('newTicket.submit')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

