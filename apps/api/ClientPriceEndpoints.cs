using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class ClientPriceEndpoints
{
    internal static void MapClientPrices(this WebApplication app)
    {
        var group = app.MapGroup("/api/client-prices").RequireAuthorization(nameof(StaffRole.Admin));
        group.MapGet("", ListAsync);
        group.MapPost("", SaveAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
    }

    private static async Task<IResult> ListAsync(Guid customerId, int? page, string? search,
        OperationsDbContext db, CancellationToken ct)
    {
        const int pageSize = 20;
        var currentPage = page ?? 1;
        if (customerId == Guid.Empty || currentPage is < 1 or > int.MaxValue / pageSize || search?.Length > 200)
            return Results.BadRequest();

        var query = db.ClientPrices.AsNoTracking().Where(x => x.CustomerId == customerId);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            var pattern = $"%{term}%";
            query = query.Where(x => EF.Functions.ILike(x.Product.Name, pattern, "\\") ||
                EF.Functions.ILike(x.Product.Sku, pattern, "\\"));
        }
        var prices = await query
            .OrderBy(x => x.Product.Name).ThenBy(x => x.ProductId)
            .Skip((currentPage - 1) * pageSize).Take(pageSize + 1)
            .Select(x => new PriceRow(x.ProductId, x.Product.Name, x.Product.Sku, x.Product.Active,
                x.UnitPrice, x.Version)).ToListAsync(ct);
        return Results.Ok(new { items = prices.Take(pageSize), hasNext = prices.Count > pageSize });
    }

    private static async Task<IResult> SaveAsync(PriceInput input, OperationsDbContext db, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        if (input.CustomerId == Guid.Empty) errors["customerId"] = ["Selecciona un cliente."];
        if (input.ProductId == Guid.Empty) errors["productId"] = ["Selecciona un producto."];
        if (input.UnitPrice <= 0 || input.UnitPrice > 9_999_999_999.99m ||
            decimal.Round(input.UnitPrice, 2) != input.UnitPrice)
            errors["unitPrice"] = ["Captura un precio mayor a cero con hasta dos decimales."];
        if (errors.Count > 0) return Results.ValidationProblem(errors);
        if (!await db.Customers.AnyAsync(x => x.Id == input.CustomerId && x.Active, ct))
            errors["customerId"] = ["Selecciona un cliente activo."];
        if (!await db.Products.AnyAsync(x => x.Id == input.ProductId && x.Active, ct))
            errors["productId"] = ["Selecciona un producto activo."];
        if (errors.Count > 0) return Results.ValidationProblem(errors);

        var price = await db.ClientPrices.FindAsync([input.CustomerId, input.ProductId], ct);
        if (price is null)
        {
            if (input.Version.HasValue) return Results.NotFound();
            db.ClientPrices.Add(new ClientPrice
            {
                CustomerId = input.CustomerId, ProductId = input.ProductId, UnitPrice = input.UnitPrice
            });
        }
        else
        {
            if (!input.Version.HasValue)
                return Results.Conflict(new { message = "Ya existe un precio para este producto. Selecciónalo en la lista para editarlo." });
            if (price.Version != input.Version) return Changed();
            price.UnitPrice = input.UnitPrice;
            price.Version = Guid.NewGuid();
        }
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Changed(); }
        catch (DbUpdateException error) when (error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return Changed();
        }
        return Results.NoContent();
    }

    private static IResult Changed() => Results.Conflict(new { message = "El precio cambió. Cancela la edición y vuelve a abrirlo." });

    internal sealed record PriceInput(Guid CustomerId, Guid ProductId, decimal UnitPrice, Guid? Version);
    private sealed record PriceRow(Guid ProductId, string ProductName, string Sku, bool Active, decimal UnitPrice, Guid Version)
    {
        public Guid Id => ProductId;
    }
}
