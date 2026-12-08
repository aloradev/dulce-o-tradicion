# PostgreSQL persistence for operations

Use a modular monolith with one PostgreSQL database and one scoped EF Core context per request. Infrastructure owns the model and migrations. Keep the same provider for local PostgreSQL and Neon. The initial migration establishes the application schema. Add tables with the vertical slices that use them.

Paginate lists with deterministic ordering, project read models in SQL, and index actual filter and sort patterns. Before introducing a second mapper, measure representative queries and examine their PostgreSQL plans. Keep SQL-based reports behind application contracts if profiling or maintainability warrants them.

Apply migrations explicitly before rollout. Multiple API instances can serve the same schema without competing to migrate it on startup. Add database constraints, concurrency checks and idempotency keys with the business operations they protect.

Each posted delivery line records both a stock exit and consumption of the same quantity from that order line's reservation. Derive both balances from the delivery ledger. Require physical stock and an existing reservation for each delivered unit, and validate both inside the serializable write transaction. Keep a completed delivery as an audit record with the staff member who posted it and the recipient's name.

Record delivery incidents against the sales order as separate audit events. Staff in Admin or Delivery may record them with a reason and details, including after a partial delivery when some goods could not be handed over. Registering an incident alone does not move stock, release reservations, or change delivered quantities.
