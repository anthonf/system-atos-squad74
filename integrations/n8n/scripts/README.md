# Scripts n8n

- `setup/build-*-workflow.mjs`: geração determinística; `--check` somente compara o JSON versionado.
- `importacao/import-*.mjs`: importadores executados no container pelos pontos de entrada PowerShell existentes. Recebem o workflow por stdin; não executar diretamente no host.
- `auth/n8n-credential.mjs`: configuração/verificação de credencial no contexto do container, chamada pelo fluxo oficial.

Os preparadores PowerShell permanecem em seus caminhos anteriores para preservar resolução do repositório e das pastas privadas. Procedimento operacional: [fluxo oficial](../FLUXO-OFICIAL.md). Movimentações e justificativas: [organização](../ORGANIZACAO.md).
