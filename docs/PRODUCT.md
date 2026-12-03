# Product requirements — Dulce o Tradición

## Confirmed operational context
- Business supplies hotel clients; about 60 hotel customers and 30 client purchase orders/month.
- Five internal users: two administrators, assistant, purchasing, deliveries.
- Current tracking in Excel; CFDI generated/timbrado in **CONTPAQi Factura Electrónica**.
- One physical warehouse with some current stock requiring initial count.
- Hotel orders arrive via email; some sales do not have a hotel purchase-order number.
- Prices differ by client and location; customers have 30–60-day payment terms.
- Purchasing through Amazon, Mercado Libre, local suppliers, occasional national suppliers.
- Partial receipts and partial hotel deliveries occur. A purchase may include allocations to more than one hotel and extra stock.
- Need costs, expected and actual arrival, deliveries, invoice numbers, accounts receivable, payments, and profit visibility.
- Future public website: category/seasonal catalog **without prices**, hotel quote requests.
- Launch **administrative platform first**; no additional paid infrastructure during initial development.

## MVP business journey
Quote (optional) -> Customer order / hotel PO -> Supplier purchases -> Goods receipt -> Stock allocation/reservation -> Partial/full delivery -> Import already-issued CFDI XML -> Record payments and invoice applications -> Dashboard.

## MVP modules
1. Identity/roles/audit
2. Customers/hotels and addresses/contacts
3. Suppliers/products/categories and customer-specific prices
4. Quotes and sales orders
5. Purchases/allocations/goods receipts/returns
6. Single warehouse ledger and reservations
7. Partial deliveries and incidents
8. CFDI XML import / invoice association / partial payments / aging
9. Operational dashboard / key reports

## Non-goals in initial release
CFDI timbrado, full CONTPAQi synchronization, Amazon/ML integrations, email scraping, native app, optimizing delivery routes, public website, AI/OCR, enterprise ERP features.

## Important invariants
- One customer order: many lines, multiple purchases, receipts, deliveries and invoices.
- Supplier purchase: items can be allocated across multiple customer orders and/or warehouse stock.
- Sales order line price frozen when confirmed; prices may vary by hotel.
- Stock on hand, reserved and available are separate. Every stock change has a traceable source.
- Avoid repeated import of CFDI by UUID and repeated posting of deliveries or goods receipts.
- Invoice receipt of funds tracked separately from issuance; internal payment entry is not SAT payment complement.
- Documents should be retained with correct permissions; PDF of hotel PO optional, structured PO reference recorded.

## Open decisions; do not invent as facts
- Inventory costing: moving average is a candidate, not approved.
- Freight allocation/taxes/rounding, credit terms base date, cancellations/returns, FX/multi-currency, advance payments and credit notes.
- Historical Excel migration and exact volume/format of invoice XML files.
- Exact permissions matrix within each role; audit and refine in pilot.
- Public website publication date and branding assets.
