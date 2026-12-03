# PostgreSQL persistence for operations

Use a modular monolith with one PostgreSQL database and one scoped EF Core context per request. Infrastructure owns the model and migrations. Keep the same provider for local PostgreSQL and Neon. The initial migration establishes the application schema. Add tables with the vertical slices that use them.

Paginate lists with deterministic ordering, project read models in SQL, and index actual filter and sort patterns. Before introducing a second mapper, measure representative queries and examine their PostgreSQL plans. Keep SQL-based reports behind application contracts if profiling or maintainability warrants them.

Apply migrations explicitly before rollout. Multiple API instances can serve the same schema without competing to migrate it on startup. Add database constraints, concurrency checks and idempotency keys with the business operations they protect.
