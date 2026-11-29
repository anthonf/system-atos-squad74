import type { FilterChip } from '../FilterChips';
import { useColumnPreferences } from '../ColumnSelector/useApp';
import { yupResolver } from '@hookform/resolvers/yup';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import * as yup from 'yup';
import type { SlaCategoriaDto } from '../../api';
import { ApiError, chamadoDtoParaTicket, criarChamado, enviarAnexos, listarSlaCategorias, TITULO_MAX } from '../../api';
import type { Dayjs } from '../../dates';
import { DATE_FORMAT, dayjs, formatDateTime } from '../../dates';
import i18n from '../../i18n';
import { notifyApiError } from '../../notify';
import type { Role, Session, StatusKey, Ticket } from '../../types';
import { isAtRisk, isOpenTicket } from '../ui';

const PRODUCT_NONE = '';

const newTicketSchema = yup.object({
  titulo: yup.string().trim().required('validation.required').max(TITULO_MAX, 'validation.titleMax'),
  produto: yup.string().required('validation.required'),
  categoria: yup.string().required('validation.required'),
  descricao: yup.string().trim().required('validation.required'),
  anexos: yup.array<File>().default([]),
});
export type NewTicketForm = yup.InferType<typeof newTicketSchema>;

export interface NewTicketModalProps {
  user: Session;
  onClose: () => void;
  onCreate: (ticket: Ticket) => void;
}

export interface TicketListProps {
  tickets: Ticket[];
  loading: boolean;
  error: boolean;
  onRefresh: () => Promise<void>;
  role: Role;
  user: Session;
  onOpen: (id: string) => void;
  onNew: () => void;
}

export function useNewTicketModal({ user, onCreate }: NewTicketModalProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm')); // celular: modal em tela cheia
  const [opcoes, setOpcoes] = useState<SlaCategoriaDto[]>([]);   // pares produto/categoria vindos da API
  const [carregando, setCarregando] = useState(true);
  const [erroOpcoes, setErroOpcoes] = useState(false);

  const { control, handleSubmit, setError, setValue, watch, formState: { isSubmitting } } = useForm<NewTicketForm>({
    resolver: yupResolver(newTicketSchema),
    mode: 'onTouched',
    defaultValues: { titulo: '', produto: PRODUCT_NONE, categoria: '', descricao: '', anexos: [] },
  });
  const produto = watch('produto');
  const titulo = watch('titulo');
  const anexos = watch('anexos') ?? [];

  const carregarOpcoes = () => {
    setCarregando(true);
    setErroOpcoes(false);
    listarSlaCategorias()
      .then((lista) => {
        setOpcoes(lista);
        setValue('produto', lista[0]?.produto ?? PRODUCT_NONE);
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
      const criado = await criarChamado(
        { titulo: data.titulo, produto: data.produto, categoria: data.categoria, descricao: data.descricao },
        user.role === 'cliente',
      );
      if (data.anexos.length > 0) {
        try {
          await enviarAnexos(criado.codigoPublico, data.anexos);
        } catch (err) {
          notifyApiError(err, t('attachments.errors.uploadAfterCreate'));
        }
      }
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

  return { t, fullScreen, carregando, erroOpcoes, control, handleSubmit, setValue, isSubmitting, titulo, anexos, produtos, categorias, onSubmit, carregarOpcoes };
}

export interface TicketFilters {
  status: StatusKey | 'todos';
  produto: string;
  dateFrom: Dayjs | null;
  dateTo: Dayjs | null;
}

export const NO_FILTERS: TicketFilters = { status: 'todos', produto: 'todos', dateFrom: null, dateTo: null };

const TEAM_COLUMNS = ['ticket', 'title', 'company', 'opened', 'priority', 'agent', 'status'];
const CLIENT_COLUMNS = TEAM_COLUMNS.filter((id) => id !== 'company');
const REQUIRED_COLUMNS = ['ticket', 'status'];
const DEFAULT_VISIBLE = ['ticket', 'title', 'company', 'priority', 'agent', 'status']; // "opened" começa oculta

export function useTicketList({ tickets, role, user, loading, onRefresh }: TicketListProps) {
  const { t } = useTranslation();
  const isClient = role === 'cliente';
  const [filters, setFilters] = useState<TicketFilters>(NO_FILTERS);
  const [q, setQ] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const allColumnIds = isClient ? CLIENT_COLUMNS : TEAM_COLUMNS;
  const columns = useColumnPreferences('tickets', allColumnIds, REQUIRED_COLUMNS, DEFAULT_VISIBLE.filter((id) => allColumnIds.includes(id)));

  const scoped = isClient ? tickets.filter((x) => user.grupoEmpresaId != null && x.grupoEmpresaId === user.grupoEmpresaId) : tickets;

  const filtered = useMemo(() => scoped.filter((x) => {
    if (filters.status !== 'todos' && x.status !== filters.status) return false;
    if (filters.produto !== 'todos' && x.produto !== filters.produto) return false;
    if (q && !`${x.id} ${x.empresa} ${x.categoria} ${x.produto} ${x.assunto || ''}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (filters.dateFrom && dayjs(x.abertura).isBefore(filters.dateFrom.startOf('day'))) return false;
    if (filters.dateTo && dayjs(x.abertura).isAfter(filters.dateTo.endOf('day'))) return false;
    return true;
  }), [scoped, filters, q]);

  const stats = {
    total: scoped.length,
    open: scoped.filter(isOpenTicket).length,
    inService: scoped.filter((x) => x.status === 'em_andamento').length,
    risk: scoped.filter(isAtRisk).length,
  };

  const chips: FilterChip[] = [];
  if (filters.status !== 'todos') chips.push({ key: 'status', label: t(`status.${filters.status}`), onRemove: () => setFilters((f) => ({ ...f, status: 'todos' })) });
  if (filters.produto !== 'todos') chips.push({ key: 'produto', label: filters.produto, onRemove: () => setFilters((f) => ({ ...f, produto: 'todos' })) });
  if (q) chips.push({ key: 'q', label: `"${q}"`, onRemove: () => setQ('') });
  if (filters.dateFrom) chips.push({ key: 'from', label: `${t('tickets.openedFrom')}: ${filters.dateFrom.format(DATE_FORMAT)}`, onRemove: () => setFilters((f) => ({ ...f, dateFrom: null })) });
  if (filters.dateTo) chips.push({ key: 'to', label: `${t('tickets.openedTo')}: ${filters.dateTo.format(DATE_FORMAT)}`, onRemove: () => setFilters((f) => ({ ...f, dateTo: null })) });

  const clearAll = () => { setFilters(NO_FILTERS); setQ(''); };
  const refresh = () => onRefresh();
  const produtos = useMemo(() => [...new Set(scoped.map((x) => x.produto))].sort(), [scoped]);

  /** Exporta a lista filtrada em CSV (separador ";" e BOM, para abrir direto no Excel). */
  const exportCsv = () => {
    // Neutraliza fórmulas ao abrir conteúdo fornecido por usuários no Excel.
    const cell = (v: string) => {
      const safe = /^\s*[=+@-]/.test(v) || /^[\t\r\n]/.test(v) ? `'${v}` : v;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = ['id', 'titulo', 'categoria', 'produto', 'empresa', 'prioridade', 'status', 'agente', 'abertura'];
    const lines = filtered.map((x) => [x.id, x.assunto ?? '', x.categoria, x.produto, x.empresa, t(`priority.${x.prioridade}`), t(`status.${x.status}`), x.agente ?? '', formatDateTime(x.abertura)].map(cell).join(';'));
    const blob = new Blob(['\uFEFF' + [header.map(cell).join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chamados-${dayjs().format('YYYY-MM-DD')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(t('tickets.exported', { n: filtered.length }));
  };

  return {
    isClient, canOpen: Boolean(user.grupoEmpresaId) && (isClient || role === 'admin'),
    filters, setFilters, q, setQ, filtersOpen, openFilters: () => setFiltersOpen(true), closeFilters: () => setFiltersOpen(false),
    refreshing: loading, refresh, exportCsv, produtos, columns, allColumnIds, requiredColumnIds: REQUIRED_COLUMNS,
    scoped, filtered, stats, chips, clearAll,
    resetPageKey: JSON.stringify([filters.status, filters.produto, q, filters.dateFrom?.valueOf(), filters.dateTo?.valueOf()]),
  };
}
