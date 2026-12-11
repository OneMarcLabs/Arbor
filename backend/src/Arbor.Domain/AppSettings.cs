namespace Arbor.Domain;

/// <summary>
/// Application settings. UpdateFeedUrl, when set, replaces the update feed the build was
/// published with; null keeps the built-in one. OfferMergeRequest offers, after a commit on a work
/// branch, to push it and open its merge request. UpdateChannel picks the releases this copy
/// follows; null follows the channel of the installed build.
/// </summary>
public sealed record AppSettings(int BatchConcurrency = AppSettings.DefaultBatchConcurrency, string? UpdateFeedUrl = null, bool OfferMergeRequest = true, string? UpdateChannel = null)
{
    public const string StableChannel = "latest";
    public const string DevelopChannel = "develop";

    public const int DefaultBatchConcurrency = 6;
    public const int MinBatchConcurrency = 1;
    public const int MaxBatchConcurrency = 12;

    public static AppSettings Create(int batchConcurrency, string? updateFeedUrl = null, bool offerMergeRequest = true, string? updateChannel = null)
    {
        if (batchConcurrency is < MinBatchConcurrency or > MaxBatchConcurrency)
        {
            throw new DomainException($"Batch concurrency must be between {MinBatchConcurrency} and {MaxBatchConcurrency}.");
        }

        return new AppSettings(batchConcurrency, NormalizeFeedUrl(updateFeedUrl), offerMergeRequest, NormalizeChannel(updateChannel));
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
