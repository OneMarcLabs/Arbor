using Arbor.Infrastructure.System;

namespace Arbor.Tests;

public sealed class EditorLauncherTests
{
    [Fact]
    public void RunsCodeDirectlyOutsideWindows()
    {
        var command = VsCodeLauncher.EditorCommand(windows: false, "/work/my repo");
        Assert.Equal("code", command.FileName);
        Assert.Equal(["/work/my repo"], command.ArgumentList);
    }

    [Fact]
    public void RunsTheCodeScriptThroughCmdOnWindows()
    {
        var command = VsCodeLauncher.EditorCommand(windows: true, @"C:\work\my repo");
        Assert.Equal("cmd.exe", command.FileName);
        Assert.Equal(["/d", "/c", "code", @"C:\work\my repo"], command.ArgumentList);
        Assert.False(command.UseShellExecute);
    }
}
