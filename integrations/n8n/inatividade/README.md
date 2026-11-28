# Etapa 5 — encerramento por inatividade do cliente

Workflow independente **SupportAtos - Inatividade do cliente**, ID local fixo
`supportatosInatividadeLocal`. Importado **desativado e sem versao publicada**.
O workflow de SLA, suas credenciais SMTP e sua configuracao permanecem intactos.

A secao 2.3 do [Termo de Referencia](../../../Especificacao%20do%20desafio/Termo_Referencia_Residencia_Software.v3.docx)
preve escalar ou encerrar chamados sem resposta apos a entrada em espera. A implementacao
existente do backend oferece a acao `Fechar`. Este workflow apenas agenda e invoca essa
implementacao; nao acrescenta escalonamento, regras de elegibilidade ou calculo de prazo.

## Contrato e comportamento

- Gatilhos manual e periodico **a cada 15 minutos**, fuso `America/Maceio`.
- Um unico endpoint: `POST /api/automacao/inatividade-cliente/execucoes`.
- Header Auth existente **SupportAtos local - automacao n8n**, com `X-Api-Key` de automacao.
  Nao gera, copia para o JSON ou modifica a chave existente.
- Corpo estrito: `{"depoisId":0,"tamanho":200}`. Nao envia prazo, acao, estado ou executor.
- Em cada varredura comeca no cursor zero e continua com `proximoId` enquanto
  `habilitada=true` e `avaliados>0`, inclusive quando `fechados=0`.
- Para quando o backend esta desabilitado ou devolve lote vazio. Valida tipos, contagens
  e progresso do cursor; corpo inconsistente ou cursor sem progresso interrompe a execucao.
  Lote vazio encerra apenas a varredura atual; itens bloqueados por concorrencia podem
  ser retomados nas varreduras seguintes, conforme o contrato do backend.
- Somente HTTPS, com a CA local da instancia e hostname verificado. Recusa HTTP, usuario/senha
  na URL, query strings e placeholders `.invalid`. Redirects HTTP ficam desabilitados.
- Timeout de 10 segundos por chamada e de 120 segundos por workflow. Falha HTTP/rede/TLS
  interrompe a execucao; nao usa `continueOnFail` nem retry automatico do POST. A proxima
  varredura autorizada recomeca em zero e aproveita a idempotencia do backend. Uma resposta
  perdida pode corresponder a um lote ja confirmado; nao presumir rollback por timeout.
- Somente contadores no resumo; nao consulta listas de chamados ou dados pessoais.
  Dados de execucoes manuais, sucesso e erro nao sao persistidos pelo workflow.

O backend continua responsavel por status elegivel, ultima entrada auditada, resposta
do cliente, prazo completo, locks, encerramento e auditoria. O prazo padrao permanece
**4320 minutos (72 horas)** e nao e um parametro do n8n. A opcao principal continua
`InatividadeCliente.Habilitada=false`. Nao houve alteracao em appsettings, User Secrets,
variaveis persistentes ou banco da aplicacao nesta etapa.

## Arquivos e importacao local

- `../scripts/setup/build-inatividade-workflow.mjs`: fonte deterministica.
- `../workflows/inatividade/supportatos-inatividade-cliente.workflow.json`: JSON generico versionado, sem credenciais
  e com URL de exemplo que impede execucao acidental antes da configuracao.
- `import-local.ps1` / `../scripts/importacao/import-inatividade.mjs`: configuracao da copia local e importacao idempotente.
- `../tests/inatividade-workflow.test.mjs`: testes de contrato, estrutura e Code nodes.
- `validate-local.ps1`, `engine-test.mjs` e `runner/`: validacao isolada com API e motor reais.

Na raiz do repositorio, com n8n saudavel e a credencial da etapa 2 ja cadastrada:

```powershell
node integrations/n8n/scripts/setup/build-inatividade-workflow.mjs --check
./integrations/n8n/inatividade/import-local.ps1
```

O importador usa a CLI oficial, associa o workflow ao mesmo projeto da credencial e
configura a copia com `apiBaseUrl=https://host.docker.internal:7099`. Aplica explicitamente
`active=false`, sem publicar ou executar. O JSON original permanece generico.

Repetir o comando preserva o mesmo ID sem duplicar workflows ou revisoes. Se o workflow
foi editado, publicado ou existe com o mesmo nome e outro ID, o importador recusa substituir
a configuracao. Compara os demais workflows e todas as credenciais antes/depois, incluindo
o SLA, sem exibir seus dados. Arquivos temporarios de importacao ficam em memoria e sao removidos.

O workflow pode ser conferido em
[http://localhost:5678/workflow/supportatosInatividadeLocal](http://localhost:5678/workflow/supportatosInatividadeLocal).

## Validacao isolada e reproducao

```powershell
node --test integrations/n8n/tests/inatividade-workflow.test.mjs
./integrations/n8n/inatividade/validate-local.ps1
```

O segundo comando compila um runner fora do backend e reutiliza as fixtures/factories QA
ja existentes. O PostgreSQL e criado pelo proprio harness, com senha aleatoria, porta
dinamica em loopback e armazenamento tmpfs; nao aceita conexao externa ou banco existente.
Somente esse banco novo recebe as migrations e quatro chamados sinteticos. Ao finalizar,
o container e os dados temporarios sao descartados, inclusive em caso de falha.

As duas APIs reais usam Kestrel em `Testing`, o certificado .NET local e a mesma chave de
automacao da etapa 2: HTTPS `37177` com politica desabilitada e `37178` habilitada **somente
no harness**. O prazo nao e sobrescrito: o runner exige o padrao de 72 horas. Seeder e
webhooks externos ficam desativados. As fixtures exercitam cliente que respondeu, espera
vencida, espera de 71 horas e chamado em outro status.

O teste recupera somente a credencial Header Auth da instancia em diretorio temporario
`0700` em `/dev/shm`. Usa uma instalacao logica separada do motor n8n, com SQLite, chave de
criptografia e porta de task broker exclusivos, dentro desse diretorio temporario. Importa
e executa apenas a copia de teste, direcionada as portas fixas das APIs sinteticas e com
lote de tamanho 1 para forcar paginacao. Nunca executa o workflow principal ou chama a API
da porta 7099. A copia, os segredos e o banco temporario do motor sao removidos ao terminar.

## Execucao e ativacao futuras

**Nenhum agendamento foi publicado nesta etapa.** A opcao do backend e o estado de publicacao
do n8n sao controles independentes; manter ambos desativados no ambiente principal ate a
homologacao. Importar o workflow nao habilita a politica do backend.

Apos homologacao e autorizacao especifica para o ambiente alvo:

1. Confirmar a API HTTPS de destino, CA, credencial e a politica operacional do backend.
   Para habilitar a acao, usar o mecanismo existente de configuracao da API e reinicia-la;
   conservar `InatividadeCliente:PrazoMinutos=4320` e `Acao=Fechar` se nao houver decisao
   operacional diferente. O workflow nao configura esses valores.
2. Manter o agendamento despublicado durante o teste manual. No editor, selecionar
   **Execucao controlada** e executar uma unica varredura apenas no ambiente homologado;
   conferir contadores e auditoria. Nao executar manualmente sobre chamados reais para
   testar a integracao.
3. Publicar uma unica copia para habilitar o gatilho de 15 minutos. A instancia local ja
   limita concorrencia de producao a uma execucao; evitar disparo manual simultaneo.
4. Monitorar execucoes com erro e auditoria no backend. Para suspender, despublicar somente
   este workflow e desabilitar a politica no backend, reiniciando a API conforme o processo
   existente. Despublicar nao desfaz fechamentos ja confirmados.

Esses passos futuros estao documentados e **nao foram executados no ambiente principal**.

## Evidencias em 25/11/2026

- **9/9 testes** de JSON/estrutura/Code aprovados; gerador sincronizado, importacao
  repetida com o mesmo ID, nove nos e uma referencia Header Auth.
- API real com HTTPS confiavel: chave ausente/invalida `401`, portal `403`, payloads
  invalidos `400`; politica desabilitada `200` com cursor preservado e contagens zero.
- Motor n8n real: tres paginas com lote 1, incluindo pagina sem fechamento; uma fixture
  vencida fechada. Reexecucao sem novo fechamento; HTTP `401` interrompeu o workflow.
- Banco sintetico: um unico registro de auditoria de automacao; chamado respondido,
  espera de 71 horas e outro status preservados. Prazo de 72 horas conferido na API.
- Postman CLI: `/health` HTTPS da API sintetica `200`, uma assercao aprovada, exit code 0.
- Build do runner sem erros ou avisos; sintaxe Node/PowerShell conferida.
- Instancia principal: workflow de inatividade desativado e sem publicacao; workflow
  de SLA e todas as credenciais intactos; nenhuma execucao criada na instancia principal.
  Configuracao principal manteve `Habilitada=false`, `PrazoMinutos=4320` e `Acao=Fechar`.
- APIs de teste encerradas, arquivos temporarios removidos e PostgreSQL sintetico descartado.
  Nenhum chamado real encerrado, nenhuma migration ou gravacao em banco existente.
