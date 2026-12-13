using Arbor.Application;
using Arbor.Infrastructure.Git;
using Arbor.Infrastructure.Graphs;
using Arbor.Infrastructure.Storage;
using Arbor.Infrastructure.System;
using Microsoft.Extensions.DependencyInjection;

namespace Arbor.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddArborInfrastructure(this IServiceCollection services, AppDataLocation? dataLocation = null) =>
        services
            .AddSingleton(dataLocation ?? AppDataLocation.FromEnvironment())
            .AddSingleton<GitCli>()
            .AddSingleton<IRepositoryManager, GitRepositoryManager>()
            .AddSingleton<IHistoryReader, GitHistoryReader>()
            .AddSingleton<IWorkingTree, GitWorkingTree>()
            .AddSingleton<IRepositoryFiles, RepositoryFiles>()
            .AddSingleton<IConflictResolver, GitConflictResolver>()
            .AddSingleton<IBranchManager, GitBranchManager>()
            .AddSingleton<ITagManager, GitTagManager>()
            .AddSingleton<IHistoryRewriter, GitHistoryRewriter>()
            .AddSingleton<IRemoteManager, GitRemoteManager>()
            .AddSingleton<IStashManager, GitStashManager>()
            .AddSingleton<IWorktreeManager, GitWorktreeManager>()
            .AddSingleton<ISubmoduleManager, GitSubmoduleManager>()
            .AddSingleton<IWorkspaceStore, JsonWorkspaceStore>()
            .AddSingleton<IAccountStore, JsonAccountStore>()
            .AddSingleton<ISettingsStore, JsonSettingsStore>()
            .AddSingleton<IRepositoryScanner, FileSystemRepositoryScanner>()
            .AddSingleton<IRuleFileReader, JsonRuleFileReader>()
            .AddSingleton<IManifestReader, GitManifestReader>()
            .AddSingleton<IHeadReader, GitHeadReader>()
            .AddSingleton<IGraphTool, GraphifyTool>()
            .AddSingleton<IGraphStore, FileGraphStore>()
            .AddSingleton<IEditorLauncher, VsCodeLauncher>()
            .AddSingleton<ICredentialStore>(provider => new GitCredentialStore(provider.GetRequiredService<GitCli>(), Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)))
            .AddSingleton<ITokenVerifier>(_ => new GitLabTokenVerifier(new HttpClient { Timeout = TimeSpan.FromSeconds(20) }));
}
