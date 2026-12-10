using System.Text.RegularExpressions;

namespace Arbor.Domain;

/// <summary>Turns a Git remote URL into the address of the project on its web interface.</summary>
public static partial class RemoteWebUrl
{
    private const string WikiSuffix = ".wiki";
    private const string WikiPage = "/-/wikis/home";

    public static string? From(string remoteUrl)
    {
        var url = remoteUrl.Trim();
        var scp = ScpLikeUrl().Match(url);
        if (scp.Success && (scp.Groups["user"].Success || scp.Groups["host"].Value.Contains('.')))
        {
            return Compose("https", scp.Groups["host"].Value, scp.Groups["path"].Value);
        }

        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Host.Length == 0)
        {
            return null;
        }

        return uri.Scheme switch
        {
            "https" or "http" => Compose(uri.Scheme, uri.IsDefaultPort ? uri.Host : $"{uri.Host}:{uri.Port}", uri.AbsolutePath),
            "ssh" or "git+ssh" or "git" => Compose("https", uri.Host, uri.AbsolutePath),
            _ => null
        };
    }

    private static string? Compose(string scheme, string authority, string rawPath)
    {
        var path = rawPath.Trim('/');
        if (path.EndsWith(".git", StringComparison.Ordinal))
        {
            path = path[..^4];
        }

        if (path.Length == 0)
        {
            return null;
        }

        return path.EndsWith(WikiSuffix, StringComparison.Ordinal)
            ? $"{scheme}://{authority}/{path[..^WikiSuffix.Length]}{WikiPage}"
            : $"{scheme}://{authority}/{path}";
    }

    [GeneratedRegex(@"^(?:(?<user>[^@/:]+)@)?(?<host>[^:/]+):(?!//)(?<path>[^:].*)$")]
    private static partial Regex ScpLikeUrl();
}
