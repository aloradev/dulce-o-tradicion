using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class DeliveryIncidents : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "delivery_incidents",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SalesOrderId = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordedById = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Reason = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    Details = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_delivery_incidents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_delivery_incidents_sales_orders_SalesOrderId",
                        column: x => x.SalesOrderId,
                        principalSchema: "dulce",
                        principalTable: "sales_orders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_delivery_incidents_staff_accounts_RecordedById",
                        column: x => x.RecordedById,
                        principalSchema: "dulce",
                        principalTable: "staff_accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_delivery_incidents_RecordedById",
                schema: "dulce",
                table: "delivery_incidents",
                column: "RecordedById");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_incidents_SalesOrderId_RecordedAt_Id",
                schema: "dulce",
                table: "delivery_incidents",
                columns: new[] { "SalesOrderId", "RecordedAt", "Id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "delivery_incidents",
                schema: "dulce");
        }
    }
}
