using Arbor.Domain;

namespace Arbor.Application.UseCases;

internal static class WorkspaceStoreExtensions
{
    public static Task<IReadOnlyList<Workspace>> ModifyAsync(this IWorkspaceStore store, string workspaceId, Func<Workspace, Workspace> change, CancellationToken ct) =>
        store.UpdateAsync(all =>
        {
            if (all.All(workspace => workspace.Id != workspaceId))
            {
                throw new DomainException($"Unknown workspace: {workspaceId}");
            }

            return all.Select(workspace => workspace.Id == workspaceId ? change(workspace) : workspace).ToList();
        }, ct);
}

public sealed record ListWorkspaces;
public sealed class ListWorkspacesUseCase(IWorkspaceStore store) : IUseCase<ListWorkspaces, IReadOnlyList<Workspace>>
{
    public Task<IReadOnlyList<Workspace>> ExecuteAsync(ListWorkspaces i, CancellationToken ct) => store.GetAllAsync(ct);
}

public sealed record CreateWorkspace(string Name);
public sealed class CreateWorkspaceUseCase(IWorkspaceStore store) : IUseCase<CreateWorkspace, Workspace>
{
    public async Task<Workspace> ExecuteAsync(CreateWorkspace i, CancellationToken ct)
    {
        var workspace = Workspace.Create(i.Name);
        await store.UpdateAsync(all => [.. all, workspace], ct);
        return workspace;
    }
}

public sealed record RenameWorkspace(string WorkspaceId, string Name);
public sealed class RenameWorkspaceUseCase(IWorkspaceStore store) : CommandUseCase<RenameWorkspace>
{
    protected override Task RunAsync(RenameWorkspace i, CancellationToken ct) => store.ModifyAsync(i.WorkspaceId, workspace => workspace.Rename(i.Name), ct);
}

public sealed record DeleteWorkspace(string WorkspaceId);
public sealed class DeleteWorkspaceUseCase(IWorkspaceStore store) : CommandUseCase<DeleteWorkspace>
{
    protected override Task RunAsync(DeleteWorkspace i, CancellationToken ct) => store.UpdateAsync(all => all.Where(workspace => workspace.Id != i.WorkspaceId).ToList(), ct);
}

public sealed record AddGroup(string WorkspaceId, string Name);
public sealed class AddGroupUseCase(IWorkspaceStore store) : CommandUseCase<AddGroup>
{
    protected override Task RunAsync(AddGroup i, CancellationToken ct) => store.ModifyAsync(i.WorkspaceId, workspace => workspace.AddGroup(i.Name), ct);
}

public sealed record RenameGroup(string WorkspaceId, string GroupId, string Name);
public sealed class RenameGroupUseCase(IWorkspaceStore store) : CommandUseCase<RenameGroup>
{
    protected override Task RunAsync(RenameGroup i, CancellationToken ct) => store.ModifyAsync(i.WorkspaceId, workspace => workspace.RenameGroup(i.GroupId, i.Name), ct);
}

public sealed record RemoveGroup(string WorkspaceId, string GroupId);
public sealed class RemoveGroupUseCase(IWorkspaceStore store) : CommandUseCase<RemoveGroup>
{
    protected override Task RunAsync(RemoveGroup i, CancellationToken ct) => store.ModifyAsync(i.WorkspaceId, workspace => workspace.RemoveGroup(i.GroupId), ct);
}

public sealed record ScanForRepositories(string Root, int MaxDepth = 6);
public sealed class ScanForRepositoriesUseCase(IRepositoryScanner scanner) : IUseCase<ScanForRepositories, IReadOnlyList<FoundRepository>>
{
    public Task<IReadOnlyList<FoundRepository>> ExecuteAsync(ScanForRepositories i, CancellationToken ct) => scanner.FindRepositoriesAsync(i.Root, i.MaxDepth, ct);
}

public sealed record ImportRepositories(string WorkspaceId, string GroupId, IReadOnlyList<string> Paths);
public sealed class ImportRepositoriesUseCase(IWorkspaceStore store, IRepositoryManager repositories) : CommandUseCase<ImportRepositories>
{
    protected override async Task RunAsync(ImportRepositories i, CancellationToken ct)
    {
        var roots = await Task.WhenAll(i.Paths.Select(path => repositories.ResolveRootAsync(path, ct)));
        await store.ModifyAsync(i.WorkspaceId, workspace => workspace.AddRepositories(i.GroupId, roots), ct);
    }
}

public sealed record RemoveRepositories(string WorkspaceId, IReadOnlyList<string> Paths);
public sealed class RemoveRepositoriesUseCase(IWorkspaceStore store) : CommandUseCase<RemoveRepositories>
{
    protected override Task RunAsync(RemoveRepositories i, CancellationToken ct) => store.ModifyAsync(i.WorkspaceId, workspace => workspace.RemoveRepositories(i.Paths), ct);
}

public sealed record MoveRepositories(string WorkspaceId, IReadOnlyList<string> Paths, string GroupId);
public sealed class MoveRepositoriesUseCase(IWorkspaceStore store) : CommandUseCase<MoveRepositories>
{
    protected override Task RunAsync(MoveRepositories i, CancellationToken ct) => store.ModifyAsync(i.WorkspaceId, workspace => workspace.MoveRepositories(i.Paths, i.GroupId), ct);
}

public sealed record GetRepositoryOverviews(IReadOnlyList<string> Repos);
public sealed class GetRepositoryOverviewsUseCase(IWorkingTree workingTree, IConflictResolver conflicts) : IUseCase<GetRepositoryOverviews, IReadOnlyList<RepoOverview>>
{
    private const int MaxConcurrentRepositories = 8;

    public async Task<IReadOnlyList<RepoOverview>> ExecuteAsync(GetRepositoryOverviews i, CancellationToken ct)
    {
        using var gate = new SemaphoreSlim(MaxConcurrentRepositories);
        return await Task.WhenAll(i.Repos.Select(async repo =>
        {
            await gate.WaitAsync(ct);
            try
            {
                return await ReadAsync(repo, ct);
            }
            finally
            {
                gate.Release();
            }
        }));
    }

    private async Task<RepoOverview> ReadAsync(string repo, CancellationToken ct)
    {
        var name = Path.GetFileName(repo);
        try
        {
            var status = await workingTree.StatusAsync(repo, ct);
            var operation = await conflicts.CurrentOperationAsync(repo, ct);
            var active = status.Entries.Where(entry => entry.Kind is EntryKind.Changed or EntryKind.Renamed).ToList();
            return new RepoOverview(
                repo,
                name,
                status.Head,
                status.Head is null ? status.Oid?[..Math.Min(8, status.Oid.Length)] : null,
                status.Upstream,
                status.Ahead,
                status.Behind,
                active.Count(entry => entry.Index != "."),
                active.Count(entry => entry.WorkTree != "."),
                status.Entries.Count(entry => entry.Kind == EntryKind.Untracked),
                status.Entries.Count(entry => entry.Kind == EntryKind.Conflicted),
                operation,
                null);
        }
        catch (OperationFailedException error)
        {
            return new RepoOverview(repo, name, null, null, null, 0, 0, 0, 0, 0, 0, null, error.Message);
        }
    }
}

public sealed record OpenInEditor(string Path);
public sealed class OpenInEditorUseCase(IEditorLauncher editor) : CommandUseCase<OpenInEditor>
{
    protected override Task RunAsync(OpenInEditor i, CancellationToken ct) => editor.OpenAsync(i.Path, ct);
}
