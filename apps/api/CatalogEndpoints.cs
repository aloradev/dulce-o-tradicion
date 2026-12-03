using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class CatalogEndpoints
{
    internal static void MapCatalog(this WebApplication app)
    {
        var catalog = app.MapGroup("/api/catalog")
            .RequireAuthorization(policy => policy.RequireRole(nameof(StaffRole.Admin), nameof(StaffRole.Purchasing)));
        catalog.MapGet("/products", ListProducts);
        catalog.MapGet("/categories", async (OperationsDbContext db, CancellationToken ct) =>
            await db.ProductCategories.AsNoTracking().OrderBy(x => x.Name).ThenBy(x => x.Id)
                .Select(x => new CategoryRow(x.Id, x.Name, x.Version)).ToListAsync(ct));
        catalog.MapPost("/products", (ProductInput input, OperationsDbContext db, CancellationToken ct) =>
            SaveProduct(null, input, db, ct)).AddEndpointFilter(SessionAccess.CheckCsrf);
        catalog.MapPut("/products/{id:guid}", (Guid id, ProductInput input, OperationsDbContext db, CancellationToken ct) =>
            SaveProduct(id, input, db, ct)).AddEndpointFilter(SessionAccess.CheckCsrf);
        catalog.MapPost("/categories", (CategoryInput input, OperationsDbContext db, CancellationToken ct) =>
            SaveCategory(null, input, db, ct)).AddEndpointFilter(SessionAccess.CheckCsrf);
        catalog.MapPut("/categories/{id:guid}", (Guid id, CategoryInput input, OperationsDbContext db, CancellationToken ct) =>
            SaveCategory(id, input, db, ct)).AddEndpointFilter(SessionAccess.CheckCsrf);
    }

    private static async Task<IResult> ListProducts(string? search, Guid? categoryId, int? page,
        OperationsDbContext db, CancellationToken ct)
    {
        const int pageSize = 20;
        var currentPage = page ?? 1;
        if (currentPage is < 1 or > int.MaxValue / pageSize || search?.Length > 200)
            return Results.BadRequest();
        var query = db.Products.AsNoTracking();
        if (categoryId is Guid category)
            query = query.Where(x => x.CategoryId == category);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            var pattern = $"%{term}%";
            query = query.Where(x => EF.Functions.ILike(x.Name, pattern, "\\") || EF.Functions.ILike(x.Sku, pattern, "\\"));
        }
        var records = await query.OrderBy(x => x.Name).ThenBy(x => x.Id)
            .Skip((currentPage - 1) * pageSize).Take(pageSize + 1)
            .Select(x => new ProductRow(x.Id, x.Sku, x.Name, x.CategoryId, x.Category.Name, x.Active, x.Version))
            .ToListAsync(ct);
        return Results.Ok(new { items = records.Take(pageSize), hasNext = records.Count > pageSize });
    }

    private static async Task<IResult> SaveProduct(Guid? id, ProductInput input, OperationsDbContext db, CancellationToken ct)
    {
        var name = input.Name?.Trim();
        var sku = input.Sku?.Trim().ToUpperInvariant();
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrEmpty(name) || name.Length > 200) errors["name"] = ["Captura un nombre de hasta 200 caracteres."];
        if (string.IsNullOrEmpty(sku) || sku.Length > 64) errors["sku"] = ["Captura una clave de hasta 64 caracteres."];
        if (input.CategoryId == Guid.Empty) errors["categoryId"] = ["Selecciona una categoría."];
        if (errors.Count > 0) return Results.ValidationProblem(errors);

        var product = id is Guid key ? await db.Products.FindAsync([key], ct) : new CatalogProduct();
        if (product is null) return Results.NotFound();
        if (id.HasValue && product.Version != input.Version) return Changed();
        if (!await db.ProductCategories.AnyAsync(x => x.Id == input.CategoryId, ct))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["categoryId"] = ["Selecciona una categoría existente."] });
        product.Name = name!;
        product.Sku = sku!;
        product.CategoryId = input.CategoryId;
        product.Active = input.Active;
        product.Version = Guid.NewGuid();
        if (!id.HasValue) db.Products.Add(product);
        return await Save(db, "Ya existe un producto con esa clave.", ct);
    }

    private static async Task<IResult> SaveCategory(Guid? id, CategoryInput input, OperationsDbContext db, CancellationToken ct)
    {
        var name = input.Name?.Trim();
        if (string.IsNullOrEmpty(name) || name.Length > 120)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["name"] = ["Captura un nombre de hasta 120 caracteres."] });
        var category = id is Guid key ? await db.ProductCategories.FindAsync([key], ct) : new ProductCategory();
        if (category is null) return Results.NotFound();
        if (id.HasValue && category.Version != input.Version) return Changed();
        category.Name = name;
        category.NormalizedName = name.ToUpperInvariant();
        category.Version = Guid.NewGuid();
        if (!id.HasValue) db.ProductCategories.Add(category);
        return await Save(db, "Ya existe una categoría con ese nombre.", ct);
    }

    private static async Task<IResult> Save(OperationsDbContext db, string duplicate, CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Changed(); }
        catch (DbUpdateException error) when (error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return Results.Conflict(new { message = duplicate });
        }
        return Results.NoContent();
    }

    private static IResult Changed() => Results.Conflict(new { message = "Otra persona guardó cambios. Cancela y vuelve a abrir el registro." });

    internal sealed record ProductInput(string? Sku, string? Name, Guid CategoryId, bool Active, Guid? Version);
    internal sealed record CategoryInput(string? Name, Guid? Version);
    private sealed record CategoryRow(Guid Id, string Name, Guid Version);
    private sealed record ProductRow(Guid Id, string Sku, string Name, Guid CategoryId, string CategoryName, bool Active, Guid Version);
}
