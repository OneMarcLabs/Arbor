using System.Text.Json;
using Arbor.Application;
using Arbor.Host.JsonRpc;
using Arbor.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Arbor.Tests;

public class DispatcherTests
{
    private static UseCaseDispatcher CreateDispatcher()
    {
        var services = new ServiceCollection();
        services.AddArborInfrastructure();
        var registrations = UseCaseDispatcher.Discover(services, typeof(IUseCase<,>).Assembly);
        return new UseCaseDispatcher(services.BuildServiceProvider(), registrations);
    }

    private static JsonElement Json(object value) => JsonSerializer.SerializeToElement(value, UseCaseDispatcher.JsonOptions);

    [Fact]
    public void DiscoversUseCasesByInputName()
    {
        var names = CreateDispatcher().UseCaseNames;
        Assert.Contains("GetRepositorySnapshot", names);
        Assert.Contains("CreateBranch", names);
    }

    [Fact]
    public async Task RejectsUnknownUseCases() =>
        await Assert.ThrowsAsync<ArgumentException>(() => CreateDispatcher().InvokeAsync("Nope", Json(new { }), CancellationToken.None));

    [Fact]
    public async Task ReturnsSnapshotInTheContractShape()
    {
        var repo = Directory.CreateTempSubdirectory("arbor-rpc-").FullName;
        try
        {
            var dispatcher = CreateDispatcher();
            await dispatcher.InvokeAsync("InitRepository", Json(new { path = repo }), CancellationToken.None);
            var snapshot = await dispatcher.InvokeAsync("GetRepositorySnapshot", Json(new { repo }), CancellationToken.None);

            Assert.Equal(0, snapshot.GetProperty("rows").GetArrayLength());
            Assert.Equal(JsonValueKind.Null, snapshot.GetProperty("operation").ValueKind);
            Assert.Equal(JsonValueKind.Array, snapshot.GetProperty("status").GetProperty("entries").ValueKind);
        }
        finally
        {
            Directory.Delete(repo, recursive: true);
        }
    }
}
