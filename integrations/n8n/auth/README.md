# Etapa 2 — API Key local e validacao isolada

Concluida em 25/11/2026. A conta proprietaria do n8n ja estava configurada. A credencial
**SupportAtos local - automacao n8n**, tipo `httpHeaderAuth`, pertence ao projeto pessoal
desse proprietario e envia o header `X-Api-Key`. Nenhum workflow foi importado ou criado;
nenhum SMTP foi configurado ou acionado.

## Mecanismo existente e configuracao aplicada

- O comando da API `--generate-api-key --escopo automacao` gera 32 bytes aleatorios e
  informa a chave em base64url. O script captura essa saida em memoria, sem exibi-la.
- `ApiKeySettings` recebe hashes SHA-256 em `ApiKeys:Automacao:PrimaryHash` e `SecondaryHash`.
  `ApiKeyAuthenticationHandler` compara hashes em tempo constante; a policy `Automacao`
  exige o claim de escopo `automacao`. Uma chave de portal autentica, mas recebe `403`.
- `prepare.ps1` gerou uma chave exclusiva para o n8n e configurou apenas seu hash em
  `ApiKeys:Automacao:PrimaryHash` nos **User Secrets locais da API**. As configuracoes
  anteriores foram preservadas e uma copia privada foi mantida antes da alteracao.
  Em futuras maquinas, o script usa SecondaryHash caso PrimaryHash ja esteja ocupado;
  recusa substituir duas chaves existentes. Reiniciar uma API Development ja aberta
  apos configurar o hash para garantir a carga da nova configuracao.
- A chave original e o ID da credencial ficam em `../local/auth/settings.json`, com ACL
  exclusiva do usuario Windows atual e SYSTEM. Essa pasta e ignorada pelo Git, incluindo
  senha do PostgreSQL sintetico e copia dos User Secrets. Nao copiar esses arquivos para
  tickets, logs, chat ou commits; manter backup privado para recuperacao.
- No n8n, a importacao usa apenas a CLI oficial **de credenciais**, explicitamente no
  projeto do proprietario. O SQLite armazena a credencial criptografada com a chave da
  etapa 1. Segredos entram no container por stdin, nunca por argumentos de processo.
  Arquivos temporarios de importacao/exportacao ficam em diretorio `0700` em `/dev/shm`
  (memoria), sao usados sem propagar a saida da CLI e removidos em `finally`.

O verificador exporta somente essa credencial para memoria temporaria e usa seu header
em HTTPS a partir do proprio container n8n. Isso comprova armazenamento/recuperacao e
comunicacao autenticada; nao executa um node HTTP Request ou o workflow de SLA.
Nao existe segredo versionado nem API Key adicionada ao ambiente global do n8n.

## Isolamento dos dados

O runner usa a API real via `WebApplicationFactory`/Kestrel em `Testing`, certificado
.NET local com SAN `host.docker.internal` e o trust ja configurado na etapa 1.
Nao altera codigo, endpoints ou regras do produto. A unica substituicao de servico
e um relogio fixo, exclusivo dos testes, para exercitar um alerta preventivo real.

| Recurso exclusivo | Valor |
|---|---|
| API sintetica | `https://host.docker.internal:27177` (Windows: `https://localhost:27177`) |
| PostgreSQL | `127.0.0.1:25432/supportatos_n8n_auth` |
| Usuario do banco | `n8n_auth_test` |
| Projeto Docker | `supportatos-n8n-auth` |
| Volume | `supportatos-n8n-auth_auth_pg_data` |
| Fixtures | Um chamado, dois usuarios `@n8n-auth.invalid`, uma categoria SLA |

O runner fixa banco/usuario/porta e confere a identidade antes de aplicar migrations
**somente ao banco novo vazio**. Recusa schema parcial ou fixtures inesperadas. Nao
reseta dados em reinicios. A chave de portal e sintetica e configurada apenas nessa
API isolada; a configuracao de portal do ambiente local principal permanece intacta.

O PostgreSQL principal `supportatos-db` e os recursos da homologacao RF09 anterior nao
foram reiniciados, recriados, migrados ou utilizados pelos testes. A API sintetica foi
encerrada e seu PostgreSQL parado ao final; o volume foi preservado para revisao.

## Reproducao (PowerShell, raiz do repositorio)

```powershell
dotnet build integrations/n8n/auth/runner/AuthRunner.csproj
./integrations/n8n/auth/prepare.ps1
docker compose -f integrations/n8n/auth/compose.yaml up -d --wait

# Terminal separado; Ctrl+C encerra apenas a API de teste.
$authPrivate = (Resolve-Path integrations/n8n/local/auth).Path
dotnet integrations/n8n/auth/runner/bin/Debug/net10.0/AuthRunner.dll $authPrivate
```

Com o n8n da etapa 1 saudavel e a API sintetica pronta:

```powershell
docker cp integrations/n8n/scripts/auth/n8n-credential.mjs supportatos-n8n-n8n-1:/tmp/supportatos-auth.mjs
Get-Content integrations/n8n/local/auth/settings.json -Raw |
  docker exec -i supportatos-n8n-n8n-1 node /tmp/supportatos-auth.mjs configure

# Teste completo: executar uma vez com fixtures novas, pois reserva/registra entregas reais de teste.
Get-Content integrations/n8n/local/auth/settings.json -Raw |
  docker exec -i supportatos-n8n-n8n-1 node /tmp/supportatos-auth.mjs verify

# Pode repetir sobre as fixtures existentes: testa somente as rejeicoes de autenticacao/escopo.
Get-Content integrations/n8n/local/auth/settings.json -Raw |
  docker exec -i supportatos-n8n-n8n-1 node /tmp/supportatos-auth.mjs verify-auth

# Apos encerrar o runner com Ctrl+C:
docker compose -f integrations/n8n/auth/compose.yaml stop postgres-test
```

Preparacao e cadastro da credencial podem ser repetidos sem trocar a chave ou duplicar
credenciais. O teste completo ja consumiu a reserva desta execucao: nao apagar o volume
nem redefinir fixtures para repeti-lo sem revisar o destino. `verify-auth` e independente
da disponibilidade de entregas. Falhas do helper suprimem detalhes para evitar segredos
nos logs; conferir API/porta, TLS, fixtures e chave local antes de tentar novamente.

Para uso futuro na API local principal, iniciar pelo procedimento habitual e usar
`https://host.docker.internal:7099` com esta credencial. O campo `baseUrl` do arquivo
privado e exclusivo do verificador e permanece apontando para `27177`; ele recusa
destinos diferentes para impedir testes de escrita sobre o banco principal.
Nenhuma execucao autenticada sobre dados principais foi realizada nesta etapa.

## Evidencias obtidas

| Verificacao | Resultado |
|---|---|
| Tres endpoints sem chave | `401` em todos |
| Tres endpoints com chave aleatoria invalida de 32 bytes | `401` em todos |
| Tres endpoints com chave valida de escopo portal | `403` em todos |
| Avaliacao com credencial recuperada do n8n | `200`, um chamado sintetico avaliado |
| Reserva Email com a mesma credencial | `200`, uma entrega sintetica e token real |
| Registro de resultado com o token reservado | `200`, `aceito=true` |
| Reavaliacao | Nenhum alerta duplicado |
| Transporte | Certificado/cadeia e hostname validados em todas as chamadas |
| Persistencia sintetica | Um alerta; entrega Email `Falha`; entrega Painel `Pendente` |
| n8n | Uma credencial criptografada, mesmo ID apos repetir cadastro; zero workflows |
| Segredos | Hash local conferido; demais User Secrets preservados; arquivos privados ignorados |
| Build do runner | Aprovado, zero erros e zero avisos |
| Postman CLI local | `/health` HTTPS `200`; uma assercao aprovada, exit code 0 |

O resultado escolhido foi **Falha**, pois nenhum email foi enviado. Nao foi simulado
sucesso SMTP. Este ensaio valida autenticacao, escopo e o contrato real de avaliacao,
reserva e confirmacao; nao substitui a futura validacao de execucao pelo workflow.
Nenhuma acao manual esta pendente para concluir esta etapa. A credencial pode ser
conferida na interface do n8n pelo proprietario, sem revelar seu valor.

Referencia: [CLI oficial de credenciais do n8n](https://docs.n8n.io/hosting/cli-commands/).
