namespace DulceTradicion.Infrastructure;

public sealed class StockReservation
{
    public Guid Id { get; init; }
    public Guid SalesOrderLineId { get; init; }
    public SalesOrderLine SalesOrderLine { get; init; } = null!;
    public Guid RecordedById { get; init; }
    public int PreviousQuantity { get; init; }
    public int Quantity { get; init; }
    public DateTimeOffset RecordedAt { get; init; } = DateTimeOffset.UtcNow;
}
