**ATOS  
SUPPORT HUB**

**README E MANUAL DE EXECUÇÃO  
E IMPLANTAÇÃO**

Guia consolidado para desenvolvimento local, configuração, testes e preparação de publicação.

| **IDENTIFICAÇÃO**           | **INFORMAÇÃO**                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------- |
| Projeto                     | Atos Support Hub — Unidade de Bank / Atos Capital                                      |
| Equipe                      | Squad 74 — Residência de Software (Tecnologia — UNIT)                                  |
| Tecnologias registradas     | C#/.NET 10, React, PostgreSQL e integração por webhooks; n8n na arquitetura do projeto |
| Responsabilidade documental | README e manual de execução/implantação                                                |
| Data desta versão           | 16 de novembro de 2026                                                                 |
| Status                      | Versão de trabalho para validação técnica antes da publicação                          |

**Escopo e cautela**

Este arquivo foi preparado a partir da documentação de projeto enviada pela equipe. O repositório informado como oficial é FluixIT/system-atos-squad74, mas a consulta automatizada retornou 404 nesta sessão. Por isso, URLs de produção, provedor de hospedagem e credenciais reais não são declarados como confirmados.

_Documento independente do GitHub. Não altera arquivos, branches, commits ou pull requests._

# 1. README — apresentação do projeto

O Atos Support Hub é uma plataforma web de suporte técnico concebida para centralizar o atendimento da Unidade de Bank da Atos Capital. O projeto busca substituir o fluxo atualmente apoiado no GLPI, oferecendo abertura e acompanhamento de chamados, organização da fila interna, controle do ciclo de vida, SLA, registros e integração com o Portal Atos Capital.

## 1.1 Objetivos e escopo do MVP

O MVP documentado concentra-se nos requisitos essenciais RF01 a RF10:

| **Requisito** | **Capacidade prevista**                                     |
| ------------- | ----------------------------------------------------------- |
| RF01–RF02     | Criar chamado via API e consultar status/histórico público. |
| RF03–RF04     | Atribuir chamados e controlar as transições de estado.      |
| RF05–RF06     | Registrar notas internas e emitir eventos por webhook.      |
| RF07–RF09     | Definir/monitorar SLA, produzir relatórios e gerar alertas. |
| RF10          | Sincronizar usuário e grupo empresa por SSO/JWT.            |

O ciclo de vida previsto é: ABERTO → EM_ANDAMENTO → AGUARDANDO_CLIENTE → RESOLVIDO → FECHADO. Transições inválidas devem ser recusadas pela API.

**Fora do MVP nesta edição**

E-mail inbound, WhatsApp, triagem por IA, base de conhecimento/FAQ e CSAT estão documentados como evoluções futuras (RN18). Não há integração de IA implementada comprovada no material analisado.

## 1.2 Arquitetura e tecnologias

- Frontend web: React, executado localmente com Node.js/npm e Vite.
- Backend: API REST em C#/.NET, com autenticação JWT e API keys por escopo.
- Persistência: PostgreSQL, com migrations e scripts SQL de apoio.
- Integração: Portal Atos Capital, SSO/JWT e webhooks; n8n aparece na arquitetura de automação do projeto.

## 1.3 Repositório oficial

Endereço indicado pela equipe:

<https://github.com/FluixIT/system-atos-squad74>

A consulta automatizada não conseguiu abrir esse endereço (retorno 404). O link é mantido conforme a indicação da equipe, mas a branch padrão, a estrutura atual, os scripts disponíveis e os arquivos de implantação precisam ser conferidos diretamente por um integrante com acesso ao repositório.

# 2. Preparação do ambiente local

## 2.1 Pré-requisitos

| **Componente**                      | **Uso**                                                         |
| ----------------------------------- | --------------------------------------------------------------- |
| .NET SDK 10                         | Compilar e executar a API e os projetos de teste.               |
| Docker Desktop ou PostgreSQL nativo | Disponibilizar o banco local.                                   |
| Node.js e npm                       | Instalar dependências e iniciar o frontend.                     |
| dotnet-ef                           | Aplicar migrations do Entity Framework.                         |
| PowerShell                          | Executar os comandos de configuração e os scripts documentados. |

## 2.2 Obter o código

Após confirmar que o usuário possui acesso ao repositório oficial, clonar o projeto e entrar na pasta raiz:

```
git clone https://github.com/FluixIT/system-atos-squad74.git
cd system-atos-squad74
```

O endereço acima corresponde ao repositório indicado pela equipe. A execução do clone depende da permissão concedida no GitHub.

## 2.3 Subir o PostgreSQL pelo Docker Compose

```
docker compose -f src/backend/docker-compose.yml up -d
```

A documentação técnica registra a seguinte connection string padrão do Compose:

```
Host=localhost;Port=5433;Database=supportatos;Username=admin;Password=supportatos
```

**Atenção à senha local**

A combinação acima é descrita apenas como padrão de ambiente de desenvolvimento do Compose. Não reutilize usuário, senha, porta ou volume local em produção. A senha do PostgreSQL pode permanecer gravada no volume criado na primeira inicialização; alterar POSTGRES_PASSWORD no Compose não altera automaticamente a senha de um volume existente.

## 2.4 Configurar o segredo de conexão

```
dotnet user-secrets set "ConnectionStrings:DefaultConnection" `
  "Host=localhost;Port=5433;Database=supportatos;Username=admin;Password=supportatos" `
  --project src/backend/src/SupportAtos.Api
```

Segredos devem permanecer em user-secrets ou variáveis de ambiente. O material do projeto orienta manter apenas valores neutros/placeholders nos arquivos appsettings versionados.

# 3. Banco de dados e API

## 3.1 Aplicar migrations e dados iniciais

```
dotnet tool install --global dotnet-ef

dotnet ef database update `
  --project src/backend/src/SupportAtos.Infrastructure `
  --startup-project src/backend/src/SupportAtos.Api
```

A documentação informa que o seed.sql cria categorias de SLA necessárias para a abertura de chamados. O seed_mock.sql é identificado como legado do modo sem autenticação.

```
Get-Content .\src\backend\database\seed.sql -Raw | `
  docker exec -i supportatos-db psql -U admin -d supportatos
```

## 3.2 Chave JWT de desenvolvimento

```
dotnet run --project src/backend/tools/SupportAtos.TokenMinter -- generate

$pem = Get-Content -LiteralPath "src/backend/tools/SupportAtos.TokenMinter/keys/dev-public.pem" -Raw
dotnet user-secrets set "Sso:PublicKeyPem" $pem --project src/backend/src/SupportAtos.Api

dotnet run --project src/backend/src/SupportAtos.Api -- --check-dev-auth
```

O material técnico registra os valores padrão do ambiente de desenvolvimento como issuer supportatos-dev e audience supportatos-api. A chave privada gerada é material sensível: mantenha-a local, não a versione e não a reutilize em produção.

## 3.3 Configuração de autenticação e segredos

O comportamento descrito para a API utiliza JWT e API keys com hashes SHA-256. Fora dos ambientes Development e Testing, a API key do escopo Portal é obrigatória. Os hashes devem conter 64 caracteres hexadecimais. O projeto prevê PrimaryHash e SecondaryHash para permitir rotação de chaves.

```
{
  "Sso": {
    "Issuer": "",
    "Audience": "",
    "JwksUrl": "",
    "PublicKeyPem": ""
  },
  "ApiKeys": {
    "Portal": { "PrimaryHash": "", "SecondaryHash": "" },
    "Automacao": { "PrimaryHash": "", "SecondaryHash": "" }
  }
}
```

Exemplo estrutural, não valores para copiar. Os nomes e valores efetivamente aceitos devem ser confrontados com a configuração do repositório oficial antes da publicação. A chave bruta gerada é exibida uma única vez pelo comando abaixo; guarde-a em cofre de segredos e configure apenas o hash no ambiente da API:

```
dotnet run --project src/backend/src/SupportAtos.Api -- --generate-api-key --escopo portal
```

**Não versionar segredos**

Nunca incluir chave bruta, JWT, senha de banco ou chave privada em README, documentação pública, appsettings versionado, commits ou screenshots. Em caso de exposição, remover do arquivo não basta: a credencial deve ser rotacionada e os consumidores atualizados.

## 3.4 Iniciar e verificar a API

```
dotnet run --project src/backend/src/SupportAtos.Api --launch-profile http
```

| **Recurso local**              | **Endereço**                    |
| ------------------------------ | ------------------------------- |
| API                            | <http://localhost:5177>         |
| Health check                   | <http://localhost:5177/health>  |
| Swagger (ambiente Development) | <http://localhost:5177/swagger> |
| Usuário autenticado            | GET /api/usuarios/me            |

# 4. Frontend e validação local

## 4.1 Iniciar o frontend

```
cd src/frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

Configuração local registrada no material do projeto:

```
VITE_API_URL=http://localhost:5177
VITE_API_TOKEN=
```

VITE_API_URL deve apontar para a origem/base da API local, sem acrescentar manualmente /api ao final, conforme o exemplo documentado.

## 4.2 Limitação de autenticação no frontend

**Limitação que deve ser comunicada**

O documento técnico informa que o login atual do frontend ainda é mockado e não grava o JWT. Portanto, uma sessão visual iniciada pela tela de login não comprova autenticação funcional com a API. Para testar chamadas reais no ambiente local, é necessário fornecer um token válido por VITE_API_TOKEN ou pela chave atos_token no sessionStorage.

```
sessionStorage.setItem('atos_token', 'TOKEN_JWT_VALIDO')
```

## 4.3 Emitir token de teste local

```
.\src\backend\scripts\mint-token.ps1 `
  -Sub agente-teste `
  -Email agente.teste@atos.com `
  -Name "Agente Teste" `
  -GrupoId grupo-teste `
  -GrupoNome "Grupo Teste" `
  -Papel Agente
```

O script copia o token para a área de transferência. No Swagger, em ambiente Development, use Authorize e cole apenas o JWT. O exemplo é uma identidade de desenvolvimento gerada localmente, não uma conta de produção nem uma senha de login disponibilizada ao público.

## 4.4 Executar build e testes

```
dotnet build src/backend/SupportAtos.slnx --nologo
dotnet test src/backend/SupportAtos.slnx --nologo
.\src\backend\tests\SupportAtos.Qa.Tests\run-qa.ps1 -Group ALL
```

A documentação registra uma execução local com build sem erros/avisos e 99 testes aprovados (34 Application, 47 Integration e 18 QA). Esse registro é histórico e não deve ser interpretado isoladamente como o estado atual de todos os critérios de aceite.

## 4.5 Pendência de qualidade — título obrigatório (issue #74)

Um relatório de QA datado de 03/11/2026, incluído no material do projeto, aponta reprovação para o requisito de título obrigatório na abertura de chamado: os testes de domínio/caso de uso registraram 6 falhas e a suíte de integração registrou 4 falhas. O comportamento observado era aceitar título ausente/vazio, substituir o valor pela categoria e retornar 201 Created, quando o esperado era rejeitar a requisição.

O frontend bloqueava o envio sem assunto na inspeção registrada, mas isso não substituía a validação no domínio, caso de uso e API. Antes de declarar a entrega aprovada, reexecutar os testes após a correção atribuída à issue #74 e anexar a evidência mais recente.

# 5. Preparação para implantação em produção

O material recebido descreve com detalhe a execução local, a configuração de autenticação e os testes. Não confirma, por si só, o provedor atualmente utilizado pelo repositório FluixIT, a URL pública ativa da aplicação, a URL pública da API ou credenciais reais de homologação. Por esse motivo, esta seção é um roteiro de liberação independente de provedor, não uma declaração de que o deploy já está operacional.

## 5.1 Sequência recomendada

1. Confirmar no repositório oficial os projetos de inicialização, scripts de build, branch de deploy e arquivos de infraestrutura vigentes.
2. Provisionar PostgreSQL gerenciado e armazenar a connection string em secret manager/variável segura do provedor.
3. Configurar issuer, audience e endpoint JWKS/chave pública de acordo com o responsável pelo SSO da Atos.
4. Gerar e configurar API keys por escopo usando apenas hashes SHA-256 no backend; manter a chave bruta em cofre seguro.
5. Aplicar migrations de forma controlada e executar os seeds apropriados, após confirmar o procedimento para o ambiente alvo.
6. Publicar a API .NET com HTTPS, health check e origem do frontend autorizada no CORS, conforme a configuração existente no código.
7. Publicar o frontend React e configurar VITE_API_URL para a origem correta da API, sem duplicar o segmento /api.
8. Validar autenticação real, isolamento por grupo, criação/consulta de chamados, webhook, SLA e logs usando contas de homologação autorizadas.
9. Registrar URLs finais, responsável pela operação, versão/commit implantado e evidência dos testes de fumaça.

## 5.2 Variáveis e dados a confirmar

| **Item**                   | **Situação nesta versão**                                                          |
| -------------------------- | ---------------------------------------------------------------------------------- |
| Repositório oficial        | Informado como FluixIT/system-atos-squad74; acesso automatizado retornou 404.      |
| Provedor de hospedagem     | Não confirmado a partir do repositório oficial.                                    |
| URL pública do frontend    | Não confirmada.                                                                    |
| URL pública/base da API    | Não confirmada.                                                                    |
| Health check público       | Rota local documentada como /health; endpoint público não verificado.              |
| Conta de teste de produção | Não fornecida/validada. Não publicar contas inventadas.                            |
| SSO de produção            | Issuer, audience e JWKS devem ser fornecidos/confirmados pelo responsável técnico. |
| API key do Portal          | Obrigatória fora de Development/Testing; configurar hash seguro no ambiente.       |
| Estado atual da issue #74  | Relatório histórico aponta falha; correção e reteste precisam ser confirmados.     |

## 5.3 Critérios mínimos antes de divulgar a URL

- A página pública abre e aponta para a API correta.
- A API responde no endpoint de saúde e consegue acessar o banco.
- O fluxo de autenticação real foi validado com o SSO/credencial de homologação, sem depender do mock de frontend.
- Usuário sem permissão recebe 401/403 conforme o cenário; nenhum dado de outro grupo fica acessível.
- Abertura de chamado rejeita título ausente/vazio e passa nos testes atualizados.
- Os testes automatizados e de integração foram executados no commit candidato à publicação.
- Nenhum segredo ou credencial foi incluído no repositório ou no README.

# 6. Diagnóstico rápido e respostas HTTP

| **HTTP** | **Significado documentado**                             | **Verificação sugerida**                                                            |
| -------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 401      | Token ou API key ausente/inválida.                      | Conferir expiração, assinatura, chave pública, issuer/audience e segredo do escopo. |
| 403      | Autenticado, mas sem escopo ou papel necessário.        | Validar papel/escopo do token e policy exigida pela rota.                           |
| 400      | Headers ou corpo inválidos.                             | Conferir formato e campos obrigatórios.                                             |
| 404      | Usuário/grupo do portal não encontrado ou incompatível. | Conferir IDs externos e headers X-Portal-\*.                                        |
| 409      | Conflito de e-mail, código externo ou papel.            | Verificar duplicidade e vínculos existentes.                                        |
| 429      | Limite de requisições/falhas excedido.                  | Aguardar e verificar origem/volume das requisições.                                 |
| 500      | Falha de infraestrutura ou provisionamento.             | Inspecionar logs da API, banco e execução de migrations.                            |

O material técnico também registra rate limit de 120 requisições por minuto por IP para requisições com API key e bloqueio temporário após 10 falhas de autenticação no mesmo minuto. Confirmar os limites efetivos no código do repositório oficial antes de usá-los como compromisso operacional.

# 7. Texto curto sugerido para o README

**Atos Support Hub**

Plataforma web de suporte técnico para a Unidade de Bank da Atos Capital. O projeto organiza a abertura e o ciclo de vida de chamados, atribuição, notas internas, SLA, relatórios, sincronização de usuários e integração com o Portal Atos Capital. Stack documentada: C#/.NET, React e PostgreSQL, com eventos por webhook.

Para executar localmente, consulte as seções de preparação do PostgreSQL, configuração de user-secrets, migrations, geração da chave JWT de desenvolvimento e inicialização do frontend deste manual. A API utiliza autenticação e autorização; o login simulado do frontend, isoladamente, não autentica chamadas à API.

Antes de publicar endereço de produção, conta de teste ou selo de CI, confirme o deploy e a execução mais recente de build/testes no repositório oficial. Funcionalidades de IA, WhatsApp, e-mail inbound, FAQ e CSAT não devem ser anunciadas como entregues no MVP com base na documentação atual.

Base: arquivo "01.docx" enviado pela equipe (64 páginas), com visão geral, requisitos, arquitetura, configuração da API, execução local, autenticação e QA da issue #74. O repositório oficial foi indicado como FluixIT/system-atos-squad74; a consulta retornou 404 nesta sessão, então provedor de deploy, URLs públicas e contas reais permanecem não confirmados.