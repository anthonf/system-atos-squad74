// Cliente HTTP autenticado. JWT em memória; cookie HttpOnly apenas nos endpoints de autenticação.
import i18n from './i18n';
import {
  ANEXO_TAMANHO_MAX,
  ANEXO_TOTAL_ENVIO_MAX,
  ANEXOS_POR_ENVIO_MAX,
  formatarBytes,
  validarArquivosAnexo,
  type AnexoDto,
} from './attachments';
import { ApiError, responseError, send } from './http';
import { ensureAccessToken, expireSession, getAuthEpoch, getTokenVersion, refreshSession } from './auth';
import { parseApiDate } from './dates';
import { downloadAuthed, uploadMultipart, type UploadProgress } from './upload';
import type {
  ApuracaoSla, CicloSla, PriorityKey, ResultadoSla, Session, SlaEstadoApi, StatusKey, Ticket, TipoInteracaoApi,
} from './types';

export type { AnexoDto };

export const TITULO_MAX = 200;

export interface NotificacaoSlaDto {
  id: string;
  codigoPublico: string;
  dimensao: 'Resposta' | 'Resolucao';
  nivel: 'Preventivo' | 'Estouro';
  prazo: string;
  criadoEm: string;
  lidaEm: string | null;
  cancelada: boolean;
}
export interface PaginaNotificacoesSlaDto {
  itens: NotificacaoSlaDto[];
  pagina: number;
  tamanho: number;
  total: number;
  naoLidas: number;
}
export const listarNotificacoesSla = (pagina = 1, { signal }: { signal?: AbortSignal } = {}) =>
  request<PaginaNotificacoesSlaDto>(`/api/notificacoes/sla?pagina=${pagina}&tamanho=20`, { signal });
export const contarNotificacoesSla = ({ signal }: { signal?: AbortSignal } = {}) =>
  request<{ naoLidas: number }>('/api/notificacoes/sla/nao-lidas/contagem', { signal });
export const marcarNotificacaoSlaLida = (id: string, { signal }: { signal?: AbortSignal } = {}) =>
  request<void>(`/api/notificacoes/sla/${encodeURIComponent(id)}/leitura`, { method: 'PUT', signal });
export const marcarTodasNotificacoesSlaLidas = ({ signal }: { signal?: AbortSignal } = {}) =>
  request<void>('/api/notificacoes/sla/leituras', { method: 'PUT', signal });

/* ---------------------------------------------------------------------- */
/* Contratos da API (espelham os DTOs do backend)                          */
/* ---------------------------------------------------------------------- */

export type PapelApi = 'Cliente' | 'Agente' | 'Supervisor' | 'Admin';
/** Papéis de funcionários internos: podem ser cadastrados sem grupo de empresa e recebem convite de ativação. */
export type PapelInterno = Exclude<PapelApi, 'Cliente'>;
export type StatusApi = 'Aberto' | 'EmAndamento' | 'AguardandoCliente' | 'Resolvido' | 'Fechado';

export interface SlaCategoriaDto {
  produto: string;
  categoria: string;
  prioridade: string;
}

/** Espelha `ResultadoPrazoSlaDto`; enums são serializados como texto pelo backend. */
export interface ResultadoPrazoSlaDto {
  prazo: string | null;
  momentoEfetivo: string | null;
  estado: SlaEstadoApi;
  atrasoSegundos: number | null;
  antecedenciaSegundos: number | null;
  motivo?: string | null;
}

/** Espelha `CicloSlaDto`. */
export interface CicloSlaDto {
  numero: number;
  inicioEm: string;
  resolvidoEm?: string | null;
  fechadoEm?: string | null;
  reabertoEm?: string | null;
}

/** Espelha `ApuracaoSlaDto`. Campo aditivo: respostas legadas podem não enviá-lo. */
export interface ApuracaoSlaDto {
  avaliadoEm: string;
  resposta: ResultadoPrazoSlaDto;
  resolucao: ResultadoPrazoSlaDto;
  historicoCompleto: boolean;
  ciclos: CicloSlaDto[];
}

export interface ChamadoDto {
  id: number;
  codigoPublico: string;
  usuarioId: number;
  grupoEmpresaId: number;
  agenteId: number | null;
  produto: string;
  categoria: string;
  titulo: string;
  descricao: string;
  status: StatusApi;
  prioridade: string;
  slaPrazo: string;
  criadoEm: string;
  slaPrazoResposta?: string | null;
  aguardandoDesde?: string | null;
  atualizadoEm?: string | null;
  fechadoEm?: string | null;
  usuarioNome?: string | null;
  grupoEmpresaNome?: string | null;
  agenteNome?: string | null;
  apuracaoSla?: ApuracaoSlaDto | null;
}

export interface InteracaoDto {
  id: number;
  usuarioId: number;
  tipo: TipoInteracaoApi;
  mensagem: string;
  criadoEm: string;
  anexos?: AnexoDto[];
  usuarioNome?: string | null;
  papelUsuario?: PapelApi | null;
}

export interface ChamadoDetalheDto {
  chamado: ChamadoDto;
  interacoes: InteracaoDto[];
}

export interface AgenteDto {
  id: number;
  nome: string;
  papel: PapelInterno;
}

export interface FiltrosChamados {
  status?: StatusApi;
  categoria?: string;
  produto?: string;
  agenteId?: number;
  grupoEmpresaId?: number;
  semAgente?: boolean;
}

export interface AtribuirChamadoInput {
  agenteId?: number;
  automatico?: boolean;
  desatribuir?: boolean;
}

export interface NovoChamadoInput {
  titulo: string;
  produto: string;
  categoria: string;
  descricao: string;
}

export interface UsuarioDto {
  id: number;
  nome: string;
  email: string;
  grupoEmpresaId: number | null;
  grupoEmpresaNome: string | null;
  papel: PapelApi;
}

/** Resposta de POST /api/usuarios para Admin, Supervisor e Agente (convite de ativação). */
export interface ConviteFuncionarioDto extends UsuarioDto {
  papel: PapelInterno;
  tokenAtivacao: string;
  expiraEm: string;
}

/** Distingue a resposta de convite (funcionário interno) da resposta de cliente. */
export function isConviteFuncionario(
  usuario: UsuarioDto | ConviteFuncionarioDto,
): usuario is ConviteFuncionarioDto {
  return usuario !== null && typeof usuario === 'object' && 'tokenAtivacao' in usuario
    && typeof usuario.tokenAtivacao === 'string' && usuario.tokenAtivacao.trim().length > 0
    && Number.isInteger(usuario.id) && usuario.id > 0
    && typeof usuario.nome === 'string' && usuario.nome.trim().length > 0
    && 'expiraEm' in usuario && typeof usuario.expiraEm === 'string'
    && Number.isFinite(Date.parse(usuario.expiraEm))
    && ['Admin', 'Supervisor', 'Agente'].includes(usuario.papel);
}

export interface NovoUsuarioInput {
  nome: string;
  email: string;
  /** Obrigatório apenas para Cliente; funcionários internos enviam null. */
  grupoEmpresaId: number | null;
  papel: PapelApi;
}

/* ---------------------------------------------------------------------- */
/* Transporte                                                              */
/* ---------------------------------------------------------------------- */

export { ApiError } from './http';

async function request<T>(path: string, { method = 'GET', body, signal }: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let token = await ensureAccessToken();
  const epoch = getAuthEpoch();
  const observedVersion = getTokenVersion();
  for (let attempt = 0; attempt < 2; attempt++) {
    if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);
    const response = await send(path, {
      method,
      headers: {
        Accept: 'application/json', Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      ...(signal ? { signal } : {}),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);
    if (response.status === 401 && attempt === 0) {
      await refreshSession(observedVersion);
      if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);
      token = await ensureAccessToken();
      continue;
    }
    if (response.status === 401) expireSession(epoch);
    if (!response.ok) throw await responseError(response);
    const payload = response.status === 204 ? null : await response.json();
    if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);
    return payload as T;
  }
  throw new ApiError(i18n.t('api.unauthorized'), 401);
}

/* ---------------------------------------------------------------------- */
/* Chamados — equipe (JWT interno)                                         */
/* ---------------------------------------------------------------------- */

export const listarChamados = (filtros: FiltrosChamados = {}, { signal }: { signal?: AbortSignal } = {}) => {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([chave, valor]) => {
    if (valor !== undefined && valor !== null) params.append(chave, String(valor));
  });
  const query = params.toString();
  return request<ChamadoDto[]>(`/api/chamados${query ? `?${query}` : ''}`, { signal });
};

export const consultarChamado = (codigoPublico: string, { signal }: { signal?: AbortSignal } = {}) =>
  request<ChamadoDetalheDto>(`/api/chamados/${encodeURIComponent(codigoPublico)}`, { signal });

export const responderChamado = (
  codigoPublico: string,
  mensagem: string,
  tipo: TipoInteracaoApi = 'Publica',
) => request<InteracaoDto>(`/api/chamados/${encodeURIComponent(codigoPublico)}/interacoes`, {
  method: 'POST',
  body: { mensagem, tipo },
});

export const mudarStatusChamado = (codigoPublico: string, novoStatus: StatusApi) =>
  request<ChamadoDto>(`/api/chamados/${encodeURIComponent(codigoPublico)}/status`, {
    method: 'PATCH',
    body: { novoStatus },
  });

export const atribuirChamado = (codigoPublico: string, input: AtribuirChamadoInput) =>
  request<ChamadoDto>(`/api/chamados/${encodeURIComponent(codigoPublico)}/atribuir`, {
    method: 'PATCH',
    body: input,
  });

export const listarAgentes = () => request<AgenteDto[]>('/api/usuarios/agentes');

/** Opções reais de produto/categoria (tabela sla_categoria). */
export const listarSlaCategorias = () => request<SlaCategoriaDto[]>('/api/sla-categorias');

/** Abre chamado: Cliente usa /api/chamados/cliente; equipe usa /api/chamados/interno. */
export const criarChamado = ({ titulo, produto, categoria, descricao }: NovoChamadoInput, cliente = false) =>
  request<ChamadoDto>(cliente ? '/api/chamados/cliente' : '/api/chamados/interno', {
    method: 'POST',
    body: { titulo: titulo.trim(), produto, categoria, mensagemInicial: descricao.trim() },
  });

export async function enviarAnexos(
  codigoPublico: string,
  arquivos: File[],
  interacaoId?: number,
  onProgress?: (progress: UploadProgress) => void,
): Promise<AnexoDto[]> {
  const erros = validarArquivosAnexo(arquivos);
  if (erros.length > 0) {
    throw new ApiError(i18n.t(erros[0], {
      max: ANEXOS_POR_ENVIO_MAX,
      size: formatarBytes(ANEXO_TAMANHO_MAX),
      total: formatarBytes(ANEXO_TOTAL_ENVIO_MAX),
    }), 400, erros);
  }
  const dados = new FormData();
  arquivos.forEach((arquivo) => dados.append('arquivos', arquivo, arquivo.name));
  if (interacaoId !== undefined) dados.append('interacaoId', String(interacaoId));
  return uploadMultipart<AnexoDto[]>(
    `/api/chamados/${encodeURIComponent(codigoPublico)}/anexos`,
    dados,
    onProgress,
  );
}

export async function baixarAnexo(codigoPublico: string, anexo: AnexoDto): Promise<void> {
  const response = await downloadAuthed(
    `/api/chamados/${encodeURIComponent(codigoPublico)}/anexos/${anexo.id}`,
  );
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = anexo.nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------------------------------------------------------------- */
/* Administração de usuários (perfil Admin)                                */
/* ---------------------------------------------------------------------- */

export const listarUsuariosDoGrupo = (grupoEmpresaId: number) =>
  request<UsuarioDto[]>(`/api/usuarios?grupoEmpresaId=${encodeURIComponent(grupoEmpresaId)}`);

export interface FuncionarioListaDto {
  id: number;
  nome: string;
  email: string;
  papel: PapelApi;
  situacao: 'Pendente' | 'Ativa' | 'Inativa';
}

/** Lista todos os funcionários internos (Admin, Supervisor, Agente) com situação da credencial. */
export const listarFuncionarios = () => request<FuncionarioListaDto[]>('/api/usuarios/funcionarios');

/** Cliente retorna UsuarioDto; funcionário interno retorna ConviteFuncionarioDto. */
export const cadastrarUsuario = ({ nome, email, grupoEmpresaId, papel }: NovoUsuarioInput) =>
  request<UsuarioDto | ConviteFuncionarioDto>('/api/usuarios', {
    method: 'POST',
    body: { nome: nome.trim(), email: email.trim().toLowerCase(), grupoEmpresaId, papel },
  });

/* ---------------------------------------------------------------------- */
/* Mapeamento para o modelo das telas                                      */
/* ---------------------------------------------------------------------- */

const HORA = 3600 * 1000;
const PRIORIDADE: Record<string, PriorityKey> = { alta: 'alta', media: 'media', baixa: 'baixa' };
const STATUS: Record<string, StatusKey> = {
  aberto: 'aberto', emandamento: 'em_andamento', aguardandocliente: 'aguardando_cliente', resolvido: 'resolvido', fechado: 'fechado',
};
export const STATUS_API: Record<StatusKey, StatusApi> = {
  aberto: 'Aberto', em_andamento: 'EmAndamento', aguardando_cliente: 'AguardandoCliente', resolvido: 'Resolvido', fechado: 'Fechado',
};

export const normalizar = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f_\s]/g, '').toLowerCase();
export const statusDtoParaKey = (status: string): StatusKey => STATUS[normalizar(status)] ?? 'aberto';

const dataApiOuNull = (valor?: string | null): string | null =>
  valor ? parseApiDate(valor).toISOString() : null;

/** Converte a apuração oficial; ausência do campo é esperada em respostas legadas. */
export function apuracaoSlaDtoParaTicket(dto?: ApuracaoSlaDto | null): ApuracaoSla | undefined {
  if (!dto?.resposta || !dto.resolucao) return undefined;
  const resultado = (valor: ResultadoPrazoSlaDto): ResultadoSla => ({
    prazo: dataApiOuNull(valor.prazo),
    momentoEfetivo: dataApiOuNull(valor.momentoEfetivo),
    estado: valor.estado,
    atrasoSegundos: valor.atrasoSegundos ?? null,
    antecedenciaSegundos: valor.antecedenciaSegundos ?? null,
    motivo: valor.motivo ?? null,
  });
  const ciclo = (valor: CicloSlaDto): CicloSla => ({
    numero: valor.numero,
    inicioEm: parseApiDate(valor.inicioEm).toISOString(),
    resolvidoEm: dataApiOuNull(valor.resolvidoEm),
    fechadoEm: dataApiOuNull(valor.fechadoEm),
    reabertoEm: dataApiOuNull(valor.reabertoEm),
  });
  return {
    avaliadoEm: parseApiDate(dto.avaliadoEm).toISOString(),
    resposta: resultado(dto.resposta),
    resolucao: resultado(dto.resolucao),
    historicoCompleto: dto.historicoCompleto,
    ciclos: (dto.ciclos ?? []).map(ciclo),
  };
}

/** ChamadoDto (e, opcionalmente, as interações do detalhe) -> formato usado pelas telas. */
export function chamadoDtoParaTicket(dto: ChamadoDto, user: Session, interacoes: InteracaoDto[] = []): Ticket {
  const prazo = parseApiDate(dto.slaPrazo);
  const criado = parseApiDate(dto.criadoEm);
  const total = Math.max(1, Math.round((prazo.valueOf() - criado.valueOf()) / HORA));
  const restante = Math.max(0, Math.min(total, Math.round((prazo.valueOf() - Date.now()) / HORA)));
  const abertura = criado.toISOString();
  const autorPadrao = dto.usuarioNome || user.nome;
  const mensagens = interacoes
    .filter((i) => i.tipo === 'Publica')
    .map((i) => ({
      autor: i.usuarioNome || (i.usuarioId === dto.usuarioId ? autorPadrao : user.nome),
      autorId: i.usuarioId,
      tipo: i.papelUsuario && i.papelUsuario !== 'Cliente' ? 'agente' as const : 'cliente' as const,
      tipoInteracao: 'Publica' as const,
      data: parseApiDate(i.criadoEm).toISOString(),
      texto: i.mensagem,
      anexos: i.anexos ?? [],
    }));
  if (mensagens.length === 0 && dto.descricao) {
    mensagens.push({
      autor: autorPadrao,
      autorId: dto.usuarioId,
      tipo: 'cliente',
      tipoInteracao: 'Publica',
      data: abertura,
      texto: dto.descricao,
      anexos: [],
    });
  }
  const notas = interacoes
    .filter((i) => i.tipo === 'NotaInterna')
    .map((i) => ({
      autor: i.usuarioNome || user.nome,
      autorId: i.usuarioId,
      tipoInteracao: 'NotaInterna' as const,
      data: parseApiDate(i.criadoEm).toISOString(),
      texto: i.mensagem,
      anexos: i.anexos ?? [],
    }));

  return {
    id: dto.codigoPublico,
    usuarioId: dto.usuarioId,
    grupoEmpresaId: dto.grupoEmpresaId,
    agenteId: dto.agenteId,
    empresa: dto.grupoEmpresaNome || user.empresa || '—',
    contato: dto.usuarioNome || user.nome,
    produto: dto.produto,
    categoria: dto.categoria,
    assunto: dto.titulo,
    prioridade: PRIORIDADE[normalizar(dto.prioridade)] ?? 'media',
    status: statusDtoParaKey(dto.status),
    agente: dto.agenteNome ?? null,
    apuracaoSla: apuracaoSlaDtoParaTicket(dto.apuracaoSla),
    // Legado: só usado pela interface quando a API antiga não envia apuracaoSla.
    slaTotal: total,
    slaRestante: restante,
    abertura,
    aguardandoDesde: dto.aguardandoDesde ? parseApiDate(dto.aguardandoDesde).toISOString() : undefined,
    // `SlaPrazo` é o prazo de resolução (RF07), não o encerramento automático por inatividade.
    mensagens,
    notas,
  };
}

export interface ConfiguracaoSlaDto {
  id: number; produto: string; categoria: string;
  prioridade: 'Baixa' | 'Media' | 'Alta' | 'Urgente';
  tempoResposta: number; tempoResolucao: number; ativo: boolean; versao: number;
}
export type SalvarConfiguracaoSlaInput = Omit<ConfiguracaoSlaDto, 'id' | 'versao'> & { versao?: number };
export const listarConfiguracoesSla = (signal?: AbortSignal) =>
  request<ConfiguracaoSlaDto[]>('/api/sla-categorias/configuracoes', { signal });
export const salvarConfiguracaoSla = (id: number | undefined, body: SalvarConfiguracaoSlaInput, signal?: AbortSignal) =>
  request<ConfiguracaoSlaDto>(`/api/sla-categorias/configuracoes${id === undefined ? '' : `/${id}`}`, { method: id === undefined ? 'POST' : 'PUT', body, signal });
export const listarEspecialidadesAgente = (id: number, signal?: AbortSignal) => request<number[]>(`/api/agentes/${id}/especialidades`, { signal });
export const salvarEspecialidadesAgente = (id: number, ids: number[], signal?: AbortSignal) => request<void>(`/api/agentes/${id}/especialidades`, { method: 'PUT', body: ids, signal });

export interface DesatribuicaoDto {
  id: string; chamadoId: number; codigoPublico: string; solicitanteId: number;
  justificativa: string; estado: 'Pendente' | 'Aceita' | 'Recusada' | 'Cancelada';
  solicitanteNome: string | null; decisorNome: string | null; decisorId: number | null; criadoEm: string; decididoEm: string | null;
}
export interface NotificacaoDesatribuicaoDto {
  id: string; codigoPublico: string; evento: 'Pendente' | 'Aceita' | 'Recusada' | 'Cancelada' | 'NaFila';
  criadoEm: string; lidaEm: string | null;
}
export const listarDesatribuicoes = (codigo?: string, signal?: AbortSignal) =>
  request<DesatribuicaoDto[]>(`/api/desatribuicoes${codigo ? `?codigo=${encodeURIComponent(codigo)}` : ''}`, { signal });
export const solicitarDesatribuicao = (codigo: string, justificativa: string) =>
  request<DesatribuicaoDto>(`/api/desatribuicoes/chamados/${encodeURIComponent(codigo)}`, { method: 'POST', body: { justificativa } });
export const decidirDesatribuicao = (id: string, aceitar: boolean) =>
  request<DesatribuicaoDto>(`/api/desatribuicoes/${encodeURIComponent(id)}/decisao`, { method: 'PUT', body: { aceitar } });
export const listarNotificacoesDesatribuicao = (signal?: AbortSignal) =>
  request<NotificacaoDesatribuicaoDto[]>('/api/desatribuicoes/notificacoes', { signal });
export const lerNotificacaoDesatribuicao = (id: string) =>
  request<void>(`/api/desatribuicoes/notificacoes/${encodeURIComponent(id)}/leitura`, { method: 'PUT' });
