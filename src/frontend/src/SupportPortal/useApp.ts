import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { chamadoDtoParaTicket, consultarChamado, listarChamados } from '../api';
import { getAuthState, getAuthEpoch, getTokenVersion, logout as logoutSession, restoreSession, subscribeAuth } from '../auth';
import { usePeriodicRevalidation } from '../hooks/usePeriodicRevalidation';
import type { Lang } from '../i18n';
import { LANGS } from '../i18n';
import { notifyApiError } from '../notify';
import { ApiError } from '../http';
import { buildTheme } from '../theme';
import { useAccessibility } from '../accessibility';
import type { Session, ThemeMode, Ticket } from '../types';

export interface TicketDetailRouteProps {
  tickets: Ticket[];
  session: Session;
  onUpdate: (ticket: Ticket) => void;
  onDenied: (id: string) => void;
}

export function useApp() {
  const { t: tr, i18n: i18nInstance } = useTranslation();
  const lang: Lang = (LANGS as readonly string[]).includes(i18nInstance.language) ? (i18nInstance.language as Lang) : 'pt';
  const location = useLocation();
  const navigate = useNavigate();
  const activationSuccess = Boolean((location.state as { activationSuccess?: boolean } | null)?.activationSuccess);
  const [themeMode, changeTheme] = useState<ThemeMode>(() => {
    try { return localStorage.getItem('atos.theme') === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });
  const setThemeMode = (mode: ThemeMode) => {
    changeTheme(mode);
    try { localStorage.setItem('atos.theme', mode); } catch { /* Storage may be disabled. */ }
  };
  const accessibility = useAccessibility();
  const theme = useMemo(() => buildTheme(themeMode, accessibility.contrast, accessibility.size), [themeMode, accessibility.contrast, accessibility.size]);

  const { session, status: authStatus } = useSyncExternalStore(subscribeAuth, getAuthState);
  useEffect(() => { void restoreSession(); }, []);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showNewTicket, setShowNewTicket] = useState(false);

  const carregarSeq = useRef(0);

  const carregarChamados = useCallback(async (silencioso = false, signal?: AbortSignal) => {
    if (!session) return;
    const seq = ++carregarSeq.current;
    const epochNoInicio = getAuthEpoch();
    const versaoNoInicio = getTokenVersion();
    if (!silencioso) {
      setTicketsLoading(true);
      setTicketsError(false);
    }
    try {
      const filtros = session.role === 'cliente' && session.grupoEmpresaId
        ? { grupoEmpresaId: session.grupoEmpresaId }
        : {};
      const lista = await listarChamados(filtros, { signal });
      // Proteção contra estado obsoleto: ignora respostas de requisições
      // iniciadas antes de desmontagem, troca de rota ou troca de sessão.
      if (signal?.aborted || seq !== carregarSeq.current) return;
      if (getAuthEpoch() !== epochNoInicio || getTokenVersion() !== versaoNoInicio) return;
      setTickets(lista.map((dto) => chamadoDtoParaTicket(dto, session)));
    } catch (error) {
      if (signal?.aborted || (error as DOMException).name === 'AbortError') return;
      if (seq !== carregarSeq.current) return;
      if (getAuthEpoch() !== epochNoInicio || getTokenVersion() !== versaoNoInicio) return;
      if (!silencioso) {
        setTicketsError(true);
        notifyApiError(error, tr('tickets.loadError'));
      }
    } finally {
      if (!silencioso && seq === carregarSeq.current) setTicketsLoading(false);
    }
  }, [session, tr]);

  const revalidarLista = location.pathname === '/chamados' || location.pathname === '/relatorios';
  useEffect(() => {
    if (!session) { setTickets([]); setTicketsLoading(false); return; }
    if (!revalidarLista) return;
    const controller = new AbortController();
    void carregarChamados(false, controller.signal);
    return () => controller.abort();
  }, [session, carregarChamados, revalidarLista]);

  const revalidarChamados = useCallback((signal: AbortSignal) => carregarChamados(true, signal), [carregarChamados]);
  usePeriodicRevalidation(revalidarChamados, Boolean(session) && revalidarLista);


  const updateTicket = useCallback((updated: Ticket) => setTickets((prev) => prev.some((t) => t.id === updated.id)
    ? prev.map((t) => (t.id === updated.id ? updated : t))
    : [...prev, updated]), []);
  const removeTicket = useCallback((id: string) => setTickets((prev) => prev.filter((t) => t.id !== id)), []);
  const createTicket = (t: Ticket) => {
    setTickets((prev) => [t, ...prev]);
    setShowNewTicket(false);
  };
  const login = (_session: Session) => {
    if (location.pathname === '/' || location.pathname === '/login') navigate('/chamados', { replace: true });
  };
  const logout = () => {
    setShowNewTicket(false);
    navigate('/login', { replace: true });
    void logoutSession().catch(error => notifyApiError(error, tr('api.generic')));
  };

  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!session) return;
    setMobileNavOpen(false);
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname, session]);

  return {
    tr,
    lang,
    location,
    navigate,
    activationSuccess,
    accessibility,
    themeMode,
    setThemeMode,
    theme,
    session,
    authStatus,
    tickets,
    ticketsLoading,
    ticketsError,
    carregarChamados,
    removeTicket,
    mobileNavOpen,
    setMobileNavOpen,
    showNewTicket,
    setShowNewTicket,
    updateTicket,
    createTicket,
    login,
    logout,
    mainRef,
  };
}

export function useTicketDetailRoute({ tickets, session, onUpdate, onDenied }: TicketDetailRouteProps) {
  const { t: tr } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const carregarSeq = useRef(0);

  const carregar = useCallback(async (silencioso = false, signal?: AbortSignal) => {
    if (!id) return;
    const seq = ++carregarSeq.current;
    const epochNoInicio = getAuthEpoch();
    const versaoNoInicio = getTokenVersion();
    if (!silencioso) {
      setLoading(true);
      setError(false);
      setNotFound(false);
    }
    try {
      const detalhe = await consultarChamado(id, { signal });
      // Proteção contra estado obsoleto: ignora respostas de requisições
      // iniciadas antes de desmontagem, troca de rota ou troca de sessão.
      if (signal?.aborted || seq !== carregarSeq.current) return;
      if (getAuthEpoch() !== epochNoInicio || getTokenVersion() !== versaoNoInicio) return;
      onUpdate(chamadoDtoParaTicket(detalhe.chamado, session, detalhe.interacoes));
    } catch (err) {
      if (signal?.aborted || (err as DOMException).name === 'AbortError') return;
      if (seq !== carregarSeq.current) return;
      if (getAuthEpoch() !== epochNoInicio || getTokenVersion() !== versaoNoInicio) return;

      const negado = err instanceof ApiError && (err.status === 403 || err.status === 404);
      if (negado) {
        // Perdeu o acesso (reatribuição, desatribuição, grupo ou remoção):
        // descarta o chamado do estado mesmo em revalidação silenciosa para
        // não continuar exibindo dados antigos.
        setNotFound(true);
        setError(false);
        onDenied(id);
        if (!silencioso) notifyApiError(err, tr('detail.loadError'));
        return;
      }

      if (!silencioso) {
        setNotFound(false);
        setError(true);
        notifyApiError(err, tr('detail.loadError'));
      }
    } finally {
      if (!silencioso && seq === carregarSeq.current) setLoading(false);
    }
  }, [id, session, onUpdate, onDenied, tr]);

  const recarregar = useCallback(() => carregar(), [carregar]);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void carregar(false, controller.signal);
    return () => controller.abort();
  }, [id, carregar]);
  const revalidarDetalhe = useCallback((signal: AbortSignal) => carregar(true, signal), [carregar]);
  usePeriodicRevalidation(revalidarDetalhe, Boolean(id));

  const ticket = tickets.find((x) => x.id === id);
  // Defesa adicional de interface; a autorização efetiva é feita pela API.
  const canView = Boolean(ticket && (
    session.role === 'cliente'
      ? session.grupoEmpresaId != null && ticket.grupoEmpresaId === session.grupoEmpresaId
      : session.role === 'agente'
        ? ticket.agenteId === session.usuarioId
        : true
  ));
  const backToList = () => navigate('/chamados');
  return { ticket, canView, loading, error, notFound, recarregar, backToList };
}
