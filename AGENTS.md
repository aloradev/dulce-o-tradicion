# AGENTS.md — Dulce o Tradición

## Mission
Build an efficient, secure, accessible business operations web application for Dulce o Tradición. This is production-minded, incremental software, not a demo. The administrative system ships before the public catalog. Optimize for a five-user team, ~30 customer orders/month, ~60 hotel customers and one warehouse. Keep infrastructure cost at zero **during local development**; don't make unverified claims about free production availability.

## Source of truth and language
- Read `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, and `docs/BACKLOG.md` before coding. If one is absent, report it and use the user request as source of truth.
- Respond to the developer in Spanish. Write code identifiers and technical documentation in consistent English; UI labels/messages in clear Mexican Spanish.
- Keep a brief decision log in `docs/adr/` for nontrivial choices. Never quietly change confirmed business requirements.

## Stack
- Backend: supported .NET 10 LTS / ASP.NET Core Web API, EF Core 10, Npgsql PostgreSQL provider 10.x (matching EF major versions), PostgreSQL.
- Frontend: React, TypeScript strict, Vite, Tailwind CSS, accessible component primitives (shadcn/ui if compatible).
- Tests: xUnit + integration tests against real PostgreSQL (Testcontainers when available); Vitest / React Testing Library and Playwright when useful.
- Dev: Docker Compose for PostgreSQL; local API and frontend runnable on Windows, Linux or macOS. Avoid paid cloud dependencies.
- Choose currently compatible stable patch versions by inspecting package registries/tooling; pin versions via lockfiles and central package management where appropriate.

## Architecture
- Modular monolith, pragmatic Clean Architecture boundaries. Dependency direction: Domain -> no external dependencies; Application depends on Domain; Infrastructure depends on Application/Domain; API composes via DI. Never Domain -> Infrastructure/API.
- ASP.NET Core built-in dependency injection. Composition root in API; explicit `AddApplication()`, `AddInfrastructure(configuration)`, `AddApi()` extension methods as appropriate. Scoped DbContext and application handlers/services; no service locator, static DbContext, `new` of infrastructure services in controllers, or unnecessary mediator/repository abstractions.
- Use EF Core DbContext directly in application services when boundary choice is deliberate and testable; if strict boundaries are needed, expose small application interfaces and implement them in Infrastructure. Do not introduce generic repositories/unit-of-work wrappers merely for ceremony.
- Thin endpoints/controllers; validation and authorization at boundary; business invariants in domain/application; DTOs instead of entity serialization.
- Async I/O, CancellationToken end-to-end; `AsNoTracking()` for reads, pagination and filtering; avoid N+1 queries and unnecessary full materialization. Don't add caching or message queues before profiling.
- Transactions for inventory, receipts, deliveries and financial state changes. Concurrency checks and idempotency keys for critical commands. Never use floats for money; use decimal, explicitly define rounding and tax treatment.
- DateTimeOffset/UTC for timestamps, Mexico local time only for display; document handling of business dates. Use structured logging, correlation IDs, ProblemDetails, typed options, health checks.

## Security
- No secrets committed, no sample real customer/CFDI data. `.env.example` must contain placeholders only. Ignore `.env`, credentials, exports, uploads and local database volumes.
- Implement individual authentication and server-side RBAC; roles: Admin (2 people), Assistant, Purchasing, Delivery. Use ASP.NET Core Identity or carefully justified equivalent; secure HttpOnly cookies where same-site is feasible, CSRF protection, sensible CORS and SameSite policy, rate limiting, no credentials in localStorage.
- Never hardcode default production passwords; create admin through explicit dev-only seed or setup path with secrets injected externally.
- Parameterize database access; validate uploads; limit size; treat XML as untrusted, prohibit DTD/XXE; never trust MIME or filenames. Invoice UUID unique. Authorization applies to every API handler, not only UI.
- Ensure sensitive costs/profit are not exposed to unauthorized roles. Audit confirmed operations and privileged changes without logging secrets.

## Product constraints
- CONTPAQi Factura Electrónica remains the tax issuance/timbrado system. MVP imports and validates emitted CFDI XML; no direct fiscal issuance and no implied automatic fiscal reconciliation.
- Orders can exist without client PO number; one order can have multiple purchases, partial receipts/deliveries and invoices. A supplier purchase can allocate items to multiple customer orders and stock.
- Single warehouse initially; keep schema extensible. Inventory movements are append-only audit events; distinguish on-hand/reserved/available. Prevent double posting of deliveries/receipts.
- Maintain original confirmed commercial price per order line; invoice payments support partial application. Separate sales, margin, cash collected and unrecouped purchases.
- Public website comes later: Astro and a catalog with no public prices and quote request forms. Do not implement it in Sprint 0.
- If a business rule is unresolved, choose a safe, documented provisional assumption in docs and avoid hardcoding speculative fiscal or costing behavior.

## Engineering workflow
- Work in small vertical slices. For each task: inspect repo, state plan briefly, implement actual working files, run commands/tests, report changed files, passing/failing checks, and next action. Do not say a command passed unless it ran.
- First milestone: Sprint 0, foundation + authentication + a minimal clients CRUD with role authorization. Do not generate all business modules at once.
- Do not run destructive operations, push, deploy, modify DNS, or provision paid cloud without explicit approval.
- Favor comprehensible, maintainable code over trendy complexity. Use SOLID where useful, avoid overengineering. Add comments to explain *why*, not narrate *what*.
- Apply formatting/analyzers, nullable reference types, warnings policy, TypeScript strict mode, linting. Create a README with exact run/test instructions and known prerequisites.
- Validate: `dotnet restore`, `dotnet build`, `dotnet test`, frontend lint/typecheck/build where feasible. If Docker/tools unavailable, state limitation and provide reproducible commands.
