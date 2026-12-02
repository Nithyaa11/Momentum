import { CalendarDays, ChevronDown, ChevronRight, Plus, Target } from 'lucide-react'
import { useState } from 'react'

import { GoalForm } from '@/components/GoalForm'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog } from '@/components/ui/responsive-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { categoryLabel, describeTarget } from '@/lib/goals'
import { notify } from '@/lib/notify'
import { useCreateGoal, useGoals, useUpdateGoal } from '@/lib/queries'
import type { Goal } from '@/lib/types'
import { cn } from '@/lib/utils'

const byPriority = (a: Goal, b: Goal) =>
  a.priority - b.priority || a.created_at.localeCompare(b.created_at)

export function GoalsPage() {
  const { data: goals, error, isPending, refetch, isRefetching } = useGoals()
  const createGoal = useCreateGoal()
  const updateGoal = useUpdateGoal()
  // Content stays set while the dialog animates closed; `opened` gives each open a fresh form
  const [dialog, setDialog] = useState<{ open: boolean; goal: Goal | 'new'; opened: number }>({
    open: false,
    goal: 'new',
    opened: 0,
  })
  const openDialog = (goal: Goal | 'new') =>
    setDialog((d) => ({ open: true, goal, opened: d.opened + 1 }))
  const closeDialog = () => setDialog((d) => ({ ...d, open: false }))
  const editing = dialog.goal

  const active = goals?.filter((g) => g.status === 'active').sort(byPriority) ?? []
  const completed = goals?.filter((g) => g.status === 'completed') ?? []
  const archived = goals?.filter((g) => g.status === 'archived') ?? []

  function archive(goal: Goal) {
    closeDialog()
    updateGoal.mutate({ id: goal.id, status: 'archived' })
    notify.undoable(`Archived “${goal.title}”`, () =>
      updateGoal.mutate({ id: goal.id, status: 'active' }),
    )
  }

  function restore(goal: Goal) {
    updateGoal.mutate(
      { id: goal.id, status: 'active' },
      { onSuccess: () => notify.success(`Restored “${goal.title}”`) },
    )
  }

  const addButton = (
    <Button className="h-10" onClick={() => openDialog('new')}>
      <Plus aria-hidden /> Add goal
    </Button>
  )

  return (
    <>
      <PageHeader
        title="Goals"
        subtitle="What you’re working toward."
        action={goals && active.length > 0 ? addButton : undefined}
      />

      {isPending ? (
        <GoalsSkeleton />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} retrying={isRefetching} />
      ) : (
        <div className="space-y-8">
          {active.length === 0 ? (
            <EmptyState
              icon={Target}
              title={archived.length ? 'No active goals' : 'No goals yet'}
              description="Add something you want to make progress on. Momentum turns it into small daily steps."
              action={
                <Button className="h-11 w-full sm:w-auto" onClick={() => openDialog('new')}>
                  <Plus aria-hidden /> Add a goal
                </Button>
              }
            />
          ) : (
            <ul className="space-y-3">
              {active.map((goal) => (
                <li key={goal.id}>
                  <GoalCard goal={goal} onOpen={() => openDialog(goal)} />
                </li>
              ))}
            </ul>
          )}

          {completed.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground">Achieved</h2>
              <ul className="space-y-3">
                {completed.map((goal) => (
                  <li key={goal.id}>
                    <GoalCard goal={goal} onOpen={() => openDialog(goal)} muted />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {archived.length > 0 && <ArchivedSection goals={archived} onRestore={restore} />}
        </div>
      )}

      <ResponsiveDialog
        open={dialog.open}
        onOpenChange={(open) => !open && closeDialog()}
        title={editing === 'new' ? 'Add a goal' : 'Edit goal'}
      >
        {editing === 'new' ? (
          <GoalForm
            key={dialog.opened}
            pending={createGoal.isPending}
            onSubmit={(input) =>
              createGoal.mutate(input, {
                onSuccess: (goal) => {
                  closeDialog()
                  notify.success(`Added “${goal.title}”`)
                },
              })
            }
          />
        ) : (
          <GoalForm
            key={dialog.opened}
            goal={editing}
            pending={updateGoal.isPending}
            onArchive={editing.status === 'archived' ? undefined : () => archive(editing)}
            onSubmit={(input) =>
              updateGoal.mutate(
                { id: editing.id, ...input },
                {
                  onSuccess: () => {
                    closeDialog()
                    notify.success('Changes saved')
                  },
                },
              )
            }
          />
        )}
      </ResponsiveDialog>
    </>
  )
}

function GoalCard({
  goal,
  onOpen,
  muted = false,
}: {
  goal: Goal
  onOpen: () => void
  muted?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'group flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left transition-colors',
        'hover:bg-secondary/40 active:bg-secondary/70',
        'focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
      )}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-muted-foreground">
          <span className="uppercase tracking-wide">{categoryLabel(goal.category)}</span>
          {goal.priority === 1 && (
            <span className="rounded-full border px-2 py-0.5 text-[11px] text-foreground">
              High priority
            </span>
          )}
        </div>
        <p className={cn('font-semibold leading-snug', muted && 'text-muted-foreground')}>
          {goal.title}
        </p>
        {goal.description && (
          <p className="line-clamp-2 text-sm text-muted-foreground">{goal.description}</p>
        )}
        {goal.target_date && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <CalendarDays className="size-4" aria-hidden />
            {describeTarget(goal.target_date)}
          </p>
        )}
      </div>
      <ChevronRight
        className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </button>
  )
}

function ArchivedSection({ goals, onRestore }: { goals: Goal[]; onRestore: (g: Goal) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex h-11 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ChevronDown
          className={cn('size-4 transition-transform', !open && '-rotate-90')}
          aria-hidden
        />
        Archived ({goals.length})
      </button>
      {open && (
        <ul className="mt-2 divide-y rounded-xl border">
          {goals.map((goal) => (
            <li key={goal.id} className="flex items-center justify-between gap-3 py-2 pr-2 pl-4">
              <span className="min-w-0 truncate text-sm text-muted-foreground">{goal.title}</span>
              <Button variant="outline" className="h-9 shrink-0" onClick={() => onRestore(goal)}>
                Restore
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function GoalsSkeleton() {
  return (
    <ul className="space-y-3" aria-busy="true" aria-label="Loading goals">
      {[0, 1, 2].map((i) => (
        <li key={i} className="space-y-2.5 rounded-xl border p-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-40" />
        </li>
      ))}
    </ul>
  )
}
