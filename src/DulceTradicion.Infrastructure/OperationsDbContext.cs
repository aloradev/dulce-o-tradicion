using Microsoft.EntityFrameworkCore;

namespace DulceTradicion.Infrastructure;

public sealed class OperationsDbContext(DbContextOptions<OperationsDbContext> options) : DbContext(options)
{
    public DbSet<StaffAccount> StaffAccounts => Set<StaffAccount>();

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
    }
}
