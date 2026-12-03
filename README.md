# Dulce o Tradición

Internal operations platform for the hotel supply business. Run these commands from the repository root with the .NET 10 SDK.

~~~sh
dotnet restore DulceTradicion.slnx
dotnet build DulceTradicion.slnx --no-restore
dotnet test DulceTradicion.slnx --no-build
dotnet run --project apps/api --no-launch-profile --urls http://127.0.0.1:5080
~~~

Open http://127.0.0.1:5080/health/live to check API liveness. This endpoint does not test database connectivity.

## Local database

Install Docker with Compose v2. Copy .env.example to .env using PowerShell Copy-Item or Bash cp. Set POSTGRES_PASSWORD to a unique local password, then run:

~~~sh
docker compose --env-file .env -f infra/docker-compose.yml up -d --wait
~~~

PostgreSQL listens on localhost:5432 with database and user dulce. Set the API environment variable `ConnectionStrings__Dulce` in the shell running the API to an Npgsql connection string for this database. For example, use `Host=127.0.0.1;Port=5432;Database=dulce;Username=dulce;Password=<local-password>` and substitute your own password. Compose reads the .env file; the host API reads its environment.

Open http://127.0.0.1:5080/health/ready to check database access. HTTP 200 means the API executed a database query. HTTP 503 means the database is unavailable or the connection is unconfigured.

## Database schema

The API accepts either a native Npgsql connection string or a Neon PostgreSQL URL in `ConnectionStrings:Dulce`. For Visual Studio development, use Manage User Secrets on the API project. Keep credentials out of the repository and terminal command history.

Run these commands from the solution root to restore the pinned CLI, check model drift and review the migration SQL offline:

~~~sh
dotnet tool restore
dotnet ef migrations has-pending-model-changes --project src/DulceTradicion.Infrastructure --startup-project apps/api
dotnet ef migrations script --idempotent --project src/DulceTradicion.Infrastructure --startup-project apps/api
~~~

To apply the reviewed migration to your configured development database, run:

~~~sh
dotnet ef database update --project src/DulceTradicion.Infrastructure --startup-project apps/api -- --environment Development
~~~

The first migration establishes the `dulce` schema. The API never applies migrations on startup. Clients and Identity tables follow in their respective slices.

## Backend verification

The Backend checks workflow runs the solution build and tests on pushes and pull requests. It checks for model drift, migrates an empty PostgreSQL 17 service, verifies that the application schema exists, and calls the API readiness endpoint. The database is private to the CI runner and discarded after the job. Neon credentials are not required.
