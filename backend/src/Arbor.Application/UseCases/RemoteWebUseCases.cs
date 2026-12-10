using Arbor.Domain;

namespace Arbor.Application.UseCases;

public sealed record GetRepositoryWebUrl(string Repo);
public sealed class GetRepositoryWebUrlUseCase(IRemoteManager remotes) : IUseCase<GetRepositoryWebUrl, string>
{
    public Task<string> ExecuteAsync(GetRepositoryWebUrl i, CancellationToken ct) => ProjectWebUrl.ResolveAsync(remotes, i.Repo, null, ct);
}

/// <summary>The page that creates a merge request from a branch, built from the remote's address.</summary>
public sealed record GetMergeRequestUrl(string Repo, string Branch, string? Remote = null);
public sealed class GetMergeRequestUrlUseCase(IRemoteManager remotes) : IUseCase<GetMergeRequestUrl, string>
{
    public async Task<string> ExecuteAsync(GetMergeRequestUrl i, CancellationToken ct) =>
        MergeRequestLink.NewFor(await ProjectWebUrl.ResolveAsync(remotes, i.Repo, i.Remote, ct), i.Branch);
}

internal static class ProjectWebUrl
{
    private const string PreferredRemote = "origin";

    public static async Task<string> ResolveAsync(IRemoteManager remotes, string repo, string? remoteName, CancellationToken ct)
    {
        var list = await remotes.ListAsync(repo, ct);
        var remote = list.FirstOrDefault(item => item.Name == (remoteName ?? PreferredRemote)) ?? list.FirstOrDefault()
            ?? throw new DomainException("This repository has no remotes.");

        return RemoteWebUrl.From(remote.Url)
            ?? throw new DomainException($"Remote '{remote.Name}' does not point to a web server.");
    }
}
