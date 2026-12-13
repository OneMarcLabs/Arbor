using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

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

/// <summary>Something in a repository that depends on what was asked about: where it is and how it depends.</summary>
public sealed record AffectedNode(string Label, string Relation, string File, int? Line);

/// <summary>What depends on a name inside one repository. Matched is false when the graph has no single node of that name.</summary>
public sealed record AffectedResult(bool Matched, IReadOnlyList<AffectedNode> Nodes)
{
    /// <summary>
    /// Reads what graphify prints for "affected": one line for each node, as
    /// "- label [relation] file:L12". Anything else on the output is heading or note.
    /// </summary>
    private static readonly Regex NodeLine = new(@"^- (.+?) \[([A-Za-z_]+)\] (.+)$", RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));

    public static AffectedResult Parse(string output)
    {
        var nodes = new List<AffectedNode>();
        foreach (var line in output.Split('\n').Select(line => line.Trim()).Where(line => line.StartsWith("- ", StringComparison.Ordinal)))
        {
            // The relation is one word between brackets; a label or a path may have brackets of its own.
            var match = NodeLine.Match(line);
            if (!match.Success)
            {
                continue;
            }

            var location = match.Groups[3].Value.Trim();
            var mark = location.LastIndexOf(":L", StringComparison.Ordinal);
            var numbered = mark > 0 && int.TryParse(location[(mark + 2)..], out _);
            nodes.Add(new AffectedNode(
                match.Groups[1].Value.Trim(),
                match.Groups[2].Value,
                numbered ? location[..mark] : location,
                numbered ? int.Parse(location[(mark + 2)..]) : null));
        }

        return new AffectedResult(nodes.Count > 0 || !output.Contains("No unique node match", StringComparison.OrdinalIgnoreCase), nodes);
    }
}
