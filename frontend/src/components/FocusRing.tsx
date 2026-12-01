import { formatClockDuration } from '@/lib/format'
import { cn } from '@/lib/utils'

const SIZE = 224
const STROKE = 8
const RADIUS = (SIZE - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** Countdown ring for the planned time. Past the plan it counts up, calmly. */
export function FocusRing({
  elapsedMs,
  plannedMinutes,
  paused,
}: {
  elapsedMs: number
  plannedMinutes: number
  paused: boolean
}) {
  const plannedMs = plannedMinutes * 60_000
  const over = elapsedMs > plannedMs
  const progress = Math.min(1, elapsedMs / plannedMs)
  const shown = over ? elapsedMs - plannedMs : plannedMs - elapsedMs

  return (
    <div className="relative mx-auto grid size-56 place-items-center" role="timer" aria-live="off">
      <svg width={SIZE} height={SIZE} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          className="stroke-secondary"
        />
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
          className={cn(
            'stroke-primary transition-[stroke-dashoffset] duration-1000 ease-linear',
            paused && 'opacity-40',
          )}
        />
      </svg>
      <div className="text-center">
        <p
          className={cn(
            'text-5xl font-semibold tabular-nums tracking-tight',
            paused && 'text-muted-foreground',
          )}
        >
          {over && '+'}
          {formatClockDuration(shown)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {paused
            ? 'Paused'
            : over
              ? 'past the plan, that’s fine'
              : `left of ${plannedMinutes} min`}
        </p>
      </div>
    </div>
  )
}
