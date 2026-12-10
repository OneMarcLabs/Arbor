using System.Text.Json;
using Arbor.Application;
using Arbor.Domain;
using Arbor.Host.JsonRpc;
using Arbor.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using StreamJsonRpc;

var progress = new RpcBatchProgressSink();
var services = new ServiceCollection();
services.AddArborInfrastructure();
services.AddSingleton<IBatchProgressSink>(progress);
var registrations = UseCaseDispatcher.Discover(services, typeof(IUseCase<,>).Assembly);
await using var provider = services.BuildServiceProvider();
var dispatcher = new UseCaseDispatcher(provider, registrations);

// Stdout carries the protocol, so nothing else may write to it.
var formatter = new SystemTextJsonFormatter { JsonSerializerOptions = UseCaseDispatcher.JsonOptions };
var transport = new HeaderDelimitedMessageHandler(Console.OpenStandardOutput(), Console.OpenStandardInput(), formatter);
using var rpc = new JsonRpc(transport);
rpc.AddLocalRpcMethod("invoke", new Func<string, JsonElement, CancellationToken, Task<JsonElement>>(dispatcher.InvokeAsync));
progress.Attach(rpc);
rpc.StartListening();
await rpc.Completion;

internal sealed class RpcBatchProgressSink : IBatchProgressSink
{
    private JsonRpc? _rpc;

    public void Attach(JsonRpc rpc) => _rpc = rpc;

    public void Report(BatchProgress progress) =>
        _ = _rpc?.NotifyAsync("batch.progress", JsonSerializer.SerializeToElement(progress, UseCaseDispatcher.JsonOptions));
}
