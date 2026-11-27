# Backend — SupportAtos API

Backend do SupportAtos em **.NET 10 / ASP.NET Core**, com **EF Core 10** e **PostgreSQL 17**. Expõe a API HTTP consumida pelo portal, pelo frontend e pelas automações n8n.

## Responsabilidades

- Autenticação interna (e-mail/senha, JWT RS256 e refresh token) e API keys de integração.
- Abertura, consulta, resposta, atribuição e ciclo de vida de chamados.
- Cálculo, apuração, monitoramento e configuração de SLA.
- Anexos, notificações, relatórios e administração de usuários.
- Webhooks e endpoints de automação para n8n.
- Persistência, migrations e auditoria.

## Stack e estrutura

- .NET 10 (`net10.0`), solução `SupportAtos.slnx`.
- ASP.NET Core, EF Core 10, Npgsql e PostgreSQL 17.
- xUnit para testes de aplicação, integração e QA.

```text
src/backend/
├─ SupportAtos.slnx
├─ docker-compose.yml          # PostgreSQL 17 oficial
├─ src/
│  ├─ SupportAtos.Domain/         # entidades, enums e regras de domínio
│  ├─ SupportAtos.Application/    # casos de uso, DTOs, portas e serviços
│  ├─ SupportAtos.Infrastructure/ # EF Core, repositórios, migrations e webhooks
│  └─ SupportAtos.Api/            # controllers, autenticação, middlewares e composição
├─ tests/
│  ├─ SupportAtos.Application.Tests/
│  ├─ SupportAtos.Integration.Tests/
│  └─ SupportAtos.Qa.Tests/
├─ tools/                       # utilitários de desenvolvimento
└─ database/                    # SQL histórico preservado (não usar no onboarding)
```

Os controllers ficam em `SupportAtos.Api/Controllers`; as migrations, em `SupportAtos.Infrastructure/Migrations`; a composição e o pipeline, em `SupportAtos.Api/Program.cs`.

## Configuração

### Banco de dados

O Compose oficial sobe somente o PostgreSQL:

```powershell
docker compose -f src/backend/docker-compose.yml up -d --wait
```

- Publicação: `127.0.0.1:${SUPPORTATOS_DB_PORT:-5433}` (porta interna `5432`).
- Banco `supportatos`, usuário `admin`.
- Volume persistente `backend_supportatos-db-data` (projeto padrão `backend`).
- Não usar o Compose legado em `Db.SuporteAtos/`.

A conexão da API segue a precedência:

1. argumentos de configuração;
2. `ConnectionStrings__DefaultConnection`;
3. User Secrets da API, em Development;
4. `appsettings.{Environment}.json`;
5. `appsettings.json`.

Em Development, a API, a factory EF e o bootstrap recusam conexões fora do Docker oficial. O EF não lê `launchSettings.json`; use `-- --environment Development` para carregar User Secrets.

### Autenticação

- Login interno: `POST /api/auth/login`, `refresh`, `logout` e `ativar`.
- JWT RS256 assinado com `Auth:PrivateKeyPem` e validado com `Sso:PublicKeyPem`/JWKS.
- Refresh token em cookie `HttpOnly`, `Secure` e `SameSite=Lax`.
- API keys `portal` e `automacao` com hash SHA-256 em `ApiKeys`.
- Policies `Portal`, `Automacao`, `Jwt`, `Equipe`, `EquipeAdmin` e `PortalOuEquipe`.

Detalhes: [Autenticação](../../docs/api/autenticacao.md) e [Fase 3](../../docs/desenvolvimento/autenticacao-fase3.md).

### Anexos

Limites e extensões ficam na seção `Anexos` de `appsettings.json`. Em Docker, definir `Anexos__DiretorioRaiz` como volume persistente. Detalhes: [Anexos](../../docs/funcionalidades/anexos.md).

### Inatividade do cliente

Configuração em `InatividadeCliente` (`Habilitada`, `PrazoMinutos`, `Acao`), desabilitada por padrão. Detalhes: [Inatividade do cliente](../../docs/funcionalidades/inatividade-cliente.md).

### n8n

Os workflows usam `X-Api-Key` de escopo `automacao`. A configuração e a importação estão em [integrations/n8n](../../integrations/n8n/README.md).

## Execução

Com o ambiente preparado pelo `setup.ps1`:

```powershell
# A partir da raiz
.\start.ps1 -Service Api
```

Ou manualmente, a partir de `src/backend`:

```powershell
dotnet run --project src/SupportAtos.Api --launch-profile https
```

- API: `https://localhost:7099`
- Swagger: `https://localhost:7099/swagger`
- Saúde do host: `https://localhost:7099/health`
- Prontidão: `https://localhost:7099/health/ready`

`/health` verifica o host; não confirma migrations nem o estado do PostgreSQL.

### Migrations e primeiro Admin

A API **não aplica migrations no startup**. Aplique pelo procedimento autorizado:

```powershell
dotnet ef database update --project src/SupportAtos.Infrastructure --startup-project src/SupportAtos.Api -- --environment Development
```

O seeder de Development cria apenas grupos quando a tabela está vazia. O primeiro Admin é criado pelo comando interativo:

```powershell
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet run --no-launch-profile --project src/SupportAtos.Api -- --bootstrap-admin
```

O comando pede senha sem eco, exige confirmação do banco e grava um marcador persistente. Não aplicar SQL histórico no fluxo recomendado; consulte a [classificação dos scripts e o procedimento do banco](../../docs/desenvolvimento/banco-de-dados.md).

## Endpoints

| Grupo | Rota base |
|---|---|
| Autenticação | `/api/auth` |
| Chamados | `/api/chamados` |
| Usuários | `/api/usuarios` |
| Especialidades | `/api/agentes/{agenteId}/especialidades` |
| SLA — categorias | `/api/sla-categorias` |
| Notificações de SLA | `/api/notificacoes/sla` |
| Automação | `/api/automacao` |
| Automação — SLA | `/api/automacao/sla` |
| Automação — distribuição | `/api/automacao/distribuicao` |
| Automação — inatividade | `/api/automacao/inatividade-cliente` |
| Webhooks | `/api/webhooks` |

O Swagger é a fonte atual do contrato. Visão geral: [API](../../docs/api/README.md).

## Testes

```powershell
# Sem banco
dotnet build SupportAtos.slnx
dotnet test tests/SupportAtos.Application.Tests
dotnet test tests/SupportAtos.Integration.Tests --filter FullyQualifiedName~DesignTimeConfigurationTests

# QA com PostgreSQL 17 descartável
.\tests\SupportAtos.Qa.Tests\run-qa.ps1
```

A suíte completa de integração grava dados e exige banco descartável. A suíte QA tem isolamento próprio e recusa conexões externas. Ver [QA](../../docs/qa/README.md).

## Documentação relacionada

- [API](../../docs/api/README.md)
- [SLA](../../docs/funcionalidades/sla.md)
- [Anexos](../../docs/funcionalidades/anexos.md)
- [Inatividade do cliente](../../docs/funcionalidades/inatividade-cliente.md)
- [Preparação e execução local](../../docs/desenvolvimento/setup-local.md)
- [Auditoria de autenticação](../../docs/desenvolvimento/auditoria-autenticacao-backend.md)
