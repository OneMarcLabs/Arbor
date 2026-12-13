using Arbor.Application;
using Arbor.Application.UseCases;
using Arbor.Domain;
using Arbor.Infrastructure.Git;
using Arbor.Infrastructure.Graphs;
using Arbor.Infrastructure.Storage;

namespace Arbor.Tests;

public sealed class GraphTests : IDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private readonly string _root = Directory.CreateTempSubdirectory("arbor-graphs-").FullName;
    private AppDataLocation Data => new(Path.Join(_root, "data"));

    public void Dispose()
    {
        try
        {
            Directory.Delete(_root, recursive: true);
        }
        catch (IOException)
        {
            // Left to the system's cleanup of temporary files.
        }
    }

    [Fact]
    public void AGraphIsStaleOnceTheRepositoryMovesToAnotherCommit()
    {
        var record = new GraphRecord("/r/a", "abc", DateTimeOffset.UnixEpoch, "1.0");
        Assert.Equal(GraphState.Missing, GraphRules.StateOf(null, "abc"));
        Assert.Equal(GraphState.Current, GraphRules.StateOf(record, "abc"));
        Assert.Equal(GraphState.Stale, GraphRules.StateOf(record, "def"));
        Assert.Equal(GraphState.Current, GraphRules.StateOf(record, null));
        Assert.Equal(GraphState.Unavailable, GraphRules.StateOf(null, null));
    }

    [Fact]
    public void TheFolderOfAGraphIsReadableSafeAndUniqueToThePath()
    {
        var first = GraphRules.FolderName("/code/Billing Domain");
        Assert.StartsWith("Billing-Domain-", first);
        Assert.Equal(first, GraphRules.FolderName("/code/Billing Domain"));
        Assert.NotEqual(first, GraphRules.FolderName("/other/Billing Domain"));
        Assert.DoesNotContain("..", GraphRules.FolderName("/code/.."));
        Assert.All(GraphRules.FolderName("C:\\code\\a b/..\\x?y").ToCharArray(), character => Assert.True(char.IsAsciiLetterOrDigit(character) || character is '-' or '_' or '.'));
    }

    [Fact]
    public async Task TheStoreKeepsARecordOnlyWithItsGraphAndRefusesAnIdThatIsAPath()
    {
        var store = new FileGraphStore(Data);
        var record = new GraphRecord("/r/a", "abc", DateTimeOffset.UnixEpoch, "1.0");
        await store.WriteAsync("w1", record, Ct);
        // The record alone is not a graph.
        Assert.Null(await store.ReadAsync("w1", "/r/a", Ct));
        await File.WriteAllTextAsync(Path.Join(store.FolderFor("w1", "/r/a"), "graph.json"), "{}", Ct);
        Assert.Equal(record, await store.ReadAsync("w1", "/r/a", Ct));
        Assert.Null(await store.ReadAsync("w2", "/r/a", Ct));

        await store.ClearAsync("w1", Ct);
        Assert.Null(await store.ReadAsync("w1", "/r/a", Ct));
        await Assert.ThrowsAsync<OperationFailedException>(() => store.ClearAsync("../w1", Ct));
        Assert.Throws<OperationFailedException>(() => store.FolderFor("", "/r/a"));
    }

    [Fact]
    public async Task BuildsWhatIsMissingOrStaleAndReportsWhatFailed()
    {
        var workspaces = new JsonWorkspaceStore(Data);
        var workspace = Workspace.Create("Platform");
        await workspaces.UpdateAsync(_ => [workspace.AddRepositories(workspace.Groups[0].Id, ["/r/a", "/r/b", "/r/broken", "/r/empty"])], Ct);
        var heads = new FakeHeads { ["/r/a"] = "a1", ["/r/b"] = "b1", ["/r/broken"] = "x1" };
        var tool = new FakeTool();
        var graphs = new FileGraphStore(Data);
        var reader = new WorkspaceGraphReader(workspaces, graphs, heads);
        var settings = new JsonSettingsStore(Data);
        var build = new BuildWorkspaceGraphsUseCase(reader, settings, tool, graphs);
        var status = new GetWorkspaceGraphsUseCase(reader);

        var before = await status.ExecuteAsync(new GetWorkspaceGraphs(workspace.Id), Ct);
        Assert.Equal((4, 0, 0, 3, 1), (before.Repositories, before.Current, before.Stale, before.Missing, before.Unavailable));

        var first = await build.ExecuteAsync(new BuildWorkspaceGraphs(workspace.Id), Ct);
        Assert.Equal(2, first.Built);
        Assert.Equal("/r/broken", Assert.Single(first.Failed).Repository);
        // The repository without a commit is left alone, and the output is never inside a repository.
        Assert.Equal(["/r/a", "/r/b", "/r/broken"], tool.Built.Order());
        Assert.All(tool.Folders, folder => Assert.StartsWith(Path.Join(Data.Directory, "graphs", workspace.Id), folder));
        Assert.True(tool.LocalOnly);

        heads["/r/b"] = "b2";
        var after = await status.ExecuteAsync(new GetWorkspaceGraphs(workspace.Id), Ct);
        Assert.Equal((1, 1, 1, 1), (after.Current, after.Stale, after.Missing, after.Unavailable));
        Assert.Equal(GraphState.Stale, after.Graphs.Single(graph => graph.Repository == "/r/b").State);

        tool.Built.Clear();
        tool.Failing = false;
        var second = await build.ExecuteAsync(new BuildWorkspaceGraphs(workspace.Id), Ct);
        Assert.Equal(2, second.Built);
        Assert.Equal(["/r/b", "/r/broken"], tool.Built.Order());

        tool.Built.Clear();
        Assert.Equal(3, (await build.ExecuteAsync(new BuildWorkspaceGraphs(workspace.Id, Rebuild: true), Ct)).Built);

        await new ClearWorkspaceGraphsUseCase(graphs).ExecuteAsync(new ClearWorkspaceGraphs(workspace.Id), Ct);
        Assert.Equal(3, (await status.ExecuteAsync(new GetWorkspaceGraphs(workspace.Id), Ct)).Missing);
    }

    [Fact]
    public async Task BuildsOnlyTheRepositoriesAskedForAndMakesThePageOfAGraphOnce()
    {
        var workspaces = new JsonWorkspaceStore(Data);
        var workspace = Workspace.Create("Platform");
        await workspaces.UpdateAsync(_ => [workspace.AddRepositories(workspace.Groups[0].Id, ["/r/a", "/r/b"])], Ct);
        var heads = new FakeHeads { ["/r/a"] = "a1", ["/r/b"] = "b1" };
        var tool = new FakeTool();
        var graphs = new FileGraphStore(Data);
        var reader = new WorkspaceGraphReader(workspaces, graphs, heads);
        var settings = new JsonSettingsStore(Data);
        var open = new OpenRepositoryGraphUseCase(reader, settings, tool, graphs);

        await Assert.ThrowsAsync<OperationFailedException>(() => open.ExecuteAsync(new OpenRepositoryGraph(workspace.Id, "/r/a"), Ct));

        var result = await new BuildWorkspaceGraphsUseCase(reader, settings, tool, graphs).ExecuteAsync(new BuildWorkspaceGraphs(workspace.Id, Repositories: ["/r/a"]), Ct);
        Assert.Equal(1, result.Built);
        Assert.Equal(["/r/a"], tool.Built);

        var first = await open.ExecuteAsync(new OpenRepositoryGraph(workspace.Id, "/r/a"), Ct);
        Assert.Equal(Path.Join(graphs.FolderFor(workspace.Id, "/r/a"), "graph.html"), first.File);
        Assert.False(first.Stale);
        await open.ExecuteAsync(new OpenRepositoryGraph(workspace.Id, "/r/a"), Ct);
        Assert.Equal(1, tool.Rendered);

        // A graph built again is newer than its page, so the page is made again; a stale graph still opens, and says so.
        File.SetLastWriteTimeUtc(Path.Join(graphs.FolderFor(workspace.Id, "/r/a"), "graph.json"), DateTime.UtcNow.AddMinutes(5));
        heads["/r/a"] = "a2";
        Assert.True((await open.ExecuteAsync(new OpenRepositoryGraph(workspace.Id, "/r/a"), Ct)).Stale);
        Assert.Equal(2, tool.Rendered);
        await Assert.ThrowsAsync<OperationFailedException>(() => open.ExecuteAsync(new OpenRepositoryGraph(workspace.Id, "/r/unknown"), Ct));
    }

    [Fact]
    public async Task RebuildsStaleGraphsOfTheRepositoriesGivenOnlyWhenTheSettingAsksForIt()
    {
        var workspaces = new JsonWorkspaceStore(Data);
        var platform = Workspace.Create("Platform");
        var other = Workspace.Create("Other");
        await workspaces.UpdateAsync(_ => [platform.AddRepositories(platform.Groups[0].Id, ["/r/a", "/r/b", "/r/new"]), other.AddRepositories(other.Groups[0].Id, ["/r/a", "/r/c"])], Ct);
        var heads = new FakeHeads { ["/r/a"] = "a1", ["/r/b"] = "b1", ["/r/c"] = "c1", ["/r/new"] = "n1" };
        var tool = new FakeTool();
        var graphs = new FileGraphStore(Data);
        var reader = new WorkspaceGraphReader(workspaces, graphs, heads);
        var settings = new JsonSettingsStore(Data);
        var build = new BuildWorkspaceGraphsUseCase(reader, settings, tool, graphs);
        var rebuild = new RebuildStaleGraphsUseCase(workspaces, reader, settings, tool, graphs);
        await build.ExecuteAsync(new BuildWorkspaceGraphs(platform.Id, Repositories: ["/r/a", "/r/b"]), Ct);
        await build.ExecuteAsync(new BuildWorkspaceGraphs(other.Id), Ct);
        heads["/r/a"] = "a2";
        heads["/r/b"] = "b2";
        heads["/r/c"] = "c2";
        tool.Built.Clear();

        // Off by default: the graphs stay stale.
        Assert.Equal(0, (await rebuild.ExecuteAsync(new RebuildStaleGraphs(["/r/a"]), Ct)).Built);
        Assert.Empty(tool.Built);

        await settings.SaveAsync(AppSettings.Create(AppSettings.DefaultBatchConcurrency, graphifyAutoRebuild: true), Ct);
        // The repository is in two workspaces and each has its own graph; one that never had a graph gets none.
        var result = await rebuild.ExecuteAsync(new RebuildStaleGraphs(["/r/a", "/r/new", "/r/unknown"]), Ct);
        Assert.Equal(2, result.Built);
        Assert.Empty(result.Failed);
        Assert.Equal(["/r/a", "/r/a"], tool.Built);
        var status = await new GetWorkspaceGraphsUseCase(reader).ExecuteAsync(new GetWorkspaceGraphs(platform.Id), Ct);
        Assert.Equal((1, 1, 1), (status.Current, status.Stale, status.Missing));

        // Nothing left to do for it, and a missing tool is not an error here.
        Assert.Equal(0, (await rebuild.ExecuteAsync(new RebuildStaleGraphs(["/r/a"]), Ct)).Built);
        var without = new RebuildStaleGraphsUseCase(workspaces, reader, settings, new FakeTool { Found = false }, graphs);
        Assert.Equal(0, (await without.ExecuteAsync(new RebuildStaleGraphs(["/r/b"]), Ct)).Built);
    }

    [Fact]
    public void ReadsTheNodesThatGraphifyListsAsAffected()
    {
        var result = AffectedResult.Parse("""
            Affected nodes for OrderService
            Relations: calls, references, imports
            Depth: 1
            - order.guard.ts [imports] src/lib/guards/order.guard.ts:L3
            - .constructor() [references] src/lib/pages/order [draft]/order.component.ts:L257
            - Checkout [uses] src/lib/checkout.ts
            - not a node line
            """);
        Assert.True(result.Matched);
        Assert.Equal(
            [
                new AffectedNode("order.guard.ts", "imports", "src/lib/guards/order.guard.ts", 3),
                new AffectedNode(".constructor()", "references", "src/lib/pages/order [draft]/order.component.ts", 257),
                new AffectedNode("Checkout", "uses", "src/lib/checkout.ts", null),
            ],
            result.Nodes);

        Assert.False(AffectedResult.Parse("No unique node match for Nothing").Matched);
        // A node that nothing depends on is found, with an empty answer.
        var alone = AffectedResult.Parse("Affected nodes for Alone\nDepth: 1\n");
        Assert.True(alone.Matched);
        Assert.Empty(alone.Nodes);
    }

    [Fact]
    public async Task AnswersWhatIsAffectedOnlyForARepositoryWithAGraphAndAPlainName()
    {
        var workspaces = new JsonWorkspaceStore(Data);
        var workspace = Workspace.Create("Platform");
        await workspaces.UpdateAsync(_ => [workspace.AddRepositories(workspace.Groups[0].Id, ["/r/a", "/r/b"])], Ct);
        var heads = new FakeHeads { ["/r/a"] = "a1", ["/r/b"] = "b1" };
        var tool = new FakeTool();
        var graphs = new FileGraphStore(Data);
        var reader = new WorkspaceGraphReader(workspaces, graphs, heads);
        var settings = new JsonSettingsStore(Data);
        var affected = new GetAffectedUseCase(reader, settings, tool, graphs);

        await Assert.ThrowsAsync<OperationFailedException>(() => affected.ExecuteAsync(new GetAffected(workspace.Id, "/r/a", "OrderService"), Ct));
        await new BuildWorkspaceGraphsUseCase(reader, settings, tool, graphs).ExecuteAsync(new BuildWorkspaceGraphs(workspace.Id, Repositories: ["/r/a"]), Ct);

        var view = await affected.ExecuteAsync(new GetAffected(workspace.Id, "/r/a", "  OrderService "), Ct);
        Assert.Equal("OrderService", tool.Asked);
        Assert.True(view.Matched);
        Assert.False(view.Stale);
        Assert.Equal(new AffectedNode(".run()", "calls", "src/app.ts", 12), Assert.Single(view.Nodes));
        Assert.False((await affected.ExecuteAsync(new GetAffected(workspace.Id, "/r/a", "Missing"), Ct)).Matched);

        // A name must not be read as an option of the tool, nor be empty.
        foreach (var name in new[] { "--graph", " ", "a\nb" })
        {
            await Assert.ThrowsAsync<OperationFailedException>(() => affected.ExecuteAsync(new GetAffected(workspace.Id, "/r/a", name), Ct));
        }

        heads["/r/a"] = "a2";
        Assert.True((await affected.ExecuteAsync(new GetAffected(workspace.Id, "/r/a", "OrderService"), Ct)).Stale);
    }

    [Fact]
    public async Task RefusesToBuildWithoutTheTool()
    {
        var workspaces = new JsonWorkspaceStore(Data);
        var workspace = Workspace.Create("Platform");
        await workspaces.UpdateAsync(_ => [workspace], Ct);
        var graphs = new FileGraphStore(Data);
        var build = new BuildWorkspaceGraphsUseCase(new WorkspaceGraphReader(workspaces, graphs, new FakeHeads()), new JsonSettingsStore(Data), new FakeTool { Found = false }, graphs);
        var error = await Assert.ThrowsAsync<OperationFailedException>(() => build.ExecuteAsync(new BuildWorkspaceGraphs(workspace.Id), Ct));
        Assert.Contains("not installed", error.Message);
    }

    [Fact]
    public async Task RunsTheToolOutsideTheRepositoryAndWithoutCloudCredentialsWhenAskedTo()
    {
        if (OperatingSystem.IsWindows())
        {
            return;
        }

        // A stand-in for graphify: it answers --version, and on update writes the graph and what it could see.
        var script = Path.Join(_root, "fake-graphify");
        await File.WriteAllTextAsync(script, """
            #!/bin/sh
            if [ "$1" = "--version" ]; then echo "graphify 9.8.7"; exit 0; fi
            if [ "$2" = "/fails" ]; then echo "cannot read" >&2; exit 3; fi
            printf '%s|%s|%s|%s' "$1" "$2" "$3" "${OPENAI_API_KEY:-none}" > "$GRAPHIFY_OUT/seen.txt"
            echo '{}' > "$GRAPHIFY_OUT/graph.json"
            """.Replace("            ", string.Empty), Ct);
        File.SetUnixFileMode(script, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        Environment.SetEnvironmentVariable("OPENAI_API_KEY", "secret-for-the-test");
        try
        {
            var tool = new GraphifyTool();
            var info = await tool.DetectAsync(script, Ct);
            Assert.True(info.Found);
            Assert.Equal("9.8.7", info.Version);

            var repository = Path.Join(_root, "repo");
            Directory.CreateDirectory(repository);
            var local = Path.Join(_root, "out-local");
            await tool.BuildAsync(script, repository, local, localOnly: true, Ct);
            Assert.Equal($"update|{repository}|--no-cluster|none", await File.ReadAllTextAsync(Path.Join(local, "seen.txt"), Ct));
            Assert.Empty(Directory.EnumerateFileSystemEntries(repository));

            var open = Path.Join(_root, "out-open");
            await tool.BuildAsync(script, repository, open, localOnly: false, Ct);
            Assert.EndsWith("|secret-for-the-test", await File.ReadAllTextAsync(Path.Join(open, "seen.txt"), Ct));

            var failure = await Assert.ThrowsAsync<OperationFailedException>(() => tool.BuildAsync(script, "/fails", Path.Join(_root, "out-fail"), true, Ct));
            Assert.Equal("cannot read", failure.Message);

            var missing = await tool.DetectAsync(Path.Join(_root, "no-such-program"), Ct);
            Assert.False(missing.Found);
            Assert.StartsWith("The program was not found", missing.Problem);
            Assert.DoesNotContain("working directory", missing.Problem);
        }
        finally
        {
            Environment.SetEnvironmentVariable("OPENAI_API_KEY", null);
        }
    }

    [Fact]
    public void LooksForGraphifyOnThePathAndThenWherePipAndPipxPutIt()
    {
        Assert.Equal(
            ["/usr/bin/graphify", "/opt/tools/graphify", "/home/me/.local/bin/graphify", "/home/me/.local/share/pipx/venvs/graphifyy/bin/graphify"],
            GraphifyTool.Candidates("/usr/bin:/opt/tools", "/home/me", null, windows: false));
        // A desktop session may give no PATH at all, and a folder is not listed twice.
        Assert.Equal("/home/me/.local/bin/graphify", GraphifyTool.Candidates(null, "/home/me", null, false)[0]);
        Assert.Single(GraphifyTool.Candidates("/home/me/.local/bin", "/home/me", null, false), candidate => candidate == "/home/me/.local/bin/graphify");

        var windows = GraphifyTool.Candidates("C:\\tools; C:\\bin", "C:\\Users\\me", "C:\\Users\\me\\AppData\\Roaming", windows: true);
        Assert.Equal(4, windows.Count);
        Assert.All(windows, candidate => Assert.EndsWith("graphify.exe", candidate));
        Assert.StartsWith("C:\\tools", windows[0]);
        Assert.Contains(windows, candidate => candidate.Contains("Python") && candidate.Contains("Scripts"));
    }

    [Fact]
    public async Task ReadsTheCommitOfARepositoryAndNothingFromAFolderThatIsNotOne()
    {
        var git = new GitCli();
        var repository = Path.Join(_root, "repo");
        Directory.CreateDirectory(repository);
        await git.RunAsync(repository, ["init", "-q", "--initial-branch=main"], Ct);
        var heads = new GitHeadReader(git);
        Assert.Null(await heads.HeadAsync(repository, Ct));
        await git.RunAsync(repository, ["-c", "user.name=T", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "Start"], Ct);
        Assert.Equal(40, (await heads.HeadAsync(repository, Ct))!.Length);
        Assert.Null(await heads.HeadAsync(Path.Join(_root, "missing"), Ct));
    }

    private sealed class FakeHeads : Dictionary<string, string>, IHeadReader
    {
        public Task<string?> HeadAsync(string repository, CancellationToken ct) => Task.FromResult(TryGetValue(repository, out var head) ? head : null);
    }

    private sealed class FakeTool : IGraphTool
    {
        public bool Found { get; init; } = true;
        public bool Failing { get; set; } = true;
        public bool LocalOnly { get; private set; }
        public List<string> Built { get; } = [];
        public List<string> Folders { get; } = [];

        public Task<GraphToolInfo> DetectAsync(string? command, CancellationToken ct) =>
            Task.FromResult(Found ? new GraphToolInfo(true, "graphify", "1.0", null) : new GraphToolInfo(false, "graphify", null, "graphify is not installed."));

        public int Rendered { get; private set; }
        public string? Asked { get; private set; }

        public Task<AffectedResult> AffectedAsync(string? command, string outputFolder, string name, CancellationToken ct)
        {
            Asked = name;
            return Task.FromResult(AffectedResult.Parse(name == "Missing" ? "No unique node match for Missing" : "- .run() [calls] src/app.ts:L12"));
        }

        public async Task<string> RenderAsync(string? command, string repository, string outputFolder, bool localOnly, CancellationToken ct)
        {
            Rendered++;
            var page = Path.Join(outputFolder, "graph.html");
            await File.WriteAllTextAsync(page, "<html></html>", ct);
            return page;
        }

        public async Task BuildAsync(string? command, string repository, string outputFolder, bool localOnly, CancellationToken ct)
        {
            lock (Built)
            {
                Built.Add(repository);
                Folders.Add(outputFolder);
                LocalOnly = localOnly;
            }

            if (Failing && repository == "/r/broken")
            {
                throw new OperationFailedException("cannot read");
            }

            Directory.CreateDirectory(outputFolder);
            await File.WriteAllTextAsync(Path.Join(outputFolder, "graph.json"), "{}", ct);
        }
    }
}
