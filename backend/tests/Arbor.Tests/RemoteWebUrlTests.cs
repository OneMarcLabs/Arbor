using Arbor.Domain;

namespace Arbor.Tests;

public class RemoteWebUrlTests
{
    [Theory]
    [InlineData("https://gitlab.example.test/acme/platform/docs.git", "https://gitlab.example.test/acme/platform/docs")]
    [InlineData("https://gitlab.example.test/acme/platform/docs", "https://gitlab.example.test/acme/platform/docs")]
    [InlineData("https://oauth2:secret@gitlab.example.test/acme/docs.git", "https://gitlab.example.test/acme/docs")]
    [InlineData("http://gitlab.example.test:8080/acme/docs.git", "http://gitlab.example.test:8080/acme/docs")]
    [InlineData("git@gitlab.example.test:acme/platform/docs.git", "https://gitlab.example.test/acme/platform/docs")]
    [InlineData("ssh://git@gitlab.example.test:2222/acme/docs.git", "https://gitlab.example.test/acme/docs")]
    [InlineData("https://gitlab.example.test/acme/handbook.wiki.git", "https://gitlab.example.test/acme/handbook/-/wikis/home")]
    [InlineData("git@gitlab.example.test:acme/handbook.wiki.git", "https://gitlab.example.test/acme/handbook/-/wikis/home")]
    public void DerivesTheWebAddress(string remote, string expected) => Assert.Equal(expected, RemoteWebUrl.From(remote));

    [Theory]
    [InlineData("/srv/git/project.git")]
    [InlineData("../relative/project.git")]
    [InlineData("file:///srv/git/project.git")]
    [InlineData("https://gitlab.example.test/")]
    [InlineData("javascript:alert(1)")]
    public void RefusesRemotesWithoutAWebAddress(string remote) => Assert.Null(RemoteWebUrl.From(remote));
}
