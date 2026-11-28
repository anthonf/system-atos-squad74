# API — SupportAtos

A API é o backend HTTP do SupportAtos. Concentra autenticação, regras de chamados, SLA, anexos, usuários, notificações e endpoints de automação consumidos pelo n8n.

- **Base local:** `https://localhost:7099`
- **Swagger:** `https://localhost:7099/swagger` (apenas em Development)
- **Saúde do host:** `https://localhost:7099/health`
- **Prontidão:** `https://localhost:7099/health/ready`
- **Formato:** JSON (`application/json`), exceto upload de anexos (`multipart/form-data`)

O Swagger é a fonte mais atual do contrato. Esta página organiza os grupos de endpoints e aponta para as referências detalhadas.

## Autenticação

A API aceita dois mecanismos:

| Mecanismo | Header | Uso |
|---|---|---|
| JWT interno | `Authorization: Bearer <token>` | Equipe: Admin, Supervisor e Agente |
| API key | `X-Api-Key: <chave>` | Portal (`portal`) e automações (`automacao`) |

Detalhes de login, refresh, cookies, escopos, policies, CSRF e rate limit: [Autenticação e autorização](autenticacao.md).

## Grupos de endpoints

| Grupo | Rota base | Autenticação | Responsabilidade |
|---|---|---|---|
| Autenticação | `/api/auth` | anônima + CSRF | ativação, login, refresh e logout |
| Chamados | `/api/chamados` | `Portal`, `PortalOuEquipe`, `Equipe`, `Atribuicao` | abertura, consulta, resposta, status, atribuição e anexos |
| Usuários | `/api/usuarios` | `Jwt`, `Equipe`, `EquipeAdmin` | sessão atual, agentes, cadastro e administração |
| Especialidades | `/api/agentes/{agenteId}/especialidades` | `EquipeAdmin` | especialidades por agente (RF03) |
| SLA — categorias | `/api/sla-categorias` | `PortalOuEquipe`, `EquipeAdmin` | consulta e configuração administrativa de SLA |
| Notificações de SLA | `/api/notificacoes/sla` | `Equipe` | central de notificações, contagem e leitura |
| Automação | `/api/automacao` | `Automacao` | consulta de chamados por integrações |
| Automação — SLA | `/api/automacao/sla` | `Automacao` | avaliação, reserva e confirmação de entregas |
| Automação — distribuição | `/api/automacao/distribuicao` | `Automacao` | distribuição automática de chamados |
| Automação — inatividade | `/api/automacao/inatividade-cliente` | `Automacao` | fechamento por inatividade do cliente |
| Webhooks | `/api/webhooks` | `Automacao` | teste de entrega de webhook |

## Convenções

- Erros seguem `ProblemDetails` ou payload com `detail`/`errors`; validações de campo usam `400`.
- `401` indica token/chave ausente ou inválida; `403`, identidade válida sem escopo ou papel.
- Respostas de autenticação, notificações e automação usam `Cache-Control: no-store`.
- O rate limit padrão é de 120 requisições por minuto por IP para chamadas com API key.
- Datas trafegam em ISO 8601 UTC; o frontend formata em `DD/MM/YYYY`.
- A API não aplica migrations no startup. O schema é atualizado explicitamente pelo procedimento de banco.

## Referências

- [Autenticação e autorização](autenticacao.md)
- [Funcionalidades e regras de SLA](../funcionalidades/README.md)
- [Arquitetura](../arquitetura/README.md)
- [Contrato histórico RF10](../historico/contrato-integracao-rf10.md)
- [README do backend](../../src/backend/README.md)
