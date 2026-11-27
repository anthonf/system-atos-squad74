# Documentação — SupportAtos (Squad 74)

Índice da documentação do projeto. A documentação combina os **documentos acadêmicos** da entrega, os **guias técnicos** dos módulos e os **registros de QA e histórico**.

**Projeto:** plataforma de suporte técnico integrada e multicanal — Unidade Bank, Atos Capital.
**Stack:** .NET 10, ASP.NET Core, EF Core 10, PostgreSQL 17, React 18, TypeScript, Vite, Material UI e n8n.

## Documentos acadêmicos

| Documento | Conteúdo |
|---|---|
| [01 — Introdução, glossário e visão geral](01-visao-geral.md) | tema, objetivo, delimitação, justificativa, Kanban, glossário, problema, envolvidos e RN01–RN18 |
| [02 — Requisitos do sistema](02-requisitos.md) | RF01–RF13, atores, UC01–UC11b/UC13, RNFs, protótipo, navegação, métricas e cronograma |
| [02b — Casos de uso](02b-casos-de-uso.md) | especificação dos casos de uso |
| [03 — Análise, design e dados](03-arquitetura-dados.md) | arquitetura, domínio, sequência, classes, atividades, estados, componentes e modelo de dados |
| [04 — Implementação, testes e implantação](04-implementacao-testes.md) | boas práticas, plano de testes, implantação, manual e conclusões |
| [05 — Entrega Parcial Takeoff](05-entrega-parcial-takeoff.md) | problema, personas, backlog AI-first, banco/API, arquitetura e relato do processo |

> Os documentos acadêmicos preservam a concepção e os artefatos da disciplina. A implementação evoluiu depois deles; para o estado atual, consulte as seções técnicas abaixo.

### Materiais institucionais e de referência

| Material | Local |
|---|---|
| Especificação do desafio (Termo de Referência) | [`Especificacao do desafio/Termo_Referencia_Residencia_Software.v3.docx`](../Especificacao%20do%20desafio/Termo_Referencia_Residencia_Software.v3.docx) |
| Design System da Atos Capital | [`assets/design-system/Design-System-Atos-Bank.pdf`](../assets/design-system/Design-System-Atos-Bank.pdf) |
| Logotipos oficiais (horizontal/vertical, monocromáticos) | [`assets/brand/`](../assets/brand) |

> O Termo de Referência permanece no diretório original porque é exigido pelo caminho de integridade dos artefatos de QA (`tests/qa-v3-rf01-rf10-20261103/run_qa.py`).

## Documentação técnica

| Categoria | Conteúdo |
|---|---|
| [Arquitetura](arquitetura/README.md) | camadas, stack, estrutura, dados e integrações |
| [Desenvolvimento](desenvolvimento/README.md) | setup local, [banco de dados](desenvolvimento/banco-de-dados.md), autenticação interna, auditoria e comandos |
| [API](api/README.md) | grupos de endpoints, autenticação, policies e convenções |
| [Funcionalidades](funcionalidades/README.md) | chamados, SLA, anexos, automações, usuários e experiência |
| [QA](qa/README.md) | suítes, relatórios e evidências de teste |
| [Histórico](historico/README.md) | contratos e documentos superados |

## Documentação por módulo

| Módulo | Documento |
|---|---|
| Backend | [src/backend/README.md](../src/backend/README.md) |
| Frontend | [src/frontend/README.md](../src/frontend/README.md) |
| n8n | [integrations/n8n/README.md](../integrations/n8n/README.md) |
| E2E | [tests/e2e/README.md](../tests/e2e/README.md) |

## MVP delimitado (RN18)

Obrigatório nesta edição: abertura e ciclo de vida de chamados via portal, notificação por webhook, relatórios/alertas de SLA e sincronização de usuários (RF01–RF10).

Fora do escopo (Fase 2): e-mail inbound, WhatsApp, triagem por IA, base de conhecimento/FAQ e CSAT.

## Ciclo de vida do chamado

`ABERTO → EM_ANDAMENTO → AGUARDANDO_CLIENTE → RESOLVIDO → FECHADO`

Transições inválidas (por exemplo, `FECHADO → ABERTO`) são bloqueadas. Ver RN04 e UC04a/b/c.

## Diagramas

Os diagramas ficam em `docs/img/` e são referenciados nos documentos acadêmicos.

### Figura 1 — Casos de uso

![Figura 1 — Casos de uso](img/figura1-casos-de-uso.png)

### Figura 2 — Diagrama de classes

![Figura 2 — Diagrama de classes](img/figura2-classes.png)

### Figura 3 — Diagrama de estados do chamado

![Figura 3 — Diagrama de estados](img/figura3-diagrama-estados.png)

### Figura 4 — Diagrama de atividades

![Figura 4 — Diagrama de atividades](img/figura4-diagrama-atividades.png)

### Regras de negócio

![Regras de negócio](img/regras-de-negocio.png)

O diagrama entidade-relacionamento está em [03 — Análise, design e dados](03-arquitetura-dados.md#472-diagrama-entidade-relacionamento).

## Equipe

**Autores:** João Pedro Alves Seixas; José Henrique Maciel Dantas; Vinícius A. Sampaio; Anthony Santos Costa; Kayone Silva do Nascimento; Danilo Sá Almeida; Marcus Lucas Dantas da Silva (@Marcus-dnts); Pedro Henrique Nunes de Melo; Gabriel Guimarães.

**Docente:** Profa. Ana Paula Gonçalves Serra.

**Aracaju — 2026.**
