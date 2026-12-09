using DulceTradicion.Api;
using DulceTradicion.Infrastructure;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
if (builder.Environment.IsDevelopment() && builder.Configuration["DevelopmentKeyDirectory"] is { Length: > 0 } keyDirectory)
{
    builder.Services.AddDataProtection().PersistKeysToFileSystem(new DirectoryInfo(keyDirectory));
}
builder.Services.AddProblemDetails(options =>
{
    options.CustomizeProblemDetails = context =>
    {
        if (context.ProblemDetails.Status is not >= 500 ||
            !context.HttpContext.Request.Path.StartsWithSegments("/api/orders"))
            return;

        context.ProblemDetails.Extensions.TryAdd("traceId",
            System.Diagnostics.Activity.Current?.Id ?? context.HttpContext.TraceIdentifier);
        var exception = context.HttpContext.Features.Get<IExceptionHandlerFeature>()?.Error;
        for (var cause = exception; cause is not null; cause = cause.InnerException)
        {
            if (cause is PostgresException postgres)
            {
                if (postgres.SqlState is PostgresErrorCodes.UndefinedTable or PostgresErrorCodes.UndefinedColumn or PostgresErrorCodes.InvalidSchemaName)
                    context.ProblemDetails.Extensions["code"] = "database_schema";
                break;
            }
            if (cause is NpgsqlException { InnerException: System.Net.Sockets.SocketException or TimeoutException })
            {
                context.ProblemDetails.Extensions["code"] = "database_connection";
                break;
            }
        }
    };
});
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddSessionAccess();

var app = builder.Build();
if (args.Contains("--create-dev-admin", StringComparer.Ordinal))
{
    if (!app.Environment.IsDevelopment())
        throw new InvalidOperationException("Admin setup requires Development.");
    using var scope = app.Services.CreateScope();
    var users = scope.ServiceProvider.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<StaffAccount>>();
    var name = app.Configuration["DevAdmin:UserName"]?.Trim();
    var password = app.Configuration["DevAdmin:Password"];
    if (string.IsNullOrWhiteSpace(name) || name.Length > 256 || string.IsNullOrWhiteSpace(password) || password.Length > 1024)
        throw new InvalidOperationException("Configure DevAdmin:UserName and DevAdmin:Password in development secrets.");
    var existing = await users.FindByNameAsync(name);
    if (existing is null)
    {
        var result = await users.CreateAsync(new StaffAccount { UserName = name, Role = StaffRole.Admin }, password);
        if (!result.Succeeded)
            throw new InvalidOperationException(string.Join(", ", result.Errors.Select(error => error.Code)));
    }
    else if (existing.Role != StaffRole.Admin)
        throw new InvalidOperationException("An account with another role already uses this name.");
    return;
}
app.UseExceptionHandler();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false }).AllowAnonymous();
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") }).AllowAnonymous();
app.MapSession();
app.MapCustomers();
app.MapSuppliers();
app.MapCatalog();
app.MapClientPrices();
app.MapQuotes();
app.MapOrders();
app.MapReceivables();
app.MapDashboard();
app.MapDeliveries();
app.MapPurchases();
app.MapInventory();
app.MapStaff();
app.Run();
