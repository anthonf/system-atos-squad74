using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportAtos.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AdicionarLeituraNotificacaoSla : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "lida_em",
                table: "alerta_sla_entrega",
                type: "timestamp",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_alerta_sla_entrega_destinatario_id_canal_criado_em_id",
                table: "alerta_sla_entrega",
                columns: new[] { "destinatario_id", "canal", "criado_em", "id" },
                descending: new[] { false, false, true, true });

            migrationBuilder.CreateIndex(
                name: "IX_entrega_sla_painel_nao_lida",
                table: "alerta_sla_entrega",
                column: "destinatario_id",
                filter: "canal = 'Painel' AND lida_em IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_alerta_sla_entrega_destinatario_id_canal_criado_em_id",
                table: "alerta_sla_entrega");

            migrationBuilder.DropIndex(
                name: "IX_entrega_sla_painel_nao_lida",
                table: "alerta_sla_entrega");

            migrationBuilder.DropColumn(
                name: "lida_em",
                table: "alerta_sla_entrega");
        }
    }
}
