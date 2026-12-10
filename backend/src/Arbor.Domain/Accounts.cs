namespace Arbor.Domain;

/// <summary>Account metadata. The secret lives only in the system credential store.</summary>
public sealed record Account(string Id, string ServerUrl, string Username)
{
    public static Account Create(ServerUrl url, string username) => new(Guid.NewGuid().ToString("N"), url.Value, username);
}

public readonly record struct ServerUrl
{
    public string Value { get; }

    public ServerUrl(string value)
    {
        if (!Uri.TryCreate(value?.Trim().TrimEnd('/'), UriKind.Absolute, out var uri)
            || uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp
            || uri.UserInfo.Length > 0
            || ContainsLineBreak(value!))
        {
            throw new DomainException($"Invalid server URL: {value}");
        }

        Value = uri.GetLeftPart(UriPartial.Path).TrimEnd('/');
    }

    public static bool ContainsLineBreak(string value) => value.Contains('\n') || value.Contains('\r');
}
