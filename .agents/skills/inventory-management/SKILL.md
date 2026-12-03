---
name: inventory-management
description: Design, change, or review Dulce o Tradición stock balances, movements, receipts, physical counts, order reservations, and stock consumption.
---

# Inventory management

- Trace the operation through `apps/api/InventoryEndpoints.cs`, `apps/api/ReceiptEndpoints.cs`, and `apps/api/ReservationEndpoints.cs`. Inspect the EF model and migrations before changing a balance formula or source relationship.
- Preserve the single-warehouse ledger. On hand includes posted receipts and count deltas. Reserved is the sum of order-line reservation deltas. Preserve the available and shortfall projections in `WithBalances` and `StockRow`. A count below existing reservations can expose a shortfall while leaving the reservations in force.
- Post receipt lines and their stock entries atomically. Preserve source references, partial receipts, count reason and expected value, and actor/time audit fields supported by the model. Represent corrections as traceable events.
- Check line ownership, state and remaining quantities inside the transaction. Preserve existing serializable check-and-write behavior. An identical request ID and payload must have one effect. Reuse with a different payload must conflict.
- For deliveries or returns, define the stock effect and reservation transition in the same transaction before adding writes. Verify stale counts, conflicting replays, concurrent reservations and shortfall against PostgreSQL as applicable. Confirm the costing rule before introducing valuation.
