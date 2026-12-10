using Arbor.Domain;

namespace Arbor.Application.UseCases;

public sealed record SwitchBranch(string Repo, string Name);
public sealed class SwitchBranchUseCase(IBranchManager branches) : CommandUseCase<SwitchBranch>
{
    protected override Task RunAsync(SwitchBranch i, CancellationToken ct) => branches.SwitchAsync(i.Repo, new RefName(i.Name), ct);
}

public sealed record DetachHead(string Repo, string Target);
public sealed class DetachHeadUseCase(IBranchManager branches) : CommandUseCase<DetachHead>
{
    protected override Task RunAsync(DetachHead i, CancellationToken ct) => branches.DetachAsync(i.Repo, new RefName(i.Target), ct);
}

public sealed record CreateBranch(string Repo, string Name, string Start, bool SwitchTo);
public sealed class CreateBranchUseCase(IBranchManager branches) : CommandUseCase<CreateBranch>
{
    protected override Task RunAsync(CreateBranch i, CancellationToken ct) => branches.CreateAsync(i.Repo, new RefName(i.Name), new RefName(i.Start), i.SwitchTo, ct);
}

public sealed record DeleteBranch(string Repo, string Name, bool Force);
public sealed class DeleteBranchUseCase(IBranchManager branches) : CommandUseCase<DeleteBranch>
{
    protected override Task RunAsync(DeleteBranch i, CancellationToken ct) => branches.DeleteAsync(i.Repo, new RefName(i.Name), i.Force, ct);
}

public sealed record RenameBranch(string Repo, string From, string To);
public sealed class RenameBranchUseCase(IBranchManager branches) : CommandUseCase<RenameBranch>
{
    protected override Task RunAsync(RenameBranch i, CancellationToken ct) => branches.RenameAsync(i.Repo, new RefName(i.From), new RefName(i.To), ct);
}

public sealed record CreateTag(string Repo, string Name, string Target, string? Message);
public sealed class CreateTagUseCase(ITagManager tags) : CommandUseCase<CreateTag>
{
    protected override Task RunAsync(CreateTag i, CancellationToken ct) => tags.CreateAsync(i.Repo, new RefName(i.Name), new RefName(i.Target), i.Message, ct);
}

public sealed record DeleteTag(string Repo, string Name);
public sealed class DeleteTagUseCase(ITagManager tags) : CommandUseCase<DeleteTag>
{
    protected override Task RunAsync(DeleteTag i, CancellationToken ct) => tags.DeleteAsync(i.Repo, new RefName(i.Name), ct);
}

public sealed record AddRemote(string Repo, string Name, string Url);
public sealed class AddRemoteUseCase(IRemoteManager remotes) : CommandUseCase<AddRemote>
{
    protected override Task RunAsync(AddRemote i, CancellationToken ct) => remotes.AddAsync(i.Repo, new RefName(i.Name), i.Url, ct);
}

public sealed record RemoveRemote(string Repo, string Name);
public sealed class RemoveRemoteUseCase(IRemoteManager remotes) : CommandUseCase<RemoveRemote>
{
    protected override Task RunAsync(RemoveRemote i, CancellationToken ct) => remotes.RemoveAsync(i.Repo, new RefName(i.Name), ct);
}

public sealed record FetchAll(string Repo, bool Prune);
public sealed class FetchAllUseCase(IRemoteManager remotes) : CommandUseCase<FetchAll>
{
    protected override Task RunAsync(FetchAll i, CancellationToken ct) => remotes.FetchAllAsync(i.Repo, i.Prune, ct);
}

public sealed record PullBranch(string Repo, PullMode Mode);
public sealed class PullBranchUseCase(IRemoteManager remotes) : CommandUseCase<PullBranch>
{
    protected override Task RunAsync(PullBranch i, CancellationToken ct) => remotes.PullAsync(i.Repo, i.Mode, ct);
}

public sealed record PushBranch(string Repo, string Remote, string Branch, bool ForceWithLease, bool SetUpstream);

/// <summary>The merge request link the server printed after the push, if any.</summary>
public sealed record PushResult(string? MergeRequestUrl, bool MergeRequestExists);

public sealed class PushBranchUseCase(IRemoteManager remotes) : IUseCase<PushBranch, PushResult>
{
    public async Task<PushResult> ExecuteAsync(PushBranch i, CancellationToken ct)
    {
        var output = await remotes.PushAsync(i.Repo, new RefName(i.Remote), new RefName(i.Branch), i.ForceWithLease, i.SetUpstream, ct);
        var link = MergeRequestLink.FromPushOutput(output);
        return new PushResult(link?.Url, link?.Exists ?? false);
    }
}

public sealed record PushStash(string Repo, string Message, bool IncludeUntracked);
public sealed class PushStashUseCase(IStashManager stashes) : CommandUseCase<PushStash>
{
    protected override Task RunAsync(PushStash i, CancellationToken ct) => stashes.PushAsync(i.Repo, i.Message, i.IncludeUntracked, ct);
}

public sealed record ApplyStash(string Repo, string Stash);
public sealed class ApplyStashUseCase(IStashManager stashes) : CommandUseCase<ApplyStash>
{
    protected override Task RunAsync(ApplyStash i, CancellationToken ct) => stashes.ApplyAsync(i.Repo, new RefName(i.Stash), ct);
}

public sealed record PopStash(string Repo, string Stash);
public sealed class PopStashUseCase(IStashManager stashes) : CommandUseCase<PopStash>
{
    protected override Task RunAsync(PopStash i, CancellationToken ct) => stashes.PopAsync(i.Repo, new RefName(i.Stash), ct);
}

public sealed record DropStash(string Repo, string Stash);
public sealed class DropStashUseCase(IStashManager stashes) : CommandUseCase<DropStash>
{
    protected override Task RunAsync(DropStash i, CancellationToken ct) => stashes.DropAsync(i.Repo, new RefName(i.Stash), ct);
}

public sealed record AddWorktree(string Repo, string Path, string Branch);
public sealed class AddWorktreeUseCase(IWorktreeManager worktrees) : CommandUseCase<AddWorktree>
{
    protected override Task RunAsync(AddWorktree i, CancellationToken ct) => worktrees.AddAsync(i.Repo, i.Path, new RefName(i.Branch), ct);
}

public sealed record RemoveWorktree(string Repo, string Path);
public sealed class RemoveWorktreeUseCase(IWorktreeManager worktrees) : CommandUseCase<RemoveWorktree>
{
    protected override Task RunAsync(RemoveWorktree i, CancellationToken ct) => worktrees.RemoveAsync(i.Repo, i.Path, ct);
}

public sealed record UpdateSubmodules(string Repo);
public sealed class UpdateSubmodulesUseCase(ISubmoduleManager submodules) : CommandUseCase<UpdateSubmodules>
{
    protected override Task RunAsync(UpdateSubmodules i, CancellationToken ct) => submodules.UpdateAllAsync(i.Repo, ct);
}
