using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using Arbor.Application;

namespace Arbor.Infrastructure.Git;

public sealed class GitException(string message) : OperationFailedException(message);

/// <summary>Runs git without a shell. Background commands never prompt for credentials.</summary>
public sealed class GitCli
{
    private static readonly UTF8Encoding Utf8 = new(encoderShouldEmitUTF8Identifier: false);

    // Workspaces can hold thousands of repositories; this keeps process creation bounded.
    private static readonly SemaphoreSlim ProcessGate = new(Math.Max(8, Environment.ProcessorCount * 2));

    public async Task<string> RunAsync(string cwd, IEnumerable<string> args, CancellationToken ct, string? input = null) =>
        (await RunWithMessagesAsync(cwd, args, ct, input)).Stdout;

    /// <summary>Like RunAsync, but also returns stderr, where git prints progress and the server's messages.</summary>
    public async Task<(string Stdout, string Stderr)> RunWithMessagesAsync(string cwd, IEnumerable<string> args, CancellationToken ct, string? input = null)
    {
        var (exitCode, stdout, stderr) = await ExecuteAsync(cwd, args, ct, input);
        if (exitCode != 0)
        {
            throw new GitException(FirstNonEmpty(stderr.Trim(), stdout.Trim(), $"git exited with code {exitCode}"));
        }

        return (stdout, stderr);
    }

    public async Task<(int ExitCode, string Stdout, string Stderr)> ExecuteAsync(string cwd, IEnumerable<string> args, CancellationToken ct, string? input = null)
    {
        await ProcessGate.WaitAsync(ct);
        try
        {
            return await RunProcessAsync(cwd, args, ct, input);
        }
        finally
        {
            ProcessGate.Release();
        }
    }

    private static async Task<(int ExitCode, string Stdout, string Stderr)> RunProcessAsync(string cwd, IEnumerable<string> args, CancellationToken ct, string? input)
    {
        var startInfo = new ProcessStartInfo("git")
        {
            WorkingDirectory = cwd,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = Utf8,
            StandardOutputEncoding = Utf8,
            StandardErrorEncoding = Utf8,
            UseShellExecute = false
        };
        foreach (var arg in args)
        {
            startInfo.ArgumentList.Add(arg);
        }

        startInfo.Environment["LC_ALL"] = "C";
        startInfo.Environment["GIT_TERMINAL_PROMPT"] = "0";
        startInfo.Environment["GCM_INTERACTIVE"] = "never";

        // Background status checks must not fight an editor for the index lock.
        startInfo.Environment["GIT_OPTIONAL_LOCKS"] = "0";

        using var process = new Process { StartInfo = startInfo };
        try
        {
            process.Start();
        }
        catch (Win32Exception error)
        {
            throw new GitException($"Could not start git in '{cwd}': {error.Message}");
        }

        using var registration = ct.Register(() => TryKill(process));
        var stdout = process.StandardOutput.ReadToEndAsync(CancellationToken.None);
        var stderr = process.StandardError.ReadToEndAsync(CancellationToken.None);

        if (input is not null)
        {
            await process.StandardInput.WriteAsync(input);
        }

        process.StandardInput.Close();
        await process.WaitForExitAsync(CancellationToken.None);
        ct.ThrowIfCancellationRequested();

        return (process.ExitCode, await stdout, await stderr);
    }

    private static string FirstNonEmpty(params string[] values) => values.First(value => value.Length > 0);

    private static void TryKill(Process process)
    {
        try
        {
            process.Kill(entireProcessTree: true);
        }
        catch (InvalidOperationException)
        {
            // The process has already exited.
        }
    }
}
