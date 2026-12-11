using Arbor.Application.UseCases;
using Arbor.Domain;
using Arbor.Infrastructure.Storage;

namespace Arbor.Tests;

public sealed class SettingsTests : IDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private readonly string _root = Directory.CreateTempSubdirectory("arbor-settings-").FullName;

    public void Dispose() => Directory.Delete(_root, recursive: true);

    private JsonSettingsStore Store => new(new AppDataLocation(_root));

    [Fact]
    public async Task DefaultsToSixWhenNothingWasSaved()
    {
        var view = await new GetSettingsUseCase(Store).ExecuteAsync(new GetSettings(), Ct);
        Assert.Equal(new SettingsView(6, 1, 12, null), view);
    }

    [Fact]
    public async Task OffersMergeRequestsUntilTurnedOff()
    {
        Assert.True((await new GetSettingsUseCase(Store).ExecuteAsync(new GetSettings(), Ct)).OfferMergeRequest);
        await new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(6, null, OfferMergeRequest: false), Ct);
        Assert.False((await new GetSettingsUseCase(Store).ExecuteAsync(new GetSettings(), Ct)).OfferMergeRequest);
    }

    [Fact]
    public async Task ASettingsFileFromAnOlderVersionStillOffersMergeRequests()
    {
        await File.WriteAllTextAsync(Path.Combine(_root, "settings.json"), "[ { \"batchConcurrency\": 4 } ]");
        var settings = await Store.GetAsync(Ct);
        Assert.Equal(4, settings.BatchConcurrency);
        Assert.True(settings.OfferMergeRequest);
    }

    [Fact]
    public async Task PersistsTheChosenValue()
    {
        await new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(12), Ct);
        Assert.Equal(12, (await Store.GetAsync(Ct)).BatchConcurrency);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(13)]
    public async Task RejectsValuesOutsideTheLimits(int value) =>
        await Assert.ThrowsAsync<DomainException>(() => new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(value), Ct));

    [Fact]
    public async Task StoresACustomUpdateFeedAndClearsItWhenBlank()
    {
        await new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(6, "  https://mirror.example.com/arbor "), Ct);
        Assert.Equal("https://mirror.example.com/arbor/", (await new GetSettingsUseCase(Store).ExecuteAsync(new GetSettings(), Ct)).UpdateFeedUrl);

        await new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(6, " "), Ct);
        Assert.Null((await Store.GetAsync(Ct)).UpdateFeedUrl);
    }

    [Theory]
    [InlineData("mirror.example.com/arbor")]
    [InlineData("ftp://mirror.example.com/arbor/")]
    [InlineData("file:///srv/arbor/")]
    [InlineData("https://user:secret@mirror.example.com/arbor/")]
    public async Task RejectsFeedsThatAreNotPlainWebAddresses(string url) =>
        await Assert.ThrowsAsync<DomainException>(() => new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(6, url), Ct));

    [Fact]
    public async Task FollowsTheInstalledBuildUntilAChannelIsChosen()
    {
        Assert.Null((await new GetSettingsUseCase(Store).ExecuteAsync(new GetSettings(), Ct)).UpdateChannel);

        await new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(6, UpdateChannel: " Develop "), Ct);
        Assert.Equal("develop", (await new GetSettingsUseCase(Store).ExecuteAsync(new GetSettings(), Ct)).UpdateChannel);

        await new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(6, UpdateChannel: "latest"), Ct);
        Assert.Equal("latest", (await Store.GetAsync(Ct)).UpdateChannel);

        await new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(6, UpdateChannel: ""), Ct);
        Assert.Null((await Store.GetAsync(Ct)).UpdateChannel);
    }

    [Fact]
    public async Task RejectsAChannelItDoesNotKnow() =>
        await Assert.ThrowsAsync<DomainException>(() => new UpdateSettingsUseCase(Store).ExecuteAsync(new UpdateSettings(6, UpdateChannel: "beta"), Ct));

    [Fact]
    public async Task IgnoresAnUnknownChannelInAHandEditedFile()
    {
        await File.WriteAllTextAsync(Path.Combine(_root, "settings.json"), """[{"batchConcurrency":6,"updateChannel":"nightly"}]""", Ct);
        Assert.Null((await new GetSettingsUseCase(Store).ExecuteAsync(new GetSettings(), Ct)).UpdateChannel);
    }

    [Fact]
    public async Task EnforcesTheMaximumOnAHandEditedFile()
    {
        await File.WriteAllTextAsync(Path.Combine(_root, "settings.json"), """[{"batchConcurrency":50}]""", Ct);
        Assert.Equal(12, (await new GetSettingsUseCase(Store).ExecuteAsync(new GetSettings(), Ct)).BatchConcurrency);
    }
}
