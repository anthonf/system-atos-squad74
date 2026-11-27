# Autenticação e autorização da API

Referência do comportamento atual da API do SupportAtos. Descreve os dois mecanismos de entrada — **JWT interno da equipe** e **API keys de integração** — e as policies que protegem os endpoints.

> Documentos relacionados: [visão geral da API](README.md) · [autenticação própria — Fase 3](../desenvolvimento/autenticacao-fase3.md) · [auditoria de autenticação](../desenvolvimento/auditoria-autenticacao-backend.md) · [contrato histórico RF10](../historico/contrato-integracao-rf10.md).

## Visão geral

| Mecanismo | Header | Uso |
|---|---|---|
| JWT Bearer | `Authorization: Bearer <token>` | Equipe interna: Admin, Supervisor e Agente |
| API key | `X-Api-Key: <chave>` | Portal do cliente e automações servidor a servidor |

Toda identidade autenticada é convertida em um `PortalUserContext`, armazenado em `HttpContext.Items` e consumido pelos casos de uso por meio de `ICurrentUser`.

As API keys são armazenadas apenas como hash SHA-256 na configuração. O valor em texto puro nunca deve ser versionado.

## Login interno da equipe

A equipe interna usa e-mail e senha próprios. O fluxo fica em `AuthController` e `AuthService`.

| Rota | Comportamento |
|---|---|
| `POST /api/auth/ativar` | Define a primeira senha a partir de um convite de ativação de uso único. Responde `204`. |
| `POST /api/auth/login` | Autentica `{ email, senha }`, devolve o JWT e define o refresh token em cookie `HttpOnly`. |
| `POST /api/auth/refresh` | Renova o JWT usando o cookie e rotaciona o refresh token. |
| `POST /api/auth/logout` | Revoga o refresh token e remove o cookie. |

Características:

- JWT assinado em **RS256** com `Auth:PrivateKeyPem`; validação com a chave pública correspondente em `Sso:PublicKeyPem` ou JWKS.
- O JWT permanece apenas em memória no frontend; o refresh token fica em cookie `HttpOnly`, `Secure` e `SameSite=Lax` por padrão.
- O refresh token é rotacionado a cada renovação. Reutilização dentro da janela é rejeitada; reutilização tardia revoga a cadeia de sucessores.
- Tokens internos são marcados com `tipo=interno`. A cada requisição a API confere no banco se o usuário existe, se a credencial está ativa e se o papel continua autorizado.
- Papel e grupo usados na autorização vêm do banco, não de claims antigas do token.
- Login, refresh, logout e ativação exigem `Origin`/`Referer` confiável (proteção CSRF). Chamadas sem esses cabeçalhos recebem `403`.
- Senhas usam Argon2id. Tentativas falhas bloqueiam temporariamente a conta conforme `Auth:MaxTentativasFalhas` e `Auth:BloqueioMinutos`.

Configuração principal em `Auth`:

| Chave | Função |
|---|---|
| `Auth:Issuer` | Emissor do JWT interno (deve coincidir com `Sso:Issuer`) |
| `Auth:Audience` | Público do JWT interno (deve coincidir com `Sso:Audience`) |
| `Auth:PrivateKeyPem` | Chave privada RSA para assinar JWTs |
| `Auth:ExpiracaoMinutos` | Validade do JWT (padrão 15) |
| `Auth:RefreshTokenExpiracaoDias` | Validade do refresh token (padrão 7) |
| `Auth:RefreshTokenCookieName` | Nome do cookie (padrão `refresh_token`) |
| `Auth:RefreshTokenCookieSameSite` | `Lax`, `Strict` ou `None` |

## JWT e provisionamento externo

O pipeline também aceita JWTs emitidos por SSO, sem `tipo=interno`. Nesse caso:

1. O `JwtBearer` valida assinatura RS256, issuer, audience, expiração e clock skew.
2. `OnTokenValidated` lê as claims `sub`, `email`, `name`, `grupo_empresa_id`, `grupo_empresa_nome` e `role`.
3. `IUserProvisioningService.ProvisionAsync` faz upsert do grupo e do usuário.
4. O papel do token é convertido para `PapelUsuario` e regravado na identidade.
5. O `PortalUserContext` provisionado é salvo em `HttpContext.Items`.

Configuração em `Sso`: `Issuer`, `Audience`, `JwksUrl` ou `PublicKeyPem`, `ClockSkewSeconds`, `CacheTtlSeconds` e `ClaimNames`.

## API key do portal

Usada para consultar, responder e alterar chamados em nome de um usuário já provisionado.

1. O cliente envia `X-Api-Key` com uma chave de escopo `portal`.
2. O `ApiKeyAuthenticationHandler` calcula o SHA-256 e compara em tempo constante com `ApiKeys:Portal:PrimaryHash` ou `SecondaryHash`.
3. A identidade recebe a claim `scope=portal`.
4. A policy `Portal` ou `PortalOuEquipe` autoriza a requisição.
5. O `PortalUserContextMiddleware` lê `X-Portal-User-Id` e `X-Portal-Group-Id`, busca usuário e grupo por `CodigoExterno`, valida o vínculo e monta o contexto.

Os headers de portal são obrigatórios para requisições de portal que não sejam a abertura de chamado. Se o usuário ou grupo não existir, ou não pertencerem ao mesmo grupo, a API retorna `404`.

### Exceção: abertura de chamado

`POST /api/chamados` não usa os headers `X-Portal-*`. O corpo contém `usuario` e `grupoEmpresa`, e o `AbrirChamadoPortalUseCase` faz o provisionamento:

- usuário e grupo são criados ou atualizados a partir do corpo;
- usuário novo é sempre criado como `Cliente`;
- o papel de usuário existente nunca é alterado pelo portal;
- código externo pertencente a usuário que não é cliente retorna `409`;
- e-mail já pertencente a outro usuário retorna `409`.

## API key de automação

Usada por integrações como o n8n.

- Header: `X-Api-Key`
- Escopo: `automacao`
- Endpoints: `/api/automacao/*` e `/api/webhooks/test`
- Não cria `PortalUserContext` de portal.
- Uma mesma chave não pode ser usada nos escopos `portal` e `automacao`.
- A chave de saída de webhooks (`Webhooks:ApiKey`) deve ser diferente das chaves de entrada.

## Policies e endpoints

| Policy | Autenticação | Regra | Exemplos |
|---|---|---|---|
| `Portal` | API key | `scope=portal` | `POST /api/chamados` |
| `Automacao` | API key | `scope=automacao` | `/api/automacao/*`, `/api/webhooks/test` |
| `Jwt` | JWT | autenticado | `GET /api/usuarios/me` |
| `Equipe` | JWT | Admin, Supervisor ou Agente | `GET /api/usuarios`, atribuir chamado |
| `EquipeAdmin` | JWT | Admin | `POST /api/usuarios`, configuração de SLA |
| `Atribuicao` | JWT | Agente, Supervisor ou Admin | atribuir, repassar e desatribuir chamados |
| `PortalOuEquipe` | API key ou JWT | portal ou papel de equipe | consultar, responder e alterar status de chamados |

A `FallbackPolicy` exige usuário autenticado. Apenas `/health` e `/health/ready` são anônimos.

## Entidades e regras de persistência

| Entidade | Campos principais | Papel na autenticação |
|---|---|---|
| `Usuario` | `Id`, `CodigoExterno`, `Nome`, `Email`, `GrupoEmpresaId`, `Papel` | Usuário provisionado do SSO, do portal ou interno |
| `GrupoEmpresa` | `Id`, `CodigoExterno`, `Nome`, `Tipo`, `GrupoPaiId` | Grupo ao qual o usuário pertence |
| `UsuarioCredencial` | hash Argon2id, estado de ativação e bloqueio | Credencial do login interno |
| `SessaoAutenticacao` | refresh token, expiração, substituição | Rotação e revogação de sessões |
| `ProvisionamentoAudit` | códigos externos, ação, data | Auditoria de criação/atualização no provisionamento |
| `LogAuditoria` | `ChamadoId`, `UsuarioId`, ação, campos alterados | Auditoria de alterações em chamados |

Regras:

- `Usuario.Email`, `Usuario.CodigoExterno` e `GrupoEmpresa.CodigoExterno` são únicos.
- `Usuario` pertence a um `GrupoEmpresa`.
- `PapelUsuario`: `Cliente`, `Agente`, `Supervisor`, `Admin`.

## Configuração e segredos

```json
{
  "Auth": {
    "Issuer": "supportatos-dev",
    "Audience": "supportatos-api",
    "PrivateKeyPem": ""
  },
  "Sso": {
    "Issuer": "supportatos-dev",
    "Audience": "supportatos-api",
    "JwksUrl": "",
    "PublicKeyPem": ""
  },
  "ApiKeys": {
    "Portal": { "PrimaryHash": "", "SecondaryHash": "" },
    "Automacao": { "PrimaryHash": "", "SecondaryHash": "" }
  }
}
```

- Segredos devem vir de user-secrets ou variáveis de ambiente.
- `appsettings.json` mantém apenas placeholders.
- `PrimaryHash` e `SecondaryHash` permitem rotação sem downtime.
- Hashes devem ter 64 caracteres hexadecimais (SHA-256).
- Fora de `Development`/`Testing`, a API key do portal é obrigatória.

Gerar uma chave:

```powershell
dotnet run --project src/backend/src/SupportAtos.Api -- --generate-api-key --escopo portal
dotnet run --project src/backend/src/SupportAtos.Api -- --generate-api-key --escopo automacao
```

O comando exibe a chave uma única vez e o hash que deve ser configurado.

## Rate limit e pipeline

O rate limiter permite 120 requisições por minuto por IP para requisições com API key e bloqueia temporariamente após 10 falhas de autenticação no mesmo minuto.

Ordem do pipeline:

```text
ExceptionHandling
SecurityHeaders
SecurityRateLimit
StatusCodePages
CORS
HSTS/HTTPS (fora de Development/Testing)
Swagger (apenas Development)
Authentication
RateLimiter
Authorization
PortalUserContextMiddleware
HealthChecks / Controllers
```

O `PortalUserContextMiddleware` roda depois de `Authorization` para que as claims da API key já estejam disponíveis em `HttpContext.User`.

## Códigos de resposta

| Situação | Status |
|---|---|
| Token ou API key ausente/inválida | `401` |
| Autenticado, mas sem escopo ou papel necessário | `403` |
| Headers ou corpo inválidos | `400` |
| Usuário/grupo do portal não encontrado ou incompatível | `404` |
| Conflito de e-mail, código externo ou papel | `409` |
| Limite de requisições/falhas excedido | `429` |
| Falha de infraestrutura ou provisionamento | `500` |

## Testes

- `SessaoApiTests`: validação do JWT, claims e provisionamento.
- `SupportAtosApiTests`: fluxos de portal, API keys e policies da equipe.
- `ApiKeySecurityTests`: hash, comparação e validação de configuração.
- `AuthSecurityTests` e `AuthServiceTests`: login interno, rotação, reuso e CSRF.

```powershell
dotnet build src/backend/SupportAtos.slnx --nologo
dotnet test src/backend/SupportAtos.slnx --nologo
.\src\backend\tests\SupportAtos.Qa.Tests\run-qa.ps1 -Group ALL
```

## Arquivos de referência

- `src/backend/src/SupportAtos.Api/Authentication/AuthenticationSetup.cs`
- `src/backend/src/SupportAtos.Api/Authentication/ApiKeyAuthenticationHandler.cs`
- `src/backend/src/SupportAtos.Api/Authentication/PortalUserResolver.cs`
- `src/backend/src/SupportAtos.Api/Controllers/AuthController.cs`
- `src/backend/src/SupportAtos.Api/Middleware/PortalUserContextMiddleware.cs`
- `src/backend/src/SupportAtos.Application/Services/UserProvisioningService.cs`
- `src/backend/src/SupportAtos.Api/Program.cs`
