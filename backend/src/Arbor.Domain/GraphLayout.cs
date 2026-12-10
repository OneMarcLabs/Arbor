namespace Arbor.Domain;

/// <summary>Assigns commits to lanes. Commits must be ordered children before parents.</summary>
public static class GraphLayout
{
    public static IReadOnlyList<GraphRow> Compute(IReadOnlyList<Commit> commits)
    {
        var lanes = new List<string?>();
        var rows = new List<GraphRow>(commits.Count);

        foreach (var commit in commits)
        {
            var before = lanes.ToArray();

            var lane = lanes.IndexOf(commit.Hash);
            if (lane < 0)
            {
                lane = AllocateLane(lanes);
            }

            lanes[lane] = null;
            for (var i = 0; i < lanes.Count; i++)
            {
                if (lanes[i] == commit.Hash)
                {
                    lanes[i] = null;
                }
            }

            for (var index = 0; index < commit.Parents.Count; index++)
            {
                var parent = commit.Parents[index];
                var existing = lanes.IndexOf(parent);
                if (index == 0 && (existing < 0 || existing > lane))
                {
                    // Stay in this lane so long-lived lines remain on the left; duplicate
                    // lanes waiting for the same parent merge when that parent is reached.
                    lanes[lane] = parent;
                }
                else if (existing < 0)
                {
                    lanes[AllocateLane(lanes)] = parent;
                }
            }

            rows.Add(BuildRow(commit, lane, before, lanes));
            TrimTrailingEmpty(lanes);
        }

        return rows;
    }

    private static GraphRow BuildRow(Commit commit, int lane, string?[] before, List<string?> after)
    {
        var top = new List<GraphEdge>();
        for (var i = 0; i < before.Length; i++)
        {
            if (before[i] is { } expected)
            {
                top.Add(new GraphEdge(i, expected == commit.Hash ? lane : i));
            }
        }

        var bottom = new List<GraphEdge>();
        for (var i = 0; i < after.Count; i++)
        {
            if (after[i] is { } expected && i < before.Length && before[i] == expected && expected != commit.Hash)
            {
                bottom.Add(new GraphEdge(i, i));
            }
        }

        foreach (var parent in commit.Parents)
        {
            bottom.Add(new GraphEdge(lane, after[lane] == parent ? lane : after.IndexOf(parent)));
        }

        return new GraphRow(commit, lane, top, bottom, Math.Max(Math.Max(after.Count, before.Length), lane + 1));
    }

    private static int AllocateLane(List<string?> lanes)
    {
        var free = lanes.IndexOf(null);
        if (free >= 0)
        {
            return free;
        }

        lanes.Add(null);
        return lanes.Count - 1;
    }

    private static void TrimTrailingEmpty(List<string?> lanes)
    {
        while (lanes.Count > 0 && lanes[^1] is null)
        {
            lanes.RemoveAt(lanes.Count - 1);
        }
    }
}
