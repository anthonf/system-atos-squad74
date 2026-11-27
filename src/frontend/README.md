# Atos Capital — Ferramenta de Suporte (Unidade Bank)

Front-end do MVP do termo de abertura: login, fila de atendimento com SLA, resposta
a chamados, notas internas, notificações e relatórios. A **abertura de chamado já usa a API real**
(`src/api.js`); o restante das telas ainda usa dados mockados (`src/data.js`).

## Como rodar

```bash
npm install
npm run dev     # http://localhost:5173
```

Requer Node.js 18 ou superior.

### Telas que usam a API real (abertura de chamado e cadastro de usuários)

Em desenvolvimento (`npm run dev`) o login do portal pede um token de dev à API (`POST /api/dev/token`) e o guarda em
`sessionStorage` ("atos_token"); é só subir a API em Development (veja `backend/README.md`). A URL da API vem de
`VITE_API_URL` (padrão `http://localhost:5177`). Alternativa manual: gere um token com `backend/scripts/mint-token.ps1` e
coloque em `VITE_API_TOKEN` no `.env.local` (copie de `.env.example`). Em produção o SSO deve gravar o token em
`sessionStorage` na chave `atos_token`.

## Design System Atos Bank (issue #25)

Base igual ao DS: React 18 + TypeScript + Vite + MUI v5, ícones `@mui/icons-material`. `src/theme.ts` é a **fonte única dos tokens**
(marca, superfícies, bordas, texto, estados, menu, tabela, scrollbar), em claro e escuro; toda cor da interface vem dele
(`theme.atos`), por isso as telas funcionam nos dois temas.

**Diferenças encontradas entre o DS e o que tínhamos (e o que foi feito)**

| Item | Antes | DS Atos Bank | Situação |
|---|---|---|---|
| Cor da marca | vinho `#7a1f3f` / `#b03a63` | `#bf152c` / `#e85a72` (hover `#a01024` / `#f07686`) | alinhado (ver desvio AA no escuro) |
| Degradê do menu | vinho escuro | `#7A2828→#893939` / `#2a0e0e→#3a1818` | alinhado |
| Superfícies e bordas | tons rosados | canvas `#f9f9f9`/`#0a0a0a`, base `#fff`/`#1a1a1a`, bordas `#ececec`/`#e0e0e0`/`#bdbdbd` | alinhado |
| Estados e badges | cores próprias | `state.*` + `statusBg.*` (success/warning/error/info/purple) | alinhado (texto do badge com variante AA) |
| Tabela / scrollbar | cabeçalho e linhas próprios | header `#ECEFF1`/`#212121`, linha alternada, thumb `#e5e5e5`/`#3a3a3a` | alinhado |
| Fonte | IBM Plex Sans/Mono | **Poppins** 400/500/600/700 (Google Fonts) | alinhado |
| Escala de texto | h1 30 px, caption 12 | h1 24/600, seção 16/600, rótulo de seção 14/700 caixa alta, corpo 13–14, rótulo de campo 12/500, apoio sob input 11/400 | alinhado |
| Botões | caixa alta, gradiente, sombra | `capitalize`, peso 600, cor sólida da marca | alinhado |
| Logo / favicon | arquivos locais | `app.atosbank.com.br/brands/atos/logo.svg` e `favicon.ico` | alinhado (logo com fallback local; versão branca do menu continua local) |
| Padrão de componente | um arquivo por tela | pasta com `index.tsx` (JSX) + `useApp.ts` (estado e regra) | telas e componentes com estado migrados |
| Template de tela | tela montada à mão | título, `<Options />`, chips de filtro, `<ResumeBar />`, `<TableGrid />`, `<ColumnSelector />`, modais | implementado (Fila e Usuários) |
| Menu lateral | lista simples | rótulo "SERVIÇOS" + grupos recolhíveis; tema, idioma, notificações e usuário no topo | alinhado |
| Notificações, datas, i18n, formulários, obrigatório, dark mode | — | sonner, dayjs, pt/en/es, RHF + Yup + `LineErrorForm`, asterisco vermelho, 2 temas | já estava |

**Desvios do DS por acessibilidade (WCAG 2.1 AA)** — marcados com `DESVIO AA` em `theme.ts`. Em todos o valor do DS foi mantido para o
uso decorativo (ícone, ponto, gráfico) e só o **texto** ou o **contorno de campo** usa a variante que passa em AA:

| Token | DS | Usado aqui | Motivo |
|---|---|---|---|
| `text.muted` (claro) | `#939393` (2,9:1) | `#727272` (4,6:1); `iconMuted` mantém `#939393` | texto precisa de 4,5:1 |
| Texto do badge: success / warning / error / info (claro) | cor do estado sobre `statusBg` (3,7–4,1:1; warning 1,8:1) | `#2a722e` / `#995b00` / `#b72727` / `#1667b7` | texto de 12 px precisa de 4,5:1 |
| Texto do badge: error / purple (escuro) | `#ef5350` / `#ba68c8` (3,7–3,9:1) | `#f27875` / `#c988d4` | idem |
| Preenchimento do botão primário (escuro) | `#e85a72` com texto branco (3,4:1) | `#e12847` (4,6:1); links/foco continuam `#e85a72` | texto do botão |
| Hover do botão primário (escuro) | `#f07686` (2,8:1 com branco) | `#c91f3c` | idem |
| Borda de campo (input) | `#e0e0e0` / `#2e2e2e` (1,3:1) | `#8f8f8f` / `#7a7a7a` (3:1 ou mais); cards e divisórias seguem o DS | contorno de componente precisa de 3:1 |

Para trocar qualquer um desses valores, edite só `theme.ts`.

**Padrão de componente** (`index.tsx` + `useApp.ts`): aplicado a Login, TicketList, TicketDetail, Reports, UserAdmin, Layout, NewTicketModal,
UserFormDialog, TableGrid, ColumnSelector e AttachmentField. Componentes puramente visuais e sem estado (`Options`, `FilterChips`,
`ResumeBar`) ficam só com `index.tsx`.

**Prints para o PR:** `npm install`, `npx playwright install chromium`, `npm run dev` (e a API, para a tela de usuários) e, em outro terminal,
`npm run prints`. Saem em `./prints`: login, fila, detalhe, relatórios e usuários, em `-claro` e `-escuro`.

## Filtros dos relatórios (RF08)

A tela de relatórios filtra por **grupo empresarial, produto, categoria e período (data inicial e final)**. Os filtros se combinam (E lógico)
e atualizam de uma vez os indicadores, o gráfico por produto, a tabela de categorias e a lista de chamados próximos do SLA. Há chips dos
filtros ativos (cada um removível), botão **Limpar filtros** e uma mensagem própria quando nenhum chamado atende aos filtros. A regra fica em
`Reports/filters.ts` (testada em `filters.test.ts`); o período inclui o dia inicial e o final inteiros. Para o cliente o grupo empresarial é
fixo e não é limpo. Em telas pequenas os filtros empilham e o gráfico vira barras horizontais.

## Anexos na resposta ao cliente

No detalhe do chamado, o formulário de resposta tem **Anexar arquivo**: até 5 arquivos de 25 MB cada (`MAX_FILE_MB` em `src/attachments.ts`); imagens (PNG, JPG, GIF, WebP), PDF, Word,
Excel, TXT e CSV (SVG e executáveis são recusados). A validação é feita na hora de escolher (`src/attachments.ts`), com o motivo de cada
recusa sob o campo (`LineErrorForm`); cada anexo tem prévia e botão de remover. Na conversa, imagens aparecem como miniatura (abre em nova aba)
e os demais arquivos como link para baixar. **Por enquanto os anexos ficam só em memória do navegador** (a conversa do chamado ainda é mockada);
para persistir é preciso um endpoint de upload e armazenamento no backend.

## Padrões do projeto

- **Notificações:** `sonner` — `toast.success` / `toast.error` / `toast.warning` (`<Toaster/>` em `SupportPortal.tsx`).
  Não usar `Snackbar` do MUI. Erros de API passam por `notifyApiError` (`src/notify.ts`; 401/403 viram aviso).
- **Datas:** `dayjs` + `@mui/x-date-pickers`, sempre `DD/MM/YYYY` na interface (`src/dates.ts`). Datas trafegam em ISO 8601.
- **Idiomas:** `i18next` + `react-i18next` (pt / en / es) em `src/i18n/locales`. Todo texto de tela usa `t('chave')`;
  o seletor PT/EN/ES fica no menu lateral e no login (escolha salva em `localStorage`).
- **Formulários:** `react-hook-form` + `Yup` (`yupResolver`). Os erros aparecem em `LineErrorForm`, sob o campo.
  As mensagens do Yup são chaves de tradução (`validation.*`), traduzidas ao exibir.
- **Obrigatoriedade:** campo obrigatório leva `required` (asterisco vermelho no rótulo, definido no tema) desde o início;
  a validação não é o único aviso. `mode: 'onTouched'` valida ao sair do campo, não só no envio.

## Acessibilidade (WCAG 2.1 AA) e responsividade

Já aplicado no código:

- **Contraste:** paleta vinho verificada (texto ≥ 4,5:1; bordas/ícones ≥ 3:1) nos temas claro e escuro; textos translúcidos sobre o
  vinho ≥ 5:1; placeholder com contraste real; texto mínimo de 12 px (legendas, papéis, rodapés).
- **Teclado:** foco sempre visível (`:focus-visible`), link "Pular para o conteúdo", foco levado ao conteúdo ao trocar de tela,
  chamados abertos por botão real (Tab/Enter/Espaço) em vez de linha clicável, `aria-expanded` nos filtros.
- **Leitores de tela:** landmarks (`header`, `nav` com nome, `main`), `aria-current` no menu, títulos em ordem (h1 → h2),
  erros de formulário com `role="alert"` e `aria-describedby`, avisos de resultado (`role="status"`), "não lida" nas notificações,
  gráfico com texto alternativo + tabela oculta, abas com `tabpanel`, rótulos traduzidos na paginação e nos filtros.
- **Movimento:** respeita `prefers-reduced-motion`.
- **Mobile:** sem sobreposição no topo do login (320 px), tabs do login ajustadas, `100dvh` (barra do navegador), tabela de chamados
  com colunas essenciais (prioridade vai para baixo do título), modal de novo chamado em tela cheia, gráfico em barras horizontais,
  gaveta e popover limitados à largura da tela, botões de 44 px no topo, formulários em largura total.

Para conferir à mão (recomendado antes de entregar): 320 / 360 / 768 / 1024 px no DevTools (sem rolagem horizontal fora de tabelas);
percorrer todas as telas só com Tab/Shift+Tab/Enter/Esc; zoom de 200%; Lighthouse (Accessibility) e a extensão axe DevTools em cada tela,
nos dois temas e nos três idiomas.

## Rotas (React Router) e navegação por papel

`BrowserRouter` em `main.tsx`; rotas em `SupportPortal.tsx`. Sem sessão aparece o login em qualquer URL; depois do login a URL `/` vai para `/chamados`.

| Rota | Quem acessa | Tela |
|---|---|---|
| `/chamados` | todos | Fila (equipe/admin) ou "Meus chamados" (cliente) |
| `/chamados/:id` | todos (cliente só da própria empresa) | Detalhe do chamado |
| `/relatorios` | todos | Relatórios |
| `/usuarios` | só administrador | Cadastro de usuários |
| qualquer outra | — | redireciona para `/chamados` |

O menu lateral usa `NavLink` (item ativo + `aria-current="page"`). Em produção o servidor precisa devolver `index.html` para
qualquer rota (fallback de SPA); o `vite dev` e o `vite preview` já fazem isso. A autorização real continua sendo da API.

## Estrutura

O projeto é **TypeScript** (`strict`). Checar os tipos: `npm run typecheck` (o `npm run build` também checa). Testes: `npm test`.

```
src/
├─ main.tsx · SupportPortal.tsx   # bootstrap · estado global, tema, Toaster, datas e rotas
├─ types.ts · api.ts · auth.ts · attachments.ts · dates.ts · notify.ts · data.ts
├─ theme.ts                       # tokens do DS (claro/escuro) + tema MUI
├─ i18n/                          # i18next e locales pt.ts / en.ts / es.ts
└─ components/
   ├─ Login/ · Layout/ · TicketList/ · TicketDetail/ · Reports/ · UserAdmin/      # telas: index.tsx + useApp.ts
   ├─ NewTicketModal/ · UserFormDialog/ · AttachmentField/                          # modais e campos com estado
   ├─ Options/ · FilterChips/ · ResumeBar/ · TableGrid/ · ColumnSelector/           # templates do DS
   ├─ form/                       # LineErrorForm e FormTextField (react-hook-form)
   ├─ LanguageSwitcher.tsx · ui.tsx
```

## Login único e papéis

O login usa o layout "Fundo Animado Profissional": `Login/AnimatedBackground.tsx` (grade, brilhos, órbitas e feixes com as cores dos tokens, nos dois
temas; desligado quando o sistema pede menos movimento), logo da Atos Capital no topo e cartão em vidro.

Há **uma única tela de login** (e-mail corporativo + senha) e **dois tipos de conta**; o perfil vem da conta, não de uma aba:

- **Administrador:** vê tudo — Fila de atendimento, Relatórios, **Cadastro de usuários** (`POST /api/usuarios`, lista em
  `GET /api/usuarios?grupoEmpresaId=`, grupos em `GET /api/grupos-empresa`) e também abre chamados.
- **Membro da equipe (agente):** Fila, detalhe do chamado (assumir, repassar, notas internas) e Relatórios. Não vê o cadastro de usuários.

Enquanto o login é simulado (`src/auth.ts`): e-mail que **começa com "admin"** (ex.: `admin@atoscapital.com`) entra como administrador;
qualquer outro (ex.: `ana.souza@atoscapital.com`) entra como equipe. Com o SSO o papel virá do token. A autorização real é sempre da API
(papel no token); esconder uma tela no front não protege nada sozinho.

O código ainda tem os ramos da visão de cliente (`role === 'cliente'`), mas nenhum login leva a eles; podem ser removidos quando a equipe confirmar.

## Título obrigatório na abertura de chamado

- **Front** (`NewTicketModal`): Título é obrigatório (asterisco vermelho, erro sob o campo via `LineErrorForm`, até 200 caracteres).
- **API** (`POST /api/chamados`): sem título (ausente, nulo, vazio ou só espaços) responde **400** com `{ detail, errors, campo: "titulo" }`;
  o domínio (`Chamado.Criar`) também recusa título vazio e **não troca mais pela categoria**. `CriarChamadoInput.Titulo` não é mais opcional.
  O front mostra a mensagem da API **sob o campo Título** (erros `type: "server"` aparecem como vieram, sem tradução) e não fecha o formulário.
- **Testes:** front — `npm test` (`src/components/NewTicketModal.test.tsx`, `src/auth.test.ts`); backend — `dotnet test`
  (`CriarChamadoUseCaseTests` e `SupportAtosApiTests.CriarChamado_SemTitulo_DeveRetornar400IndicandoOCampoTitulo`).

## O que ainda é só interface

- "Manter conectado", "Esqueci minha senha", "Exportar" e "Atualizar" são visuais.
- Seleção de colunas persistida (`<ColumnSelector/>` do template de tela) não foi feita.
- Notificações e leitura vivem no estado local; numa integração real viriam do webhook
  de eventos (seção 2.3 do termo).
- Autenticação é simulada (o SSO/JWT real entra na seção 6 do termo).
