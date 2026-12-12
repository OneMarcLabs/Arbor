using Arbor.Application;
using Arbor.Application.UseCases;
using Arbor.Domain;
using Arbor.Infrastructure.Storage;
using Arbor.Infrastructure.System;

namespace Arbor.Tests;

public sealed class WorkspaceRulesTests : IDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private readonly string _root = Directory.CreateTempSubdirectory("arbor-rules-").FullName;

    public void Dispose() => Directory.Delete(_root, recursive: true);

    private static WorkspaceRule Rule(string match, string group, string workspace = "Code") => new([match], workspace, group);

    private static RuleBook Book(params WorkspaceRule[] rules) => RuleBook.Compile(new WorkspaceRuleSet("/p", rules, null));

    [Theory]
    [InlineData("Docs - *", "Docs - Platform", true)]
    [InlineData("Docs - *", "Tools/Docs - Platform", false)]
    [InlineData("Tools/* - Wiki", "Tools/Generator - Wiki", true)]
    [InlineData("Tools/* - Wiki", "Tools/Generator", false)]
    [InlineData("Services/*/**", "Services/Billing", true)]
    [InlineData("Services/*/**", "Services/Billing/Domain/Billing Domain", true)]
    [InlineData("**/Web/*", "Code/Interfaces/Web/Portal", true)]
    [InlineData("**/Web/*", "Web/Portal", true)]
    [InlineData("Code/**/CI", "Code/CI", true)]
    [InlineData("Code/**/CI", "Code/A/B/CI", true)]
    [InlineData("**", "anything/at/all", true)]
    [InlineData("Billing+(x)", "Billing+(x)", true)]
    public void MatchesFoldersWithStarAndDoubleStar(string pattern, string path, bool expected) =>
        Assert.Equal(expected, Book(Rule(pattern, "G")).Classify(path) is not null);

    [Fact]
    public void FillsTheGroupFromWhatEachStarMatched()
    {
        var book = Book(Rule("Code/*/Services/*/**", "{1} - {2}"));
        Assert.Equal(("Code", "Infra - Billing"), book.Classify("Code/Infra/Services/Billing/Domain/Billing Domain"));
        Assert.Equal(("Code", "Infra - Billing"), book.Classify(@"Code\Infra\Services\Billing\Billing CI"));
    }

    [Fact]
    public void TheFirstMatchingRuleWins()
    {
        var book = Book(Rule("Services/Services CI", "Services - CI"), Rule("Services/*/**", "Services - {1}"));
        Assert.Equal("Services - CI", book.Classify("Services/Services CI")?.Group);
        Assert.Equal("Services - Billing", book.Classify("Services/Billing/Billing CI")?.Group);
    }

    [Fact]
    public void AcceptsSeveralPatternsInOneRule()
    {
        var book = Book(new WorkspaceRule(["Tools/Cli", "Main"], "Tools", "Build"));
        Assert.Equal(("Tools", "Build"), book.Classify("Main"));
        Assert.Equal(("Tools", "Build"), book.Classify("Tools/Cli"));
        Assert.Null(book.Classify("Tools/Other"));
    }

    [Theory]
    [InlineData("Services/*", "{2}")]
    [InlineData("Services/a**b", "G")]
    [InlineData("Services//x", "G")]
    [InlineData("../x", "G")]
    public void RejectsInvalidRules(string pattern, string group) =>
        Assert.Throws<DomainException>(() => Book(Rule(pattern, group)));

    [Fact]
    public void RejectsAnEmptyRuleSetAndAnUnmatchedGroupWithPlaceholders()
    {
        Assert.Throws<DomainException>(() => RuleBook.Compile(new WorkspaceRuleSet("/p", [], null)));
        Assert.Throws<DomainException>(() => RuleBook.Compile(new WorkspaceRuleSet("/p", [Rule("*", "G")], new UnmatchedTarget("Code", "{1}"))));
    }

    [Fact]
    public void PlansSortedGroupsAndReportsUnmatchedRepositories()
    {
        var book = Book(Rule("Docs/*", "Documentation", "Docs"), Rule("Services/*/**", "Services - {1}"));
        string[] repositories = ["/p/Services/Zeta/Zeta CI", "/p/Docs/Guide", "/p/Services/Alpha/Alpha Domain", "/p/Services/Alpha/Alpha CI", "/p/Stray"];

        var plan = book.Plan("/p", repositories, null);

        Assert.Equal(["Docs", "Code"], plan.Workspaces.Select(workspace => workspace.Name));
        var code = plan.Workspaces[1];
        Assert.Equal(["Services - Alpha", "Services - Zeta"], code.Groups.Select(group => group.Name));
        Assert.Equal(["/p/Services/Alpha/Alpha CI", "/p/Services/Alpha/Alpha Domain"], code.Groups[0].Repositories);
        Assert.Equal(["/p/Stray"], plan.Unmatched);

        var placed = book.Plan("/p", repositories, new UnmatchedTarget("Code", "Unsorted"));
        Assert.Contains(placed.Workspaces[1].Groups, group => group.Name == "Unsorted" && group.Repositories.SequenceEqual(["/p/Stray"]));
        Assert.Equal(["/p/Stray"], placed.Unmatched);
    }

    [Fact]
    public void ComparesAPlanWithTheCurrentWorkspace()
    {
        var current = new Workspace("w1", "Code", [new RepoGroup("g1", "Billing", ["/p/a", "/p/b"]), new RepoGroup("g2", "Old", ["/p/gone"])]);
        var plan = new RulePlan([new PlannedWorkspace("Code", [new PlannedGroup("Billing", ["/p/a"]), new PlannedGroup("Search", ["/p/b", "/p/new"])])], []);

        var change = Assert.Single(RulePlanApplication.Compare(plan, [current]));

        Assert.False(change.IsNew);
        Assert.Equal((3, 1, 1, 1), (change.Repositories, change.Added, change.Moved, change.Removed));
        Assert.Equal([false, true], change.Groups.Select(group => group.IsNew));
        Assert.True(RulePlanApplication.Compare(plan, []).Single().IsNew);
    }

    [Fact]
    public void ApplyingReusesIdsByNameAndKeepsOtherWorkspaces()
    {
        var other = new Workspace("w0", "Personal", [new RepoGroup("g0", "General", ["/x"])]);
        var current = new Workspace("w1", "Code", [new RepoGroup("g1", "Billing", ["/p/a"]), new RepoGroup("g2", "Old", ["/p/gone"])]);
        var plan = new RulePlan(
            [
                new PlannedWorkspace("Code", [new PlannedGroup("Billing", ["/p/a", "/p/b"]), new PlannedGroup("Search", ["/p/c"])]),
                new PlannedWorkspace("Docs", [new PlannedGroup("Guides", ["/p/d"])])
            ],
            []);

        var result = RulePlanApplication.Apply(plan, [other, current], "/rules.json");

        Assert.Equal(["Personal", "Code", "Docs"], result.Select(workspace => workspace.Name));
        Assert.Same(other, result[0]);
        var code = result[1];
        Assert.Equal(("w1", "/rules.json"), (code.Id, code.RulesFile));
        Assert.Equal(["Billing", "Search"], code.Groups.Select(group => group.Name));
        Assert.Equal("g1", code.Groups[0].Id);
        Assert.Equal(["/p/a", "/p/b"], code.Groups[0].Repositories);
        Assert.Equal("/rules.json", result[2].RulesFile);
    }

    [Fact]
    public async Task ReadsCommentsTrailingCommasAndARootRelativeToTheFile()
    {
        var file = Write("rules.jsonc", """
            // Layout of the platform checkout.
            {
              "root": "checkout",
              "unmatched": { "workspace": "Code", "group": "Unsorted" },
              "rules": [
                { "match": ["A/*", "B"], "workspace": "Code", "group": "{1}" }, // trailing comma below
              ],
            }
            """);

        var set = await new JsonRuleFileReader().ReadAsync(file, Ct);

        Assert.Equal(Path.Join(_root, "checkout"), set.Root);
        Assert.Equal(["A/*", "B"], Assert.Single(set.Rules).Match);
        Assert.Equal(new UnmatchedTarget("Code", "Unsorted"), set.Unmatched);
    }

    [Theory]
    [InlineData("""{ "root": "/p", "rules": [ { "match": "A", "workspace": "Code" } ] }""", "rules[0].group")]
    [InlineData("""{ "root": "/p", "rules": [ { "match": 3, "workspace": "Code", "group": "G" } ] }""", "rules[0].match")]
    [InlineData("""{ "rules": [] }""", "root")]
    [InlineData("""{ "root": "/p",\n "rules": [ }""", "line 2")]
    public async Task ExplainsWhatIsWrongWithAFile(string content, string expected)
    {
        var error = await Assert.ThrowsAsync<OperationFailedException>(() => new JsonRuleFileReader().ReadAsync(Write("bad.json", content.Replace("\\n", "\n")), Ct));
        Assert.Contains(expected, error.Message);
    }

    [Fact]
    public async Task PreviewWritesNothingAndApplyBuildsTheWorkspacesFromDisk()
    {
        var checkout = Path.Join(_root, "checkout");
        foreach (var repository in new[] { "Services/Billing/Billing CI", "Services/Billing/Domain/Billing Domain", "Services/Search/Search CI", "Docs/Guide", "Stray" })
        {
            Directory.CreateDirectory(Path.Join(checkout, repository, ".git"));
        }

        var rules = Write("rules.json", """
            {
              "root": "checkout",
              "rules": [
                { "match": "Docs/*", "workspace": "Docs", "group": "Guides" },
                { "match": "Services/*/**", "workspace": "Code", "group": "Services - {1}" }
              ]
            }
            """);
        var store = new JsonWorkspaceStore(new AppDataLocation(Path.Join(_root, "data")));
        var planner = new WorkspaceRulePlanner(new JsonRuleFileReader(), new FileSystemRepositoryScanner());

        var preview = await new PreviewWorkspaceRulesUseCase(planner, store).ExecuteAsync(new PreviewWorkspaceRules(rules), Ct);

        Assert.Empty(await store.GetAllAsync(Ct));
        Assert.Equal(5, preview.Found);
        Assert.Equal([Path.Join(checkout, "Stray")], preview.Unmatched);
        Assert.Equal(["Docs", "Code"], preview.Workspaces.Select(change => change.Name));
        Assert.All(preview.Workspaces, change => Assert.True(change.IsNew));

        await new ApplyWorkspaceRulesUseCase(planner, store).ExecuteAsync(new ApplyWorkspaceRules(rules), Ct);
        var first = await store.GetAllAsync(Ct);
        var code = first.Single(workspace => workspace.Name == "Code");
        Assert.Equal(["Services - Billing", "Services - Search"], code.Groups.Select(group => group.Name));
        Assert.Equal(2, code.Groups[0].Repositories.Count);
        Assert.Equal(rules, code.RulesFile);

        Directory.CreateDirectory(Path.Join(checkout, "Services", "Search", "Search Domain", ".git"));
        var again = await new ApplyWorkspaceRulesUseCase(planner, store).ExecuteAsync(new ApplyWorkspaceRules(rules), Ct);
        Assert.Equal(1, again.Workspaces.Single(change => change.Name == "Code").Added);
        var second = await store.GetAllAsync(Ct);
        Assert.Equal(first.Select(workspace => workspace.Id), second.Select(workspace => workspace.Id));
        Assert.Equal(code.Groups.Select(group => group.Id), second.Single(workspace => workspace.Name == "Code").Groups.Select(group => group.Id));
    }

    [Fact]
    public async Task RulesLeaveSubmodulesToTheRepositoryThatDeclaresThem()
    {
        var platform = Path.Join(_root, "checkout", "Platform");
        Directory.CreateDirectory(Path.Join(platform, ".git"));
        File.WriteAllText(Path.Join(platform, ".gitmodules"), "[submodule \"core\"]\n\tpath = core\n");
        Directory.CreateDirectory(Path.Join(platform, "core"));
        File.WriteAllText(Path.Join(platform, "core", ".git"), "gitdir: ../.git/modules/core");
        var rules = Write("rules.json", """{ "root": "checkout", "rules": [ { "match": "**", "workspace": "Code", "group": "All" } ] }""");
        var planner = new WorkspaceRulePlanner(new JsonRuleFileReader(), new FileSystemRepositoryScanner());

        var preview = await new PreviewWorkspaceRulesUseCase(planner, new JsonWorkspaceStore(new AppDataLocation(Path.Join(_root, "data")))).ExecuteAsync(new PreviewWorkspaceRules(rules), Ct);

        Assert.Equal(1, preview.Found);
        Assert.Empty(preview.Unmatched);
        Assert.Equal(1, Assert.Single(preview.Workspaces).Added);
    }

    private string Write(string name, string content)
    {
        var path = Path.Join(_root, name);
        File.WriteAllText(path, content);
        return path;
    }
}
