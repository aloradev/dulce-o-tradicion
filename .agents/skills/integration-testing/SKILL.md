---
name: integration-testing
description: Plan, run, or review Dulce o Tradición integration tests for ASP.NET Core, xUnit, PostgreSQL, EF migrations, sessions, roles, CSRF, and concurrent business operations.
---

# Integration testing

- Read `.github/workflows/backend.yml`, `tests/DulceTradicion.IntegrationTests`, and `tests/check-session.sh`. Follow the existing xUnit and API-check conventions. The current CI applies migrations to PostgreSQL 17 and checks API readiness and HTTPS staff sessions separately from the xUnit suite.
- Use disposable PostgreSQL for relational or concurrency tests. Apply real migrations and use synthetic records and credentials. Use separate DbContext instances or HTTP requests for simultaneous writers. Reuse an existing fixture or CI service when possible. Use Testcontainers only when it fits the test environment and task.
- Assert the HTTP result and persistent outcome for the relevant risk. Useful cases include duplicate receipt replay, conflicting payload, overshipment or overreceipt, stale count, denied role and missing CSRF token. Assert that partial writes roll back and rejected attempts leave balances unchanged.
- For session changes, verify login, cookie-based access, logout and denial after logout. Use the existing script where supported. Run the smallest relevant checks first, then the broader suite when feasible.
- Report the commands and which checks exercised real PostgreSQL or authenticated HTTP. Keep tests away from shared Neon databases and avoid claiming end-to-end coverage from DI registration tests alone.
