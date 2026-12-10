namespace Arbor.Domain;

public sealed class DomainException(string message) : Exception(message);

/// <summary>A revision or ref name that git cannot mistake for a command-line option.</summary>
public readonly record struct RefName
{
    public string Value { get; }

    public RefName(string value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.StartsWith('-'))
        {
            throw new DomainException($"Invalid ref name: {value}");
        }

        Value = value;
    }

    public override string ToString() => Value;
}
