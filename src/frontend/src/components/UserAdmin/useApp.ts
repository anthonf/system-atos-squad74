// Estado da tela de cadastro de usuários: grupos, usuários do grupo escolhido, busca e abertura do modal.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { listarGruposEmpresa, listarUsuariosDoGrupo } from '../../api';
import type { GrupoEmpresaDto, UsuarioDto } from '../../api';
import i18n from '../../i18n';
import { notifyApiError } from '../../notify';

export function useUserAdmin() {
  const [grupos, setGrupos] = useState<GrupoEmpresaDto[]>([]);
  const [loadingGrupos, setLoadingGrupos] = useState(true);
  const [gruposError, setGruposError] = useState(false);
  const [grupoId, setGrupoId] = useState('');
  const [usuarios, setUsuarios] = useState<UsuarioDto[]>([]);
  const [loadingUsuarios, setLoadingUsuarios] = useState(false);
  const [q, setQ] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);

  const carregarGrupos = useCallback(() => {
    setLoadingGrupos(true);
    setGruposError(false);
    listarGruposEmpresa()
      .then((lista) => {
        setGrupos(lista);
        setGrupoId((atual) => atual || (lista[0] ? String(lista[0].id) : ''));
      })
      .catch((e: unknown) => { setGruposError(true); notifyApiError(e, i18n.t('users.loadGroupsError')); })
      .finally(() => setLoadingGrupos(false));
  }, []);

  const carregarUsuarios = useCallback((id: string) => {
    setLoadingUsuarios(true);
    listarUsuariosDoGrupo(Number(id))
      .then(setUsuarios)
      .catch((e: unknown) => { setUsuarios([]); notifyApiError(e, i18n.t('users.loadUsersError')); })
      .finally(() => setLoadingUsuarios(false));
  }, []);

  useEffect(carregarGrupos, [carregarGrupos]);
  useEffect(() => {
    if (grupoId) carregarUsuarios(grupoId);
    else setUsuarios([]);
  }, [grupoId, carregarUsuarios]);

  const filtered = useMemo(
    () => usuarios.filter((u) => !q || `${u.nome} ${u.email}`.toLowerCase().includes(q.toLowerCase())),
    [usuarios, q],
  );

  /** Depois de cadastrar: fecha o modal e mostra o grupo do novo usuário já atualizado. */
  const onCreated = (_user: UsuarioDto, grupoDoUsuario: string) => {
    setDialogOpen(false);
    if (grupoDoUsuario === grupoId) carregarUsuarios(grupoId);
    else setGrupoId(grupoDoUsuario);
  };

  return {
    grupos, loadingGrupos, gruposError, carregarGrupos, grupoId, setGrupoId, grupoAtual: grupos.find((g) => String(g.id) === grupoId),
    usuarios: filtered, loadingUsuarios, q, setQ, recarregar: () => grupoId && carregarUsuarios(grupoId),
    dialogOpen, openDialog: () => setDialogOpen(true), closeDialog: () => setDialogOpen(false), onCreated,
  };
}
