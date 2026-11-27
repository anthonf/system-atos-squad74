# Frontend — SupportAtos

SPA em **React 18 + TypeScript + Vite** para o painel de atendimento do SupportAtos. O portal externo do cliente é uma integração separada, consumidora da API. Consome a API diretamente, sem proxy do Vite.

## Responsabilidades

- Login interno, restauração de sessão, refresh e logout.
- Fila de chamados, detalhe, respostas, notas internas e anexos.
- Abertura de chamado e administração de usuários.
- Relatórios e indicadores.
- Central de notificações de SLA.
- Temas claro/escuro, idiomas pt/en/es e acessibilidade.

## Stack

- React 18, TypeScript (`strict`), Vite 6.4.6.
- Material UI v5, Emotion, `@mui/x-date-pickers`.
- React Router 7, React Hook Form + Yup, i18next + react-i18next.
- Recharts, Sonner, Day.js.
- Vitest + Testing Library (jsdom).

## Estrutura

```text
src/
├─ main.tsx                 # bootstrap
├─ SupportPortal/index.tsx  # estado global, tema, rotas e Toaster
├─ api.ts                   # cliente HTTP e tipos dos DTOs
├─ auth.ts                  # sessão em memória, login, refresh e logout
├─ types.ts                 # tipos de domínio
├─ dates.ts                 # Day.js e leitura de datas da API
├─ notify.ts                # notificações de erro da API
├─ tokens.ts                # tokens do Design System
├─ theme.ts                 # tema MUI claro/escuro
├─ data.ts                  # constantes visuais de status e prioridade
├─ i18n/                    # configuração e locales pt/en/es
├─ hooks/                   # hooks compartilhados
└─ components/
   ├─ Login.tsx
   ├─ Layout.tsx
   ├─ TicketList/
   ├─ TicketDetail/
   ├─ Reports.tsx
   ├─ UserAdmin/
   ├─ SlaAdmin.tsx
   ├─ SlaNotifications.tsx
   ├─ AttachmentPicker.tsx
   ├─ form/
   └─ ui.tsx
```

As telas principais usam uma pasta com `index.tsx` para renderização e `useApp.ts` para estado, regras e ações.

## Configuração

Copie `.env.example` para `.env.local` (ignorado pelo Git):

```env
VITE_API_URL=https://localhost:7099
```

- `VITE_API_URL` é lida em tempo de build e vai para o navegador. Não coloque segredos em variáveis `VITE_*`.
- O frontend usa HTTPS em `https://localhost:5173`, sem fallback para HTTP.
- O Vite lê o certificado de `~/.aspnet/https/supportatos-frontend.pem` e `.key`.
- Alternativas: `SUPPORTATOS_HTTPS_CERT` e `SUPPORTATOS_HTTPS_KEY` (somente no servidor Vite, sem prefixo `VITE_`).
- Se apenas um dos arquivos existir, restaure o par antes de iniciar.

Preparação do certificado:

```powershell
dotnet dev-certs https --trust
$certDir = Join-Path $env:USERPROFILE '.aspnet\https'
New-Item -ItemType Directory -Force -Path $certDir | Out-Null
if (!(Test-Path (Join-Path $certDir 'supportatos-frontend.pem')) -and
    !(Test-Path (Join-Path $certDir 'supportatos-frontend.key'))) {
    dotnet dev-certs https --export-path (Join-Path $certDir 'supportatos-frontend.pem') --format Pem --no-password
}
```

## Execução

Com o ambiente preparado pelo `setup.ps1`:

```powershell
# A partir da raiz
.\start.ps1 -Service Frontend
```

Ou manualmente:

```powershell
cd src/frontend
npm ci
npm run dev
```

Abra `https://localhost:5173`. A API em Development autoriza essa origem para CORS e CSRF. `npm run preview` não substitui o ambiente autenticado.

### Scripts

| Comando | Função |
|---|---|
| `npm run dev` | servidor Vite com HTTPS |
| `npm run build` | checagem de tipos + build de produção |
| `npm run typecheck` | checagem de tipos |
| `npm test` | testes Vitest |
| `npm run preview` | pré-visualização do build |

## Rotas e papéis

`BrowserRouter` em `main.tsx`; rotas em `SupportPortal/index.tsx`. Sem sessão, qualquer URL leva ao login; após o login, `/` vai para `/chamados`.

| Rota | Quem acessa | Tela |
|---|---|---|
| `/ativar` | link de convite | definição da primeira senha |
| `/chamados` | todos | fila da equipe ou "Meus chamados" do cliente |
| `/chamados/:id` | todos (cliente só da própria empresa) | detalhe do chamado |
| `/relatorios` | todos | relatórios |
| `/usuarios` | Admin | cadastro e administração de usuários |
| `/sla` | Admin | configuração administrativa de SLA |
| qualquer outra | — | redireciona para `/chamados` |

A autorização real é da API. Esconder uma tela no frontend não substitui o RBAC do servidor.

## Autenticação no cliente

- `POST /api/auth/login` envia `{ email, senha }`.
- O JWT fica somente em memória; não há fallback para Storage.
- O refresh token é um cookie `HttpOnly` administrado pelo navegador.
- Login, refresh e logout usam `credentials: 'include'`.
- Ao carregar a página, o portal faz uma única restauração por refresh antes de renderizar.
- Requisições simultâneas compartilham o refresh; um `401` pode ser repetido uma vez. `403` não provoca refresh.
- O logout limpa a memória imediatamente; a revogação no servidor depende do sucesso da chamada.

### Integração com a API

Todas as requisições passam por `request()` em `src/api.ts`, com JWT em memória, uma renovação e uma repetição após `401`.

| Operação | Rota |
|---|---|
| Fila da equipe | `GET /api/chamados` |
| Detalhe | `GET /api/chamados/{codigo}` |
| Resposta ou nota interna | `POST /api/chamados/{codigo}/interacoes` |
| Status | `PATCH /api/chamados/{codigo}/status` |
| Atribuição | `PATCH /api/chamados/{codigo}/atribuir` |
| Agentes | `GET /api/usuarios/agentes` |
| Categorias de SLA | `GET /api/sla-categorias` |
| Abertura pela equipe | `POST /api/chamados/interno` |
| Notificações de SLA | `GET/PUT /api/notificacoes/sla` |
| Anexos | `POST/GET /api/chamados/{codigo}/anexos` |

`chamadoDtoParaTicket()` converte os DTOs para o modelo das telas: datas com `parseApiDate`, apuração oficial `apuracaoSla` (resposta e resolução separadas), mensagens públicas e notas internas, além de `usuarioNome`, `grupoEmpresaNome` e `agenteNome`. `slaTotal`/`slaRestante` permanecem apenas como fallback para respostas legadas sem `apuracaoSla`; o status do chamado não é usado para inferir cumprimento. O stepper mantém `Aberto → Em andamento → Resolvido → Fechado`; `Aguardando cliente` aparece no status e no aviso de prazo, mas não é etapa.

### Papéis na interface

- **Admin:** fila, relatórios, cadastro de usuários, configuração de SLA e abertura de chamados.
- **Agente/Supervisor:** fila, detalhe e relatórios. Supervisor pode assumir, repassar, desatribuir e usar atribuição automática; agente assume apenas chamados sem agente.
- **Cliente:** visão dos próprios chamados. O código mantém os ramos de cliente, mas o fluxo de login atual é da equipe.

## Padrões de interface

- **Design System:** Material UI v5 com tokens em `tokens.ts` e tema em `theme.ts`.
- **Marca:** cor primária `#bf152c` (claro) e `#e12847` (escuro), menu em gradiente vinho, fonte Poppins e raio de 8 px.
- **Notificações:** Sonner (`toast.success`/`error`/`warning`); não usar `Snackbar` do MUI.
- **Datas:** Day.js, exibição em `DD/MM/YYYY`; tráfego em ISO 8601.
- **Idiomas:** i18next com pt/en/es; todo texto de tela usa `t('chave')`.
- **Formulários:** React Hook Form + Yup; mensagens de validação são chaves de tradução.
- **Obrigatoriedade:** campo obrigatório usa `required` e validação em `onTouched`.

## Acessibilidade e responsividade

O código aplica WCAG 2.1 AA:

- contraste verificado nos temas claro e escuro;
- foco visível, link "Pular para o conteúdo" e navegação por teclado;
- landmarks, `aria-current`, títulos em ordem e erros com `role="alert"`;
- respeito a `prefers-reduced-motion`;
- layout adaptado para 320 px, tabelas com colunas essenciais e modais em tela cheia.

Antes de entregar, vale conferir manualmente 320/360/768/1024 px, navegação só por teclado, zoom de 200%, Lighthouse (Accessibility) e axe DevTools nos dois temas e nos três idiomas.

## Título obrigatório

O modal de abertura exige **Título** (asterisco, erro sob o campo, até 200 caracteres). A API responde `400` com `campo: "titulo"` quando o título está ausente, nulo, vazio ou só com espaços. O domínio também recusa título vazio e não troca o valor pela categoria.

## O que ainda é só interface

- "Esqueci minha senha" e "Exportar" são visuais.
- "Atualizar" recarrega a fila/detalhe da API.
- "Lembrar acesso" fica marcado e desabilitado; a duração é definida pelo cookie do backend.
- Seleção de colunas persistida não foi implementada.

## Testes

```powershell
npm test
npm run typecheck
npm run build
```

Os testes de transporte simulam `fetch`; os de interface usam jsdom. Eles não validam TLS, CORS, CSRF ou cookies reais entre origens.

## Documentação relacionada

- [Funcionalidades](../../docs/funcionalidades/README.md)
- [Anexos](../../docs/funcionalidades/anexos.md)
- [SLA](../../docs/funcionalidades/sla.md)
- [Autenticação](../../docs/api/autenticacao.md)
- [Preparação e execução local](../../docs/desenvolvimento/setup-local.md)
- [QA](../../docs/qa/README.md)
