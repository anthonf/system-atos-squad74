# Etapa 6 — preparacao e inicializacao oficiais

Na raiz do checkout:

```powershell
./setup.ps1                         # Preparo completo; conserva confirmacoes antigas do banco
./setup.ps1 -CheckOnly              # Diagnostico sem alterar configuracao ou iniciar containers
./setup.ps1 -ConnectionOnly         # Modo anterior: somente conexao, sem n8n
./setup.ps1 -N8nOnly                # Apenas certificado, infraestrutura, credenciais e importacoes n8n
./setup.ps1 -N8nOnly -CheckOnly
./start.ps1                         # All: verifica preparo, inicia n8n/Mailpit e abre API/frontend
./start.ps1 -Service Api            # Modo anterior, API em primeiro plano
./start.ps1 -Service Frontend       # Modo anterior, Vite em primeiro plano
./start.ps1 -Service N8n            # Somente infraestrutura n8n/Mailpit
./start.ps1 -Service N8n -CheckOnly
```

`setup` reutiliza os preparadores/importadores das etapas anteriores. O modo completo
conserva os passos e confirmacoes de conexao, JWT, certificados, npm, migrations e
bootstrap. `-N8nOnly` nao executa essas operacoes sobre o banco/portal; precisa de .NET
para preparar o certificado e, em uma instalacao nova, compilar o gerador de API Key.

Se a conta proprietaria ainda nao existe, a infraestrutura permanece disponivel em
http://localhost:5678 e o setup termina com codigo 2. Criar a conta nessa interface e
repetir `setup.ps1 -N8nOnly`. O script nao coleta senha da conta. Credenciais existentes
sao conferidas antes de configurar seu hash local; divergencias exigem restaurar o
backup correspondente, sem substituicao automatica. Ambos os slots de hash ocupados
por outras chaves continuam bloqueando a configuracao.

O setup importa o SLA com SMTP Mailpit e o workflow independente de inatividade, usando
IDs fixos. Nao executa testes SMTP, chamadas de automacao, publicacao ou homologacao.
Os dois workflows devem continuar desativados, e `InatividadeCliente.Habilitada=false`.
Overrides habilitados ou workflow publicado impedem a inicializacao, sem desligamento
ou alteracao automatica dessa configuracao.

O start nao gera chaves, configura credenciais, importa workflows ou aplica migrations.
Usa `up -d --no-recreate --wait`, preservando containers e volumes existentes, e confere
readiness do n8n e Mailpit. Antes de iniciar um n8n parado, le seus metadados por um
container Node temporario sem rede, sem iniciar o agendador. O SQLite e aberto readonly;
a montagem permite apenas os arquivos auxiliares WAL/SHM necessarios a leitura.
O modo `N8n` e independente do PostgreSQL, JWT, build da API e Vite. O modo `All` conserva
as verificacoes anteriores da aplicacao e aguarda a API HTTPS antes de abrir o frontend.

`CheckOnly` consulta metadados Docker e, se n8n esta em execucao, metadados readonly de
seu SQLite. Nao conecta ao PostgreSQL nem cria containers, backups, chaves ou certificados.
Detecta servicos parados, conta/credenciais/workflows incompletos, CA invalida, chave de
criptografia divergente e configuracoes ativas. Codigos: 0 pronto, 2 pendencias, 1 falha
de pre-requisito/operacao. `-ConnectionOnly -CheckOnly` preserva o diagnostico anterior
restrito a conexao. `-Service Api/Frontend -CheckOnly` nao exige n8n.

Enderecos: API https://localhost:7099, frontend https://localhost:5173,
n8n http://localhost:5678, Mailpit http://localhost:8025; SMTP somente `mailpit:1025`.
Fechar os terminais nao remove a infraestrutura Docker. Nao executar `down -v` ou
limpezas globais. Se `.env.local` desaparecer enquanto o volume n8n existe, restaurar
sua chave do backup: o preparo recusa gerar outra e perder acesso as credenciais.

## Validacao executada

- Windows PowerShell 5.1: setup exclusivo, start exclusivo e CheckOnly completo/exclusivo.
- PowerShell 7: repeticao do setup exclusivo e testes de orquestracao.
- Containers n8n/Mailpit parados e reiniciados pelo novo modo exclusivo, sem recriacao.
- Comparacao criptografica antes/depois: workflows, versoes, credenciais, contagem de
  execucoes e arquivos privados preservados. Dois workflows desativados, zero execucoes.
- 12 cenarios sinteticos de orquestracao em cada versao de PowerShell, incluindo owner
  ausente, politica ativa, workflow publicado, dependencia incompleta e importacao inicial/repetida.
- Testes anteriores: 14 de SDK, 23 de conexao e 13 de portas aprovados.
- Leitura/transmissao UTF-8 dos JSONs corrigida para PowerShell 5.1; nenhuma logica ou
  JSON do workflow foi alterado por essa correcao.
- Inicializacao completa real da API/frontend e setup completo com migrations/bootstrap
  nao foram executados nesta etapa, para preservar o banco principal. Seus passos foram
  mantidos; continuam sujeitos aos pre-requisitos e confirmacoes anteriores.

Nenhuma acao manual pendente nesta maquina: a conta proprietaria ja existe. Em uma
instalacao nova, sua criacao pela interface e o unico passo interativo adicional.

## Ajustes pos-revisao (autorizacao, captura, prerequisitos, certificado)

- **Inicializacao com automacao ativa, separada da pre-homologacao.** As protecoes de
  pre-homologacao (workflows desativados, `InatividadeCliente.Habilitada=false`) continuam
  ativas por padrao. Havendo workflows publicados/ativos ou politica de inatividade habilitada
  **sem autorizacao**, `setup` e `start` **solicitam confirmacao interativa** (S/N) e, em caso de
  "S", **criam automaticamente** o marcador gitignored `.supportatos-automation-active.local`,
  continuando sem repetir o comando. A autorizacao tambem pode ser dada pela variavel
  `SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION=1/true/sim/yes`. Sem autorizacao (recusa, resposta vazia
  ou execucao nao interativa), o fluxo e **bloqueado com seguranca**. O setup/start nao despublicam,
  publicam, reimportam ou modificam workflows validos.

- **Captura de e-mails para usuarios cadastrados.** O Mailpit local passa a aceitar destinatarios
  de qualquer dominio cadastrado (`MP_SMTP_ALLOWED_RECIPIENTS` vazio por padrao, configuravel por
  ambiente). O isolamento e mantido por nao haver relay/forward (`MP_SMTP_RELAY_ALL=false`,
  `MP_SMTP_FORWARD_CONFIG=""`) e pela rede interna `mail_capture`; nada e encaminhado para fora.

- **Prerequisitos .NET por modo.** `setup -N8nOnly` exige apenas um SDK .NET 10+ selecionavel
  (usado por dev-certs e, em instalacao nova, o gerador de API Key), sem exigir runtimes/EF.
  O `start -Service N8n` (exclusivo) **nao exige .NET**. O setup completo e o start da API exigem
  a verificacao completa (SDK, runtimes 10, EF fixado e avaliacao do projeto).

- **Correspondencia do certificado.** `prepare-local.ps1` confere se o `local/api-ca.pem` exportado
  corresponde ao certificado .NET usado pela API (mesmo thumbprint) e, quando existe, ao par do
  frontend (`supportatos-frontend.pem`), falhando se divergirem.

- **Divergencia de configuracao Docker (detecção e recriação controlada).** `setup`/`start` comparam
  a configuracao desejada (Compose local resolvido) com as variaveis dos containers existentes.
  Havendo divergencia (ex.: `MP_SMTP_ALLOWED_RECIPIENTS` apos uma mudanca no Compose):
  - `setup` (preparo) lista as chaves e, em terminal interativo, pede confirmacao; confirmado,
    recria **apenas** os servicos afetados com `up -d --force-recreate --no-deps --wait`,
    preservando volumes, mensagens, workflows, credenciais e chaves. Nao interativo: avisa e nao recria.
  - `start` (cotidiano) **nao recria**; orienta executar `.\setup.ps1`.
  - Sem divergencia, mantem `up --no-recreate` (evita recriacoes desnecessarias).
  - `CheckOnly` apenas reporta a divergencia (PENDENTE), estritamente somente leitura.
  O PostgreSQL nunca e recriado por esse fluxo (fora do Compose do n8n).

## Operacao e recuperacao (instalacao nova, cotidiano, autorizacao, recuperacao)

### Instalacao nova
1. `.\setup.ps1` (completo) prepara o ambiente. Se a conta proprietaria do n8n ainda nao existir,
   crie-a em http://localhost:5678 e repita `.\setup.ps1 -N8nOnly`.
2. `.\start.ps1` inicia API/frontend e a infraestrutura n8n/Mailpit.

### Inicializacao cotidiana
- `.\start.ps1` (ou `.\start.ps1 -Service N8n` para apenas a infraestrutura). Nao recria containers;
  se detectar configuracao Docker desatualizada, orienta executar `.\setup.ps1`.

### Autorizacao de automacoes ativas
- Por padrao (seguro), workflows publicados/ativos e a politica de inatividade habilitada sao recusados.
- Quando necessario, `setup`/`start` **perguntam** (S/N, sem distincao de maiusculas) e, ao responder
  `S`, **registram o marcador** `.supportatos-automation-active.local` e continuam. Nao e preciso criar
  arquivos manualmente nem definir variaveis no fluxo normal.
- A autorizacao persiste (marcador gitignored) e e reconhecida em execucoes seguintes; nao pergunta de novo.
- Para **revogar**: apague `.supportatos-automation-active.local` (e/ou desfaça `SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION`).
- Em execucao **nao interativa** sem autorizacao, o bloqueio seguro permanece (nada e autorizado silenciosamente).

### Recuperacao de instalacao existente (repositorio clonado / arquivos locais perdidos)
- `.\setup.ps1` (ou `.\setup.ps1 -N8nOnly`) recupera automaticamente, sem destruir dados:
  - `.env.local`: se ausente e houver volume persistente, recupera a `N8N_ENCRYPTION_KEY` do container
    existente e a valida contra a configuracao do volume; **nunca gera nova chave** havendo volume.
  - `local/auth/settings.json`: se ausente e a credencial de automacao persistir no volume, decifra a
    credencial com a chave do volume e recria o arquivo.
  - Workflows publicados: **preservados** (nao despublica, nao reimporta). As mensagens finais refletem
    o estado real (ativos/publicados e politica), sem afirmar generically que estao desativados.
  - Autorizacao de automacoes: solicitada interativamente, se necessario.
- Se a chave nao puder ser comprovada, o processo interrompe sem substituir segredos; restaure o backup.

### Solucao de problemas comuns
- `.\setup.ps1 -CheckOnly` / `.\start.ps1 -CheckOnly`: diagnostico **somente leitura**, com pendencias
  individuais (conta proprietaria, credencial da API, credencial SMTP, workflow de SLA, workflow de
  inatividade, automacao ativa sem autorizacao, chave de criptografia, container). Nao cria marcadores.
- "Preparo n8n incompleto": execute `.\setup.ps1`.
- "Workflow ativo/publicado encontrado" / prompt de autorizacao: responda `S` para autorizar (cria o
  marcador) ou `N` para recusar (interrompe com seguranca).
- "Configuracao Docker desatualizada": `.\setup.ps1` recria apenas o servico afetado (volumes preservados).
- "Volume n8n existente sem .env.local": o setup recupera do container; sem container, restaure o backup.
