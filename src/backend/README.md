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

## Testes sem banco

```powershell
dotnet build SupportAtos.slnx
dotnet test tests/SupportAtos.Application.Tests
dotnet test tests/SupportAtos.Integration.Tests --filter FullyQualifiedName~DesignTimeConfigurationTests
```

A suíte completa de integração acessa PostgreSQL/grava dados: usar banco descartável explícito. A [suíte QA](tests/SupportAtos.Qa.Tests/README.md) usa isolamento Docker próprio e recusa overrides de conexão.

Senhas, connection strings reais, API keys, chaves privadas e certificados ficam fora do Git. Não regenerar chaves/certificados na rotina. Ver também [auditoria de autenticação](../../docs/auditoria-autenticacao-backend.md) e [API](../../docs/api.md); relatos anteriores podem descrever configurações históricas.
