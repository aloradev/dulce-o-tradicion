---
name: business-workflow
description: Design or review Dulce o Tradición operational workflows and permissions across quotes, customer orders, supplier purchases, allocations, receipts, deliveries, invoices, and payments.
---

# Business workflow

- Read `docs/PRODUCT.md` and the current route groups in `apps/api`. Trace the affected state through the endpoint, entity, persistence and admin UI. Treat product documents as requirements and use the running code to establish what already exists.
- Keep the hotel purchase-order reference optional. Freeze the agreed sales price on each confirmed sales-order line. Keep supplier purchases distinct from customer orders and allow allocations across orders or to warehouse stock where the workflow supports it.
- Preserve partial receipts, deliveries, invoicing and payments. Identify which quantities or amounts each transition changes, and validate those changes against the source lines and remaining balances within the write transaction. Preserve decimal amounts and existing rounding. Record the actor and business reason where applicable.
- Inspect each endpoint's authorization and CSRF filter before changing a workflow. Preserve Admin, Assistant, Purchasing and Delivery boundaries. Derive the affected role permissions from code and confirmed requirements. Use role-appropriate DTOs so sensitive cost or margin fields are withheld from unauthorized callers.
- Validate the successful transition, invalid state, duplicate request, partial balance and denied role where relevant. Confirm unresolved role, costing or fiscal rules before encoding them.
