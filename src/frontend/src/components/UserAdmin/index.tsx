// Administração: cadastro de usuários — template de tela do DS (título, <Options />, <TableGrid /> e modal de cadastro).
// Tudo vem da API real; exige token com perfil Admin. Só renderização; estado em useApp.ts.
import React from 'react';
import { Box, Button, Chip, CircularProgress, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { PersonAddAlt1, Refresh } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import type { UsuarioDto } from '../../api';
import Options from '../Options';
import TableGrid from '../TableGrid';
import type { TableGridColumn } from '../TableGrid';
import UserFormDialog from '../UserFormDialog';
import { Eyebrow } from '../ui';
import { useUserAdmin } from './useApp';

export default function UserAdmin() {
  const { t } = useTranslation();
  const a = useUserAdmin();

  const columns: TableGridColumn<UsuarioDto>[] = [
    { id: 'name', header: t('users.table.name'), sortValue: (u) => u.nome, render: (u) => <Box sx={{ fontWeight: 600 }}>{u.nome}</Box> },
    { id: 'email', header: t('users.table.email'), hideBelow: 'sm', sortValue: (u) => u.email, render: (u) => u.email },
    { id: 'role', header: t('users.table.role'), sortValue: (u) => u.papel, render: (u) => <Chip size="small" variant="outlined" label={t(`users.roles.${u.papel}`, u.papel)} /> },
  ];

  return (
    <Box sx={{ maxWidth: 1152 }}>
      <Box sx={{ mb: 3 }}>
        <Eyebrow>{t('users.eyebrow')}</Eyebrow>
        <Typography variant="h1">{t('users.title')}</Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>{t('users.subtitle')}</Typography>
      </Box>

      {a.gruposError ? (
        <Stack spacing={2} alignItems="flex-start">
          <Typography color="text.secondary">{t('users.loadGroupsError')}</Typography>
          <Button variant="outlined" startIcon={<Refresh />} onClick={a.carregarGrupos}>{t('common.tryAgain')}</Button>
        </Stack>
      ) : a.loadingGrupos ? (
        <Stack alignItems="center" spacing={1.5} sx={{ py: 6 }}>
          <CircularProgress size={24} />
          <Typography variant="body2" color="text.secondary">{t('users.loadingGroups')}</Typography>
        </Stack>
      ) : (
        <>
          <Options
            primary={{ label: t('users.newUser'), icon: <PersonAddAlt1 />, onClick: a.openDialog }}
            search={{ value: a.q, onChange: a.setQ, placeholder: t('users.searchPlaceholder'), ariaLabel: t('users.searchAria') }}
            actions={[{ id: 'refresh', label: t('common.refresh'), icon: <Refresh fontSize="small" />, onClick: a.recarregar }]}
            endSlot={(
              <TextField select size="small" label={t('users.group')} value={a.grupoId} onChange={(e) => a.setGrupoId(e.target.value)} sx={{ minWidth: 180, '& .MuiOutlinedInput-root': { height: 42, bgcolor: 'background.paper' } }}>
                {a.grupos.map((g) => <MenuItem key={g.id} value={String(g.id)}>{g.nome}</MenuItem>)}
              </TextField>
            )}
          />

          {a.grupos.length === 0 ? (
            <Paper variant="outlined" sx={{ py: 6, textAlign: 'center' }}><Typography color="text.secondary">{t('users.noGroups')}</Typography></Paper>
          ) : a.loadingUsuarios ? (
            <Stack alignItems="center" sx={{ py: 6 }}><CircularProgress size={24} /></Stack>
          ) : a.usuarios.length === 0 ? (
            <Paper variant="outlined" sx={{ py: 6, textAlign: 'center' }}><Typography color="text.secondary">{t('users.none')}</Typography></Paper>
          ) : (
            <TableGrid<UsuarioDto> rows={a.usuarios} columns={columns} getRowId={(u) => String(u.id)}
              ariaLabel={t('users.groupUsers')} resetPageKey={`${a.grupoId}|${a.q}`} />
          )}
        </>
      )}

      {a.dialogOpen && <UserFormDialog grupos={a.grupos} defaultGrupoId={a.grupoId} onClose={a.closeDialog} onCreated={a.onCreated} />}
    </Box>
  );
}
