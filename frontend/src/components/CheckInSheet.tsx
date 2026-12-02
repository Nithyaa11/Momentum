import type { LucideIcon } from 'lucide-react'
import { Check, CircleDot, CircleMinus, Minus, Plus, Undo2 } from 'lucide-react'
import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { ResponsiveDialog } from '@/components/ui/responsive-dialog'
import { Textarea } from '@/components/ui/textarea'
import { useCheckInFlow } from '@/hooks/useCheckInFlow'
import { defaultMinutes, OUTCOME_LABELS, SKIP_REASONS } from '@/lib/checkin'
import { formatMinutes } from '@/lib/format'
import { notify } from '@/lib/notify'
import { type CheckInBody, useUndoCheckIn } from '@/lib/queries'
import { onRadioGroupKeyDown, radioTabIndex } from '@/lib/radio'
import type { Outcome, PlanItem, SkipReason } from '@/lib/types'
import { cn } from '@/lib/utils'

type Props = {
  item: PlanItem
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Pre-select an outcome, e.g. "partial" from a timer that was stopped early */
  initialOutcome?: Outcome
  /** Minutes measured by the focus timer, used as the default time */
  timerMinutes?: number
  /** Called once the check-in is saved (e.g. to clear the timer) */
  onSaved?: () => void
}

/**
 * Check in on one step in under 5 seconds:
 * - Couldn't do it: tap the outcome, tap a reason. Saved.
 * - Done / Partly: tap the outcome, the time is already filled in, tap Save.
 * The list updates instantly; an Undo toast covers mistakes.
 */
export function CheckInSheet({ item, open, onOpenChange, ...rest }: Props) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={item.task.title}
      description={`Planned ${formatMinutes(item.planned_minutes)}. How did it go?`}
    >
      {/* Re-mounts on each open, so the form always starts from the current check-in */}
      {open && <CheckInForm item={item} close={() => onOpenChange(false)} {...rest} />}
    </ResponsiveDialog>
  )
}

const OUTCOMES: { value: Outcome; icon: LucideIcon }[] = [
  { value: 'done', icon: Check },
  { value: 'partial', icon: CircleDot },
  { value: 'skipped', icon: CircleMinus },
]

function CheckInForm({
  item,
  close,
  initialOutcome,
  timerMinutes,
  onSaved,
}: Omit<Props, 'open' | 'onOpenChange'> & { close: () => void }) {
  const existing = item.completion
  const submit = useCheckInFlow()
  const undo = useUndoCheckIn()
  const noteId = useId()

  const [outcome, setOutcome] = useState<Outcome | null>(
    initialOutcome ?? existing?.outcome ?? null,
  )
  const [minutes, setMinutes] = useState(() =>
    existing && existing.outcome !== 'skipped'
      ? existing.actual_minutes
      : defaultMinutes(
          initialOutcome === 'partial' ? 'partial' : 'done',
          item.planned_minutes,
          timerMinutes,
        ),
  )
  const [reason, setReason] = useState<SkipReason | null>(existing?.skip_reason ?? null)
  const [note, setNote] = useState(existing?.note ?? '')
  const [showNote, setShowNote] = useState(Boolean(existing?.note))

  function pickOutcome(next: Outcome) {
    setOutcome(next)
    // Fresh default time for the new outcome, unless the user already has a real value
    if (next !== 'skipped' && !(existing && existing.outcome === next)) {
      setMinutes(defaultMinutes(next, item.planned_minutes, timerMinutes))
    }
  }

  function save(final: { outcome: Outcome; reason?: SkipReason }) {
    const body: CheckInBody =
      final.outcome === 'skipped'
        ? { outcome: 'skipped', skip_reason: final.reason }
        : { outcome: final.outcome, actual_minutes: minutes }
    submit(item, { ...body, note: note.trim() || undefined })
      .then(() => onSaved?.())
      .catch(() => {})
    close() // the list already shows the check-in (optimistic)
  }

  const needsTime = outcome === 'done' || outcome === 'partial'

  return (
    <div className="space-y-6 px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:pb-5">
      <div
        role="radiogroup"
        aria-label="How did it go?"
        className="grid grid-cols-3 gap-2"
        onKeyDown={(e) =>
          onRadioGroupKeyDown(
            e,
            OUTCOMES.map((o) => o.value),
            outcome,
            pickOutcome,
          )
        }
      >
        {OUTCOMES.map(({ value, icon: Icon }, index) => {
          const selected = outcome === value
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={radioTabIndex(selected, index, outcome !== null)}
              onClick={() => pickOutcome(value)}
              autoFocus={selected || (outcome === null && index === 0)}
              className={cn(
                'flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-medium transition-colors',
                'focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                selected
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'hover:bg-secondary/60 active:bg-secondary',
              )}
            >
              <Icon className="size-5" aria-hidden />
              {OUTCOME_LABELS[value]}
            </button>
          )
        })}
      </div>

      {outcome === 'skipped' && (
        <div className="space-y-2">
          <p className="text-sm font-medium">What got in the way?</p>
          <p className="text-xs text-muted-foreground">
            Tap one to save. This helps Momentum plan better days, not judge this one.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {(Object.keys(SKIP_REASONS) as SkipReason[]).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={reason === value}
                onClick={() => {
                  setReason(value)
                  save({ outcome: 'skipped', reason: value })
                }}
                className={cn(
                  'h-11 rounded-full border px-4 text-sm font-medium transition-colors',
                  'focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                  reason === value
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'hover:bg-secondary/60 active:bg-secondary',
                )}
              >
                {SKIP_REASONS[value]}
              </button>
            ))}
          </div>
        </div>
      )}

      {needsTime && (
        <div className="space-y-2">
          <p className="text-sm font-medium" id={`${noteId}-time`}>
            Time spent
          </p>
          <div className="flex items-center gap-3" role="group" aria-labelledby={`${noteId}-time`}>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-12"
              onClick={() => setMinutes((m) => Math.max(5, m - 5))}
              disabled={minutes <= 5}
              aria-label="5 minutes less"
            >
              <Minus />
            </Button>
            <output
              className="min-w-28 flex-1 text-center text-2xl font-semibold tabular-nums"
              aria-live="polite"
            >
              {formatMinutes(minutes)}
            </output>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-12"
              onClick={() => setMinutes((m) => Math.min(600, m + 5))}
              disabled={minutes >= 600}
              aria-label="5 minutes more"
            >
              <Plus />
            </Button>
          </div>
          <p className="text-center text-xs text-muted-foreground">
            {timerMinutes ? 'From your timer' : `Planned ${formatMinutes(item.planned_minutes)}`}
          </p>
        </div>
      )}

      {outcome &&
        (showNote ? (
          <div className="space-y-2">
            <label htmlFor={noteId} className="text-sm font-medium">
              Note <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Textarea
              id={noteId}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Anything worth remembering?"
              maxLength={500}
              className="min-h-16"
            />
          </div>
        ) : (
          <button
            type="button"
            className="text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => setShowNote(true)}
          >
            Add a note
          </button>
        ))}

      {(needsTime || existing) && (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          {existing ? (
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => {
                undo.mutate(item.id)
                notify.success('Check-in removed')
                close()
              }}
            >
              <Undo2 aria-hidden /> Undo check-in
            </Button>
          ) : (
            <span className="hidden sm:block" />
          )}
          {needsTime && (
            <Button
              type="button"
              className="h-12 text-base sm:px-8"
              onClick={() => save({ outcome: outcome! })}
            >
              <Check aria-hidden /> Save
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
