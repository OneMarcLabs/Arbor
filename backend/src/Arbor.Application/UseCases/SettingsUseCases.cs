using Arbor.Domain;

namespace Arbor.Application.UseCases;

public sealed record SettingsView(int BatchConcurrency, int MinBatchConcurrency, int MaxBatchConcurrency, string? UpdateFeedUrl, bool OfferMergeRequest = true, string? UpdateChannel = null, string? TerminalShell = null, string? TerminalFont = null,
    string? GraphifyPath = null, int GraphifyParallel = AppSettings.DefaultGraphifyParallel, bool GraphifyLocalOnly = true, int MaxGraphifyParallel = AppSettings.MaxGraphifyParallel, bool GraphifyOnImport = false, bool GraphifyAutoRebuild = false);

public sealed record GetSettings;
public sealed class GetSettingsUseCase(ISettingsStore store) : IUseCase<GetSettings, SettingsView>
{
    public async Task<SettingsView> ExecuteAsync(GetSettings i, CancellationToken ct)
    {
        var settings = await store.GetAsync(ct);
        return new SettingsView(settings.ResolveBatchConcurrency(), AppSettings.MinBatchConcurrency, AppSettings.MaxBatchConcurrency, settings.UpdateFeedUrl, settings.OfferMergeRequest, settings.ResolveUpdateChannel(), settings.TerminalShell, settings.TerminalFont,
            settings.GraphifyPath, settings.ResolveGraphifyParallel(), settings.GraphifyLocalOnly, GraphifyOnImport: settings.GraphifyOnImport, GraphifyAutoRebuild: settings.GraphifyAutoRebuild);
    }
}

public sealed record UpdateSettings(int BatchConcurrency, string? UpdateFeedUrl = null, bool OfferMergeRequest = true, string? UpdateChannel = null, string? TerminalShell = null, string? TerminalFont = null,
    string? GraphifyPath = null, int GraphifyParallel = AppSettings.DefaultGraphifyParallel, bool GraphifyLocalOnly = true, bool GraphifyOnImport = false, bool GraphifyAutoRebuild = false);
public sealed class UpdateSettingsUseCase(ISettingsStore store) : CommandUseCase<UpdateSettings>
{
    protected override Task RunAsync(UpdateSettings i, CancellationToken ct) => store.SaveAsync(AppSettings.Create(i.BatchConcurrency, i.UpdateFeedUrl, i.OfferMergeRequest, i.UpdateChannel, i.TerminalShell, i.TerminalFont, i.GraphifyPath, i.GraphifyParallel, i.GraphifyLocalOnly, i.GraphifyOnImport, i.GraphifyAutoRebuild), ct);
}
