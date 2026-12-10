using System.Globalization;
using System.Text.RegularExpressions;
using Arbor.Domain;

namespace Arbor.Infrastructure.Git;

public static partial class GitParsers
{
    public const string LogFormat = "%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1e";

    public static IReadOnlyList<Commit> ParseLog(string output) =>
        output.Split('\x1e')
            .Select(record => record.TrimStart('\n'))
            .Where(record => record.Length > 0)
            .Select(record =>
            {
                var fields = record.Split('\x1f');
                return new Commit(
                    fields[0],
                    SplitNonEmpty(fields[1], " "),
                    fields[2],
                    fields[3],
                    long.Parse(fields[4], CultureInfo.InvariantCulture),
                    SplitNonEmpty(fields[5], ", "),
                    fields[6]);
            })
            .ToList();

    /// <summary>Parses the output of <c>git status --porcelain=v2 --branch -z</c>.</summary>
    public static RepoStatus ParseStatus(string output)
    {
        string? head = null, oid = null, upstream = null;
        int ahead = 0, behind = 0;
        var entries = new List<StatusEntry>();
        var records = output.Split('\0');

        for (var i = 0; i < records.Length; i++)
        {
            var record = records[i];
            if (record.Length == 0)
            {
                continue;
            }

            if (record.StartsWith("# ", StringComparison.Ordinal))
            {
                var parts = record.Split(' ');
                switch (parts[1])
                {
                    case "branch.oid" when parts[2] != "(initial)":
                        oid = parts[2];
                        break;
                    case "branch.head" when parts[2] != "(detached)":
                        head = parts[2];
                        break;
                    case "branch.upstream":
                        upstream = parts[2];
                        break;
                    case "branch.ab":
                        ahead = int.Parse(parts[2], NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
                        behind = Math.Abs(int.Parse(parts[3], NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture));
                        break;
                }

                continue;
            }

            var index = record.Length > 2 ? record[2].ToString() : ".";
            var workTree = record.Length > 3 ? record[3].ToString() : ".";
            switch (record[0])
            {
                case '1':
                    entries.Add(new StatusEntry(AfterFields(record, 8), null, EntryKind.Changed, index, workTree));
                    break;
                case '2':
                    entries.Add(new StatusEntry(AfterFields(record, 9), records[++i], EntryKind.Renamed, index, workTree));
                    break;
                case 'u':
                    entries.Add(new StatusEntry(AfterFields(record, 10), null, EntryKind.Conflicted, index, workTree));
                    break;
                case '?':
                    entries.Add(new StatusEntry(record[2..], null, EntryKind.Untracked, ".", "?"));
                    break;
            }
        }

        return new RepoStatus(head, oid, upstream, ahead, behind, entries);
    }

    public static IReadOnlyList<Worktree> ParseWorktrees(string output) =>
        output.Split("\n\n", StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(block =>
            {
                string path = string.Empty;
                string? head = null, branch = null;
                foreach (var line in block.Split('\n'))
                {
                    if (line.StartsWith("worktree ", StringComparison.Ordinal)) path = line["worktree ".Length..];
                    if (line.StartsWith("HEAD ", StringComparison.Ordinal)) head = line["HEAD ".Length..];
                    if (line.StartsWith("branch ", StringComparison.Ordinal)) branch = line["branch ".Length..].Replace("refs/heads/", string.Empty, StringComparison.Ordinal);
                }

                return new Worktree(path, head, branch);
            })
            .ToList();

    public static IReadOnlyList<Submodule> ParseSubmodules(string output) =>
        output.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(line =>
            {
                var hashEnd = line.IndexOf(' ', 1);
                var state = line[0] switch
                {
                    ' ' => SubmoduleState.Clean,
                    '-' => SubmoduleState.Uninitialized,
                    'U' => SubmoduleState.Conflicted,
                    _ => SubmoduleState.Modified
                };
                return new Submodule(SubmoduleDescribeSuffix().Replace(line[(hashEnd + 1)..], string.Empty), line[1..hashEnd], state);
            })
            .ToList();

    /// <summary>Parses the output of <c>git blame --line-porcelain</c>.</summary>
    public static IReadOnlyList<BlameLine> ParseBlame(string output)
    {
        var lines = new List<BlameLine>();
        string hash = string.Empty, author = string.Empty;
        long time = 0;
        var number = 0;

        foreach (var line in output.Split('\n'))
        {
            var header = BlameHeader().Match(line);
            if (header.Success)
            {
                hash = header.Groups[1].Value;
                number = int.Parse(header.Groups[2].Value, CultureInfo.InvariantCulture);
            }
            else if (line.StartsWith("author ", StringComparison.Ordinal))
            {
                author = line["author ".Length..];
            }
            else if (line.StartsWith("author-time ", StringComparison.Ordinal))
            {
                time = long.Parse(line["author-time ".Length..], CultureInfo.InvariantCulture);
            }
            else if (line.StartsWith('\t'))
            {
                lines.Add(new BlameLine(hash, author, time, number, line[1..]));
            }
        }

        return lines;
    }

    private static string[] SplitNonEmpty(string value, string separator) =>
        value.Length == 0 ? [] : value.Split(separator);

    /// <summary>Returns the text after the first <paramref name="count"/> space-separated fields.</summary>
    private static string AfterFields(string line, int count)
    {
        var position = 0;
        for (var i = 0; i < count; i++)
        {
            position = line.IndexOf(' ', position) + 1;
        }

        return line[position..];
    }

    [GeneratedRegex(@"^([0-9a-f]{40,64}) \d+ (\d+)")]
    private static partial Regex BlameHeader();

    [GeneratedRegex(@" \([^)]*\)$")]
    private static partial Regex SubmoduleDescribeSuffix();
}
