# RF09 — workflow de e-mail do SupportAtos

Integracao com setup/start oficiais (etapa 6): [FLUXO-OFICIAL.md](FLUXO-OFICIAL.md).

Workflow independente de encerramento por inatividade (etapa 5):
[inatividade/README.md](inatividade/README.md). Mantido desativado, com politica principal
de inatividade tambem desabilitada; nao modifica o workflow de SLA.

Para iniciar apenas a infraestrutura self-hosted local (etapa 1), consultar
[LOCAL.md](LOCAL.md). Esse procedimento nao importa workflows nem configura SMTP;
as instrucoes de integracao abaixo pertencem a etapas posteriores.

Autenticacao local (etapa 2), credencial Header Auth e evidencias com dados isolados:
[auth/README.md](auth/README.md).

Importacao local repetivel (etapa 3), URLs e referencias de credenciais:
[IMPORTACAO-LOCAL.md](IMPORTACAO-LOCAL.md). O workflow importado permanece desativado e sem SMTP.

A **etapa 4** adiciona captura SMTP Mailpit e remetente sintetico, mantendo o workflow
desativado: [SMTP-LOCAL.md](SMTP-LOCAL.md). A indicacao de ausencia de SMTP acima registra
o estado ao concluir a etapa 3.

`supportatos-sla-email.workflow.json` é importável e fica **desativado**, com URLs de exemplo não resolvíveis.
`build-workflow.mjs` é sua fonte; mudanças versionadas devem regenerar o JSON.
Somente nós nativos: Schedule/Manual Trigger, Edit Fields, Code, If, HTTP Request e Send Email (SMTP).
Não há dependências npm, community nodes, módulos externos de Code, cálculo de SLA ou acesso ao PostgreSQL.
Na implementacao original deste workflow, o projeto não tinha n8n, workflows, credenciais SMTP ou serviço n8n no Compose. O Compose oficial do banco
e os ambientes existentes foram preservados. A validação usa n8n **2.48.8** em container descartável.

RF03: [distribuição automática, contrato administrativo e setup](distribuicao/README.md).
Workflow independente com webhook e recuperação periódica; regras no backend C#.

## Contrato utilizado

| Operação | Corpo | Resultado validado |
|---|---|---|
| `POST /api/automacao/sla/avaliacoes` | `depoisId`, `tamanho: 1000` | HTTP 200, `avaliados`, `proximoId`, `alertasCriados` |
| `POST /api/automacao/sla/entregas/reservas` | `canal: Email`, `limite: 1` | HTTP 200, `entregas`, `processadas`, `canceladas` |
| `POST /api/automacao/sla/entregas/resultados` | Um item com `entregaId`, `tokenReserva`, `resultado: Sucesso/Falha` | HTTP 200 e o mesmo ID com `aceito: true` |

Os endpoints e DTOs reais ficam em `AutomacaoSlaController` e `EntregaNotificacaoSlaDto`.
O workflow percorre avaliações desde cursor zero até `avaliados == 0`; um cursor sem progresso causa erro.
Depois reserva, envia e confirma **uma entrega de cada vez**. Uma reserva vazia com `canceladas > 0`
continua a drenagem; apenas vazio com `processadas == 0` indica fila sem trabalho naquele instante.
São no máximo 20 chamadas de reserva por execução, iniciadas nos primeiros 45 segundos. O restante
permanece no backend para a próxima execução. O timeout total do workflow é 120 segundos.

O backend é a autoridade sobre dimensão, nível, prazo, revalidação, destinatário, reserva de cinco minutos,
cinco tentativas e retry após um minuto. O workflow não altera esses valores. A comparação de relógio
presente em `Preparar email` é somente da validade técnica da reserva: exige pelo menos um minuto restante
antes de iniciar SMTP. Não compara o prazo do SLA com o relógio nem reclassifica alertas.

## Importação e credenciais — fazer primeiro em homologação

1. Importar o JSON pela opção de importar arquivo do editor n8n. Não publicar/ativar ainda.
2. No nó **Configurar**, informar apenas valores não secretos:
   - `apiBaseUrl`: base HTTPS da API, sem `/api/automacao/sla` no final.
   - `portalBaseUrl`: base HTTPS do frontend; links serão `/chamados/{codigoPublico}` sob essa base.
   - `remetente`: endereço único autorizado pelo servidor SMTP.
   URLs não aceitam usuário/senha embutidos, query string, fragmento ou hostname de exemplo `.invalid`.
   O validador aceita DNS/IPv4, porta opcional e caminho base ASCII. HTTP só é aceito para loopback
   (`localhost`/`127.0.0.1`) nos ensaios isolados. Não desabilitar validação de certificados para usar HTTPS local.
3. Criar uma credencial n8n **Header Auth**: nome do header `X-Api-Key`, valor da chave de **escopo automacao**.
   Selecionar essa mesma credencial em **Avaliar SLA**, **Reservar Email** e **Confirmar resultado**.
   O backend recebe somente o hash configurado em `ApiKeys:Automacao:PrimaryHash`/`SecondaryHash`, pelo
   processo seguro de configuração existente. Não usar chave de portal ou JWT de usuário.
4. Criar uma credencial n8n **SMTP** e selecioná-la em **Enviar SMTP**. Configurar host, porta, TLS e
   autenticação fornecidos pela Atos. Não há conta/provedor escolhido, senha padrão ou credencial no JSON.
   Em homologação usar servidor de captura, sem relay externo. Produção deve usar TLS e remetente autorizado.
5. Manter o fuso `America/Sao_Paulo`. **A cada minuto** já possui intervalo de um minuto; o gatilho manual
   serve exclusivamente ao ensaio controlado. Publicar/agendar somente após homologação e configuração
   operacional autorizada. Nenhuma publicação ou alteração de Production faz parte desta entrega.

As credenciais são administradas e criptografadas pelo n8n; preservar sua chave de criptografia no cofre
operacional. Não adicionar chaves ao Edit Fields, variáveis de Code, parâmetros JSON, notas ou exemplos.
Não versionar export de credenciais, dados pinados ou resultados contendo destinatários/tokens.
O workflow não salva dados de execuções manuais, sucesso ou erro e não possui `pinData`.
Os dados ainda ficam visíveis durante execução manual ao operador autorizado. Não habilitar logs de
corpos/headers nem debug em ambiente com dados reais. Monitorar falhas e contadores por metadados e
pelos estados persistentes do backend; não colocar tokens/endereço de e-mail em tickets de incidente.

## Envio, concorrência e recuperação

O destinatário vem exclusivamente de `entrega.destinatario.email`; somente canal `Email` é aceito.
Não há CC/BCC, listas fixas, consulta de agentes/supervisores ou escolha de outro destinatário em falha.
Endereço múltiplo ou com sintaxe insegura não é enviado: confirma `Falha` sem substituir o destinatário.
O assunto/texto apresenta resposta/resolução, proximidade/estouro, código, prazo UTC e link ao chamado.
São usados somente campos explícitos do DTO; mensagens, descrições e notas internas não são propagadas.

Manter **uma única cópia publicada**. Para uma instância self-hosted dedicada em modo regular,
configurar `N8N_CONCURRENCY_PRODUCTION_LIMIT=1` no provisionamento autorizado. Isso é uma configuração
da instância, **não** um campo fictício no JSON, e não cobre CLI/execuções manuais. Não executar manualmente
em paralelo ao agendamento; para ensaio, despublicar a cópia de homologação e aguardar o trabalho ativo.
Não alterar esse limite numa instância compartilhada sem avaliar o efeito sobre outros workflows.
Em queue mode coordenar também workers; não assumir exclusividade por simples variável estática de Code.

Reservas/transações e tokens do PostgreSQL continuam sendo a proteção durável entre consumidores, inclusive
instâncias diferentes e reinícios. Não existe lock de negócio em memória do n8n. A capacidade padrão usa
até cerca de 40 chamadas de reserva/confirmação mais as páginas de avaliação, sem contar retries. A API
possui rate limit de 120 requisições/minuto por IP; ajustar capacidade e infraestrutura se necessário,
sem aumentar lote SMTP para enfileirar mensagens com reserva prestes a vencer. Monitorar backlog e
duração da avaliação: filas muito grandes podem consumir o orçamento antes do envio e exigem dimensionamento.

| Falha | Tratamento |
|---|---|
| Avaliação: timeout, HTTP não 2xx | Até três tentativas HTTP, depois interrompe; nenhuma entrega foi reservada ainda |
| Reserva: timeout/indisponibilidade | Interrompe **sem retry imediato**: a API pode ter reservado; aguardar expiração e retomada pelo backend |
| Corpo inválido, canal Painel, status diferente de 200 ou reserva sem tempo | Interrompe antes de enviar; não inventa resultado/destinatário |
| Rejeição/erro SMTP | Ramo de erro confirma `Falha` individual; backend controla a próxima tentativa; os demais itens podem continuar |
| SMTP aceito | Confirma `Sucesso` somente com evidência de aceitação do único destinatário |
| Confirmação: timeout/HTTP não 2xx | Repete **somente a confirmação** até três vezes com o mesmo ID/token/resultado, sem repetir SMTP |
| Confirmação HTTP 200 com `aceito: false` | Interrompe com erro sanitizado; não troca resultado e não trata HTTP 200 como sucesso |

Reiniciar uma execução inteira no nó de envio pode duplicar e-mail: não usar "Retry execution" para
reenviar diretamente SMTP com dados antigos. Deixar a próxima execução obter trabalho pelo backend.
Quando houver resultado de envio conhecido e confirmação pendente, a recuperação operacional pode
repetir apenas a confirmação original enquanto o token ainda for aceito. Reservas expiradas são
retomadas dentro do limite de tentativas do backend; esgotadas exigem análise operacional, nunca exclusão.

**SMTP não fornece uma chave idempotente para esta operação.** Aceitação SMTP não comprova recebimento
na caixa postal nem leitura. Se o servidor aceitar e a conexão/worker cair antes de confirmar, o backend
pode retomar e enviar de novo. Também há ambiguidade se SMTP exceder o timeout global do workflow:
interromper a execução não garante cancelamento de uma operação já aceita pelo servidor.
Não há garantia de entrega exatamente uma vez. Se isso for exigido, usar futuramente um provedor/relay
com idempotência por `entregaId`, respeitando sua janela de retenção, e testar a integração correspondente.
Nenhuma idempotência de provedor é simulada como garantia do SMTP nativo. A elegibilidade é o snapshot
da reserva do backend; mudanças após a reserva continuam possíveis, por isso o envio começa prontamente.

## Testes locais sem e-mail real

Na raiz do repositório, com Node 22+:

```powershell
node integrations/n8n/build-workflow.mjs --check
node --test integrations/n8n/tests/workflow.test.mjs
```

Para regenerar após mudança de fonte: `node integrations/n8n/build-workflow.mjs`.
Os testes verificam sincronismo JSON/fonte, grafo, contrato C#, limites, validação, quatro combinações
de mensagem, links, ausência de campos internos, validade da reserva e tratamento de confirmações.

Importação e execução no **motor real**, com Docker e imagem fixada:

```powershell
docker pull docker.n8n.io/n8nio/n8n:2.48.8
$rf09WorkflowDir = (Resolve-Path ./integrations/n8n).Path
docker run --rm --network none --init --memory=2g --cpus=2 `
  --env RF09_ISOLATED=1 `
  --mount "type=bind,source=$rf09WorkflowDir,target=/work,readonly" `
  --entrypoint node docker.n8n.io/n8nio/n8n:2.48.8 /work/tests/engine-smoke.mjs
```

Esse comando não publica portas, não monta bancos/credenciais existentes e não possui rede externa.
O próprio processo inicia API simulada e servidor SMTP de captura no loopback do container; nenhum
e-mail é encaminhado. Credenciais aleatórias e SQLite pertencem a uma pasta temporária exclusiva no
container `--rm`; os arquivos do checkout são montados somente para leitura. Não inicia o SupportAtos,
não executa migrations/seeds e não acessa o Compose oficial. O teste importa credenciais sintéticas e
o JSON por CLI e executa fluxos de paginação, rejeição SMTP, indisponibilidade, timeout e confirmação.
Não valida o servidor SMTP real, a rede da Atos ou o disparo agendado em uma instância publicada.

Em futura homologação autorizada: apontar exclusivamente para API de homologação e SMTP sem relay,
usar chamados/destinatários sintéticos, conferir estados por entrega e verificar que a central Painel
permanece independente. Validar certificados, remetente, disponibilidade, publicação do gatilho,
concorrência e recuperação de resultado incerto antes de habilitar destinatários reais.

## Referências

- [Schedule Trigger](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.scheduletrigger/)
- [HTTP Request e autenticação](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/)
- [Credenciais Header Auth](https://docs.n8n.io/integrations/builtin/credentials/httprequest/)
- [Send Email/SMTP](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.sendemail/)
- [Limites de concorrência](https://docs.n8n.io/deploy/host-n8n/configure-n8n/scaling/control-concurrency/)
- [CLI de importação/execução](https://docs.n8n.io/deploy/host-n8n/configure-n8n/use-the-command-line/)
