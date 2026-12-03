using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DulceTradicion.IntegrationTests;

public class PersistenceRegistrationTests
{
    [Fact]
    public void ContextIsScopedAndCanGenerateInitialMigrationWithoutConnecting()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(
            new Dictionary<string, string?> { ["ConnectionStrings:Dulce"] = "Host=localhost;Database=sample" }).Build();
        using var services = new ServiceCollection().AddInfrastructure(configuration).BuildServiceProvider();
        using var first = services.CreateScope();
        using var second = services.CreateScope();
        var context = first.ServiceProvider.GetRequiredService<OperationsDbContext>();
        Assert.Same(context, first.ServiceProvider.GetRequiredService<OperationsDbContext>());
        Assert.NotSame(context, second.ServiceProvider.GetRequiredService<OperationsDbContext>());
        Assert.Contains("20261118000100_InitialOperationsSchema", context.Database.GetMigrations());
        Assert.False(context.Database.HasPendingModelChanges());
        Assert.Contains("dulce", context.GetService<IMigrator>().GenerateScript());
    }
}
