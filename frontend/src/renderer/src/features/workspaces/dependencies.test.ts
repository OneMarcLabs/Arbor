import { describe, expect, it } from 'vitest'
import { byReach, matching, repositoryName, withRelated, type RepositoryDependencies } from './dependencies'

const link = (repository: string, ...packages: string[]) => ({ repository, packages })
const core: RepositoryDependencies = { repository: '/r/core', dependsOn: [], usedBy: [link('/r/billing', 'Core.Domain'), link('/r/web', 'Core.Domain')] }
const billing: RepositoryDependencies = { repository: '/r/billing', dependsOn: [link('/r/core', 'Core.Domain')], usedBy: [link('/r/web', 'Billing.Client')] }
const web: RepositoryDependencies = { repository: '/r/web', dependsOn: [link('/r/billing', 'Billing.Client'), link('/r/core', 'Core.Domain')], usedBy: [] }

describe('repositoryName', () => {
  it('is the last folder, whatever the separators', () => {
    expect(repositoryName('/r/Billing Domain')).toBe('Billing Domain')
    expect(repositoryName('C:\\r\\web\\')).toBe('web')
  })
})

describe('withRelated', () => {
  it('lists a repository with what it needs and what needs it, once each', () => {
    expect(withRelated(billing)).toEqual(['/r/billing', '/r/core', '/r/web'])
    expect(withRelated({ repository: '/r/a', dependsOn: [link('/r/b', 'x')], usedBy: [link('/r/b', 'y')] })).toEqual(['/r/a', '/r/b'])
  })
})

describe('byReach', () => {
  it('puts the most depended-upon first and does not change the list it is given', () => {
    const given = [web, billing, core]
    expect(byReach(given).map((entry) => entry.repository)).toEqual(['/r/core', '/r/billing', '/r/web'])
    expect(given[0]).toBe(web)
  })
})

describe('matching', () => {
  it('finds by repository name or by a package of a link', () => {
    expect(matching([core, billing, web], 'BILL').map((entry) => entry.repository)).toEqual(['/r/billing', '/r/web'])
    expect(matching([core, billing, web], 'core.domain')).toHaveLength(3)
    expect(matching([core, billing, web], '  ')).toHaveLength(3)
    expect(matching([core, billing, web], 'nothing')).toEqual([])
  })
})
