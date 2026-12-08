using System.Data;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using static DulceTradicion.Api.InvoiceEndpoints;

namespace DulceTradicion.Api;

internal static class ReceivableEndpoints
{
    internal static void MapReceivables(this WebApplication app) =>
        app.MapGet("/api/receivables", ListAsync).RequireAuthorization(nameof(StaffRole.Admin));

    private static async Task<IResult> ListAsync(int? page, string? search, string? status, HttpResponse response,
        OperationsDbContext db, CancellationToken ct)
    {
        const int pageSize = 20;
        var current = page ?? 1;
        var filter = status ?? "pending";
        if (current is < 1 or > int.MaxValue / pageSize || search?.Length > 160 ||
            filter is not ("pending" or "settled" or "all")) return Results.BadRequest();

        var query = from invoice in db.OrderInvoices
                    join order in db.SalesOrders on invoice.SalesOrderId equals order.Id
                    select new
                    {
                        invoice.FiscalId, invoice.SalesOrderId, invoice.IssuedAt, invoice.Series, invoice.Folio, invoice.Total,
                        OrderNumber = order.Number, order.CustomerName,
                        Paid = db.InvoicePayments.Where(payment => payment.FiscalId == invoice.FiscalId).Sum(payment => payment.Amount)
                    };
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            var pattern = "%" + term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            var fiscalId = Guid.TryParse(term, out var uuid) ? uuid : Guid.Empty;
            var orderNumber = long.TryParse(term, out var number) ? number : 0;
            query = query.Where(x => x.FiscalId == fiscalId || x.OrderNumber == orderNumber ||
                EF.Functions.ILike(x.CustomerName, pattern, "\\") ||
                EF.Functions.ILike((x.Series ?? "") + (x.Folio ?? ""), pattern, "\\") ||
                EF.Functions.ILike((x.Series ?? "") + " " + (x.Folio ?? ""), pattern, "\\"));
        }
        query = filter switch
        {
            "pending" => query.Where(x => x.Total > x.Paid),
            "settled" => query.Where(x => x.Total == x.Paid),
            _ => query
        };

        // Keep the summary and the current page in the same snapshot while payments are posted.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var summary = await query.GroupBy(_ => 1).Select(group => new
        {
            Count = group.Count(), Total = group.Sum(x => x.Total), Paid = group.Sum(x => x.Paid)
        }).SingleOrDefaultAsync(ct);
        var rows = await query.OrderBy(x => x.IssuedAt).ThenBy(x => x.FiscalId)
            .Skip((current - 1) * pageSize).Take(pageSize + 1).ToListAsync(ct);
        await transaction.CommitAsync(ct);

        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTimeOffset.UtcNow, "America/Cancun").DateTime);
        var total = summary?.Total ?? 0m;
        var paid = summary?.Paid ?? 0m;
        response.Headers.CacheControl = "no-store";
        return Results.Ok(new
        {
            summary = new { count = summary?.Count ?? 0, total = FormatAmount(total), paid = FormatAmount(paid), balance = FormatAmount(total - paid) },
            items = rows.Take(pageSize).Select(x => new
            {
                x.FiscalId, x.SalesOrderId, x.OrderNumber, x.CustomerName, x.Series, x.Folio,
                IssuedOn = DateOnly.FromDateTime(x.IssuedAt),
                DaysSinceIssue = today.DayNumber - DateOnly.FromDateTime(x.IssuedAt).DayNumber,
                Total = FormatAmount(x.Total), Paid = FormatAmount(x.Paid), Balance = FormatAmount(x.Total - x.Paid)
            }),
            hasNext = rows.Count > pageSize
        });
    }
}
