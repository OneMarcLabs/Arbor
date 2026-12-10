using Arbor.Domain;
using Arbor.Infrastructure.Git;

namespace Arbor.Tests;

public sealed class GitAdapterTests : IAsyncLifetime
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private readonly GitCli _git = new();
    private readonly string _repo = Directory.CreateTempSubdirectory("arbor-test-").FullName;
    private GitWorkingTree Tree => new(_git);
    private GitHistoryReader History => new(_git);
    private GitBranchManager Branches => new(_git);
    private GitConflictResolver Conflicts => new(_git);
    private GitHistoryRewriter Rewriter => new(_git);

    public async Task InitializeAsync()
    {
        await _git.RunAsync(_repo, ["init", "--initial-branch=main"], Ct);
        await _git.RunAsync(_repo, ["config", "user.name", "Test"], Ct);
        await _git.RunAsync(_repo, ["config", "user.email", "test@example.test"], Ct);
        await _git.RunAsync(_repo, ["config", "commit.gpgsign", "false"], Ct);
    }

    public Task DisposeAsync()
    {
        Directory.Delete(_repo, recursive: true);
        return Task.CompletedTask;
    }

    private void Write(string name, string content) => File.WriteAllText(Path.Combine(_repo, name), content);
    private string Read(string name) => File.ReadAllText(Path.Combine(_repo, name));

    private async Task CommitFile(string name, string content, string message)
    {
        Write(name, content);
        await Tree.StageAsync(_repo, [name], Ct);
        await Tree.CommitAsync(_repo, message, false, Ct);
    }

    private async Task PrepareConflict()
    {
        await CommitFile("f.txt", "base\n", "base");
        await Branches.CreateAsync(_repo, new RefName("feature"), new RefName("main"), true, Ct);
        await CommitFile("f.txt", "theirs\n", "feature change");
        await Branches.SwitchAsync(_repo, new RefName("main"), Ct);
        await CommitFile("f.txt", "ours\n", "main change");
    }

    [Fact]
    public async Task HandlesRepositoryWithNoCommits()
    {
        Assert.Empty(await History.LogAsync(_repo, 100, Ct));
        var status = await Tree.StatusAsync(_repo, Ct);
        Assert.Equal("main", status.Head);
        Assert.Null(status.Oid);
    }

    [Fact]
    public async Task ReportsStatusForPathsWithSpacesAndRenames()
    {
        await CommitFile("old name.txt", "one\ntwo\nthree\n", "first");
        await _git.RunAsync(_repo, ["mv", "old name.txt", "new name.txt"], Ct);
        Write("untracked file.txt", "x");

        var entries = (await Tree.StatusAsync(_repo, Ct)).Entries;
        Assert.Contains(new StatusEntry("new name.txt", "old name.txt", EntryKind.Renamed, "R", "."), entries);
        Assert.Contains(new StatusEntry("untracked file.txt", null, EntryKind.Untracked, ".", "?"), entries);
    }

    [Fact]
    public async Task StagesSingleHunkThroughPatch()
    {
        var lines = Enumerable.Range(0, 30).Select(i => $"line {i}").ToArray();
        await CommitFile("f.txt", string.Join('\n', lines) + "\n", "first");
        lines[1] = "changed top";
        lines[28] = "changed bottom";
        Write("f.txt", string.Join('\n', lines) + "\n");

        var diff = await Tree.DiffAsync(_repo, "f.txt", false, Ct);
        var secondHunk = diff.IndexOf("\n@@", diff.IndexOf("\n@@", StringComparison.Ordinal) + 1, StringComparison.Ordinal) + 1;
        await Tree.ApplyPatchToIndexAsync(_repo, diff[..secondHunk], false, Ct);

        var staged = await Tree.DiffAsync(_repo, "f.txt", true, Ct);
        Assert.Contains("changed top", staged);
        Assert.DoesNotContain("changed bottom", staged);
    }

    [Fact]
    public async Task DetectsMergeConflictAndCompletesIt()
    {
        await PrepareConflict();
        await Assert.ThrowsAsync<GitException>(() => Rewriter.MergeAsync(_repo, new RefName("feature"), false, Ct));

        Assert.Equal(OperationKind.Merge, await Conflicts.CurrentOperationAsync(_repo, Ct));
        Assert.Equal(EntryKind.Conflicted, (await Tree.StatusAsync(_repo, Ct)).Entries[0].Kind);
        Assert.Equal("ours\n", await Conflicts.ReadSideAsync(_repo, "f.txt", ConflictSide.Ours, Ct));
        Assert.Equal("theirs\n", await Conflicts.ReadSideAsync(_repo, "f.txt", ConflictSide.Theirs, Ct));

        await Conflicts.ResolveWithAsync(_repo, "f.txt", ConflictSide.Theirs, Ct);
        await Tree.StageAsync(_repo, ["f.txt"], Ct);
        await Conflicts.ContinueAsync(_repo, OperationKind.Merge, Ct);

        Assert.Null(await Conflicts.CurrentOperationAsync(_repo, Ct));
        Assert.Equal("theirs\n", Read("f.txt"));
        Assert.Equal(2, (await History.LogAsync(_repo, 1, Ct))[0].Parents.Count);
    }

    [Fact]
    public async Task AbortsConflictingRebaseAndRestoresBranch()
    {
        await PrepareConflict();
        await Branches.SwitchAsync(_repo, new RefName("feature"), Ct);
        await Assert.ThrowsAsync<GitException>(() => Rewriter.RebaseAsync(_repo, new RefName("main"), Ct));

        Assert.Equal(OperationKind.Rebase, await Conflicts.CurrentOperationAsync(_repo, Ct));
        await Conflicts.AbortAsync(_repo, OperationKind.Rebase, Ct);
        Assert.Null(await Conflicts.CurrentOperationAsync(_repo, Ct));
        Assert.Equal("theirs\n", Read("f.txt"));
    }

    [Fact]
    public async Task ManagesStashesTagsAndBlame()
    {
        await CommitFile("f.txt", "a\n", "first");
        var tags = new GitTagManager(_git);
        await tags.CreateAsync(_repo, new RefName("v1"), new RefName("HEAD"), "release", Ct);
        var head = (await History.LogAsync(_repo, 1, Ct))[0].Hash;
        Assert.Equal([new Tag("v1", head)], await tags.ListAsync(_repo, Ct));

        var stashes = new GitStashManager(_git);
        Write("f.txt", "b\n");
        await stashes.PushAsync(_repo, "wip", false, Ct);
        Assert.Equal("a\n", Read("f.txt"));
        var stash = Assert.Single(await stashes.ListAsync(_repo, Ct));
        Assert.Contains("wip", stash.Subject);
        await stashes.PopAsync(_repo, new RefName(stash.Ref), Ct);
        Assert.Equal("b\n", Read("f.txt"));

        Assert.Equal("b", (await History.BlameAsync(_repo, "f.txt", Ct))[0].Content);
    }

    [Fact]
    public void RejectsRevisionsThatLookLikeOptions() =>
        Assert.Throws<DomainException>(() => new RefName("--orphan"));

    [Fact]
    public async Task RefusesFilesOutsideTheRepository() =>
        await Assert.ThrowsAsync<DomainException>(() => new RepositoryFiles().ReadAsync(_repo, "../outside", Ct));
}
