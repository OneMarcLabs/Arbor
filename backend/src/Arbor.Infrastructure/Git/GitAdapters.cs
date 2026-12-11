using Arbor.Application;
using Arbor.Domain;

namespace Arbor.Infrastructure.Git;

public sealed class GitRepositoryManager(GitCli git) : IRepositoryManager
{
    public async Task<string> ResolveRootAsync(string path, CancellationToken ct) =>
        (await git.RunAsync(path, ["rev-parse", "--show-toplevel"], ct)).Trim();

    public Task InitAsync(string path, CancellationToken ct) => git.RunAsync(path, ["init"], ct);

    public Task CloneAsync(string url, string path, CancellationToken ct) =>
        git.RunAsync(Directory.GetCurrentDirectory(), ["clone", "--", url, path], ct);
}

public sealed class GitHistoryReader(GitCli git) : IHistoryReader
{
    private static readonly string FormatArg = $"--format={GitParsers.LogFormat}";

    public async Task<IReadOnlyList<Commit>> LogAsync(string repo, int limit, CancellationToken ct) =>
        GitParsers.ParseLog(await git.RunAsync(repo, ["log", "--all", "--topo-order", $"--max-count={limit}", FormatArg], ct));

    public async Task<IReadOnlyList<Commit>> FileHistoryAsync(string repo, string path, int limit, CancellationToken ct) =>
        GitParsers.ParseLog(await git.RunAsync(repo, ["log", "--follow", $"--max-count={limit}", FormatArg, "--", path], ct));

    public Task<string> ShowCommitAsync(string repo, RefName hash, CancellationToken ct) =>
        git.RunAsync(repo, ["show", "--format=fuller", "--patch", "--stat", hash.Value], ct);

    public Task<string> CompareAsync(string repo, RefName from, RefName to, CancellationToken ct) =>
        git.RunAsync(repo, ["diff", $"{from}...{to}"], ct);

    public async Task<IReadOnlyList<BlameLine>> BlameAsync(string repo, string path, CancellationToken ct) =>
        GitParsers.ParseBlame(await git.RunAsync(repo, ["blame", "--line-porcelain", "--", path], ct));

    public async Task<IReadOnlyList<ReflogEntry>> ReflogAsync(string repo, int limit, CancellationToken ct)
    {
        var output = await git.RunAsync(repo, ["reflog", $"--max-count={limit}", "--format=%H%x1f%gd%x1f%gs"], ct);
        return output.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(line => line.Split('\x1f'))
            .Select(fields => new ReflogEntry(fields[0], fields[1], fields[2]))
            .ToList();
    }
}

public sealed class GitWorkingTree(GitCli git) : IWorkingTree
{
    public async Task<RepoStatus> StatusAsync(string repo, CancellationToken ct) =>
        GitParsers.ParseStatus(await git.RunAsync(repo, ["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"], ct));

    public Task<string> DiffAsync(string repo, string path, bool staged, CancellationToken ct) =>
        git.RunAsync(repo, staged ? ["diff", "--cached", "--", path] : ["diff", "--", path], ct);

    public async Task<string> DiffUntrackedAsync(string repo, string path, CancellationToken ct)
    {
        // `git diff --no-index` exits with 1 whenever the files differ.
        var (exitCode, stdout, stderr) = await git.ExecuteAsync(repo, ["diff", "--no-index", "--", "/dev/null", path], ct);
        return exitCode <= 1 ? stdout : throw new GitException(stderr.Trim());
    }

    public Task StageAsync(string repo, IReadOnlyList<string> paths, CancellationToken ct) =>
        git.RunAsync(repo, ["add", "--", .. paths], ct);

    public Task UnstageAsync(string repo, IReadOnlyList<string> paths, CancellationToken ct) =>
        git.RunAsync(repo, ["restore", "--staged", "--", .. paths], ct);

    public Task DiscardAsync(string repo, IReadOnlyList<string> paths, CancellationToken ct) =>
        git.RunAsync(repo, ["restore", "--", .. paths], ct);

    public Task DeleteUntrackedAsync(string repo, IReadOnlyList<string> paths, CancellationToken ct) =>
        git.RunAsync(repo, ["clean", "-f", "--", .. paths], ct);

    public Task ApplyPatchToIndexAsync(string repo, string patch, bool reverse, CancellationToken ct) =>
        git.RunAsync(repo, reverse ? ["apply", "--whitespace=nowarn", "--cached", "--reverse", "-"] : ["apply", "--whitespace=nowarn", "--cached", "-"], ct, patch);

    public Task CommitAsync(string repo, string message, bool amend, CancellationToken ct) =>
        git.RunAsync(repo, amend ? ["commit", "--file=-", "--amend"] : ["commit", "--file=-"], ct, message);
}

public sealed class RepositoryFiles : IRepositoryFiles
{
    public Task<string> ReadAsync(string repo, string path, CancellationToken ct) =>
        File.ReadAllTextAsync(InsideRepository(repo, path), ct);

    public Task WriteAsync(string repo, string path, string content, CancellationToken ct) =>
        File.WriteAllTextAsync(InsideRepository(repo, path), content, ct);

    private static string InsideRepository(string repo, string path)
    {
        var root = Path.GetFullPath(repo);
        var target = Path.GetFullPath(path, root);
        if (!target.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.Ordinal))
        {
            throw new DomainException($"Path is outside the repository: {path}");
        }

        return target;
    }
}

public sealed class GitConflictResolver(GitCli git) : IConflictResolver
{
    public async Task<OperationKind?> CurrentOperationAsync(string repo, CancellationToken ct)
    {
        string[] names = ["rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD"];
        var output = await git.RunAsync(repo, ["rev-parse", .. names.SelectMany(name => new[] { "--git-path", name })], ct);
        var paths = output.Split('\n', StringSplitOptions.RemoveEmptyEntries);
        // Git answers with a path relative to the repository, or an absolute one inside a linked worktree.
        bool Present(int index) => Path.Exists(Path.GetFullPath(paths[index], repo));

        if (Present(0) || Present(1)) return OperationKind.Rebase;
        if (Present(2)) return OperationKind.Merge;
        if (Present(3)) return OperationKind.CherryPick;
        if (Present(4)) return OperationKind.Revert;
        return null;
    }

    public Task ContinueAsync(string repo, OperationKind operation, CancellationToken ct) =>
        git.RunAsync(repo, ["-c", "core.editor=true", Verb(operation), "--continue"], ct);

    public Task AbortAsync(string repo, OperationKind operation, CancellationToken ct) =>
        git.RunAsync(repo, [Verb(operation), "--abort"], ct);

    public async Task<string> ReadSideAsync(string repo, string path, ConflictSide side, CancellationToken ct)
    {
        // A side is absent when the file was added or deleted on only one branch.
        var (exitCode, stdout, _) = await git.ExecuteAsync(repo, ["show", $":{(side == ConflictSide.Ours ? 2 : 3)}:{path}"], ct);
        return exitCode == 0 ? stdout : string.Empty;
    }

    public Task ResolveWithAsync(string repo, string path, ConflictSide side, CancellationToken ct) =>
        git.RunAsync(repo, ["checkout", side == ConflictSide.Ours ? "--ours" : "--theirs", "--", path], ct);

    private static string Verb(OperationKind operation) => operation switch
    {
        OperationKind.Merge => "merge",
        OperationKind.Rebase => "rebase",
        OperationKind.CherryPick => "cherry-pick",
        OperationKind.Revert => "revert",
        _ => throw new ArgumentOutOfRangeException(nameof(operation))
    };
}

public sealed class GitBranchManager(GitCli git) : IBranchManager
{
    public async Task<IReadOnlyList<Branch>> ListAsync(string repo, CancellationToken ct)
    {
        var output = await git.RunAsync(repo, ["for-each-ref", "--format=%(refname)%1f%(refname:short)%1f%(objectname)%1f%(upstream:short)%1f%(HEAD)", "refs/heads", "refs/remotes"], ct);
        return output.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(line => line.Split('\x1f'))
            .Where(fields => !fields[0].EndsWith("/HEAD", StringComparison.Ordinal))
            .Select(fields => new Branch(fields[1], fields[0], fields[2], fields[3].Length > 0 ? fields[3] : null, fields[0].StartsWith("refs/remotes/", StringComparison.Ordinal), fields[4] == "*"))
            .ToList();
    }

    public Task SwitchAsync(string repo, RefName name, CancellationToken ct) => git.RunAsync(repo, ["switch", "--no-guess", name.Value], ct);
    public Task DetachAsync(string repo, RefName target, CancellationToken ct) => git.RunAsync(repo, ["switch", "--detach", target.Value], ct);

    public Task CreateAsync(string repo, RefName name, RefName start, bool switchTo, CancellationToken ct) =>
        git.RunAsync(repo, switchTo ? ["switch", "-c", name.Value, start.Value] : ["branch", name.Value, start.Value], ct);

    public Task DeleteAsync(string repo, RefName name, bool force, CancellationToken ct) => git.RunAsync(repo, ["branch", force ? "-D" : "-d", name.Value], ct);
    public Task RenameAsync(string repo, RefName from, RefName to, CancellationToken ct) => git.RunAsync(repo, ["branch", "-m", from.Value, to.Value], ct);
}

public sealed class GitTagManager(GitCli git) : ITagManager
{
    public async Task<IReadOnlyList<Tag>> ListAsync(string repo, CancellationToken ct)
    {
        var output = await git.RunAsync(repo, ["for-each-ref", "--format=%(refname:short)%1f%(objectname)%1f%(*objectname)", "refs/tags"], ct);
        return output.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(line => line.Split('\x1f'))
            .Select(fields => new Tag(fields[0], fields[2].Length > 0 ? fields[2] : fields[1]))
            .ToList();
    }

    public Task CreateAsync(string repo, RefName name, RefName target, string? message, CancellationToken ct) =>
        git.RunAsync(repo, string.IsNullOrEmpty(message) ? ["tag", name.Value, target.Value] : ["tag", "-a", "-m", message, name.Value, target.Value], ct);

    public Task DeleteAsync(string repo, RefName name, CancellationToken ct) => git.RunAsync(repo, ["tag", "-d", name.Value], ct);
}

public sealed class GitHistoryRewriter(GitCli git) : IHistoryRewriter
{
    public Task MergeAsync(string repo, RefName name, bool noFastForward, CancellationToken ct) =>
        git.RunAsync(repo, noFastForward ? ["merge", "--no-ff", "--no-edit", name.Value] : ["merge", "--no-edit", name.Value], ct);

    public Task RebaseAsync(string repo, RefName onto, CancellationToken ct) => git.RunAsync(repo, ["rebase", onto.Value], ct);
    public Task CherryPickAsync(string repo, RefName hash, CancellationToken ct) => git.RunAsync(repo, ["cherry-pick", hash.Value], ct);
    public Task RevertAsync(string repo, RefName hash, CancellationToken ct) => git.RunAsync(repo, ["revert", "--no-edit", hash.Value], ct);

    public Task ResetAsync(string repo, RefName target, ResetMode mode, CancellationToken ct) =>
        git.RunAsync(repo, ["reset", $"--{mode.ToString().ToLowerInvariant()}", target.Value], ct);
}

public sealed class GitRemoteManager(GitCli git) : IRemoteManager
{
    public async Task<IReadOnlyList<Remote>> ListAsync(string repo, CancellationToken ct)
    {
        var names = (await git.RunAsync(repo, ["remote"], ct)).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        var remotes = names.Select(async name => new Remote(name, (await git.RunAsync(repo, ["remote", "get-url", name], ct)).Trim()));
        return await Task.WhenAll(remotes);
    }

    public Task AddAsync(string repo, RefName name, string url, CancellationToken ct) => git.RunAsync(repo, ["remote", "add", "--", name.Value, url], ct);
    public Task RemoveAsync(string repo, RefName name, CancellationToken ct) => git.RunAsync(repo, ["remote", "remove", name.Value], ct);

    public Task FetchAllAsync(string repo, bool prune, CancellationToken ct) =>
        git.RunAsync(repo, prune ? ["fetch", "--all", "--prune"] : ["fetch", "--all"], ct);

    public Task PullAsync(string repo, PullMode mode, CancellationToken ct) => git.RunAsync(repo, ["pull", mode switch
    {
        PullMode.FastForwardOnly => "--ff-only",
        PullMode.Rebase => "--rebase",
        PullMode.Merge => "--no-rebase",
        _ => throw new ArgumentOutOfRangeException(nameof(mode))
    }], ct);

    public async Task<string> PushAsync(string repo, RefName remote, RefName branch, bool forceWithLease, bool setUpstream, CancellationToken ct)
    {
        var args = new List<string> { "push" };
        if (forceWithLease) args.Add("--force-with-lease");
        if (setUpstream) args.Add("--set-upstream");
        args.Add(remote.Value);
        args.Add(branch.Value);
        // The server's messages, merge request links included, arrive on stderr.
        var (_, stderr) = await git.RunWithMessagesAsync(repo, args, ct);
        return stderr;
    }
}

public sealed class GitStashManager(GitCli git) : IStashManager
{
    public async Task<IReadOnlyList<Stash>> ListAsync(string repo, CancellationToken ct)
    {
        var output = await git.RunAsync(repo, ["stash", "list", "--format=%gd%x1f%H%x1f%gs"], ct);
        return output.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(line => line.Split('\x1f'))
            .Select(fields => new Stash(fields[0], fields[1], fields[2]))
            .ToList();
    }

    public Task PushAsync(string repo, string message, bool includeUntracked, CancellationToken ct)
    {
        var args = new List<string> { "stash", "push" };
        if (includeUntracked) args.Add("--include-untracked");
        if (message.Length > 0) args.AddRange(["-m", message]);
        return git.RunAsync(repo, args, ct);
    }

    public Task ApplyAsync(string repo, RefName stash, CancellationToken ct) => git.RunAsync(repo, ["stash", "apply", stash.Value], ct);
    public Task PopAsync(string repo, RefName stash, CancellationToken ct) => git.RunAsync(repo, ["stash", "pop", stash.Value], ct);
    public Task DropAsync(string repo, RefName stash, CancellationToken ct) => git.RunAsync(repo, ["stash", "drop", stash.Value], ct);
}

public sealed class GitWorktreeManager(GitCli git) : IWorktreeManager
{
    public async Task<IReadOnlyList<Worktree>> ListAsync(string repo, CancellationToken ct) =>
        GitParsers.ParseWorktrees(await git.RunAsync(repo, ["worktree", "list", "--porcelain"], ct));

    public Task AddAsync(string repo, string path, RefName branch, CancellationToken ct) => git.RunAsync(repo, ["worktree", "add", "--", path, branch.Value], ct);
    public Task RemoveAsync(string repo, string path, CancellationToken ct) => git.RunAsync(repo, ["worktree", "remove", "--", path], ct);
}

public sealed class GitSubmoduleManager(GitCli git) : ISubmoduleManager
{
    public async Task<IReadOnlyList<Submodule>> ListAsync(string repo, CancellationToken ct) =>
        GitParsers.ParseSubmodules(await git.RunAsync(repo, ["submodule", "status"], ct));

    public Task UpdateAllAsync(string repo, CancellationToken ct) => git.RunAsync(repo, ["submodule", "update", "--init", "--recursive"], ct);
}
