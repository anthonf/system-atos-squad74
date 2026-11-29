
import { expect, type Page } from '@playwright/test';

/**
 * Credenciais sintéticas utilizadas exclusivamente nos testes E2E.
 * A autenticação é simulada pelo Playwright, sem alterar o backend
 * ou o mecanismo real de login da aplicação.
 */
export const AGENT = {
  nome: 'Gabriel Guimaraes',
  email: process.env.E2E_AGENT_EMAIL || 'gabriel.guimaraes@atoscapital.com',
  password: process.env.E2E_AGENT_PASSWORD || 'e2e-playwright',
};

/** Chamado do seed: aberto, sem agente — ponto de partida do ciclo de vida. */
export const TICKET_ID = process.env.E2E_TICKET_ID || 'AC-2026-00213';
export const TICKET_TITLE = 'Erro de sistema · Joe SFA B1';

/**
 * Esconde o badge do Netlify para não interceptar cliques
 * durante os testes de interface.
 */
async function hideNetlifyBadge(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const css =
      '#nl-badge-frame, iframe[title="Powered by Netlify"] { display: none !important; visibility: hidden !important; }';

    const apply = () => {
      if (document.getElementById('e2e-hide-netlify-badge')) return;

      const style = document.createElement('style');
      style.id = 'e2e-hide-netlify-badge';
      style.textContent = css;
      document.head?.appendChild(style);
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', apply, { once: true });
    } else {
      apply();
    }
  });
}

type StatusMock = 'Aberto' | 'EmAndamento' | 'AguardandoCliente' | 'Resolvido' | 'Fechado';

interface InteracaoMock {
  id: number;
  usuarioId: number;
  tipo: 'Publica' | 'NotaInterna';
  mensagem: string;
  criadoEm: string;
  usuarioNome: string;
  papelUsuario: 'Agente';
  anexos: [];
}

/** Sobe um backend sintético completo: o token falso do E2E não é aceito pela API real. */
async function mockBackend(page: Page): Promise<void> {
  const state: {
    autenticado: boolean;
    status: StatusMock;
    agenteId: number | null;
    interacoes: InteracaoMock[];
  } = { autenticado: false, status: 'Aberto', agenteId: null, interacoes: [] };

  const agora = () => new Date().toISOString();
  const prazo = () => new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
  const authResult = () => ({
    token: 'e2e-synthetic-token',
    expiraEm: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    usuarioId: 1,
    nome: AGENT.nome,
    email: AGENT.email,
    // A atribuição de chamados exige supervisor/admin (PolicyAtribuicao no backend).
    papel: 'Supervisor',
    grupoEmpresaId: null,
  });
  const chamado = () => ({
    id: 213,
    codigoPublico: TICKET_ID,
    usuarioId: 42,
    grupoEmpresaId: 1,
    agenteId: state.agenteId,
    produto: 'Atos Capital',
    categoria: 'Sistema',
    titulo: TICKET_TITLE,
    descricao: 'Erro ao fechar a visita no Joe SFA B1.',
    status: state.status,
    prioridade: 'Media',
    slaPrazo: prazo(),
    slaPrazoResposta: prazo(),
    criadoEm: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    atualizadoEm: agora(),
    usuarioNome: 'Cliente Portal',
    grupoEmpresaNome: 'Atos Capital',
    agenteNome: state.agenteId === 1 ? AGENT.nome : null,
  });

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const vazio = () => route.fulfill({ status: 204 });

    // Antes do login o refresh deve falhar para que a tela inicial vá para /login.
    if (pathname === '/api/auth/refresh' && method === 'POST') {
      return state.autenticado ? json(200, authResult()) : json(401, { mensagem: 'Token de renovação não fornecido.' });
    }
    if (pathname === '/api/auth/login' && method === 'POST') {
      state.autenticado = true;
      state.status = 'Aberto';
      state.agenteId = null;
      state.interacoes = [];
      return json(200, authResult());
    }
    if (pathname === '/api/auth/logout') return vazio();
    if (pathname === '/api/auth/ativar') return vazio();

    if (pathname === '/api/chamados' && method === 'GET') return json(200, [chamado()]);

    const detalhe = pathname.match(/^\/api\/chamados\/([^/]+)(?:\/(interacoes|atribuir|status|anexos))?$/);
    if (detalhe) {
      const codigo = decodeURIComponent(detalhe[1]);
      const acao = detalhe[2];
      if (codigo !== TICKET_ID) return json(404, { detail: 'Chamado não encontrado.' });
      if (!acao && method === 'GET') return json(200, { chamado: chamado(), interacoes: state.interacoes });
      if (acao === 'atribuir' && method === 'PATCH') {
        state.agenteId = 1;
        state.status = 'EmAndamento';
        return json(200, chamado());
      }
      if (acao === 'interacoes' && method === 'POST') {
        const body = JSON.parse(request.postData() || '{}') as { mensagem?: string; tipo?: InteracaoMock['tipo'] };
        const interacao: InteracaoMock = {
          id: state.interacoes.length + 1,
          usuarioId: 1,
          tipo: body.tipo ?? 'Publica',
          mensagem: body.mensagem ?? '',
          criadoEm: agora(),
          usuarioNome: AGENT.nome,
          papelUsuario: 'Agente',
          anexos: [],
        };
        state.interacoes.push(interacao);
        state.status = 'AguardandoCliente';
        return json(201, interacao);
      }
      if (acao === 'status' && method === 'PATCH') {
        const body = JSON.parse(request.postData() || '{}') as { novoStatus?: StatusMock };
        state.status = body.novoStatus ?? 'Fechado';
        return json(200, chamado());
      }
      if (acao === 'anexos' && method === 'GET') return json(200, []);
    }

    if (pathname === '/api/usuarios/agentes') {
      return json(200, [{ id: 1, nome: AGENT.nome, papel: 'Agente' }]);
    }
    if (pathname === '/api/sla-categorias') return json(200, []);
    if (pathname === '/api/notificacoes/sla/nao-lidas/contagem') return json(200, { naoLidas: 0 });
    if (pathname.startsWith('/api/notificacoes/sla')) {
      return json(200, { itens: [], pagina: 1, tamanho: 20, total: 0, naoLidas: 0 });
    }
    if (pathname.startsWith('/api/notificacoes')) return json(200, []);
    if (pathname.startsWith('/api/desatribuicoes')) return json(200, []);
    if (pathname.startsWith('/api/agentes/')) return json(200, []);

    return method === 'GET' ? json(200, []) : vazio();
  });
}

/**
 * Abre a aplicação, simula o backend e confirma que a fila de atendimento foi carregada.
 */
export async function loginAsAgent(page: Page): Promise<void> {
  await hideNetlifyBadge(page);
  await mockBackend(page);

  await page.goto('/');

  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel(/E-mail corporativo/).fill(AGENT.email);
  await page.getByLabel(/^Senha/).fill(AGENT.password);
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page).toHaveURL(/\/chamados$/);

  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Fila de atendimento',
    }),
  ).toBeVisible();
}

/** Abre um chamado a partir da fila usando o botão acessível da tabela. */
export async function openTicketFromQueue(
  page: Page,
  ticketId: string,
): Promise<void> {
  await page.getByRole('button', {
    name: `Abrir chamado ${ticketId}`,
  }).click();

  await expect(page).toHaveURL(
    new RegExp(`/chamados/${ticketId}$`),
  );
}
