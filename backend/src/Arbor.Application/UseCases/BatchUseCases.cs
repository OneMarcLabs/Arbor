using Arbor.Domain;

namespace Arbor.Application.UseCases;

public sealed class RepoFactsReader(IWorkingTree workingTree, IConflictResolver conflicts, IBranchManager branches, IRemoteManager remotes, IStashManager stashes)
{
    public async Task<RepoFacts> ReadAsync(string repo, CancellationToken ct)
    {
        var status = workingTree.StatusAsync(repo, ct);
        var operation = conflicts.CurrentOperationAsync(repo, ct);
        var branchList = branches.ListAsync(repo, ct);
        var remoteList = remotes.ListAsync(repo, ct);
        var stashList = stashes.ListAsync(repo, ct);
        await Task.WhenAll(status, operation, branchList, remoteList, stashList);

        var state = await status;
        return new RepoFacts(
            state.Head,
            state.Upstream,
            state.Ahead,
            state.Entries.Any(entry => entry.Kind != EntryKind.Untracked),
            state.Entries.Count > 0,
            await operation,
            (await branchList).Where(branch => !branch.IsRemote).Select(branch => branch.Name).ToList(),
            (await remoteList).Count,
            (await stashList).Count);
    }
}

public sealed record PreviewBatch(IReadOnlyList<string> Repos, BatchAction Action, string? Branch);
public sealed class PreviewBatchUseCase(IEnumerable<IBatchOperation> operations, RepoFactsReader reader) : IUseCase<PreviewBatch, IReadOnlyList<BatchPlanItem>>
{
    public async Task<IReadOnlyList<BatchPlanItem>> ExecuteAsync(PreviewBatch i, CancellationToken ct)
    {
        var operation = operations.Single(candidate => candidate.Action == i.Action);
        return await Task.WhenAll(i.Repos.Select(async repo =>
        {
            try
            {
                var decision = operation.Evaluate(await reader.ReadAsync(repo, ct), i.Branch);
                return new BatchPlanItem(repo, decision.Run, decision.SkipReason);
            }
            catch (OperationFailedException error)
            {
                return new BatchPlanItem(repo, false, error.Message);
            }
        }));
    }
}

public sealed record RunBatch(string BatchId, IReadOnlyList<string> Repos, BatchAction Action, string? Branch);
public sealed class RunBatchUseCase(IEnumerable<IBatchOperation> operations, RepoFactsReader reader, IBatchProgressSink progress, ISettingsStore settings) : IUseCase<RunBatch, IReadOnlyList<BatchItemResult>>
{
    public async Task<IReadOnlyList<BatchItemResult>> ExecuteAsync(RunBatch i, CancellationToken ct)
    {
        var operation = operations.Single(candidate => candidate.Action == i.Action);

        // Not cancellable: a cancelled batch must still report a result for each repository.
        var current = await settings.GetAsync(CancellationToken.None);
        using var gate = new SemaphoreSlim(current.ResolveBatchConcurrency());
        return await Task.WhenAll(i.Repos.Select(repo => RunOneAsync(i, repo, operation, gate, ct)));
    }

    private async Task<BatchItemResult> RunOneAsync(RunBatch i, string repo, IBatchOperation operation, SemaphoreSlim gate, CancellationToken ct)
    {
        var acquired = false;
        BatchItemResult result;
        try
        {
            await gate.WaitAsync(ct);
            acquired = true;
            progress.Report(new BatchProgress(i.BatchId, repo, BatchItemState.Running, null));

            // Repositories can change between preview and execution, so decide again here.
            var facts = await reader.ReadAsync(repo, ct);
            var decision = operation.Evaluate(facts, i.Branch);
            if (decision.Run)
            {
                await operation.ExecuteAsync(repo, facts, i.Branch, ct);
                result = new BatchItemResult(repo, BatchItemState.Succeeded, null);
            }
            else
            {
                result = new BatchItemResult(repo, BatchItemState.Skipped, decision.SkipReason);
            }
        }
        catch (OperationCanceledException)
        {
            result = new BatchItemResult(repo, BatchItemState.Cancelled, null);
        }
        catch (Exception error) when (error is OperationFailedException or DomainException)
        {
            result = new BatchItemResult(repo, BatchItemState.Failed, error.Message);
        }
        finally
        {
            if (acquired)
            {
                gate.Release();
            }
        }

        progress.Report(new BatchProgress(i.BatchId, repo, result.State, result.Message));
        return result;
    }
}
