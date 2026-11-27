# Issue #43 — inatividade do cliente

> Este documento registra a entrega de backend da issue #43. O workflow n8n de inatividade foi adicionado depois; consulte [integrations/n8n/inatividade](../../integrations/n8n/inatividade/README.md).

`POST /api/automacao/inatividade-cliente/execucoes` exige `X-Api-Key` do escopo `automacao`,
usando a mesma policy da RF09. JWTs comuns e chaves do portal não autorizam a operação.
Não há agendador, workflow n8n ou alteração de frontend nesta entrega.

## Política

Não existe cadastro persistente de políticas globais no modelo atual; `sla_config` contém
categorias/prazos de SLA e não foi reutilizada para outra regra de negócio. A política é
configuração da aplicação, validada no startup:

```json
"InatividadeCliente": {
  "Habilitada": false,
  "PrazoMinutos": 4320,
  "Acao": "Fechar"
}
```

O valor inicial de 72 horas é uma opção operacional ajustável, não um prazo inferido dos SLAs.
`PrazoMinutos` aceita 1 a 525600 (um ano); `Acao` aceita exclusivamente `Fechar`.
`Escalonar` é rejeitado com diagnóstico: não existe mecanismo de escalonamento no domínio.
Não foram inventados estados, atribuições ou notificações para simular esse mecanismo.
Variáveis equivalentes: `InatividadeCliente__Habilitada`, `InatividadeCliente__PrazoMinutos`,
`InatividadeCliente__Acao`. Alterações exigem reiniciar a API. O padrão desabilitado evita
fechar chamados existentes ao publicar o código; habilitar é decisão operacional explícita.

## Elegibilidade e domínio

- Somente `AguardandoCliente`, com `AguardandoDesde` conhecido e prazo integral decorrido,
  incluindo o instante exato do vencimento. Relógio UTC injetável, sem dependência do n8n.
- A última transição auditada deve ser a entrada em espera e coincidir com `AguardandoDesde`.
  Histórico ausente/inconsistente é ignorado conservadoramente, sem reconstrução especulativa.
- Resposta pública do autor original ou de usuário cliente, na entrada ou depois dela,
  impede o fechamento, mesmo se o status continuar `AguardandoCliente`. Notas internas e
  respostas da equipe não contam como resposta do cliente. Usa-se o papel atual disponível
  no cadastro e protege-se também o autor original contra mudanças posteriores de papel.
- Sair de espera impede a ação; reentrar inicia novo prazo e respostas anteriores não
  bloqueiam o novo ciclo. A ação não redefine ou recalcula qualquer SLA.
- O serviço chama `Chamado.MudarStatus(Fechado, agora)` e conserva os pré-requisitos existentes:
  essa transição direta é válida, sem exigir resolução intermediária ou criar interações.
- A auditoria `StatusAlterado` da #44 é preservada. Na mesma transação grava-se
  `AutomacaoInatividadeCliente`, campo `executor`, valor novo `automacao:inatividade-cliente`,
  valor anterior contendo a entrada em espera ISO UTC. `UsuarioId=null` representa sistema;
  não se usa ID fictício nem se atribui a ação a um funcionário.

## Contrato e lotes

```http
POST {{apiBaseUrl}}/api/automacao/inatividade-cliente/execucoes
X-Api-Key: {{automacaoApiKey}}
Content-Type: application/json

{"depoisId":0,"tamanho":200}
```

Resposta 200: `{"habilitada":true,"avaliados":200,"proximoId":345,"fechados":17}`.
Desabilitada: `habilitada=false`, contagens zero e cursor preservado. O corpo aceita apenas
cursor não negativo e tamanho 1–1000; membros desconhecidos são rejeitados. O cliente não
escolhe ação, prazo, executor, estado ou destinatário. Resposta sem dados pessoais/mensagens.
401: chave ausente/inválida ou JWT; 403: chave do portal; 400: parâmetros inválidos.

Avançar com `proximoId` até `avaliados=0`, **não** até `fechados=0`. Reiniciar o cursor em zero
em toda varredura. Linhas bloqueadas por outra operação são puladas e retomadas em varredura
posterior; não interpretar um lote vazio como conclusão definitiva de todos os concorrentes.

## Concorrência, integridade e limitações

PostgreSQL `FOR UPDATE SKIP LOCKED`, isolamento Read Committed e revalidação dentro da transação.
Os fluxos existentes de resposta e mudança de status adquirem o mesmo lock **antes de ler**
o agregado, salvam e confirmam antes do webhook. Assim, se a resposta confirmar primeiro,
impede a ação; se o fechamento confirmar primeiro, a requisição de resposta lê `Fechado` e
é rejeitada pelo fluxo já existente. O mesmo vale para uma mudança de status concorrente.
Integrações futuras que gravem diretamente no banco precisam respeitar esse protocolo.

O fechamento e os dois registros de auditoria são atômicos; falha no save reverte o lote.
Chamados fechados deixam a seleção, garantindo idempotência inclusive após reiniciar a API
ou perder a resposta HTTP. Uma nova entrada em espera é um novo ciclo legítimo. O lote faz
consultas em conjunto para chamados, última transição e respostas, sem carregar notas ou N+1.
Não foram necessárias tabelas ou migrations; nenhuma migration executada no banco principal.

Após commit, o serviço reutiliza o dispatcher de `chamado.fechado`. Sua entrega continua com
a garantia já existente (tentativas limitadas, sem outbox); uma queda depois do commit pode
perder esse webhook. Isso não desfaz o fechamento nem permite fechá-lo duas vezes. Não há envio
de e-mail nesta implementação.

## Testes locais

```powershell
dotnet test src/backend/tests/SupportAtos.Application.Tests/SupportAtos.Application.Tests.csproj
dotnet test src/backend/tests/SupportAtos.Qa.Tests/SupportAtos.Qa.Tests.csproj --filter FullyQualifiedName~InatividadeClienteTests
```

A fixture QA cria container PostgreSQL exclusivo, banco novo por cenário e migrations apenas
nesses bancos descartáveis; não aceita destino externo. Testa prazo, respostas, estados,
reentrada, autorização, startup inválido, cursor, idempotência, concorrência, auditoria e rollback.

Validação executada em 24/11/2026: 166 testes de aplicação aprovados e 132 testes QA aprovados
(inatividade, AuditoriaPersistencia, AUD-01–AUD-05, apuração SLA, alertas, automação e notificações
RF09). Build sem erros e `git diff --check` sem problemas. Nenhuma migration em banco existente,
nenhum commit/push e nenhuma execução/hospedagem de n8n nesta etapa.

Arquivos desta implementação:

- API: `Controllers/AutomacaoInatividadeClienteController.cs`, `Program.cs`, `appsettings.json`.
- Application: `Options/InatividadeClienteOptions.cs`, `DTOs/InatividadeClienteDto.cs`,
  `Services/InatividadeClienteService.cs`, `Ports/IInatividadeClienteRepository.cs`,
  `Ports/IAtualizacaoChamado.cs`, `Ports/IChamadoRepository.cs`, `DependencyInjection.cs`,
  `UseCases/ResponderChamadoUseCase.cs`, `UseCases/MudarStatusChamadoUseCase.cs`.
- Infrastructure: `Repositories/InatividadeClienteRepository.cs`, `Repositories/AtualizacaoChamado.cs`,
  `Repositories/ChamadoRepository.cs`, `DependencyInjection.cs`.
- Testes: `SupportAtos.Qa.Tests/InatividadeClienteTests.cs`,
  `SupportAtos.Application.Tests/InatividadeClienteOptionsTests.cs`,
  `SupportAtos.Application.Tests/Fakes/Fakes.cs`.
- Documentação: este arquivo. Não há mudanças em Domain, frontend ou migrations.
