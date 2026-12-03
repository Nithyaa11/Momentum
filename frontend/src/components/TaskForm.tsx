import { Trash2 } from 'lucide-react'
import { useId, useState } from 'react'

import { ChoiceGroup } from '@/components/ChoiceGroup'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatMinutes } from '@/lib/format'
import type { Goal, Task, TaskInput } from '@/lib/types'

const MINUTE_STEPS = [10, 15, 20, 30, 45, 60, 90, 120]

/** Add or edit a task. Used inside ResponsiveDialog. */
export function TaskForm({
  task,
  goals,
  goalId,
  pending,
  onSubmit,
  onRemove,
}: {
  task?: Task
  /** Active goals to pick from; the picker is hidden when there's only `goalId` */
  goals: Goal[]
  /** Pre-selected goal (e.g. when adding from a goal's page) */
  goalId?: number | null
  pending: boolean
  onSubmit: (input: TaskInput) => void
  onRemove?: () => void
}) {
  const titleId = useId()
  const [title, setTitle] = useState(task?.title ?? '')
  const [minutes, setMinutes] = useState(task?.estimated_minutes ?? 30)
  const [goal, setGoal] = useState<number | null>(task?.goal_id ?? goalId ?? goals[0]?.id ?? null)
  const showGoalPicker = !task && goalId === undefined && goals.length > 0

  const steps = MINUTE_STEPS.includes(minutes)
    ? MINUTE_STEPS
    : [...MINUTE_STEPS, minutes].sort((a, b) => a - b)
  const ready = title.trim() !== ''

  return (
    <form
      className="flex flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready) return
        const picked = goals.find((g) => g.id === goal)
        onSubmit({
          title: title.trim(),
          estimated_minutes: minutes,
          goal_id: goal,
          // Tasks share their goal's category, which later drives per-category estimates
          category: picked?.category ?? task?.category ?? 'personal',
        })
      }}
    >
      <div className="space-y-6 px-5 pt-4 pb-6">
        <div className="space-y-2">
          <label htmlFor={titleId} className="block text-sm font-medium">
            Task
          </label>
          <Input
            id={titleId}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Practice 3 JOIN queries"
            maxLength={200}
            autoFocus={!task}
          />
          <p className="text-xs text-muted-foreground">
            Small and concrete works best: something you can finish in one sitting.
          </p>
        </div>

        {showGoalPicker && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Goal</p>
            <ChoiceGroup
              label="Goal"
              options={goals.map((g) => ({ value: String(g.id), label: g.title }))}
              value={String(goal)}
              onChange={(v) => setGoal(Number(v))}
            />
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm font-medium">How long will it take?</p>
          <ChoiceGroup
            label="Estimated time"
            options={steps.map((m) => ({ value: String(m), label: formatMinutes(m) }))}
            value={String(minutes)}
            onChange={(v) => setMinutes(Number(v))}
          />
          <p className="text-xs text-muted-foreground">
            A guess is fine. Momentum learns how long things really take you.
          </p>
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-col-reverse gap-2 border-t bg-background px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between md:pb-4">
        {onRemove ? (
          <Button type="button" variant="ghost" className="h-11" onClick={onRemove}>
            <Trash2 aria-hidden /> Remove task
          </Button>
        ) : (
          <span className="hidden sm:block" />
        )}
        <Button type="submit" className="h-11 sm:px-6" disabled={!ready || pending}>
          {pending ? 'Saving…' : task ? 'Save changes' : 'Add task'}
        </Button>
      </div>
    </form>
  )
}
