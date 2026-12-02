import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { categoryChoices, CATEGORIES, describeTarget } from '@/lib/goals'

describe('describeTarget', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 1, 22, 30)) // late evening, local time
  })
  afterEach(() => vi.useRealTimers())

  it('counts whole days left', () => {
    expect(describeTarget('2026-12-11')).toMatch(/· 10 days left$/)
  })

  it('handles tomorrow and today', () => {
    expect(describeTarget('2026-12-02')).toMatch(/· tomorrow$/)
    expect(describeTarget('2026-12-01')).toBe('By today')
  })

  it('never scolds when the date has passed', () => {
    const text = describeTarget('2026-11-20')
    expect(text).toMatch(/^Target was /)
    expect(text).not.toMatch(/overdue|late|missed/i)
  })

  it('shows the year only when it differs', () => {
    expect(describeTarget('2027-01-08')).toContain('2027')
    expect(describeTarget('2026-12-20')).not.toContain('2026')
  })
})

describe('categoryChoices', () => {
  it('lists the default categories', () => {
    expect(categoryChoices().map((c) => c.value)).toEqual(CATEGORIES)
  })

  it("keeps a goal's own category when it isn't a default", () => {
    const values = categoryChoices('music').map((c) => c.value)
    expect(values).toContain('music')
    expect(categoryChoices('music').at(-1)?.label).toBe('Music')
  })
})
