namespace Arbor.Domain;

public enum BatchAction { Fetch, Pull, Push, SwitchBranch, CreateBranch, Stash, StashPop }

public enum BatchItemState { Running, Succeeded, Failed, Skipped, Cancelled }

/// <summary>What a batch operation needs to know about a repository to decide whether to touch it.</summary>
public sealed record RepoFacts(
    string? Branch,
    string? Upstream,
    int Ahead,
    bool HasTrackedChanges,
    bool HasAnyChanges,
    OperationKind? Operation,
    IReadOnlyCollection<string> LocalBranches,
    int RemoteCount,
    int StashCount);

public sealed record BatchDecision(bool Run, string? SkipReason)
{
    public static readonly BatchDecision Proceed = new(true, null);
    public static BatchDecision Skip(string reason) => new(false, reason);
}

public sealed record BatchPlanItem(string Repo, bool Run, string? SkipReason);

public sealed record BatchItemResult(string Repo, BatchItemState State, string? Message);

public sealed record BatchProgress(string BatchId, string Repo, BatchItemState State, string? Message);
