using System.Text.Json;
using Arbor.Application;
using Arbor.Domain;

namespace Arbor.Infrastructure.Storage;

/// <summary>
/// Reads a rule set from JSON. Comments and trailing commas are allowed, so the file can be
/// documented and versioned like code. Errors name the file, and the line or field at fault.
/// </summary>
public sealed class JsonRuleFileReader : IRuleFileReader
{
    private static readonly JsonDocumentOptions Options = new() { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };

    public async Task<WorkspaceRuleSet> ReadAsync(string path, CancellationToken ct)
    {
        if (!File.Exists(path))
        {
            throw new OperationFailedException($"Rules file not found: {path}");
        }

        try
        {
            using var document = JsonDocument.Parse(await File.ReadAllTextAsync(path, ct), Options);
            return Parse(document.RootElement, Path.GetDirectoryName(Path.GetFullPath(path))!);
        }
        catch (JsonException error)
        {
            throw new OperationFailedException($"{Path.GetFileName(path)}: invalid JSON at line {error.LineNumber + 1}: {error.Message}");
        }
        catch (FormatException error)
        {
            throw new OperationFailedException($"{Path.GetFileName(path)}: {error.Message}");
        }
    }

    private static WorkspaceRuleSet Parse(JsonElement root, string folder)
    {
        if (root.ValueKind != JsonValueKind.Object)
        {
            throw new FormatException("the file must contain one JSON object.");
        }

        var rootPath = Text(root, "root", "root");
        var rules = root.TryGetProperty("rules", out var list) && list.ValueKind == JsonValueKind.Array
            ? list.EnumerateArray().Select((rule, index) => Rule(rule, $"rules[{index}]")).ToList()
            : throw new FormatException("\"rules\" must be a list.");

        UnmatchedTarget? unmatched = null;
        if (root.TryGetProperty("unmatched", out var target) && target.ValueKind != JsonValueKind.Null)
        {
            unmatched = new UnmatchedTarget(Text(target, "workspace", "unmatched.workspace"), Text(target, "group", "unmatched.group"));
        }

        return new WorkspaceRuleSet(Path.GetFullPath(rootPath, folder), rules, unmatched);
    }

    private static WorkspaceRule Rule(JsonElement rule, string where)
    {
        if (!rule.TryGetProperty("match", out var match))
        {
            throw new FormatException($"{where}.match is required.");
        }

        IReadOnlyList<string> patterns = match.ValueKind switch
        {
            JsonValueKind.String => [match.GetString()!],
            JsonValueKind.Array when match.EnumerateArray().All(item => item.ValueKind == JsonValueKind.String) => match.EnumerateArray().Select(item => item.GetString()!).ToList(),
            _ => throw new FormatException($"{where}.match must be a text or a list of texts.")
        };
        return new WorkspaceRule(patterns, Text(rule, "workspace", $"{where}.workspace"), Text(rule, "group", $"{where}.group"));
    }

    private static string Text(JsonElement element, string name, string where) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString())
            ? value.GetString()!
            : throw new FormatException($"\"{where}\" is required and must be a text.");
}
