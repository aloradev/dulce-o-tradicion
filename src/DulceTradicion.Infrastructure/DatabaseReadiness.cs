using Microsoft.Extensions.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Npgsql;

namespace DulceTradicion.Infrastructure;

public static class InfrastructureRegistration
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddDbContext<OperationsDbContext>(options =>
        {
            var value = configuration.GetConnectionString("Dulce");
            options.UseNpgsql(string.IsNullOrWhiteSpace(value) ? (string?)null : PostgresConnectionSettings.Normalize(value));
        });
        services.AddHealthChecks().AddCheck<DatabaseReadiness>("postgres", tags: ["ready"],
            timeout: TimeSpan.FromSeconds(5));
        services.AddOptions<DatabaseOptions>().Configure(options =>
            options.ConnectionString = configuration.GetConnectionString("Dulce"));
        return services;
    }
}

internal sealed class DatabaseOptions
{
    public string? ConnectionString { get; set; }
}

internal sealed class DatabaseReadiness(Microsoft.Extensions.Options.IOptions<DatabaseOptions> options) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(options.Value.ConnectionString))
            return HealthCheckResult.Unhealthy("Database connection is not configured.");

        string connectionString;
        try
        {
            connectionString = PostgresConnectionSettings.Normalize(options.Value.ConnectionString);
        }
        catch (FormatException)
        {
            return HealthCheckResult.Unhealthy("Invalid PostgreSQL connection settings.");
        }
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = new NpgsqlCommand("SELECT 1", connection);
        await command.ExecuteScalarAsync(cancellationToken);
        return HealthCheckResult.Healthy();
    }
}
