# SupportAtos API

Backend .NET 10 / ASP.NET Core, EF Core 10 e PostgreSQL 17, organizado em Domain, Application, Infrastructure e Api. Controllers chamam casos de uso; persistência fica em Infrastructure.

O [README principal](../../README.md) é a fonte oficial do setup. A Etapa B fornece `setup.ps1` e `start.ps1` na raiz, com verificações `-CheckOnly`, EF local 10.0.0 e confirmações interativas para alterações de banco. Consulte as condições de preservação de credenciais e volumes antes de executar.

## Ambiente oficial

- Compose: este diretório, `docker-compose.yml`; sobe somente PostgreSQL 17 em `127.0.0.1:${SUPPORTATOS_DB_PORT:-5433}` (porta HOST configurável; interna `5432`).
- Preservar serviço/container `supportatos-db`, projeto Compose e volume `backend_supportatos-db-data` (projeto padrão `backend`). Não executar o Compose legado em `Db.SuporteAtos/`.
- API: `https://localhost:7099`, com `--launch-profile https`. Endereços HTTP anteriores preservados para compatibilidade.
- Frontend: `https://localhost:5173`, chama a API diretamente e exige HTTPS local.
- Autenticação ativa: login próprio JWT RS256/refresh cookie; API keys separadas para integrações. Não usar Admin mock ou SQL histórico no onboarding.

## EF Core e conexão

A factory pertence à API e usa seus provedores padrão, sem iniciar host/seeders ou abrir conexão. Precedência: argumentos > ambiente > User Secrets em Development > appsettings do ambiente > appsettings base. `ConnectionStrings__DefaultConnection` continua compatível e sobrescreve User Secrets.

Development aceita exclusivamente o Docker oficial (`127.0.0.1:<SUPPORTATOS_DB_PORT>/supportatos`, padrão `5433`, usuário `admin`); API, EF e bootstrap validam esse destino antes de abrir conexão. A porta vem de `.supportatos.local.env` na raiz (ignorado pelo Git), carregado por `setup.ps1`/`start.ps1`; comandos manuais do Compose usam `--env-file ../../.supportatos.local.env`. PostgreSQL Windows é preservado e não é alternativa para este projeto. Na raiz, `setup.ps1 -CheckOnly` diagnostica fontes antigas sem alterá-las; `setup.ps1 -ConnectionOnly` permite a troca autorizada com backup DPAPI/ACL, validação do cluster e sem migrations/bootstrap. Os wrappers aplicam a mesma conexão verificada aos filhos e restauram o ambiente anterior ao terminar; variáveis permanentes não são modificadas. Veja detalhes no README principal.

EF não lê launch profiles. Para usar os User Secrets da API, indicar Development. Comandos a partir de `src/backend`:

```powershell
# Sem acesso ao banco; saída contém metadados do destino.
dotnet ef dbcontext info --project src/SupportAtos.Infrastructure --startup-project src/SupportAtos.Api -- --environment Development

# ALTERA schema: somente na preparação autorizada, após conferir destino/backup.
dotnet ef database update --project src/SupportAtos.Infrastructure --startup-project src/SupportAtos.Api -- --environment Development
```

Migrations permanecem em Infrastructure e são a única fonte do schema. Não aplicar SQL legado em paralelo. A API não aplica migrations automaticamente; o seeder Development cria apenas grupos quando a tabela está vazia. Seed funcional de SLA ainda é pendência.

## Rotina após preparação

Com banco, schema, conexão, JWT e certificados preparados, a partir deste diretório:

```powershell
dotnet run --project src/SupportAtos.Api --launch-profile https
```

Swagger: `https://localhost:7099/swagger`. `/health` verifica somente o host. Não encerrar todos os processos dotnet para liberar uma porta; identificar a instância específica.

## Anexos (RF11)

Upload e download usam JWT (política `PortalOuEquipe`):

- `POST /api/chamados/{codigoPublico}/anexos` — `multipart/form-data` com `arquivos` (1 a 5 por envio) e `interacaoId` opcional; responde `201` com `AnexoDto[]`.
- `GET /api/chamados/{codigoPublico}/anexos/{anexoId}` — stream com `Content-Disposition: attachment`, `Cache-Control: private, no-store`. Cliente não recebe anexo de nota interna nem de outro grupo.

A seção `Anexos` em `appsettings.json` define limites por arquivo (10 MB), por envio (5 arquivos/25 MB) e por chamado (20 arquivos/50 MB), extensões permitidas e diretório de armazenamento. O MIME é derivado da extensão no servidor; o `Content-Type` enviado pelo cliente é ignorado. Em Docker, defina `Anexos__DiretorioRaiz` como volume persistente. O antivírus usa implementação nula por padrão; substituir `IAntivirusScanner` por um adaptador ClamAV em produção. Rate limit: 20 envios/minuto por usuário (fallback IP).

Primeiro Admin: usar o comando interativo de [autenticação — fase 3](../../docs/autenticacao-fase3.md) após migrations autorizadas. Preservar credenciais e marcador existentes.

## Apuração do SLA original — RF07 / Issue #41

As regras abaixo são **decisões propostas para o MVP, pendentes de validação contratual**. Não representam uma implementação de calendário comercial, inatividade ou alertas.

- Resposta válida: primeira interação pública enviada por Agente, Supervisor ou Admin em uma operação de resposta. Mensagens iniciais de abertura (inclusive interna), respostas de clientes e notas internas não contam.
- Cumprimento: evento ocorrido antes ou exatamente no vencimento. Um evento posterior viola o prazo, mesmo que o chamado esteja resolvido ou fechado.
- Resolução: primeira entrada efetiva em `Resolvido`, registrada em `LogAuditoria`. Fechamento não substitui resolução; `AtualizadoEm` e `FechadoEm` não são utilizados para estimá-la.
- Reaberturas não reiniciam `SlaPrazoResposta` nem `SlaPrazo`. A primeira resolução determina o resultado do SLA original, mesmo após reabertura; os demais ciclos continuam disponíveis separadamente.
- Espera pelo cliente não suspende a contagem. Permanecem os vencimentos absolutos calculados na criação, em minutos corridos/UTC.
- Sem evento conhecido e com histórico completo, o resultado é `Pendente` até o vencimento inclusive e `Violado` depois dele. Para resolução, um fechamento direto sem evento de resolução produz `Indeterminado`, sem presumir uma data.
- Prazo ausente, cobertura histórica insuficiente ou cadeia de status inconsistente produzem `Indeterminado`. Não são inferidos eventos históricos nem recalculados prazos a partir da configuração atual de SLA.

As consultas de chamados (detalhe/lista e automação) acrescentam `apuracaoSla` ao `ChamadoDto`, mantendo todos os campos anteriores. A propriedade contém `avaliadoEm`, resultados independentes `resposta`/`resolucao`, `historicoCompleto` e `ciclos`. Cada resultado informa `prazo`, `momentoEfetivo`, `estado`, `atrasoSegundos`, `antecedenciaSegundos` e, quando indeterminado, `motivo`. Para evento observado, as diferenças usam seu instante; sem evento, usam `avaliadoEm`. As diferenças são valores não negativos, em segundos sem arredondamento para horas; resultados indeterminados não recebem diferenças estimadas. Respostas de comandos de escrita continuam compatíveis e podem retornar `apuracaoSla: null`; consulte o detalhe para a avaliação completa.

Os ciclos informam início, resolução, fechamento e reabertura. Em dados incompletos, eventos observados continuam disponíveis, porém não atestam a primeira resolução do SLA original. A leitura não grava resultados nem modifica auditoria/webhooks. A listagem executa uma consulta da fila e duas projeções em lote (interações públicas classificadas e transições), sem consultas N+1 e sem devolver conteúdo de notas na apuração.

Por compatibilidade, `ciclos` continua completo tanto na listagem quanto no detalhe, inclusive na automação. O resumo da fila não exige exibir todos os ciclos, mas retirar ou retornar uma lista vazia mudaria o significado do contrato existente. Uma resposta resumida deve ser uma opção explícita futura, não uma alteração silenciosa desse campo.

As fábricas `Interacao.Criar` e `Chamado.AdicionarInteracao` exigem um `bool` de classificação, sem valor padrão nem aceitação de `null`. A propriedade persistida permanece nullable para leitura de legados; novos chamadores precisam decidir explicitamente entre `true` e `false`. Criação e resposta pela API já fornecem essa decisão, inclusive para integrações que utilizam esses endpoints. O seeder automático de Development cria somente empresas. Os SQLs históricos `seed.sql` e `seed_mock.sql` não criam interações; `seed_chamados_exemplo.sql` agora classifica somente as novas linhas (confirmando o papel do autor no INSERT de respostas), sem atualizar as existentes. Esses SQLs continuam fora do setup recomendado; o seed de exemplo não produz auditoria completa e não passa a atestar o SLA original dos chamados sintéticos.

Migration aditiva `AdicionarEvidenciasApuracaoSla`:

- `interacao.resposta_publica_equipe_sla` é nullable: `true` identifica uma resposta válida, `false` uma interação conhecida que não conta, `null` um registro sem classificação histórica. A classificação é definida pelo backend no envio e não muda quando o papel do autor muda.
- `chamado.historico_sla_completo` tem default `false` para registros anteriores; somente novos chamados criados pelo domínio recebem `true`. Isso evita confundir falta de auditoria antiga com ausência de resoluções anteriores.
- Não há preenchimento de legados por estimativa. Chamados anteriores à migration são conservadoramente indeterminados para o SLA original, mesmo que existam eventos posteriores conhecidos. A migration preserva mensagens, prazos, papéis e logs anteriores. Uma interação pública sem classificação que possa anteceder a primeira resposta também impede atestar essa primeira resposta.

Aplique a migration pelo procedimento de banco existente antes de utilizar a versão nova da API; ela não é aplicada pelos GETs. Nenhuma migration histórica foi modificada. O frontend ainda não consome essa apuração e continua sujeito às limitações anteriores de apresentação.

Testes específicos, a partir de `src/backend` (QA utiliza PostgreSQL 17 descartável):

```powershell
dotnet test tests/SupportAtos.Application.Tests --filter FullyQualifiedName~CalculadorSlaTests
dotnet test tests/SupportAtos.Qa.Tests --filter 'FullyQualifiedName~ApuracaoSlaPersistenciaTests|FullyQualifiedName~AuditoriaSlaTests|FullyQualifiedName~AuditoriaPersistenciaTests|FullyQualifiedName~SlaRf06Tests'
```

## Monitoramento de SLA — RF09 / Issue #42, etapa 1

`MonitoramentoSlaService.AvaliarLoteAsync(depoisId: 0, tamanho: 200)` avalia um lote, sem agendamento,
HTTP, envio ou alteracao de chamados. O futuro orquestrador deve usar `ProximoId` como cursor exclusivo
ate receber `Avaliados == 0` e reiniciar em zero na proxima varredura. Limite: 1 a 1000 chamados por lote.
Cada lote le chamados/evidencias em snapshot consistente, com ate quatro consultas em lote
(chamados, interacoes, transicoes, supervisores); nenhum conteudo de interacao e carregado.
`TimeProvider` e injetavel; a avaliacao usa um instante UTC por lote.

As duas dimensoes usam exclusivamente `CalculadorSla`: preventivo quando pendente nos ultimos 20%
do intervalo entre criacao e prazo original (limite inclusivo); estouro quando `Violado` sem
`MomentoEfetivo`. No vencimento exato ainda e preventivo. Resposta/resolucao ja realizadas, mesmo
atrasadas, nao geram novas cobrancas. Resolvidos/fechados sao excluidos, espera pelo cliente nao
suspende prazo, reabertura preserva o SLA original e dimensoes indeterminadas sao ignoradas
individualmente. Mudancas na configuracao atual de SLA nao recalculam os prazos do alerta.

Migration aditiva `AdicionarAlertasSla`: cria somente `alerta_sla` e `alerta_sla_entrega`, suas FKs,
checks e indices; nao atualiza chamados, interacoes ou auditoria. A unicidade e por
`(chamado_id, dimensao, nivel)` e por `(alerta_sla_id, destinatario_id, canal)`; nao inclui ciclo ou
data da execucao. O registro do alerta original e imutavel. Cada destinatario ganha uma entrega
`Painel` e outra `Email`, ambas inicialmente `Pendente`, sem envio. Destinatarios: agente atribuido
e todos os usuarios com papel Supervisor (escopo global, pois nao ha hierarquia de supervisao).
Supervisor atribuido nao duplica; sem agente, somente supervisores. Admin recebe apenas se atribuido;
Cliente nunca recebe. Uma reexecucao ainda elegivel pode acrescentar entregas para novos destinatarios,
sem reenviar aos anteriores. Sem destinatarios, o evento permanece registrado e pode ganhar entregas
em uma avaliacao posterior ainda elegivel.

Upserts em lote com `ON CONFLICT DO NOTHING`, na mesma transacao, protegem contra concorrencia e
reinicios. Locks curtos nos chamados e verificacao de `AtualizadoEm`/agente/status impedem persistir
uma avaliacao que ficou obsoleta antes da gravacao; ela sera revista na proxima varredura.
Nao ha UPDATE nos chamados. Novos registros usam a convencao UTC em `timestamp` sem fuso do schema
existente; SQL de reserva converte parametros explicitamente em UTC, independente do fuso da sessao.

`ControleEntregasSlaService` prepara reservas por canal usando `FOR UPDATE SKIP LOCKED`, token novo
por entrega/tentativa e validade (padrao 5 minutos). Incrementa tentativas atomicamente; reserva
expirada pode ser retomada ate o limite (padrao 5). Confirmacao/falha exige token atual e reserva
vigente; repetir o mesmo resultado e idempotente. Falhas ficam aguardando a proxima tentativa;
nenhum endereco, mensagem, segredo ou erro externo e armazenado. Nao ha consumidor automatico.

A etapa 2 revalida a dimensao com `CalculadorSla` na reserva e cancela entregas obsoletas ou sem
destinatario responsavel. Ainda falta integrar os canais e tratar a janela envio externo/confirmacao
com idempotencia do provedor; nao ha garantia de entrega externa exatamente uma vez.

O `MigrateAsync` do startup foi removido de forma restrita nesta etapa: iniciar a API, inclusive
em producao, nao aplica schema. O deploy precisa aplicar migrations explicitamente pelo procedimento
autorizado existente. Nenhuma migration historica foi editada. O teste
`StartupProducao_NaoAplicaMigrationsNemSeed` verifica startup real sobre banco descartavel vazio.

Validacao RF09 e regressoes (somente PostgreSQL 17 descartavel da suite QA):

```powershell
dotnet test tests/SupportAtos.Qa.Tests --filter 'FullyQualifiedName~AlertasSlaTests|FullyQualifiedName~AuditoriaSlaTests|FullyQualifiedName~AuditoriaPersistenciaTests|FullyQualifiedName~ApuracaoSlaPersistenciaTests|FullyQualifiedName~SlaRf06Tests'
```

## API de automacao de SLA — RF09 / Issue #42, etapa 2

Contrato publicado pelo Swagger da API e pelo controller `AutomacaoSlaController`. Todas as operacoes
exigem `X-Api-Key` com escopo `automacao` (policy existente `Automacao`, autenticacao exclusivamente
pelo esquema ApiKey). JWT comum, inclusive de Admin, nao substitui essa chave; chave de portal nao
possui esse escopo. A chave bruta fica no cofre/credencial do consumidor; somente seu hash na API.
Respostas nao sao cacheaveis. Nao habilitar logging de corpos/headers que exponha chaves ou tokens.

| Metodo/rota | Corpo | Retorno 200 |
|---|---|---|
| `POST /api/automacao/sla/avaliacoes` | `{ "depoisId": 0, "tamanho": 200 }` | `avaliados`, `proximoId`, `alertasCriados` |
| `POST /api/automacao/sla/entregas/reservas` | `{ "canal": "Email", "limite": 100 }` | `entregas`, `processadas`, `canceladas` |
| `POST /api/automacao/sla/entregas/resultados` | `{ "resultados": [{ "entregaId": "<uuid>", "tokenReserva": "<uuid>", "resultado": "Sucesso" }] }` | Lista de `entregaId`, `aceito`, `erro` por item |

`tamanho`: 1–1000 (padrao 200); `depoisId` nao negativo. Cada chamada avalia um lote, sem agendamento.
Continuar com `proximoId` ate `avaliados == 0`; reiniciar o cursor em zero na proxima varredura.
Na reserva, `canal` e obrigatorio (`Painel`/`Email`), `limite`: 1–100 (padrao 100).
O servidor fixa validade de cinco minutos, maximo de cinco tentativas e retry um minuto apos falha.
O consumidor nao escolhe destinatarios, prazos, validade, tentativas ou estados internos; campos JSON
desconhecidos sao rejeitados. Limite de corpo: 64 KiB; resultados: 1–100 itens.

Cada entrega contem `entregaId`, `tokenReserva`, `reservadaAte`, `destinatario` (`id`, `email` apenas
para canal Email), `canal`, `codigoPublico`, `dimensao`, `nivel`, `prazo`, `assunto` e `mensagem`.
O conteudo e gerado pelo servidor apenas com codigo, dimensao, nivel e prazo UTC; nao inclui titulo,
descricao, notas internas, interacoes, dados do cliente ou credenciais. Painel nao recebe email.
`entregaId` e estavel entre retries e pode ser utilizado como chave idempotente no futuro provedor.

Reservar nao envia. A reserva e revalidacao usam uma transacao curta com snapshot consistente,
leitura de evidencias/destinatarios em lote e `SKIP LOCKED`; conflitos de serializacao sao retomados
ate cinco vezes. `PoliticaAlertaSla` e compartilhada entre geracao e revalidacao, sobre `CalculadorSla`.
Preventivos ultrapassados, dimensoes concluidas/indeterminadas, chamados resolvidos/fechados e
destinatarios sem responsabilidade atual recebem `Cancelada`, sem apagar o alerta historico.
Tokens cancelados sao invalidados. Reabertura nao reinicia o SLA original e cancelamentos nao
recriam a mesma ocorrencia. Uma reserva pode retornar menos itens que o limite, inclusive zero com
`canceladas > 0`; isso nao prova que toda a fila foi drenada. Continuar enquanto `processadas > 0`.

Essa revalidacao atesta a elegibilidade no snapshot da reserva. Mudancas depois da resposta HTTP
continuam possiveis: o futuro consumidor deve enviar prontamente dentro da validade e repetir a
revalidacao ao retomar reservas expiradas, sem prometer atomicidade com um provedor externo.

Resultado permitido: `Sucesso` ou `Falha`. A resposta e independente por item: token incorreto,
expirado, cancelado, identificador vazio/inexistente ou resultado ausente/enum numerico invalido nao impedem
os demais. `erro`: `ResultadoInvalido` ou `ReservaInvalida`. Repetir o mesmo resultado/token e
idempotente; resultado oposto e recusado. A confirmacao de sucesso informa o resultado do consumidor;
a API nao realiza nem verifica um envio externo nesta etapa. Apos esgotar tentativas, a entrega deixa
de ser reservavel automaticamente; a futura operacao de suporte deve inspecionar seu estado e historico.

Corpo estruturalmente invalido/fora dos limites: 400; autenticacao ausente/invalida/JWT isolado: 401;
chave de outro escopo: 403; rate limit existente: 429. Erros de negocio individuais retornam 200 com
`aceito: false`. Falha de infraestrutura retorna 500; resultados anteriores podem estar persistidos,
e a repeticao do lote e segura pela idempotencia. Nao ha transacao unica envolvendo todos os resultados.

Migration nova `PermitirCancelamentoEntregaSla` amplia apenas a constraint de status; nao altera
migrations anteriores nem faz backfill. Aplicar explicitamente no deploy autorizado antes de habilitar
a API nova; nao ha migracao automatica no startup e nenhum banco existente foi migrado nesta entrega.

Testes HTTP reais via TestServer, com autenticacao e PostgreSQL 17 descartavel (sem envio externo):

```powershell
dotnet test tests/SupportAtos.Qa.Tests --filter 'FullyQualifiedName~AutomacaoSlaApiTests|FullyQualifiedName~AlertasSlaTests|FullyQualifiedName~AuditoriaSlaTests|FullyQualifiedName~AuditoriaPersistenciaTests|FullyQualifiedName~ApuracaoSlaPersistenciaTests|FullyQualifiedName~SlaRf06Tests'
```

## Central de notificacoes de SLA — RF09 / Issue #42, etapa 3

As rotas abaixo exigem JWT de equipe (Agente, Supervisor ou Admin). A identidade vem de
`ICurrentUser`, resolvida pela autenticacao; nao existe parametro para selecionar destinatario.
Admin tambem consulta somente suas proprias notificacoes. Clientes e API keys nao acessam a central.
Respostas usam `Cache-Control: no-store`; os DTOs nao incluem notas, descricao, email ou tokens.

| Metodo/rota | Comportamento |
|---|---|
| `GET /api/notificacoes/sla?pagina=1&tamanho=20` | Pagina e contadores (`itens`, `pagina`, `tamanho`, `total`, `naoLidas`) no mesmo snapshot |
| `GET /api/notificacoes/sla/nao-lidas/contagem` | Contador global do usuario, independente da pagina |
| `PUT /api/notificacoes/sla/{id}/leitura` | Leitura idempotente; 204 ou 404 para ID inexistente, alheio ou de email |
| `PUT /api/notificacoes/sla/leituras` | Marca todas as notificacoes do proprio usuario existentes ate o inicio da operacao; 204 |

Pagina: 1–10000; tamanho: 1–100 (padrao 20). Ordenacao: criacao decrescente, com ID como desempate.
Parametros invalidos retornam 400; JWT ausente/invalido ou API key isolada: 401; cliente SSO: 403.
O JWT interno continua verificando papel/credencial atuais no banco, inclusive revogacao de permissao.

A central projeta somente entregas do canal `Painel`. O campo novo `lida_em` registra a leitura;
GET nao marca nada, e os PUTs nao alteram status de envio, tentativas, reserva ou qualquer entrega
do canal Email. Leituras concorrentes preservam o primeiro instante. Nao existe nova apuracao de SLA.
Chamados resolvidos, fechados ou reabertos continuam no historico; cancelamentos tambem ficam
acessiveis e identificados. Registros historicos ainda nao lidos contam no contador, ate leitura explicita.

Migration aditiva `AdicionarLeituraNotificacaoSla`: coluna nullable `lida_em` e indices para paginacao e
nao lidas. Preserva registros e migrations anteriores; aplicar explicitamente no deploy autorizado.
Nenhuma migration foi aplicada em banco existente durante a implementacao.

O React substitui as notificacoes locais pelo sino com contador, lista paginada, proximidade/estouro,
dimensao de resposta/resolucao, prazo, data de registro e acesso ao chamado. Ler uma notificacao
ou marcar todas exige confirmacao da API; abrir o sino nao marca automaticamente.
Polling: 60 segundos, somente com pagina visivel, usando `usePeriodicRevalidation`.
AbortController, sequencia, epoch de autenticacao, versao do token e remount por usuario/papel
impedem atualizacoes obsoletas e dados da sessao anterior. Polling anterior a uma leitura nao restaura
o contador antigo. A central fica oculta para clientes, sem realizar consultas internas.

Testes especificos: `NotificacoesSlaApiTests` em PostgreSQL 17 descartavel; no frontend,
`SlaNotifications.test.tsx` e testes do cliente HTTP. As suites anteriores de RF07/RF09/AUD/RF06
permanecem na regressao. Integracao n8n e envio real de email continuam fora desta etapa.

## Workflow n8n de e-mail — RF09 / Issue #42, etapa 4

Workflow importável, gerador, validações e guia operacional em
[`integrations/n8n`](../../integrations/n8n/README.md). O artefato fica desativado e sem credenciais;
agenda de um minuto, paginação de avaliações, reserva Email unitária e confirmação individual.
Nenhum cálculo de SLA ou escolha de destinatários ocorre no n8n. O guia documenta configuração
segura, concorrência, recuperação de falhas e limitações de idempotência SMTP. Não há envio real,
alteração de Production, configuração automática de n8n ou migrations nesta etapa.

## Workflow n8n de e-mail — RF09 / Issue #42, etapa 4

O [workflow importável e guia operacional](../../integrations/n8n/README.md) utilizam os endpoints
existentes de avaliação, reserva Email e confirmação individual. Agendamento configurado para um minuto,
com workflow desativado até configurar credenciais e homologar. Não recalcula SLA nem escolhe destinatários.
O diretório contém gerador determinístico, testes estáticos e execução no n8n real em container sem rede
externa, com API simulada e SMTP de captura. A entrega não publica workflow ou altera Production.
SMTP possui janela de resultado incerto entre envio e confirmação; consultar as limitações e o procedimento
de recuperação antes de habilitar destinatários reais. Nenhum banco existente precisa ser migrado nesta etapa.

## Configuração administrativa de SLA — RF07 / UC07a

Configuração administrativa de SLA (RF07 / UC07a): página `/sla` para Admin,
operações JWT em `/api/sla-categorias/configuracoes`, auditoria transacional e
migration aditiva `ConfiguracaoAdministrativaSla`. Consulte o
[contrato, decisões de domínio, arquivos e validações](../../docs/rf07-uc07a-configuracao-sla.md).
A migration deve ser aplicada explicitamente no deploy autorizado.

## Testes sem banco

```powershell
dotnet build SupportAtos.slnx
dotnet test tests/SupportAtos.Application.Tests
dotnet test tests/SupportAtos.Integration.Tests --filter FullyQualifiedName~DesignTimeConfigurationTests
```

A suíte completa de integração acessa PostgreSQL/grava dados: usar banco descartável explícito. A [suíte QA](tests/SupportAtos.Qa.Tests/README.md) usa isolamento Docker próprio e recusa overrides de conexão.

Senhas, connection strings reais, API keys, chaves privadas e certificados ficam fora do Git. Não regenerar chaves/certificados na rotina. Ver também [auditoria de autenticação](../../docs/auditoria-autenticacao-backend.md) e [API](../../docs/api.md); relatos anteriores podem descrever configurações históricas.
