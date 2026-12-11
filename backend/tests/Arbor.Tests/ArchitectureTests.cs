using Arbor.Application;
using Arbor.Domain;
using Arbor.Infrastructure;
using NetArchTest.Rules;

namespace Arbor.Tests;

public class ArchitectureTests
{
    // A coverage run adds its own tracker type to each assembly; it is not part of the layer.
    private static PredicateList Production(System.Reflection.Assembly assembly) => Types.InAssembly(assembly).That().DoNotResideInNamespace("Coverlet");

    [Fact]
    public void DomainDependsOnNoOtherLayer()
    {
        var result = Production(typeof(GraphLayout).Assembly).ShouldNot()
            .HaveDependencyOnAny("Arbor.Application", "Arbor.Infrastructure", "Arbor.Host.JsonRpc", "StreamJsonRpc", "System.Diagnostics.Process", "System.IO.File")
            .GetResult();
        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    [Fact]
    public void ApplicationDependsOnlyOnDomain()
    {
        var result = Production(typeof(IUseCase<,>).Assembly).ShouldNot()
            .HaveDependencyOnAny("Arbor.Infrastructure", "Arbor.Host.JsonRpc", "StreamJsonRpc", "System.Diagnostics.Process", "System.IO.File")
            .GetResult();
        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    [Fact]
    public void InfrastructureDoesNotDependOnTheHost()
    {
        var result = Production(typeof(DependencyInjection).Assembly).ShouldNot()
            .HaveDependencyOnAny("Arbor.Host.JsonRpc", "StreamJsonRpc")
            .GetResult();
        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }
}
