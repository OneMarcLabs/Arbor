using System.Collections.Concurrent;
using Arbor.Application;
using Arbor.Application.UseCases;
using Arbor.Domain;
using Arbor.Infrastructure.Git;

namespace Arbor.Tests;

public sealed class BatchTests : IAsyncLifetime
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private sealed class CollectingSink : IBatchProgressSink
    {
        public ConcurrentQueue<BatchProgress> Events { get; } = new();
        public void Report(BatchProgress progress) => Events.Enqueue(progress);
    }

    private sealed class FixedSettings(AppSettings settings) : ISettingsStore
    {
        public Task<AppSettings> GetAsync(CancellationToken ct) => Task.FromResult(settings);
        public Task SaveAsync(AppSettings value, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class PeakTrackingOperation : IBatchOperation
    {
        private int _active;
        public int Peak { get; private set; }
        public BatchAction Action => BatchAction.Fetch;
        public BatchDecision Evaluate(RepoFacts facts, string? branch) => BatchDecision.Proceed;

        public async Task ExecuteAsync(string repo, RepoFacts facts, string? branch, CancellationToken ct)
        {
            Peak = Math.Max(Peak, Interlocked.Increment(ref _active));
            await Task.Delay(100, ct);
            Interlocked.Decrement(ref _active);
        }
    }

    private static readonly FixedSettings DefaultSettings = new(new AppSettings());

    private readonly GitCli _git = new();
    private readonly string _root = Directory.CreateTempSubdirectory("arbor-batch-").FullName;
    private readonly CollectingSink _sink = new();
    private string _clean = string.Empty;
    private string _dirty = string.Empty;

    private RepoFactsReader Reader => new(new GitWorkingTree(_git), new GitConflictResolver(_git), new GitBranchManager(_git), new GitRemoteManager(_git), new GitStashManager(_git));

    private IBatchOperation[] Operations =>
    [
        new FetchBatchOperation(new GitRemoteManager(_git)),
        new PullBatchOperation(new GitRemoteManager(_git)),
        new PushBatchOperation(new GitRemoteManager(_git)),
        new SwitchBranchBatchOperation(new GitBranchManager(_git)),
        new CreateBranchBatchOperation(new GitBranchManager(_git)),
        new StashBatchOperation(new GitStashManager(_git)),
        new StashPopBatchOperation(new GitStashManager(_git))
    ];

    public async Task InitializeAsync()
    {
        _clean = await CreateClone("clean");
        _dirty = await CreateClone("dirty");
        await File.WriteAllTextAsync(Path.Combine(_dirty, "f.txt"), "local edit\n", Ct);
    }

    public Task DisposeAsync()
    {
        Directory.Delete(_root, recursive: true);
        return Task.CompletedTask;
    }

    private async Task Configure(string repo)
    {
        await _git.RunAsync(repo, ["config", "user.name", "Test"], Ct);
        await _git.RunAsync(repo, ["config", "user.email", "test@example.test"], Ct);
        await _git.RunAsync(repo, ["config", "commit.gpgsign", "false"], Ct);
    }

    private async Task<string> CreateClone(string name)
    {
        var bare = Path.Combine(_root, $"{name}.git");
        var seed = Path.Combine(_root, $"{name}-seed");
        var clone = Path.Combine(_root, name);
        Directory.CreateDirectory(bare);
        Directory.CreateDirectory(seed);
        await _git.RunAsync(bare, ["init", "--bare", "--initial-branch=main"], Ct);
        await _git.RunAsync(seed, ["init", "--initial-branch=main"], Ct);
        await Configure(seed);
        await File.WriteAllTextAsync(Path.Combine(seed, "f.txt"), "base\n", Ct);
        await _git.RunAsync(seed, ["add", "."], Ct);
        await _git.RunAsync(seed, ["commit", "-m", "base"], Ct);
        await _git.RunAsync(seed, ["push", bare, "main"], Ct);
        await _git.RunAsync(_root, ["clone", bare, clone], Ct);
        await Configure(clone);
        return clone;
    }

    private async Task<string> AddUpstreamCommit(string name)
    {
        var seed = Path.Combine(_root, $"{name}-seed");
        await File.WriteAllTextAsync(Path.Combine(seed, "g.txt"), "upstream\n", Ct);
        await _git.RunAsync(seed, ["add", "."], Ct);
        await _git.RunAsync(seed, ["commit", "-m", "upstream"], Ct);
        await _git.RunAsync(seed, ["push", Path.Combine(_root, $"{name}.git"), "main"], Ct);
        return seed;
    }

    private Task<IReadOnlyList<BatchItemResult>> Run(BatchAction action, string? branch = null, CancellationToken ct = default) =>
        new RunBatchUseCase(Operations, Reader, _sink, DefaultSettings).ExecuteAsync(new RunBatch("b1", [_clean, _dirty], action, branch), ct);

    [Fact]
    public async Task HonoursTheConfiguredConcurrency()
    {
        var operation = new PeakTrackingOperation();
        await new RunBatchUseCase([operation], Reader, _sink, new FixedSettings(new AppSettings(1))).ExecuteAsync(new RunBatch("b3", [_clean, _dirty], BatchAction.Fetch, null), Ct);
        Assert.Equal(1, operation.Peak);
    }

    [Fact]
    public async Task PullUpdatesCleanRepositoryAndSkipsDirtyOne()
    {
        await AddUpstreamCommit("clean");
        await AddUpstreamCommit("dirty");

        var results = await Run(BatchAction.Pull);

        Assert.Equal(BatchItemState.Succeeded, results[0].State);
        Assert.True(File.Exists(Path.Combine(_clean, "g.txt")));
        Assert.Equal(BatchItemState.Skipped, results[1].State);
        Assert.Contains("uncommitted", results[1].Message);
        Assert.False(File.Exists(Path.Combine(_dirty, "g.txt")));
    }

    [Fact]
    public async Task PreviewPredictsSkipsWithoutChangingAnything()
    {
        await AddUpstreamCommit("clean");
        var plan = await new PreviewBatchUseCase(Operations, Reader).ExecuteAsync(new PreviewBatch([_clean, _dirty], BatchAction.Pull, null), Ct);

        Assert.True(plan[0].Run);
        Assert.False(plan[1].Run);
        Assert.False(File.Exists(Path.Combine(_clean, "g.txt")));
    }

    [Fact]
    public async Task PushOnlyTouchesRepositoriesThatAreAhead()
    {
        await _git.RunAsync(_clean, ["commit", "--allow-empty", "-m", "local"], Ct);

        var results = await Run(BatchAction.Push);

        Assert.Equal(BatchItemState.Succeeded, results[0].State);
        Assert.Equal(BatchItemState.Skipped, results[1].State);
        Assert.Equal("Nothing to push.", results[1].Message);
    }

    [Fact]
    public async Task OneFailureDoesNotStopTheOthers()
    {
        var missing = Path.Combine(_root, "missing");
        var results = await new RunBatchUseCase(Operations, Reader, _sink, DefaultSettings).ExecuteAsync(new RunBatch("b2", [missing, _clean], BatchAction.Fetch, null), Ct);

        Assert.Equal(BatchItemState.Failed, results[0].State);
        Assert.Equal(BatchItemState.Succeeded, results[1].State);
    }

    [Fact]
    public async Task CreatesBranchEverywhereAndKeepsLocalEdits()
    {
        var results = await Run(BatchAction.CreateBranch, "feature/x");

        Assert.All(results, result => Assert.Equal(BatchItemState.Succeeded, result.State));
        Assert.Equal("feature/x", (await new GitWorkingTree(_git).StatusAsync(_dirty, Ct)).Head);
        Assert.Equal("local edit\n", await File.ReadAllTextAsync(Path.Combine(_dirty, "f.txt"), Ct));
    }

    [Fact]
    public async Task StashAndPopRoundTripOnlyWhereRelevant()
    {
        var stash = await Run(BatchAction.Stash);
        Assert.Equal(BatchItemState.Skipped, stash[0].State);
        Assert.Equal(BatchItemState.Succeeded, stash[1].State);
        Assert.Equal("base\n", await File.ReadAllTextAsync(Path.Combine(_dirty, "f.txt"), Ct));

        var pop = await Run(BatchAction.StashPop);
        Assert.Equal(BatchItemState.Skipped, pop[0].State);
        Assert.Equal(BatchItemState.Succeeded, pop[1].State);
        Assert.Equal("local edit\n", await File.ReadAllTextAsync(Path.Combine(_dirty, "f.txt"), Ct));
    }

    [Fact]
    public async Task SkipsRepositoriesWithAnOperationInProgress()
    {
        var decision = new PushBatchOperation(new GitRemoteManager(_git))
            .Evaluate(new RepoFacts("main", "origin/main", 1, false, false, OperationKind.Rebase, ["main"], 1, 0), null);
        Assert.False(decision.Run);
        await Task.CompletedTask;
    }

    [Fact]
    public async Task CancellationIsReportedPerRepository()
    {
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();

        var results = await Run(BatchAction.Fetch, ct: cancelled.Token);
        Assert.All(results, result => Assert.Equal(BatchItemState.Cancelled, result.State));
    }

    [Fact]
    public async Task ReportsRunningThenFinalStateForEachRepository()
    {
        await Run(BatchAction.Fetch);
        foreach (var repo in new[] { _clean, _dirty })
        {
            var states = _sink.Events.Where(item => item.Repo == repo).Select(item => item.State).ToArray();
            Assert.Equal([BatchItemState.Running, BatchItemState.Succeeded], states);
        }
    }
}
