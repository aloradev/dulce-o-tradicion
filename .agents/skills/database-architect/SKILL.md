---
name: database-architect
description: Design or review Dulce o Tradición PostgreSQL schemas, EF Core migrations, DI, transactions, indexes, and measured read-query choices involving EF Core, Npgsql, or Dapper.
---

# Database architect

- Start with `docs/ARCHITECTURE.md`, `src/DulceTradicion.Infrastructure/OperationsDbContext.cs`, the model snapshot, and the caller. Keep the modular monolith. Put persistence details in Infrastructure, business rules in Domain/Application where appropriate, and service registration in the API composition root.
- Use the registered scoped EF Core context for model changes, ordinary reads and transactional writes. Await each operation before reusing a context. Prefer projected, paged, no-tracking reads where appropriate and inspect generated SQL and query plans with representative data before adding an index or a different access path.
- Consider EF raw SQL or Dapper only for a measured read bottleneck with a concrete benefit. Dapper is not a current dependency. Parameterize SQL, map explicit read DTOs, propagate cancellation and keep connection ownership explicit. If mixed access participates in the same unit of work, share the EF connection and transaction.
- Match PostgreSQL constraints, foreign keys, uniqueness, data types and precision to the invariants. Preserve existing idempotency and serialization handling. Any retry of a serialization failure must rerun the complete transaction with fresh state and avoid repeating external effects.
- For schema changes, inspect generated SQL and validate migration behavior on disposable PostgreSQL. Consider installed data, backfills, locks and release order. Report the exact migration command and target environment. Keep production migration execution a controlled deployment step.
