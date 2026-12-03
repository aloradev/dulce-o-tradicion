using System.Security.Claims;
using DulceTradicion.Infrastructure;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;

namespace DulceTradicion.Api;

internal static class SessionAccess
{
    internal static void AddSessionAccess(this IServiceCollection services)
    {
        services.AddIdentityCore<StaffAccount>(options => options.Password.RequiredLength = 12)
            .AddUserStore<StaffAccountStore>()
            .AddClaimsPrincipalFactory<StaffClaimsFactory>()
            .AddSignInManager();
        services.AddAntiforgery(options =>
        {
            options.HeaderName = "X-CSRF-TOKEN";
            options.Cookie.Name = "__Host-Dulce.Csrf";
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        });
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = 429;
            options.AddFixedWindowLimiter("staff-login", limiter =>
            {
                limiter.PermitLimit = 30;
                limiter.Window = TimeSpan.FromMinutes(1);
            });
        });
        services.AddAuthentication(IdentityConstants.ApplicationScheme)
            .AddCookie(IdentityConstants.ApplicationScheme, options =>
            {
                options.Cookie.Name = "__Host-Dulce.Session";
                options.Cookie.HttpOnly = true;
                options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
                options.Cookie.SameSite = SameSiteMode.Lax;
                options.ExpireTimeSpan = TimeSpan.FromHours(8);
                options.Events.OnValidatePrincipal = SecurityStampValidator.ValidatePrincipalAsync;
                options.Events.OnRedirectToLogin = context =>
                {
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    return Task.CompletedTask;
                };
                options.Events.OnRedirectToAccessDenied = context =>
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    return Task.CompletedTask;
                };
            });
        services.AddAuthorization(options =>
        {
            options.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build();
            foreach (var role in Enum.GetNames<StaffRole>())
                options.AddPolicy(role, policy => policy.RequireRole(role));
        });
    }

    internal static void MapSession(this WebApplication app)
    {
        app.MapGet("/api/auth/csrf", (HttpContext context, IAntiforgery csrf) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            return Results.Ok(new { token = csrf.GetAndStoreTokens(context).RequestToken });
        }).AllowAnonymous();
        app.MapPost("/api/auth/login", async (LoginInput input, SignInManager<StaffAccount> manager) =>
        {
            if (string.IsNullOrWhiteSpace(input.UserName) || input.UserName.Length > 256 ||
                string.IsNullOrEmpty(input.Password) || input.Password.Length > 1024)
                return Results.BadRequest();
            var result = await manager.PasswordSignInAsync(input.UserName.Trim(), input.Password, false, false);
            return result.Succeeded ? Results.NoContent() : Results.Unauthorized();
        }).AllowAnonymous().RequireRateLimiting("staff-login").AddEndpointFilter(CheckCsrf);
        app.MapPost("/api/auth/logout", async (HttpContext context) =>
        {
            await Microsoft.AspNetCore.Authentication.AuthenticationHttpContextExtensions.SignOutAsync(context, IdentityConstants.ApplicationScheme);
            return Results.NoContent();
        }).RequireAuthorization().AddEndpointFilter(CheckCsrf);
        app.MapGet("/api/auth/me", (ClaimsPrincipal user, HttpResponse response) =>
        {
            response.Headers.CacheControl = "no-store";
            return Results.Ok(new
            {
                id = user.FindFirstValue(ClaimTypes.NameIdentifier),
                name = user.Identity?.Name,
                roles = user.FindAll(ClaimTypes.Role).Select(claim => claim.Value).ToArray()
            });
        }).RequireAuthorization();
    }

    internal static async ValueTask<object?> CheckCsrf(EndpointFilterInvocationContext invocation, EndpointFilterDelegate next)
    {
        var context = invocation.HttpContext;
        if (!await context.RequestServices.GetRequiredService<IAntiforgery>().IsRequestValidAsync(context))
            return Results.BadRequest();
        return await next(invocation);
    }

    internal sealed record LoginInput(string? UserName, string? Password);
}
