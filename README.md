# SupportAtos

[![CI](https://github.com/FluixIT/system-atos-squad74/actions/workflows/ci.yml/badge.svg)](https://github.com/FluixIT/system-atos-squad74/actions/workflows/ci.yml)
[![E2E Playwright](https://github.com/FluixIT/system-atos-squad74/actions/workflows/e2e.yml/badge.svg)](https://github.com/FluixIT/system-atos-squad74/actions/workflows/e2e.yml)

Plataforma de suporte técnico da **Atos Capital — Unidade Bank**, com painel de atendimento e integração com o portal externo do cliente. O projeto centraliza abertura e ciclo de vida de chamados, SLA, notificações, anexos, relatórios e automações.

## Apresentação e objetivo

O SupportAtos foi desenvolvido para o desafio da Residência em Software. O objetivo é oferecer um canal único de suporte, com:

- registro e acompanhamento de chamados pelo portal;
- fila de atendimento com priorização por SLA;
- comunicação entre cliente e equipe, incluindo notas internas;
- alertas e notificações de proximidade/estouro de prazo;
- automações de distribuição, inatividade e envio de e-mail;
- indicadores para acompanhamento operacional.

O MVP delimitado pela RN18 cobre RF01–RF10. E-mail inbound, WhatsApp, triagem por IA, base de conhecimento/FAQ e CSAT ficam para uma fase seguinte.

## Identidade visual

A interface segue o **Design System da Atos Capital**:

- material de referência em [`assets/design-system/Design-System-Atos-Bank.pdf`](assets/design-system/Design-System-Atos-Bank.pdf);
- logotipos oficiais em [`assets/brand/`](assets/brand), com versões horizontal, vertical e monocromáticas;
- aplicação em `src/frontend/public/atos-capital-logo.png` e na versão branca para fundos escuros;
- tema **Material UI v5** com tokens próprios em [`src/frontend/src/tokens.ts`](src/frontend/src/tokens.ts) e [`src/frontend/src/theme.ts`](src/frontend/src/theme.ts);
- cor de marca `#bf152c` no tema claro e `#e12847` no escuro, menu em gradiente vinho, tipografia **Poppins** e raio padrão de 8 px;
- temas claro e escuro, com ajustes de contraste para WCAG 2.1 AA.

## Funcionalidades implementadas

### Chamados

- Abertura pelo portal (API key `portal`) e pela equipe (JWT).
- Ciclo de vida `Aberto → Em andamento → Aguardando cliente → Resolvido → Fechado`, com transições validadas.
- Resposta pública, nota interna e histórico de interações.
- Atribuição manual e automática, com regras por papel.
- Anexos com validação de extensão, tamanho, quantidade e permissão.
- Webhooks de criação, atualização e fechamento.

### SLA

- Cálculo de prazos na abertura, por categoria.
- Apuração de resposta e resolução a partir de eventos auditados.
- Monitoramento de proximidade e estouro.
- Central de notificações no painel, com leitura persistida.
- Configuração administrativa de categorias e prazos.
- Envio de e-mail por workflow n8n (desativado por padrão).

### Automações e operação

- Distribuição automática de chamados.
- Fechamento por inatividade do cliente (desabilitado por padrão).
- Relatórios e indicadores no frontend.
- Administração de usuários e especialidades por agente.
- Idiomas pt/en/es.
- Acessibilidade e responsividade no frontend.

### Acesso

- Login interno com e-mail e senha, JWT RS256 e refresh token em cookie `HttpOnly`.
- Ativação de funcionários por convite.
- API keys separadas para portal e automação.
- Policies por papel: `Portal`, `Automacao`, `Jwt`, `Equipe`, `EquipeAdmin` e `PortalOuEquipe`.

## Stack

| Camada | Tecnologia |
|---|---|
| Backend | .NET 10, ASP.NET Core, EF Core 10 |
| Banco | PostgreSQL 17 |
| Frontend | React 18, TypeScript, Vite 6.4.6, Material UI v5 |
| Automação | n8n 2.48.8 |
| E-mail local | Mailpit |
| Testes | xUnit, Vitest, Testing Library, Playwright |

## Arquitetura

O backend é dividido em **Domain**, **Application**, **Infrastructure** e **Api**. Os controllers chamam casos de uso; a persistência fica em Infrastructure, com EF Core e migrations. O frontend é uma SPA React que consome a API diretamente, sem proxy do Vite. O n8n usa os endpoints de automação com API key.

```text
src/
├─ backend/     # solução .NET e PostgreSQL (Compose)
└─ frontend/    # SPA React/TypeScript
integrations/  # n8n, workflows e guias
```

Detalhes: [Arquitetura](docs/arquitetura/README.md) e [03 — Análise, design e dados](docs/03-arquitetura-dados.md).

## Pré-requisitos

- Windows com PowerShell 5.1 ou PowerShell 7.
- Git.
- Docker Desktop com Engine Linux e Compose v2.
- SDK .NET 10 ou superior (10 estável recomendado) e runtimes .NET/ASP.NET Core 10.
- Node.js 22 LTS e npm.

O `dotnet-ef` é fixado em **10.0.0** pelo manifesto local `.config/dotnet-tools.json`. PostgreSQL nativo e `psql` no Windows não são necessários no fluxo Docker.

## Instalação e execução

Na raiz do repositório:

```powershell
# Diagnóstico somente leitura: verifica ferramentas, Docker e configuração.
.\setup.ps1 -CheckOnly

# Preparação interativa: dependências, conexão, certificados, migrations e Admin.
.\setup.ps1

# Rotina diária: API, frontend e serviços de apoio.
.\start.ps1
```

O setup solicita confirmações para alterações de banco e nunca adiciona segredos ao repositório. Para iniciar serviços isolados:

```powershell
.\start.ps1 -Service Api
.\start.ps1 -Service Frontend
.\start.ps1 -Service N8n
```

### Alternativa manual

Com Docker, schema, conexão, JWT e certificados já preparados:

```powershell
docker compose -f src/backend/docker-compose.yml up -d --wait
dotnet restore src/backend/SupportAtos.slnx
dotnet run --project src/backend/src/SupportAtos.Api --launch-profile https
```

Em outro terminal:

```powershell
cd src/frontend
npm ci
npm run dev
```

Abra `https://localhost:5173` e use uma conta ativada. A API não aplica migrations no startup.

> Regras completas de conexão, migrations, backups, certificados, portas e diagnóstico: [Preparação e execução local](docs/desenvolvimento/setup-local.md).

## Endereços dos serviços

| Serviço | Endereço |
|---|---|
| API | `https://localhost:7099` |
| Swagger | `https://localhost:7099/swagger` |
| Saúde do host | `https://localhost:7099/health` |
| Frontend | `https://localhost:5173` |
| n8n | `http://localhost:5678` |
| Mailpit | `http://localhost:8025` |
| PostgreSQL | `127.0.0.1:${SUPPORTATOS_DB_PORT:-5433}` |
| SMTP interno Docker | `mailpit:1025` (sem publicação no host) |

Mantenha `localhost` nas URLs HTTPS: trocar por `127.0.0.1` altera origem, certificado e contexto de cookies.

## Documentação

| Documento | Conteúdo |
|---|---|
| [Índice da documentação](docs/README.md) | visão geral de toda a documentação |
| [Arquitetura](docs/arquitetura/README.md) | camadas, stack, estrutura e integrações |
| [Desenvolvimento](docs/desenvolvimento/README.md) | setup, autenticação interna, auditoria e comandos |
| [API](docs/api/README.md) | endpoints, autenticação e convenções |
| [Funcionalidades](docs/funcionalidades/README.md) | chamados, SLA, anexos, automações e usuários |
| [QA](docs/qa/README.md) | suítes, relatórios e evidências |
| [Backend](src/backend/README.md) | módulo .NET |
| [Frontend](src/frontend/README.md) | módulo React |
| [n8n](integrations/n8n/README.md) | workflows e automações |

## Equipe

**Squad 74:** João Pedro Alves Seixas; José Henrique Maciel Dantas; Vinícius A. Sampaio; Anthony Santos Costa; Kayone Silva do Nascimento; Danilo Sá Almeida; Marcus Lucas Dantas da Silva (@Marcus-dnts); Pedro Henrique Nunes de Melo; Gabriel Guimarães.

**Docente:** Profa. Ana Paula Gonçalves Serra.

**Aracaju — 2026.**
