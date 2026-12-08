namespace DulceTradicion.Infrastructure;

public sealed class DeliveryIncident
{
    public Guid Id { get; init; }
    public Guid SalesOrderId { get; init; }
    public Guid RecordedById { get; init; }
    public DateTimeOffset RecordedAt { get; init; } = DateTimeOffset.UtcNow;
    public string Reason { get; init; } = "";
    public string Details { get; init; } = "";
}
