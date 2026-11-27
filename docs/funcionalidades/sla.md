# SLA — cálculo, apuração, alertas e notificações

Documento funcional do SLA implementado no SupportAtos. Reúne as decisões de domínio, o contrato de automação, a central de notificações e a configuração administrativa.

> Este conteúdo era mantido no README do backend. A separação preserva o detalhe funcional sem transformar o README do módulo em histórico de implementação.

## Visão geral

- O SLA é calculado na abertura do chamado a partir da categoria configurada.
- Os prazos são absolutos, em minutos corridos/UTC, e não são suspensos por espera do cliente.
- Reaberturas não reiniciam `SlaPrazoResposta` nem `SlaPrazo`; a primeira resolução determina o resultado do SLA original.
- A apuração é derivada de eventos auditados (`LogAuditoria` e interações), não do status atual do chamado.
- A configuração administrativa altera os prazos de novas categorias; não recalcula chamados existentes.

## Apuração do SLA original — RF07 / Issue #41

As regras abaixo são **decisões propostas para o MVP, pendentes de validação contratual**. Não representam uma implementação de calendário comercial, inatividade ou alertas.

- Resposta válida: primeira interação pública enviada por Agente, Supervisor ou Admin em uma operação de resposta. Mensagens iniciais de abertura (inclusive interna), respostas de clientes e notas internas não contam.
- Cumprimento: evento ocorrido antes ou exatamente no vencimento. Um evento posterior viola o prazo, mesmo que o chamado esteja resolvido ou fechado.
- Resolução: primeira entrada efetiva em `Resolvido`, registrada em `LogAuditoria`. Fechamento não substitui resolução; `AtualizadoEm` e `FechadoEm` não são utilizados para estimá-la.
- Reaberturas não reiniciam `SlaPrazoResposta` nem `SlaPrazo`. A primeira resolução determina o resultado do SLA original, mesmo após reabertura; os demais ciclos continuam disponíveis separadamente.
- Espera pelo cliente não suspende a contagem. Permanecem os vencimentos absolutos calculados na criação, em minutos corridos/UTC.
- Sem evento conhecido e com histórico completo, o resultado é `Pendente` até o vencimento inclusive e `Violado` depois dele. Para resolução, um fechamento direto sem evento de resolução produz `Indeterminado`, sem presumir uma data.
- Prazo ausente, cobertura histórica insuficiente ou cadeia de status inconsistente produzem `Indeterminado`. Não são inferidos eventos históricos nem recalculados prazos a partir da configuração atual de SLA.

As consultas de chamados (detalhe/lista e automação) acrescentam `apuracaoSla` ao `ChamadoDto`, mantendo todos os campos anteriores. A propriedade contém `avaliadoEm`, resultados independentes `resposta`/`resolucao`, `historicoCompleto` e `ciclos`. Cada resultado informa `prazo`, `momentoEfetivo`, `estado`, `atrasoSegundos`, `antecedenciaSegundos` e, quando indeterminado, `motivo`. Para evento observado, as diferenças usam seu instante; sem evento, usam `avaliadoEm`. As diferenças são valores não negativos, em segundos sem arredondamento para horas; resultados indeterminados não recebem diferenças estimadas. Respostas de comandos de escrita continuam compatíveis e podem retornar `apuracaoSla: null`; consulte o detalhe para a avaliação completa.

Os ciclos informam início, resolução, fechamento e reabertura. Em dados incompletos, eventos observados continuam disponíveis, porém não atestam a primeira resolução do SLA original. A leitura não grava resultados nem modifica auditoria/webhooks. A listagem executa uma consulta da fila e duas projeções em lote (interações públicas classificadas e transições), sem consultas N+1 e sem devolver conteúdo de notas na apuração.

Por compatibilidade, `ciclos` continua completo tanto na listagem quanto no detalhe, inclusive na automação. O resumo da fila não exige exibir todos os ciclos, mas retirar ou retornar uma lista vazia mudaria o significado do contrato existente. Uma resposta resumida deve ser uma opção explícita futura, não uma alteração silenciosa desse campo.

As fábricas `Interacao.Criar` e `Chamado.AdicionarInteracao` exigem um `bool` de classificação, sem valor padrão nem aceitação de `null`. A propriedade persistida permanece nullable para leitura de legados; novos chamadores precisam decidir explicitamente entre `true` e `false`. Criação e resposta pela API já fornecem essa decisão, inclusive para integrações que utilizam esses endpoints. O seeder automático de Development cria somente empresas. Os SQLs históricos `seed.sql` e `seed_mock.sql` não criam interações; `seed_chamados_exemplo.sql` classifica somente as novas linhas (confirmando o papel do autor no INSERT de respostas), sem atualizar as existentes. Esses SQLs continuam fora do setup recomendado; o seed de exemplo não produz auditoria completa e não passa a atestar o SLA original dos chamados sintéticos.

### Migration `AdicionarEvidenciasApuracaoSla`

- `interacao.resposta_publica_equipe_sla` é nullable: `true` identifica uma resposta válida, `false` uma interação conhecida que não conta, `null` um registro sem classificação histórica. A classificação é definida pelo backend no envio e não muda quando o papel do autor muda.
- `chamado.historico_sla_completo` tem default `false` para registros anteriores; somente novos chamados criados pelo domínio recebem `true`. Isso evita confundir falta de auditoria antiga com ausência de resoluções anteriores.
- Não há preenchimento de legados por estimativa. Chamados anteriores à migration são conservadoramente indeterminados para o SLA original, mesmo que existam eventos posteriores conhecidos. A migration preserva mensagens, prazos, papéis e logs anteriores. Uma interação pública sem classificação que possa anteceder a primeira resposta também impede atestar essa primeira resposta.

Aplique a migration pelo procedimento de banco existente antes de utilizar a versão nova da API; ela não é aplicada pelos GETs. Nenhuma migration histórica foi modificada.

## Monitoramento de SLA — RF09 / Issue #42, etapa 1

`MonitoramentoSlaService.AvaliarLoteAsync(depoisId: 0, tamanho: 200)` avalia um lote, sem agendamento, HTTP, envio ou alteração de chamados. O orquestrador usa `ProximoId` como cursor exclusivo até receber `Avaliados == 0` e reinicia em zero na próxima varredura. Limite: 1 a 1000 chamados por lote. Cada lote lê chamados/evidências em snapshot consistente, com até quatro consultas em lote (chamados, interações, transições, supervisores); nenhum conteúdo de interação é carregado. `TimeProvider` é injetável; a avaliação usa um instante UTC por lote.

As duas dimensões usam exclusivamente `CalculadorSla`: preventivo quando pendente nos últimos 20% do intervalo entre criação e prazo original (limite inclusivo); estouro quando `Violado` sem `MomentoEfetivo`. No vencimento exato ainda é preventivo. Resposta/resolução já realizadas, mesmo atrasadas, não geram novas cobranças. Resolvidos/fechados são excluídos, espera pelo cliente não suspende prazo, reabertura preserva o SLA original e dimensões indeterminadas são ignoradas individualmente. Mudanças na configuração atual de SLA não recalculam os prazos do alerta.

### Migration `AdicionarAlertasSla`

Cria somente `alerta_sla` e `alerta_sla_entrega`, suas FKs, checks e índices; não atualiza chamados, interações ou auditoria. A unicidade é por `(chamado_id, dimensao, nivel)` e por `(alerta_sla_id, destinatario_id, canal)`; não inclui ciclo ou data da execução. O registro do alerta original é imutável. Cada destinatário ganha uma entrega `Painel` e outra `Email`, ambas inicialmente `Pendente`, sem envio. Destinatários: agente atribuído e todos os usuários com papel Supervisor (escopo global, pois não há hierarquia de supervisão). Supervisor atribuído não duplica; sem agente, somente supervisores. Admin recebe apenas se atribuído; Cliente nunca recebe. Uma reexecução ainda elegível pode acrescentar entregas para novos destinatários, sem reenviar aos anteriores. Sem destinatários, o evento permanece registrado e pode ganhar entregas em uma avaliação posterior ainda elegível.

Upserts em lote com `ON CONFLICT DO NOTHING`, na mesma transação, protegem contra concorrência e reinícios. Locks curtos nos chamados e verificação de `AtualizadoEm`/agente/status impedem persistir uma avaliação que ficou obsoleta antes da gravação; ela será revista na próxima varredura. Não há UPDATE nos chamados. Novos registros usam a convenção UTC em `timestamp` sem fuso do schema existente; SQL de reserva converte parâmetros explicitamente em UTC, independente do fuso da sessão.

`ControleEntregasSlaService` prepara reservas por canal usando `FOR UPDATE SKIP LOCKED`, token novo por entrega/tentativa e validade (padrão 5 minutos). Incrementa tentativas atomicamente; reserva expirada pode ser retomada até o limite (padrão 5). Confirmação/falha exige token atual e reserva vigente; repetir o mesmo resultado é idempotente. Falhas ficam aguardando a próxima tentativa; nenhum endereço, mensagem, segredo ou erro externo é armazenado. Não há consumidor automático no backend.

A etapa 2 revalida a dimensão com `CalculadorSla` na reserva e cancela entregas obsoletas ou sem destinatário responsável. A integração dos canais é feita pelo n8n; não há garantia de entrega externa exatamente uma vez.

O `MigrateAsync` do startup foi removido: iniciar a API, inclusive em produção, não aplica schema. O deploy precisa aplicar migrations explicitamente pelo procedimento autorizado existente. Nenhuma migration histórica foi editada. O teste `StartupProducao_NaoAplicaMigrationsNemSeed` verifica startup real sobre banco descartável vazio.

## API de automação de SLA — RF09 / Issue #42, etapa 2

Contrato publicado pelo Swagger da API e pelo controller `AutomacaoSlaController`. Todas as operações exigem `X-Api-Key` com escopo `automacao` (policy `Automacao`, autenticação exclusivamente pelo esquema ApiKey). JWT comum, inclusive de Admin, não substitui essa chave; chave de portal não possui esse escopo. A chave bruta fica no cofre/credencial do consumidor; somente seu hash na API. Respostas não são cacheáveis. Não habilitar logging de corpos/headers que exponha chaves ou tokens.

| Método/rota | Corpo | Retorno 200 |
|---|---|---|
| `POST /api/automacao/sla/avaliacoes` | `{ "depoisId": 0, "tamanho": 200 }` | `avaliados`, `proximoId`, `alertasCriados` |
| `POST /api/automacao/sla/entregas/reservas` | `{ "canal": "Email", "limite": 100 }` | `entregas`, `processadas`, `canceladas` |
| `POST /api/automacao/sla/entregas/resultados` | `{ "resultados": [{ "entregaId": "<uuid>", "tokenReserva": "<uuid>", "resultado": "Sucesso" }] }` | Lista de `entregaId`, `aceito`, `erro` por item |

`tamanho`: 1–1000 (padrão 200); `depoisId` não negativo. Cada chamada avalia um lote, sem agendamento. Continuar com `proximoId` até `avaliados == 0`; reiniciar o cursor em zero na próxima varredura. Na reserva, `canal` é obrigatório (`Painel`/`Email`), `limite`: 1–100 (padrão 100). O servidor fixa validade de cinco minutos, máximo de cinco tentativas e retry um minuto após falha. O consumidor não escolhe destinatários, prazos, validade, tentativas ou estados internos; campos JSON desconhecidos são rejeitados. Limite de corpo: 64 KiB; resultados: 1–100 itens.

Cada entrega contém `entregaId`, `tokenReserva`, `reservadaAte`, `destinatario` (`id`, `email` apenas para canal Email), `canal`, `codigoPublico`, `dimensao`, `nivel`, `prazo`, `assunto` e `mensagem`. O conteúdo é gerado pelo servidor apenas com código, dimensão, nível e prazo UTC; não inclui título, descrição, notas internas, interações, dados do cliente ou credenciais. Painel não recebe email. `entregaId` é estável entre retries e pode ser utilizado como chave idempotente no futuro provedor.

Reservar não envia. A reserva e revalidação usam uma transação curta com snapshot consistente, leitura de evidências/destinatários em lote e `SKIP LOCKED`; conflitos de serialização são retomados até cinco vezes. `PoliticaAlertaSla` é compartilhada entre geração e revalidação, sobre `CalculadorSla`. Preventivos ultrapassados, dimensões concluídas/indeterminadas, chamados resolvidos/fechados e destinatários sem responsabilidade atual recebem `Cancelada`, sem apagar o alerta histórico. Tokens cancelados são invalidados. Reabertura não reinicia o SLA original e cancelamentos não recriam a mesma ocorrência. Uma reserva pode retornar menos itens que o limite, inclusive zero com `canceladas > 0`; isso não prova que toda a fila foi drenada. Continuar enquanto `processadas > 0`.

Essa revalidação atesta a elegibilidade no snapshot da reserva. Mudanças depois da resposta HTTP continuam possíveis: o consumidor deve enviar prontamente dentro da validade e repetir a revalidação ao retomar reservas expiradas, sem prometer atomicidade com um provedor externo.

Resultado permitido: `Sucesso` ou `Falha`. A resposta é independente por item: token incorreto, expirado, cancelado, identificador vazio/inexistente ou resultado ausente/enum numérico inválido não impedem os demais. `erro`: `ResultadoInvalido` ou `ReservaInvalida`. Repetir o mesmo resultado/token é idempotente; resultado oposto é recusado. A confirmação de sucesso informa o resultado do consumidor; a API não realiza nem verifica um envio externo. Após esgotar tentativas, a entrega deixa de ser reservável automaticamente; a operação de suporte deve inspecionar seu estado e histórico.

Corpo estruturalmente inválido/fora dos limites: 400; autenticação ausente/inválida/JWT isolado: 401; chave de outro escopo: 403; rate limit existente: 429. Erros de negócio individuais retornam 200 com `aceito: false`. Falha de infraestrutura retorna 500; resultados anteriores podem estar persistidos, e a repetição do lote é segura pela idempotência. Não há transação única envolvendo todos os resultados.

Migration `PermitirCancelamentoEntregaSla` amplia apenas a constraint de status; não altera migrations anteriores nem faz backfill. Aplicar explicitamente no deploy autorizado antes de habilitar a API nova.

## Central de notificações de SLA — RF09 / Issue #42, etapa 3

As rotas abaixo exigem JWT de equipe (Agente, Supervisor ou Admin). A identidade vem de `ICurrentUser`, resolvida pela autenticação; não existe parâmetro para selecionar destinatário. Admin também consulta somente suas próprias notificações. Clientes e API keys não acessam a central. Respostas usam `Cache-Control: no-store`; os DTOs não incluem notas, descrição, email ou tokens.

| Método/rota | Comportamento |
|---|---|
| `GET /api/notificacoes/sla?pagina=1&tamanho=20` | Página e contadores (`itens`, `pagina`, `tamanho`, `total`, `naoLidas`) no mesmo snapshot |
| `GET /api/notificacoes/sla/nao-lidas/contagem` | Contador global do usuário, independente da página |
| `PUT /api/notificacoes/sla/{id}/leitura` | Leitura idempotente; 204 ou 404 para ID inexistente, alheio ou de email |
| `PUT /api/notificacoes/sla/leituras` | Marca todas as notificações do próprio usuário existentes até o início da operação; 204 |

Página: 1–10000; tamanho: 1–100 (padrão 20). Ordenação: criação decrescente, com ID como desempate. Parâmetros inválidos retornam 400; JWT ausente/inválido ou API key isolada: 401; cliente SSO: 403. O JWT interno continua verificando papel/credencial atuais no banco, inclusive revogação de permissão.

A central projeta somente entregas do canal `Painel`. O campo `lida_em` registra a leitura; GET não marca nada, e os PUTs não alteram status de envio, tentativas, reserva ou qualquer entrega do canal Email. Leituras concorrentes preservam o primeiro instante. Não existe nova apuração de SLA. Chamados resolvidos, fechados ou reabertos continuam no histórico; cancelamentos também ficam acessíveis e identificados. Registros históricos ainda não lidos contam no contador, até leitura explícita.

Migration aditiva `AdicionarLeituraNotificacaoSla`: coluna nullable `lida_em` e índices para paginação e não lidas. Preserva registros e migrations anteriores; aplicar explicitamente no deploy autorizado.

No React, o sino com contador, lista paginada, proximidade/estouro, dimensão de resposta/resolução, prazo, data de registro e acesso ao chamado substitui as notificações locais. Ler uma notificação ou marcar todas exige confirmação da API; abrir o sino não marca automaticamente. Polling: 60 segundos, somente com página visível, usando `usePeriodicRevalidation`. `AbortController`, sequência, epoch de autenticação, versão do token e remount por usuário/papel impedem atualizações obsoletas e dados da sessão anterior. A central fica oculta para clientes.

## Workflow n8n de e-mail — RF09 / Issue #42, etapa 4

O [workflow importável e guia operacional](../../integrations/n8n/README.md) usa os endpoints existentes de avaliação, reserva Email e confirmação individual. Agendamento configurado para um minuto, com workflow desativado até configurar credenciais e homologar. Não recalcula SLA nem escolhe destinatários. O diretório contém gerador determinístico, testes estáticos e execução no n8n real em container sem rede externa, com API simulada e SMTP de captura. A entrega não publica workflow ou altera Production. SMTP possui janela de resultado incerto entre envio e confirmação; consultar as limitações e o procedimento de recuperação antes de habilitar destinatários reais.

## Configuração administrativa de SLA — RF07 / UC07a

Configuração administrativa de SLA (RF07 / UC07a): página `/sla` para Admin, operações JWT em `/api/sla-categorias/configuracoes`, auditoria transacional e migration aditiva `ConfiguracaoAdministrativaSla`.

A migration deve ser aplicada explicitamente no deploy autorizado. O contrato detalhado e as decisões de domínio estão no Swagger e no controller `SlaCategoriasController`.

## Distribuição automática — RF03

A distribuição automática de chamados é documentada em [integrações n8n — distribuição](../../integrations/n8n/distribuicao/README.md). As regras de negócio ficam no backend C#; o workflow é independente, com webhook e recuperação periódica.

## Testes

```powershell
# Apuração e auditoria de SLA
dotnet test tests/SupportAtos.Application.Tests --filter FullyQualifiedName~CalculadorSlaTests
dotnet test tests/SupportAtos.Qa.Tests --filter 'FullyQualifiedName~ApuracaoSlaPersistenciaTests|FullyQualifiedName~AuditoriaSlaTests|FullyQualifiedName~AuditoriaPersistenciaTests|FullyQualifiedName~SlaRf06Tests'

# Alertas, automação e notificações
dotnet test tests/SupportAtos.Qa.Tests --filter 'FullyQualifiedName~AlertasSlaTests|FullyQualifiedName~AutomacaoSlaApiTests|FullyQualifiedName~NotificacoesSlaApiTests'

# Frontend
cd src/frontend
npm test -- SlaNotifications
```

A suíte QA usa PostgreSQL 17 descartável e regras próprias de isolamento. Ver [QA](../qa/README.md).

## Referências

- [README do backend](../../src/backend/README.md)
- [API](../api/README.md)
- [n8n](../../integrations/n8n/README.md)
- [Funcionalidades](README.md)
- [QA](../qa/README.md)
