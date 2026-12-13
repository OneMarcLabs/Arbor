using System.Security.Cryptography;
using System.Text;

namespace Arbor.Domain;

/// <summary>Whether a repository has a code graph, and whether it was built from the commit checked out now.</summary>
public enum GraphState
{
    Missing,
    Current,
    Stale,

    /// <summary>There is no commit to build a graph from: an empty repository, or a folder that is no longer one.</summary>
    Unavailable,
}

/// <summary>What was written beside a graph when it was built.</summary>
public sealed record GraphRecord(string Repository, string Head, DateTimeOffset BuiltAt, string ToolVersion);

public sealed record GraphStatus(string Repository, GraphState State);

/// <summary>The graphs of a workspace, one for each repository.</summary>
public sealed record WorkspaceGraphs(int Repositories, int Current, int Stale, int Missing, int Unavailable, IReadOnlyList<GraphStatus> Graphs)
{
    public static WorkspaceGraphs From(IReadOnlyList<GraphStatus> graphs) => new(
        graphs.Count,
        graphs.Count(graph => graph.State == GraphState.Current),
        graphs.Count(graph => graph.State == GraphState.Stale),
        graphs.Count(graph => graph.State == GraphState.Missing),
        graphs.Count(graph => graph.State == GraphState.Unavailable),
        graphs);
}

/// <summary>The external tool that builds the graphs: whether it answers, and what it says it is.</summary>
public sealed record GraphToolInfo(bool Found, string Command, string? Version, string? Problem);

public sealed record GraphFailure(string Repository, string Message);

public sealed record GraphBuildResult(int Built, IReadOnlyList<GraphFailure> Failed);

public static class GraphRules
{
    /// <summary>
    /// A graph is stale when the repository moved to another commit after it was built. A
    /// repository whose commit cannot be read keeps the graph it has, and cannot get one if it has none.
    /// </summary>
    public static GraphState StateOf(GraphRecord? record, string? head) => (record, head) switch
    {
        (null, null) => GraphState.Unavailable,
        (null, _) => GraphState.Missing,
        (_, null) => GraphState.Current,
        _ => record.Head == head ? GraphState.Current : GraphState.Stale,
    };

    /// <summary>
    /// The folder of a repository's graph: its name, to be recognised by a person, and a digest of
    /// its path, so two repositories with the same name never share one.
    /// </summary>
    public static string FolderName(string repository)
    {
        var name = repository.Split('/', '\\').LastOrDefault(part => part.Length > 0) ?? "repository";
        var safe = new string(name.Select(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_' or '.' ? character : '-').ToArray()).Trim('.', '-');
        var digest = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(repository)))[..12];
        return $"{(safe.Length == 0 ? "repository" : safe.Length > 60 ? safe[..60] : safe)}-{digest}";
    }
}
