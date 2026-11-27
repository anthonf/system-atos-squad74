# RF03 — distribuição automática

## Avaliação e decisões

A implementação anterior (`AtribuirAgenteUseCase`) percorria a equipe por ID e contava
chamados `Aberto`/`EmAndamento`, escolhendo a menor carga. Incluía supervisores e
administradores, ignorava ativação/especialidade, retornava erro sem candidato e
permitia reatribuição automática. Não havia auditoria de atribuição nem proteção
transacional da seleção. A atribuição manual já possuía restrições por papel.

O RF03 reaproveita a seleção por menor carga e o contador existente, extraídos para
`DistribuicaoService`. Somente papel `Agente`, credencial `Ativo=true` e especialidade
compatível participam. Credencial ausente ou convite pendente não habilita o agente.
Empates usam o menor ID. A carga preserva a definição anterior: `Aberto`/`EmAndamento`.
Chamados `Resolvido`/`Fechado` não são distribuídos; `AguardandoCliente` sem responsável
pode ser recuperado. Nenhum candidato significa `NaFila`, sem alteração ou auditoria falsa.

`usuario_especialidade` relaciona usuário a `sla_config`, com chave composta e FKs.
A categoria é identificada pelo ID real da configuração de SLA (produto, categoria,
prioridade), evitando igualdade de texto entre produtos. Se houver configurações com
prioridades distintas para a mesma categoria, cadastrar os respectivos IDs. Não há
especialidades presumidas nem carga inicial que torne toda a equipe elegível.

A seleção, atribuição e auditoria ocorrem na mesma transação PostgreSQL. O advisory
lock transacional `7403` serializa distribuições, configurações de especialidade e
atribuições manuais entre instâncias; `FOR UPDATE` protege o chamado e recarrega seu
estado após obter o lock. Esse lock global simplifica o balanceamento consistente,
com o custo de serializar atribuições. Não depende da concorrência configurada no n8n.
A atribuição manual mantém as permissões e pode reatribuir/desatribuir explicitamente.
A automática sempre respeita um responsável existente. Repetições não mudam a data
nem geram outra auditoria. A auditoria registra `agente_id`, anterior, novo, instante
e executor; `AtribuicaoAutomatica` usa executor nulo quando originada pela automação.

## Eventos e recuperação

O evento `chamado.criado` e seu código são reaproveitados **após a persistência** em
ambas as entradas de criação (Portal e interna). `INotificadorDistribuicao` possui
cliente, configuração e destino próprios. Envia somente `evento` e `codigoPublico`.
`IWebhookDispatcher`, `Webhooks:PortalUrl`, chave, payload e fluxo do Portal permanecem
independentes. Uma falha HTTP/timeout do n8n não desfaz a criação nem impede a chamada
ao webhook do Portal. O envio imediato tem timeout de três segundos e não segue redirects.

O workflow recebe POST autenticado em `/webhook/supportatos-rf03`, confirma recebimento
e chama o backend. A confirmação do webhook não comprova atribuição. Agendamento a
cada minuto e gatilho manual percorrem os chamados persistidos ainda sem agente,
em páginas por ID. O n8n não escolhe agente, calcula carga ou acessa PostgreSQL.
Cada operação HTTP admite até três tentativas; o backend torna a repetição segura.
Falhas interrompem a execução e a varredura seguinte reinicia do zero. O cursor avança
inclusive sobre chamados sem elegíveis, permitindo alcançar outros chamados na mesma
varredura. Não reiniciar diretamente nós com dados editados para forçar reatribuição.

A fila de chamados é a fonte durável de recuperação; não há promessa de entrega exata
do evento nem uma outbox nova. Queda entre commit e envio é recuperada pelo agendamento.
O workflow tem timeout de 300 segundos. Dimensionar o intervalo/capacidade se uma
varredura completa exceder esse limite; não há cursor durável entre execuções. A carga
muito alta pode exigir evolução específica de paginação/planejamento da recuperação.

## Contrato para a equipe administrativa (sem alterações visuais)

| Método / rota | Autenticação | Entrada / resposta |
|---|---|---|
| `GET /api/sla-categorias/configuracoes` | JWT Admin | Configurações existentes com IDs, produto, categoria e prioridade |
| `GET /api/agentes/{agenteId}/especialidades` | JWT Admin | `200`, array de IDs de `sla_config`, por exemplo `[1,2]`; sem vínculos retorna `[]` |
| `PUT /api/agentes/{agenteId}/especialidades` | JWT Admin | Array `[1,2]`, substitui o conjunto; `[]` remove vínculos; `204` |
| `POST /api/automacao/distribuicao/chamados/{codigoPublico}` | `X-Api-Key`, escopo `automacao` | Sem corpo obrigatório; `200` com `codigoPublico`, `id`, `agenteId`, `resultado` |
| `POST /api/automacao/distribuicao/recuperacoes` | `X-Api-Key`, escopo `automacao` | `{ "depoisId": 0, "tamanho": 100 }`; `200` com `avaliados`, `proximoId` |

`resultado`: `Atribuido`, `JaAtribuido`, `NaFila` ou `Encerrado`. `agenteId` pode ser nulo.
Chamado inexistente retorna `404`; credencial ausente/inválida, `401`; escopo errado,
`403`. Recuperação exige `depoisId >= 0`, `tamanho` de 1 a 100, senão `400`.
O próximo cursor é o último ID avaliado; `avaliados=0` encerra a paginação.
Especialidades: apenas usuário com papel Agente; IDs devem existir; duplicados são
normalizados; até 1000 IDs positivos. Entrada inválida retorna `400`. O PUT não
reatribui chamados existentes. O PATCH manual `/api/chamados/{codigo}/atribuir`
permanece disponível com as permissões existentes.

## Setup, importação e ativação

1. Aplicar a migration `EspecialidadesAgentesRf03` pelo procedimento de banco existente.
2. Cadastrar especialidades e ativar as credenciais dos agentes necessários.
3. Executar `./setup.ps1 -N8nOnly` no ambiente local preparado. O setup importa o novo
   ID `supportatosDistribuicaoLocal`, vincula a credencial de automação existente tanto
   ao gatilho quanto ao HTTP Request e configura `DistribuicaoWebhook:Url` e `ApiKey`
   nos User Secrets sem exibir a chave. A URL local padrão é
   `http://127.0.0.1:5678/webhook/supportatos-rf03`. Configuração existente é preservada;
   chave divergente interrompe o preparo para revisão. Ambiente sobrescreve User Secrets
   normalmente; conferir overrides ao diagnosticar autenticação.
4. O JSON versionado e a primeira importação ficam **desativados**, conforme o fluxo
   existente. Publicar a cópia local após configuração para habilitar webhook e agenda.
   Reimportação valida e preserva a publicação existente; divergência aborta sem
   sobrescrever edições. SLA, inatividade, credenciais e execuções não são modificados.
5. `./start.ps1` reutiliza os containers, verifica a presença/credenciais do RF03 e mantém
   as proteções de autorização de automações ativas existentes. O start não importa,
   publica ou cria credenciais. Reiniciar a API após o setup para carregar User Secrets.

Fora do local, importar o JSON, ajustar `apiBaseUrl` no nó Configurar e selecionar
Header Auth `X-Api-Key` de automação no HTTP Request. O gatilho precisa de Header Auth
igual a `DistribuicaoWebhook:ApiKey`; pode usar chave própria em credencial separada.
A configuração local reaproveita a chave de automação para os dois sentidos, sem usar
ou alterar a chave do Portal. Configurar `DistribuicaoWebhook:Url` com a URL publicada
do gatilho. HTTPS é obrigatório fora de Development/Testing; não desabilitar TLS.
Sem URL configurada, só o envio imediato fica desabilitado; a recuperação pode operar.
Não versionar User Secrets, exportações de credenciais ou dados de execução.

## Validação essencial

```powershell
dotnet build src/backend/SupportAtos.slnx --nologo
dotnet test src/backend/tests/SupportAtos.Application.Tests/SupportAtos.Application.Tests.csproj --filter 'FullyQualifiedName~DistribuicaoRf03Tests|FullyQualifiedName~AtribuirAgenteUseCaseTests'
node --test integrations/n8n/tests/distribuicao-workflow.test.mjs
```

Os testes de aplicação cobrem menor carga, desempate, ativação, categoria, ausência
de elegíveis, repetição, auditoria e preservação da atribuição manual. Os testes Node
validam JSON/fonte, autenticação declarada, retries, evento e paginação do workflow;
não executam o motor n8n nem chamadas HTTP reais.

Nesta entrega: build aprovado; 13 testes C# e 2 testes Node aprovados. Docker Engine
indisponível, portanto migration aplicada, locks concorrentes no PostgreSQL, importação,
publicação e integração real n8n/backend não foram verificados. Nenhum serviço iniciado.
A migration foi gerada sem conexão ao banco; nenhum banco existente foi alterado.

Referência do gatilho: [documentação oficial do Webhook n8n](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/).
