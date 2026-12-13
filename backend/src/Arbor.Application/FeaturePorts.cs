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

/// <summary>The external tool that builds code graphs.</summary>
public interface IGraphTool
{
    /// <summary>Asks the tool for its version. A null command means the one found on the PATH.</summary>
    Task<GraphToolInfo> DetectAsync(string? command, CancellationToken ct);

    /// <summary>Builds the graph of a repository into a folder outside it. The repository is only read.</summary>
    Task BuildAsync(string? command, string repository, string outputFolder, bool localOnly, CancellationToken ct);

    /// <summary>What depends on a name, read from a graph already built. Changes nothing.</summary>
    Task<AffectedResult> AffectedAsync(string? command, string outputFolder, string name, CancellationToken ct);

    /// <summary>Groups a graph already built and writes the page that shows it, and returns that page.</summary>
    Task<string> RenderAsync(string? command, string repository, string outputFolder, bool localOnly, CancellationToken ct);
}

/// <summary>Where the graphs of a workspace are kept, away from the repositories.</summary>
public interface IGraphStore
{
    string FolderFor(string workspaceId, string repository);

    /// <summary>The page that shows the graph of a repository, or null when there is none as recent as the graph.</summary>
    string? PageFor(string workspaceId, string repository);
    Task<GraphRecord?> ReadAsync(string workspaceId, string repository, CancellationToken ct);
    Task WriteAsync(string workspaceId, GraphRecord record, CancellationToken ct);
    Task ClearAsync(string workspaceId, CancellationToken ct);
}

public interface IHeadReader
{
    /// <summary>The commit checked out in a repository, or null when there is none to read.</summary>
    Task<string?> HeadAsync(string repository, CancellationToken ct);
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
