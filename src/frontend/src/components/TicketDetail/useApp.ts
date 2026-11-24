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
  const podeAssumir = isTeam && !isMine && (!ticket.agenteId || podeGerenciar) && !fechado;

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

  const responderComAnexos = async (texto: string, tipo: 'Publica' | 'NotaInterna', arquivos: File[]) => {
    const interacao = await responderChamado(ticket.id, texto, tipo);
    if (arquivos.length === 0) return;
    try {
      await enviarAnexos(ticket.id, arquivos, interacao.id);
    } catch (err) {
      notifyApiError(err, t('attachments.errors.upload'));
    }
  };

  const baixar = async (anexo: AnexoDto) => {
    try {
      await baixarAnexo(ticket.id, anexo);
    } catch (err) {
      notifyApiError(err, t('attachments.errors.download'));
    }
  };

  const send = async (texto: string, arquivos: File[] = []) => {
    if (!isTeam) {
      const msg: MessageData = {
        autor: user.nome,
        autorId: user.usuarioId ?? 0,
        tipo: 'cliente',
        tipoInteracao: 'Publica',
        data: new Date().toISOString(),
        texto,
      };
      onUpdate({ ...ticket, mensagens: [...ticket.mensagens, msg], status: 'em_andamento' });
      toast.success(t('detail.toasts.replyClient'));
      return;
    }
    if (fechado) return;
    await executar(() => responderComAnexos(texto, 'Publica', arquivos), t('detail.toasts.replyTeam'));
  };

  const addNote = async (texto: string, arquivos: File[] = []) => {
    if (!isTeam || fechado) return;
    await executar(() => responderComAnexos(texto, 'NotaInterna', arquivos), t('detail.toasts.noteSaved'));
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
    agentes, team, activeStep, send, addNote, baixar, setStatus, assumir, repassar, desatribuir, atribuirAutomaticamente,
  };
}

export function useMessageForm(onSubmit: (text: string, arquivos: File[]) => Promise<void>) {
  const { control, handleSubmit, setValue, watch, reset, formState: { isSubmitting } } = useForm<MessageFormValues>({
    resolver: yupResolver(messageSchema),
    mode: 'onTouched',
    defaultValues: { text: '', arquivos: [] },
  });
  const submit = async ({ text, arquivos }: MessageFormValues) => {
    await onSubmit(text, arquivos);
    reset();
  };

  return { control, handleSubmit, setValue, arquivos: watch('arquivos') ?? [], submit, isSubmitting };
}
