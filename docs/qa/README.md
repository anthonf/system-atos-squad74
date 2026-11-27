# QA e evidências de teste

Índice das suítes e dos relatórios de qualidade. Os arquivos permanecem nos diretórios originais para preservar as evidências e os caminhos usados pelos scripts.

> **Natureza dos relatórios.** Cada relatório registra a revisão, a data e o ambiente em que foi executado. Resultados antigos não descrevem necessariamente o estado atual do código. Consulte a data e o commit indicados antes de usar um resultado como conclusão.

## Suítes automatizadas

| Suíte | Local | Escopo |
|---|---|---|
| QA RF01/RF10 e autenticação | [src/backend/tests/SupportAtos.Qa.Tests/README.md](../../src/backend/tests/SupportAtos.Qa.Tests/README.md) | xUnit + PostgreSQL 17 descartável; 18 cenários de API key, identidade e upsert |
| Testes de aplicação | `src/backend/tests/SupportAtos.Application.Tests` | domínio, casos de uso e cálculos de SLA |
| Testes de integração | `src/backend/tests/SupportAtos.Integration.Tests` | API real, autenticação, bootstrap e configuração |
| E2E Playwright | [tests/e2e/README.md](../../tests/e2e/README.md) | ciclo abrir → atribuir → responder → fechar no navegador |
| Frontend | `src/frontend` (`npm test`) | componentes, hooks, cliente HTTP e i18n |

## Relatórios

| Relatório | Data | Resultado registrado |
|---|---|---|
| [QA RF01/RF10 — Termo v3](../../tests/qa-v3-rf01-rf10-20261103/RELATORIO.md) | 03/11/2026 | 14 aprovados, 24 reprovados, 2 não verificados na revisão `97baa8c` |
| [Não conformidades RF01/RF10](../../tests/qa-v3-rf01-rf10-20261103/NAO_CONFORMIDADES.md) | 03/11/2026 | detalhamento das falhas |
| [Matriz de testes](../../tests/qa-v3-rf01-rf10-20261103/MATRIZ_TESTES.md) | 03/11/2026 | rastreabilidade cenário × requisito |
| [Contrato HTTP](../../tests/qa-v3-rf01-rf10-20261103/CONTRATO_HTTP.md) | 03/11/2026 | payloads e respostas exercitados |
| [Título obrigatório — issue #74](../../tests/qa-titulo-obrigatorio-74/RELATORIO.md) | 03/11/2026 | reprovado na época: API aceitava chamado sem título |
| [SLA e webhooks — resumo](../../src/backend/tests/SupportAtos.Qa.Tests/RELATORIO-RESUMIDO-SLA-RF06.md) | 12/11/2026 | 10 testes de integração aprovados |
| [Rastreabilidade contratual do SLA](../../src/backend/tests/SupportAtos.Qa.Tests/RELATORIO-RASTREABILIDADE-SLA.md) | 12/11/2026 | 2 aprovados, 3 falhas de preservação de histórico |

### Observações sobre resultados históricos

- O relatório de **título obrigatório** registra o comportamento anterior à correção. O código atual exige título no frontend e no backend; consulte [README do frontend](../../src/frontend/README.md#título-obrigatório) e [README do backend](../../src/backend/README.md).
- O relatório **RF01/RF10** apontou ausência de validação de API key e de upsert na revisão `97baa8c`. A autenticação por API key e o provisionamento foram implementados depois; consulte [Autenticação](../api/autenticacao.md).
- O relatório de **rastreabilidade do SLA** registra falhas de preservação de histórico na revisão testada. Elas não foram mascaradas nem tiveram expectativas ajustadas para aprovação.

## Como executar

```powershell
# QA com PostgreSQL descartável
.\src\backend\tests\SupportAtos.Qa.Tests\run-qa.ps1

# Grupos específicos
.\src\backend\tests\SupportAtos.Qa.Tests\run-qa.ps1 -Group AUTH
.\src\backend\tests\SupportAtos.Qa.Tests\run-qa.ps1 -Group RF01
.\src\backend\tests\SupportAtos.Qa.Tests\run-qa.ps1 -Group RF10

# Testes sem banco
dotnet test src/backend/tests/SupportAtos.Application.Tests
dotnet test src/backend/tests/SupportAtos.Integration.Tests --filter FullyQualifiedName~DesignTimeConfigurationTests

# Frontend
cd src/frontend
npm test
npm run typecheck

# E2E
cd tests/e2e
npm ci
npx playwright install chromium
npm run test:e2e:local
```

A suíte QA não reutiliza banco de desenvolvimento e recusa variáveis de conexão externas. A suíte de integração grava dados e exige banco descartável explícito.

## Referências

- [Desenvolvimento](../desenvolvimento/README.md)
- [Funcionalidades](../funcionalidades/README.md)
- [README do backend](../../src/backend/README.md)
- [README do frontend](../../src/frontend/README.md)
