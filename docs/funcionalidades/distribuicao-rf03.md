# Distribuição e especialidades — RF03

A distribuição automática seleciona agentes com credencial ativa e especialidade compatível com a configuração de SLA do chamado. Entre os elegíveis, escolhe a menor carga de chamados abertos ou em andamento; em empate, prevalece o menor ID. Sem agente elegível, o chamado permanece na fila. A atribuição existente é preservada e a operação registra auditoria.

O administrador gerencia especialidades por agente na administração de usuários. Cada especialidade corresponde a uma configuração de SLA identificada por produto, categoria e prioridade; configurações de prioridades distintas precisam ser vinculadas separadamente. A API permite consultar e substituir o conjunto em `/api/agentes/{agenteId}/especialidades`. Alterar especialidades não reatribui chamados existentes.

O n8n recebe o evento de criação e também recupera periodicamente chamados sem agente; a seleção e as regras ficam no backend. O workflow precisa estar configurado e ativo. A confirmação do webhook não garante que o chamado tenha sido atribuído. A atribuição manual continua disponível conforme as permissões do usuário.

Para condições, contratos e configuração, consulte [n8n — distribuição](../../integrations/n8n/distribuicao/README.md) e [API](../api/README.md).

## RBAC e solicitação de desatribuição

A atribuição manual, automática e a desatribuição direta são exclusivas de Admin e Supervisor. Agentes atendem apenas chamados atribuídos a eles e podem solicitar desatribuição com justificativa obrigatória. Consulte a [matriz de permissões e contratos](rbac-desatribuicao.md).

A aceitação executa o mesmo seletor do RF03 dentro da transação da decisão, preservando especialidades, credencial ativa, carga e desempate por ID. Todos os agentes com solicitação aceita para aquele chamado ficam excluídos permanentemente da seleção automática, inclusive na recuperação periódica e atribuição automática acionada por gestores. Atribuições manuais explícitas continuam disponíveis aos gestores.

Sem outro agente elegível, o chamado mantém status, prazos e histórico, fica sem responsável na fila e gera um aviso persistido para cada gestor. A recuperação periódica tenta novamente sem repetir esse aviso. Novas especialidades ou novos agentes elegíveis podem permitir a atribuição posterior.
