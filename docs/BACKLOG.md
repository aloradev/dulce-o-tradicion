# Delivery backlog

## Sprint 0 — implement now
- DOT-001 Solution/repository structure, README, gitignore, environment examples.
- DOT-002 PostgreSQL via Docker Compose, EF Core context and initial migrations, health check.
- DOT-003 Local build and test commands, CI setup (if feasible), dev configuration.
- DOT-004 Authentication with individual users, Admin/Assistant/Purchasing/Delivery roles, role policies, safe dev seed.
- DOT-005 React/Vite/TypeScript admin layout, login, protected routes, accessible navigation.
- DOT-006 First vertical slice for customers: list/pagination/search/detail/create/update, backend validation + permission checks + automated tests.

Sprint 0 order: 001 -> 002 + 003 -> 004 + 005 -> 006. Keep changes incremental; stop and summarize if the repo/tools environment is incomplete.

## Later sprints — do not implement yet
- Sprint 1: suppliers, products, categories, client prices, import preparation.
- Sprint 2: quotes, orders and line tracking.
- Sprint 3: supplier purchases, allocations, partial receipts, returns.
- Sprint 4: inventory ledger, reservations, adjustments and costing rule approved.
- Sprint 5: partial deliveries, receiving parties, incidents.
- Sprint 6: CFDI XML import/validation and association, receivables and payment allocation.
- Sprint 7: operational dashboards, profit views, data migration, backups/recovery, pilot/UAT.
- Phase 2: Astro public website, price-free product catalog, seasonal categories, quote requests.

## Acceptance for Sprint 0
- A new developer can run local PostgreSQL, API and admin on Windows using README.
- API starts with PostgreSQL available; migration is reproducible.
- Login/logout/session works and credentials are protected; no default production admin password.
- Admin can create/list/search/update customers; unauthorized role cannot modify if not permitted.
- API validation errors use consistent contracts; basic pagination implemented.
- Unit/integration/front-end checks run or their limitations are documented honestly.
- Changes do not introduce cloud charges or require cloud credentials.
