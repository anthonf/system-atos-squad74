// Estado e regras do login: formulário (react-hook-form + Yup), conta (admin/equipe) e token de desenvolvimento.
// O login ainda é simulado (ver auth.ts); em `npm run dev` ele pede um token de desenvolvimento à API (ver api.ts).
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { loginDev } from '../../api';
import { nomeDoEmail, papelPorEmail } from '../../auth';
import type { Session } from '../../types';

export const PASSWORD_MIN = 4;

const loginSchema = yup.object({
  email: yup.string().trim().required('validation.required').email('validation.email'),
  password: yup.string().required('validation.required').min(PASSWORD_MIN, 'validation.passwordMin'),
});
export type LoginForm = yup.InferType<typeof loginSchema>;

export function useLogin(onLogin: (session: Session) => void) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [showSenha, setShowSenha] = useState(false);

  const form = useForm<LoginForm>({
    resolver: yupResolver(loginSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '' },
  });

  const submit = form.handleSubmit(async ({ email }) => {
    setLoading(true);
    const role = papelPorEmail(email);
    const nome = nomeDoEmail(email);
    // Em desenvolvimento pega um JWT de dev na API para as telas que usam a API funcionarem.
    // Se a API estiver fora do ar o login segue (telas mockadas), com um aviso.
    if (import.meta.env.DEV) {
      try { await loginDev({ email, nome, papel: role === 'admin' ? 'Admin' : 'Agente' }); } catch { toast.warning(t('login.devTokenFailed')); }
    }
    onLogin({ role, nome, empresa: null, email });
  });

  return { control: form.control, submit, loading, showSenha, toggleSenha: () => setShowSenha((v) => !v) };
}
