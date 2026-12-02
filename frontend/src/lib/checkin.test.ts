import { describe, expect, it } from 'vitest'

import { defaultMinutes, describeCheckIn, roundTo5 } from '@/lib/checkin'
import type { Completion, PlanItem } from '@/lib/types'

function item(completion: Partial<Completion> | null, planned = 40): PlanItem {
  return {
    id: 1,
    position: 0,
    scheduled_start: null,
    planned_minutes: planned,
    reason: null,
    task: { id: 1, goal_id: null, title: 'SQL', category: 'learning' },
    completion: completion && {
      outcome: 'done',
      actual_minutes: planned,
      skip_reason: null,
      note: null,
      completed_at: '2026-12-02T19:00:00Z',
      ...completion,
    },
  }
}

describe('defaultMinutes', () => {
  it('prefers the timer', () => {
    expect(defaultMinutes('done', 40, 52)).toBe(52)
    expect(defaultMinutes('partial', 40, 12)).toBe(12)
  })

  it('uses the plan for done and half of it for partial', () => {
    expect(defaultMinutes('done', 40)).toBe(40)
    expect(defaultMinutes('partial', 40)).toBe(20)
    expect(defaultMinutes('partial', 35)).toBe(20) // 17.5 → nearest 5
  })
})

describe('roundTo5', () => {
  it('rounds to 5 and never goes below 5', () => {
    expect(roundTo5(22)).toBe(20)
    expect(roundTo5(23)).toBe(25)
    expect(roundTo5(1)).toBe(5)
  })
})

describe('describeCheckIn', () => {
  it('is null before a check-in', () => {
    expect(describeCheckIn(item(null))).toBeNull()
  })

  it('mentions the real time only when it differs from the plan', () => {
    expect(describeCheckIn(item({ outcome: 'done', actual_minutes: 40 }))).toBe('Done')
    expect(describeCheckIn(item({ outcome: 'done', actual_minutes: 50 }))).toBe(
      'Done · took 50 min',
    )
  })

  it('describes partial and skipped check-ins', () => {
    expect(describeCheckIn(item({ outcome: 'partial', actual_minutes: 25 }))).toBe(
      'Partly done · 25 min of 40 min',
    )
    expect(
      describeCheckIn(item({ outcome: 'skipped', actual_minutes: 0, skip_reason: 'too_tired' })),
    ).toBe('Skipped · Too tired')
  })
})
