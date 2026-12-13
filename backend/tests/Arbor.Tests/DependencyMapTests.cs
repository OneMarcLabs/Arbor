using Arbor.Application;
using Arbor.Application.UseCases;
using Arbor.Domain;
using Arbor.Infrastructure.Git;
using Arbor.Infrastructure.Storage;

namespace Arbor.Tests;

public sealed class DependencyMapTests : IDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private readonly string _root = Directory.CreateTempSubdirectory("arbor-deps-").FullName;

    public void Dispose()
    {
        try
        {
            Directory.Delete(_root, recursive: true);
        }
        catch (IOException)
        {
            // Left to the system's cleanup of temporary files.
        }
    }

    private static PackageName NuGet(string name) => new(PackageName.NuGet, name);
    private static PackageName Npm(string name) => new(PackageName.Npm, name);

    [Fact]
    public void AProjectIsNamedByItsPackageIdThenItsAssemblyThenItsFile()
    {
        const string references = """<ItemGroup><PackageReference Include="Core.Domain" Version="1.0.0" /><PackageReference Include=" Serilog " /><ProjectReference Include="..\Other\Other.csproj" /></ItemGroup>""";
        var byFile = ManifestParser.ParseProject("Billing.Domain.csproj", $"<Project Sdk=\"Microsoft.NET.Sdk\">{references}</Project>");
        Assert.Equal([NuGet("Billing.Domain")], byFile.Provides);
        Assert.Equal([NuGet("Core.Domain"), NuGet("Serilog")], byFile.References);

        var byAssembly = ManifestParser.ParseProject("App.csproj", "<Project><PropertyGroup><AssemblyName>Billing.Api</AssemblyName></PropertyGroup></Project>");
        Assert.Equal([NuGet("Billing.Api")], byAssembly.Provides);

        var byId = ManifestParser.ParseProject("App.csproj", "<Project><PropertyGroup><AssemblyName>Billing.Api</AssemblyName><PackageId>Acme.Billing</PackageId></PropertyGroup></Project>");
        Assert.Equal([NuGet("Acme.Billing")], byId.Provides);
    }

    [Fact]
    public void AProjectNameMadeOfAPropertyFallsBackToTheFileAndOldProjectsAreRead()
    {
        var computed = ManifestParser.ParseProject("Tools.csproj", "<Project><PropertyGroup><PackageId>$(Company).Tools</PackageId></PropertyGroup></Project>");
        Assert.Equal([NuGet("Tools")], computed.Provides);

        var old = ManifestParser.ParseProject("Legacy.csproj", """<Project xmlns="http://schemas.microsoft.com/developer/msbuild/2003"><ItemGroup><PackageReference Include="Core.Domain" /></ItemGroup></Project>""");
        Assert.Equal([NuGet("Core.Domain")], old.References);

        Assert.Same(PackageManifest.Empty, ManifestParser.ParseProject("Broken.csproj", "<Project>"));
    }

    [Fact]
    public void APackageJsonGivesItsNameAndEveryKindOfDependency()
    {
        var manifest = ManifestParser.ParsePackageJson("""
            { "name": "@acme/shell", "dependencies": { "@acme/ui": "^1.0.0" }, "devDependencies": { "vitest": "1" },
              "peerDependencies": { "@acme/core": "*" }, "optionalDependencies": { "fsevents": "2" } }
            """);
        Assert.Equal([Npm("@acme/shell")], manifest.Provides);
        Assert.Equal([Npm("@acme/ui"), Npm("vitest"), Npm("@acme/core"), Npm("fsevents")], manifest.References);

        Assert.Empty(ManifestParser.ParsePackageJson("""{ "private": true }""").Provides);
        Assert.Same(PackageManifest.Empty, ManifestParser.ParsePackageJson("not json"));
        Assert.Same(PackageManifest.Empty, ManifestParser.ParsePackageJson("[]"));
    }

    [Fact]
    public void TheMapLinksARepositoryToTheOnesThatPublishWhatItUses()
    {
        var map = DependencyMap.Build(
        [
            ("/r/core", new PackageManifest([NuGet("Core.Domain"), NuGet("Core.Application")], [NuGet("Serilog")])),
            ("/r/billing", new PackageManifest([NuGet("Billing.Domain")], [NuGet("core.domain"), NuGet("Core.Application"), NuGet("Billing.Domain")])),
            ("/r/web", new PackageManifest([Npm("@acme/web")], [Npm("@acme/ui"), Npm("Core.Domain")])),
            ("/r/ui", new PackageManifest([Npm("@acme/ui")], [])),
            ("/r/alone", new PackageManifest([NuGet("Alone")], [NuGet("Newtonsoft.Json")])),
        ]);

        Assert.Equal(5, map.Repositories);
        Assert.Equal(2, map.Links);
        Assert.Equal(["/r/core", "/r/billing", "/r/web", "/r/ui"], map.Related.Select(item => item.Repository));

        var billing = map.Related.Single(item => item.Repository == "/r/billing");
        // NuGet names ignore case, a repository does not depend on itself, and both packages are named.
        var link = Assert.Single(billing.DependsOn);
        Assert.Equal("/r/core", link.Repository);
        Assert.Equal(["Core.Application", "core.domain"], link.Packages);
        Assert.Empty(billing.UsedBy);

        Assert.Equal("/r/billing", Assert.Single(map.Related.Single(item => item.Repository == "/r/core").UsedBy).Repository);
        // An npm dependency is not satisfied by a NuGet package of the same name.
        Assert.Equal("/r/ui", Assert.Single(map.Related.Single(item => item.Repository == "/r/web").DependsOn).Repository);
    }

    [Fact]
    public async Task ReadsTheTrackedProjectFilesOfAWorkspaceAndIgnoresRestoredDependencies()
    {
        var core = await Repository("core", ("src/Core.Domain/Core.Domain.csproj", "<Project Sdk=\"Microsoft.NET.Sdk\" />"));
        var api = await Repository(
            "api",
            ("Api.csproj", """<Project><ItemGroup><PackageReference Include="Core.Domain" Version="1.2.3" /></ItemGroup></Project>"""),
            ("web/package.json", """{ "name": "@acme/api-client", "dependencies": { "@acme/ui": "1" } }"""));
        var ui = await Repository("ui", ("package.json", """{ "name": "@acme/ui" }"""));
        // Present on disk but not tracked: a copy of the UI package restored into the API must not count as its own.
        Directory.CreateDirectory(Path.Join(api, "web", "node_modules", "@acme", "ui"));
        await File.WriteAllTextAsync(Path.Join(api, "web", "node_modules", "@acme", "ui", "package.json"), """{ "name": "@acme/ui" }""", Ct);
        var gone = Path.Join(_root, "gone");

        var store = new JsonWorkspaceStore(new AppDataLocation(Path.Join(_root, "data")));
        var workspace = Workspace.Create("Platform");
        await store.UpdateAsync(_ => [workspace.AddRepositories(workspace.Groups[0].Id, [core, api, ui, gone])], Ct);

        var map = await new GetWorkspaceDependenciesUseCase(store, new GitManifestReader(new GitCli())).ExecuteAsync(new GetWorkspaceDependencies(workspace.Id), Ct);

        Assert.Equal(4, map.Repositories);
        Assert.Equal(2, map.Links);
        var needs = map.Related.Single(item => item.Repository == api).DependsOn;
        Assert.Equal([core, ui], needs.Select(link => link.Repository));
        Assert.Equal(["Core.Domain"], needs[0].Packages);
        Assert.Empty(map.Related.Single(item => item.Repository == ui).DependsOn);
        Assert.DoesNotContain(map.Related, item => item.Repository == gone);
    }

    [Fact]
    public async Task AnUnknownWorkspaceIsRefused()
    {
        var store = new JsonWorkspaceStore(new AppDataLocation(Path.Join(_root, "data")));
        await Assert.ThrowsAsync<OperationFailedException>(() => new GetWorkspaceDependenciesUseCase(store, new GitManifestReader(new GitCli())).ExecuteAsync(new GetWorkspaceDependencies("missing"), Ct));
    }

    private async Task<string> Repository(string name, params (string Path, string Content)[] files)
    {
        var path = Path.Join(_root, name);
        Directory.CreateDirectory(path);
        var git = new GitCli();
        await git.RunAsync(path, ["init", "-q", "--initial-branch=main"], Ct);
        foreach (var (relative, content) in files)
        {
            var file = Path.Join(path, relative);
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            await File.WriteAllTextAsync(file, content, Ct);
        }

        await git.RunAsync(path, ["add", "."], Ct);
        return path;
    }
}
