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
