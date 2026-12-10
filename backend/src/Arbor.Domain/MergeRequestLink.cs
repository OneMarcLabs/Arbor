using System.Text.RegularExpressions;

namespace Arbor.Domain;

/// <summary>A link to a merge request page: one to create it, or one that is already open.</summary>
public sealed partial record MergeRequestLink(string Url, bool Exists)
{
    /// <summary>
    /// Reads the hint a server prints after a push. GitLab prints "To create a merge request for
    /// X, visit:" or "View merge request for X:", and GitHub "Create a pull request for 'X' on
    /// GitHub by visiting:", each followed by the address on the next line. Returns null when the
    /// output has no such hint, for example when nothing was pushed.
    /// </summary>
    public static MergeRequestLink? FromPushOutput(string output)
    {
        var lines = output.Split('\n').Select(line => RemotePrefix().Replace(line, "").Trim()).Where(line => line.Length > 0).ToList();
        for (var index = 0; index < lines.Count - 1; index++)
        {
            bool? exists = CreateHint().IsMatch(lines[index]) ? false : ViewHint().IsMatch(lines[index]) ? true : null;
            if (exists is null)
            {
                continue;
            }

            var url = lines[index + 1];
            if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp))
            {
                return new MergeRequestLink(url, exists.Value);
            }
        }

        return null;
    }

    /// <summary>
    /// The page that creates a merge request from a branch, for servers that printed no hint. The
    /// target is left to the project's default branch.
    /// </summary>
    public static string NewFor(string projectWebUrl, string branch)
    {
        var project = projectWebUrl.TrimEnd('/');
        var source = Uri.EscapeDataString(branch);
        return Uri.TryCreate(project, UriKind.Absolute, out var uri) && uri.Host.Equals("github.com", StringComparison.OrdinalIgnoreCase)
            ? $"{project}/pull/new/{source}"
            : $"{project}/-/merge_requests/new?merge_request%5Bsource_branch%5D={source}";
    }

    [GeneratedRegex(@"^\s*remote:")]
    private static partial Regex RemotePrefix();

    [GeneratedRegex(@"^(To create a merge request for .+, visit:|Create a pull request for .+ by visiting:)$")]
    private static partial Regex CreateHint();

    [GeneratedRegex(@"^View merge request for .+:$")]
    private static partial Regex ViewHint();
}
