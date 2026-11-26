# Etapa 7 — Homologação final (25/11/2026)

Relatório objetivo da homologação integrada SupportAtos (RF07/RF09 + encerramento por
inatividade). Execução real, com banco e dados isolados. Nenhum chamado real, credencial
existente ou workflow ativo foi tocado. Árvore Git mantida limpa (nenhum commit automático).

## 1. Método e estado inicial

- Diagnóstico somente leitura `setup.ps1 -CheckOnly` e `start.ps1 -CheckOnly`: **OK** (código 0),
  sem restore/instalação/banco/container/segredo/certificado alterados.
- Infraestrutura principal já saudável: `supportatos-n8n-n8n-1`, `supportatos-n8n-mailpit-1`,
  `supportatos-n8n-mailpit-web-1`, `supportatos-db` (PostgreSQL 17, `127.0.0.1:5434`).
- n8n principal: 2 workflows importados e **desativados** (`active=0`), 2 credenciais
  (Header Auth automação + SMTP Mailpit), **0 execuções** — conferido antes e depois.
- Política principal `InatividadeCliente`: `Habilitada=false`, `PrazoMinutos=4320` (72h), `Acao=Fechar`
  (appsettings.json) — inalterada.
- Testes usaram **banco isolado** dedicado (`127.0.0.1:15432/supportatos_rf09_hml`, container
  `supportatos-rf09-hml-postgres-hml-1`, volume próprio) e PostgreSQL efêmero em tmpfs (inatividade).
  O banco principal não recebeu migrations, fixtures ou automações nesta etapa.

## 2. Cenários executados e resultados

| # | Cenário | Resultado | Evidência |
|---|---------|-----------|-----------|
| 1 | Preparação/inicialização (setup/start) | **Parcial** — `-CheckOnly` OK; setup/start completos interativos **não** executados (protegem banco/credenciais principais) | saída CheckOnly (código 0) |
| 2 | Comunicação autenticada n8n↔backend | **Aprovado** — API Key exclusiva; chave ausente/inválida e JWT comum → 401; painel só por JWT | run-integration grupo 2 |
| 3 | Chamados sintéticos com prazos distintos | **Aprovado** — SA-HML-PROXIMO (2/4 min) e SA-HML-ESTOURADO (1/2 min) criados pelo domínio | fixtures do runner |
| 4 | Alertas preventivos e de estouro | **Aprovado** — 4 combinações (resposta/resolução × preventivo/estouro) | run-integration grupos 1 e 5 |
| 5 | Notificações no frontend | **Parcial** — API do painel (paginação, isolamento por usuário, leitura persistida, contador, independência do Email) exercida ponta a ponta; testes de componente React **não** reexecutados (node_modules ausente) | run-integration grupo 3 |
| 6 | Envio efetivo ao Mailpit | **Aprovado** — 18 mensagens capturadas, destinatários `@rf09.invalid`; outros domínios recusados | Mailpit `:18025` |
| 7 | Execução periódica dos dois workflows | **Parcial** — gatilhos (SLA 1 min / inatividade 15 min) e lógica validados por CLI/motor real; disparo agendado **não** exercido (ambos permanecem desativados por política) | testes estáticos + harness |
| 8 | Encerramento automático por inatividade | **Aprovado** — só a fixture vencida fechada; respondida, 71h e outro status preservados; auditoria única | validate-local inatividade |
| 9 | Ausência de alertas/encerramentos duplicados | **Aprovado** — reexecução idempotente (0 novos alertas/Emails); 401 interrompe; sem duplicar inatividade | run-integration grupo 4; inatividade |

### RF09 (SLA Email) — `run-integration.mjs` (motor n8n real + API real + PostgreSQL + Mailpit)
`passed=true`, **7/7 grupos**:
1. Proximidade/estouro de resposta e resolução persistidos; 6 Emails somente ao Mailpit.
2. Login JWT real; automação exclusiva por API Key; painel exclusivo por JWT.
3. Paginação, isolamento, leitura persistida e independência do Email.
4. Reexecução n8n/avaliação idempotente (nenhum novo Email/alerta).
5. Quatro combinações resposta/resolução × preventivo/estouro; 12 Emails confirmados.
6. Rejeição SMTP real no Mailpit, falha parcial, espera do backend e recuperação dos mesmos IDs.
7. Chamado resolvido: 4 Emails cancelados antes do SMTP; histórico do painel preservado.

### Inatividade — `validate-local.ps1` (API real Testing + motor n8n real + PostgreSQL efêmero)
- HTTPS confiável; chave ausente/inválida 401, portal 403, contrato inválido 400.
- Política desabilitada encerra sem ação; 3 páginas com lote=1 (inclusive página com 0 fechamentos);
  1 fechamento sintetico; reexecução sem duplicação; HTTP 401 interrompe.
- Apenas a fixture vencida fechada; resposta do cliente, prazo <72h e outro status preservados;
  auditoria única; prazo 72h (4320) confirmado na API.

## 3. Evidências reais (fora do Git)

- Pasta privada da execução RF09:
  `%LOCALAPPDATA%\SupportAtos\rf09-hml\run-etapa7-20261125150143\`
  - `integration-result.json` → `passed=true`, 7 provas.
  - `runner.out.log` → "11 migrations aplicadas"; `client.json`, `shared/ca.pem`, `shared/automation.json`.
- Backup do banco isolado anterior (antes do reset): `...\run-aa2149f62975465a809ce45b0c4ebc81\rf09_prev_backup.dump` (47 KB).
- Mailpit de captura: 18 mensagens, todas `@rf09.invalid` (agente/supervisor).
- Saídas dos testes estáticos: SLA 18/18, inatividade 9/9.

## 4. Problemas encontrados (defeitos de harness, não de produto)

1. **Contagem de migrations fixa (9) no harness RF09.** `HomologacaoRunner.cs` exigia exatamente
   9 migrations; o código atual tem **11** (a migration `20261124192148_ConfiguracaoAdministrativaSla`,
   do RF07/UC07a, foi mesclada depois do harness). O runner abortava antes de tocar o banco.
   - Correção proposta (mínima, só no harness): usar `migrations.Length` dinâmico em vez de `9`.
   - Nesta homologação a correção foi aplicada **temporariamente** para executar e depois **revertida**;
     a árvore ficou limpa. A correção definitiva deve ser versionada pelos mantenedores.
2. **`bridge.key` não é gerado por nenhum script.** `api-bridge`/`bridge-worker` exigem
   `shared/bridge.key`, mas nenhum passo o cria (foi feito manualmente na homologação anterior).
   Sem ele, o Docker cria um diretório no mount e o worker falha (EISDIR). A reprodução no
   RESULTADOS.md não documenta esse passo.
   - Correção proposta: gerar o segredo (ex.: 32 bytes hex) na preparação da pasta privada.

Observação: os defeitos acima são do **harness de homologação/teste**, não do produto (API, domínio,
migrations e workflows estão íntegros e passaram).

## 5. Situação final

- **RF07 (configuração administrativa de SLA):** migration `ConfiguracaoAdministrativaSla` presente e
  aplicada no banco principal (11 migrations). Não exercida funcionalmente nesta etapa (escopo RF09/inatividade).
- **RF09 (SLA Email):** **homologado** em ambiente isolado (7/7 grupos, `passed=true`), com ressalva de
  execução via CLI/motor real (não pelo agendador).
- **Encerramento por inatividade:** **homologado** em ambiente isolado (fechamento único, idempotente,
  prazo 72h). Política principal permanece `Habilitada=false`.

## 6. Pendências para considerar a integração homologada

1. Versionar as duas correções do harness (contagem dinâmica de migrations; geração de `bridge.key`).
2. Executar setup/start **completos** interativos em janela autorizada (aplicam migrations/bootstrap no
   banco principal) — não feito para preservar dados/credenciais.
3. Reexecutar os testes de componente React (`SlaNotifications.test.tsx`, `api.test.ts`) com `npm ci`.
4. Exercitar o **disparo agendado** real (publicar temporariamente cada gatilho em ambiente isolado) para
   cobrir o item "execução periódica" de ponta a ponta.
5. Inspeção visual do painel no navegador (prova UI→API→DB→n8n→Mailpit) — não realizada.
6. Garantia de entrega SMTP "exatamente uma vez" não existe (queda após aceitação e antes da confirmação
   pode duplicar na retomada); avaliar provedor com idempotência por `entregaId` se exigido.

## 7. Restauração do estado

- Contêineres isolados (`postgres-hml`, `mailpit`, `capture-access`, `api-bridge`) **parados** (Exited),
  volumes preservados; processos de runner/bridge encerrados; portas 17177/17178/17179/15432/18025/11025 livres.
- Serviços principais intactos e saudáveis (n8n, mailpit, mailpit-web, supportatos-db).
- n8n principal: 2 workflows desativados, 2 credenciais, **0 execuções** (inalterado).
- Política de inatividade principal inalterada (`Habilitada=false`, 4320 min).
- Árvore Git limpa; **nenhum commit** realizado.

---

# Etapa 7B — Ajustes finais e validação complementar (25/11/2026)

Complemento da Etapa 7. Foco: correções do harness, setup/start, testes do frontend,
prova de disparo periódico e (pendente) validação visual. Dados/credenciais/configurações
principais preservados; automações apenas em ambiente isolado; estado restaurado ao final.

## 7B.1 Correção da contagem de migrations (defeito do harness)
- `HomologacaoRunner.cs`: a contagem fixa `!= 9` foi substituída por **contagem dinâmica**
  (`expected = GetMigrations().Length`), preservando as validações: recusa de schema parcial
  (`applied != 0 && applied != expected`), banco não vazio antes de migrar, e reconferência do
  total aplicado após `MigrateAsync`. Agora aceita o schema atual (11 migrations) sem burlar
  nenhuma checagem. Build do runner: 0 erros/0 avisos. **Correção permanente mantida na árvore.**

## 7B.2 Preparação segura de `shared/bridge.key` (automatizada)
- Novo `integrations/n8n/homologacao/prepare-bridge-key.ps1`: gera segredo aleatório de 32 bytes
  (64 hex) com RNG criptográfico quando ausente, **sem exibir/versionar** o valor, idempotente,
  corrige `bridge.key` deixado como diretório por mount Docker e restringe a ACL ao usuário atual.
- Validado: gerou arquivo de 64 bytes (não diretório), valor não exposto. Uso documentado no cabeçalho.

## 7B.3 setup.ps1 e start.ps1
- `setup.ps1 -CheckOnly` e `start.ps1 -CheckOnly`: **OK** (código 0), sem alterações.
- `setup.ps1 -N8nOnly`: **OK** — idempotente; preservou `.env.local`/chave de criptografia,
  reutilizou containers (`--no-recreate`), conferiu credencial Header Auth e SMTP, preservou os
  2 workflows (mesmos IDs, `active=false`, `published=false`, `executionsCreated=0`), inatividade
  com intervalo 15 min. Nenhum SMTP/chamado executado.
- `start.ps1 -Service N8n`: **OK** — reutilizou containers, todos saudáveis, readiness 200.
- **Limitação:** `setup.ps1` completo (migrations/bootstrap no banco principal) e `start.ps1`
  padrão (abre janelas da API+frontend) são **interativos** e recusam I/O redirecionado
  (`IsInputRedirected`); não foram executados para preservar banco/credenciais reais. Comandos do
  operador: `.\setup.ps1` (confirmar `MIGRAR ...`) e `.\start.ps1`.

## 7B.4 Frontend — npm ci + testes SLA
- `npm ci` concluído (284 pacotes). `npx vitest run src/components/SlaNotifications.test.tsx
  src/api.test.ts`: **22/22 aprovados** (~59 s).

## 7B.5 Prova de disparo PERÓDICO real (ambiente isolado)
- n8n real (imagem 2.48.8) em container isolado, com os **workflows reais importados e ativos**
  (`active=1`), agendador real (`n8n start`), falando com a API isolada (HTTPS, CA própria) e
  Mailpit. **Sem** gatilho manual. Banco de execuções extraído (checkpoint limpo):
  - `rf09PeriodicSla` success em **18:35:38** e **18:36:38 UTC** → intervalo de **60 s** (SLA 1 min).
  - `rf09PeriodicIna` success em **18:35:38 UTC** → ~**15 min** após o início do agendador (18:20).
  - Mailpit recebeu **12 e-mails** automaticamente durante os disparos.
- Conclusão: o agendador do n8n dispara os dois workflows nos intervalos configurados, de forma real.

## 7B.6 Validação visual do frontend — PENDENTE (confirmação manual do Windows)
- A validação visual exige que o navegador confie na CA efêmera da API isolada
  (`CN=localhost`, self-signed, em `shared/ca.pem`). A instalação no repositório Raiz do Windows
  dispara um **consentimento manual** do Windows, que **não foi contornado** (nada foi instalado).
- **Certificado verificado (somente leitura):** Subject/Issuer `CN=localhost` (IsCA), thumbprint
  `7DF5FC49F99AEA841B521D50C78F8BFC7EFC1261`, SAN `localhost, host.docker.internal, 127.0.0.1`,
  validade 24–27/11/2026. É a CA **da homologação isolada do SupportAtos** (gerada por
  `HomologacaoRunner`), **distinta** do certificado dev .NET confiável (`5BBEE918…`) e sem relação
  com produção. Confirmado: **nada foi instalado** (thumbprint ausente do repositório Raiz).
- **Procedimento manual exato (se autorizado):** com a stack isolada no ar e a pasta privada da
  execução (`$run`), executar e **aceitar o diálogo do Windows**:
  `certutil -user -addstore -f Root "$run\shared\ca.pem"`
  Depois: `src/frontend/.env.local` com `VITE_API_URL=https://localhost:17177`, subir o Vite em
  `https://localhost:15173` (`npm run dev -- --port 15173`), logar `agente@rf09.invalid` e capturar
  o painel de notificações. Ao final, remover a CA (`certutil -user -delstore Root
  7DF5FC49F99AEA841B521D50C78F8BFC7EFC1261`) e o `.env.local`.
- **Não aprovado visualmente** nesta rodada (pende a confirmação acima). Comportamento do painel já
  coberto por 22 testes de componente + API E2E (Etapa 7).

## 7B.7 Estado restaurado e Git
- Runner/containers isolados parados; `periodic` removido; portas 17177/17179/15432/18025 livres;
  `.env.local` removido; **CA não instalada**.
- n8n principal intacto: 2 workflows desativados, 2 credenciais, **0 execuções**.
- Git: `HomologacaoRunner.cs` (correção permanente) + `prepare-bridge-key.ps1`, `periodic-n8n.mjs`,
  `RESULTADOS-ETAPA7.md` (novos, não versionados). **Nenhum commit.**

## 7B.8 Pendências restantes
1. Confirmação manual da CA (7B.6) para concluir a prova visual.
2. setup/start completos interativos em janela autorizada (7B.3).
3. Garantia SMTP "exatamente uma vez" (provedor com idempotência) — não resolvido (fora de escopo).

---

# Etapa 7C — Ajustes pontuais pós-revisão (25/11/2026)

Ajustes solicitados após revisão da integração. Sem alterar regras de negócio do SLA, endpoints,
banco principal ou dados existentes. Workflows principais **não** ativados. Nenhum commit.

## 7C.1 Inicialização com automação ativa (separada da pré-homologação)
- `Development.N8n.ps1`: nova `Get-ActiveAutomationAuthorization` (marcador gitignored
  `.supportatos-automation-active.local` com "AUTORIZADO" **ou** `SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION`
  em 1/true/sim/yes). `Assert-InatividadeDevelopmentDisabled` agora aceita `-Strict`; `setup`
  (preparo) permanece **estrito**; `start` (cotidiano) respeita a autorização.
- `Start-N8nDevelopmentInfrastructure`/`Show-N8nDevelopmentDiagnostics`: workflows ativos só são
  recusados **sem** autorização. Com autorização, emite AVISO e permite iniciar/reiniciar.
- `.gitignore`: marcador ignorado. **Verificado:** sem marcador → CheckOnly OK (padrão seguro);
  com marcador → AVISO de automação autorizada; marcador removido ao final.

## 7C.2 Mailpit — captura de usuários cadastrados
- `compose.local.yaml`: `MP_SMTP_ALLOWED_RECIPIENTS` vazio por padrão (qualquer domínio cadastrado),
  configurável por ambiente. Isolamento mantido por `MP_SMTP_RELAY_ALL=false`,
  `MP_SMTP_FORWARD_CONFIG=""` e rede interna `mail_capture`. `config --quiet` OK.

## 7C.3 Pré-requisitos .NET por modo
- `Development.Common.ps1`: novo `-SkipDotnet` e `Test-DotnetSdkBasic` (só SDK 10+).
  `setup -N8nOnly` exige SDK básico (dev-certs/keygen); `start -Service N8n` **não** exige .NET;
  setup completo/start da API exigem verificação completa.
- **Verificado:** `setup -N8nOnly -CheckOnly` OK ("runtimes/EF não exigidos"); `start -Service N8n
  -CheckOnly` OK ("Git, Docker... e Node.js"); `setup -CheckOnly` e `start -CheckOnly` completos OK.

## 7C.4 Correspondência do certificado
- `prepare-local.ps1`: após exportar, compara o thumbprint de `api-ca.pem` com o certificado .NET
  selecionado (API) e, se existir, com `supportatos-frontend.pem`.
- **Verificado:** "Certificado exportado confere com o da API (thumbprint 5BBEE918…)".

## 7C.5 `prepare-bridge-key.ps1`
- Valida formato (64 hex) do segredo existente (regenera se inválido) e **confere o retorno do
  `icacls`** (falha se ≠ 0).
- **Verificado:** gera 64 hex; preserva válido; regenera inválido; ACL aplicada.

## 7C.6 Limpeza do harness periódico
- `periodic-n8n.mjs`: remove `credentials.json` (plaintext) após importar e nos handlers de
  saída/SIGTERM/SIGINT; remove também `sla.json`/`ina.json`. `node --check` OK.

## 7C.7 Testes relevantes executados
- `node --test` SLA **18/18** e inatividade **9/9**.
- `setup.ps1 -CheckOnly`, `setup.ps1 -N8nOnly -CheckOnly`, `start.ps1 -CheckOnly`,
  `start.ps1 -Service N8n -CheckOnly`: todos exit 0.
- `prepare-local.ps1` (cert match) e `prepare-bridge-key.ps1` (gera/preserva/regenera): OK.
- Parse PowerShell de todos os scripts alterados e `node --check` do harness: OK.

## 7C.8 Arquivos alterados / novos
- Alterados: `scripts/Development.Common.ps1`, `integrations/n8n/Development.N8n.ps1`,
  `start.ps1`, `integrations/n8n/compose.local.yaml`, `integrations/n8n/prepare-local.ps1`,
  `.gitignore`, `integrations/n8n/FLUXO-OFICIAL.md`.
- Já da 7B: `HomologacaoRunner.cs` (correção permanente), `prepare-bridge-key.ps1`,
  `periodic-n8n.mjs`, `RESULTADOS-ETAPA7.md`.
- **Nenhum commit.** Estado dos serviços/credenciais/workflows principais preservado.

---

# Etapa 7D — Detecção de divergência Docker e homologação manual (25/11/2026)

## 7D.1 Problema identificado
- Após `setup.ps1`/`start.ps1`, o Mailpit continuou com `MP_SMTP_ALLOWED_RECIPIENTS` antigo
  porque o `--no-recreate` preservou o container com variáveis de ambiente desatualizadas.
  A recriação exclusiva do Mailpit resolveu; o workflow de SLA enviou corretamente o alerta de
  estouro do chamado **SA-444141261**, inclusive recuperando uma entrega antes rejeitada.

## 7D.2 Ajuste (detecção de divergência + recriação controlada)
- `Development.N8n.ps1`: novas `Get-N8nDesiredServices`, `Get-N8nServiceEnvDivergence` e
  `Get-N8nConfigDivergences` comparam a configuração desejada (Compose resolvido por
  `docker compose config`) com as variáveis dos containers existentes — **somente leitura**.
- `Start-N8nDevelopmentInfrastructure`:
  - **setup (`-Preparing`):** havendo divergência, lista as chaves e, em terminal interativo,
    pede confirmação; confirmado → `up -d --force-recreate --no-deps --wait` **apenas** dos
    serviços afetados (volumes, mensagens, workflows, credenciais e chaves preservados).
    Não interativo → avisa e **não** recria.
  - **start (cotidiano):** havendo divergência, **não recria** e orienta executar `setup.ps1`.
  - Sem divergência → `up --no-recreate` (evita recriações desnecessárias).
- `Show-N8nDevelopmentDiagnostics` (CheckOnly): reporta divergência como PENDENTE, **sem alterar
  nada** (estritamente somente leitura).
- O PostgreSQL **nunca** é recriado (está fora do Compose do n8n). Workflows e regras de
  negócio intactos.

## 7D.3 Validações executadas
- Parse do script e teste unitário da comparação: detecta `MP_SMTP_ALLOWED_RECIPIENTS`
  divergente; retorna vazio quando coincide.
- `setup.ps1 -CheckOnly` e `start.ps1 -Service N8n -CheckOnly`: exit 0 (sem divergência real).
- Divergência induzida (env): `start` recusa com orientação (exit 1, **sem recriar**);
  `setup -N8nOnly` não-interativo avisa, **não recria** (ID do container inalterado) e reporta
  pendência.
- `setup.ps1 -N8nOnly` sem divergência: exit 0 e **ID do mailpit inalterado** (sem recriação
  desnecessária).
- Testes estáticos: SLA **18/18**, inatividade **9/9**.

## 7D.4 Homologação manual registrada (sucesso)
- **setup/start completos:** executados com sucesso (preparo + inicialização; a divergência do
  Mailpit foi detectada e resolvida por recriação controlada).
- **Cadastro administrativo de SLA:** regra **Financeiro / Teste / Alta** (resposta 5 min,
  resolução 10 min) ativa e aplicada ao chamado.
- **Execução manual do workflow:** o workflow de SLA, executado manualmente, enviou o alerta de
  estouro do chamado **SA-444141261**.
- **Recuperação após falha SMTP:** a entrega anteriormente rejeitada foi recuperada e confirmada.
- **Recebimento no Mailpit:** o alerta foi recebido no Mailpit (captura local), com destinatário
  sintético.
- **Nenhum workflow ativado** de forma permanente; demais chamados e dados preservados.

---

# Etapa 7E — Correcao do ciclo de inicializacao/recuperacao (25/11/2026)

## Causas confirmadas
1. **Bloqueio circular:** `local-state.mjs` marcava `slaReady`/`inatividadeReady` como `false` quando
   o workflow estava publicado (`!active && !activeVersionId`); e `Start-N8nDevelopmentInfrastructure`
   tinha `$authorized = (-not $Preparing) -and ...`, anulando a autorizacao durante o `setup`. Alem
   disso, `import-local.mjs` (SLA e inatividade) recusava workflow existente publicado (`active===0`).
2. **`.env.local`:** `prepare-local.ps1` apenas orientava restaurar o backup quando havia volume sem o
   arquivo, sem tentar recuperar a chave do container.
3. **Diagnostico:** mensagens agregadas ("credenciais/workflows incompletos") sem distinguir cada item.

## Solucao implementada
- `local-state.mjs`: prontidao = existencia + integridade estrutural + referencias de credenciais,
  **independente do estado de publicacao**; `activeWorkflows` mantido para a protecao. Caminhos de
  banco/config ajustaveis por `N8N_STATE_DB_PATH`/`N8N_STATE_CONFIG_PATH` (testes com banco real).
- `Development.N8n.ps1`: `$authorized = Get-ActiveAutomationAuthorization` (reconhecida no setup e no
  start); `Recover-N8nSettings` decifra a credencial persistida com a chave do volume para recriar
  `local/auth/settings.json`; diagnostico reescrito com pendencias individuais, somente leitura.
- `import-local.mjs` (SLA) e `inatividade/import-local.mjs`: validacao de existente aceita publicado
  (preserva), importacao nova continua exigindo desativado.
- `prepare-local.ps1`: recupera `N8N_ENCRYPTION_KEY` do container e valida contra o volume; nunca gera
  nova chave com volume existente; interrompe se nao comprovar.

## Testes executados e resultados reais
- `node --test integrations/n8n/tests/local-state.test.mjs` (NOVO, logica real com SQLite real): **8/8**.
  Cobre: valido despublicado preparado; valido publicado preparado (active=1 e activeVersionId);
  ausente nao preparado; estruturalmente invalido nao preparado; credenciais ausentes; owner ausente;
  hash da chave.
- `node --test` SLA **18/18** e inatividade **9/9**.
- `setup.ps1 -CheckOnly` e `start.ps1 -Service N8n -CheckOnly`: exit 0.
- `start.ps1 -Service N8n` (SLA publicado + autorizacao): iniciou n8n saudavel, exit 0.
- `setup.ps1 -N8nOnly` em instalacao existente com SLA publicado e `local/` perdido: **exit 0** —
  recuperou `.env.local` (chave validada) e `settings.json` (decifrada), preservou o SLA publicado
  (active=1, sem reimportar/despublicar), verificou SMTP. `CheckOnly` exit 0 apos o setup.
- Recuperacao de `.env.local` validada isoladamente (chave recuperada == original, base url presente).

## Limitacoes / pendencias
- A recriacao interativa de containers (confirmar "S") depende de terminal interativo.
- A recuperacao de `settings.json` exige que a credencial de automacao ainda exista no volume (decifrável
  com a chave do volume); sem isso, restaure o backup.
- Testes de importacao com workflow publicado dependem de um container n8n real (validados via execucao
  real do `setup -N8nOnly` acima; a logica de aceitar publicado foi exercida nesse fluxo).

---

# Etapa 7F — Simplificacao do setup/start e autorizacao interativa (26/11/2026)

## Causas confirmadas
- A autorizacao de automacoes ativas exigia criacao manual do marcador ou variavel de ambiente; o
  `setup`/`start` bloqueavam sem solicitar confirmacao. Mensagens finais afirmavam genericamente
  "workflows desativados" e o `import-local.mjs` exportava `active:false/published:false` fixo,
  divergindo do estado real (workflow publicado).

## Correcoes implementadas (somente scripts de setup/start + docs)
- `Development.N8n.ps1`:
  - `Get-AutomationMarkerPath`, `Get-InatividadePolicyEnabled`, `Test-InteractiveHost`,
    `Request-ActiveAutomationAuthorization` (prompt S/N, cria marcador em "S", nunca trata vazio como
    autorizacao, nao interativo => bloqueio) e `Resolve-ActiveAutomationAuthorization` (reutiliza a
    logica existente; detecta automacao ativa e solicita confirmacao).
  - `Start-N8nDevelopmentInfrastructure` usa o resolvedor (prompt) em vez do bloqueio fixo;
    `Initialize-N8nDevelopment` removeu o `-Strict` antecipado; mensagem final reflete o estado real
    (ativos/publicados e politica).
  - `Assert-InatividadeDevelopmentDisabled` reescrita para usar `Get-InatividadePolicyEnabled`.
- `start.ps1`: usa `Resolve-ActiveAutomationAuthorization` (prompt) em vez de `Assert` fixo.
- `import-local.mjs` (SLA) e `inatividade/import-local.mjs`: saida passa a refletir o estado real
  (`active`/`published` do workflow existente), sem hardcode `false`.
- `prepare-local.ps1` e as correcoes da 7E (recuperacao .env.local/settings.json, preservacao de
  workflows) foram mantidas.
- Documentacao: `FLUXO-OFICIAL.md` e `README.md` atualizados (instalacao, cotidiano, recuperacao,
  confirmacao interativa, revogacao, execucao nao interativa).

## Testes executados (isolados, sem tocar servicos compartilhados)
- `integrations/n8n/tests/authorization.test.ps1` (NOVO, isolado, marcador em pasta temporaria,
  Read-Host/host/estado sobrescritos): **14/14 PASS** — sem autorizacao=false; variavel autoriza;
  marcador autoriza; S cria marcador/true; N=false/sem marcador; vazio=false/sem marcador; "sim"
  minusculo=true; nao interativo=false/sem marcador; resolve sem automacao=true; resolve com
  automacao+S=true+marcador; +N=false; politica habilitada+S=true; resolve nao interativo=false.
- `node --test integrations/n8n/tests/local-state.test.mjs`: **8/8**.
- `node --check` em `import-local.mjs` e `inatividade/import-local.mjs`: OK.
- Parse PowerShell de `Development.N8n.ps1`, `start.ps1` e do teste: OK.
- Marcador `.supportatos-automation-active.local` confirmado como ignorado pelo Git.

## Pendencias devido ao ambiente compartilhado
- Nao foram executados `setup.ps1`/`start.ps1` completos contra o ambiente compartilhado (outra IA
  trabalha no portal externo). A validacao ponta a ponta desses fluxos fica pendente; os testes
  isolados cobrem a logica de autorizacao e a logica real de `local-state.mjs`.