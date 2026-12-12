using System.Text.Json;
using System.Xml;
using System.Xml.Linq;

namespace Arbor.Domain;

/// <summary>A package a repository publishes or uses. NuGet names ignore case; npm names do not.</summary>
public sealed record PackageName(string Ecosystem, string Name)
{
    public const string NuGet = "nuget";
    public const string Npm = "npm";

    /// <summary>What two spellings of the same package share.</summary>
    public string Key => Ecosystem == NuGet ? $"{Ecosystem}:{Name.ToLowerInvariant()}" : $"{Ecosystem}:{Name}";
}

/// <summary>What the project files of a repository say: the packages built there and the ones it needs.</summary>
public sealed record PackageManifest(IReadOnlyList<PackageName> Provides, IReadOnlyList<PackageName> References)
{
    public static readonly PackageManifest Empty = new([], []);

    public static PackageManifest Combine(IEnumerable<PackageManifest> manifests)
    {
        var all = manifests.ToList();
        return new PackageManifest(all.SelectMany(manifest => manifest.Provides).ToList(), all.SelectMany(manifest => manifest.References).ToList());
    }
}

public static class ManifestParser
{
    /// <summary>
    /// Reads a .NET project file. The package it builds is named by PackageId, then AssemblyName,
    /// then the file itself, which is how the SDK names it. A file that is not XML says nothing.
    /// </summary>
    public static PackageManifest ParseProject(string fileName, string content)
    {
        XDocument document;
        try
        {
            document = XDocument.Parse(content);
        }
        catch (XmlException)
        {
            return PackageManifest.Empty;
        }

        var elements = document.Descendants().ToList();
        string? Value(string name) => elements.FirstOrDefault(element => element.Name.LocalName == name)?.Value.Trim() is { Length: > 0 } value && !value.Contains("$(", StringComparison.Ordinal) ? value : null;
        var provided = Value("PackageId") ?? Value("AssemblyName") ?? Path.GetFileNameWithoutExtension(fileName);
        var references = elements
            .Where(element => element.Name.LocalName == "PackageReference")
            .Select(element => element.Attribute("Include")?.Value.Trim())
            .Where(name => !string.IsNullOrEmpty(name))
            .Select(name => new PackageName(PackageName.NuGet, name!))
            .ToList();
        return new PackageManifest([new PackageName(PackageName.NuGet, provided)], references);
    }

    /// <summary>Reads a package.json: its name and every kind of dependency. Invalid JSON says nothing.</summary>
    public static PackageManifest ParsePackageJson(string content)
    {
        try
        {
            using var document = JsonDocument.Parse(content, new JsonDocumentOptions { AllowTrailingCommas = true, CommentHandling = JsonCommentHandling.Skip });
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return PackageManifest.Empty;
            }

            var provides = root.TryGetProperty("name", out var name) && name.ValueKind == JsonValueKind.String && name.GetString() is { Length: > 0 } text
                ? new List<PackageName> { new(PackageName.Npm, text) }
                : [];
            var references = new[] { "dependencies", "devDependencies", "peerDependencies", "optionalDependencies" }
                .Where(section => root.TryGetProperty(section, out var value) && value.ValueKind == JsonValueKind.Object)
                .SelectMany(section => root.GetProperty(section).EnumerateObject().Select(property => new PackageName(PackageName.Npm, property.Name)))
                .ToList();
            return new PackageManifest(provides, references);
        }
        catch (JsonException)
        {
            return PackageManifest.Empty;
        }
    }
}

/// <summary>Another repository, and the packages that tie it to this one.</summary>
public sealed record RepositoryLink(string Repository, IReadOnlyList<string> Packages);

/// <summary>The repositories one repository needs, and the ones that need it.</summary>
public sealed record RepositoryDependencies(string Repository, IReadOnlyList<RepositoryLink> DependsOn, IReadOnlyList<RepositoryLink> UsedBy);

/// <summary>
/// How the repositories of a workspace depend on each other through the packages they publish.
/// Related holds only the repositories with at least one link.
/// </summary>
public sealed record DependencyMap(int Repositories, int Links, IReadOnlyList<RepositoryDependencies> Related)
{
    public static DependencyMap Build(IReadOnlyList<(string Repository, PackageManifest Manifest)> repositories)
    {
        var providers = repositories
            .SelectMany(item => item.Manifest.Provides.Select(package => (package.Key, item.Repository)))
            .Distinct()
            .ToLookup(pair => pair.Key, pair => pair.Repository, StringComparer.Ordinal);

        // user -> provider -> the packages between them
        var uses = new Dictionary<string, Dictionary<string, SortedSet<string>>>(StringComparer.Ordinal);
        foreach (var (repository, manifest) in repositories)
        {
            foreach (var package in manifest.References)
            {
                foreach (var provider in providers[package.Key].Where(provider => provider != repository))
                {
                    if (!uses.TryGetValue(repository, out var needed))
                    {
                        uses[repository] = needed = new Dictionary<string, SortedSet<string>>(StringComparer.Ordinal);
                    }

                    if (!needed.TryGetValue(provider, out var packages))
                    {
                        needed[provider] = packages = new SortedSet<string>(StringComparer.Ordinal);
                    }

                    packages.Add(package.Name);
                }
            }
        }

        var usedBy = uses
            .SelectMany(user => user.Value.Select(provider => (Provider: provider.Key, User: user.Key, Packages: provider.Value)))
            .ToLookup(link => link.Provider, StringComparer.Ordinal);
        static IReadOnlyList<RepositoryLink> Sorted(IEnumerable<RepositoryLink> links) => links.OrderBy(link => link.Repository, StringComparer.Ordinal).ToList();

        var related = repositories
            .Select(item => item.Repository)
            .Distinct(StringComparer.Ordinal)
            .Select(repository => new RepositoryDependencies(
                repository,
                Sorted(uses.TryGetValue(repository, out var needed) ? needed.Select(link => new RepositoryLink(link.Key, link.Value.ToList())) : []),
                Sorted(usedBy[repository].Select(link => new RepositoryLink(link.User, link.Packages.ToList())))))
            .Where(item => item.DependsOn.Count > 0 || item.UsedBy.Count > 0)
            .ToList();
        return new DependencyMap(repositories.Select(item => item.Repository).Distinct(StringComparer.Ordinal).Count(), uses.Sum(user => user.Value.Count), related);
    }
}
