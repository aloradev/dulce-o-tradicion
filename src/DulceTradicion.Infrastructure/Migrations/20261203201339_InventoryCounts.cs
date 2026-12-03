using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class InventoryCounts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "inventory_counts",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ProductId = table.Column<Guid>(type: "uuid", nullable: false),
                    CountedById = table.Column<Guid>(type: "uuid", nullable: false),
                    PreviousQuantity = table.Column<long>(type: "bigint", nullable: false),
                    CountedQuantity = table.Column<long>(type: "bigint", nullable: false),
                    Reason = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    CountedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_inventory_counts", x => x.Id);
                    table.CheckConstraint("CK_inventory_counts_quantities", "\"PreviousQuantity\" >= 0 AND \"CountedQuantity\" >= 0");
                    table.ForeignKey(
                        name: "FK_inventory_counts_products_ProductId",
                        column: x => x.ProductId,
                        principalSchema: "dulce",
                        principalTable: "products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_inventory_counts_staff_accounts_CountedById",
                        column: x => x.CountedById,
                        principalSchema: "dulce",
                        principalTable: "staff_accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_inventory_counts_CountedById",
                schema: "dulce",
                table: "inventory_counts",
                column: "CountedById");

            migrationBuilder.CreateIndex(
                name: "IX_inventory_counts_ProductId_CountedAt",
                schema: "dulce",
                table: "inventory_counts",
                columns: new[] { "ProductId", "CountedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "inventory_counts",
                schema: "dulce");
        }
    }
}
