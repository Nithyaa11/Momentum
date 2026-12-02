import { describe, expect, it } from 'vitest'

import { formatClockDuration, formatDay, formatMinutes } from '@/lib/format'

describe('formatMinutes', () => {
  it.each([
    [0, 'None'],
    [15, '15 min'],
    [60, '1 h'],
    [90, '1 h 30'],
    [185, '3 h 5'],
  ])('%i → %s', (minutes, expected) => {
    expect(formatMinutes(minutes)).toBe(expected)
  })
})

describe('formatClockDuration', () => {
  it.each([
    [0, '0:00'],
    [59_999, '0:59'],
    [30 * 60_000, '30:00'],
    [62 * 60_000 + 5_000, '1:02:05'],
  ])('%i ms → %s', (ms, expected) => {
    expect(formatClockDuration(ms)).toBe(expected)
  })
})

describe('formatDay', () => {
  it('reads the date as local, so it never shifts a day', () => {
    const expected = new Date(2026, 11, 1).toLocaleDateString(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    })
    expect(formatDay('2026-12-01')).toBe(expected)
  })
})
