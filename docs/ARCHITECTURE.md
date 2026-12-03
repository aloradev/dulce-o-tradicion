# Architecture and conventions

## Recommended repo
```
apps/
  admin/                  # React + TypeScript + Vite
  api/                    # ASP.NET Core API project
src/
  DulceTradicion.Domain/
  DulceTradicion.Application/
  DulceTradicion.Infrastructure/
tests/
  DulceTradicion.UnitTests/
  DulceTradicion.IntegrationTests/
  # frontend tests under apps/admin
infra/
  docker-compose.yml
  # local Postgres only initially
docs/
  PRODUCT.md
  ARCHITECTURE.md
  BACKLOG.md
  adr/
AGENTS.md
README.md
.env.example
```

A different equally clear layout is fine if justified in an ADR. Keep a single solution file. C# namespaces match folder layout.

## Backend boundaries
- Domain: entities, invariants, value objects and pure rules.
- Application: use cases, request/response contracts, interfaces needed for side effects, authorization policies and validation; no HTTP or PostgreSQL details.
- Infrastructure: EF Core context/configurations/migrations, identity persistence, storage and external adapter implementations.
- API: routing, auth, DTO mapping, error middleware, options and DI composition root.
- No circular project references. Use ASP.NET Core DI only; scoped persistence and services.
- Use one PostgreSQL database for MVP, explicit tables/foreign keys/indexes and migrations.
- Consistent error contracts with ProblemDetails; pagination conventions; swagger/OpenAPI in development.

## Frontend
- React Router, TanStack Query only if justified, React Hook Form + Zod for nontrivial forms; avoid large state frameworks for server state.
- Components accessible/responsive, desktop-first but delivery workflow usable on mobile. UI texts in Mexican Spanish.
- Typed API client, no direct hardcoded URLs; environment variables only for public frontend config. Avoid unnecessary heavy dependencies.

## Dev and deployment
- Local cost zero; Docker Compose for DB; run API and Vite on host with documented scripts. Optional full-container setup later.
- Frontend can eventually deploy to Cloudflare Pages; backend to ARM64 Linux Docker and PostgreSQL, only after assessing free capacity/backup risk. No deploy during Sprint 0.
- Health endpoints and OpenAPI; structured logs; backups off-host before real pilot; migrations run via controlled deployment step, not silently on every API startup.

## Initial quality gates
- dotnet format or analyzers, build, test.
- frontend lint, TypeScript typecheck, build.
- CI workflows for basic checks if local commands are confirmed.
- Dependency injection unit/integration test verifying API service registration and startup where feasible.
