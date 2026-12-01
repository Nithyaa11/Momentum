/** 45 → "45 min", 60 → "1 h", 90 → "1 h 30", 0 → "None" */
export function formatMinutes(minutes: number): string {
  if (minutes === 0) return 'None'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest ? `${hours} h ${rest}` : `${hours} h`
}

/** "19:00:00" → "7:00 PM" or "19:00", following the user's locale */
export function formatClock(time: string): string {
  const [h, m] = time.split(':').map(Number)
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** "2026-12-01" → "Tuesday, 1 December" (locale order), read as a local date */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}
