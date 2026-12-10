using Arbor.Domain;

namespace Arbor.Application.UseCases;

public sealed record GetFileHistory(string Repo, string Path, int Limit = 1000);
public sealed class GetFileHistoryUseCase(IHistoryReader history) : IUseCase<GetFileHistory, IReadOnlyList<Commit>>
{
    public Task<IReadOnlyList<Commit>> ExecuteAsync(GetFileHistory i, CancellationToken ct) => history.FileHistoryAsync(i.Repo, i.Path, i.Limit, ct);
}

public sealed record ShowCommit(string Repo, string Hash);
public sealed class ShowCommitUseCase(IHistoryReader history) : IUseCase<ShowCommit, string>
{
    public Task<string> ExecuteAsync(ShowCommit i, CancellationToken ct) => history.ShowCommitAsync(i.Repo, new RefName(i.Hash), ct);
}

public sealed record CompareRefs(string Repo, string From, string To);
public sealed class CompareRefsUseCase(IHistoryReader history) : IUseCase<CompareRefs, string>
{
    public Task<string> ExecuteAsync(CompareRefs i, CancellationToken ct) => history.CompareAsync(i.Repo, new RefName(i.From), new RefName(i.To), ct);
}

public sealed record GetBlame(string Repo, string Path);
public sealed class GetBlameUseCase(IHistoryReader history) : IUseCase<GetBlame, IReadOnlyList<BlameLine>>
{
    public Task<IReadOnlyList<BlameLine>> ExecuteAsync(GetBlame i, CancellationToken ct) => history.BlameAsync(i.Repo, i.Path, ct);
}

public sealed record GetReflog(string Repo, int Limit = 500);
public sealed class GetReflogUseCase(IHistoryReader history) : IUseCase<GetReflog, IReadOnlyList<ReflogEntry>>
{
    public Task<IReadOnlyList<ReflogEntry>> ExecuteAsync(GetReflog i, CancellationToken ct) => history.ReflogAsync(i.Repo, i.Limit, ct);
}

public sealed record MergeBranch(string Repo, string Name, bool NoFastForward);
public sealed class MergeBranchUseCase(IHistoryRewriter rewriter) : CommandUseCase<MergeBranch>
{
    protected override Task RunAsync(MergeBranch i, CancellationToken ct) => rewriter.MergeAsync(i.Repo, new RefName(i.Name), i.NoFastForward, ct);
}

public sealed record RebaseOnto(string Repo, string Onto);
public sealed class RebaseOntoUseCase(IHistoryRewriter rewriter) : CommandUseCase<RebaseOnto>
{
    protected override Task RunAsync(RebaseOnto i, CancellationToken ct) => rewriter.RebaseAsync(i.Repo, new RefName(i.Onto), ct);
}

public sealed record CherryPick(string Repo, string Hash);
public sealed class CherryPickUseCase(IHistoryRewriter rewriter) : CommandUseCase<CherryPick>
{
    protected override Task RunAsync(CherryPick i, CancellationToken ct) => rewriter.CherryPickAsync(i.Repo, new RefName(i.Hash), ct);
}

public sealed record RevertCommit(string Repo, string Hash);
public sealed class RevertCommitUseCase(IHistoryRewriter rewriter) : CommandUseCase<RevertCommit>
{
    protected override Task RunAsync(RevertCommit i, CancellationToken ct) => rewriter.RevertAsync(i.Repo, new RefName(i.Hash), ct);
}

public sealed record ResetBranch(string Repo, string Target, ResetMode Mode);
public sealed class ResetBranchUseCase(IHistoryRewriter rewriter) : CommandUseCase<ResetBranch>
{
    protected override Task RunAsync(ResetBranch i, CancellationToken ct) => rewriter.ResetAsync(i.Repo, new RefName(i.Target), i.Mode, ct);
}

public sealed record ContinueOperation(string Repo, OperationKind Operation);
public sealed class ContinueOperationUseCase(IConflictResolver conflicts) : CommandUseCase<ContinueOperation>
{
    protected override Task RunAsync(ContinueOperation i, CancellationToken ct) => conflicts.ContinueAsync(i.Repo, i.Operation, ct);
}

public sealed record AbortOperation(string Repo, OperationKind Operation);
public sealed class AbortOperationUseCase(IConflictResolver conflicts) : CommandUseCase<AbortOperation>
{
    protected override Task RunAsync(AbortOperation i, CancellationToken ct) => conflicts.AbortAsync(i.Repo, i.Operation, ct);
}

public sealed record ConflictDetails(string Ours, string Theirs, string Merged);

public sealed record GetConflict(string Repo, string Path);
public sealed class GetConflictUseCase(IConflictResolver conflicts, IRepositoryFiles files) : IUseCase<GetConflict, ConflictDetails>
{
    public async Task<ConflictDetails> ExecuteAsync(GetConflict i, CancellationToken ct)
    {
        var ours = conflicts.ReadSideAsync(i.Repo, i.Path, ConflictSide.Ours, ct);
        var theirs = conflicts.ReadSideAsync(i.Repo, i.Path, ConflictSide.Theirs, ct);
        var merged = files.ReadAsync(i.Repo, i.Path, ct);
        await Task.WhenAll(ours, theirs, merged);
        return new ConflictDetails(await ours, await theirs, await merged);
    }
}

public sealed record SaveConflictResolution(string Repo, string Path, string Content);
public sealed class SaveConflictResolutionUseCase(IRepositoryFiles files, IWorkingTree workingTree) : CommandUseCase<SaveConflictResolution>
{
    protected override async Task RunAsync(SaveConflictResolution i, CancellationToken ct)
    {
        await files.WriteAsync(i.Repo, i.Path, i.Content, ct);
        await workingTree.StageAsync(i.Repo, [i.Path], ct);
    }
}
