# Internal staff accounts

Each staff account has one of the four operational roles. ASP.NET Core Identity manages username normalization, password validation and hashing, principal generation, and security stamps. A small EF Core user store persists this model in the existing operations context. The API issues same-site HTTPS cookies and requires an antiforgery token for login and logout.

Only the explicit development setup command can create an administrator in this increment. Staff role assignment is not exposed over HTTP. Changes to the staffing model, such as multiple roles per person, should have a separate migration.
