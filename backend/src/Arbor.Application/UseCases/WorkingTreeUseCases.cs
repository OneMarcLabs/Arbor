namespace Arbor.Application.UseCases;

public sealed record GetFileDiff(string Repo, string Path, bool Staged, bool Untracked);
public sealed class GetFileDiffUseCase(IWorkingTree workingTree) : IUseCase<GetFileDiff, string>
{
    public Task<string> ExecuteAsync(GetFileDiff i, CancellationToken ct) =>
        i.Untracked ? workingTree.DiffUntrackedAsync(i.Repo, i.Path, ct) : workingTree.DiffAsync(i.Repo, i.Path, i.Staged, ct);
}

public sealed record StageFiles(string Repo, IReadOnlyList<string> Paths);
public sealed class StageFilesUseCase(IWorkingTree workingTree) : CommandUseCase<StageFiles>
{
    protected override Task RunAsync(StageFiles i, CancellationToken ct) => workingTree.StageAsync(i.Repo, i.Paths, ct);
}

public sealed record UnstageFiles(string Repo, IReadOnlyList<string> Paths);
public sealed class UnstageFilesUseCase(IWorkingTree workingTree) : CommandUseCase<UnstageFiles>
{
    protected override Task RunAsync(UnstageFiles i, CancellationToken ct) => workingTree.UnstageAsync(i.Repo, i.Paths, ct);
}

public sealed record DiscardFiles(string Repo, IReadOnlyList<string> Paths);
public sealed class DiscardFilesUseCase(IWorkingTree workingTree) : CommandUseCase<DiscardFiles>
{
    protected override Task RunAsync(DiscardFiles i, CancellationToken ct) => workingTree.DiscardAsync(i.Repo, i.Paths, ct);
}

public sealed record DeleteUntrackedFiles(string Repo, IReadOnlyList<string> Paths);
public sealed class DeleteUntrackedFilesUseCase(IWorkingTree workingTree) : CommandUseCase<DeleteUntrackedFiles>
{
    protected override Task RunAsync(DeleteUntrackedFiles i, CancellationToken ct) => workingTree.DeleteUntrackedAsync(i.Repo, i.Paths, ct);
}

public sealed record StagePatch(string Repo, string Patch, bool Reverse);
public sealed class StagePatchUseCase(IWorkingTree workingTree) : CommandUseCase<StagePatch>
{
    protected override Task RunAsync(StagePatch i, CancellationToken ct) => workingTree.ApplyPatchToIndexAsync(i.Repo, i.Patch, i.Reverse, ct);
}

public sealed record CreateCommit(string Repo, string Message, bool Amend);
public sealed class CreateCommitUseCase(IWorkingTree workingTree) : CommandUseCase<CreateCommit>
{
    protected override Task RunAsync(CreateCommit i, CancellationToken ct) => workingTree.CommitAsync(i.Repo, i.Message, i.Amend, ct);
}
