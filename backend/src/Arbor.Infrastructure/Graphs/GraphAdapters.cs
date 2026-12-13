using System.ComponentModel;
using System.Diagnostics;
using System.Text.Json;
using Arbor.Application;
using Arbor.Domain;
using Arbor.Infrastructure.Git;
using Arbor.Infrastructure.Storage;

namespace Arbor.Infrastructure.Graphs;

/// <summary>
/// Runs graphify, which is installed by the user and never shipped with the app. A graph is
/// written to the folder given in GRAPHIFY_OUT, so the repository itself is only read.
/// </summary>
public sealed class GraphifyTool : IGraphTool
{
    public const string DefaultCommand = "graphify";
    public const string PageFile = "graph.html";

    private static readonly TimeSpan DetectTimeout = TimeSpan.FromSeconds(15);

    // With these gone the tool has no account to call a cloud model with, whatever it would choose on its own.
    private static readonly string[] CloudCredentials =
    [
        "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "DEEPSEEK_API_KEY", "MOONSHOT_API_KEY", "KIMI_API_KEY",
        "GRAPHIFY_API_KEY", "AZURE_OPENAI_API_KEY", "AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_DEPLOYMENT",
        "AWS_PROFILE", "AWS_REGION", "AWS_DEFAULT_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN",
    ];

    /// <summary>
    /// Where graphify may be when no command was given: the folders of the PATH first, then the
    /// places pip and pipx install programs for one user. An app started from the desktop often
    /// has a shorter PATH than a terminal, which is why the PATH alone is not enough.
    /// </summary>
    public static IReadOnlyList<string> Candidates(string? pathVariable, string home, string? appData, bool windows)
    {
        var separator = windows ? ';' : ':';
        var file = windows ? "graphify.exe" : DefaultCommand;
        var folders = (pathVariable ?? string.Empty).Split(separator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
        if (home.Length > 0)
        {
            folders.Add(Path.Join(home, ".local", "bin"));
            if (!windows)
            {
                folders.Add(Path.Join(home, ".local", "share", "pipx", "venvs", "graphifyy", "bin"));
            }
        }

        if (windows && !string.IsNullOrEmpty(appData))
        {
            folders.Add(Path.Join(appData, "Python", "Scripts"));
        }

        return folders.Select(folder => Path.Join(folder, file)).Distinct(StringComparer.Ordinal).ToList();
    }

    /// <summary>The program to run: the command of the settings as it is, or the first graphify found.</summary>
    private static string? Resolve(string? command) =>
        command ?? Candidates(
            Environment.GetEnvironmentVariable("PATH"),
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            OperatingSystem.IsWindows()).FirstOrDefault(File.Exists);

    private const string NotFound = "graphify is not on the PATH nor where pip and pipx install it (the .local/bin folder of your home).";

    private static string Required(string? command) => Resolve(command) ?? throw new OperationFailedException(NotFound);

    public async Task<GraphToolInfo> DetectAsync(string? command, CancellationToken ct)
    {
        var program = Resolve(command);
        if (program is null)
        {
            return new GraphToolInfo(false, DefaultCommand, null, NotFound);
        }

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(DetectTimeout);
        try
        {
            var (exitCode, stdout, stderr) = await RunAsync(program, ["--version"], Path.GetTempPath(), null, false, timeout.Token);
            var version = stdout.Trim().Split(' ', '\n').LastOrDefault(part => part.Length > 0 && char.IsDigit(part[0]));
            return exitCode == 0 && version is not null
                ? new GraphToolInfo(true, program, version.Trim(), null)
                : new GraphToolInfo(false, program, null, $"'{program} --version' did not answer with a version: {FirstLine(stderr, stdout)}");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return new GraphToolInfo(false, program, null, $"'{program} --version' did not answer in {DetectTimeout.TotalSeconds:0} seconds.");
        }
        catch (OperationFailedException error)
        {
            return new GraphToolInfo(false, program, null, error.Message);
        }
    }

    public async Task BuildAsync(string? command, string repository, string outputFolder, bool localOnly, CancellationToken ct)
    {
        Directory.CreateDirectory(outputFolder);
        // Extraction only: grouping and the page to look at are made when a graph is opened.
        var (exitCode, stdout, stderr) = await RunAsync(Required(command), ["update", repository, "--no-cluster"], outputFolder, outputFolder, localOnly, ct);
        if (exitCode != 0 || !File.Exists(Path.Join(outputFolder, "graph.json")))
        {
            throw new OperationFailedException(exitCode != 0 ? FirstLine(stderr, stdout) : "graphify finished without writing a graph.");
        }
    }

    public async Task<AffectedResult> AffectedAsync(string? command, string outputFolder, string name, CancellationToken ct)
    {
        // The direct dependants: one step away is what breaks, further is what might.
        var (exitCode, stdout, stderr) = await RunAsync(Required(command), ["affected", name, "--depth", "1", "--graph", Path.Join(outputFolder, "graph.json")], outputFolder, outputFolder, true, ct);
        return exitCode == 0 ? AffectedResult.Parse(stdout) : throw new OperationFailedException(FirstLine(stderr, stdout));
    }

    public async Task<string> RenderAsync(string? command, string repository, string outputFolder, bool localOnly, CancellationToken ct)
    {
        var graph = Path.Join(outputFolder, "graph.json");
        var page = Path.Join(outputFolder, PageFile);
        // Names for the groups would need a language model; the groups themselves do not.
        var (exitCode, stdout, stderr) = await RunAsync(Required(command), ["cluster-only", repository, "--graph", graph, "--no-label"], outputFolder, outputFolder, localOnly, ct);
        if (exitCode != 0 || !File.Exists(page))
        {
            throw new OperationFailedException(exitCode != 0 ? FirstLine(stderr, stdout) : "graphify finished without writing the page of the graph. Graphs with thousands of nodes have none.");
        }

        return page;
    }

    private static string FirstLine(params string[] outputs) =>
        outputs.SelectMany(output => output.Split('\n')).Select(line => line.Trim()).LastOrDefault(line => line.Length > 0) ?? "no message";

    private static async Task<(int ExitCode, string Stdout, string Stderr)> RunAsync(string program, string[] args, string cwd, string? outputFolder, bool localOnly, CancellationToken ct)
    {
        var startInfo = new ProcessStartInfo(program) { WorkingDirectory = cwd, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var arg in args)
        {
            startInfo.ArgumentList.Add(arg);
        }

        if (outputFolder is not null)
        {
            startInfo.Environment["GRAPHIFY_OUT"] = outputFolder;
        }

        if (localOnly)
        {
            foreach (var name in CloudCredentials)
            {
                startInfo.Environment.Remove(name);
            }
        }

        using var process = new Process { StartInfo = startInfo };
        try
        {
            process.Start();
        }
        catch (Exception error) when (error is Win32Exception or InvalidOperationException)
        {
            // The system's own message names the working folder, which only confuses: what matters is the program.
            throw new OperationFailedException(error is Win32Exception { NativeErrorCode: 2 } ? $"The program was not found: {program}" : $"Could not start {program}: {error.Message}");
        }

        using var registration = ct.Register(() =>
        {
            try
            {
                process.Kill(entireProcessTree: true);
            }
            catch (Exception error) when (error is InvalidOperationException or Win32Exception)
            {
                // Already gone.
            }
        });
        process.StandardInput.Close();
        var stdout = process.StandardOutput.ReadToEndAsync(CancellationToken.None);
        var stderr = process.StandardError.ReadToEndAsync(CancellationToken.None);
        await process.WaitForExitAsync(CancellationToken.None);
        ct.ThrowIfCancellationRequested();
        return (process.ExitCode, await stdout, await stderr);
    }
}

/// <summary>Keeps the graphs under the app's data folder, one folder for each repository of each workspace.</summary>
public sealed class FileGraphStore(AppDataLocation location) : IGraphStore
{
    private const string RecordFile = "arbor-graph.json";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private string WorkspaceFolder(string workspaceId)
    {
        // The id becomes a folder name: nothing in it may lead out of the graphs folder.
        if (workspaceId.Length == 0 || workspaceId.Any(character => !char.IsAsciiLetterOrDigit(character) && character is not ('-' or '_')))
        {
            throw new OperationFailedException("Workspace not found.");
        }

        return Path.Join(location.Directory, "graphs", workspaceId);
    }

    public string FolderFor(string workspaceId, string repository) => Path.Join(WorkspaceFolder(workspaceId), GraphRules.FolderName(repository));

    public string? PageFor(string workspaceId, string repository)
    {
        var folder = FolderFor(workspaceId, repository);
        var page = new FileInfo(Path.Join(folder, GraphifyTool.PageFile));
        var graph = new FileInfo(Path.Join(folder, "graph.json"));
        return page.Exists && graph.Exists && page.LastWriteTimeUtc >= graph.LastWriteTimeUtc ? page.FullName : null;
    }

    public async Task<GraphRecord?> ReadAsync(string workspaceId, string repository, CancellationToken ct)
    {
        var folder = FolderFor(workspaceId, repository);
        var file = Path.Join(folder, RecordFile);
        if (!File.Exists(file) || !File.Exists(Path.Join(folder, "graph.json")))
        {
            return null;
        }

        try
        {
            var record = JsonSerializer.Deserialize<GraphRecord>(await File.ReadAllTextAsync(file, ct), Json);
            return record?.Repository == repository ? record : null;
        }
        catch (Exception error) when (error is JsonException or IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    public async Task WriteAsync(string workspaceId, GraphRecord record, CancellationToken ct)
    {
        var folder = FolderFor(workspaceId, record.Repository);
        Directory.CreateDirectory(folder);
        await File.WriteAllTextAsync(Path.Join(folder, RecordFile), JsonSerializer.Serialize(record, Json), ct);
    }

    public Task ClearAsync(string workspaceId, CancellationToken ct)
    {
        var folder = WorkspaceFolder(workspaceId);
        if (Directory.Exists(folder))
        {
            Directory.Delete(folder, recursive: true);
        }

        return Task.CompletedTask;
    }
}

public sealed class GitHeadReader(GitCli git) : IHeadReader
{
    public async Task<string?> HeadAsync(string repository, CancellationToken ct)
    {
        try
        {
            var (exitCode, stdout, _) = await git.ExecuteAsync(repository, ["rev-parse", "--verify", "-q", "HEAD"], ct);
            return exitCode == 0 && stdout.Trim() is { Length: > 0 } head ? head : null;
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            return null;
        }
    }
}
