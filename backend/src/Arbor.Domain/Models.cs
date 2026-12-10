namespace Arbor.Domain;

public sealed record Commit(string Hash, IReadOnlyList<string> Parents, string AuthorName, string AuthorEmail, long AuthorTime, IReadOnlyList<string> Refs, string Subject);

public sealed record GraphEdge(int FromLane, int ToLane);

public sealed record GraphRow(Commit Commit, int Lane, IReadOnlyList<GraphEdge> TopEdges, IReadOnlyList<GraphEdge> BottomEdges, int Width);

public enum EntryKind { Changed, Renamed, Conflicted, Untracked }

public sealed record StatusEntry(string Path, string? OrigPath, EntryKind Kind, string Index, string WorkTree);

public sealed record RepoStatus(string? Head, string? Oid, string? Upstream, int Ahead, int Behind, IReadOnlyList<StatusEntry> Entries);

public sealed record Branch(string Name, string FullRef, string Hash, string? Upstream, bool IsRemote, bool IsCurrent);

public sealed record Tag(string Name, string Hash);

public sealed record Remote(string Name, string Url);

public sealed record Stash(string Ref, string Hash, string Subject);

public sealed record Worktree(string Path, string? Head, string? Branch);

public enum SubmoduleState { Clean, Uninitialized, Modified, Conflicted }

public sealed record Submodule(string Path, string Hash, SubmoduleState State);

public sealed record ReflogEntry(string Hash, string Selector, string Subject);

public sealed record BlameLine(string Hash, string Author, long Time, int Line, string Content);

public enum OperationKind { Merge, Rebase, CherryPick, Revert }

public enum ResetMode { Soft, Mixed, Hard }

public enum PullMode { FastForwardOnly, Rebase, Merge }

public enum ConflictSide { Ours, Theirs }
