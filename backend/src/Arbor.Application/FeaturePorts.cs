using Arbor.Domain;

namespace Arbor.Application;

/// <summary>Raised by adapters when an external tool reports a failure the user should read.</summary>
public class OperationFailedException(string message) : Exception(message);

public interface IWorkspaceStore
{
    Task<IReadOnlyList<Workspace>> GetAllAsync(CancellationToken ct);

    /// <summary>Applies a change atomically with respect to other updates.</summary>
    Task<IReadOnlyList<Workspace>> UpdateAsync(Func<IReadOnlyList<Workspace>, IReadOnlyList<Workspace>> change, CancellationToken ct);
}

public interface IAccountStore
{
    Task<IReadOnlyList<Account>> GetAllAsync(CancellationToken ct);
    Task<IReadOnlyList<Account>> UpdateAsync(Func<IReadOnlyList<Account>, IReadOnlyList<Account>> change, CancellationToken ct);
}

public interface ISettingsStore
{
    Task<AppSettings> GetAsync(CancellationToken ct);
    Task SaveAsync(AppSettings settings, CancellationToken ct);
}

/// <summary>A repository found by a scan. A submodule lives inside the repository that declares it.</summary>
public sealed record FoundRepository(string Path, bool Submodule);

public interface IRepositoryScanner
{
    Task<IReadOnlyList<FoundRepository>> FindRepositoriesAsync(string root, int maxDepth, CancellationToken ct);
}

public interface IManifestReader
{
    /// <summary>Reads the project files of a repository. A repository that cannot be read has nothing to say.</summary>
    Task<PackageManifest> ReadAsync(string repository, CancellationToken ct);
}

public interface IRuleFileReader
{
    /// <summary>Reads a workspace rule set. A relative root is resolved against the file's folder.</summary>
    Task<WorkspaceRuleSet> ReadAsync(string path, CancellationToken ct);
}

public interface IEditorLauncher
{
    Task OpenAsync(string path, CancellationToken ct);
}

public interface ICredentialStore
{
    Task StoreAsync(ServerUrl server, string username, string secret, CancellationToken ct);
    Task EraseAsync(ServerUrl server, string username, CancellationToken ct);
}

public interface ITokenVerifier
{
    /// <summary>Validates a token against the server and returns the username it belongs to.</summary>
    Task<string> VerifyAsync(ServerUrl server, string token, CancellationToken ct);
}

public interface IBatchProgressSink
{
    void Report(BatchProgress progress);
}

/// <summary>One action that can run across many repositories.</summary>
public interface IBatchOperation
{
    BatchAction Action { get; }
    BatchDecision Evaluate(RepoFacts facts, string? branch);
    Task ExecuteAsync(string repo, RepoFacts facts, string? branch, CancellationToken ct);
}
