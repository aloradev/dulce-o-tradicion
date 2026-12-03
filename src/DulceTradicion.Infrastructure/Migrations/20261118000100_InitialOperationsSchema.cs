using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace DulceTradicion.Infrastructure.Migrations;

[DbContext(typeof(OperationsDbContext))]
[Migration("20261118000100_InitialOperationsSchema")]
public sealed class InitialOperationsSchema : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.EnsureSchema(name: "dulce");

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Keep the namespace: it may have existed before this migration.
    }

    protected override void BuildTargetModel(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema("dulce")
            .HasAnnotation("ProductVersion", "10.0.8")
            .HasAnnotation("Relational:MaxIdentifierLength", 63);
        modelBuilder.UseIdentityByDefaultColumns();
    }
}
