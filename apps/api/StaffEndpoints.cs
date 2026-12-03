using System.Security.Claims;
using DulceTradicion.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace DulceTradicion.Api;

internal static class StaffEndpoints
{
    internal static void MapStaff(this WebApplication app)
    {
        var staff = app.MapGroup("/api/staff").RequireAuthorization(nameof(StaffRole.Admin));
        staff.MapGet("", async (OperationsDbContext db, HttpResponse response, CancellationToken ct) =>
        {
            response.Headers.CacheControl = "no-store";
            var accounts = await db.StaffAccounts.AsNoTracking().OrderBy(x => x.NormalizedUserName)
                .Select(x => new { x.Id, x.UserName, x.Role }).ToListAsync(ct);
            return Results.Ok(accounts.Select(x => new StaffDetails(x.Id, x.UserName, x.Role.ToString())));
        });
        staff.MapPost("", CreateAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
        app.MapPost("/api/auth/password", ChangePasswordAsync).RequireAuthorization()
            .RequireRateLimiting("staff-login").AddEndpointFilter(SessionAccess.CheckCsrf);
    }

    private static async Task<IResult> CreateAsync(NewStaff input, UserManager<StaffAccount> users)
    {
        var name = input.UserName?.Trim();
        if (string.IsNullOrWhiteSpace(name) || name.Length > 256)
            return Validation("userName", "Captura un nombre de usuario de hasta 256 caracteres.");
        if (!Enum.GetNames<StaffRole>().Contains(input.Role, StringComparer.Ordinal) ||
            !Enum.TryParse<StaffRole>(input.Role, out var role))
            return Validation("role", "Selecciona un rol válido.");
        if (string.IsNullOrEmpty(input.Password) || input.Password.Length > 1024)
            return Validation("password", "Captura una contraseña inicial válida.");

        var account = new StaffAccount { UserName = name, Role = role };
        var result = await users.CreateAsync(account, input.Password);
        return result.Succeeded
            ? Results.Json(new StaffDetails(account.Id, account.UserName, role.ToString()), statusCode: 201)
            : IdentityFailure(result);
    }

    private static async Task<IResult> ChangePasswordAsync(PasswordChange input, ClaimsPrincipal principal,
        UserManager<StaffAccount> users, SignInManager<StaffAccount> signIn)
    {
        if (string.IsNullOrEmpty(input.CurrentPassword) || input.CurrentPassword.Length > 1024 ||
            string.IsNullOrEmpty(input.NewPassword) || input.NewPassword.Length > 1024)
            return Validation("password", "Captura la contraseña actual y la nueva.");
        var account = await users.GetUserAsync(principal);
        if (account is null) return Results.Unauthorized();

        var result = await users.ChangePasswordAsync(account, input.CurrentPassword, input.NewPassword);
        if (!result.Succeeded) return IdentityFailure(result);
        await signIn.RefreshSignInAsync(account);
        return Results.NoContent();
    }

    private static IResult IdentityFailure(IdentityResult result)
    {
        var codes = result.Errors.Select(error => error.Code).ToArray();
        if (codes.Contains("DuplicateUserName") || codes.Contains("DuplicateAccount")) return Results.Conflict();
        if (codes.Contains("ConcurrencyFailure")) return Results.Conflict();
        if (codes.Contains("InvalidUserName"))
            return Validation("userName", "Usa letras sin acentos, números o los caracteres -._@+.");
        if (codes.Contains("PasswordMismatch"))
            return Validation("currentPassword", "La contraseña actual es incorrecta.");
        return Validation("password", "Usa al menos 12 caracteres, con mayúsculas, minúsculas, un número y un símbolo.");
    }

    private static IResult Validation(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    internal sealed record NewStaff(string? UserName, string? Role, string? Password);
    internal sealed record PasswordChange(string? CurrentPassword, string? NewPassword);
    private sealed record StaffDetails(Guid Id, string UserName, string Role);
}
