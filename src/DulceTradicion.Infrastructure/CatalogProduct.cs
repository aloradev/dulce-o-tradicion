namespace DulceTradicion.Infrastructure;

public sealed class CatalogProduct
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public string Sku { get; set; } = "";
    public string Name { get; set; } = "";
    public Guid CategoryId { get; set; }
    public ProductCategory Category { get; set; } = null!;
    public bool Active { get; set; }
    public Guid Version { get; set; } = Guid.NewGuid();
}

public sealed class ProductCategory
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public string Name { get; set; } = "";
    public string NormalizedName { get; set; } = "";
    public Guid Version { get; set; } = Guid.NewGuid();
}
