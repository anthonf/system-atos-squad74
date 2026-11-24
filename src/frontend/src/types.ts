// Tipos de domínio compartilhados pelo front.

export type ThemeMode = 'light' | 'dark';
export type Role = 'cliente' | 'agente' | 'supervisor' | 'admin';

export type StatusKey = 'aberto' | 'em_andamento' | 'aguardando_cliente' | 'resolvido' | 'fechado';
export type PriorityKey = 'alta' | 'media' | 'baixa';
export type ToneKey = 'info' | 'warning' | 'error' | 'success' | 'purple' | 'muted';
export type TipoInteracaoApi = 'Publica' | 'NotaInterna';

/** Estados oficiais devolvidos pelo backend em `apuracaoSla`. */
export type SlaEstadoApi = 'Pendente' | 'Cumprido' | 'Violado' | 'Indeterminado';

/** Apuração de um dos prazos do SLA (resposta ou resolução). */
export interface ResultadoSla {
  /** Prazo oficial em ISO 8601; `null` quando o backend não possui o prazo. */
  prazo: string | null;
  /** Instante efetivo (resposta da equipe ou primeira resolução) em ISO 8601. */
  momentoEfetivo: string | null;
  estado: SlaEstadoApi;
  atrasoSegundos: number | null;
  antecedenciaSegundos: number | null;
  /** Motivo do estado `Indeterminado` (ex.: HistoricoInsuficiente, PrazoAusente). */
  motivo: string | null;
}

/** Ciclo de atendimento usado pelo backend para apurar reaberturas. */
export interface CicloSla {
  numero: number;
  inicioEm: string;
  resolvidoEm: string | null;
  fechadoEm: string | null;
  reabertoEm: string | null;
}

/** Apuração oficial do SLA calculada pelo backend no instante `avaliadoEm`. */
export interface ApuracaoSla {
  avaliadoEm: string;
  resposta: ResultadoSla;
  resolucao: ResultadoSla;
  historicoCompleto: boolean;
  ciclos: CicloSla[];
}

export interface Message {
  autor: string;
  autorId: number;
  /** Classificação usada pela interface (define a cor/balão da mensagem). */
  tipo: 'cliente' | 'agente';
  tipoInteracao: TipoInteracaoApi;
  /** Data/hora em ISO 8601 (exibida com formatDateTime). */
  data: string;
  texto: string;
}

export interface Note {
  autor: string;
  autorId: number;
  tipoInteracao: TipoInteracaoApi;
  /** Data/hora em ISO 8601. */
  data: string;
  texto: string;
}

export interface Ticket {
  id: string;
  usuarioId: number;
  grupoEmpresaId: number | null;
  agenteId: number | null;
  empresa: string;
  contato: string;
  produto: string;
  categoria: string;
  /** Título informado na abertura (obrigatório para chamados criados pela API). */
  assunto?: string;
  prioridade: PriorityKey;
  status: StatusKey;
  agente: string | null;
  /**
   * Apuração oficial de resposta e resolução. Ausente em respostas legadas ou
   * imediatamente após a criação do chamado; a interface não infere cumprimento
   * a partir do status nesse caso.
   */
  apuracaoSla?: ApuracaoSla;
  /** Campos legados: mantidos apenas como fallback de exibição/risco sem `apuracaoSla`. */
  slaTotal: number;
  slaRestante: number;
  /** Datas em ISO 8601 (exibidas com formatDateTime, DD/MM/YYYY). */
  abertura: string;
  aguardandoDesde?: string;
  /** Prazo próprio de encerramento por inatividade. Não é o `slaPrazo` de resolução. */
  prazoAutoEncerramento?: string;
  mensagens: Message[];
  notas: Note[];
}

export interface Session {
  usuarioId?: number;
  grupoEmpresaId?: number | null;
  role: Role;
  nome: string;
  empresa: string | null;
  email?: string;
}

export interface AppNotification {
  id: number;
  texto: string;
  data: string;
  lida: boolean;
}
