# Etapa 3 — importacao local do workflow SLA

> **Registro histórico da importação inicial.** Para o procedimento vigente, consulte [FLUXO-OFICIAL.md](FLUXO-OFICIAL.md) e o [README](README.md). Os caminhos da época abaixo foram realocados conforme [ORGANIZACAO.md](ORGANIZACAO.md); o importador atual é `scripts/importacao/import-sla.mjs` e o JSON está em `workflows/sla/`. O estado de publicação descrito registra a execução da época, não a instância atual.


Esta pagina registra a etapa 3. A configuracao SMTP posterior e os comandos atuais
com `-Mailpit` estao em [SMTP-LOCAL.md](SMTP-LOCAL.md); o workflow continua desativado.

Concluida em 25/11/2026. Workflow **SupportAtos RF09 - SLA Email**, ID fixo
`supportatosSlaEmailLocal`, importado no projeto pessoal do proprietario do n8n.
Permanece **desativado e sem versao publicada**, aguardando a etapa de SMTP.
Nenhuma execucao manual ou agendada foi iniciada.

## Procedimento

Requer a [infraestrutura local](LOCAL.md) saudavel e a credencial criada na
[etapa 2](auth/README.md). Na raiz do repositorio, executar:

```powershell
./integrations/n8n/import-local.ps1
```

O script encontra o container pelo Compose local, verifica a correspondencia do JSON
com seu gerador e envia somente o workflow publico por stdin. Dentro do container,
`import-local.mjs` resolve a credencial existente pelo nome e tipo, confere seu projeto
e importa a copia pela CLI oficial `n8n import:workflow`, com `--activeState=false` e
`--projectId` explicito. Nao le/exporta a chave da API nem altera a credencial existente.

O JSON versionado `supportatos-sla-email.workflow.json` continua generico e inalterado.
Apenas a copia destinada a instancia recebe:

| Campo/referencia | Configuracao local |
|---|---|
| ID do workflow | `supportatosSlaEmailLocal` |
| `Configurar.apiBaseUrl` | `https://host.docker.internal:7099` |
| `Configurar.portalBaseUrl` | `https://localhost:5173` |
| Credencial dos tres nos HTTP | `SupportAtos local - automacao n8n`, tipo `httpHeaderAuth` |
| Publicacao | Desativado, sem `activeVersionId` |

`Avaliar SLA`, `Reservar Email` e `Confirmar resultado` recebem a referencia ao ID real
da mesma credencial Header Auth. As URLs dos requests continuam sendo as expressoes
originais que combinam `apiBaseUrl` e as rotas de automacao.

O hostname da API e relativo ao container; o endereco do portal e relativo ao navegador
que abrira os links dos chamados. O trust HTTPS da etapa 1 e preservado, sem ignorar
certificados. O importador exige CA local valida para `host.docker.internal` e recusa
`NODE_TLS_REJECT_UNAUTHORIZED=0`.

O remetente `suporte@example.invalid` permanece como placeholder, e `Enviar SMTP`
continua sem credencial. Isso e intencional: remetente e SMTP pertencem a proxima etapa.
Nao executar manualmente nem publicar o workflow antes dessa configuracao e validacao.

## Repeticao sem duplicacao

Executar novamente o mesmo comando. O ID e deterministico e nao depende do nome exibido:

- Se ainda nao existe, importa uma unica copia.
- Se existe e corresponde integralmente a configuracao esperada, apenas valida e preserva;
  nao cria workflow, revisao ou execucao adicional.
- Se esta publicado, foi editado, recebeu SMTP ou ha workflow com o mesmo nome e outro ID,
  recusa a operacao para preservar a configuracao existente. Revisar o estado antes de
  qualquer atualizacao; o script nao substitui edicoes manuais automaticamente.

Os JSONs temporarios ficam em `/dev/shm`, em diretorio `0700`, e sao removidos em `finally`.
O wrapper remove o arquivo temporario de codigo copiado ao container. Nenhum segredo
e incluido no workflow ou gravado em arquivo versionado.

## Validacoes executadas

- Primeira importacao concluida; segunda chamada preservou **um unico workflow**, com
  o mesmo ID, **23 nos**, **tres referencias Header Auth** e **zero execucoes**.
- Leitura do estado persistido confirmou `active=false`, `activeVersionId=null` e projeto
  compartilhado com a credencial. A credencial original permaneceu intacta.
- Nos, parametros, codigo, conexoes, settings e pinData comparados integralmente com a
  fonte, admitindo somente URLs locais e referencias de credencial descritas acima.
  Origem/destino das conexoes, nomes/IDs unicos e referencias de expressoes conferidos.
- Paginacao, reservas, retries, tratamento de falhas, limites e politica de dados de
  execucao permanecem iguais aos da fonte. O fuso explicito do workflow continua
  `America/Sao_Paulo`; o fuso da instancia continua `America/Maceio`.
- `node integrations/n8n/build-workflow.mjs --check`: aprovado.
- `node --test integrations/n8n/tests/workflow.test.mjs`: **18/18 aprovados**.
- Sintaxe Node/PowerShell e `git diff --check`: aprovados.
- JSON temporario removido; n8n permaneceu saudavel. Banco, backend, endpoints,
  `setup.ps1` e `start.ps1` nao foram alterados ou executados nesta etapa.

O verificador de reproducibilidade e seu teste agora normalizam CRLF para LF antes da
comparacao textual, evitando falso erro neste checkout Windows. O JSON e a logica gerada
nao foram modificados.

Para conferir visualmente, abrir
[o workflow local](http://localhost:5678/workflow/supportatosSlaEmailLocal).
Nao ha acao manual pendente para concluir esta etapa. SMTP/remetente e publicacao ficam
para a etapa seguinte, mediante instrucao especifica. A validacao atual e estrutural e
de persistencia; nao executou requests do workflow nem tentou enviar email.

Referencia: [CLI oficial de importacao do n8n](https://docs.n8n.io/hosting/cli-commands/).
