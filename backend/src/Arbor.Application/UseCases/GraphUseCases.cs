using Arbor.Domain;

namespace Arbor.Application.UseCases;

/// <summary>Whether the tool that builds graphs is installed, as the settings name it.</summary>
public sealed record GetGraphTool;
public sealed class GetGraphToolUseCase(ISettingsStore settings, IGraphTool tool) : IUseCase<GetGraphTool, GraphToolInfo>
{
    public async Task<GraphToolInfo> ExecuteAsync(GetGraphTool i, CancellationToken ct) => await tool.DetectAsync((await settings.GetAsync(ct)).GraphifyPath, ct);
}

/// <summary>Reads the state of the graph of every repository of a workspace.</summary>
public sealed class WorkspaceGraphReader(IWorkspaceStore workspaces, IGraphStore graphs, IHeadReader heads)
{
    /// <summary>With only, the other repositories of the workspace are not looked at.</summary>
    public async Task<IReadOnlyList<(string Repository, string? Head, GraphState State)>> ReadAsync(string workspaceId, CancellationToken ct, IReadOnlySet<string>? only = null)
    {
        var workspace = (await workspaces.GetAllAsync(ct)).FirstOrDefault(item => item.Id == workspaceId) ?? throw new OperationFailedException("Workspace not found.");
        var repositories = workspace.Groups.SelectMany(group => group.Repositories).Distinct(StringComparer.Ordinal).Where(repository => only?.Contains(repository) != false).ToList();
        return await Task.WhenAll(repositories.Select(async repository =>
        {
            var head = await heads.HeadAsync(repository, ct);
            return (repository, head, GraphRules.StateOf(await graphs.ReadAsync(workspaceId, repository, ct), head));
        }));
    }
}

public sealed record GetWorkspaceGraphs(string WorkspaceId);
public sealed class GetWorkspaceGraphsUseCase(WorkspaceGraphReader reader) : IUseCase<GetWorkspaceGraphs, WorkspaceGraphs>
{
    public async Task<WorkspaceGraphs> ExecuteAsync(GetWorkspaceGraphs i, CancellationToken ct) =>
        WorkspaceGraphs.From((await reader.ReadAsync(i.WorkspaceId, ct)).Select(item => new GraphStatus(item.Repository, item.State)).ToList());
}

/// <summary>
/// Builds the graphs that are missing or stale, a few repositories at a time. With Rebuild, every
/// graph of the workspace is thrown away first. With Repositories, only those are looked at. One
/// repository that fails does not stop the others.
/// </summary>
public sealed record BuildWorkspaceGraphs(string WorkspaceId, bool Rebuild = false, IReadOnlyList<string>? Repositories = null);
public sealed class BuildWorkspaceGraphsUseCase(WorkspaceGraphReader reader, ISettingsStore settings, IGraphTool tool, IGraphStore graphs) : IUseCase<BuildWorkspaceGraphs, GraphBuildResult>
{
    public async Task<GraphBuildResult> ExecuteAsync(BuildWorkspaceGraphs i, CancellationToken ct)
    {
        var options = await settings.GetAsync(ct);
        var info = await tool.DetectAsync(options.GraphifyPath, ct);
        if (!info.Found)
        {
            throw new OperationFailedException(info.Problem ?? "graphify was not found.");
        }

        if (i.Rebuild)
        {
            await graphs.ClearAsync(i.WorkspaceId, ct);
        }

        var only = i.Repositories?.ToHashSet(StringComparer.Ordinal);
        var pending = (await reader.ReadAsync(i.WorkspaceId, ct, only)).Where(item => item.State is GraphState.Missing or GraphState.Stale).ToList();
        return await GraphBuilding.BuildAsync(i.WorkspaceId, pending, options, info, tool, graphs, ct);
    }
}

/// <summary>
/// Builds again the graphs that went stale, of the given repositories, in every workspace that has
/// them. It is what runs after an action that may have moved a repository to another commit, so it
/// does nothing unless the setting asks for it, never builds a graph that was not there, and stays
/// quiet when the tool is missing.
/// </summary>
public sealed record RebuildStaleGraphs(IReadOnlyList<string> Repositories);
public sealed class RebuildStaleGraphsUseCase(IWorkspaceStore workspaces, WorkspaceGraphReader reader, ISettingsStore settings, IGraphTool tool, IGraphStore graphs) : IUseCase<RebuildStaleGraphs, GraphBuildResult>
{
    public async Task<GraphBuildResult> ExecuteAsync(RebuildStaleGraphs i, CancellationToken ct)
    {
        var nothing = new GraphBuildResult(0, []);
        var options = await settings.GetAsync(ct);
        if (!options.GraphifyAutoRebuild || i.Repositories.Count == 0)
        {
            return nothing;
        }

        var only = i.Repositories.ToHashSet(StringComparer.Ordinal);
        var stale = new List<(string WorkspaceId, List<(string Repository, string? Head, GraphState State)> Items)>();
        foreach (var workspace in await workspaces.GetAllAsync(ct))
        {
            if (!workspace.Groups.Any(group => group.Repositories.Any(only.Contains)))
            {
                continue;
            }

            var items = (await reader.ReadAsync(workspace.Id, ct, only)).Where(item => item.State == GraphState.Stale).ToList();
            if (items.Count > 0)
            {
                stale.Add((workspace.Id, items));
            }
        }

        if (stale.Count == 0)
        {
            return nothing;
        }

        var info = await tool.DetectAsync(options.GraphifyPath, ct);
        if (!info.Found)
        {
            return nothing;
        }

        var built = 0;
        var failed = new List<GraphFailure>();
        foreach (var (workspaceId, items) in stale)
        {
            var result = await GraphBuilding.BuildAsync(workspaceId, items, options, info, tool, graphs, ct);
            built += result.Built;
            failed.AddRange(result.Failed);
        }

        return new GraphBuildResult(built, failed);
    }
}

/// <summary>
/// Builds graphs a few repositories at a time. One repository that fails does not stop the others,
/// and two builds never write the same graph at once: the second finds it done and leaves it.
/// </summary>
internal static class GraphBuilding
{
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, SemaphoreSlim> Folders = new(StringComparer.Ordinal);

    public static async Task<GraphBuildResult> BuildAsync(string workspaceId, IReadOnlyList<(string Repository, string? Head, GraphState State)> pending, AppSettings options, GraphToolInfo info, IGraphTool tool, IGraphStore graphs, CancellationToken ct)
    {
        var failed = new List<GraphFailure>();
        var built = 0;
        using var gate = new SemaphoreSlim(options.ResolveGraphifyParallel());
        await Task.WhenAll(pending.Select(async item =>
        {
            var folder = graphs.FolderFor(workspaceId, item.Repository);
            var turn = Folders.GetOrAdd(folder, _ => new SemaphoreSlim(1));
            await gate.WaitAsync(ct);
            try
            {
                await turn.WaitAsync(ct);
                try
                {
                    if (GraphRules.StateOf(await graphs.ReadAsync(workspaceId, item.Repository, ct), item.Head) == GraphState.Current)
                    {
                        return;
                    }

                    await tool.BuildAsync(options.GraphifyPath, item.Repository, folder, options.GraphifyLocalOnly, ct);
                    await graphs.WriteAsync(workspaceId, new GraphRecord(item.Repository, item.Head!, DateTimeOffset.UtcNow, info.Version ?? "unknown"), ct);
                    Interlocked.Increment(ref built);
                }
                finally
                {
                    turn.Release();
                }
            }
            catch (OperationFailedException error)
            {
                lock (failed)
                {
                    failed.Add(new GraphFailure(item.Repository, error.Message));
                }
            }
            finally
            {
                gate.Release();
            }
        }));
        return new GraphBuildResult(built, failed.OrderBy(failure => failure.Repository, StringComparer.Ordinal).ToList());
    }
}

/// <summary>
/// Gives the page that shows the graph of a repository, making it first when there is none or when
/// the graph was built again since. The graph itself must have been built already.
/// </summary>
public sealed record OpenRepositoryGraph(string WorkspaceId, string Repository);
public sealed record GraphPage(string File, bool Stale);
public sealed class OpenRepositoryGraphUseCase(WorkspaceGraphReader reader, ISettingsStore settings, IGraphTool tool, IGraphStore graphs) : IUseCase<OpenRepositoryGraph, GraphPage>
{
    public async Task<GraphPage> ExecuteAsync(OpenRepositoryGraph i, CancellationToken ct)
    {
        var state = (await reader.ReadAsync(i.WorkspaceId, ct)).FirstOrDefault(item => item.Repository == i.Repository).State;
        if (state is not (GraphState.Current or GraphState.Stale))
        {
            throw new OperationFailedException("This repository has no code graph yet. Build it first.");
        }

        var folder = graphs.FolderFor(i.WorkspaceId, i.Repository);
        var page = graphs.PageFor(i.WorkspaceId, i.Repository);
        if (page is null)
        {
            var options = await settings.GetAsync(ct);
            page = await tool.RenderAsync(options.GraphifyPath, i.Repository, folder, options.GraphifyLocalOnly, ct);
        }

        return new GraphPage(page, state == GraphState.Stale);
    }
}

/// <summary>
/// What depends, inside a repository, on a type, function or file of it. The graph must have been
/// built; a stale one still answers, and the answer says so.
/// </summary>
public sealed record GetAffected(string WorkspaceId, string Repository, string Name);
public sealed record AffectedView(bool Matched, bool Stale, IReadOnlyList<AffectedNode> Nodes);
public sealed class GetAffectedUseCase(WorkspaceGraphReader reader, ISettingsStore settings, IGraphTool tool, IGraphStore graphs) : IUseCase<GetAffected, AffectedView>
{
    public async Task<AffectedView> ExecuteAsync(GetAffected i, CancellationToken ct)
    {
        var name = i.Name.Trim();
        if (name.Length is 0 or > 200 || name.StartsWith('-') || name.Any(char.IsControl))
        {
            throw new OperationFailedException("Give the name of a type, a function or a file.");
        }

        var state = (await reader.ReadAsync(i.WorkspaceId, ct)).FirstOrDefault(item => item.Repository == i.Repository).State;
        if (state is not (GraphState.Current or GraphState.Stale))
        {
            throw new OperationFailedException("This repository has no code graph yet. Build it first.");
        }

        var result = await tool.AffectedAsync((await settings.GetAsync(ct)).GraphifyPath, graphs.FolderFor(i.WorkspaceId, i.Repository), name, ct);
        return new AffectedView(result.Matched, state == GraphState.Stale, result.Nodes);
    }
}

public sealed record ClearWorkspaceGraphs(string WorkspaceId);
public sealed class ClearWorkspaceGraphsUseCase(IGraphStore graphs) : CommandUseCase<ClearWorkspaceGraphs>
{
    protected override Task RunAsync(ClearWorkspaceGraphs i, CancellationToken ct) => graphs.ClearAsync(i.WorkspaceId, ct);
}
