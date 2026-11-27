# Arquitetura

Visão resumida da arquitetura implementada. O documento acadêmico [03 — Análise, Design e Dados](../03-arquitetura-dados.md) permanece como referência de modelagem, diagramas e decisões originais.

> Os documentos acadêmicos refletem a concepção do projeto. A implementação evoluiu — por exemplo, a autenticação interna por e-mail/senha, as notificações de SLA e as automações n8n foram adicionadas depois. Para o estado atual, use esta página e os READMEs dos módulos.

## Estilo arquitetural

O backend segue uma separação em camadas, com dependências apontando para o domínio:

| Camada | Projeto | Responsabilidade |
|---|---|---|
| Domínio | `SupportAtos.Domain` | entidades, enums, regras de negócio e cálculos de SLA |
| Aplicação | `SupportAtos.Application` | casos de uso, DTOs, portas, serviços e opções |
| Infraestrutura | `SupportAtos.Infrastructure` | EF Core, repositórios, migrations, webhooks e integrações |
| API | `SupportAtos.Api` | controllers, autenticação, middlewares, health checks e composição |

O frontend deste repositório é uma SPA React para o painel de atendimento, que consome a API diretamente, sem proxy do Vite. O portal externo do cliente é uma integração separada: usa a API key `portal` e recebe webhooks; não corresponde ao painel interno. O n8n é uma integração externa que usa os endpoints de automação com API key.

## Stack

| Camada | Tecnologia |
|---|---|
| Backend | .NET 10, ASP.NET Core, EF Core 10 |
| Banco | PostgreSQL 17 em Docker |
| Frontend | React 18, TypeScript, Vite 6, Material UI v5 |
| Automação | n8n 2.48.8 self-hosted |
| E-mail local | Mailpit (SMTP de captura) |
| Testes | xUnit, Vitest, Testing Library, Playwright |

## Estrutura do repositório

```text
.
├─ src/backend/            # solução .NET, incluindo docker-compose.yml
├─ src/frontend/           # SPA React/TypeScript
├─ integrations/n8n/       # workflows, guias e testes do n8n
├─ tests/                  # QA e E2E
├─ docs/                   # documentação
└─ setup.ps1 / start.ps1   # preparação e inicialização local
```

## Dados e persistência

- As migrations em `src/backend/src/SupportAtos.Infrastructure/Migrations` são a fonte oficial do schema.
- A API não aplica migrations automaticamente no startup.
- O PostgreSQL oficial roda em Docker, publicado em `127.0.0.1:${SUPPORTATOS_DB_PORT:-5433}`.
- Entidades centrais: `Chamado`, `Interacao`, `Usuario`, `GrupoEmpresa`, `SlaCategoria`, `Anexo`, `LogAuditoria`, `AlertaSla`, `EntregaAlertaSla`, `UsuarioCredencial` e `SessaoAutenticacao`.

## Integrações

| Integração | Direção | Documentação |
|---|---|---|
| Portal do cliente | entrada por API key `portal` | [API](../api/README.md) |
| n8n | saída/entrada por API key `automacao` | [n8n](../../integrations/n8n/README.md) |
| Webhooks | saída para o portal | [Funcionalidades](../funcionalidades/README.md) |
| SMTP | saída via n8n | [n8n](../../integrations/n8n/README.md) |

## Referências

- [03 — Análise, Design e Dados](../03-arquitetura-dados.md)
- [02 — Requisitos](../02-requisitos.md)
- [02b — Casos de uso](../02b-casos-de-uso.md)
- [API](../api/README.md)
- [Funcionalidades](../funcionalidades/README.md)
- [README do backend](../../src/backend/README.md)
- [README do frontend](../../src/frontend/README.md)
