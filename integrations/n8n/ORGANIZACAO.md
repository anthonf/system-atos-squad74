# Organização n8n — mapa e compatibilidade

Os caminhos desta tabela são relativos a `integrations/n8n/`. Os três JSONs, os importadores e o configurador de credencial foram movidos sem alteração de conteúdo. Os geradores e testes receberam apenas ajustes de caminhos. Nenhum arquivo foi excluído sem realocação.

| Caminho anterior | Caminho atual |
|---|---|
| `supportatos-sla-email.workflow.json` | [workflows/sla/supportatos-sla-email.workflow.json](workflows/sla/supportatos-sla-email.workflow.json) |
| `distribuicao/supportatos-distribuicao.workflow.json` | [workflows/distribuicao/supportatos-distribuicao.workflow.json](workflows/distribuicao/supportatos-distribuicao.workflow.json) |
| `inatividade/supportatos-inatividade-cliente.workflow.json` | [workflows/inatividade/supportatos-inatividade-cliente.workflow.json](workflows/inatividade/supportatos-inatividade-cliente.workflow.json) |
| `build-workflow.mjs` | [scripts/setup/build-sla-workflow.mjs](scripts/setup/build-sla-workflow.mjs) |
| `distribuicao/build-workflow.mjs` | [scripts/setup/build-distribuicao-workflow.mjs](scripts/setup/build-distribuicao-workflow.mjs) |
| `inatividade/build-workflow.mjs` | [scripts/setup/build-inatividade-workflow.mjs](scripts/setup/build-inatividade-workflow.mjs) |
| `import-local.mjs` | [scripts/importacao/import-sla.mjs](scripts/importacao/import-sla.mjs) |
| `distribuicao/import-local.mjs` | [scripts/importacao/import-distribuicao.mjs](scripts/importacao/import-distribuicao.mjs) |
| `inatividade/import-local.mjs` | [scripts/importacao/import-inatividade.mjs](scripts/importacao/import-inatividade.mjs) |
| `auth/n8n-credential.mjs` | [scripts/auth/n8n-credential.mjs](scripts/auth/n8n-credential.mjs) |
| `distribuicao/workflow.test.mjs` | [tests/distribuicao-workflow.test.mjs](tests/distribuicao-workflow.test.mjs) |
| `inatividade/workflow.test.mjs` | [tests/inatividade-workflow.test.mjs](tests/inatividade-workflow.test.mjs) |

## Caminhos operacionais preservados

`Development.N8n.ps1`, `prepare-local.ps1`, `import-local.ps1`, `auth/prepare.ps1`, os preparadores/importadores PowerShell em `distribuicao/` e `inatividade/`, runners, `local-state.mjs`, `verify-local.mjs` e `mailpit-web.mjs` permanecem nos caminhos anteriores. São usados por setup/start, resolução via `$PSScriptRoot`, pastas privadas, ensaios ou montagens Docker. Movê-los exigiria alterações adicionais sem benefício operacional nesta etapa.

Todos os Composes permanecem no mesmo lugar. A única alteração de Compose é a origem da montagem do JSON SLA em `homologacao/compose.yaml`; o destino no container continua `/workflows/supportatos-sla-email.workflow.json`. Os consumidores que montam a árvore inteira tiveram somente seus caminhos de leitura ajustados. Não houve execução de Compose.

`setup.ps1`, `start.ps1`, `.env.local`, `local/`, projetos dos runners, IDs, nomes, endpoints, gatilhos e configurações de credenciais não foram alterados. A integração PowerShell recebeu somente o caminho do configurador de credencial. As validações idempotentes, recusas por divergência, preservação de publicação e autorização de automações ativas continuam nas mesmas implementações.

## Duplicação, temporários e histórico

A comparação de conteúdo encontrou dois `.gitignore` idênticos, em `auth/` e `inatividade/`; ambos foram mantidos porque protegem diretórios distintos. Não foram encontradas cópias idênticas de scripts ou workflows que justifiquem exclusão. Os três geradores e importadores têm responsabilidades e contratos distintos; semelhança de estrutura não justifica unificação. Os múltiplos Composes atendem infraestrutura local, autenticação e ensaios distintos, e não foram tratados como cópias descartáveis.

Arquivos temporários dos importadores continuam sendo criados e removidos pelos próprios mecanismos existentes; não são fontes de workflow. Dados locais ignorados pelo Git não foram limpos nem inspecionados como conteúdo público. A revisão está restrita aos arquivos versionados e aos arquivos públicos realocados.

Os resultados de homologação são evidências históricas e continuam intactos, inclusive referências da época. `IMPORTACAO-LOCAL.md` recebeu um aviso para o procedimento vigente; seu relato original foi preservado. A rotina atual está centralizada em [FLUXO-OFICIAL.md](FLUXO-OFICIAL.md), com detalhes específicos nos guias de infraestrutura, SMTP e de cada automação.

## Validação e limites

A reorganização exige somente conferência estática dos caminhos, parse dos JSONs, checagem sintática e testes locais existentes de geração. Ensaios no motor, importação real, publicação, containers e serviços não fazem parte desta validação. A compatibilidade de execução real permanece dependente de uma futura homologação autorizada; comandos externos que usem os caminhos antigos dos arquivos movidos precisam seguir este mapa.

Resultado desta revisão: três verificações de gerador `--check` aprovadas, 29 testes de geração/contrato aprovados, três JSONs parseados e conteúdo dos JSONs/importadores/configurador conferido com o Git (normalizando apenas CRLF). Sintaxe JavaScript e PowerShell e links relativos Markdown aprovados; `git diff --check` sem erros.

A varredura estática identificou um fallback de caminho preexistente no teste SLA (`../../../../src/...`): ele não existe neste layout, mas o primeiro caminho (`../../../src/...`) resolve o controller e os testes passam. O fallback não foi alterado por não decorrer desta reorganização. Referências operacionais aos arquivos movidos foram atualizadas, incluindo montagens de homologação, wrappers e runner de inatividade. A execução real dos importadores não foi validada.

A conferência dos 32 caminhos literais operacionais encontrou apenas referências ao arquivo privado `local/auth/settings.json` ausente neste checkout. Esse arquivo é preparado pelo fluxo autorizado existente, permanece ignorado pelo Git e não foi criado nesta revisão. A ausência não decorre da realocação.
