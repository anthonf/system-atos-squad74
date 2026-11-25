# n8n self-hosted local — infraestrutura (etapa 1)

Autenticacao local e validacao isolada da **etapa 2**: [auth/README.md](auth/README.md).
Importacao desativada do workflow na **etapa 3**: [IMPORTACAO-LOCAL.md](IMPORTACAO-LOCAL.md).
Captura SMTP com Mailpit na **etapa 4**: [SMTP-LOCAL.md](SMTP-LOCAL.md).

O Compose oficial `src/backend/docker-compose.yml` continua responsavel pelo PostgreSQL.
API .NET e React executam no host. `compose.local.yaml` adiciona o n8n como projeto
Docker complementar `supportatos-n8n`, sem recriar o banco, compartilhar seu volume ou
depender da rede de homologacao RF09. Nao combinar com os Composes de `homologacao/`.

- Imagem oficial fixada: `docker.n8n.io/n8nio/n8n:2.48.8`, patch ja utilizado nos ensaios RF09.
- Interface HTTP apenas em `127.0.0.1:5678`; nao publicar no roteador/rede externa.
- SQLite exclusivo do n8n no volume `supportatos-n8n_n8n_data`, em `/home/node/.n8n`.
  Nao utiliza nem modifica o PostgreSQL da aplicacao.
- `TZ` e `GENERIC_TIMEZONE`: `America/Maceio`; concorrencia de producao: uma execucao.
  O fuso explicito do workflow existente continua inalterado e prevalece sobre o da instancia.
- `N8N_ENCRYPTION_KEY`: aleatoria, persistida em `.env.local`, ignorado pelo Git.
  Guardar backup privado da chave junto ao backup do volume; nao trocar a chave ao reiniciar.
- A etapa 1 nao inclui importacao/publicacao de workflows, API Key ou SMTP.
  A credencial de automacao foi adicionada na etapa 2, documentada no link acima.

## Preparar e iniciar

Requisitos: Docker Desktop com containers Linux e Compose, PowerShell e HTTPS local .NET 10
ja preparado conforme o [README principal](../../README.md). Executar na raiz do repositorio:

```powershell
# Exporta somente o certificado publico .NET e cria .env.local se ainda nao existir.
./integrations/n8n/prepare-local.ps1
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml config --quiet
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml up -d --wait
```

Abrir [http://localhost:5678](http://localhost:5678) e criar a conta proprietaria local na
primeira visita. Nao ha usuario/senha padrao. `N8N_SECURE_COOKIE=false` permite somente
esta interface HTTP local; o acesso HTTPS a API continua com verificacao de certificado.

`.env.example` documenta as variaveis; sua chave vazia e intencional: o Compose recusa
inicializacao sem chave. Nao publicar `.env.local`, exports de credenciais, conteudo do
volume ou saida de `docker compose config` sem `--quiet` (pode conter o segredo interpolado).
O script pode ser repetido: preserva `.env.local` e atualiza apenas o certificado publico.
Se o certificado .NET for renovado, repetir a preparacao e recriar apenas o n8n.

## API no host e HTTPS

O endereco interno e `https://host.docker.internal:7099`: `localhost` dentro do container
e o proprio n8n. O mapeamento `host-gateway` explicita a rota para o host. No Docker Desktop
Windows validado, essa rota alcanca a API com binding `https://localhost:7099`.
Nao foi necessario alterar `start.ps1`, portas ou bindings da API.

`prepare-local.ps1` exige certificado valido em `Cert:\CurrentUser\My` com SAN
`host.docker.internal`. Exporta apenas sua parte publica para `local/api-ca.pem`, montada
somente para leitura. `NODE_EXTRA_CA_CERTS` adiciona essa confianca ao Node do n8n, mantendo
validacao da cadeia e hostname; nao usar `NODE_TLS_REJECT_UNAUTHORIZED=0` nem ignorar SSL.
Em outro sistema operacional, preparar uma CA/certificado equivalente e validar a rota
antes de usar: acesso a servicos loopback do host depende do Docker Desktop/plataforma.

`SUPPORTATOS_API_BASE_URL` e configuracao de infraestrutura usada pelo verificador; nao
substitui automaticamente o `apiBaseUrl` do workflow. A eventual configuracao desse campo
e das credenciais Header Auth pertence a uma etapa posterior. Nenhuma chave da API foi
copiada para o ambiente do n8n; o acesso a variaveis por nodes continua bloqueado.

Iniciar a API pelo procedimento existente (`./start.ps1 -Service Api`, com setup concluido).
Para validar a partir do proprio container, sem enviar credenciais nem executar SLA:

```powershell
Get-Content integrations/n8n/verify-local.mjs -Raw |
  docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml exec -T n8n node --input-type=module -
```

O verificador exige readiness do n8n `200`, `/health` da API `200` com TLS confiavel e
`POST /api/automacao/sla/avaliacoes` sem API Key `401` (rejeitado antes da acao).
Nao chama `/health/ready`, nao avalia SLA e nao testa banco, autenticacao com chave real,
SMTP ou execucao de workflow. Se houver recusa de conexao, conferir API iniciada e firewall;
se houver erro TLS, conferir certificado servido, SAN e arquivo publico montado.

## Operacao e persistencia

```powershell
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml ps
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml logs --tail 50 n8n
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml stop n8n
# Retoma com o mesmo volume e a mesma chave:
docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml up -d --wait
```

Nao executar `down -v`, remover o volume ou fazer limpeza global do Docker. Uma recriacao
do servico preserva `/home/node/.n8n`; backup/restauracao devem preservar volume e chave.

## Validacao executada em 25/11/2026

- Compose valido; ausencia de chave recusada; arquivos locais excluidos pelo Git.
- Container saudavel, interface/readiness `200`, porta publicada em `127.0.0.1:5678`.
- Fuso do container e da instancia `America/Maceio`; chave configurada e SQLite presente.
- Conectividade HTTPS do n8n para API real no Windows: `/health` `200`, TLS autorizado,
  automacao sem chave `401`. API estava parada; iniciada temporariamente com o binario
  Debug existente em ambiente `Testing`, que desativa o seeder. Encerrada apos os testes.
  Nenhuma migration, seed, operacao autenticada ou alteracao no banco foi executada.
- Recriacao exclusiva do n8n preservou arquivo sentinela no volume (removido apos conferir).
  Container PostgreSQL original permaneceu com mesmo ID, inicio e volume.
- Nenhum workflow importado/publicado; SMTP nao configurado. A conta proprietaria fica
  para a primeira visita do operador.

Referencias oficiais: [Docker e persistencia](https://docs.n8n.io/hosting/installation/docker/)
e [release 2.48.8](https://github.com/n8n-io/n8n/releases/tag/n8n%402.48.8).
