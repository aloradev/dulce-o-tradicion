using Microsoft.EntityFrameworkCore;

namespace DulceTradicion.Infrastructure;

public sealed class OperationsDbContext(DbContextOptions<OperationsDbContext> options) : DbContext(options)
{
    public DbSet<StaffAccount> StaffAccounts => Set<StaffAccount>();
    public DbSet<Customer> Customers => Set<Customer>();

    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<CatalogProduct> Products => Set<CatalogProduct>();
    public DbSet<ProductCategory> ProductCategories => Set<ProductCategory>();
    public DbSet<ClientPrice> ClientPrices => Set<ClientPrice>();
    public DbSet<SalesQuote> SalesQuotes => Set<SalesQuote>();
    public DbSet<SalesOrder> SalesOrders => Set<SalesOrder>();
    public DbSet<SupplierPurchase> SupplierPurchases => Set<SupplierPurchase>();
    public DbSet<PurchaseReceipt> PurchaseReceipts => Set<PurchaseReceipt>();
    public DbSet<InventoryEntry> InventoryEntries => Set<InventoryEntry>();
    public DbSet<InventoryCount> InventoryCounts => Set<InventoryCount>();
    public DbSet<StockReservation> StockReservations => Set<StockReservation>();
    public DbSet<OrderDelivery> OrderDeliveries => Set<OrderDelivery>();
    public DbSet<OrderDeliveryLine> OrderDeliveryLines => Set<OrderDeliveryLine>();
    public DbSet<DeliveryIncident> DeliveryIncidents => Set<DeliveryIncident>();
    public DbSet<OrderInvoice> OrderInvoices => Set<OrderInvoice>();
    public DbSet<InvoicePayment> InvoicePayments => Set<InvoicePayment>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema("dulce");
        var account = modelBuilder.Entity<StaffAccount>();
        account.ToTable("staff_accounts");
        account.Property(x => x.UserName).HasMaxLength(256);
        account.Property(x => x.NormalizedUserName).HasMaxLength(256);
        account.HasIndex(x => x.NormalizedUserName).IsUnique();
        account.Property(x => x.Role).HasConversion<string>().HasMaxLength(32);
        account.Property(x => x.Version).IsConcurrencyToken();

        var customer = modelBuilder.Entity<Customer>();
        customer.ToTable("customers", table => table.HasCheckConstraint(
            "CK_customers_credit_days", "\"CreditDays\" BETWEEN 0 AND 365"));
        customer.Property(x => x.LegalName).HasMaxLength(200);
        customer.Property(x => x.TradeName).HasMaxLength(200);
        customer.Property(x => x.TaxId).HasMaxLength(13);
        customer.Property(x => x.Contact).HasMaxLength(200);
        customer.Property(x => x.Address).HasMaxLength(400);
        customer.Property(x => x.Version).IsConcurrencyToken();
        customer.HasIndex(x => new { x.LegalName, x.Id });

        var supplier = modelBuilder.Entity<Supplier>();
        supplier.ToTable("suppliers", table => table.HasCheckConstraint(
            "CK_suppliers_credit_days", "\"CreditDays\" BETWEEN 0 AND 365"));
        supplier.Property(x => x.LegalName).HasMaxLength(200);
        supplier.Property(x => x.TradeName).HasMaxLength(200);
        supplier.Property(x => x.TaxId).HasMaxLength(13);
        supplier.Property(x => x.Contact).HasMaxLength(200);
        supplier.Property(x => x.Address).HasMaxLength(400);
        supplier.Property(x => x.Version).IsConcurrencyToken();
        supplier.HasIndex(x => new { x.LegalName, x.Id });

        var category = modelBuilder.Entity<ProductCategory>();
        category.ToTable("product_categories");
        category.Property(x => x.Name).HasMaxLength(120);
        category.Property(x => x.NormalizedName).HasMaxLength(120);
        category.HasIndex(x => x.NormalizedName).IsUnique();
        category.Property(x => x.Version).IsConcurrencyToken();

        var product = modelBuilder.Entity<CatalogProduct>();
        product.ToTable("products");
        product.Property(x => x.Name).HasMaxLength(200);
        product.Property(x => x.Sku).HasMaxLength(64);
        product.HasIndex(x => x.Sku).IsUnique();
        product.HasIndex(x => new { x.Name, x.Id });
        product.Property(x => x.Version).IsConcurrencyToken();
        product.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);

        var clientPrice = modelBuilder.Entity<ClientPrice>();
        clientPrice.ToTable("client_prices", table =>
            table.HasCheckConstraint("CK_client_prices_positive", "\"UnitPrice\" > 0"));
        clientPrice.HasKey(x => new { x.CustomerId, x.ProductId });
        clientPrice.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        clientPrice.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        clientPrice.Property(x => x.UnitPrice).HasPrecision(12, 2);
        clientPrice.Property(x => x.Version).IsConcurrencyToken();

        var quote = modelBuilder.Entity<SalesQuote>();
        quote.ToTable("sales_quotes");
        quote.Property(x => x.Number).UseIdentityAlwaysColumn();
        quote.HasIndex(x => x.Number).IsUnique();
        quote.Property(x => x.CustomerName).HasMaxLength(200);
        quote.Property(x => x.Notes).HasMaxLength(1000);
        quote.Property(x => x.Version).IsConcurrencyToken();
        quote.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        quote.HasMany(x => x.Lines).WithOne().HasForeignKey("QuoteId").IsRequired().OnDelete(DeleteBehavior.Cascade);

        var line = modelBuilder.Entity<SalesQuoteLine>();
        line.ToTable("sales_quote_lines", table =>
            table.HasCheckConstraint("CK_sales_quote_lines_amount", "\"Quantity\" BETWEEN 1 AND 100000 AND \"UnitPrice\" > 0"));
        line.Property(x => x.Sku).HasMaxLength(64);
        line.Property(x => x.ProductName).HasMaxLength(200);
        line.Property(x => x.UnitPrice).HasPrecision(12, 2);
        line.HasOne<CatalogProduct>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);

        var order = modelBuilder.Entity<SalesOrder>();
        order.ToTable("sales_orders");
        order.Property(x => x.Number).UseIdentityAlwaysColumn();
        order.HasIndex(x => x.Number).IsUnique();
        order.Property(x => x.CustomerName).HasMaxLength(200);
        order.Property(x => x.CustomerReference).HasMaxLength(160);
        order.HasOne<SalesQuote>().WithOne().HasForeignKey<SalesOrder>(x => x.QuoteId).OnDelete(DeleteBehavior.Restrict);
        order.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        order.HasMany(x => x.Lines).WithOne().HasForeignKey("OrderId").IsRequired().OnDelete(DeleteBehavior.Cascade);

        var orderLine = modelBuilder.Entity<SalesOrderLine>();
        orderLine.ToTable("sales_order_lines", table =>
            table.HasCheckConstraint("CK_sales_order_lines_amount", "\"Quantity\" BETWEEN 1 AND 100000 AND \"UnitPrice\" > 0"));
        orderLine.Property(x => x.Sku).HasMaxLength(64);
        orderLine.Property(x => x.ProductName).HasMaxLength(200);
        orderLine.Property(x => x.UnitPrice).HasPrecision(12, 2);
        orderLine.HasOne<CatalogProduct>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);

        var purchase = modelBuilder.Entity<SupplierPurchase>();
        purchase.ToTable("supplier_purchases");
        purchase.Property(x => x.Number).UseIdentityAlwaysColumn();
        purchase.HasIndex(x => x.Number).IsUnique();
        purchase.Property(x => x.SupplierName).HasMaxLength(200);
        purchase.Property(x => x.SupplierReference).HasMaxLength(160);
        purchase.HasOne<Supplier>().WithMany().HasForeignKey(x => x.SupplierId).OnDelete(DeleteBehavior.Restrict);
        purchase.HasOne(x => x.SalesOrder).WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        purchase.HasMany(x => x.Lines).WithOne().HasForeignKey("PurchaseId").IsRequired().OnDelete(DeleteBehavior.Cascade);

        var purchaseLine = modelBuilder.Entity<SupplierPurchaseLine>();
        purchaseLine.ToTable("supplier_purchase_lines", table =>
        {
            table.HasCheckConstraint("CK_supplier_purchase_lines_amount", "\"Quantity\" BETWEEN 1 AND 100000 AND \"UnitCost\" > 0");
            table.HasCheckConstraint("CK_supplier_purchase_lines_allocation",
                "\"AllocatedQuantity\" BETWEEN 0 AND \"Quantity\" AND (\"SalesOrderLineId\" IS NOT NULL OR \"AllocatedQuantity\" = 0)");
        });
        purchaseLine.Property(x => x.UnitCost).HasPrecision(12, 2);
        purchaseLine.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        purchaseLine.HasOne(x => x.SalesOrderLine).WithMany().HasForeignKey(x => x.SalesOrderLineId).OnDelete(DeleteBehavior.Restrict);
        purchaseLine.HasIndex("PurchaseId", nameof(SupplierPurchaseLine.SalesOrderLineId)).IsUnique();

        var receipt = modelBuilder.Entity<PurchaseReceipt>();
        receipt.ToTable("purchase_receipts");
        receipt.Property(x => x.Number).UseIdentityAlwaysColumn();
        receipt.HasIndex(x => x.Number).IsUnique();
        receipt.HasIndex(x => new { x.PurchaseId, x.Number });
        receipt.Property(x => x.Reference).HasMaxLength(160);
        receipt.HasOne<SupplierPurchase>().WithMany().HasForeignKey(x => x.PurchaseId).OnDelete(DeleteBehavior.Restrict);
        receipt.HasOne<StaffAccount>().WithMany().HasForeignKey(x => x.ReceivedById).OnDelete(DeleteBehavior.Restrict);
        receipt.HasMany(x => x.Lines).WithOne().HasForeignKey("ReceiptId").IsRequired().OnDelete(DeleteBehavior.Cascade);

        var receiptLine = modelBuilder.Entity<PurchaseReceiptLine>();
        receiptLine.ToTable("purchase_receipt_lines", table =>
            table.HasCheckConstraint("CK_purchase_receipt_lines_quantity", "\"Quantity\" BETWEEN 1 AND 100000"));
        receiptLine.HasKey("ReceiptId", nameof(PurchaseReceiptLine.PurchaseLineId));
        receiptLine.HasOne(x => x.PurchaseLine).WithMany().HasForeignKey(x => x.PurchaseLineId).OnDelete(DeleteBehavior.Restrict);

        var entry = modelBuilder.Entity<InventoryEntry>();
        entry.ToTable("inventory_entries", table =>
            table.HasCheckConstraint("CK_inventory_entries_quantity", "\"Quantity\" BETWEEN 1 AND 100000"));
        entry.HasIndex(x => new { x.ReceiptId, x.PurchaseLineId }).IsUnique();
        entry.HasOne<PurchaseReceiptLine>().WithOne()
            .HasForeignKey<InventoryEntry>(x => new { x.ReceiptId, x.PurchaseLineId }).OnDelete(DeleteBehavior.Restrict);
        entry.HasOne(x => x.Receipt).WithMany().HasForeignKey(x => x.ReceiptId).OnDelete(DeleteBehavior.Restrict);
        entry.HasOne<CatalogProduct>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);

        var count = modelBuilder.Entity<InventoryCount>();
        count.ToTable("inventory_counts", table => table.HasCheckConstraint(
            "CK_inventory_counts_quantities", "\"PreviousQuantity\" >= 0 AND \"CountedQuantity\" >= 0"));
        count.HasIndex(x => new { x.ProductId, x.CountedAt });
        count.Property(x => x.Reason).HasMaxLength(300);
        count.HasOne<CatalogProduct>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        count.HasOne<StaffAccount>().WithMany().HasForeignKey(x => x.CountedById).OnDelete(DeleteBehavior.Restrict);

        var reservation = modelBuilder.Entity<StockReservation>();
        reservation.ToTable("stock_reservations", table => table.HasCheckConstraint(
            "CK_stock_reservations_quantity", "\"PreviousQuantity\" BETWEEN 0 AND 100000 AND \"Quantity\" BETWEEN 0 AND 100000 AND \"PreviousQuantity\" <> \"Quantity\""));
        reservation.HasOne(x => x.SalesOrderLine).WithMany().HasForeignKey(x => x.SalesOrderLineId).OnDelete(DeleteBehavior.Restrict);
        reservation.HasOne<StaffAccount>().WithMany().HasForeignKey(x => x.RecordedById).OnDelete(DeleteBehavior.Restrict);

        var delivery = modelBuilder.Entity<OrderDelivery>();
        delivery.ToTable("order_deliveries");
        delivery.Property(x => x.Number).UseIdentityAlwaysColumn();
        delivery.HasIndex(x => x.Number).IsUnique();
        delivery.HasIndex(x => new { x.SalesOrderId, x.Number });
        delivery.Property(x => x.Recipient).HasMaxLength(160);
        delivery.Property(x => x.Notes).HasMaxLength(500);
        delivery.HasOne(x => x.SalesOrder).WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        delivery.HasOne<StaffAccount>().WithMany().HasForeignKey(x => x.RecordedById).OnDelete(DeleteBehavior.Restrict);

        var deliveryLine = modelBuilder.Entity<OrderDeliveryLine>();
        deliveryLine.ToTable("order_delivery_lines", table =>
            table.HasCheckConstraint("CK_order_delivery_lines_quantity", "\"Quantity\" BETWEEN 1 AND 100000"));
        deliveryLine.HasKey(x => new { x.DeliveryId, x.SalesOrderLineId });
        deliveryLine.HasOne(x => x.Delivery).WithMany(x => x.Lines).HasForeignKey(x => x.DeliveryId).OnDelete(DeleteBehavior.Restrict);
        deliveryLine.HasOne(x => x.SalesOrderLine).WithMany().HasForeignKey(x => x.SalesOrderLineId).OnDelete(DeleteBehavior.Restrict);

        var incident = modelBuilder.Entity<DeliveryIncident>();
        incident.ToTable("delivery_incidents");
        incident.Property(x => x.Reason).HasMaxLength(40);
        incident.Property(x => x.Details).HasMaxLength(500);
        incident.HasIndex(x => new { x.SalesOrderId, x.RecordedAt, x.Id });
        incident.HasOne<SalesOrder>().WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        incident.HasOne<StaffAccount>().WithMany().HasForeignKey(x => x.RecordedById).OnDelete(DeleteBehavior.Restrict);

        var invoice = modelBuilder.Entity<OrderInvoice>();
        invoice.ToTable("order_invoices");
        invoice.HasKey(x => x.FiscalId);
        invoice.Property(x => x.FiscalId).ValueGeneratedNever();
        invoice.Property(x => x.IssuedAt).HasColumnType("timestamp without time zone");
        invoice.Property(x => x.IssuerTaxId).HasMaxLength(13);
        invoice.Property(x => x.ReceiverTaxId).HasMaxLength(13);
        invoice.Property(x => x.Series).HasMaxLength(25);
        invoice.Property(x => x.Folio).HasMaxLength(40);
        invoice.Property(x => x.Subtotal).HasPrecision(24, 6);
        invoice.Property(x => x.Total).HasPrecision(24, 6);
        invoice.Property(x => x.ContentHash).HasMaxLength(64);
        invoice.HasIndex(x => new { x.SalesOrderId, x.IssuedAt, x.FiscalId });
        invoice.HasOne<SalesOrder>().WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        invoice.HasOne<StaffAccount>().WithMany().HasForeignKey(x => x.ImportedById).OnDelete(DeleteBehavior.Restrict);

        var payment = modelBuilder.Entity<InvoicePayment>();
        payment.ToTable("invoice_payments", table =>
            table.HasCheckConstraint("CK_invoice_payments_positive", "\"Amount\" > 0"));
        payment.Property(x => x.Amount).HasPrecision(24, 6);
        payment.Property(x => x.Reference).HasMaxLength(160);
        payment.HasIndex(x => new { x.FiscalId, x.ReceivedOn, x.Id });
        payment.HasOne(x => x.Invoice).WithMany().HasForeignKey(x => x.FiscalId).OnDelete(DeleteBehavior.Restrict);
        payment.HasOne<StaffAccount>().WithMany().HasForeignKey(x => x.RecordedById).OnDelete(DeleteBehavior.Restrict);
    }
}
