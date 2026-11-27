# Homologação local RF09 — preparação em 24/11/2026

Atualização após autorização: o banco descartável `127.0.0.1:15432/supportatos_rf09_hml`
foi criado com volume exclusivo e recebeu as nove migrations. As seções abaixo registram a
preparação anterior; o resultado da execução autorizada está em [RESULTADOS.md](RESULTADOS.md).

## Estado verificado e limite de execução

- Docker oficial: `supportatos-db`, PostgreSQL 17.11, saudável, projeto `backend`, volume
  `backend_supportatos-db-data`, publicação `127.0.0.1:5434 -> 5432`.
- Destino da API em Development: `127.0.0.1:5434/supportatos`, usuário `admin`; porta carregada de
  `.supportatos.local.env` e User Secrets classificados como Docker oficial, sem override divergente.
- Banco possui 20 chamados e seis migrations aplicadas, até `20261123222624_AdicionarEvidenciasApuracaoSla`.
- Pendentes: `20261124010930_AdicionarAlertasSla`, `20261124012458_PermitirCancelamentoEntregaSla`
  e `20261124013830_AdicionarLeituraNotificacaoSla`.
- Não foi localizada instância n8n disponível em Docker ou na porta local padrão. API 7099 e React 5173
  não estavam escutando na verificação. Processos Node de outras tarefas foram preservados.
- **Nenhuma migration aplicada, nenhum chamado existente alterado e nenhum workflow publicado.**
- Não foi encontrado hash de automação válido nas fontes locais padrão vistoriadas. Chaves JWT já
  existentes foram apenas verificadas por presença, sem exibir valores ou alterá-las. A homologação
  deverá usar credenciais próprias, sem copiar credenciais reais para o novo ambiente.

O SQL `rf09-review.sql` foi apenas gerado para revisão, das seis migrations existentes até RF09.
`schema-descartavel-review.sql` contém o schema completo para banco novo (seis anteriores + três RF09).
Nenhum desses arquivos é executado automaticamente. O startup da API continua sem `MigrateAsync`.

## Backup antes de qualquer aprovação

`backup-local.ps1` verifica container, projeto, volume, porta, banco/usuário e versão antes de usar
`pg_dump --format=custom`. Não inicia API, não altera configuração/segredos e não executa migrations.
O destino é `%LOCALAPPDATA%/SupportAtos/backups/rf09-<data>-<id>/`, fora do Git, com ACL exclusiva
para usuário atual e SYSTEM. A pasta recebe `supportatos.dump` e `manifest.json` com SHA-256 e histórico.
O arquivo temporário do container é removido somente pelo caminho próprio validado.

O backup desta preparação foi concluído, com 111 entradas legíveis por `pg_restore --list`.
Isso valida o archive, **não substitui um ensaio de restauração**, ainda pendente. O manifesto privado
contém o caminho e hash concretos; não copiar o dump para o checkout ou para relatórios públicos.
Se houver intervalo ou novas gravações antes de uma migration autorizada, atualizar backup e revalidar destino.

```powershell
# Leitura e backup; nao migra.
./integrations/n8n/homologacao/backup-local.ps1
```

## Captura SMTP preparada

Projeto Docker independente `supportatos-rf09-hml`, sem reutilizar recursos do Compose oficial.
`mailpit` aceita somente destinatários `@rf09.invalid`, um por mensagem. Relay/forward desabilitados;
`MP_SMTP_IGNORE_REJECTED_RECIPIENTS=false` garante rejeição explícita de outros domínios.
O serviço fica exclusivamente na rede `capture` com `internal: true`.

A porta 15678 publicada agora pertence somente ao proxy. A interface n8n só ficará disponível nessa
porta após iniciar explicitamente o perfil `n8n`; ele ainda não foi iniciado.

Neste Docker Desktop, publicar portas diretamente na rede interna não disponibilizou acesso no host.
`capture-access` resolve isso: é um proxy TCP de **três destinos fixos** (`mailpit:1025`, `mailpit:8025`,
`n8n:5678`), sem destino dinâmico, sem relay e sem acesso aos dados do PostgreSQL oficial. Somente o proxy
participa da rede de acesso. Mailpit/n8n permanecem sem saída externa. Publicações restritas a loopback:

| Recurso | Endereço local | Situação |
|---|---|---|
| Interface Mailpit | `http://127.0.0.1:18025` | Preparada e testada |
| SMTP de captura | `127.0.0.1:11025` | Preparado; teste sintético aceito e outro domínio recusado |
| UI n8n proposta | `http://127.0.0.1:15678` | Somente proxy; n8n não iniciado (perfil opt-in) |

```powershell
docker compose -f integrations/n8n/homologacao/compose.yaml config --quiet
docker compose -f integrations/n8n/homologacao/compose.yaml up -d mailpit capture-access
node integrations/n8n/homologacao/test-capture.mjs
```

O teste envia apenas uma mensagem sintética ao capturador e tenta `RCPT TO` de outro domínio `.invalid`,
sem encaminhamento. Mailpit mantém mensagens descartáveis em tmpfs. Não configurar SMTP externo,
relay, forwarding ou destinatários reais. Para parar somente a captura preparada, usar
`docker compose -f integrations/n8n/homologacao/compose.yaml stop mailpit capture-access`.
Não usar comandos globais de limpeza ou `down -v` sobre projetos existentes.

## Proposta n8n isolado — não iniciada

`compose.yaml` inclui perfil `n8n`, imagem 2.48.8, volume próprio `supportatos-rf09-hml_n8n_data`,
concorrência de produção um e workflow montado somente para leitura. Não contém API key, senha SMTP
ou automação de importação/publicação. A chave de criptografia é administrada pelo próprio n8n nesse volume.
Cookie sem Secure é exclusivo da UI HTTP em loopback desta homologação, não configuração de Production.

Após decidir o alvo de homologação, o operador pode iniciar o perfil e criar a conta local:

```powershell
docker compose -f integrations/n8n/homologacao/compose.yaml --profile n8n up -d
```

Importar o JSON existente sem publicar. Criar Header Auth `X-Api-Key` somente de homologação e selecionar
nos três nós HTTP; criar SMTP `host=mailpit`, `port=1025`, SSL/TLS desabilitado, STARTTLS desabilitado,
usuário/senha vazios, exclusivamente nesta rede isolada. Remetente/destinatários `@rf09.invalid`.
O TLS desabilitado é apenas da conexão ao capturador interno; não desabilitar verificação HTTPS da API.

**Conectividade ainda pendente:** `localhost` dentro do n8n não é o Windows. O workflow rejeita HTTP para
`host.docker.internal` ou nomes de serviço, e a rede interna não oferece saída livre. A integração real
exige, após aprovação do alvo, uma rota controlada para a API de homologação e HTTPS com hostname/CA
válidos e confiados no n8n (ou proxy loopback exclusivo da homologação). Não trocar a URL para Production,
abrir a rede indiscriminadamente ou ignorar certificados para contornar essa etapa. O Compose proposto
prepara UI/captura; não afirma que API e n8n já estão conectados.

## Banco descartável recomendado — requer confirmação antes de migrations

Para não notificar usuários reais nem misturar alertas sintéticos aos 20 chamados atuais, a recomendação
é um banco **novo e vazio**, sem restaurar o backup real: `supportatos_rf09_hml`, usuário `rf09_hml`,
porta `127.0.0.1:15432`, serviço `postgres-hml` e armazenamento tmpfs. O overlay
`compose.database.yaml` é somente uma proposta; não foi iniciado. A senha deverá ser aleatória, em arquivo
privado fora do Git, apontado por `RF09_HML_DB_PASSWORD_FILE`. Não criar usuários ou fixtures no banco oficial.

Depois da confirmação explícita: criar o banco isolado, conferir identidade, aplicar o schema completo
das nove migrations **apenas nele** e criar fixtures sintéticas. Usar API em processo separado, ambiente
`Testing`, conexão/JWT/API key/certificados próprios e portas próprias; `Development` restringe o destino
ao Docker oficial e não deve ser burlado. Nenhum override permanente do ambiente/segredos existente.
Não iniciar o seeder de Development nem registrar dados de homologação no container `supportatos-db`.

## Roteiro com chamados novos, sem envelhecer dados existentes

No banco descartável, preparar somente agentes, supervisor e admin com e-mails `@rf09.invalid`, além
de duas categorias SLA de teste. Criar dois chamados novos pela API para que `HistoricoSlaCompleto`,
interação inicial e prazos sejam definidos pelo domínio; atribuir ao agente sintético. Não editar
`CriadoEm`, prazos, interações ou auditoria dos chamados atuais para simular atraso.

| Chamado sintético | Resposta / resolução | Avaliação manual esperada |
|---|---|---|
| RF09-HML-PROXIMO | 2 / 4 minutos | Aos ~98 s da criação: preventivo de resposta |
| RF09-HML-ESTOURADO | 1 / 2 minutos | Aos ~98 s: estouro de resposta |

Criar os dois próximos no tempo e executar a avaliação dentro de 96–120 s do primeiro, usando os horários
reais devolvidos pela API; aos ~194 s, repetir para proximidade de resolução do primeiro e estouro de
resolução do segundo. São expectativas do `CalculadorSla` existente, não regras novas no workflow.
Não responder publicamente ou resolver os chamados antes das primeiras verificações. Alternativa
determinística: os testes existentes injetam relógio em TestServer, mas aplicam migrations em banco novo
e, por isso, também aguardam esta confirmação antes de serem reexecutados nesta preparação.

1. JWT agente/supervisor/admin: conferir listagem e contador próprios no painel; cliente deve ser negado.
2. Executar manualmente o workflow contra a API de homologação e Mailpit, mantendo o gatilho despublicado.
3. Repetir avaliação: não duplicar alerta por chamado/dimensão/nível nem entrega por destinatário/canal.
4. Conferir assunto, prazo, link e ausência de notas nas capturas; verificar `Sucesso` somente em Email.
5. Marcar painel como lido e conferir `lida_em`, sem alterar status/tentativas/resultado de Email.
6. Ensaiar falha controlada com outra captura local que rejeite RCPT (o smoke existente já faz isso),
   confirmar Falha e conferir retry do backend. Não usar SMTP real para provocar erro.
7. Ensaiar interrupção antes da confirmação e retomada após reserva expirar. SMTP pode duplicar mensagens
   aceitas antes de uma queda; não prometer exatamente uma entrega. Não reenviar diretamente de nó antigo.
8. Resolver, fechar/reabrir e conferir histórico preservado, sem novas cobranças de dimensão concluída.

## Verificações sem migrations

```powershell
node integrations/n8n/scripts/setup/build-sla-workflow.mjs --check
node --test integrations/n8n/tests/workflow.test.mjs
Push-Location src/frontend
try { npx vitest run src/components/SlaNotifications.test.tsx src/api.test.ts --maxWorkers=2 }
finally { Pop-Location }
```

O contrato estático cobre rotas, nomes de propriedades, canal e limites reais; os testes React usam API
simulada. Não substituem a prova UI → API → PostgreSQL → n8n → Mailpit, que depende de schema autorizado,
identidade/credenciais sintéticas e conectividade TLS. Não rodar agora as suites QA ou o setup completo:
eles aplicam migrations/fixtures. O backup não é autorização para executar migrations.

Referências: [workflow e recuperação](../README.md),
[opções de captura/restrição do Mailpit](https://mailpit.axllent.org/docs/configuration/runtime-options/).
