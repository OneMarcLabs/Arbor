using Arbor.Domain;

namespace Arbor.Application.UseCases;

public sealed record OpenRepository(string Path);
public sealed class OpenRepositoryUseCase(IRepositoryManager repositories) : IUseCase<OpenRepository, string>
{
    public Task<string> ExecuteAsync(OpenRepository i, CancellationToken ct) => repositories.ResolveRootAsync(i.Path, ct);
}

public sealed record InitRepository(string Path);
public sealed class InitRepositoryUseCase(IRepositoryManager repositories) : CommandUseCase<InitRepository>
{
    protected override Task RunAsync(InitRepository i, CancellationToken ct) => repositories.InitAsync(i.Path, ct);
}

public sealed record CloneRepository(string Url, string Path);
public sealed class CloneRepositoryUseCase(IRepositoryManager repositories) : CommandUseCase<CloneRepository>
{
    protected override Task RunAsync(CloneRepository i, CancellationToken ct) => repositories.CloneAsync(i.Url, i.Path, ct);
}

public sealed record RepositorySnapshot(
    IReadOnlyList<GraphRow> Rows,
    RepoStatus Status,
    IReadOnlyList<Branch> Branches,
    IReadOnlyList<Tag> Tags,
    IReadOnlyList<Remote> Remotes,
    IReadOnlyList<Stash> Stashes,
    IReadOnlyList<Worktree> Worktrees,
    IReadOnlyList<Submodule> Submodules,
    OperationKind? Operation);

public sealed record GetRepositorySnapshot(string Repo, int Limit = 5000);
public sealed class GetRepositorySnapshotUseCase(
    IHistoryReader history,
    IWorkingTree workingTree,
    IBranchManager branches,
    ITagManager tags,
    IRemoteManager remotes,
    IStashManager stashes,
    IWorktreeManager worktrees,
    ISubmoduleManager submodules,
    IConflictResolver conflicts) : IUseCase<GetRepositorySnapshot, RepositorySnapshot>
{
    public async Task<RepositorySnapshot> ExecuteAsync(GetRepositorySnapshot i, CancellationToken ct)
    {
        var log = history.LogAsync(i.Repo, i.Limit, ct);
        var status = workingTree.StatusAsync(i.Repo, ct);
        var branchList = branches.ListAsync(i.Repo, ct);
        var tagList = tags.ListAsync(i.Repo, ct);
        var remoteList = remotes.ListAsync(i.Repo, ct);
        var stashList = stashes.ListAsync(i.Repo, ct);
        var worktreeList = worktrees.ListAsync(i.Repo, ct);
        var submoduleList = submodules.ListAsync(i.Repo, ct);
        var operation = conflicts.CurrentOperationAsync(i.Repo, ct);
        await Task.WhenAll(log, status, branchList, tagList, remoteList, stashList, worktreeList, submoduleList, operation);

        return new RepositorySnapshot(GraphLayout.Compute(await log), await status, await branchList, await tagList, await remoteList, await stashList, await worktreeList, await submoduleList, await operation);
    }
}
