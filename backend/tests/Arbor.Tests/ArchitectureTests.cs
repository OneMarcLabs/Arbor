using Arbor.Application;
using Arbor.Domain;
using Arbor.Infrastructure;
using NetArchTest.Rules;

namespace Arbor.Tests;

public class ArchitectureTests
{
    [Fact]
    public void DomainDependsOnNoOtherLayer()
    {
        var result = Types.InAssembly(typeof(GraphLayout).Assembly).ShouldNot()
            .HaveDependencyOnAny("Arbor.Application", "Arbor.Infrastructure", "Arbor.Host.JsonRpc", "StreamJsonRpc", "System.Diagnostics.Process", "System.IO.File")
            .GetResult();
        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    [Fact]
    public void ApplicationDependsOnlyOnDomain()
    {
        var result = Types.InAssembly(typeof(IUseCase<,>).Assembly).ShouldNot()
            .HaveDependencyOnAny("Arbor.Infrastructure", "Arbor.Host.JsonRpc", "StreamJsonRpc", "System.Diagnostics.Process", "System.IO.File")
            .GetResult();
        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    [Fact]
    public void InfrastructureDoesNotDependOnTheHost()
    {
        var result = Types.InAssembly(typeof(DependencyInjection).Assembly).ShouldNot()
            .HaveDependencyOnAny("Arbor.Host.JsonRpc", "StreamJsonRpc")
            .GetResult();
        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }
}
