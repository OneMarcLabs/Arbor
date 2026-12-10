using Arbor.Domain;

namespace Arbor.Application.UseCases;

public sealed record SettingsView(int BatchConcurrency, int MinBatchConcurrency, int MaxBatchConcurrency, string? UpdateFeedUrl, bool OfferMergeRequest = true);

public sealed record GetSettings;
public sealed class GetSettingsUseCase(ISettingsStore store) : IUseCase<GetSettings, SettingsView>
{
    public async Task<SettingsView> ExecuteAsync(GetSettings i, CancellationToken ct)
    {
        var settings = await store.GetAsync(ct);
        return new SettingsView(settings.ResolveBatchConcurrency(), AppSettings.MinBatchConcurrency, AppSettings.MaxBatchConcurrency, settings.UpdateFeedUrl, settings.OfferMergeRequest);
    }
}

public sealed record UpdateSettings(int BatchConcurrency, string? UpdateFeedUrl = null, bool OfferMergeRequest = true);
public sealed class UpdateSettingsUseCase(ISettingsStore store) : CommandUseCase<UpdateSettings>
{
    protected override Task RunAsync(UpdateSettings i, CancellationToken ct) => store.SaveAsync(AppSettings.Create(i.BatchConcurrency, i.UpdateFeedUrl, i.OfferMergeRequest), ct);
}
