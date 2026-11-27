// Formulário de cadastro de usuário (react-hook-form + Yup): regras e envio para POST /api/usuarios.
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiError, cadastrarUsuario } from '../../api';
import type { PapelApi, UsuarioDto } from '../../api';
import { notifyApiError } from '../../notify';

export const PAPEIS: PapelApi[] = ['Cliente', 'Agente', 'Supervisor', 'Admin'];

const schema = yup.object({
  grupoId: yup.string().required('validation.required'),
  nome: yup.string().trim().required('validation.required'),
  email: yup.string().trim().required('validation.required').email('validation.email'),
  papel: yup.string().required('validation.required'),
});
export type UserForm = yup.InferType<typeof schema>;

export function useUserForm(defaultGrupoId: string, onCreated: (user: UsuarioDto, grupoId: string) => void) {
  const { t } = useTranslation();
  const form = useForm<UserForm>({
    resolver: yupResolver(schema),
    mode: 'onTouched',
    defaultValues: { grupoId: defaultGrupoId, nome: '', email: '', papel: 'Cliente' },
  });

  const submit = form.handleSubmit(async (data) => {
    try {
      const criado = await cadastrarUsuario({ nome: data.nome, email: data.email, grupoEmpresaId: Number(data.grupoId), papel: data.papel as PapelApi });
      toast.success(t('users.created', { name: criado.nome }));
      onCreated(criado, data.grupoId);
    } catch (err) {
      // 409: e-mail já cadastrado — mostra no próprio campo (chave de tradução, por isso type "manual").
      if (err instanceof ApiError && err.status === 409) form.setError('email', { type: 'manual', message: 'users.emailExists' }, { shouldFocus: true });
      else notifyApiError(err, t('users.createError'));
    }
  });

  return { control: form.control, isSubmitting: form.formState.isSubmitting, papel: form.watch('papel') as PapelApi, submit };
}
