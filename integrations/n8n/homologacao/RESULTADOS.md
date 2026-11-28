# Homologação local RF09 — 24/11/2026

Banco autorizado: `127.0.0.1:15432/supportatos_rf09_hml`, usuário `rf09_hml`, container
`supportatos-rf09-hml-postgres-hml-1`, volume `supportatos-rf09-hml_rf09_pg_data`.
Identidade PostgreSQL, publicação loopback, volume exclusivo e schema vazio conferidos antes
de aplicar exatamente as nove migrations. O banco principal `127.0.0.1:5434/supportatos`
permaneceu com seis migrations; chamados, interações, usuários e auditoria foram comparados
por contagens e hashes. Backup anterior preservado fora do checkout.

O executável `runner/` hospeda a API real em Testing com Kestrel/TLS, relógio injetado,
RSA/API Key/senhas sintéticas e conexão fixa ao banco autorizado. Não executa o seeder da API,
não altera chamados reais nem adiciona endpoints ao produto. Fixtures são entidades do domínio,
com histórico completo e uma nota sentinela que não deve sair nos payloads. Reiniciar não
recria fixtures nem faz reset. O controle do harness é separado, autenticado e restrito a loopback.

O n8n 2.48.8 importa uma cópia do workflow com `active=false` e executa exclusivamente por CLI.
Credenciais temporárias ficam no tmpfs do container removido após cada execução. A API Key
não entra no workflow versionado. O n8n só participa da rede interna de captura. A ponte
reversa de rotas fixas mantém a API no loopback do Windows e verifica a CA exclusiva, sem
desabilitar TLS ou alterar trust store. `compose.manual.yaml` cria somente a ponte e runners
novos; não recria Mailpit, proxy ou banco existentes.

Comprovado nesta execução:

- Proximidade/estouro de resposta e resolução usando o motor oficial; persistência PostgreSQL.
- JWT por login real; API Key exclusiva de automação; credencial inválida e JWT comum rejeitados na automação.
- API do painel com paginação, isolamento por usuário, contador e leitura persistida;
  ler Painel não altera Email. Admin sem entregas próprias recebe lista vazia.
- SMTP real somente ao Mailpit, com destinatários `@rf09.invalid`; outros domínios são rejeitados.
- Reexecução da avaliação e do workflow sem novos alertas ou envios.
- HTTP 503 injetado após SMTP: retry somente da confirmação do mesmo item, sem repetir SMTP.
- JSON do workflow reproduzível; 18 testes estáticos/Code aprovados.
- 22 testes React/API aprovados (`SlaNotifications.test.tsx` e `api.test.ts`).

Recuperação SMTP aprovada: três falhas individuais preservaram os IDs, respeitaram a espera
do backend e terminaram em `Enviada` na segunda tentativa, sem interromper os três envios
ao supervisor. Resolução antes da reserva cancelou quatro Emails, sem SMTP, preservando
as notificações históricas. O relatório privado `integration-result.json` terminou com
`passed=true` e sete grupos de verificações aprovados. Durante o ensaio foi corrigida uma expectativa do harness:
avançar o relógio também vence a resolução do primeiro chamado, gerando um terceiro alerta
legítimo. Não foi necessário mudar o motor ou o workflow.

Não foi executada nesta rodada a inspeção visual do React em navegador nem reexecutada a
suite completa de concorrência/expiração e regressões AUD/RF06/RF07. Os testes de componentes
e a API real do painel foram executados; isso não equivale a uma prova visual ponta a ponta.
SMTP não oferece exatamente uma entrega: queda após aceitação e antes da confirmação pode
produzir duplicação na retomada. Nenhum workflow foi ativado permanentemente ou e-mail real enviado.

Credenciais e evidências ficam na pasta privada indicada por
`%LOCALAPPDATA%/SupportAtos/rf09-hml/current-run.txt`; não copiar seu conteúdo para Git ou logs.
O banco/volume de homologação ficam preservados para revisão. Não executar `down -v` ou resets.
O harness não é um serviço de Production nem deve ficar exposto.

Reprodução manual (raiz do checkout, usando somente a pasta privada desta homologação):

```powershell
$rf09Run = Get-Content "$env:LOCALAPPDATA/SupportAtos/rf09-hml/current-run.txt"
dotnet run --project integrations/n8n/homologacao/runner/SupportAtos.Rf09.Hml.csproj -- --isolated-approved $rf09Run
# Em terminais separados, para uma nova execução manual após revisar o estado atual:
$env:RF09_HML_SHARED = Join-Path $rf09Run 'shared'
docker compose -f integrations/n8n/homologacao/compose.manual.yaml up -d --no-deps api-bridge
node integrations/n8n/homologacao/bridge-worker.mjs $rf09Run
docker compose -f integrations/n8n/homologacao/compose.manual.yaml --profile manual run --rm --no-deps runner
```

`run-integration.mjs` é um ensaio sequencial com estado inicial conhecido; não deve ser
reexecutado sobre fixtures já consumidas. `--resume-recovery` existe apenas para a interrupção
documentada após a rejeição SMTP, antes de restaurar o destinatário sintético. Não faz reset.
