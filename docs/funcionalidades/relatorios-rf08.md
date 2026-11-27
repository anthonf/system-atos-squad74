# Relatórios gerenciais — RF08

O painel apresenta indicadores e relatórios a partir dos chamados disponíveis no frontend. Os filtros combinam grupo/empresa, produto, categoria e período de abertura, com as datas inicial e final inclusivas. É possível limpar os filtros; um período invertido é sinalizado e não produz resultados. Para o perfil cliente, o conjunto é limitado ao grupo da sessão e não há seleção de grupo.

Os indicadores incluem total, resolvidos e chamados próximos do SLA. A distribuição por produto pode ser exibida em barras verticais, barras horizontais ou gráfico de rosca; também há recorrência por categoria.

A exportação gera no navegador um arquivo Excel `.xlsx` com os chamados filtrados e autorizados, incluindo identificação, grupo, produto, categoria, prioridade, status, agente, abertura e apuração de resposta e resolução do SLA. A planilha contém cabeçalho fixo, autofiltro, datas formatadas e cores para os estados de SLA. A exportação fica desabilitada sem resultados ou enquanto está em andamento.

Consulte [Funcionalidades](README.md) e [README do frontend](../../src/frontend/README.md). O requisito acadêmico original permanece em [Requisitos](../02-requisitos.md).
