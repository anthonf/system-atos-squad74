// Modal "Abrir chamado" (só renderização; estado e regras em useApp.ts).
import React from 'react';
import {
  Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, Typography,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Close, Refresh } from '@mui/icons-material';
import { TITULO_MAX } from '../../api';
import type { Session, Ticket } from '../../types';
import FormTextField from '../form/FormTextField';
import { Eyebrow } from '../ui';
import { useNewTicket } from './useApp';
import type { NewTicketForm } from './useApp';

interface NewTicketModalProps {
  user: Session;
  onClose: () => void;
  onCreate: (ticket: Ticket) => void;
}

export function NewTicketModal({ user, onClose, onCreate }: NewTicketModalProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm')); // celular: modal em tela cheia
  const m = useNewTicket(user, onCreate);

  return (
    <Dialog open onClose={m.isSubmitting ? undefined : onClose} fullWidth maxWidth="xs" fullScreen={fullScreen} aria-labelledby="new-ticket-title"
      PaperProps={{ component: 'form', onSubmit: m.submit, noValidate: true }}>
      <DialogTitle sx={{ pb: 1 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Box><Eyebrow>{t('newTicket.eyebrow')}</Eyebrow><Typography id="new-ticket-title" variant="h2">{t('newTicket.title')}</Typography></Box>
          <IconButton aria-label={t('common.close')} onClick={onClose} disabled={m.isSubmitting}><Close /></IconButton>
        </Stack>
      </DialogTitle>
      <DialogContent>
        {m.carregando ? (
          <Stack alignItems="center" spacing={1.5} sx={{ py: 5 }}>
            <CircularProgress size={24} />
            <Typography variant="body2" color="text.secondary">{t('newTicket.loadingOptions')}</Typography>
          </Stack>
        ) : m.erroOpcoes ? (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography color="text.secondary">{t('newTicket.loadError')}</Typography>
            <Button variant="outlined" startIcon={<Refresh />} onClick={m.carregarOpcoes} sx={{ alignSelf: 'flex-start' }}>{t('common.tryAgain')}</Button>
          </Stack>
        ) : (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Box>
              <FormTextField<NewTicketForm> name="titulo" control={m.control} required autoFocus fullWidth size="small"
                label={t('newTicket.fields.title')} placeholder={t('newTicket.fields.titlePlaceholder')}
                inputProps={{ maxLength: TITULO_MAX + 50 }} errorParams={{ max: TITULO_MAX }} />
              <Typography variant="caption" component="div" sx={{ textAlign: 'right', mt: 0.25 }}>{m.titulo.length}/{TITULO_MAX}</Typography>
            </Box>
            <FormTextField<NewTicketForm> name="produto" control={m.control} select required fullWidth size="small"
              label={t('newTicket.fields.product')} onValueChange={() => m.setValue('categoria', '')}>
              {m.produtos.map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
            </FormTextField>
            <FormTextField<NewTicketForm> name="categoria" control={m.control} select required fullWidth size="small"
              label={t('newTicket.fields.category')}>
              {m.categorias.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
            </FormTextField>
            <FormTextField<NewTicketForm> name="descricao" control={m.control} required multiline minRows={4} fullWidth size="small"
              label={t('newTicket.fields.description')} placeholder={t('newTicket.fields.descriptionPlaceholder')} />
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button variant="outlined" onClick={onClose} disabled={m.isSubmitting}>{t('common.cancel')}</Button>
        <Button type="submit" variant="contained" disabled={m.isSubmitting || m.carregando || m.erroOpcoes}
          startIcon={m.isSubmitting ? <CircularProgress size={14} color="inherit" /> : null} endIcon={!m.isSubmitting && <ChevronRight />}>
          {m.isSubmitting ? t('newTicket.submitting') : t('newTicket.submit')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default NewTicketModal;
