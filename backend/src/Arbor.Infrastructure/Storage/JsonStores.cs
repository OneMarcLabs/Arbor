using System.Text.Json;
using Arbor.Application;
using Arbor.Domain;

namespace Arbor.Infrastructure.Storage;

public sealed record AppDataLocation(string Directory)
{
    public static AppDataLocation FromEnvironment() =>
        new(Environment.GetEnvironmentVariable("ARBOR_DATA_DIR")
            ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "arbor"));
}

/// <summary>Stores a list as a JSON file, serialising updates and replacing the file atomically.</summary>
public sealed class JsonListFile<T>(string path)
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task<IReadOnlyList<T>> ReadAsync(CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            return await LoadAsync(ct);
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task<IReadOnlyList<T>> UpdateAsync(Func<IReadOnlyList<T>, IReadOnlyList<T>> change, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            var updated = change(await LoadAsync(ct));
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var temporary = $"{path}.{Guid.NewGuid():N}.tmp";
            await File.WriteAllTextAsync(temporary, JsonSerializer.Serialize(updated, Options), ct);
            File.Move(temporary, path, overwrite: true);
            return updated;
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<IReadOnlyList<T>> LoadAsync(CancellationToken ct) =>
        File.Exists(path)
            ? JsonSerializer.Deserialize<List<T>>(await File.ReadAllTextAsync(path, ct), Options) ?? []
            : [];
}

public sealed class JsonWorkspaceStore(AppDataLocation location) : IWorkspaceStore
{
    private readonly JsonListFile<Workspace> _file = new(Path.Combine(location.Directory, "workspaces.json"));

    public Task<IReadOnlyList<Workspace>> GetAllAsync(CancellationToken ct) => _file.ReadAsync(ct);
    public Task<IReadOnlyList<Workspace>> UpdateAsync(Func<IReadOnlyList<Workspace>, IReadOnlyList<Workspace>> change, CancellationToken ct) => _file.UpdateAsync(change, ct);
}

public sealed class JsonSettingsStore(AppDataLocation location) : ISettingsStore
{
    // A one-item list reuses the file's locking and atomic replacement.
    private readonly JsonListFile<AppSettings> _file = new(Path.Combine(location.Directory, "settings.json"));

    public async Task<AppSettings> GetAsync(CancellationToken ct) => (await _file.ReadAsync(ct)).FirstOrDefault() ?? new AppSettings();

    public Task SaveAsync(AppSettings settings, CancellationToken ct) => _file.UpdateAsync(_ => [settings], ct);
}

public sealed class JsonAccountStore(AppDataLocation location) : IAccountStore
{
    private readonly JsonListFile<Account> _file = new(Path.Combine(location.Directory, "accounts.json"));

    public Task<IReadOnlyList<Account>> GetAllAsync(CancellationToken ct) => _file.ReadAsync(ct);
    public Task<IReadOnlyList<Account>> UpdateAsync(Func<IReadOnlyList<Account>, IReadOnlyList<Account>> change, CancellationToken ct) => _file.UpdateAsync(change, ct);
}
