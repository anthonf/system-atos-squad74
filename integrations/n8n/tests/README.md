# Testes n8n

Os três testes de workflows verificam geração, contratos, grafo e Code nodes isoladamente, sem serviços:

```powershell
node --test integrations/n8n/tests/workflow.test.mjs integrations/n8n/tests/distribuicao-workflow.test.mjs integrations/n8n/tests/inatividade-workflow.test.mjs
```

`local-state.test.mjs` usa SQLite temporário; `authorization.test.ps1` usa estado simulado. Não foram incluídos na validação desta reorganização, restrita a geração/importação. Não executar todos os arquivos por descoberta indiscriminada: `engine-smoke.mjs`, os runners e os scripts de `homologacao/` exigem ambientes e autorizações próprios, podendo iniciar serviços, importar ou executar workflows.

Não há teste unitário isolado dos importadores neste conjunto. Sua sintaxe e preservação integral foram verificadas, sem importação real. Consulte [organização](../ORGANIZACAO.md) e [README](../README.md).
