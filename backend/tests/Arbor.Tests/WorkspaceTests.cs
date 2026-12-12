using Arbor.Application;
using Arbor.Application.UseCases;
using Arbor.Domain;
using Arbor.Infrastructure.Git;
using Arbor.Infrastructure.Storage;
using Arbor.Infrastructure.System;

namespace Arbor.Tests;

public sealed class WorkspaceTests : IDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private readonly string _root = Directory.CreateTempSubdirectory("arbor-ws-").FullName;

    public void Dispose() => Directory.Delete(_root, recursive: true);

    [Fact]
    public void KeepsARepositoryInOnlyOneGroup()
    {
        var workspace = Workspace.Create("Work").AddGroup("Team");
        var (first, second) = (workspace.Groups[0].Id, workspace.Groups[1].Id);

        workspace = workspace.AddRepositories(first, ["/r/a", "/r/b"]).AddRepositories(second, ["/r/a", "/r/c"]);
        Assert.Equal(["/r/a", "/r/b"], workspace.Groups[0].Repositories);
        Assert.Equal(["/r/c"], workspace.Groups[1].Repositories);

        workspace = workspace.MoveRepositories(["/r/a"], second);
        Assert.Equal(["/r/b"], workspace.Groups[0].Repositories);
        Assert.Equal(["/r/c", "/r/a"], workspace.Groups[1].Repositories);
    }

    [Fact]
    public void MovesAndRemovesSeveralRepositoriesAtOnce()
    {
        var workspace = Workspace.Create("Work").AddGroup("Team").AddGroup("Other");
        var (first, second, third) = (workspace.Groups[0].Id, workspace.Groups[1].Id, workspace.Groups[2].Id);
        workspace = workspace.AddRepositories(first, ["/r/a", "/r/b"]).AddRepositories(second, ["/r/c", "/r/d"]);

        workspace = workspace.MoveRepositories(["/r/d", "/r/a", "/r/a", "/r/unknown"], third);
        Assert.Equal(["/r/b"], workspace.Groups[0].Repositories);
        Assert.Equal(["/r/c"], workspace.Groups[1].Repositories);
        Assert.Equal(["/r/d", "/r/a"], workspace.Groups[2].Repositories);

        workspace = workspace.RemoveRepositories(["/r/b", "/r/d"]);
        Assert.Equal(["/r/c", "/r/a"], workspace.Groups.SelectMany(group => group.Repositories));
        Assert.Throws<DomainException>(() => workspace.MoveRepositories(["/r/c"], "missing"));
    }

    [Fact]
    public void RejectsBlankNamesAndUnknownGroups()
    {
        Assert.Throws<DomainException>(() => Workspace.Create("  "));
        Assert.Throws<DomainException>(() => Workspace.Create("w").RemoveGroup("missing"));
    }

    [Fact]
    public async Task PersistsWorkspacesAcrossStoreInstances()
    {
        var location = new AppDataLocation(Path.Join(_root, "data"));
        var created = await new CreateWorkspaceUseCase(new JsonWorkspaceStore(location)).ExecuteAsync(new CreateWorkspace("Work"), Ct);

        var loaded = Assert.Single(await new JsonWorkspaceStore(location).GetAllAsync(Ct));
        Assert.Equal(created.Id, loaded.Id);
        Assert.Equal(Workspace.DefaultGroupName, loaded.Groups[0].Name);
    }

    [Fact]
    public async Task ConcurrentUpdatesDoNotLoseWrites()
    {
        var store = new JsonWorkspaceStore(new AppDataLocation(Path.Join(_root, "data")));
        var create = new CreateWorkspaceUseCase(store);
        await Task.WhenAll(Enumerable.Range(0, 25).Select(i => create.ExecuteAsync(new CreateWorkspace($"w{i}"), Ct)));
        Assert.Equal(25, (await store.GetAllAsync(Ct)).Count);
    }

    [Fact]
    public async Task ScannerFindsRepositoriesAndSkipsIrrelevantFolders()
    {
        Directory.CreateDirectory(Path.Join(_root, "a", ".git"));
        Directory.CreateDirectory(Path.Join(_root, "a", "nested", ".git"));
        Directory.CreateDirectory(Path.Join(_root, "group", "b", ".git"));
        Directory.CreateDirectory(Path.Join(_root, "node_modules", "dep", ".git"));
        Directory.CreateDirectory(Path.Join(_root, "too", "deep", "c", ".git"));

        var found = await new FileSystemRepositoryScanner().FindRepositoriesAsync(_root, 2, Ct);
        Assert.Equal([new FoundRepository(Path.Join(_root, "a"), false), new FoundRepository(Path.Join(_root, "group", "b"), false)], found);
    }

    [Fact]
    public async Task ScannerFindsInitialisedSubmodulesDeclaredInGitmodules()
    {
        var super = Path.Join(_root, "platform");
        Directory.CreateDirectory(Path.Join(super, ".git", "modules", "core"));
        await File.WriteAllTextAsync(Path.Join(super, ".gitmodules"), """
            [submodule "core"]
            	path = core
            	url = ../core.git
            	branch = main
            [submodule "web/app"]
            	path = web/app
            	url = ../app.git
            [submodule "missing"]
            	path = missing
            	url = ../missing.git
            """, Ct);
        Directory.CreateDirectory(Path.Join(super, "core"));
        await File.WriteAllTextAsync(Path.Join(super, "core", ".git"), "gitdir: ../.git/modules/core", Ct);
        await File.WriteAllTextAsync(Path.Join(super, "core", ".gitmodules"), "[submodule \"inner\"]\n\tpath = inner\n", Ct);
        Directory.CreateDirectory(Path.Join(super, "core", "inner"));
        await File.WriteAllTextAsync(Path.Join(super, "core", "inner", ".git"), "gitdir: ../../.git/modules/core/modules/inner", Ct);
        Directory.CreateDirectory(Path.Join(super, "web", "app"));
        await File.WriteAllTextAsync(Path.Join(super, "web", "app", ".git"), "gitdir: ../../.git/modules/web/app", Ct);
        Directory.CreateDirectory(Path.Join(super, "missing"));
        Directory.CreateDirectory(Path.Join(super, "stray", ".git"));

        var found = await new FileSystemRepositoryScanner().FindRepositoriesAsync(_root, 2, Ct);

        Assert.Equal(
            [
                new FoundRepository(super, false),
                new FoundRepository(Path.Join(super, "core"), true),
                new FoundRepository(Path.Join(super, "core", "inner"), true),
                new FoundRepository(Path.Join(super, "web", "app"), true),
            ],
            found);
    }

    [Fact]
    public void GitmodulePathsAreReadFromPathKeysOnly()
    {
        var paths = FileSystemRepositoryScanner.ParseGitmodulePaths(
            ["[submodule \"a\"]", "\tpath = a", "\turl = x/path.git", "# path = commented", "  PATH=\"b c\"  ", "\tbranch = develop"]);
        Assert.Equal(["a", "b c"], paths);
    }

    [Fact]
    public async Task OverviewSummarisesRepositoriesAndReportsMissingOnes()
    {
        var git = new GitCli();
        var repo = Path.Join(_root, "repo");
        Directory.CreateDirectory(repo);
        await git.RunAsync(repo, ["init", "--initial-branch=main"], Ct);
        await File.WriteAllTextAsync(Path.Join(repo, "new.txt"), "x", Ct);

        var missing = Path.Join(_root, "missing");
        var useCase = new GetRepositoryOverviewsUseCase(new GitWorkingTree(git), new GitConflictResolver(git));
        var overviews = await useCase.ExecuteAsync(new GetRepositoryOverviews([repo, missing]), Ct);

        Assert.Equal("main", overviews[0].Branch);
        Assert.Equal(1, overviews[0].Untracked);
        Assert.Null(overviews[0].Error);
        Assert.NotNull(overviews[1].Error);
    }
}
