// Estado e regras do modal "Abrir chamado": opções vindas da API, formulário (react-hook-form + Yup) e envio.
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiError, chamadoDtoParaTicket, criarChamado, listarSlaCategorias, TITULO_MAX } from '../../api';
import type { SlaCategoriaDto } from '../../api';
import i18n from '../../i18n';
import { notifyApiError } from '../../notify';
import type { Session, Ticket } from '../../types';

const schema = yup.object({
  titulo: yup.string().trim().required('validation.required').max(TITULO_MAX, 'validation.titleMax'),
  produto: yup.string().required('validation.required'),
  categoria: yup.string().required('validation.required'),
  descricao: yup.string().trim().required('validation.required'),
});
export type NewTicketForm = yup.InferType<typeof schema>;

export function useNewTicket(user: Session, onCreate: (ticket: Ticket) => void) {
  const { t } = useTranslation();
  const [opcoes, setOpcoes] = useState<SlaCategoriaDto[]>([]); // pares produto/categoria vindos da API
  const [carregando, setCarregando] = useState(true);
  const [erroOpcoes, setErroOpcoes] = useState(false);

  const form = useForm<NewTicketForm>({
    resolver: yupResolver(schema),
    mode: 'onTouched',
    defaultValues: { titulo: '', produto: '', categoria: '', descricao: '' },
  });
  const { handleSubmit, setError, setValue, watch } = form;
  const produto = watch('produto');
  const titulo = watch('titulo');

  const carregarOpcoes = () => {
    setCarregando(true);
    setErroOpcoes(false);
    listarSlaCategorias()
      .then((lista) => {
        setOpcoes(lista);
        setValue('produto', lista[0]?.produto ?? '');
        setValue('categoria', '');
      })
      .catch((e: unknown) => { setErroOpcoes(true); notifyApiError(e, i18n.t('newTicket.loadError')); })
      .finally(() => setCarregando(false));
  };
  useEffect(carregarOpcoes, []); // eslint-disable-line react-hooks/exhaustive-deps

  const produtos = useMemo(() => [...new Set(opcoes.map((o) => o.produto))], [opcoes]);
  const categorias = useMemo(() => opcoes.filter((o) => o.produto === produto).map((o) => o.categoria), [opcoes, produto]);

  const onSubmit = async (data: NewTicketForm) => {
    try {
      const criado = await criarChamado({ titulo: data.titulo, produto: data.produto, categoria: data.categoria, descricao: data.descricao });
      toast.success(t('newTicket.success', { id: criado.codigoPublico }));
      onCreate(chamadoDtoParaTicket(criado, user));
    } catch (err) {
      // A API recusou o título (400 com campo "titulo"): mostra a mensagem dela sob o campo, sem fechar o formulário.
      if (err instanceof ApiError && err.status === 400 && err.campo === 'titulo') {
        setError('titulo', { type: 'server', message: err.message }, { shouldFocus: true });
        return;
      }
      notifyApiError(err, t('newTicket.submitError'));
    }
  };

  return {
    control: form.control, isSubmitting: form.formState.isSubmitting, submit: handleSubmit(onSubmit),
    setValue, titulo, carregando, erroOpcoes, carregarOpcoes, produtos, categorias,
  };
}
