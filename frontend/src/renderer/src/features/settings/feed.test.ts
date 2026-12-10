import { describe, expect, it } from 'vitest'
import { feedUrlProblem } from './feed'

describe('feedUrlProblem', () => {
  it('accepts an empty value and plain web addresses', () => {
    expect(feedUrlProblem('')).toBeNull()
    expect(feedUrlProblem('  ')).toBeNull()
    expect(feedUrlProblem('https://mirror.example.com/arbor/')).toBeNull()
    expect(feedUrlProblem('http://10.0.0.5:8081/repository/arbor')).toBeNull()
  })

  it('rejects other schemes, credentials and incomplete addresses', () => {
    expect(feedUrlProblem('ftp://mirror.example.com/')).toMatch(/http/)
    expect(feedUrlProblem('https://user:pw@mirror.example.com/')).toMatch(/credentials/)
    expect(feedUrlProblem('mirror.example.com/arbor')).toMatch(/full address/)
  })
})
