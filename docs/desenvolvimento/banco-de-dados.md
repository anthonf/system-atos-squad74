# Banco de dados — fonte oficial e operação

O schema oficial é definido exclusivamente pelas [migrations EF Core](../../src/backend/src/SupportAtos.Infrastructure/Migrations), seus Designers e `SupportAtosDbContextModelSnapshot.cs`. Os SQLs avulsos não substituem essa sequência. A API não aplica migrations no startup; iniciar o PostgreSQL também não atualiza o schema EF.

## Ambiente e atualização oficial

O [Compose oficial](../../src/backend/docker-compose.yml) usa PostgreSQL 17, container `supportatos-db`, porta em loopback configurada por `SUPPORTATOS_DB_PORT` (padrão 5433) e volume persistente. Com o projeto Compose padrão `backend`, o volume é `backend_supportatos-db-data`. Não trocar projeto/diretório/volume nem usar `down -v`: isso pode selecionar outro banco ou apagar dados.

As regras completas de conexão, precedência de configuração, porta e backups de configuração estão no [setup local](setup-local.md#conexão-da-aplicação-e-do-ef-core). Os backups DPAPI do setup não substituem backup dos dados PostgreSQL.

Procedimento para uma atualização futura autorizada:

1. Confirmar ambiente, destino, identidade do container e volume, versão do código e histórico `__EFMigrationsHistory`. Em banco existente, providenciar backup de dados e plano de recuperação antes da mudança.
2. Usar a preparação oficial `setup.ps1`, que solicita confirmação para migrations; em manutenção manual, usar o mesmo ambiente e conexão verificados. Não executar os dois fluxos simultaneamente.
3. Revisar as migrations pendentes, inclusive transformações de dados e restrições; aplicar somente a sequência EF. Não carregar DDL histórico nem alterar manualmente o histórico EF para contornar falhas.
4. Conferir a conclusão e o histórico aplicado antes de iniciar a aplicação. Falhas exigem diagnóstico; downgrade ou reset não são mecanismos de recuperação automática.

Comando manual a partir da raiz, somente nessa preparação autorizada:

```powershell
dotnet ef database update --project src/backend/src/SupportAtos.Infrastructure --startup-project src/backend/src/SupportAtos.Api -- --environment Development
```

O EF não lê `launchSettings.json`; `Development` explícito habilita User Secrets da API. Ambiente e argumentos podem sobrescrever esses valores. Não informar senhas em argumentos ou versioná-las. O bootstrap do primeiro Admin é uma operação posterior e separada, descrita no [setup](setup-local.md#schema-dados-de-desenvolvimento-e-admin).

## Histórico das migrations

Inventário do checkout, em ordem de aplicação; não comprova quais migrations existem em um banco real. Todos os 12 pares migration/Designer e o snapshot foram preservados.

| Migration | Finalidade |
|---|---|
| `20260915173343_InitialCreate` | Estrutura inicial de grupos, usuários, SLA, chamados, interações, anexos e auditoria |
| `20260919141706_AddPortalExternalId` | Identificadores externos e suporte ao vínculo com o portal |
| `20260927195618_AlinharAoSqlOficial` | Alinhamento histórico de nomes, campos, tipos, relacionamentos e índices, incluindo `sla_config` |
| `20261119192931_AdicionarAutenticacaoInterna` | Credenciais e sessões de autenticação interna, com ajustes de usuário |
| `20261119205912_AdicionarBootstrapEAtivacaoFuncionarios` | Convites/ativação e controle do bootstrap inicial |
| `20261123212830_AdicionarMetadadosAnexo` | MIME obrigatório, data e SHA-256 dos anexos |
| `20261123222624_AdicionarEvidenciasApuracaoSla` | Evidências de histórico e classificação de resposta pública para SLA |
| `20261124010930_AdicionarAlertasSla` | Alertas e controle de entregas de SLA |
| `20261124012458_PermitirCancelamentoEntregaSla` | Estado de entrega `Cancelada` |
| `20261124013830_AdicionarLeituraNotificacaoSla` | Leitura persistida das notificações |
| `20261124192148_ConfiguracaoAdministrativaSla` | Versão de configuração e auditoria administrativa de SLA |
| `20261126210613_EspecialidadesAgentesRf03` | Vínculos de especialidades de agentes com configurações de SLA |

O nome histórico `AlinharAoSqlOficial` não torna o DDL avulso uma fonte oficial atual. A migration de configuração administrativa bloqueia rollback com auditorias administrativas; outros downgrades também podem remover dados. Preservar migrations já aplicadas e evoluir futuramente por novas migrations.

## Classificação dos SQLs

| Arquivo atual | Classificação e compatibilidade | Decisão |
|---|---|---|
| [atos_capital_postgresql.sql](../historico/database/atos_capital_postgresql.sql) | DDL histórico, obsoleto para operação: `BIGSERIAL`, campos e tipos distintos do EF, papel `Gerente` e ausência das evoluções recentes. **Destrutivo:** `DROP TABLE ... CASCADE`, recriação, inserções e ajuste de sequences | Movido de `database/`; somente consulta histórica |
| [seed.sql](../historico/database/seed.sql) | Seed de demonstração obsoleto: usa `sla_categoria`, `tempo_resposta` e `tempo_resolucao`, substituídos no schema atual; presume grupo ID 1. `ON CONFLICT DO NOTHING` sem chave de negócio não garante idempotência dos grupos | Movido de `src/backend/database/`; não executar |
| [seed_mock.sql](../../src/backend/database/seed_mock.sql) | Seed histórico do modo sem autenticação; insere IDs fixos e Admin sem credencial, incompatível com o fluxo atual de login/bootstrap. Altera sequences e pode impedir bootstrap | Mantido: referenciado em registro de QA; não usar no preparo atual |
| [seed_chamados_exemplo.sql](../../src/backend/database/seed_chamados_exemplo.sql) | Seed de demonstração histórico, dependente de IDs fixos e da migration de evidências SLA. Classifica novas interações, mas não cria auditoria completa de status; não comprova SLA original. Instrução antiga de PostgreSQL nativo/5432 está superada | Mantido: `ApuracaoSlaPersistenciaTests` localiza e lê este caminho |
| [SupportAtosAPI-Diagram.sql](../../src/backend/Db.SuporteAtos/Scripts/SupportAtosAPI-Diagram.sql) | DDL histórico obsoleto: `sla_categoria`, `sla_prazo`, `interacao.usuario_id` e estrutura anterior às migrations atuais; cria tabelas sem controle do histórico EF | Mantido: diretório montado pelo Compose legado; não combinar com EF |

Nenhum SQL avulso inventariado é recomendado como script operacional atual. Operação de schema usa EF; bootstrap e o seeder Development existente têm funções próprias. Este último cria apenas empresas quando necessário, não uma massa completa de SLA, usuários e chamados. Seeds de testes/QA fora destes diretórios não foram reorganizados.

## Docker legado

O [Compose em Db.SuporteAtos](../../src/backend/Db.SuporteAtos/docker-compose.yml) foi preservado sem alterações. É redundante e conflitante para onboarding: usa o mesmo nome de container e porta 5433, publicação sem restrição a loopback, volume nomeado `supportatos-db-data` distinto do padrão oficial e montagem `./scripts` para inicialização SQL. O diretório versionado é `Scripts`; a diferença de caixa importa em ambientes sensíveis a maiúsculas. Não depender desse comportamento nem iniciar esse Compose.

A montagem impede mover o SQL do diagrama nesta etapa sem alterar configuração Docker. Os arquivos de integridade e relatórios de QA preservam caminhos da época; não foram reescritos para simular uma execução após a reorganização. O [índice histórico](../historico/database/README.md) registra a correspondência dos arquivos movidos.

## Proposta de massa reproduzível — não implementada

Preparar futuramente um gerador opt-in, versionado e restrito a ambiente descartável de demonstração, aplicado após todas as migrations. Usar chaves externas estáveis com prefixo de cenário e buscar IDs reais, sem depender de IDs numéricos fixos. Separar dados mínimos de configuração (grupos, SLA e especialidades) dos cenários de chamados.

Criar usuários por convite/ativação e chamados, atribuições, respostas e transições pelos fluxos oficiais, preservando auditoria e apuração de SLA. Usar dados sintéticos, relógio controlado nos cenários que exigem datas previsíveis e manifesto de versão/contagens esperadas. Reexecução deve evitar duplicação e preservar dados alheios; limpeza somente em banco descartável e mediante autorização explícita. Credenciais ficam fora do Git. A futura validação deve conferir isolamento, idempotência, vínculos e resultados de SLA, sem reutilizar diretamente estes SQLs legados.

## Limites desta revisão

Revisão estática: sem conexão, execução SQL, migrations, builds, testes ou serviços. Compatibilidade de execução dos seeds não foi comprovada. A massa reproduzível e a validação do procedimento em banco descartável permanecem pendentes.
