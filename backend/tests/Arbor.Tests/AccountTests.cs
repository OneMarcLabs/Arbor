using System.Net;
using Arbor.Application;
using Arbor.Application.UseCases;
using Arbor.Domain;
using Arbor.Infrastructure.Git;
using Arbor.Infrastructure.Storage;
using Arbor.Infrastructure.System;

namespace Arbor.Tests;

public sealed class AccountTests : IDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private readonly string _root = Directory.CreateTempSubdirectory("arbor-acc-").FullName;

    public void Dispose() => Directory.Delete(_root, recursive: true);

    private sealed class FakeVerifier(string username = "jdoe") : ITokenVerifier
    {
        public Task<string> VerifyAsync(ServerUrl server, string token, CancellationToken ct) => Task.FromResult(username);
    }

    private sealed class RejectingVerifier : ITokenVerifier
    {
        public Task<string> VerifyAsync(ServerUrl server, string token, CancellationToken ct) => throw new OperationFailedException("rejected");
    }

    private sealed class FakeCredentials : ICredentialStore
    {
        public Dictionary<string, string> Secrets { get; } = [];
        public Task StoreAsync(ServerUrl server, string username, string secret, CancellationToken ct) { Secrets[$"{server.Value}|{username}"] = secret; return Task.CompletedTask; }
        public Task EraseAsync(ServerUrl server, string username, CancellationToken ct) { Secrets.Remove($"{server.Value}|{username}"); return Task.CompletedTask; }
    }

    private sealed class StubHandler(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public HttpRequestMessage? Request { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Request = request;
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body) });
        }
    }

    private JsonAccountStore Store => new(new AppDataLocation(_root));

    [Theory]
    [InlineData("ftp://host")]
    [InlineData("not a url")]
    [InlineData("https://user:pw@host")]
    public void RejectsInvalidServerUrls(string url) => Assert.Throws<DomainException>(() => new ServerUrl(url));

    [Fact]
    public void NormalisesServerUrls() => Assert.Equal("https://gitlab.example.test/sub", new ServerUrl(" https://gitlab.example.test/sub/ ").Value);

    [Fact]
    public async Task StoresTokenOnlyInCredentialStore()
    {
        var credentials = new FakeCredentials();
        var account = await new AddAccountUseCase(new FakeVerifier(), credentials, Store).ExecuteAsync(new AddAccount("https://gitlab.example.test", "secret-token"), Ct);

        Assert.Equal("jdoe", account.Username);
        Assert.Equal("secret-token", credentials.Secrets["https://gitlab.example.test|jdoe"]);
        Assert.DoesNotContain("secret-token", await File.ReadAllTextAsync(Path.Join(_root, "accounts.json"), Ct));
    }

    [Fact]
    public async Task DoesNotStoreAnythingWhenVerificationFails()
    {
        var credentials = new FakeCredentials();
        await Assert.ThrowsAsync<OperationFailedException>(() => new AddAccountUseCase(new RejectingVerifier(), credentials, Store).ExecuteAsync(new AddAccount("https://gitlab.example.test", "bad"), Ct));

        Assert.Empty(credentials.Secrets);
        Assert.Empty(await Store.GetAllAsync(Ct));
    }

    [Fact]
    public async Task RemovingAnAccountErasesItsSecret()
    {
        var credentials = new FakeCredentials();
        var account = await new AddAccountUseCase(new FakeVerifier(), credentials, Store).ExecuteAsync(new AddAccount("https://gitlab.example.test", "t"), Ct);

        await new RemoveAccountUseCase(credentials, Store).ExecuteAsync(new RemoveAccount(account.Id), Ct);

        Assert.Empty(credentials.Secrets);
        Assert.Empty(await Store.GetAllAsync(Ct));
    }

    [Fact]
    public void AddAccountNeverFormatsTheToken() => Assert.DoesNotContain("secret-token", new AddAccount("https://h", "secret-token").ToString());

    [Fact]
    public async Task VerifierSendsTokenAndReadsUsername()
    {
        var handler = new StubHandler(HttpStatusCode.OK, """{"username":"jdoe"}""");
        using var verifier = new GitLabTokenVerifier(new HttpClient(handler));
        var username = await verifier.VerifyAsync(new ServerUrl("https://gitlab.example.test"), "tok", Ct);

        Assert.Equal("jdoe", username);
        Assert.Equal("https://gitlab.example.test/api/v4/user", handler.Request!.RequestUri!.ToString());
        Assert.Equal("tok", handler.Request.Headers.GetValues("PRIVATE-TOKEN").Single());
    }

    [Fact]
    public async Task VerifierExplainsRejectedTokens()
    {
        using var verifier = new GitLabTokenVerifier(new HttpClient(new StubHandler(HttpStatusCode.Unauthorized, "{}")));
        var error = await Assert.ThrowsAsync<OperationFailedException>(() => verifier.VerifyAsync(new ServerUrl("https://h.example.test"), "tok", Ct));
        Assert.Contains("read_api", error.Message);
    }

    [Fact]
    public async Task CredentialStoreRoundTripsThroughGit()
    {
        // A repository-local helper keeps this test away from the real keyring.
        var git = new GitCli();
        var file = Path.Join(_root, "credentials");
        await git.RunAsync(_root, ["init"], Ct);
        await git.RunAsync(_root, ["config", "--local", "--replace-all", "credential.helper", ""], Ct);
        await git.RunAsync(_root, ["config", "--local", "--add", "credential.helper", $"store --file={file}"], Ct);

        var store = new GitCredentialStore(git, _root);
        var server = new ServerUrl("https://gitlab.example.test");
        await store.StoreAsync(server, "jdoe", "s3cret", Ct);
        var filled = await git.RunAsync(_root, ["credential", "fill"], Ct, "url=https://gitlab.example.test\nusername=jdoe\n\n");
        Assert.Contains("password=s3cret", filled);

        await store.EraseAsync(server, "jdoe", Ct);
        Assert.DoesNotContain("s3cret", await File.ReadAllTextAsync(file, Ct));
    }
}
