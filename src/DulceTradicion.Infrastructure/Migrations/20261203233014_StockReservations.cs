using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class StockReservations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "stock_reservations",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SalesOrderLineId = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordedById = table.Column<Guid>(type: "uuid", nullable: false),
                    PreviousQuantity = table.Column<int>(type: "integer", nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false),
                    RecordedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_stock_reservations", x => x.Id);
                    table.CheckConstraint("CK_stock_reservations_quantity", "\"PreviousQuantity\" BETWEEN 0 AND 100000 AND \"Quantity\" BETWEEN 0 AND 100000 AND \"PreviousQuantity\" <> \"Quantity\"");
                    table.ForeignKey(
                        name: "FK_stock_reservations_sales_order_lines_SalesOrderLineId",
                        column: x => x.SalesOrderLineId,
                        principalSchema: "dulce",
                        principalTable: "sales_order_lines",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_stock_reservations_staff_accounts_RecordedById",
                        column: x => x.RecordedById,
                        principalSchema: "dulce",
                        principalTable: "staff_accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_stock_reservations_RecordedById",
                schema: "dulce",
                table: "stock_reservations",
                column: "RecordedById");

            migrationBuilder.CreateIndex(
                name: "IX_stock_reservations_SalesOrderLineId",
                schema: "dulce",
                table: "stock_reservations",
                column: "SalesOrderLineId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "stock_reservations",
                schema: "dulce");
        }
    }
}
