namespace Arbor.Application;

public readonly record struct Unit;

/// <summary>A single application operation. The host exposes each one under the name of its input type.</summary>
public interface IUseCase<in TInput, TOutput>
{
    Task<TOutput> ExecuteAsync(TInput input, CancellationToken ct);
}

/// <summary>Base class for use cases that return nothing.</summary>
public abstract class CommandUseCase<TInput> : IUseCase<TInput, Unit>
{
    public async Task<Unit> ExecuteAsync(TInput input, CancellationToken ct)
    {
        await RunAsync(input, ct);
        return default;
    }

    protected abstract Task RunAsync(TInput input, CancellationToken ct);
}
