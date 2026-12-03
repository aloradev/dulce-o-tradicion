namespace DulceTradicion.Infrastructure;

public sealed class InventoryCount
{
    public Guid Id { get; init; }
    public Guid ProductId { get; init; }
    public Guid CountedById { get; init; }
    public long PreviousQuantity { get; init; }
    public long CountedQuantity { get; init; }
    public string Reason { get; init; } = "";
    public DateTimeOffset CountedAt { get; init; } = DateTimeOffset.UtcNow;
}
