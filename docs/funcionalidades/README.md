# Funcionalidades

Mapa das funcionalidades implementadas no SupportAtos. Cada item aponta para o documento ou módulo correspondente. As referências detalham o comportamento e as condições de operação.

## Chamados

| Funcionalidade | Estado | Onde está |
|---|---|---|
| Abertura de chamado pelo portal (API key `portal`) | Implementado | [API](../api/README.md), `ChamadosController` |
| Abertura de chamado pela equipe | Implementado | `POST /api/chamados/interno` |
| Ciclo de vida `Aberto → Em andamento → Aguardando cliente → Resolvido → Fechado` | Implementado | domínio `Chamado`, `MudarStatusChamadoUseCase` |
| Resposta pública e nota interna | Implementado | `POST /api/chamados/{codigo}/interacoes` |
| Atribuição manual e automática | Implementado | `PATCH /api/chamados/{codigo}/atribuir` |
| Anexos | Implementado | [Anexos](anexos.md) |
| Webhooks de criação/atualização/fechamento | Implementado | `WebhooksController`, `HttpWebhookDispatcher` |
| Relatórios, filtros, gráficos e exportação Excel | Implementado | [Relatórios — RF08](relatorios-rf08.md) |

## SLA

| Funcionalidade | Estado | Onde está |
|---|---|---|
| Cálculo de prazos na abertura | Implementado | `CalculadorSla`, `SlaCategoria` |
| Apuração de resposta e resolução | Implementado | [SLA](sla.md#apuração-do-sla-original--rf07--issue-41) |
| Monitoramento e alertas preventivo/estouro | Implementado | [SLA](sla.md#monitoramento-de-sla--rf09--issue-42-etapa-1) |
| API de automação de alertas | Implementado | [SLA](sla.md#api-de-automação-de-sla--rf09--issue-42-etapa-2) |
| Central de notificações no painel | Implementado | [SLA](sla.md#central-de-notificações-de-sla--rf09--issue-42-etapa-3) |
| Envio de e-mail via n8n | Implementado (desativado por padrão) | [n8n](../../integrations/n8n/README.md) |
| Configuração administrativa de SLA | Implementado | [SLA](sla.md#configuração-administrativa-de-sla--rf07--uc07a) |

## Automações

| Funcionalidade | Estado | Onde está |
|---|---|---|
| Distribuição automática de chamados | Implementado | [Distribuição e especialidades — RF03](distribuicao-rf03.md) |
| Fechamento por inatividade do cliente | Implementado (desabilitado por padrão) | [Inatividade](inatividade-cliente.md) |
| Workflow de e-mail de SLA | Implementado (desativado por padrão) | [n8n](../../integrations/n8n/README.md) |

## Usuários e acesso

| Funcionalidade | Estado | Onde está |
|---|---|---|
| Login interno com e-mail/senha | Implementado | [Autenticação](../api/autenticacao.md) |
| Refresh token com rotação e logout | Implementado | [Autenticação](../api/autenticacao.md) |
| Ativação por convite | Implementado (backend) | [Fase 3](../desenvolvimento/autenticacao-fase3.md) |
| Administração de usuários | Implementado | `UsuariosController`, `UserAdmin` |
| Especialidades por agente | Implementado | [Distribuição e especialidades — RF03](distribuicao-rf03.md) |
| Recuperação de senha | Pendente | — |
| Interface de reemissão de convite | Pendente | — |

## Experiência

| Funcionalidade | Estado | Onde está |
|---|---|---|
| Tema claro/escuro com design system Atos | Implementado | `tokens.ts`, `theme.ts` |
| Idiomas pt/en/es | Implementado | `src/i18n` |
| Acessibilidade WCAG 2.1 AA | Implementado no código; validação manual recomendada | [README do frontend](../../src/frontend/README.md#acessibilidade-e-responsividade) |
| Responsividade mobile | Implementado | `src/frontend` |

## Fora do MVP

- E-mail inbound e WhatsApp.
- Triagem por IA e base de conhecimento/FAQ.
- CSAT.
- Provedor de e-mail real (o ambiente local usa Mailpit).

## Referências

- [Requisitos](../02-requisitos.md)
- [Casos de uso](../02b-casos-de-uso.md)
- [Arquitetura](../arquitetura/README.md)
- [API](../api/README.md)
- [QA](../qa/README.md)
