# Histórico

Registros de fases anteriores, contratos superados e relatórios de implementação. São preservados para rastreabilidade; não descrevem necessariamente o comportamento atual.

| Documento | Conteúdo | Estado |
|---|---|---|
| [Banco de dados](database/README.md) | DDL e seed realocados; correspondência de caminhos | histórico, sem execução no onboarding |
| [Contrato de integração RF10](contrato-integracao-rf10.md) | proposta original de contrato para abertura de chamado com usuário/grupo | superado pelo Swagger e pela implementação atual |
| [Autenticação por API key e JWT](autenticacao-api-key-e-jwt.md) | referência da fase anterior ao login interno por e-mail/senha | histórico; alguns trechos citam SSO, login mock e URLs antigas |
| [Autenticação própria — Fase 3](../desenvolvimento/autenticacao-fase3.md) | implementação do login interno, convite e bootstrap do Admin | vigente |
| [Auditoria da autenticação](../desenvolvimento/auditoria-autenticacao-backend.md) | correções de segurança da autenticação | vigente |
| [Entrega Parcial Takeoff](../05-entrega-parcial-takeoff.md) | documento acadêmico de entrega parcial | preservado no caminho original |

## Por que estes documentos ficam separados

- O contrato RF10 foi escrito antes da implementação completa da autenticação e do upsert; o texto original contém URLs e status da época.
- O documento de autenticação por API key/JWT antecede o login interno. Ele é útil para entender a evolução, mas não deve ser usado como contrato atual.
- Os documentos de Fase 3 e auditoria registram decisões e evidências que continuam válidas.

## Referências atuais

- [Autenticação atual](../api/autenticacao.md)
- [API](../api/README.md)
- [Funcionalidades](../funcionalidades/README.md)
- [Desenvolvimento](../desenvolvimento/README.md)
