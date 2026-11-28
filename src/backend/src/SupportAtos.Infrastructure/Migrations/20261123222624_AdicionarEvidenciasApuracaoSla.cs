using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportAtos.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AdicionarEvidenciasApuracaoSla : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "resposta_publica_equipe_sla",
                table: "interacao",
                type: "boolean",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "historico_sla_completo",
                table: "chamado",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "resposta_publica_equipe_sla",
                table: "interacao");

            migrationBuilder.DropColumn(
                name: "historico_sla_completo",
                table: "chamado");
        }
    }
}
