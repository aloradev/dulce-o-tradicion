using System.Security.Claims;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class DeliveryIncidentEndpoints
{
    internal static void Map(RouteGroupBuilder orders)
    {
        var group = orders.MapGroup("/{orderId:guid}/incidents");
        group.MapGet("", ListAsync);
        group.MapPost("", RegisterAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
    }

    private static async Task<IResult> ListAsync(Guid orderId, int? page, OperationsDbContext db, CancellationToken ct)
    {
        const int pageSize = 20;
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / pageSize) return Results.BadRequest();
        if (!await db.SalesOrders.AnyAsync(x => x.Id == orderId, ct)) return Results.NotFound();
        var rows = await db.DeliveryIncidents.AsNoTracking().Where(x => x.SalesOrderId == orderId)
            .OrderByDescending(x => x.RecordedAt).ThenByDescending(x => x.Id)
            .Skip((current - 1) * pageSize).Take(pageSize + 1)
            .Select(x => new { x.Id, x.Reason, x.Details, x.RecordedAt }).ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(pageSize), hasNext = rows.Count > pageSize });
    }

    private static async Task<IResult> RegisterAsync(Guid orderId, IncidentInput input, ClaimsPrincipal user,
        OperationsDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor)) return Results.Unauthorized();
        if (input.Id == Guid.Empty) return Results.BadRequest();
        var reason = input.Reason;
        if (reason is not ("RecipientUnavailable" or "Refused" or "AccessIssue" or "Other"))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["reason"] = ["Selecciona un motivo válido."] });
        var details = input.Details?.Trim();
        if (string.IsNullOrEmpty(details) || details.Length > 500)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["details"] = ["Describe lo ocurrido en hasta 500 caracteres."] });

        var existing = await FindAsync(input.Id, db, ct);
        if (existing is not null) return Match(existing, orderId, actor, reason, details);
        if (!await db.SalesOrders.AnyAsync(x => x.Id == orderId, ct)) return Results.NotFound();
        var incident = new DeliveryIncident
        {
            Id = input.Id, SalesOrderId = orderId, RecordedById = actor, Reason = reason, Details = details
        };
        db.DeliveryIncidents.Add(incident);
        try
        {
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/delivery-orders/{orderId}/incidents", new { incident.Id });
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_delivery_incidents" })
        {
            var concurrent = await FindAsync(input.Id, db, ct);
            if (concurrent is null) throw;
            return Match(concurrent, orderId, actor, reason, details);
        }
    }

    private static Task<DeliveryIncident?> FindAsync(Guid id, OperationsDbContext db, CancellationToken ct) =>
        db.DeliveryIncidents.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);

    private static IResult Match(DeliveryIncident incident, Guid orderId, Guid actor, string reason, string details) =>
        incident.SalesOrderId == orderId && incident.RecordedById == actor && incident.Reason == reason && incident.Details == details
            ? Results.Ok(new { incident.Id })
            : Results.Conflict(new { message = "Este intento ya corresponde a otro registro. Consulta el historial de incidencias." });

    internal sealed record IncidentInput(Guid Id, string? Reason, string? Details);
}
