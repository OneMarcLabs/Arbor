namespace Arbor.Domain;

/// <summary>
/// Application settings. UpdateFeedUrl, when set, replaces the update feed the build was
/// published with; null keeps the built-in one. OfferMergeRequest offers, after a commit on a work
/// branch, to push it and open its merge request. UpdateChannel picks the releases this copy
/// follows; null follows the channel of the installed build. TerminalShell is the shell a new
/// terminal starts: the name of one the app found on this computer, or a command line; null uses
/// the default of the system. TerminalFont replaces the fonts the terminal looks for; null keeps them.
/// GraphifyPath is the command that builds code graphs; null looks for graphify on the PATH.
/// GraphifyParallel is how many repositories it works on at once. GraphifyLocalOnly keeps the
/// credentials of cloud services out of its environment, so it has no way to send code anywhere.
/// GraphifyOnImport builds the graphs of repositories as they are imported into a workspace.
/// GraphifyAutoRebuild builds a graph again when an action in the app moves its repository to another commit.
/// </summary>
public sealed record AppSettings(int BatchConcurrency = AppSettings.DefaultBatchConcurrency, string? UpdateFeedUrl = null, bool OfferMergeRequest = true, string? UpdateChannel = null, string? TerminalShell = null, string? TerminalFont = null, string? GraphifyPath = null, int GraphifyParallel = AppSettings.DefaultGraphifyParallel, bool GraphifyLocalOnly = true, bool GraphifyOnImport = false, bool GraphifyAutoRebuild = false)
{
    public const int DefaultGraphifyParallel = 4;
    public const int MinGraphifyParallel = 1;
    public const int MaxGraphifyParallel = 8;

    public const int MaxTerminalShellLength = 500;
    public const int MaxTerminalFontLength = 200;

    public const string StableChannel = "latest";
    public const string DevelopChannel = "develop";

    public const int DefaultBatchConcurrency = 6;
    public const int MinBatchConcurrency = 1;
    public const int MaxBatchConcurrency = 12;

    public static AppSettings Create(int batchConcurrency, string? updateFeedUrl = null, bool offerMergeRequest = true, string? updateChannel = null, string? terminalShell = null, string? terminalFont = null, string? graphifyPath = null, int graphifyParallel = DefaultGraphifyParallel, bool graphifyLocalOnly = true, bool graphifyOnImport = false, bool graphifyAutoRebuild = false)
    {
        if (graphifyParallel is < MinGraphifyParallel or > MaxGraphifyParallel)
        {
            throw new DomainException($"Graphs built in parallel must be between {MinGraphifyParallel} and {MaxGraphifyParallel}.");
        }

        if (batchConcurrency is < MinBatchConcurrency or > MaxBatchConcurrency)
        {
            throw new DomainException($"Batch concurrency must be between {MinBatchConcurrency} and {MaxBatchConcurrency}.");
        }

        return new AppSettings(batchConcurrency, NormalizeFeedUrl(updateFeedUrl), offerMergeRequest, NormalizeChannel(updateChannel), NormalizeTerminalShell(terminalShell), NormalizeTerminalFont(terminalFont), NormalizeGraphifyPath(graphifyPath), graphifyParallel, graphifyLocalOnly, graphifyOnImport, graphifyAutoRebuild);
    }

    /// <summary>A blank value looks for graphify on the PATH; anything else is the path of one program.</summary>
    public static string? NormalizeGraphifyPath(string? path)
    {
        if (string.IsNullOrWhiteSpace(path))
        {
            return null;
        }

        var trimmed = path.Trim().Trim('"');
        if (trimmed.Length > MaxTerminalShellLength || trimmed.Any(char.IsControl))
        {
            throw new DomainException($"The graphify command must be a single line of at most {MaxTerminalShellLength} characters.");
        }

        return trimmed;
    }

    /// <summary>Keeps the limit in force even if the settings file was edited by hand.</summary>
    public int ResolveGraphifyParallel() => Math.Clamp(GraphifyParallel, MinGraphifyParallel, MaxGraphifyParallel);

    /// <summary>A blank value means the default shell; anything else is one line of reasonable length.</summary>
    public static string? NormalizeTerminalShell(string? shell)
    {
        if (string.IsNullOrWhiteSpace(shell))
        {
            return null;
        }

        var trimmed = shell.Trim();
        if (trimmed.Length > MaxTerminalShellLength || trimmed.Any(char.IsControl))
        {
            throw new DomainException($"The terminal shell must be a single line of at most {MaxTerminalShellLength} characters.");
        }

        return trimmed;
    }

    /// <summary>
    /// A blank value keeps the fonts the terminal looks for. A font is a name, or names separated by
    /// commas, and nothing that could end the style it is written into.
    /// </summary>
    public static string? NormalizeTerminalFont(string? font)
    {
        if (string.IsNullOrWhiteSpace(font))
        {
            return null;
        }

        var trimmed = font.Trim();
        if (trimmed.Length > MaxTerminalFontLength || trimmed.Any(character => char.IsControl(character) || ";{}<>\\".Contains(character)))
        {
            throw new DomainException($"The terminal font must be a font name, or names separated by commas, of at most {MaxTerminalFontLength} characters.");
        }

        return trimmed;
    }

    /// <summary>A blank value follows the installed build; anything else must be a known channel.</summary>
    public static string? NormalizeChannel(string? channel)
    {
        if (string.IsNullOrWhiteSpace(channel))
        {
            return null;
        }

        var trimmed = channel.Trim().ToLowerInvariant();
        if (trimmed is not (StableChannel or DevelopChannel))
        {
            throw new DomainException($"The update channel must be {StableChannel} or {DevelopChannel}.");
        }

        return trimmed;
    }

    /// <summary>Ignores a channel this version does not know, for example in a file edited by hand.</summary>
    public string? ResolveUpdateChannel() => UpdateChannel is StableChannel or DevelopChannel ? UpdateChannel : null;

    /// <summary>Keeps the limit in force even if the settings file was edited by hand.</summary>
    public int ResolveBatchConcurrency() => Math.Clamp(BatchConcurrency, MinBatchConcurrency, MaxBatchConcurrency);

    /// <summary>
    /// A feed is a folder served over HTTP or HTTPS. A blank value means the built-in feed, and the
    /// URL always ends with a slash so file names resolve inside the folder.
    /// </summary>
    public static string? NormalizeFeedUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return null;
        }

        var trimmed = url.Trim();
        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) || !string.IsNullOrEmpty(uri.UserInfo))
        {
            throw new DomainException("The update feed must be an http or https address without credentials, for example https://example.com/arbor/.");
        }

        return trimmed.EndsWith('/') ? trimmed : trimmed + "/";
    }
}
