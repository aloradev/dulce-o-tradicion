namespace DulceTradicion.Infrastructure;

public sealed class SalesOrder
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public long Number { get; private set; }
    public Guid? QuoteId { get; init; }
    public Guid CustomerId { get; init; }
    public string CustomerName { get; init; } = "";
    public string? CustomerReference { get; init; }
    public DateTimeOffset CreatedAt { get; init; } = DateTimeOffset.UtcNow;
    public List<SalesOrderLine> Lines { get; } = [];
}

public sealed class SalesOrderLine
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public Guid ProductId { get; init; }
    public string Sku { get; init; } = "";
    public string ProductName { get; init; } = "";
    public int Quantity { get; init; }
    public decimal UnitPrice { get; init; }
}
