using Arbor.Domain;

namespace Arbor.Application.UseCases;

/// <summary>Works out how the repositories of a workspace depend on each other. Reads only; nothing is stored.</summary>
public sealed record GetWorkspaceDependencies(string WorkspaceId);
public sealed class GetWorkspaceDependenciesUseCase(IWorkspaceStore store, IManifestReader reader) : IUseCase<GetWorkspaceDependencies, DependencyMap>
{
    // Reading is a short git command and a few small files for each repository.
    private const int Concurrency = 8;

    public async Task<DependencyMap> ExecuteAsync(GetWorkspaceDependencies i, CancellationToken ct)
    {
        var workspace = (await store.GetAllAsync(ct)).FirstOrDefault(item => item.Id == i.WorkspaceId) ?? throw new OperationFailedException("Workspace not found.");
        var repositories = workspace.Groups.SelectMany(group => group.Repositories).Distinct(StringComparer.Ordinal).ToList();
        using var gate = new SemaphoreSlim(Concurrency);
        var manifests = await Task.WhenAll(repositories.Select(async repository =>
        {
            await gate.WaitAsync(ct);
            try
            {
                return (repository, await reader.ReadAsync(repository, ct));
            }
            finally
            {
                gate.Release();
            }
        }));
        return DependencyMap.Build(manifests);
    }
}
