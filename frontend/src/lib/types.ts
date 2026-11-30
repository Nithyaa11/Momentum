/** Shapes returned by the API. Mirror backend/app/schemas. */

export type Outcome = 'done' | 'partial' | 'skipped'
export type SkipReason = 'too_tired' | 'out_of_time' | 'forgot' | 'not_important' | 'other'

export type TaskSummary = { id: number; goal_id: number | null; title: string; category: string }

export type Completion = {
  outcome: Outcome
  actual_minutes: number
  skip_reason: SkipReason | null
  note: string | null
  completed_at: string
}

export type PlanItem = {
  id: number
  position: number
  scheduled_start: string | null // "HH:MM:SS"
  planned_minutes: number
  reason: string | null
  task: TaskSummary
  completion: Completion | null
}

export type Plan = {
  id: number
  date: string // "YYYY-MM-DD"
  status: 'proposed' | 'accepted'
  rationale: string | null
  items: PlanItem[]
}

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night'
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

export type Me = {
  id: number
  name: string
  timezone: string
  availability: Partial<Record<Weekday, number>> // free minutes per day
  best_time_of_day: TimeOfDay | null
  onboarded_at: string | null
  onboarded: boolean
}

export type OnboardingIn = {
  name: string
  timezone: string
  availability: Record<Weekday, number>
  best_time_of_day: TimeOfDay
  goals: { title: string; category: string }[]
}
