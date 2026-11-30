import type { Choice } from '@/components/ChoiceGroup'

/** Goal categories, stored lowercase. Also used for per-category estimate accuracy later. */
export const CATEGORIES = ['learning', 'fitness', 'career', 'project', 'health', 'personal']

export const PRIORITY_LABELS: Record<number, string> = { 1: 'High', 2: 'Medium', 3: 'Low' }

export function categoryLabel(category: string): string {
  return category.charAt(0).toUpperCase() + category.slice(1)
}

/** Category pills; keeps a goal's own category even if it isn't one of the defaults. */
export function categoryChoices(current?: string): Choice[] {
  const values = current && !CATEGORIES.includes(current) ? [...CATEGORIES, current] : CATEGORIES
  return values.map((value) => ({ value, label: categoryLabel(value) }))
}

/** "YYYY-MM-DD" → local Date (not UTC midnight, which can shift the day). */
function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Friendly target date line, e.g. "By Jan 12 · 43 days left". Never scolds. */
export function describeTarget(day: string): string {
  const target = parseDay(day)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Math.round((target.getTime() - today.getTime()) / 86_400_000)
  const label = target.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(target.getFullYear() !== today.getFullYear() && { year: 'numeric' }),
  })
  if (days > 1) return `By ${label} · ${days} days left`
  if (days === 1) return `By ${label} · tomorrow`
  if (days === 0) return `By today`
  return `Target was ${label}`
}
