# RBAC e solicitação de desatribuição

## Matriz de permissões internas

| Operação | Agente | Supervisor | Admin |
| --- | --- | --- | --- |
| Consultar chamados e relatórios | Somente atribuídos a si | Todos | Todos |
| Responder, nota interna, anexar e mudar status | Somente atribuídos a si | Todos | Todos |
| Assumir, atribuir, transferir, desatribuir diretamente | Não | Sim | Sim |
| Solicitar desatribuição com justificativa | Do próprio chamado ativo | Não | Não |
| Consultar solicitações | Próprias, inclusive histórico | Todas | Todas |
| Aceitar ou recusar solicitações | Não | Sim | Sim |
| Listar agentes e consultar diretório de usuários | Não; dados do atendimento vêm do detalhe do chamado | Sim | Sim |
| Administrar usuários, papéis e credenciais | Não | Não | Sim |
| Configurar especialidades e SLA | Não | Não | Sim |
| Criar chamado interno | Não | Não | Sim |

Cliente permanece no domínio e no portal externo; login interno não aceita Cliente. As policies e contratos por API Key do portal e automação foram preservados. Os novos endpoints exigem JWT da equipe e não aceitam API Key. Relatórios usam a lista de chamados já filtrada pelo backend; filtros enviados por agentes não ampliam seu escopo.

## Contratos

Todos os caminhos abaixo partem de `/api/desatribuicoes`:

| Método e caminho | Contrato | Autorização |
| --- | --- | --- |
| `GET /?codigo=SA-...` | Lista solicitações em ordem decrescente; filtro de código opcional | Gestor: todas; agente: próprias |
| `POST /chamados/{codigo}` | `{ "justificativa": "motivo" }`; retorna 201 | Agente responsável, chamado ativo |
| `PUT /{id}/decisao` | `{ "aceitar": true }` ou `{ "aceitar": false }`; retorna 200 | Admin ou Supervisor |
| `GET /notificacoes` | Até 100 eventos recentes do próprio usuário, com `lidaEm` | Equipe |
| `PUT /notificacoes/{id}/leitura` | Sem corpo; 204, idempotente e restrito ao destinatário | Equipe |

Solicitação: `id` UUID, `chamadoId`, `codigoPublico`, `solicitanteId`, `versaoAtribuicao`, `justificativa`, `estado` (`Pendente`, `Aceita`, `Recusada`, `Cancelada`), `decisorId`, `criadoEm`, `decididoEm`. Justificativa é normalizada e possui entre 1 e 2000 caracteres. `aceitar` precisa ser informado explicitamente.

Erros: 400 para entrada inválida; 401 para ausência de JWT válido; 403 para papel ou responsável sem autorização; 404 para recurso inexistente; 409 para pendência duplicada, decisão oposta já concluída ou aceitação obsoleta.

`PATCH /api/chamados/{codigo}/atribuir` e `GET /api/usuarios`, `/api/usuarios/{id}`, `/api/usuarios/agentes` passam a exigir Supervisor ou Admin. `/api/usuarios/me` continua acessível à sessão autenticada. O detalhe do chamado já contém nomes e dados necessários ao atendimento, sem liberar o diretório inteiro ao agente.

## Integridade e notificações

O RF03 serializa seleção e atribuição com `pg_advisory_xact_lock(7403)` e bloqueia a linha do chamado com `FOR UPDATE`. O fluxo novo reutiliza essa transação e o mesmo DbContext: pedido, decisão, auditoria, atribuições e avisos são confirmados juntos. Fechamento e mudanças de status usam o bloqueio de linha já existente.

A versão da atribuição aumenta em trocas efetivas de responsável e ao resolver/fechar. O pedido registra essa versão. Aceitar exige responsável e versão originais, além de chamado ativo; voltar ao responsável anterior ou reabrir não revalida um pedido antigo. Pedidos pendentes são cancelados automaticamente na mesma transação quando a atribuição muda ou o chamado é encerrado; o cancelamento é auditado e o solicitante recebe aviso.

Há índice único parcial para uma pendência por chamado e índice único de aviso por destinatário/chave. Decisão repetida com o mesmo resultado retorna o registro existente sem novos efeitos; decisão oposta retorna 409. A exclusão automática consulta os pedidos aceitos persistidos; a primeira redistribuição também recebe explicitamente o solicitante excluído, pois o pedido ainda está na mesma transação.

Eventos persistidos: `Pendente` para gestores; `Aceita` ou `Recusada` para solicitante; `NaFila` para gestores quando a aprovação não encontra outro elegível. São avisos internos integrados à central existente e revalidados a cada 60 segundos enquanto a tela está visível. Não foi adicionado canal de e-mail nem alterado o webhook RF03.

A auditoria registra `DesatribuicaoSolicitada` e `DesatribuicaoDecidida`, com executor, instante e JSON contendo solicitante, justificativa, versão, responsável pela decisão, datas e resultado. Atribuição e redistribuição continuam com os logs existentes. SLA, status e histórico não são reiniciados.

## Interface

Detalhe: botão do agente responsável, formulário obrigatório e histórico de estados. Rota `/solicitacoes`: histórico próprio do agente ou consulta e decisões para gestores. Central de notificações reutilizada; após a decisão o solicitante pode consultar seu histórico mesmo sem acesso posterior ao chamado. Material UI, tema e textos PT/EN/ES mantidos.

## Persistência e homologação

Migration aditiva `20261127191710_SolicitacoesDesatribuicaoRbac`: coluna `chamado.versao_atribuicao`, tabelas `solicitacao_desatribuicao` e `notificacao_desatribuicao`, FKs restritas e índices. As migrations anteriores não foram modificadas. Snapshot atualizado. Migration gerada e modelo conferido sem conexão; não aplicada ao banco nesta tarefa.

Os testes de aplicação exercitam autorização, justificativa, unicidade, aprovação, recusa, idempotência, obsolescência, preservação de SLA/status, concorrência sob contrato serializado e recuperação sem elegíveis. Os testes HTTP sem banco validam policies com JWT e rejeição de API Keys nos novos endpoints. Testes do modelo verificam índices e FKs. Os testes de frontend exercitam formulário, estados, decisões, temas e traduções.

Pendente em ambiente de homologação autorizado: aplicar a migration; validar duas conexões PostgreSQL concorrentes e rollback real; testar fechamento/reatribuição simultâneos à aprovação; validar recuperação pelo workflow n8n e a experiência ponta a ponta do portal externo. Nenhum serviço foi iniciado, banco resetado, commit ou push realizado.

## Validação executada

- `dotnet build src/backend/SupportAtos.slnx --no-restore --verbosity quiet`: aprovado; dois avisos existentes xUnit1031 em testes de anexos.
- `dotnet test src/backend/tests/SupportAtos.Application.Tests --no-restore --verbosity quiet`: 266 aprovados, nenhum erro.
- Testes selecionados de integração sem banco (`DesatribuicaoRbacSemBancoTests`, `ApiKeySecurityTests`, `FuncionariosListagemSemBancoTests`): 26 aprovados.
- `npm run build` em `src/frontend`: aprovado, incluindo TypeScript. Permanecem avisos de tamanho de bundle e `eval` na biblioteca Excel existente.
- `npx vitest run --maxWorkers=2`: 165 aprovados em 168; dois testes identificaram o botão de abertura mantido junto ao formulário, corrigido para ocultar o botão enquanto o formulário está aberto; um teste existente excedeu 5 segundos.
- Reexecução dos dois arquivos envolvidos com `--maxWorkers=1 --testTimeout=20000`: 19/19 aprovados, incluindo os três casos acima. Os 168 cenários ficaram cobertos entre a rodada ampla e a reexecução; não foi feita outra rodada integral após essa correção.
- `dotnet ef migrations has-pending-model-changes ... -- --environment Testing`: nenhuma diferença entre modelo e migration, sem conexão ao banco.
- `git diff --check`: aprovado.

## Arquivos alterados

- `docs/funcionalidades/distribuicao-rf03.md`
- `docs/funcionalidades/rbac-desatribuicao.md`
- `src/backend/src/SupportAtos.Api/Controllers/ChamadosController.cs`
- `src/backend/src/SupportAtos.Api/Controllers/DesatribuicaoController.cs`
- `src/backend/src/SupportAtos.Api/Controllers/UsuariosController.cs`
- `src/backend/src/SupportAtos.Api/Program.cs`
- `src/backend/src/SupportAtos.Application/DependencyInjection.cs`
- `src/backend/src/SupportAtos.Application/Ports/IDesatribuicaoRepository.cs`
- `src/backend/src/SupportAtos.Application/Ports/IDistribuicaoRepository.cs`
- `src/backend/src/SupportAtos.Application/Services/DesatribuicaoService.cs`
- `src/backend/src/SupportAtos.Application/Services/DistribuicaoService.cs`
- `src/backend/src/SupportAtos.Application/UseCases/AtribuirAgenteUseCase.cs`
- `src/backend/src/SupportAtos.Application/UseCases/ListarUsuariosPorGrupoUseCase.cs`
- `src/backend/src/SupportAtos.Domain/Entities/Chamado.cs`
- `src/backend/src/SupportAtos.Domain/Entities/SolicitacaoDesatribuicao.cs`
- `src/backend/src/SupportAtos.Infrastructure/DependencyInjection.cs`
- `src/backend/src/SupportAtos.Infrastructure/Migrations/20261127191710_SolicitacoesDesatribuicaoRbac.Designer.cs`
- `src/backend/src/SupportAtos.Infrastructure/Migrations/20261127191710_SolicitacoesDesatribuicaoRbac.cs`
- `src/backend/src/SupportAtos.Infrastructure/Migrations/SupportAtosDbContextModelSnapshot.cs`
- `src/backend/src/SupportAtos.Infrastructure/Persistence/Configurations/ChamadoConfiguration.cs`
- `src/backend/src/SupportAtos.Infrastructure/Persistence/Configurations/DesatribuicaoConfiguration.cs`
- `src/backend/src/SupportAtos.Infrastructure/Repositories/DesatribuicaoRepository.cs`
- `src/backend/src/SupportAtos.Infrastructure/Repositories/DistribuicaoRepository.cs`
- `src/backend/tests/SupportAtos.Application.Tests/AtribuirAgenteUseCaseTests.cs`
- `src/backend/tests/SupportAtos.Application.Tests/ChamadoAutorizacaoTests.cs`
- `src/backend/tests/SupportAtos.Application.Tests/DesatribuicaoTests.cs`
- `src/backend/tests/SupportAtos.Application.Tests/Fakes/Fakes.cs`
- `src/backend/tests/SupportAtos.Application.Tests/MudarStatusChamadoUseCaseTests.cs`
- `src/backend/tests/SupportAtos.Application.Tests/ResponderChamadoUseCaseTests.cs`
- `src/backend/tests/SupportAtos.Integration.Tests/DesatribuicaoRbacSemBancoTests.cs`
- `src/frontend/src/SupportPortal/index.tsx`
- `src/frontend/src/api.ts`
- `src/frontend/src/components/Desatribuicoes.test.tsx`
- `src/frontend/src/components/Desatribuicoes.tsx`
- `src/frontend/src/components/Layout/useApp.ts`
- `src/frontend/src/components/ScreenRefactor.test.tsx`
- `src/frontend/src/components/SlaNotifications.test.tsx`
- `src/frontend/src/components/SlaNotifications.tsx`
- `src/frontend/src/components/TicketDetail/index.tsx`
- `src/frontend/src/components/TicketDetail/useApp.ts`
- `src/frontend/src/hooks/useDesatribuicaoNotifications.ts`
- `src/frontend/src/i18n/locales/en.ts`
- `src/frontend/src/i18n/locales/es.ts`
- `src/frontend/src/i18n/locales/pt.ts`
