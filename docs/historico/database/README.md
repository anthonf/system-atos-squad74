# Banco de dados — registros históricos

Estes SQLs são preservados integralmente para rastreabilidade, sem uso no onboarding. A fonte oficial do schema são as migrations EF Core. Classificação, riscos e procedimento atual: [Banco de dados](../../desenvolvimento/banco-de-dados.md).

| Caminho anterior | Arquivo preservado | Uso |
|---|---|---|
| `database/atos_capital_postgresql.sql` | [atos_capital_postgresql.sql](atos_capital_postgresql.sql) | DDL histórico destrutivo, incompatível com a evolução atual |
| `src/backend/database/seed.sql` | [seed.sql](seed.sql) | Seed de demonstração obsoleto, com tabela `sla_categoria` |

Os bytes dos arquivos movidos foram preservados. Referências antigas em manifests de integridade e registros de execução continuam descrevendo o checkout da época. `seed_mock.sql`, `seed_chamados_exemplo.sql`, o SQL do diagrama e ambos os Composes permanecem em seus locais; os motivos estão no guia atual. Não executar os exemplos históricos de importação SQL.
