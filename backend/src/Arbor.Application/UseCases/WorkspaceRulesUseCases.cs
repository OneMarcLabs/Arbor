using Arbor.Domain;

namespace Arbor.Application.UseCases;

/// <summary>Loads a rule set, scans its root and plans the workspaces, without writing anything.</summary>
public sealed class WorkspaceRulePlanner(IRuleFileReader reader, IRepositoryScanner scanner)
{
    // Deep enough for layered platforms such as Family/Component/Layer/Kind/Repository.
    public const int ScanDepth = 10;

    public async Task<(WorkspaceRuleSet Set, string Root, int Found, RulePlan Plan)> PlanAsync(string rulesFile, string? rootOverride, CancellationToken ct)
    {
        var set = await reader.ReadAsync(rulesFile, ct);
        var book = RuleBook.Compile(set);
        var root = Path.GetFullPath(string.IsNullOrWhiteSpace(rootOverride) ? set.Root : rootOverride);
        // Rules place the repositories of a platform. A submodule comes with the repository that declares it.
        var repositories = (await scanner.FindRepositoriesAsync(root, ScanDepth, ct)).Where(found => !found.Submodule).Select(found => found.Path).ToList();
        return (set, root, repositories.Count, book.Plan(root, repositories, set.Unmatched));
    }
}

public sealed record PreviewWorkspaceRules(string RulesFile, string? Root = null);
public sealed class PreviewWorkspaceRulesUseCase(WorkspaceRulePlanner planner, IWorkspaceStore store) : IUseCase<PreviewWorkspaceRules, RulesPreview>
{
    public async Task<RulesPreview> ExecuteAsync(PreviewWorkspaceRules i, CancellationToken ct)
    {
        var (set, root, found, plan) = await planner.PlanAsync(i.RulesFile, i.Root, ct);
        var changes = RulePlanApplication.Compare(plan, await store.GetAllAsync(ct));
        return new RulesPreview(i.RulesFile, root, found, changes, plan.Unmatched, set.Unmatched);
    }
}

/// <summary>Plans again from disk, so the result reflects the repositories present when applying.</summary>
public sealed record ApplyWorkspaceRules(string RulesFile, string? Root = null);
public sealed class ApplyWorkspaceRulesUseCase(WorkspaceRulePlanner planner, IWorkspaceStore store) : IUseCase<ApplyWorkspaceRules, RulesPreview>
{
    public async Task<RulesPreview> ExecuteAsync(ApplyWorkspaceRules i, CancellationToken ct)
    {
        var (set, root, found, plan) = await planner.PlanAsync(i.RulesFile, i.Root, ct);
        IReadOnlyList<WorkspaceChange> changes = [];
        await store.UpdateAsync(all =>
        {
            changes = RulePlanApplication.Compare(plan, all);
            return RulePlanApplication.Apply(plan, all, Path.GetFullPath(i.RulesFile));
        }, ct);
        return new RulesPreview(i.RulesFile, root, found, changes, plan.Unmatched, set.Unmatched);
    }
}
