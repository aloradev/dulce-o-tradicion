using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class SeparatePurchaseStock : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "SalesOrderId",
                schema: "dulce",
                table: "supplier_purchases",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<Guid>(
                name: "SalesOrderLineId",
                schema: "dulce",
                table: "supplier_purchase_lines",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<int>(
                name: "AllocatedQuantity",
                schema: "dulce",
                table: "supplier_purchase_lines",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProductId",
                schema: "dulce",
                table: "supplier_purchase_lines",
                type: "uuid",
                nullable: true);

            migrationBuilder.Sql("""
                UPDATE dulce.supplier_purchase_lines AS purchase_line
                SET "ProductId" = order_line."ProductId", "AllocatedQuantity" = purchase_line."Quantity"
                FROM dulce.sales_order_lines AS order_line
                WHERE purchase_line."SalesOrderLineId" = order_line."Id";
                """);

            migrationBuilder.AlterColumn<int>(
                name: "AllocatedQuantity",
                schema: "dulce",
                table: "supplier_purchase_lines",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "ProductId",
                schema: "dulce",
                table: "supplier_purchase_lines",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_supplier_purchase_lines_ProductId",
                schema: "dulce",
                table: "supplier_purchase_lines",
                column: "ProductId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_supplier_purchase_lines_allocation",
                schema: "dulce",
                table: "supplier_purchase_lines",
                sql: "\"AllocatedQuantity\" BETWEEN 0 AND \"Quantity\" AND (\"SalesOrderLineId\" IS NOT NULL OR \"AllocatedQuantity\" = 0)");

            migrationBuilder.AddForeignKey(
                name: "FK_supplier_purchase_lines_products_ProductId",
                schema: "dulce",
                table: "supplier_purchase_lines",
                column: "ProductId",
                principalSchema: "dulce",
                principalTable: "products",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $$
                BEGIN
                    IF EXISTS (SELECT 1 FROM dulce.supplier_purchases WHERE "SalesOrderId" IS NULL)
                       OR EXISTS (SELECT 1 FROM dulce.supplier_purchase_lines
                                  WHERE "SalesOrderLineId" IS NULL OR "AllocatedQuantity" <> "Quantity") THEN
                        RAISE EXCEPTION 'The previous schema cannot represent purchases for stock or partial order allocations.';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_supplier_purchase_lines_products_ProductId",
                schema: "dulce",
                table: "supplier_purchase_lines");

            migrationBuilder.DropIndex(
                name: "IX_supplier_purchase_lines_ProductId",
                schema: "dulce",
                table: "supplier_purchase_lines");

            migrationBuilder.DropCheckConstraint(
                name: "CK_supplier_purchase_lines_allocation",
                schema: "dulce",
                table: "supplier_purchase_lines");

            migrationBuilder.DropColumn(
                name: "AllocatedQuantity",
                schema: "dulce",
                table: "supplier_purchase_lines");

            migrationBuilder.DropColumn(
                name: "ProductId",
                schema: "dulce",
                table: "supplier_purchase_lines");

            migrationBuilder.AlterColumn<Guid>(
                name: "SalesOrderId",
                schema: "dulce",
                table: "supplier_purchases",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "SalesOrderLineId",
                schema: "dulce",
                table: "supplier_purchase_lines",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);
        }
    }
}
