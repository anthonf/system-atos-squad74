# n8n — automações do SupportAtos

Integrações self-hosted em **n8n 2.48.8** para envio de e-mail de SLA, distribuição automática de chamados e fechamento por inatividade do cliente.

As regras de negócio ficam no backend C#. O n8n apenas orquestra chamadas autenticadas por API key e, quando aplicável, o envio SMTP.

## Workflows

| Workflow | Função | Documentação |
|---|---|---|
| E-mail de SLA (RF09) | avalia alertas, reserva entregas de e-mail, envia e confirma | este README |
| Distribuição automática (RF03) | consome webhook e recupera periodicamente chamados sem agente | [distribuicao/README.md](distribuicao/README.md) |
| Inatividade do cliente | executa o fechamento de chamados elegíveis | [inatividade/README.md](inatividade/README.md) |

O workflow de SLA fica em `workflows/sla/supportatos-sla-email.workflow.json`, gerado por `scripts/setup/build-sla-workflow.mjs`. Ele é importável, fica **desativado** e usa apenas nós nativos: Schedule/Manual Trigger, Edit Fields, Code, If, HTTP Request e Send Email (SMTP). Não há dependências npm, community nodes, cálculo de SLA ou acesso direto ao PostgreSQL.

## Estrutura

```text
integrations/n8n/
├─ README.md
├─ workflows/
│  ├─ sla/                              # JSON de alertas e envio SMTP
│  ├─ distribuicao/                     # JSON de atribuição automática
│  └─ inatividade/                      # JSON de fechamento por inatividade
├─ scripts/
│  ├─ auth/                             # configuração da credencial n8n
│  ├─ setup/                            # geradores determinísticos dos três JSONs
│  └─ importacao/                       # importadores idempotentes por responsabilidade
├─ tests/                               # testes estáticos e smoke do motor (separados)
├─ homologacao/                         # infraestrutura de ensaio e resultados históricos
├─ auth/                                # ponto de entrada, runner e Compose preservados
├─ distribuicao/                        # pontos de entrada e guia RF03 preservados
├─ inatividade/                         # pontos de entrada, runner e guia preservados
├─ compose.local.yaml                   # configuração operacional mantida
├─ Development.N8n.ps1                  # integração usada por setup.ps1/start.ps1
├─ prepare-local.ps1 / import-local.ps1  # pontos de entrada estáveis
├─ local-state.mjs / verify-local.mjs    # diagnóstico e verificação local
├─ mailpit-web.mjs                      # ponte montada pelo Compose
└─ LOCAL.md / SMTP-LOCAL.md / FLUXO-OFICIAL.md / IMPORTACAO-LOCAL.md
```

O [mapa de realocação](ORGANIZACAO.md) lista os arquivos movidos e as exceções operacionais. Configurações privadas em `local/` e `.env.local` continuam nos caminhos originais, fora do versionamento.

A documentação vigente começa neste README e no [fluxo oficial de setup/start](FLUXO-OFICIAL.md). [LOCAL.md](LOCAL.md) detalha infraestrutura; [SMTP-LOCAL.md](SMTP-LOCAL.md), SMTP. A [importação inicial](IMPORTACAO-LOCAL.md), os resultados em `homologacao/RESULTADOS*.md` e os relatos de validação nos guias são registros da época: não comprovam o estado atual de uma instância.


## Contrato utilizado

Todas as chamadas usam `X-Api-Key` de escopo `automacao`.

| Operação | Corpo | Resultado esperado |
|---|---|---|
| `POST /api/automacao/sla/avaliacoes` | `depoisId`, `tamanho: 1000` | HTTP 200, `avaliados`, `proximoId`, `alertasCriados` |
| `POST /api/automacao/sla/entregas/reservas` | `canal: Email`, `limite: 1` | HTTP 200, `entregas`, `processadas`, `canceladas` |
| `POST /api/automacao/sla/entregas/resultados` | um item com `entregaId`, `tokenReserva`, `resultado: Sucesso/Falha` | HTTP 200 e o mesmo ID com `aceito: true` |

O workflow percorre avaliações desde o cursor zero até `avaliados == 0`; um cursor sem progresso causa erro. Depois reserva, envia e confirma **uma entrega de cada vez**. Uma reserva vazia com `canceladas > 0` continua a drenagem; apenas vazio com `processadas == 0` indica fila sem trabalho naquele instante.

São no máximo 20 chamadas de reserva por execução, iniciadas nos primeiros 45 segundos. O restante permanece no backend para a próxima execução. O timeout total do workflow é 120 segundos.

O backend é a autoridade sobre dimensão, nível, prazo, revalidação, destinatário, reserva de cinco minutos, cinco tentativas e retry após um minuto. O workflow não altera esses valores. A comparação de relógio em `Preparar email` é somente da validade técnica da reserva: exige pelo menos um minuto restante antes de iniciar SMTP.

## Configuração

1. Importar o JSON pela opção de importar arquivo do editor n8n. Não publicar/ativar ainda.
2. No nó **Configurar**, informar apenas valores não secretos:
   - `apiBaseUrl`: base HTTPS da API, sem `/api/automacao/sla` no final;
   - `portalBaseUrl`: base HTTPS do frontend; links serão `/chamados/{codigoPublico}`;
   - `remetente`: endereço único autorizado pelo servidor SMTP.
3. Criar uma credencial n8n **Header Auth** com header `X-Api-Key` e o valor da chave de escopo `automacao`. Selecionar a mesma credencial em **Avaliar SLA**, **Reservar Email** e **Confirmar resultado**.
4. Criar uma credencial n8n **SMTP** e selecioná-la em **Enviar SMTP**. Em homologação, usar servidor de captura; em produção, TLS e remetente autorizado.
5. Manter o fuso `America/Sao_Paulo`. O gatilho manual serve apenas ao ensaio controlado.

URLs não aceitam usuário/senha embutidos, query string, fragmento ou hostname de exemplo `.invalid`. HTTP só é aceito para loopback (`localhost`/`127.0.0.1`) nos ensaios isolados. Não desabilitar validação de certificados para usar HTTPS local.

Credenciais são administradas e criptografadas pelo n8n. Preservar a chave de criptografia no cofre operacional. Não adicionar chaves ao Edit Fields, variáveis de Code, parâmetros JSON, notas ou exemplos. Não versionar export de credenciais, dados pinados ou resultados com destinatários/tokens.

## Execução

Infraestrutura local (n8n + Mailpit):

```powershell
docker compose -f integrations/n8n/compose.local.yaml up -d
```

Interface: `http://localhost:5678`. Mailpit: `http://localhost:8025`.

Preparação, importação automática, autorização de automações ativas e recuperação estão centralizadas em [FLUXO-OFICIAL.md](FLUXO-OFICIAL.md). Os pontos de entrada `setup.ps1 -N8nOnly` e `start.ps1 -Service N8n` permanecem compatíveis. O preparo manual de SMTP está em [SMTP-LOCAL.md](SMTP-LOCAL.md); não executar procedimentos históricos como rotina atual.

## Concorrência e recuperação

Manter **uma única cópia publicada**. Para uma instância self-hosted dedicada, configurar `N8N_CONCURRENCY_PRODUCTION_LIMIT=1` no provisionamento autorizado. Isso é configuração da instância, não um campo do JSON, e não cobre CLI/execuções manuais.

Reservas e tokens do PostgreSQL são a proteção durável entre consumidores, inclusive instâncias diferentes e reinícios. Não existe lock de negócio em memória do n8n. A API possui rate limit de 120 requisições/minuto por IP; dimensionar capacidade e infraestrutura se necessário.

| Falha | Tratamento |
|---|---|
| Avaliação: timeout ou HTTP não 2xx | até três tentativas HTTP; depois interrompe sem reservar |
| Reserva: timeout/indisponibilidade | interrompe sem retry imediato; aguardar expiração e retomada pelo backend |
| Corpo inválido, canal Painel, status diferente de 200 ou reserva sem tempo | interrompe antes de enviar |
| Rejeição/erro SMTP | ramo de erro confirma `Falha` individual; backend controla a próxima tentativa |
| SMTP aceito | confirma `Sucesso` somente com evidência de aceitação do único destinatário |
| Confirmação: timeout ou HTTP não 2xx | repete somente a confirmação até três vezes com o mesmo ID/token/resultado |
| Confirmação HTTP 200 com `aceito: false` | interrompe com erro sanitizado; não trata como sucesso |

Reiniciar uma execução inteira no nó de envio pode duplicar e-mail. Não usar "Retry execution" para reenviar SMTP com dados antigos; deixar a próxima execução obter trabalho pelo backend.

**SMTP não fornece chave idempotente.** Aceitação SMTP não comprova recebimento nem leitura. Se o servidor aceitar e a conexão cair antes da confirmação, o backend pode retomar e enviar de novo. Não há garantia de entrega exatamente uma vez. Para isso, seria necessário um provedor/relay com idempotência por `entregaId`.

## Testes

```powershell
# Sincronismo JSON/fonte, grafo, contrato e limites
node integrations/n8n/scripts/setup/build-sla-workflow.mjs --check
node --test integrations/n8n/tests/workflow.test.mjs integrations/n8n/tests/distribuicao-workflow.test.mjs integrations/n8n/tests/inatividade-workflow.test.mjs

# Regenerar o JSON após mudança de fonte
node integrations/n8n/scripts/setup/build-sla-workflow.mjs
```

Os comandos abaixo exigem execução autorizada no motor real e iniciam serviços simulados; não fazem parte da validação estática. Outros ensaios estão descritos no [índice de testes](tests/README.md).

Execução no motor real, sem rede externa:

```powershell
docker pull docker.n8n.io/n8nio/n8n:2.48.8
$rf09WorkflowDir = (Resolve-Path ./integrations/n8n).Path
docker run --rm --network none --init --memory=2g --cpus=2 `
  --env RF09_ISOLATED=1 `
  --mount "type=bind,source=$rf09WorkflowDir,target=/work,readonly" `
  --entrypoint node docker.n8n.io/n8nio/n8n:2.48.8 /work/tests/engine-smoke.mjs
```

Esse comando não publica portas, não monta bancos/credenciais existentes e não possui rede externa. O processo inicia API simulada e SMTP de captura no loopback do container. Nenhum e-mail é encaminhado.

## Referências

- [Documentação oficial do n8n](https://docs.n8n.io/)
- [Schedule Trigger](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.scheduletrigger/)
- [HTTP Request](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/)
- [Credenciais Header Auth](https://docs.n8n.io/integrations/builtin/credentials/httprequest/)
- [Send Email/SMTP](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.sendemail/)
- [Controle de concorrência](https://docs.n8n.io/deploy/host-n8n/configure-n8n/scaling/control-concurrency/)
- [CLI](https://docs.n8n.io/deploy/host-n8n/configure-n8n/use-the-command-line/)
