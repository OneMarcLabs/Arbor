using System.ComponentModel;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Arbor.Application;
using Arbor.Domain;
using Arbor.Infrastructure.Git;

namespace Arbor.Infrastructure.System;

public sealed class FileSystemRepositoryScanner : IRepositoryScanner
{
    private static readonly HashSet<string> IgnoredDirectories = new(StringComparer.Ordinal) { "node_modules", "bin", "obj", "target", "dist", "build", "out" };

    public Task<IReadOnlyList<FoundRepository>> FindRepositoriesAsync(string root, int maxDepth, CancellationToken ct) =>
        Task.Run<IReadOnlyList<FoundRepository>>(() =>
        {
            if (!Directory.Exists(root))
            {
                throw new OperationFailedException($"Folder not found: {root}");
            }

            var found = new List<FoundRepository>();
            Walk(new DirectoryInfo(root), maxDepth, found, ct);
            found.Sort((a, b) => StringComparer.Ordinal.Compare(a.Path, b.Path));
            return found;
        }, ct);

    private static void Walk(DirectoryInfo directory, int depth, List<FoundRepository> found, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        if (Path.Exists(Path.Join(directory.FullName, ".git")))
        {
            found.Add(new FoundRepository(directory.FullName, Submodule: false));
            AddSubmodules(directory.FullName, found, ct);
            return;
        }

        if (depth == 0)
        {
            return;
        }

        try
        {
            foreach (var child in directory.EnumerateDirectories())
            {
                var skip = child.Name.StartsWith('.') || IgnoredDirectories.Contains(child.Name) || child.LinkTarget is not null;
                if (!skip)
                {
                    Walk(child, depth - 1, found, ct);
                }
            }
        }
        catch (Exception error) when (error is UnauthorizedAccessException or IOException)
        {
            // Unreadable folders are not repositories we can manage.
        }
    }

    /// <summary>
    /// Adds the initialised submodules declared in the repository's .gitmodules, recursively.
    /// A submodule has a .git file pointing into the parent's .git/modules, and is its own repository.
    /// Only declared submodules are followed, so other nested clones are still left out.
    /// </summary>
    private static void AddSubmodules(string repository, List<FoundRepository> found, CancellationToken ct)
    {
        string[] lines;
        try
        {
            var file = Path.Join(repository, ".gitmodules");
            if (!File.Exists(file))
            {
                return;
            }

            lines = File.ReadAllLines(file);
        }
        catch (Exception error) when (error is UnauthorizedAccessException or IOException)
        {
            return;
        }

        foreach (var relative in ParseGitmodulePaths(lines))
        {
            ct.ThrowIfCancellationRequested();
            var path = Path.GetFullPath(Path.Join(repository, relative.Replace('/', Path.DirectorySeparatorChar)));
            var insideRepository = path.StartsWith(repository.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, StringComparison.Ordinal);
            if (insideRepository && !found.Exists(known => known.Path == path) && Path.Exists(Path.Join(path, ".git")))
            {
                found.Add(new FoundRepository(path, Submodule: true));
                AddSubmodules(path, found, ct);
            }
        }
    }

    /// <summary>Reads the <c>path = ...</c> values of a .gitmodules file.</summary>
    public static IReadOnlyList<string> ParseGitmodulePaths(IEnumerable<string> lines) =>
        lines
            .Select(line => line.Trim())
            .Where(line => !line.StartsWith('#') && !line.StartsWith(';'))
            .Select(line => line.Split('=', 2))
            .Where(parts => parts.Length == 2 && parts[0].Trim().Equals("path", StringComparison.OrdinalIgnoreCase))
            .Select(parts => parts[1].Trim().Trim('"'))
            .Where(path => path.Length > 0)
            .ToList();
}

public sealed class VsCodeLauncher : IEditorLauncher
{
    public async Task OpenAsync(string path, CancellationToken ct)
    {
        if (!Path.IsPathFullyQualified(path) || !Directory.Exists(path))
        {
            throw new OperationFailedException($"Folder not found: {path}");
        }

        var startInfo = EditorCommand(OperatingSystem.IsWindows(), path);
        try
        {
            using var process = Process.Start(startInfo)!;
            await process.WaitForExitAsync(ct);
            if (process.ExitCode != 0)
            {
                throw new OperationFailedException($"VS Code exited with code {process.ExitCode}.");
            }
        }
        catch (Win32Exception)
        {
            throw new OperationFailedException("The 'code' command was not found. Install VS Code or add it to PATH.");
        }
    }

    /// <summary>On Windows "code" is a .cmd script, which only cmd.exe can run.</summary>
    public static ProcessStartInfo EditorCommand(bool windows, string path)
    {
        var startInfo = new ProcessStartInfo(windows ? "cmd.exe" : "code") { UseShellExecute = false, CreateNoWindow = true };
        if (windows)
        {
            startInfo.ArgumentList.Add("/d");
            startInfo.ArgumentList.Add("/c");
            startInfo.ArgumentList.Add("code");
        }

        startInfo.ArgumentList.Add(path);
        return startInfo;
    }
}

/// <summary>Stores secrets through git's credential system, which delegates to Git Credential Manager.</summary>
public sealed class GitCredentialStore(GitCli git, string workingDirectory) : ICredentialStore
{
    public Task StoreAsync(ServerUrl server, string username, string secret, CancellationToken ct) =>
        git.RunAsync(workingDirectory, ["credential", "approve"], ct, Describe(server, username) + $"password={secret}\n\n");

    public Task EraseAsync(ServerUrl server, string username, CancellationToken ct) =>
        git.RunAsync(workingDirectory, ["credential", "reject"], ct, Describe(server, username) + "\n");

    private static string Describe(ServerUrl server, string username) => $"url={server.Value}\nusername={username}\n";
}

public sealed class GitLabTokenVerifier(HttpClient http) : ITokenVerifier, IDisposable
{
    public void Dispose() => http.Dispose();

    public async Task<string> VerifyAsync(ServerUrl server, string token, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"{server.Value}/api/v4/user");
        request.Headers.Add("PRIVATE-TOKEN", token);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));

        HttpResponseMessage response;
        try
        {
            response = await http.SendAsync(request, ct);
        }
        catch (HttpRequestException error)
        {
            throw new OperationFailedException($"Could not reach {server.Value}: {error.Message}");
        }

        using (response)
        {
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            {
                throw new OperationFailedException("The server rejected the token. It needs the read_api and write_repository scopes and must not be expired.");
            }

            if (!response.IsSuccessStatusCode)
            {
                throw new OperationFailedException($"The server answered {(int)response.StatusCode}. Check that this is a GitLab URL.");
            }

            try
            {
                using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
                return body.RootElement.GetProperty("username").GetString()
                    ?? throw new OperationFailedException("The server did not return a username.");
            }
            catch (Exception error) when (error is JsonException or KeyNotFoundException or InvalidOperationException)
            {
                throw new OperationFailedException("The server's answer does not look like GitLab. Check the URL.");
            }
        }
    }
}
