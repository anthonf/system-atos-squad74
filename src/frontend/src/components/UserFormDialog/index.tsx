// Modal de cadastro de usuário (DS: modais de cadastro/edição). Só renderização; regras em useApp.ts.
import React from 'react';
import { Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, Typography } from '@mui/material';
import { Close, PersonAddAlt1 } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import type { GrupoEmpresaDto, UsuarioDto } from '../../api';
import FormTextField from '../form/FormTextField';
import { Eyebrow } from '../ui';
import { PAPEIS, useUserForm } from './useApp';
import type { UserForm } from './useApp';

interface UserFormDialogProps {
  grupos: GrupoEmpresaDto[];
  defaultGrupoId: string;
  onClose: () => void;
  onCreated: (user: UsuarioDto, grupoId: string) => void;
}

export default function UserFormDialog({ grupos, defaultGrupoId, onClose, onCreated }: UserFormDialogProps) {
  const { t } = useTranslation();
  const f = useUserForm(defaultGrupoId, onCreated);

  return (
    <Dialog open onClose={f.isSubmitting ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="user-form-title"
      PaperProps={{ component: 'form', onSubmit: f.submit, noValidate: true }}>
      <DialogTitle sx={{ pb: 1 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Box><Eyebrow>{t('users.eyebrow')}</Eyebrow><Typography id="user-form-title" variant="h2">{t('users.newUser')}</Typography></Box>
          <IconButton aria-label={t('common.close')} onClick={onClose} disabled={f.isSubmitting}><Close /></IconButton>
        </Stack>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <FormTextField<UserForm> name="grupoId" control={f.control} select required fullWidth size="small" label={t('users.group')}>
            {grupos.map((g) => <MenuItem key={g.id} value={String(g.id)}>{g.nome}</MenuItem>)}
          </FormTextField>
          <FormTextField<UserForm> name="nome" control={f.control} required autoFocus fullWidth size="small" autoComplete="off" label={t('users.name')} />
          <FormTextField<UserForm> name="email" control={f.control} required fullWidth size="small" type="email" autoComplete="off"
            label={t('users.email')} placeholder={t('users.emailPlaceholder')} />
          <FormTextField<UserForm> name="papel" control={f.control} select required fullWidth size="small" label={t('users.role')}>
            {PAPEIS.map((p) => <MenuItem key={p} value={p}>{t(`users.roles.${p}`)}</MenuItem>)}
          </FormTextField>
          {PAPEIS.includes(f.papel) && <Typography variant="caption" sx={{ mt: '-8px !important' }}>{t(`users.roleHints.${f.papel}`)}</Typography>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button variant="outlined" onClick={onClose} disabled={f.isSubmitting}>{t('common.cancel')}</Button>
        <Button type="submit" variant="contained" disabled={f.isSubmitting}
          startIcon={f.isSubmitting ? <CircularProgress size={14} color="inherit" /> : <PersonAddAlt1 />}>
          {f.isSubmitting ? t('users.submitting') : t('users.submit')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
