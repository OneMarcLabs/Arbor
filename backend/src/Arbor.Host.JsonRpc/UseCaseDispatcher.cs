using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using Arbor.Application;
using UseCases = Arbor.Application.UseCases;
using Microsoft.Extensions.DependencyInjection;

namespace Arbor.Host.JsonRpc;

/// <summary>Exposes every use case in an assembly by the name of its input type.</summary>
public sealed class UseCaseDispatcher
{
    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.KebabCaseLower) }
    };

    private delegate Task<JsonElement> Invoker(IServiceProvider services, JsonElement input, CancellationToken ct);

    private readonly IServiceProvider _services;
    private readonly Dictionary<string, Invoker> _invokers;

    public UseCaseDispatcher(IServiceProvider services, IEnumerable<UseCaseRegistration> registrations)
    {
        _services = services;
        _invokers = registrations.ToDictionary(registration => registration.Name, registration => BuildInvoker(registration));
    }

    public IReadOnlyCollection<string> UseCaseNames => _invokers.Keys;

    public Task<JsonElement> InvokeAsync(string useCase, JsonElement input, CancellationToken ct) =>
        _invokers.TryGetValue(useCase, out var invoker)
            ? invoker(_services, input, ct)
            : throw new ArgumentException($"Unknown use case: {useCase}");

    /// <summary>Finds concrete use cases and registers them in the container.</summary>
    public static IReadOnlyList<UseCaseRegistration> Discover(IServiceCollection services, Assembly assembly)
    {
        var registrations = new List<UseCaseRegistration>();
        services.AddSingleton<UseCases.RepoFactsReader>();
        services.AddSingleton<UseCases.WorkspaceRulePlanner>();
        services.AddSingleton<UseCases.WorkspaceGraphReader>();
        foreach (var type in assembly.GetTypes().Where(type => type is { IsClass: true, IsAbstract: false }))
        {
            if (typeof(IBatchOperation).IsAssignableFrom(type))
            {
                services.AddSingleton(typeof(IBatchOperation), type);
                continue;
            }

            var contract = type.GetInterfaces().FirstOrDefault(candidate => candidate.IsGenericType && candidate.GetGenericTypeDefinition() == typeof(IUseCase<,>));
            if (contract is null)
            {
                continue;
            }

            services.AddSingleton(contract, type);
            var arguments = contract.GetGenericArguments();
            registrations.Add(new UseCaseRegistration(arguments[0].Name, arguments[0], arguments[1]));
        }

        return registrations;
    }

    private static Invoker BuildInvoker(UseCaseRegistration registration)
    {
        var factory = typeof(UseCaseDispatcher).GetMethod(nameof(CreateInvoker), BindingFlags.NonPublic | BindingFlags.Static)!;
        return (Invoker)factory.MakeGenericMethod(registration.Input, registration.Output).Invoke(null, null)!;
    }

    private static Invoker CreateInvoker<TInput, TOutput>() => async (services, element, ct) =>
    {
        var input = element.Deserialize<TInput>(JsonOptions) ?? throw new ArgumentException($"Missing input for {typeof(TInput).Name}");
        var output = await services.GetRequiredService<IUseCase<TInput, TOutput>>().ExecuteAsync(input, ct);
        return JsonSerializer.SerializeToElement(output, JsonOptions);
    };
}

public sealed record UseCaseRegistration(string Name, Type Input, Type Output);
