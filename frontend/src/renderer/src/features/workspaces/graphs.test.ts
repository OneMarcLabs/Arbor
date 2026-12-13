import { describe, expect, it, vi } from 'vitest'

vi.mock('../../stores/ui', () => ({ useUi: { getState: () => ({ notify: vi.fn(), showError: vi.fn() }) } }))
vi.mock('../../api', () => ({ api: {}, errorMessage: (error: unknown) => String(error), rpc: vi.fn() }))

import { buildSummary, graphSummary, pendingGraphs, type WorkspaceGraphs } from './graphs'

const graphs = (current: number, stale: number, missing: number, unavailable = 0): WorkspaceGraphs => ({ repositories: current + stale + missing + unavailable, current, stale, missing, unavailable, graphs: [] })

describe('pendingGraphs', () => {
  it('counts the missing and the stale, and nothing before the state is known', () => {
    expect(pendingGraphs(graphs(4, 2, 3))).toBe(5)
    expect(pendingGraphs(graphs(4, 0, 0))).toBe(0)
    expect(pendingGraphs(null)).toBe(0)
  })
})

describe('graphSummary', () => {
  it('names only the states that have graphs', () => {
    expect(graphSummary(graphs(12, 3, 5))).toBe('12 current, 3 stale, 5 missing of 20')
    expect(graphSummary(graphs(7, 0, 0))).toBe('7 current of 7')
    expect(graphSummary(graphs(0, 0, 4))).toBe('4 missing of 4')
    expect(graphSummary(graphs(17, 0, 0, 1))).toBe('17 current, 1 without a commit of 18')
    expect(pendingGraphs(graphs(17, 0, 0, 1))).toBe(0)
  })

  it('says so when there is nothing to graph', () => {
    expect(graphSummary(graphs(0, 0, 0))).toBe('This workspace has no repositories.')
  })
})

describe('buildSummary', () => {
  it('says how many were built and how many failed', () => {
    expect(buildSummary({ built: 1, failed: [] })).toBe('1 code graph built.')
    expect(buildSummary({ built: 3, failed: [{ repository: '/r/a', message: 'x' }] })).toBe('3 code graphs built, 1 failed.')
    expect(buildSummary({ built: 0, failed: [] })).toBe('The code graphs were already up to date.')
  })
})
