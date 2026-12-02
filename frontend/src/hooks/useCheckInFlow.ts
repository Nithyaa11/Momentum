import { OUTCOME_LABELS, SKIP_REASONS } from '@/lib/checkin'
import { formatMinutes } from '@/lib/format'
import { notify } from '@/lib/notify'
import { type CheckInBody, useCheckIn, useUndoCheckIn } from '@/lib/queries'
import type { PlanItem } from '@/lib/types'

/**
 * Check in with an Undo toast.
 *
 * The check-in is optimistic, so the step usually leaves the screen (and the component
 * that started it unmounts) before the server answers. TanStack Query skips per-call
 * callbacks after an unmount, so everything here hangs off the mutation's promise
 * instead. Undo waits for the save to land, so the delete can never overtake it.
 */
export function useCheckInFlow() {
  const checkIn = useCheckIn()
  const undo = useUndoCheckIn()

  return (item: PlanItem, body: CheckInBody): Promise<unknown> => {
    const saved = checkIn.mutateAsync({ itemId: item.id, ...body })

    const detail =
      body.outcome === 'skipped'
        ? SKIP_REASONS[body.skip_reason!]
        : formatMinutes(body.actual_minutes ?? item.planned_minutes)
    const toastId = notify.undoable(
      `${OUTCOME_LABELS[body.outcome]}: ${item.task.title} · ${detail}`,
      () => saved.then(() => undo.mutate(item.id)).catch(() => {}),
    )
    // On failure the check-in is rolled back and an error toast shows, so drop the Undo offer
    saved.catch(() => notify.dismiss(toastId))
    return saved
  }
}
