import { formatMinutes } from '@/lib/format'
import type { Outcome, PlanItem, SkipReason } from '@/lib/types'

/** Reasons in the order people pick them most. Wording is neutral on purpose: no guilt. */
export const SKIP_REASONS: Record<SkipReason, string> = {
  too_tired: 'Too tired',
  out_of_time: 'Ran out of time',
  forgot: 'Forgot',
  not_important: 'Not important anymore',
  other: 'Something else',
}

export const OUTCOME_LABELS: Record<Outcome, string> = {
  done: 'Done',
  partial: 'Partly done',
  skipped: 'Couldn’t do it',
}

/** Rounds to the nearest 5 minutes, at least 5. */
export function roundTo5(minutes: number): number {
  return Math.max(5, Math.round(minutes / 5) * 5)
}

/** Sensible starting time for the picker, so most check-ins need no adjusting. */
export function defaultMinutes(
  outcome: Exclude<Outcome, 'skipped'>,
  planned: number,
  timerMinutes?: number,
): number {
  if (timerMinutes && timerMinutes > 0) return timerMinutes
  return outcome === 'done' ? planned : roundTo5(planned / 2)
}

/** One line for a check-in, e.g. "Done · took 50 min" or "Skipped · Too tired". */
export function describeCheckIn(item: PlanItem): string | null {
  const c = item.completion
  if (!c) return null
  if (c.outcome === 'done') {
    return c.actual_minutes === item.planned_minutes
      ? 'Done'
      : `Done · took ${formatMinutes(c.actual_minutes)}`
  }
  if (c.outcome === 'partial') {
    return `Partly done · ${formatMinutes(c.actual_minutes)} of ${formatMinutes(item.planned_minutes)}`
  }
  return `Skipped · ${c.skip_reason ? SKIP_REASONS[c.skip_reason] : 'no reason given'}`
}
