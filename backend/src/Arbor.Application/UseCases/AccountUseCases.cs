using Arbor.Domain;

namespace Arbor.Application.UseCases;

public sealed record ListAccounts;
public sealed class ListAccountsUseCase(IAccountStore store) : IUseCase<ListAccounts, IReadOnlyList<Account>>
{
    public Task<IReadOnlyList<Account>> ExecuteAsync(ListAccounts i, CancellationToken ct) => store.GetAllAsync(ct);
}

public sealed record AddAccount(string ServerUrl, string Token)
{
    // Keeps the token out of anything that formats this record, such as logs.
    public override string ToString() => $"AddAccount {{ ServerUrl = {ServerUrl} }}";
}

public sealed class AddAccountUseCase(ITokenVerifier verifier, ICredentialStore credentials, IAccountStore store) : IUseCase<AddAccount, Account>
{
    public async Task<Account> ExecuteAsync(AddAccount i, CancellationToken ct)
    {
        var server = new ServerUrl(i.ServerUrl);
        var token = i.Token?.Trim() ?? string.Empty;
        if (token.Length == 0 || ServerUrl.ContainsLineBreak(token))
        {
            throw new DomainException("The access token is not valid.");
        }

        var username = await verifier.VerifyAsync(server, token, ct);
        await credentials.StoreAsync(server, username, token, ct);

        var account = Account.Create(server, username);
        await store.UpdateAsync(all => [.. all.Where(item => item.ServerUrl != server.Value || item.Username != username), account], ct);
        return account;
    }
}

public sealed record RemoveAccount(string AccountId);
public sealed class RemoveAccountUseCase(ICredentialStore credentials, IAccountStore store) : CommandUseCase<RemoveAccount>
{
    protected override async Task RunAsync(RemoveAccount i, CancellationToken ct)
    {
        var account = (await store.GetAllAsync(ct)).FirstOrDefault(item => item.Id == i.AccountId)
            ?? throw new DomainException($"Unknown account: {i.AccountId}");
        await credentials.EraseAsync(new ServerUrl(account.ServerUrl), account.Username, ct);
        await store.UpdateAsync(all => all.Where(item => item.Id != i.AccountId).ToList(), ct);
    }
}
