using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace DulceTradicion.Api;

internal static class QuoteEndpoints
{
    internal static void MapQuotes(this WebApplication app)
    {
        var quotes = app.MapGroup("/api/quotes").RequireAuthorization(nameof(StaffRole.Admin));
        quotes.MapGet("", List);
        quotes.MapGet("/{id:guid}", Get);
        quotes.MapPost("", (QuoteInput input, OperationsDbContext db, CancellationToken ct) =>
            Save(null, input, db, ct)).AddEndpointFilter(SessionAccess.CheckCsrf);
        quotes.MapPut("/{id:guid}", (Guid id, QuoteInput input, OperationsDbContext db, CancellationToken ct) =>
            Save(id, input, db, ct)).AddEndpointFilter(SessionAccess.CheckCsrf);
        quotes.MapPost("/{id:guid}/confirm", Confirm).AddEndpointFilter(SessionAccess.CheckCsrf);
    }

    private static async Task<IResult> List(int? page, OperationsDbContext db, CancellationToken ct)
    {
        const int pageSize = 20;
        var number = page ?? 1;
        if (number is < 1 or > int.MaxValue / pageSize) return Results.BadRequest();
        var rows = await db.SalesQuotes.AsNoTracking().OrderByDescending(x => x.Number)
            .Skip((number - 1) * pageSize).Take(pageSize + 1)
            .Select(x => new { x.Id, x.Number, x.CustomerName, x.CreatedAt, x.ConfirmedAt,
                Subtotal = x.Lines.Sum(line => line.Quantity * line.UnitPrice) }).ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(pageSize), hasNext = rows.Count > pageSize });
    }

    private static async Task<IResult> Get(Guid id, OperationsDbContext db, CancellationToken ct)
    {
        var quote = await db.SalesQuotes.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == id, ct);
        if (quote is null) return Results.NotFound();
        var orderId = await db.SalesOrders.AsNoTracking().Where(x => x.QuoteId == id)
            .Select(x => (Guid?)x.Id).SingleOrDefaultAsync(ct);
        return Results.Ok(Details(quote, orderId));
    }

    private static async Task<IResult> Save(Guid? id, QuoteInput input, OperationsDbContext db, CancellationToken ct)
    {
        var notes = input.Notes?.Trim();
        if (notes?.Length > 1000) return Invalid("notes", "Captura hasta 1000 caracteres.");
        if (input.Lines is not { Length: >= 1 and <= 100 } ||
            input.Lines.Any(x => x is null || x.ProductId == Guid.Empty || x.Quantity is < 1 or > 100000))
            return Invalid("lines", "Agrega entre 1 y 100 partidas con cantidades enteras de 1 a 100,000.");
        var lines = input.Lines.Select(x => x!).ToArray();
        var productIds = lines.Select(x => x.ProductId).Distinct().ToArray();
        if (productIds.Length != lines.Length) return Invalid("lines", "Cada producto debe aparecer en una sola partida.");

        SalesQuote quote;
        if (id is Guid key)
        {
            var existing = await db.SalesQuotes.Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == key, ct);
            if (existing is null) return Results.NotFound();
            if (existing.ConfirmedAt.HasValue || existing.Version != input.Version) return Changed();
            if (input.CustomerId != existing.CustomerId) return Invalid("customerId", "El cliente del borrador ya está asignado.");
            quote = existing;
        }
        else
        {
            var customerName = await db.Customers.Where(x => x.Id == input.CustomerId && x.Active)
                .Select(x => x.TradeName ?? x.LegalName).SingleOrDefaultAsync(ct);
            if (customerName is null) return Invalid("customerId", "Selecciona un cliente activo.");
            quote = new SalesQuote { CustomerId = input.CustomerId, CustomerName = customerName };
        }

        var originalLines = quote.Lines.ToDictionary(x => x.ProductId);
        var newIds = productIds.Where(productId => !originalLines.ContainsKey(productId)).ToArray();
        var prices = await db.ClientPrices.AsNoTracking()
            .Where(x => x.CustomerId == quote.CustomerId && x.Product.Active && newIds.Contains(x.ProductId))
            .Select(x => new { x.ProductId, x.Product.Sku, x.Product.Name, x.UnitPrice })
            .ToDictionaryAsync(x => x.ProductId, ct);
        if (prices.Count != newIds.Length)
            return Invalid("lines", "Agrega solo productos activos con un precio asignado a este cliente.");

        db.RemoveRange(quote.Lines);
        quote.Lines.Clear();
        foreach (var item in lines)
        {
            if (originalLines.TryGetValue(item.ProductId, out var original))
                quote.Lines.Add(new SalesQuoteLine { ProductId = item.ProductId, Sku = original.Sku,
                    ProductName = original.ProductName, UnitPrice = original.UnitPrice, Quantity = item.Quantity });
            else
            {
                var price = prices[item.ProductId];
                quote.Lines.Add(new SalesQuoteLine { ProductId = item.ProductId, Sku = price.Sku,
                    ProductName = price.Name, UnitPrice = price.UnitPrice, Quantity = item.Quantity });
            }
        }
        quote.Notes = string.IsNullOrEmpty(notes) ? null : notes;
        quote.Version = Guid.NewGuid();
        if (!id.HasValue) db.SalesQuotes.Add(quote);
        else db.AddRange(quote.Lines);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Changed(); }
        return Results.Ok(Details(quote));
    }

    private static async Task<IResult> Confirm(Guid id, ConfirmInput input, OperationsDbContext db, CancellationToken ct)
    {
        var quote = await db.SalesQuotes.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (quote is null) return Results.NotFound();
        if (quote.ConfirmedAt.HasValue) return Results.Ok(new { quote.ConfirmedAt, quote.Version });
        if (quote.Version != input.Version) return Changed();
        quote.ConfirmedAt = DateTimeOffset.UtcNow;
        quote.Version = Guid.NewGuid();
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Changed(); }
        return Results.Ok(new { quote.ConfirmedAt, quote.Version });
    }

    private static object Details(SalesQuote x, Guid? orderId = null) => new
    {
        x.Id, x.Number, x.CustomerId, x.CustomerName, x.CreatedAt, x.ConfirmedAt, x.Notes, x.Version,
        OrderId = orderId,
        Lines = x.Lines.OrderBy(line => line.ProductName).ThenBy(line => line.ProductId)
            .Select(line => new { line.ProductId, line.Sku, line.ProductName, line.Quantity, line.UnitPrice }),
        Subtotal = x.Lines.Sum(line => line.Quantity * line.UnitPrice)
    };

    private static IResult Invalid(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
    private static IResult Changed() =>
        Results.Conflict(new { message = "La cotización cambió o ya fue confirmada. Vuelve a abrirla." });

    internal sealed record QuoteInput(Guid CustomerId, string? Notes, Guid? Version, LineInput?[]? Lines);
    internal sealed record LineInput(Guid ProductId, int Quantity);
    internal sealed record ConfirmInput(Guid Version);
}
