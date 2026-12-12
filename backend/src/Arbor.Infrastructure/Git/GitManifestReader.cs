using Arbor.Application;
using Arbor.Domain;

namespace Arbor.Infrastructure.Git;

/// <summary>
/// Finds the project files among the tracked files of a repository, so dependencies restored on
/// disk (node_modules, obj) are never read, and parses them.
/// </summary>
public sealed class GitManifestReader(GitCli git) : IManifestReader
{
    // One file larger than this is not a project file worth reading.
    private const long MaxFileBytes = 2 * 1024 * 1024;

    private static readonly string[] Patterns = ["*.csproj", "*.fsproj", "*.vbproj", "package.json", "**/package.json"];

    public async Task<PackageManifest> ReadAsync(string repository, CancellationToken ct)
    {
        string listed;
        try
        {
            listed = await git.RunAsync(repository, ["ls-files", "-z", "--", .. Patterns], ct);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            // Not a repository any more, or git is missing: it takes no part in the map.
            return PackageManifest.Empty;
        }

        var manifests = new List<PackageManifest>();
        foreach (var relative in listed.Split('\0', StringSplitOptions.RemoveEmptyEntries).Distinct(StringComparer.Ordinal))
        {
            ct.ThrowIfCancellationRequested();
            var path = Path.GetFullPath(relative, repository);
            try
            {
                if (!File.Exists(path) || new FileInfo(path).Length > MaxFileBytes)
                {
                    continue;
                }

                var content = await File.ReadAllTextAsync(path, ct);
                manifests.Add(Path.GetFileName(path) == "package.json" ? ManifestParser.ParsePackageJson(content) : ManifestParser.ParseProject(Path.GetFileName(path), content));
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                // A file that cannot be read says nothing about the repository.
            }
        }

        return PackageManifest.Combine(manifests);
    }
}
