using System.Text.RegularExpressions;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace DulceTradicion.Api;

internal static class CustomerEndpoints
{
    internal static void MapCustomers(this WebApplication app)
    {
        var group = app.MapGroup("/api/customers").RequireAuthorization(nameof(StaffRole.Admin));
        group.MapGet("", ListAsync);
        group.MapGet("/{id:guid}", GetAsync);
        group.MapPost("", CreateAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
        group.MapPut("/{id:guid}", UpdateAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
    }

    private static async Task<IResult> ListAsync(string? search, int? page, OperationsDbContext db, CancellationToken ct)
    {
        const int pageSize = 20;
        var currentPage = page ?? 1;
        if (currentPage is < 1 or > int.MaxValue / pageSize || search?.Length > 200)
            return Results.BadRequest();
        var query = db.Customers.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            var pattern = $"%{term}%";
            query = query.Where(x => EF.Functions.ILike(x.LegalName, pattern, "\\") ||
                (x.TradeName != null && EF.Functions.ILike(x.TradeName, pattern, "\\")) ||
                (x.TaxId != null && EF.Functions.ILike(x.TaxId, pattern, "\\")));
        }
        var rows = await query.OrderBy(x => x.LegalName).ThenBy(x => x.Id)
            .Skip((currentPage - 1) * pageSize).Take(pageSize + 1)
            .Select(x => new { x.Id, x.LegalName, x.TradeName, x.TaxId, x.Active }).ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(pageSize), hasNext = rows.Count > pageSize });
    }

    private static async Task<IResult> GetAsync(Guid id, OperationsDbContext db, CancellationToken ct)
    {
        var customer = await db.Customers.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);
        return customer is null ? Results.NotFound() : Results.Ok(ToDetails(customer));
    }

    private static async Task<IResult> CreateAsync(CustomerInput input, OperationsDbContext db, CancellationToken ct)
    {
        var errors = Validate(input);
        if (errors.Count > 0) return Results.ValidationProblem(errors);
        var customer = new Customer();
        Apply(customer, input);
        db.Customers.Add(customer);
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/customers/{customer.Id}", ToDetails(customer));
    }

    private static async Task<IResult> UpdateAsync(Guid id, CustomerInput input, OperationsDbContext db, CancellationToken ct)
    {
        var errors = Validate(input);
        if (input.Version is null || input.Version == Guid.Empty)
            errors["version"] = ["Vuelve a abrir el cliente antes de guardar."];
        if (errors.Count > 0) return Results.ValidationProblem(errors);
        var customer = await db.Customers.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (customer is null) return Results.NotFound();
        if (customer.Version != input.Version) return Results.Conflict();
        Apply(customer, input);
        customer.Version = Guid.NewGuid();
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Results.Conflict(); }
        return Results.Ok(ToDetails(customer));
    }

    private static Dictionary<string, string[]> Validate(CustomerInput input)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(input.LegalName) || input.LegalName.Trim().Length > 200)
            errors["legalName"] = ["Captura una razón social de hasta 200 caracteres."];
        if (input.TradeName?.Trim().Length > 200) errors["tradeName"] = ["El nombre comercial admite hasta 200 caracteres."];
        if (input.Contact?.Trim().Length > 200) errors["contact"] = ["El contacto admite hasta 200 caracteres."];
        if (input.Address?.Trim().Length > 400) errors["address"] = ["La dirección admite hasta 400 caracteres."];
        if (input.CreditDays is < 0 or > 365) errors["creditDays"] = ["Captura entre 0 y 365 días de crédito."];
        if (Clean(input.TaxId) is { } rfc && !Regex.IsMatch(rfc.ToUpperInvariant(), @"\A[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}\z"))
            errors["taxId"] = ["Captura un RFC de 12 o 13 caracteres con formato válido."];
        return errors;
    }

    private static void Apply(Customer customer, CustomerInput input)
    {
        customer.LegalName = input.LegalName!.Trim();
        customer.TradeName = Clean(input.TradeName);
        customer.TaxId = Clean(input.TaxId)?.ToUpperInvariant();
        customer.Contact = Clean(input.Contact);
        customer.Address = Clean(input.Address);
        customer.CreditDays = input.CreditDays;
        customer.Active = input.Active;
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static CustomerDetails ToDetails(Customer x) =>
        new(x.Id, x.LegalName, x.TradeName, x.TaxId, x.Contact, x.Address, x.CreditDays, x.Active, x.Version);

    internal sealed record CustomerInput(string? LegalName, string? TradeName, string? TaxId, string? Contact,
        string? Address, int? CreditDays, bool Active, Guid? Version);

    private sealed record CustomerDetails(Guid Id, string LegalName, string? TradeName, string? TaxId, string? Contact,
        string? Address, int? CreditDays, bool Active, Guid Version);
}
