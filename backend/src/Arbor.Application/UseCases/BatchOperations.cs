using Arbor.Domain;

namespace Arbor.Application.UseCases;

internal static class BatchGuards
{
    public static BatchDecision? OperationInProgress(RepoFacts facts) =>
        facts.Operation is { } operation ? BatchDecision.Skip($"A {operation} is in progress.") : null;

    public static string RequireBranch(string? branch) =>
        string.IsNullOrWhiteSpace(branch) ? throw new DomainException("A branch name is required.") : branch;
}

public sealed class FetchBatchOperation(IRemoteManager remotes) : IBatchOperation
{
    public BatchAction Action => BatchAction.Fetch;

    public BatchDecision Evaluate(RepoFacts facts, string? branch) =>
        facts.RemoteCount == 0 ? BatchDecision.Skip("No remotes configured.") : BatchDecision.Proceed;

    public Task ExecuteAsync(string repo, RepoFacts facts, string? branch, CancellationToken ct) => remotes.FetchAllAsync(repo, true, ct);
}

public sealed class PullBatchOperation(IRemoteManager remotes) : IBatchOperation
{
    public BatchAction Action => BatchAction.Pull;

    public BatchDecision Evaluate(RepoFacts facts, string? branch)
    {
        if (BatchGuards.OperationInProgress(facts) is { } skip) return skip;
        if (facts.Branch is null) return BatchDecision.Skip("HEAD is detached.");
        if (facts.Upstream is null) return BatchDecision.Skip("The branch has no upstream.");
        if (facts.HasTrackedChanges) return BatchDecision.Skip("There are uncommitted changes.");
        return BatchDecision.Proceed;
    }

    public Task ExecuteAsync(string repo, RepoFacts facts, string? branch, CancellationToken ct) => remotes.PullAsync(repo, PullMode.FastForwardOnly, ct);
}

public sealed class PushBatchOperation(IRemoteManager remotes) : IBatchOperation
{
    public BatchAction Action => BatchAction.Push;

    public BatchDecision Evaluate(RepoFacts facts, string? branch)
    {
        if (BatchGuards.OperationInProgress(facts) is { } skip) return skip;
        if (facts.Branch is null) return BatchDecision.Skip("HEAD is detached.");
        if (facts.Upstream is null) return BatchDecision.Skip("The branch has no upstream.");
        if (facts.Ahead == 0) return BatchDecision.Skip("Nothing to push.");
        return BatchDecision.Proceed;
    }

    public Task ExecuteAsync(string repo, RepoFacts facts, string? branch, CancellationToken ct) =>
        remotes.PushAsync(repo, new RefName(facts.Upstream!.Split('/')[0]), new RefName(facts.Branch!), forceWithLease: false, setUpstream: false, ct);
}

public sealed class SwitchBranchBatchOperation(IBranchManager branches) : IBatchOperation
{
    public BatchAction Action => BatchAction.SwitchBranch;

    public BatchDecision Evaluate(RepoFacts facts, string? branch)
    {
        var target = BatchGuards.RequireBranch(branch);
        if (BatchGuards.OperationInProgress(facts) is { } skip) return skip;
        if (facts.Branch == target) return BatchDecision.Skip("Already on this branch.");
        if (!facts.LocalBranches.Contains(target)) return BatchDecision.Skip("The branch does not exist locally.");
        if (facts.HasTrackedChanges) return BatchDecision.Skip("There are uncommitted changes.");
        return BatchDecision.Proceed;
    }

    public Task ExecuteAsync(string repo, RepoFacts facts, string? branch, CancellationToken ct) => branches.SwitchAsync(repo, new RefName(branch!), ct);
}

public sealed class CreateBranchBatchOperation(IBranchManager branches) : IBatchOperation
{
    public BatchAction Action => BatchAction.CreateBranch;

    public BatchDecision Evaluate(RepoFacts facts, string? branch)
    {
        var target = BatchGuards.RequireBranch(branch);
        if (BatchGuards.OperationInProgress(facts) is { } skip) return skip;
        return facts.LocalBranches.Contains(target) ? BatchDecision.Skip("The branch already exists.") : BatchDecision.Proceed;
    }

    public Task ExecuteAsync(string repo, RepoFacts facts, string? branch, CancellationToken ct) =>
        branches.CreateAsync(repo, new RefName(branch!), new RefName("HEAD"), switchTo: true, ct);
}

public sealed class StashBatchOperation(IStashManager stashes) : IBatchOperation
{
    public BatchAction Action => BatchAction.Stash;

    public BatchDecision Evaluate(RepoFacts facts, string? branch)
    {
        if (BatchGuards.OperationInProgress(facts) is { } skip) return skip;
        return facts.HasAnyChanges ? BatchDecision.Proceed : BatchDecision.Skip("Nothing to stash.");
    }

    public Task ExecuteAsync(string repo, RepoFacts facts, string? branch, CancellationToken ct) => stashes.PushAsync(repo, "Arbor batch stash", true, ct);
}

public sealed class StashPopBatchOperation(IStashManager stashes) : IBatchOperation
{
    public BatchAction Action => BatchAction.StashPop;

    public BatchDecision Evaluate(RepoFacts facts, string? branch)
    {
        if (BatchGuards.OperationInProgress(facts) is { } skip) return skip;
        if (facts.StashCount == 0) return BatchDecision.Skip("No stashes.");
        if (facts.HasTrackedChanges) return BatchDecision.Skip("There are uncommitted changes.");
        return BatchDecision.Proceed;
    }

    public Task ExecuteAsync(string repo, RepoFacts facts, string? branch, CancellationToken ct) => stashes.PopAsync(repo, new RefName("stash@{0}"), ct);
}
