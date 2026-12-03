using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class SupplierPurchases : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "supplier_purchases",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    SupplierId = table.Column<Guid>(type: "uuid", nullable: false),
                    SupplierName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    SalesOrderId = table.Column<Guid>(type: "uuid", nullable: false),
                    SupplierReference = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_supplier_purchases", x => x.Id);
                    table.ForeignKey(
                        name: "FK_supplier_purchases_sales_orders_SalesOrderId",
                        column: x => x.SalesOrderId,
                        principalSchema: "dulce",
                        principalTable: "sales_orders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_supplier_purchases_suppliers_SupplierId",
                        column: x => x.SupplierId,
                        principalSchema: "dulce",
                        principalTable: "suppliers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "supplier_purchase_lines",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SalesOrderLineId = table.Column<Guid>(type: "uuid", nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false),
                    UnitCost = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    PurchaseId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_supplier_purchase_lines", x => x.Id);
                    table.CheckConstraint("CK_supplier_purchase_lines_amount", "\"Quantity\" BETWEEN 1 AND 100000 AND \"UnitCost\" > 0");
                    table.ForeignKey(
                        name: "FK_supplier_purchase_lines_sales_order_lines_SalesOrderLineId",
                        column: x => x.SalesOrderLineId,
                        principalSchema: "dulce",
                        principalTable: "sales_order_lines",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_supplier_purchase_lines_supplier_purchases_PurchaseId",
                        column: x => x.PurchaseId,
                        principalSchema: "dulce",
                        principalTable: "supplier_purchases",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_supplier_purchase_lines_PurchaseId_SalesOrderLineId",
                schema: "dulce",
                table: "supplier_purchase_lines",
                columns: new[] { "PurchaseId", "SalesOrderLineId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_supplier_purchase_lines_SalesOrderLineId",
                schema: "dulce",
                table: "supplier_purchase_lines",
                column: "SalesOrderLineId");

            migrationBuilder.CreateIndex(
                name: "IX_supplier_purchases_Number",
                schema: "dulce",
                table: "supplier_purchases",
                column: "Number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_supplier_purchases_SalesOrderId",
                schema: "dulce",
                table: "supplier_purchases",
                column: "SalesOrderId");

            migrationBuilder.CreateIndex(
                name: "IX_supplier_purchases_SupplierId",
                schema: "dulce",
                table: "supplier_purchases",
                column: "SupplierId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "supplier_purchase_lines",
                schema: "dulce");

            migrationBuilder.DropTable(
                name: "supplier_purchases",
                schema: "dulce");
        }
    }
}
