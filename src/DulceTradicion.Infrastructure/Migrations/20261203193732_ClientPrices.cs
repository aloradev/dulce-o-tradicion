using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ClientPrices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "client_prices",
                schema: "dulce",
                columns: table => new
                {
                    CustomerId = table.Column<Guid>(type: "uuid", nullable: false),
                    ProductId = table.Column<Guid>(type: "uuid", nullable: false),
                    UnitPrice = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    Version = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_client_prices", x => new { x.CustomerId, x.ProductId });
                    table.CheckConstraint("CK_client_prices_positive", "\"UnitPrice\" > 0");
                    table.ForeignKey(
                        name: "FK_client_prices_customers_CustomerId",
                        column: x => x.CustomerId,
                        principalSchema: "dulce",
                        principalTable: "customers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_client_prices_products_ProductId",
                        column: x => x.ProductId,
                        principalSchema: "dulce",
                        principalTable: "products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_client_prices_ProductId",
                schema: "dulce",
                table: "client_prices",
                column: "ProductId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "client_prices",
                schema: "dulce");
        }
    }
}
