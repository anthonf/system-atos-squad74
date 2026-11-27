// Estado e regras do detalhe do chamado: aba, responder (com anexos), nota, status e atribuição.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { toAttachment } from '../../attachments';
import { AGENTES, STAGES } from '../../data';
import type { Message, Role, Session, StatusKey, Ticket } from '../../types';

interface Params {
  ticket: Ticket;
  role: Role;
  user: Session;
  onUpdate: (ticket: Ticket) => void;
}

export function useTicketDetail({ ticket, role, user, onUpdate }: Params) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('conversa');
  const isTeam = role !== 'cliente'; // agente e administrador atendem o chamado
  const isMine = ticket.agente === user.nome;
  const team = Array.from(new Set([user.nome, ...AGENTES])).filter((a) => a !== ticket.agente);
  const idx = STAGES.indexOf(ticket.status === 'aguardando_cliente' ? 'em_andamento' : ticket.status);
  const activeStep = ticket.status === 'fechado' ? STAGES.length : idx;

  /** Responde ao cliente (equipe) ou atualiza o chamado (cliente), com anexos opcionais. */
  const send = (texto: string, files: File[]) => {
    const anexos = files.map(toAttachment);
    const msg: Message = {
      autor: isTeam ? (ticket.agente || t('detail.teamFallback')) : user.nome,
      tipo: isTeam ? 'agente' : 'cliente',
      data: new Date().toISOString(), texto,
      ...(anexos.length > 0 && { anexos }),
    };
    onUpdate({ ...ticket, mensagens: [...ticket.mensagens, msg], status: isTeam ? 'aguardando_cliente' : 'em_andamento' });
    toast.success(isTeam ? t('detail.toasts.replyTeam') : t('detail.toasts.replyClient'));
  };

  const addNote = (texto: string) => {
    onUpdate({ ...ticket, notas: [...ticket.notas, { autor: ticket.agente || t('detail.agentFallback'), data: new Date().toISOString(), texto }] });
    toast.success(t('detail.toasts.noteSaved'));
  };

  const setStatus = (s: StatusKey) => { onUpdate({ ...ticket, status: s }); toast.success(t('detail.toasts.statusUpdated', { status: t(`status.${s}`) })); };

  const assign = (a: string | null) => {
    onUpdate({ ...ticket, agente: a, status: ticket.status === 'aberto' ? 'em_andamento' : ticket.status });
    if (!a) toast.warning(t('detail.toasts.unassigned'));
    else if (a === user.nome) toast.success(t('detail.toasts.taken'));
    else toast.success(t('detail.toasts.reassigned', { agent: a }));
  };

  return { tab, setTab, isTeam, isMine, team, activeStep, send, addNote, setStatus, assign };
}
