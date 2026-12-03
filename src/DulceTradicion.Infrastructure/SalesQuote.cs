namespace DulceTradicion.Infrastructure;

public sealed class SalesQuote
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public long Number { get; private set; }
    public Guid CustomerId { get; init; }
    public string CustomerName { get; init; } = "";
    public DateTimeOffset CreatedAt { get; init; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ConfirmedAt { get; set; }
    public string? Notes { get; set; }
    public Guid Version { get; set; } = Guid.NewGuid();
    public List<SalesQuoteLine> Lines { get; } = [];
}

public sealed class SalesQuoteLine
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public Guid ProductId { get; init; }
    public string Sku { get; init; } = "";
    public string ProductName { get; init; } = "";
    public int Quantity { get; init; }
    public decimal UnitPrice { get; init; }
}
