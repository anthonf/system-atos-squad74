using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportAtos.Infrastructure.Migrations
{
    /// <summary>
    /// Remove os registros inseridos pela importação temporária do dump legado
    /// "ATOS CAPITAL PostgreSQL.txt". O dump é apenas referência histórica;
    /// o banco vivo é governado por estas migrations.
    /// </summary>
    public partial class RemoverDadosLegadosImportados : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
                DELETE FROM public.usuario
                WHERE email IN (
                    'atos@gmail.com',
                    'maria.silva@cliente.com',
                    'joao.pereira@cliente.com',
                    'ana.costa@cliente.com'
                );

                DELETE FROM public.grupo_empresa
                WHERE nome IN (
                    'Atos Capital - Matriz',
                    'Filial Recife',
                    'Filial São Paulo'
                );
            ");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Dados legados não são restauráveis: o dump de origem não contém credenciais.
        }
    }
}
