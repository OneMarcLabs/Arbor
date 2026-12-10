using System.Text;
using System.Text.RegularExpressions;

namespace Arbor.Domain;

/// <summary>
/// Sends the repositories whose path matches one of the patterns to a group of a workspace.
/// Patterns are relative to the rule set root: "*" matches within one folder name, a "**"
/// folder matches any number of folders, and the group name can use {1}, {2}... for the text
/// matched by each "*".
/// </summary>
public sealed record WorkspaceRule(IReadOnlyList<string> Match, string Workspace, string Group);

/// <summary>Where repositories that match no rule go. Without one, they are left out.</summary>
public sealed record UnmatchedTarget(string Workspace, string Group);

/// <summary>A versionable description of how the repositories under a root are organised.</summary>
public sealed record WorkspaceRuleSet(string Root, IReadOnlyList<WorkspaceRule> Rules, UnmatchedTarget? Unmatched);

public sealed record PlannedGroup(string Name, IReadOnlyList<string> Repositories);

public sealed record PlannedWorkspace(string Name, IReadOnlyList<PlannedGroup> Groups);

/// <summary>The workspaces a rule set produces for the repositories found under its root.</summary>
public sealed record RulePlan(IReadOnlyList<PlannedWorkspace> Workspaces, IReadOnlyList<string> Unmatched);

public sealed record GroupSummary(string Name, int Repositories, bool IsNew);

/// <summary>What applying a plan changes in one workspace, compared with its current state.</summary>
public sealed record WorkspaceChange(string Name, bool IsNew, IReadOnlyList<GroupSummary> Groups, int Repositories, int Added, int Moved, int Removed);

public sealed record RulesPreview(string RulesFile, string Root, int Found, IReadOnlyList<WorkspaceChange> Workspaces, IReadOnlyList<string> Unmatched, UnmatchedTarget? UnmatchedTarget);

/// <summary>Compiled rules: the first rule whose pattern matches a repository decides where it goes.</summary>
public sealed class RuleBook
{
    private static readonly TimeSpan MatchTimeout = TimeSpan.FromSeconds(1);
    private static readonly Regex Placeholder = new(@"\{(\d+)\}", RegexOptions.CultureInvariant);

    private readonly IReadOnlyList<(Regex Pattern, WorkspaceRule Rule)> _rules;

    private RuleBook(IReadOnlyList<(Regex, WorkspaceRule)> rules) => _rules = rules;

    public static RuleBook Compile(WorkspaceRuleSet set)
    {
        if (set.Rules.Count == 0)
        {
            throw new DomainException("The rule set has no rules.");
        }

        if (set.Unmatched is { } unmatched && (IsBlank(unmatched.Workspace) || IsBlank(unmatched.Group) || unmatched.Group.Contains('{')))
        {
            throw new DomainException("unmatched needs a workspace and a group without placeholders.");
        }

        var compiled = new List<(Regex, WorkspaceRule)>();
        for (var index = 0; index < set.Rules.Count; index++)
        {
            var rule = set.Rules[index];
            var label = $"Rule {index + 1}";
            if (rule.Match.Count == 0 || IsBlank(rule.Workspace) || IsBlank(rule.Group))
            {
                throw new DomainException($"{label} needs match, workspace and group.");
            }

            foreach (var pattern in rule.Match)
            {
                var (regex, captures) = ToRegex(pattern, label);
                foreach (Match placeholder in Placeholder.Matches(rule.Group))
                {
                    var number = int.Parse(placeholder.Groups[1].Value);
                    if (number < 1 || number > captures)
                    {
                        throw new DomainException($"{label}: the group uses {{{number}}}, but \"{pattern}\" has {captures} \"*\".");
                    }
                }

                compiled.Add((regex, rule));
            }
        }

        return new RuleBook(compiled);
    }

    /// <summary>Returns the workspace and group for a path relative to the root, or null when no rule matches.</summary>
    public (string Workspace, string Group)? Classify(string relativePath)
    {
        var path = relativePath.Replace('\\', '/');
        foreach (var (pattern, rule) in _rules)
        {
            var match = pattern.Match(path);
            if (match.Success)
            {
                var group = Placeholder.Replace(rule.Group, placeholder => match.Groups[int.Parse(placeholder.Groups[1].Value)].Value);
                return (rule.Workspace.Trim(), group.Trim());
            }
        }

        return null;
    }

    /// <summary>Workspaces come out in the order the rules first name them; groups and repositories sorted by name.</summary>
    public RulePlan Plan(string root, IEnumerable<string> repositories, UnmatchedTarget? unmatchedTarget)
    {
        var workspaceOrder = _rules.Select(item => item.Rule.Workspace.Trim()).Append(unmatchedTarget?.Workspace.Trim()).OfType<string>().Distinct(StringComparer.Ordinal).ToList();
        var layout = new Dictionary<string, Dictionary<string, List<string>>>(StringComparer.Ordinal);
        var unmatched = new List<string>();

        void Place(string workspace, string group, string repository)
        {
            if (!layout.TryGetValue(workspace, out var groups))
            {
                layout[workspace] = groups = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            }

            if (!groups.TryGetValue(group, out var members))
            {
                groups[group] = members = [];
            }

            members.Add(repository);
        }

        foreach (var repository in repositories.Order(StringComparer.Ordinal))
        {
            var target = Classify(Path.GetRelativePath(root, repository));
            if (target is { } found)
            {
                Place(found.Workspace, found.Group, repository);
                continue;
            }

            unmatched.Add(repository);
            if (unmatchedTarget is not null)
            {
                Place(unmatchedTarget.Workspace.Trim(), unmatchedTarget.Group.Trim(), repository);
            }
        }

        var workspaces = workspaceOrder
            .Where(layout.ContainsKey)
            .Select(name => new PlannedWorkspace(
                name,
                layout[name]
                    .OrderBy(group => group.Key, StringComparer.OrdinalIgnoreCase)
                    .Select(group => new PlannedGroup(group.Key, group.Value.Order(StringComparer.Ordinal).ToList()))
                    .ToList()))
            .ToList();
        return new RulePlan(workspaces, unmatched);
    }

    // "*" becomes a capture within one folder; a "**" folder matches zero or more folders.
    private static (Regex Regex, int Captures) ToRegex(string pattern, string label)
    {
        var segments = pattern.Replace('\\', '/').Trim('/').Split('/');
        if (segments.Any(segment => segment.Length == 0 || segment is "." or ".."))
        {
            throw new DomainException($"{label}: \"{pattern}\" is not a valid pattern.");
        }

        var regex = new StringBuilder("^");
        var captures = 0;
        var separatorPending = false;
        for (var index = 0; index < segments.Length; index++)
        {
            var segment = segments[index];
            var isLast = index == segments.Length - 1;
            if (segment == "**")
            {
                regex.Append((index == 0, isLast) switch
                {
                    (true, true) => ".*",
                    (true, false) => "(?:.+/)?",
                    (false, true) => "(?:/.+)?",
                    (false, false) => "/(?:.+/)?"
                });
                separatorPending = false;
                continue;
            }

            if (segment.Contains("**"))
            {
                throw new DomainException($"{label}: \"**\" must be a whole folder in \"{pattern}\".");
            }

            if (separatorPending)
            {
                regex.Append('/');
            }

            foreach (var part in segment.Split('*').Select((text, position) => (text, position)))
            {
                if (part.position > 0)
                {
                    regex.Append("([^/]*)");
                    captures++;
                }

                regex.Append(Regex.Escape(part.text));
            }

            separatorPending = true;
        }

        regex.Append('$');
        return (new Regex(regex.ToString(), RegexOptions.CultureInvariant, MatchTimeout), captures);
    }

    private static bool IsBlank(string? value) => string.IsNullOrWhiteSpace(value);
}

public static class RulePlanApplication
{
    /// <summary>Compares a plan with the current workspaces, without changing anything.</summary>
    public static IReadOnlyList<WorkspaceChange> Compare(RulePlan plan, IReadOnlyList<Workspace> existing) =>
        plan.Workspaces.Select(planned =>
        {
            var current = existing.FirstOrDefault(workspace => workspace.Name == planned.Name);
            var currentGroupOf = current?.Groups
                .SelectMany(group => group.Repositories.Select(path => (path, group.Name)))
                .GroupBy(item => item.path, StringComparer.Ordinal)
                .ToDictionary(item => item.Key, item => item.First().Name, StringComparer.Ordinal)
                ?? new Dictionary<string, string>(StringComparer.Ordinal);
            var currentGroups = current?.Groups.Select(group => group.Name).ToHashSet(StringComparer.Ordinal) ?? [];
            var plannedPaths = planned.Groups.SelectMany(group => group.Repositories).ToHashSet(StringComparer.Ordinal);

            var added = 0;
            var moved = 0;
            foreach (var group in planned.Groups)
            {
                foreach (var path in group.Repositories)
                {
                    if (!currentGroupOf.TryGetValue(path, out var before))
                    {
                        added++;
                    }
                    else if (before != group.Name)
                    {
                        moved++;
                    }
                }
            }

            return new WorkspaceChange(
                planned.Name,
                current is null,
                planned.Groups.Select(group => new GroupSummary(group.Name, group.Repositories.Count, !currentGroups.Contains(group.Name))).ToList(),
                plannedPaths.Count,
                added,
                moved,
                currentGroupOf.Keys.Count(path => !plannedPaths.Contains(path)));
        }).ToList();

    /// <summary>
    /// Replaces the planned workspaces, matched by name, and appends the missing ones. Workspace
    /// and group ids are reused by name; every other workspace is returned unchanged.
    /// </summary>
    public static IReadOnlyList<Workspace> Apply(RulePlan plan, IReadOnlyList<Workspace> existing, string rulesFile)
    {
        Workspace Build(PlannedWorkspace planned, Workspace? current)
        {
            var groupIds = current?.Groups.GroupBy(group => group.Name).ToDictionary(group => group.Key, group => group.First().Id) ?? [];
            var groups = planned.Groups
                .Select(group => new RepoGroup(groupIds.GetValueOrDefault(group.Name) ?? NewId(), group.Name, group.Repositories))
                .ToList();
            return new Workspace(current?.Id ?? NewId(), planned.Name, groups, rulesFile);
        }

        var plannedByName = plan.Workspaces.ToDictionary(workspace => workspace.Name, StringComparer.Ordinal);
        var replaced = new HashSet<string>(StringComparer.Ordinal);
        var result = existing
            .Select(workspace =>
            {
                if (!plannedByName.TryGetValue(workspace.Name, out var planned) || !replaced.Add(workspace.Name))
                {
                    return workspace;
                }

                return Build(planned, workspace);
            })
            .ToList();
        result.AddRange(plan.Workspaces.Where(planned => !replaced.Contains(planned.Name)).Select(planned => Build(planned, null)));
        return result;
    }

    private static string NewId() => Guid.NewGuid().ToString("N");
}
