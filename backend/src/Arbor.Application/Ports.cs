using Arbor.Domain;

namespace Arbor.Application;

public interface IRepositoryManager
{
    Task<string> ResolveRootAsync(string path, CancellationToken ct);
    Task InitAsync(string path, CancellationToken ct);
    Task CloneAsync(string url, string path, CancellationToken ct);
}

public interface IHistoryReader
{
    Task<IReadOnlyList<Commit>> LogAsync(string repo, int limit, CancellationToken ct);
    Task<IReadOnlyList<Commit>> FileHistoryAsync(string repo, string path, int limit, CancellationToken ct);
    Task<string> ShowCommitAsync(string repo, RefName hash, CancellationToken ct);
    Task<string> CompareAsync(string repo, RefName from, RefName to, CancellationToken ct);
    Task<IReadOnlyList<BlameLine>> BlameAsync(string repo, string path, CancellationToken ct);
    Task<IReadOnlyList<ReflogEntry>> ReflogAsync(string repo, int limit, CancellationToken ct);
}

public interface IWorkingTree
{
    Task<RepoStatus> StatusAsync(string repo, CancellationToken ct);
    Task<string> DiffAsync(string repo, string path, bool staged, CancellationToken ct);
    Task<string> DiffUntrackedAsync(string repo, string path, CancellationToken ct);
    Task StageAsync(string repo, IReadOnlyList<string> paths, CancellationToken ct);
    Task UnstageAsync(string repo, IReadOnlyList<string> paths, CancellationToken ct);
    Task DiscardAsync(string repo, IReadOnlyList<string> paths, CancellationToken ct);
    Task DeleteUntrackedAsync(string repo, IReadOnlyList<string> paths, CancellationToken ct);
    Task ApplyPatchToIndexAsync(string repo, string patch, bool reverse, CancellationToken ct);
    Task CommitAsync(string repo, string message, bool amend, CancellationToken ct);
}

public interface IRepositoryFiles
{
    Task<string> ReadAsync(string repo, string path, CancellationToken ct);
    Task WriteAsync(string repo, string path, string content, CancellationToken ct);
}

public interface IConflictResolver
{
    Task<OperationKind?> CurrentOperationAsync(string repo, CancellationToken ct);
    Task ContinueAsync(string repo, OperationKind operation, CancellationToken ct);
    Task AbortAsync(string repo, OperationKind operation, CancellationToken ct);
    Task<string> ReadSideAsync(string repo, string path, ConflictSide side, CancellationToken ct);
    Task ResolveWithAsync(string repo, string path, ConflictSide side, CancellationToken ct);
}

public interface IBranchManager
{
    Task<IReadOnlyList<Branch>> ListAsync(string repo, CancellationToken ct);
    Task SwitchAsync(string repo, RefName name, CancellationToken ct);
    Task DetachAsync(string repo, RefName target, CancellationToken ct);
    Task CreateAsync(string repo, RefName name, RefName start, bool switchTo, CancellationToken ct);
    Task DeleteAsync(string repo, RefName name, bool force, CancellationToken ct);
    Task RenameAsync(string repo, RefName from, RefName to, CancellationToken ct);
}

public interface ITagManager
{
    Task<IReadOnlyList<Tag>> ListAsync(string repo, CancellationToken ct);
    Task CreateAsync(string repo, RefName name, RefName target, string? message, CancellationToken ct);
    Task DeleteAsync(string repo, RefName name, CancellationToken ct);
}

public interface IHistoryRewriter
{
    Task MergeAsync(string repo, RefName name, bool noFastForward, CancellationToken ct);
    Task RebaseAsync(string repo, RefName onto, CancellationToken ct);
    Task CherryPickAsync(string repo, RefName hash, CancellationToken ct);
    Task RevertAsync(string repo, RefName hash, CancellationToken ct);
    Task ResetAsync(string repo, RefName target, ResetMode mode, CancellationToken ct);
}

public interface IRemoteManager
{
    Task<IReadOnlyList<Remote>> ListAsync(string repo, CancellationToken ct);
    Task AddAsync(string repo, RefName name, string url, CancellationToken ct);
    Task RemoveAsync(string repo, RefName name, CancellationToken ct);
    Task FetchAllAsync(string repo, bool prune, CancellationToken ct);
    Task PullAsync(string repo, PullMode mode, CancellationToken ct);
    /// <summary>Returns what the server printed, which can carry a merge request link.</summary>
    Task<string> PushAsync(string repo, RefName remote, RefName branch, bool forceWithLease, bool setUpstream, CancellationToken ct);
}

public interface IStashManager
{
    Task<IReadOnlyList<Stash>> ListAsync(string repo, CancellationToken ct);
    Task PushAsync(string repo, string message, bool includeUntracked, CancellationToken ct);
    Task ApplyAsync(string repo, RefName stash, CancellationToken ct);
    Task PopAsync(string repo, RefName stash, CancellationToken ct);
    Task DropAsync(string repo, RefName stash, CancellationToken ct);
}

public interface IWorktreeManager
{
    Task<IReadOnlyList<Worktree>> ListAsync(string repo, CancellationToken ct);
    Task AddAsync(string repo, string path, RefName branch, CancellationToken ct);
    Task RemoveAsync(string repo, string path, CancellationToken ct);
}

public interface ISubmoduleManager
{
    Task<IReadOnlyList<Submodule>> ListAsync(string repo, CancellationToken ct);
    Task UpdateAllAsync(string repo, CancellationToken ct);
}
