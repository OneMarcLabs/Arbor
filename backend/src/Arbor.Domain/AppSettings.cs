namespace Arbor.Domain;

/// <summary>
/// Application settings. UpdateFeedUrl, when set, replaces the update feed the build was
/// published with; null keeps the built-in one. OfferMergeRequest offers, after a commit on a work
/// branch, to push it and open its merge request.
/// </summary>
public sealed record AppSettings(int BatchConcurrency = AppSettings.DefaultBatchConcurrency, string? UpdateFeedUrl = null, bool OfferMergeRequest = true)
{
    public const int DefaultBatchConcurrency = 6;
    public const int MinBatchConcurrency = 1;
    public const int MaxBatchConcurrency = 12;

    public static AppSettings Create(int batchConcurrency, string? updateFeedUrl = null, bool offerMergeRequest = true)
    {
        if (batchConcurrency is < MinBatchConcurrency or > MaxBatchConcurrency)
        {
            throw new DomainException($"Batch concurrency must be between {MinBatchConcurrency} and {MaxBatchConcurrency}.");
        }

        return new AppSettings(batchConcurrency, NormalizeFeedUrl(updateFeedUrl), offerMergeRequest);
    }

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
