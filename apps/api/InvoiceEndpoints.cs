using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Xml;
using DulceTradicion.Application;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class InvoiceEndpoints
{
    internal static void Map(RouteGroupBuilder orders)
    {
        var group = orders.MapGroup("/{orderId:guid}/invoices");
        group.MapGet("", ListAsync);
        group.MapGet("/{fiscalId:guid}/xml", DownloadAsync);
        group.MapPost("", ImportAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
        InvoicePaymentEndpoints.Map(group);
    }

    private static async Task<IResult> ListAsync(Guid orderId, int? page, HttpResponse response,
        OperationsDbContext db, CancellationToken ct)
    {
        const int pageSize = 20;
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / pageSize) return Results.BadRequest();
        if (!await db.SalesOrders.AnyAsync(x => x.Id == orderId, ct)) return Results.NotFound();
        var rows = await db.OrderInvoices.Where(x => x.SalesOrderId == orderId)
            .OrderByDescending(x => x.IssuedAt).ThenBy(x => x.FiscalId)
            .Skip((current - 1) * pageSize).Take(pageSize + 1)
            .Select(x => new
            {
                x.FiscalId, x.IssuedAt, x.Series, x.Folio, x.Subtotal, x.Total,
                Paid = db.InvoicePayments.Where(p => p.FiscalId == x.FiscalId).Sum(p => p.Amount)
            }).ToListAsync(ct);
        response.Headers.CacheControl = "no-store";
        return Results.Ok(new
        {
            items = rows.Take(pageSize).Select(x => new
            {
                x.FiscalId, x.IssuedAt, x.Series, x.Folio,
                Subtotal = FormatAmount(x.Subtotal), Total = FormatAmount(x.Total),
                Paid = FormatAmount(x.Paid), Balance = FormatAmount(x.Total - x.Paid)
            }),
            hasNext = rows.Count > pageSize
        });
    }

    private static async Task<IResult> DownloadAsync(Guid orderId, Guid fiscalId, HttpResponse response,
        OperationsDbContext db, CancellationToken ct)
    {
        var xml = await db.OrderInvoices.Where(x => x.FiscalId == fiscalId && x.SalesOrderId == orderId)
            .Select(x => x.Xml).SingleOrDefaultAsync(ct);
        if (xml is null) return Results.NotFound();
        response.Headers.CacheControl = "no-store";
        response.Headers.XContentTypeOptions = "nosniff";
        return Results.File(xml, "application/octet-stream", $"{fiscalId:D}.xml");
    }

    private static async Task<IResult> ImportAsync(Guid orderId, HttpRequest request, ClaimsPrincipal user,
        OperationsDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor)) return Results.Unauthorized();
        if (!string.Equals(request.ContentType?.Split(';', 2)[0].Trim(), "application/xml", StringComparison.OrdinalIgnoreCase))
            return Results.StatusCode(StatusCodes.Status415UnsupportedMediaType);
        if (request.ContentLength > CfdiInvoice.MaxXmlBytes)
            return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        var buffer = new byte[CfdiInvoice.MaxXmlBytes + 1];
        var count = await request.Body.ReadAtLeastAsync(buffer, buffer.Length, false, ct);
        if (count > CfdiInvoice.MaxXmlBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);

        CfdiInvoice invoice;
        using var document = new MemoryStream(buffer, 0, count, writable: false);
        try { invoice = CfdiInvoice.Parse(document); }
        catch (XmlException) { return Invalid("El archivo XML no se pudo leer."); }
        catch (FormatException ex) { return Invalid(ex.Message); }

        var hash = Convert.ToHexString(SHA256.HashData(buffer.AsSpan(0, count)));
        var existing = await FindAsync(invoice.FiscalId, db, ct);
        if (existing is not null) return Match(invoice.FiscalId, existing, orderId, hash);
        var customer = await (from order in db.SalesOrders
                              join client in db.Customers on order.CustomerId equals client.Id
                              where order.Id == orderId
                              select new { client.TaxId }).SingleOrDefaultAsync(ct);
        if (customer is null) return Results.NotFound();
        if (!string.IsNullOrWhiteSpace(customer.TaxId) &&
            !string.Equals(customer.TaxId.Trim(), invoice.ReceiverTaxId, StringComparison.OrdinalIgnoreCase))
            return Invalid("El RFC receptor del XML no coincide con el RFC del cliente del pedido.");

        db.OrderInvoices.Add(new OrderInvoice
        {
            FiscalId = invoice.FiscalId, SalesOrderId = orderId, ImportedById = actor, IssuedAt = invoice.IssuedAt,
            IssuerTaxId = invoice.IssuerTaxId, ReceiverTaxId = invoice.ReceiverTaxId, Series = invoice.Series,
            Folio = invoice.Folio, Subtotal = invoice.Subtotal, Total = invoice.Total, ContentHash = hash, Xml = buffer[..count]
        });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_order_invoices" })
        {
            var concurrent = await FindAsync(invoice.FiscalId, db, ct);
            if (concurrent is null) throw;
            return Match(invoice.FiscalId, concurrent, orderId, hash);
        }
        return Results.Created($"/api/orders/{orderId}/invoices/{invoice.FiscalId:D}/xml", new { invoice.FiscalId });
    }

    private static Task<InvoiceLink?> FindAsync(Guid fiscalId, OperationsDbContext db, CancellationToken ct) =>
        db.OrderInvoices.Where(x => x.FiscalId == fiscalId)
            .Select(x => new InvoiceLink(x.SalesOrderId, x.ContentHash)).SingleOrDefaultAsync(ct);

    private static IResult Match(Guid fiscalId, InvoiceLink existing, Guid orderId, string hash) =>
        existing.OrderId == orderId && existing.Hash == hash
            ? Results.Ok(new { fiscalId })
            : Results.Conflict(new { message = "El UUID ya está registrado con otro archivo o en otro pedido." });

    private static IResult Invalid(string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { ["xml"] = [message] });

    internal static string FormatAmount(decimal amount) => amount.ToString("0.00####", CultureInfo.InvariantCulture);

    private sealed record InvoiceLink(Guid OrderId, string Hash);
}
