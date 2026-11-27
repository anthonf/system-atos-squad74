# Etapa 4 — captura SMTP local com Mailpit

Concluida em 25/11/2026. O Mailpit recebe emails de teste e os guarda localmente;
nao entrega mensagens na internet. O workflow `supportatosSlaEmailLocal` continua
**desativado e sem versao publicada**, aguardando homologacao especifica.

## Inicializacao e configuracao

Com as etapas anteriores preparadas, executar na raiz do repositorio:

```powershell
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml config --quiet
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml up -d --wait
./integrations/n8n/import-local.ps1 -Mailpit
```

| Recurso | Configuracao |
|---|---|
| Imagem de captura fixada | `axllent/mailpit:v1.27.4` |
| Interface web | [http://localhost:8025](http://localhost:8025), apenas `127.0.0.1` |
| SMTP para o n8n | `mailpit:1025`, somente rede Docker |
| Credencial n8n | `SupportAtos local - Mailpit SMTP`, tipo `smtp` |
| ID fixo da credencial | `supportatosMailpitSmtp` |
| Usuario/senha | Vazios; servidor de captura sem autenticacao |
| SSL/TLS SMTP | Desabilitado; `disableStartTls=true`, exclusivo da rede local de captura |
| Remetente de teste | `suporte@supportatos.invalid` |
| Destinatarios aceitos | Somente enderecos terminados em `@supportatos.invalid` |
| Persistencia | Volume `supportatos-n8n_mailpit_data`, banco `/data/mailpit.db` |

A credencial SMTP pertence ao mesmo projeto da credencial Header Auth. O importador
vincula essa referencia somente ao no `Enviar SMTP` e altera somente o remetente no
no `Configurar`. As tres referencias HTTP, URLs HTTPS, codigo, grafo, paginacao,
reservas, retries, limites, timezone e demais settings sao comparados com a fonte.
O JSON original versionado nao foi alterado.

A comunicacao HTTPS com a API continua usando a CA local e verificando hostname;
nenhuma validacao TLS global foi desabilitada. SMTP sem TLS e especifico do Mailpit
isolado, sem senha; nao e configuracao para um provedor de email externo.

## Garantias de captura local

O Mailpit participa **apenas** da rede `mail_capture`, com `internal: true`, sem rota
padrao para fora. Relay e forwarding ficam sem configuracao e relay automatico e
desabilitado. A verificacao automatica de versao tambem fica desabilitada.
Destinatarios fora do dominio sintetico sao rejeitados no SMTP; cada mensagem aceita
tem no maximo um destinatario. Nao ha publicacao da porta 1025 no host.

O Docker Desktop deste ambiente requer uma ponte para expor a UI de um servico em
rede interna. `mailpit-web` usa a imagem n8n ja fixada/cacheada para executar uma ponte
TCP de **destino unico `mailpit:8025`**, publicada em `127.0.0.1:8025`. Nao e um relay
SMTP ou proxy de destinos arbitrarios. O n8n mantem sua rede anterior para HTTPS com
o backend e recebe acesso adicional a rede de captura.

Nenhum volume existente foi removido ou renomeado. O armazenamento do n8n, sua chave
de criptografia e a credencial da API foram preservados. A retencao automatica por
quantidade de mensagens do Mailpit foi desabilitada (`MP_MAX_MESSAGES=0`); acompanhar
o espaco em disco e remover mensagens somente por decisao do operador.

## Teste SMTP isolado

Para enviar **uma nova mensagem sintetica**, sem iniciar API, consultar chamados ou
executar o workflow de SLA:

```powershell
./integrations/n8n/import-local.ps1 -Mailpit -TestSmtp
```

O teste recupera somente a credencial SMTP do n8n para uma pasta temporaria em memoria,
confere o destino fixo e usa o Nodemailer instalado no proprio n8n. Envia uma mensagem
de infraestrutura de `suporte@supportatos.invalid` para `verificacao@supportatos.invalid`.
Depois tenta um destinatario `fora@outro.invalid`, que deve ser recusado, e verifica
pela API local do Mailpit que somente a mensagem permitida foi capturada. Nao modifica
nem le dados do banco da aplicacao. Arquivos temporarios sao removidos em `finally`.

Para ver a mensagem, abrir a interface do Mailpit e selecionar o assunto
**SupportAtos teste SMTP isolado ...**. Isso comprova captura SMTP e uso da credencial;
nao equivale a uma homologacao ponta a ponta do workflow de SLA.

## Repeticao e operacao

Repetir `up -d --wait` e `import-local.ps1 -Mailpit` preserva os mesmos servicos,
volumes, workflow e IDs de credenciais. O cadastro existente e conferido, sem ser
substituido; workflow identico nao e reimportado. A transicao da etapa 3 e permitida
somente quando o workflow ainda coincide com a copia importada e desativada. Edicoes
inesperadas ou workflow publicado continuam sendo recusados.

Apos esta etapa, usar **`-Mailpit`** para conferir/repetir a configuracao completa;
o modo sem essa opcao ainda exige o estado anterior sem SMTP e nao desfaz esta etapa.
`-TestSmtp` e explicito: cada chamada envia uma mensagem de teste adicional, sem criar
outro workflow ou credencial. A configuracao normal nao envia mensagens.

```powershell
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml ps
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml logs --tail 30 mailpit mailpit-web
# Parar somente a captura, preservando mensagens:
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml stop mailpit-web mailpit
```

Nao executar `down -v` ou limpeza global do Docker. Nao publicar o workflow nem
executa-lo manualmente antes da homologacao. As fixtures de homologacao deverao usar
destinatarios `@supportatos.invalid`; enderecos de usuarios reais serao recusados.

## Resultados desta execucao

- n8n, Mailpit e ponte web saudaveis; interface `localhost:8025` retornou HTTP `200`.
- SMTP aceitou uma mensagem sintetica e rejeitou outro dominio. Caixa ficou com uma
  mensagem, preservada depois da recriacao exclusiva do Mailpit.
- Rede de captura interna confirmada; Mailpit sem rota padrao e sem portas publicadas
  no host. Relay/forwarding nao configurados.
- Repeticao: um workflow, duas credenciais (API e SMTP), IDs preservados, zero execucoes.
  Workflow desativado, sem versao publicada; credencial Header Auth intacta.
- Estrutura do workflow e vinculos conferidos; **18/18 testes existentes aprovados**.
  Check do gerador, sintaxe Node/PowerShell e `git diff --check` aprovados.
- PostgreSQL principal manteve o mesmo container, inicio e volume. Backend, frontend,
  JSON original, `setup.ps1` e `start.ps1` nao foram alterados.

Nao ha acao manual pendente nesta etapa. A mensagem pode ser consultada na interface;
o workflow permanece desativado para a futura homologacao. Nenhuma automacao de
inatividade foi configurada.

Referencias oficiais: [SMTP do Mailpit](https://mailpit.axllent.org/docs/configuration/smtp/)
e [opcoes de configuracao](https://mailpit.axllent.org/docs/configuration/runtime-options/).
