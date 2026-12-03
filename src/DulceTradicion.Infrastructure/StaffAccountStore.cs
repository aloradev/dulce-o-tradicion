using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Infrastructure;

public sealed class StaffAccountStore(OperationsDbContext db) :
    IUserPasswordStore<StaffAccount>, IUserSecurityStampStore<StaffAccount>
{
    public Task<StaffAccount?> FindByNameAsync(string name, CancellationToken ct) =>
        db.StaffAccounts.SingleOrDefaultAsync(x => x.NormalizedUserName == name, ct);

    public Task<StaffAccount?> FindByIdAsync(string id, CancellationToken ct) =>
        Guid.TryParse(id, out var key) ? db.StaffAccounts.SingleOrDefaultAsync(x => x.Id == key, ct) : Task.FromResult<StaffAccount?>(null);

    public Task<IdentityResult> CreateAsync(StaffAccount user, CancellationToken ct)
    {
        db.Add(user);
        return SaveAsync(ct);
    }

    public Task<IdentityResult> UpdateAsync(StaffAccount user, CancellationToken ct)
    {
        db.Update(user);
        user.Version = Guid.NewGuid();
        return SaveAsync(ct);
    }

    public Task<IdentityResult> DeleteAsync(StaffAccount user, CancellationToken ct)
    {
        db.Remove(user);
        return SaveAsync(ct);
    }

    private async Task<IdentityResult> SaveAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return IdentityResult.Success;
        }
        catch (DbUpdateConcurrencyException)
        {
            return IdentityResult.Failed(new IdentityErrorDescriber().ConcurrencyFailure());
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return IdentityResult.Failed(new IdentityError { Code = "DuplicateAccount" });
        }
    }

    public Task<string> GetUserIdAsync(StaffAccount user, CancellationToken ct) => Task.FromResult(user.Id.ToString());
    public Task<string?> GetUserNameAsync(StaffAccount user, CancellationToken ct) => Task.FromResult<string?>(user.UserName);
    public Task<string?> GetNormalizedUserNameAsync(StaffAccount user, CancellationToken ct) => Task.FromResult<string?>(user.NormalizedUserName);
    public Task<string?> GetPasswordHashAsync(StaffAccount user, CancellationToken ct) => Task.FromResult(user.PasswordHash);
    public Task<bool> HasPasswordAsync(StaffAccount user, CancellationToken ct) => Task.FromResult(user.PasswordHash != null);
    public Task<string?> GetSecurityStampAsync(StaffAccount user, CancellationToken ct) => Task.FromResult<string?>(user.SecurityStamp);

    public Task SetUserNameAsync(StaffAccount user, string? name, CancellationToken ct)
    {
        user.UserName = name ?? "";
        return Task.CompletedTask;
    }
    public Task SetNormalizedUserNameAsync(StaffAccount user, string? name, CancellationToken ct)
    {
        user.NormalizedUserName = name ?? "";
        return Task.CompletedTask;
    }
    public Task SetPasswordHashAsync(StaffAccount user, string? hash, CancellationToken ct)
    {
        user.PasswordHash = hash;
        return Task.CompletedTask;
    }
    public Task SetSecurityStampAsync(StaffAccount user, string stamp, CancellationToken ct)
    {
        user.SecurityStamp = stamp;
        return Task.CompletedTask;
    }
    public void Dispose() { }
}
