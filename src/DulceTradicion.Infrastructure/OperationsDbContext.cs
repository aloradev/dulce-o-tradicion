using Microsoft.EntityFrameworkCore;

namespace DulceTradicion.Infrastructure;

public sealed class OperationsDbContext(DbContextOptions<OperationsDbContext> options) : DbContext(options)
{
    public DbSet<StaffAccount> StaffAccounts => Set<StaffAccount>();
    public DbSet<Customer> Customers => Set<Customer>();

    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<CatalogProduct> Products => Set<CatalogProduct>();
    public DbSet<ProductCategory> ProductCategories => Set<ProductCategory>();
    public DbSet<ClientPrice> ClientPrices => Set<ClientPrice>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema("dulce");
        var account = modelBuilder.Entity<StaffAccount>();
        account.ToTable("staff_accounts");
        account.Property(x => x.UserName).HasMaxLength(256);
        account.Property(x => x.NormalizedUserName).HasMaxLength(256);
        account.HasIndex(x => x.NormalizedUserName).IsUnique();
        account.Property(x => x.Role).HasConversion<string>().HasMaxLength(32);
        account.Property(x => x.Version).IsConcurrencyToken();

        var customer = modelBuilder.Entity<Customer>();
        customer.ToTable("customers", table => table.HasCheckConstraint(
            "CK_customers_credit_days", "\"CreditDays\" BETWEEN 0 AND 365"));
        customer.Property(x => x.LegalName).HasMaxLength(200);
        customer.Property(x => x.TradeName).HasMaxLength(200);
        customer.Property(x => x.TaxId).HasMaxLength(13);
        customer.Property(x => x.Contact).HasMaxLength(200);
        customer.Property(x => x.Address).HasMaxLength(400);
        customer.Property(x => x.Version).IsConcurrencyToken();
        customer.HasIndex(x => new { x.LegalName, x.Id });

        var supplier = modelBuilder.Entity<Supplier>();
        supplier.ToTable("suppliers", table => table.HasCheckConstraint(
            "CK_suppliers_credit_days", "\"CreditDays\" BETWEEN 0 AND 365"));
        supplier.Property(x => x.LegalName).HasMaxLength(200);
        supplier.Property(x => x.TradeName).HasMaxLength(200);
        supplier.Property(x => x.TaxId).HasMaxLength(13);
        supplier.Property(x => x.Contact).HasMaxLength(200);
        supplier.Property(x => x.Address).HasMaxLength(400);
        supplier.Property(x => x.Version).IsConcurrencyToken();
        supplier.HasIndex(x => new { x.LegalName, x.Id });

        var category = modelBuilder.Entity<ProductCategory>();
        category.ToTable("product_categories");
        category.Property(x => x.Name).HasMaxLength(120);
        category.Property(x => x.NormalizedName).HasMaxLength(120);
        category.HasIndex(x => x.NormalizedName).IsUnique();
        category.Property(x => x.Version).IsConcurrencyToken();

        var product = modelBuilder.Entity<CatalogProduct>();
        product.ToTable("products");
        product.Property(x => x.Name).HasMaxLength(200);
        product.Property(x => x.Sku).HasMaxLength(64);
        product.HasIndex(x => x.Sku).IsUnique();
        product.HasIndex(x => new { x.Name, x.Id });
        product.Property(x => x.Version).IsConcurrencyToken();
        product.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);

        var clientPrice = modelBuilder.Entity<ClientPrice>();
        clientPrice.ToTable("client_prices", table =>
            table.HasCheckConstraint("CK_client_prices_positive", "\"UnitPrice\" > 0"));
        clientPrice.HasKey(x => new { x.CustomerId, x.ProductId });
        clientPrice.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        clientPrice.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        clientPrice.Property(x => x.UnitPrice).HasPrecision(12, 2);
        clientPrice.Property(x => x.Version).IsConcurrencyToken();
    }
}
