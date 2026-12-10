using Arbor.Application.UseCases;
using Arbor.Domain;
using Arbor.Infrastructure.Git;

namespace Arbor.Tests;

public sealed class MergeRequestLinkTests
{
    private const string GitLabCreate = """
        Enumerating objects: 5, done.
        remote: 
        remote: To create a merge request for feat/x, visit:        
        remote:   https://gitlab.example.test/acme/arbor/-/merge_requests/new?merge_request%5Bsource_branch%5D=feat%2Fx        
        remote: 
        To https://gitlab.example.test/acme/arbor.git
         * [new branch]      feat/x -> feat/x
        """;

    private const string GitLabView = """
        remote: 
        remote: View merge request for feat/x:        
        remote:   https://gitlab.example.test/acme/arbor/-/merge_requests/9        
        remote: 
        """;

    private const string GitHubCreate = """
        remote: 
        remote: Create a pull request for 'feat/x' on GitHub by visiting:
        remote:      https://github.com/acme/arbor/pull/new/feat/x
        remote: 
        """;

    [Fact]
    public void ReadsGitLabsLinkToCreateAMergeRequest() =>
        Assert.Equal(new MergeRequestLink("https://gitlab.example.test/acme/arbor/-/merge_requests/new?merge_request%5Bsource_branch%5D=feat%2Fx", false), MergeRequestLink.FromPushOutput(GitLabCreate));

    [Fact]
    public void ReadsGitLabsLinkToAnOpenMergeRequest() =>
        Assert.Equal(new MergeRequestLink("https://gitlab.example.test/acme/arbor/-/merge_requests/9", true), MergeRequestLink.FromPushOutput(GitLabView));

    [Fact]
    public void ReadsGitHubsLinkToCreateAPullRequest() =>
        Assert.Equal(new MergeRequestLink("https://github.com/acme/arbor/pull/new/feat/x", false), MergeRequestLink.FromPushOutput(GitHubCreate));

    [Theory]
    [InlineData("Everything up-to-date")]
    [InlineData("")]
    [InlineData("remote: To create a merge request for feat/x, visit:")]
    [InlineData("remote: To create a merge request for feat/x, visit:\nremote:   javascript:alert(1)")]
    public void FindsNoLinkWithoutAHint(string output) => Assert.Null(MergeRequestLink.FromPushOutput(output));

    [Theory]
    [InlineData("https://gitlab.example.test/acme/arbor", "feat/x", "https://gitlab.example.test/acme/arbor/-/merge_requests/new?merge_request%5Bsource_branch%5D=feat%2Fx")]
    [InlineData("https://gitlab.example.test/acme/arbor/", "fix/a b", "https://gitlab.example.test/acme/arbor/-/merge_requests/new?merge_request%5Bsource_branch%5D=fix%2Fa%20b")]
    [InlineData("https://github.com/acme/arbor", "feat/x", "https://github.com/acme/arbor/pull/new/feat%2Fx")]
    public void BuildsThePageThatCreatesAMergeRequest(string project, string branch, string expected) => Assert.Equal(expected, MergeRequestLink.NewFor(project, branch));
}

/// <summary>A real push to a bare remote whose hook prints the same hint as GitLab.</summary>
public sealed class PushResultTests : IAsyncLifetime
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private readonly GitCli _git = new();
    private readonly string _root = Directory.CreateTempSubdirectory("arbor-push-").FullName;
    private string Repo => Path.Combine(_root, "work");
    private string Remote => Path.Combine(_root, "remote.git");

    public async Task InitializeAsync()
    {
        await _git.RunAsync(_root, ["init", "--bare", "--initial-branch=main", Remote], Ct);
        var hook = Path.Combine(Remote, "hooks", "post-receive");
        File.WriteAllText(hook, "#!/bin/sh\necho\necho 'To create a merge request for feat/x, visit:'\necho '  https://gitlab.example.test/acme/arbor/-/merge_requests/new?merge_request%5Bsource_branch%5D=feat%2Fx'\n");
        if (!OperatingSystem.IsWindows())
        {
            File.SetUnixFileMode(hook, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }

        await _git.RunAsync(_root, ["init", "--initial-branch=feat/x", Repo], Ct);
        foreach (var setting in new[] { new[] { "user.name", "Test" }, ["user.email", "test@example.test"], ["commit.gpgsign", "false"] })
        {
            await _git.RunAsync(Repo, ["config", .. setting], Ct);
        }

        await _git.RunAsync(Repo, ["commit", "--allow-empty", "-m", "first"], Ct);
        await _git.RunAsync(Repo, ["remote", "add", "origin", Remote], Ct);
    }

    public Task DisposeAsync()
    {
        Directory.Delete(_root, recursive: true);
        return Task.CompletedTask;
    }

    [Fact]
    public async Task PushReturnsTheLinkTheServerPrinted()
    {
        var result = await new PushBranchUseCase(new GitRemoteManager(_git)).ExecuteAsync(new PushBranch(Repo, "origin", "feat/x", false, true), Ct);
        Assert.Equal(new PushResult("https://gitlab.example.test/acme/arbor/-/merge_requests/new?merge_request%5Bsource_branch%5D=feat%2Fx", false), result);
    }

    [Fact]
    public async Task PushWithoutAHintReturnsNoLink()
    {
        File.Delete(Path.Combine(Remote, "hooks", "post-receive"));
        var result = await new PushBranchUseCase(new GitRemoteManager(_git)).ExecuteAsync(new PushBranch(Repo, "origin", "feat/x", false, true), Ct);
        Assert.Equal(new PushResult(null, false), result);
    }
}
