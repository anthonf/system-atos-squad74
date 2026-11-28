# Desenvolvimento

Guia de preparação, execução e manutenção do ambiente de desenvolvimento.

## Começando

1. Leia os [pré-requisitos no README principal](../../README.md#pré-requisitos).
2. Execute `.\setup.ps1 -CheckOnly` e depois `.\setup.ps1`.
3. Inicie com `.\start.ps1`.
4. Consulte [Preparação e execução local](setup-local.md) para regras de conexão, migrations, certificados, backups e diagnóstico.

## Documentos

| Documento | Conteúdo |
|---|---|
| [Banco de dados](banco-de-dados.md) | migrations, operação oficial, scripts legados e proposta de massa de demonstração |
| [Preparação e execução local](setup-local.md) | setup, start, PostgreSQL, EF Core, migrations, bootstrap, verificações sem banco |
| [Autenticação própria — Fase 3](autenticacao-fase3.md) | login interno, convite de ativação, bootstrap do primeiro Admin |
| [Auditoria da autenticação](auditoria-autenticacao-backend.md) | correções de segurança, rotação de refresh token, CSRF |
| [README do backend](../../src/backend/README.md) | camadas, configuração e execução da API |
| [README do frontend](../../src/frontend/README.md) | estrutura, configuração e execução da SPA |
| [README do n8n](../../integrations/n8n/README.md) | workflows, credenciais e execução local |
| [QA](../qa/README.md) | suítes, relatórios e evidências |

## Pré-requisitos resumidos

- Windows com PowerShell 5.1 ou 7.
- Git e Docker Desktop com Engine Linux e Compose v2.
- SDK .NET 10 ou superior e runtimes .NET/ASP.NET Core 10.
- Node.js 22 LTS e npm.

O setup valida esses itens, mas não instala os pré-requisitos automaticamente.

## Comandos úteis

```powershell
# Diagnóstico somente leitura
.\setup.ps1 -CheckOnly
.\start.ps1 -CheckOnly

# Preparação e rotina
.\setup.ps1
.\start.ps1

# Serviços isolados
.\start.ps1 -Service Api
.\start.ps1 -Service Frontend
.\start.ps1 -Service N8n

# Apenas n8n
.\setup.ps1 -N8nOnly
```

## Endereços locais

| Serviço | Endereço |
|---|---|
| API | `https://localhost:7099` |
| Swagger | `https://localhost:7099/swagger` |
| Frontend | `https://localhost:5173` |
| n8n | `http://localhost:5678` |
| Mailpit | `http://localhost:8025` |
| PostgreSQL | `127.0.0.1:${SUPPORTATOS_DB_PORT:-5433}` |

## Convenções

- Não versionar senhas, connection strings, API keys, chaves privadas ou certificados.
- Não aplicar migrations, recriar containers ou apagar volumes sem autorização.
- Preferir os wrappers `setup.ps1` e `start.ps1` a comandos manuais.
- A API não aplica migrations no startup.
- Alterações de documentação devem manter os links relativos válidos.
