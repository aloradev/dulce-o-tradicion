# Internal staff accounts

Each staff account has one of the four operational roles. ASP.NET Core Identity manages username normalization, password validation and hashing, principal generation, and security stamps. A small EF Core user store persists this model in the existing operations context. The API issues same-site HTTPS cookies and requires an antiforgery token for login and logout.

The explicit development setup command provisions the first administrator. Authenticated administrators can create staff accounts and assign one role per account. Staff can change their own passwords. Account creation and password changes require an antiforgery token.
