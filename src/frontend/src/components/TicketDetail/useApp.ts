import { yupResolver } from '@hookform/resolvers/yup';
import { useTheme } from '@mui/material/styles';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import * as yup from 'yup';
import {
  atribuirChamado,
  baixarAnexo,
  chamadoDtoParaTicket,
  consultarChamado,
  enviarAnexos,
  listarAgentes,
  mudarStatusChamado,
  responderChamado,
  STATUS_API,
  type AgenteDto,
  type AnexoDto,
} from '../../api';
import { STAGES } from '../../data';
import { notifyApiError } from '../../notify';
import type { Role, Session, StatusKey, Ticket } from '../../types';

const messageSchema = yup.object({
  text: yup.string().trim().required('validation.required'),
  arquivos: yup.array<File>().default([]),
});
export type MessageFormValues = yup.InferType<typeof messageSchema>;
export const STATUS_OPTIONS: StatusKey[] = ['aberto', 'em_andamento', 'aguardando_cliente', 'resolvido', 'fechado'];

export interface TicketDetailProps {
  ticket: Ticket;
  role: Role;
  user: Session;
  onBack: () => void;
  onUpdate: (ticket: Ticket) => void;
}

export function useApp({ ticket, role, user, onUpdate }: TicketDetailProps) {
  const { atos } = useTheme();
  const { t } = useTranslation();
  const [tab, setTab] = useState('conversa');
  const [busy, setBusy] = useState(false);
  const [agentes, setAgentes] = useState<AgenteDto[]>([]);
  const isTeam = role !== 'cliente';
  const podeGerenciar = role === 'supervisor' || role === 'admin';
  const isMine = ticket.agenteId === user.usuarioId;
  const fechado = ticket.status === 'fechado';
  const team = agentes.filter((a) => a.id !== ticket.agenteId);
  const idx = STAGES.indexOf(ticket.status === 'aguardando_cliente' ? 'em_andamento' : ticket.status);
  const activeStep = ticket.status === 'fechado' ? STAGES.length : idx;
  const podeAssumir = podeGerenciar && !isMine && (!ticket.agenteId || podeGerenciar) && !fechado;

  // Anefos de uma resposta cuja mensagem já foi persistida, mas cujo upload
  // falhou: permite reenviar somente estes arquivos, sem criar nova resposta.
  const [anexosPendentes, setAnexosPendentes] = useState<{
    interacaoId: number | undefined;
    tipo: 'Publica' | 'NotaInterna';
    arquivos: File[];
  } | null>(null);

  useEffect(() => {
    if (!isTeam || !podeGerenciar) return;
    let ativo = true;
    listarAgentes()
      .then((lista) => { if (ativo) setAgentes(lista); })
      .catch((err) => notifyApiError(err, t('detail.agentsLoadError')));
    return () => { ativo = false; };
  }, [isTeam, podeGerenciar, t]);

  const recarregar = useCallback(async () => {
    const detalhe = await consultarChamado(ticket.id);
    onUpdate(chamadoDtoParaTicket(detalhe.chamado, user, detalhe.interacoes));
  }, [ticket.id, user, onUpdate]);

  const executar = async (operacao: () => Promise<unknown>, mensagem: string) => {
    setBusy(true);
    try {
      await operacao();
      toast.success(mensagem);
      try {
        await recarregar();
      } catch (err) {
        notifyApiError(err, t('detail.loadError'));
      }
      return true;
    } catch (err) {
      notifyApiError(err, t('detail.actionError'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const responderComAnexos = async (
    texto: string,
    tipo: 'Publica' | 'NotaInterna',
    arquivos: File[],
  ): Promise<{ interacaoId: number | undefined; anexosEnviados: boolean }> => {
    const interacao = await responderChamado(ticket.id, texto, tipo);
    const interacaoId = interacao?.id;
    if (arquivos.length === 0) return { interacaoId, anexosEnviados: true };
    try {
      await enviarAnexos(ticket.id, arquivos, interacaoId!);
      return { interacaoId, anexosEnviados: true };
    } catch (err) {
      notifyApiError(err, t('attachments.errors.upload'));
      return { interacaoId, anexosEnviados: false };
    }
  };

  const baixar = async (anexo: AnexoDto) => {
    try {
      await baixarAnexo(ticket.id, anexo);
    } catch (err) {
      notifyApiError(err, t('attachments.errors.download'));
    }
  };

  /** Persiste a resposta (mensagem e anexos) via API e recarrega o chamado.
   *  Em sucesso parcial (mensagem salva, anexos falharam), guarda os arquivos
   *  pendentes vinculados à interação já criada para reenvio posterior.
   *  Lança erro quando há falha para que o formulário não limpe o texto nem
   *  os arquivos que o usuário precise reenviar. */
  const enviarResposta = async (
    operacao: () => Promise<{ interacaoId: number | undefined; anexosEnviados: boolean }>,
    sucesso: string,
    arquivos: File[],
    tipo: 'Publica' | 'NotaInterna',
  ) => {
    setBusy(true);
    try {
      const { interacaoId, anexosEnviados } = await operacao();
      const completo = anexosEnviados || arquivos.length === 0;
      if (completo) {
        toast.success(sucesso);
      } else {
        // Mensagem salva, mas algum anexo falhou: sucesso parcial, não sucesso completo.
        // Mantém os anexos pendentes atrelados à interação já persistida.
        setAnexosPendentes({ interacaoId, tipo, arquivos });
        toast.warning(t('detail.toasts.replyPartial'));
      }
      try {
        await recarregar();
      } catch (err) {
        notifyApiError(err, t('detail.loadError'));
      }
      if (!completo) {
        throw new Error('respostaParcial');
      }
    } catch (err) {
      if ((err as Error)?.message !== 'respostaParcial') {
        notifyApiError(err, t('detail.actionError'));
      }
      throw err;
    } finally {
      setBusy(false);
    }
  };

  /** Reenvia somente os anexos pendentes para a interação já persistida,
   *  sem criar outra resposta no chamado. */
  const reenviarAnexos = async () => {
    const pendente = anexosPendentes;
    if (!pendente) return;
    setBusy(true);
    try {
      await enviarAnexos(ticket.id, pendente.arquivos, pendente.interacaoId);
      setAnexosPendentes(null);
      toast.success(t('detail.toasts.attachmentsSent'));
      try {
        await recarregar();
      } catch (err) {
        notifyApiError(err, t('detail.loadError'));
      }
    } catch (err) {
      // Ainda falhou: mantém os anexos pendentes e informa sucesso parcial.
      notifyApiError(err, t('attachments.errors.upload'));
      toast.warning(t('detail.toasts.replyPartial'));
    } finally {
      setBusy(false);
    }
  };

  const send = async (texto: string, arquivos: File[] = []) => {
    if (!isTeam) {
      await enviarResposta(() => responderComAnexos(texto, 'Publica', arquivos), t('detail.toasts.replyClient'), arquivos, 'Publica');
      return;
    }
    if (fechado) return;
    await enviarResposta(() => responderComAnexos(texto, 'Publica', arquivos), t('detail.toasts.replyTeam'), arquivos, 'Publica');
  };

  const addNote = async (texto: string, arquivos: File[] = []) => {
    if (!isTeam || fechado) return;
    await enviarResposta(() => responderComAnexos(texto, 'NotaInterna', arquivos), t('detail.toasts.noteSaved'), arquivos, 'NotaInterna');
  };

  const setStatus = async (s: StatusKey) => {
    if (s === ticket.status) return;
    await executar(() => mudarStatusChamado(ticket.id, STATUS_API[s]), t('detail.toasts.statusUpdated', { status: t(`status.${s}`) }));
  };

  const assumir = () => executar(
    () => atribuirChamado(ticket.id, { agenteId: user.usuarioId }),
    t('detail.toasts.taken'),
  );
  const repassar = (agenteId: number) => executar(
    () => atribuirChamado(ticket.id, { agenteId }),
    t('detail.toasts.reassigned', { agent: agentes.find((a) => a.id === agenteId)?.nome ?? '' }),
  );
  const desatribuir = () => executar(
    () => atribuirChamado(ticket.id, { desatribuir: true }),
    t('detail.toasts.unassigned'),
  );
  const atribuirAutomaticamente = () => executar(
    () => atribuirChamado(ticket.id, { automatico: true }),
    t('detail.toasts.autoAssigned'),
  );

  return {
    atos, t, tab, setTab, busy, fechado, isTeam, isMine, podeGerenciar, podeAssumir,
    agentes, team, activeStep, send, addNote, baixar, anexosPendentes, reenviarAnexos,
    cancelarReenvio: () => setAnexosPendentes(null),
    setStatus, assumir, repassar, desatribuir, atribuirAutomaticamente,
  };
}

export function useMessageForm(onSubmit: (text: string, arquivos: File[]) => Promise<void>) {
  const { control, handleSubmit, setValue, watch, reset, formState: { isSubmitting } } = useForm<MessageFormValues>({
    resolver: yupResolver(messageSchema),
    mode: 'onTouched',
    defaultValues: { text: '', arquivos: [] },
  });
  const submit = async ({ text, arquivos }: MessageFormValues) => {
    try {
      await onSubmit(text, arquivos);
    } catch {
      // Falha ao persistir (ou sucesso parcial dos anexos): mantém texto e arquivos
      // no formulário para o usuário tentar novamente. O erro já foi notificado.
      return;
    }
    reset();
  };

  return { control, handleSubmit, setValue, arquivos: watch('arquivos') ?? [], submit, isSubmitting };
}
