namespace DulceTradicion.Infrastructure;

public sealed class ClientPrice
{
    public Guid CustomerId { get; init; }
    public Customer Customer { get; init; } = null!;
    public Guid ProductId { get; init; }
    public CatalogProduct Product { get; init; } = null!;
    public decimal UnitPrice { get; set; }
    public Guid Version { get; set; } = Guid.NewGuid();
}
