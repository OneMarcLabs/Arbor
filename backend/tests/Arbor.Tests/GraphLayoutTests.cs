using Arbor.Domain;

namespace Arbor.Tests;

public class GraphLayoutTests
{
    private static Commit C(string hash, params string[] parents) => new(hash, parents, "a", "a@example.test", 0, [], hash);

    private static int[] Lanes(IReadOnlyList<GraphRow> rows) => rows.Select(row => row.Lane).ToArray();

    [Fact]
    public void KeepsLinearHistoryInOneLane()
    {
        var rows = GraphLayout.Compute([C("c", "b"), C("b", "a"), C("a")]);
        Assert.Equal([0, 0, 0], Lanes(rows));
        Assert.Empty(rows[0].TopEdges);
        Assert.Equal([new GraphEdge(0, 0)], rows[0].BottomEdges);
        Assert.Empty(rows[2].BottomEdges);
    }

    [Fact]
    public void OpensLaneForMergeParentAndClosesItAtForkPoint()
    {
        var rows = GraphLayout.Compute([C("m", "b", "f"), C("f", "a"), C("b", "a"), C("a")]);
        Assert.Equal([0, 1, 0, 0], Lanes(rows));
        Assert.Equal([new GraphEdge(0, 0), new GraphEdge(0, 1)], rows[0].BottomEdges);
        Assert.Equal([new GraphEdge(0, 0), new GraphEdge(1, 0)], rows[3].TopEdges);
    }

    [Fact]
    public void JoinsLowerLaneWhenFirstParentIsAlreadyExpected()
    {
        var rows = GraphLayout.Compute([C("x", "a"), C("y", "a"), C("a")]);
        Assert.Equal([0, 1, 0], Lanes(rows));
        Assert.Contains(new GraphEdge(1, 0), rows[1].BottomEdges);
        Assert.Equal([new GraphEdge(0, 0)], rows[2].TopEdges);
    }

    [Fact]
    public void PlacesUnrelatedRootsWithoutTouchingActiveLanes()
    {
        var rows = GraphLayout.Compute([C("a"), C("b")]);
        Assert.Equal([0, 0], Lanes(rows));
        Assert.Empty(rows[1].TopEdges);
    }
}
