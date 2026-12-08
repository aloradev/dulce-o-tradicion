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

The first migration establishes the `dulce` schema. The StaffAccounts migration adds the internal user table, and Customers adds the client directory. The API never applies migrations on startup.

## Staff access in development

To open the staff panel, build the React app first (Node.js 22.12+ or 24 LTS):

~~~sh
cd apps/admin
npm ci
npm run build
cd ../..
~~~

Start the API with F5 in Visual Studio or run `dotnet run --project apps/api --launch-profile DulceTradicion.Api`. The panel is available at https://localhost:58785/admin/.

Apply the migrations above to the development database. In Visual Studio, open Manage User Secrets for the API and add `DevAdmin:UserName` and `DevAdmin:Password` alongside the connection setting. Use a unique password with at least 12 characters including uppercase, lowercase, digit and punctuation. From the solution root run:

~~~sh
dotnet run --project apps/api --launch-profile DulceTradicion.Api -- --create-dev-admin
~~~

This explicit command exits after setup. Repeating it preserves the existing administrator's password. Remove the bootstrap password from user secrets afterward. Start the API normally and use the HTTPS address for cookies.

Sign in as the administrator and open **Accesos → Nueva cuenta**. Assign the staff member a username, one role and an initial password. Each staff member can set a private password through **Mi cuenta → Cambiar contraseña**.

If a restricted development account cannot write the default ASP.NET key ring, set `DevelopmentKeyDirectory` to a private writable directory outside the repository. Restrict directory access to that account because this override persists key files without an encryptor. Normal installations can use the framework default.

The panel should call `GET /api/auth/csrf`, keep the returned token in memory, and send it in `X-CSRF-TOKEN` with a JSON `POST /api/auth/login` containing `userName` and `password`. After login, `GET /api/auth/me` returns the account and role. Obtain a fresh CSRF token before `POST /api/auth/logout`. Login and logout return 204 on success. The browser must retain cookies across these requests.

## Backend verification

The Backend checks workflow runs the solution build and tests on pushes and pull requests. It checks for model drift, migrates an empty PostgreSQL 17 service, verifies that the application schema exists, and calls the API readiness endpoint. The database is private to the CI runner and discarded after the job. Neon credentials are not required.

## Backup and recovery

Use the [backup and recovery guide](docs/BACKUP-RESTORE.md) to create a PostgreSQL archive and verify it in a separate local database before the pilot. CI runs the same scripts against synthetic data.

## Pilot acceptance

Use the [pilot walkthrough](docs/PILOT-UAT.md) to create an isolated local database and record acceptance results by staff role.
