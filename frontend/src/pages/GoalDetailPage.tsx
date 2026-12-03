import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ListTodo,
  Pencil,
  Plus,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { GoalForm } from '@/components/GoalForm'
import { EmptyState, ErrorState } from '@/components/states'
import { TaskForm } from '@/components/TaskForm'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog } from '@/components/ui/responsive-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { formatMinutes } from '@/lib/format'
import { categoryLabel, describeTarget, PRIORITY_LABELS } from '@/lib/goals'
import { notify } from '@/lib/notify'
import { useCreateTask, useGoals, useTasks, useUpdateGoal, useUpdateTask } from '@/lib/queries'
import type { Goal, Task } from '@/lib/types'
import { cn } from '@/lib/utils'

type Sheet = { open: boolean; kind: 'goal' | 'new-task' | 'task'; task?: Task; opened: number }

/** One goal and the small tasks that move it forward. */
export function GoalDetailPage() {
  const { goalId } = useParams()
  const goals = useGoals()
  const tasks = useTasks()
  const goal = goals.data?.find((g) => g.id === Number(goalId))

  if (goals.isPending || tasks.isPending) return <DetailSkeleton />
  const error = goals.error ?? tasks.error
  if (error) {
    return (
      <ErrorState
        error={error}
        onRetry={() => {
          goals.refetch()
          tasks.refetch()
        }}
      />
    )
  }
  if (!goal) {
    return (
      <EmptyState
        title="Goal not found"
        description="It may have been removed."
        action={
          <Button asChild variant="outline" className="h-11 w-full sm:w-auto">
            <Link to="/goals">Back to goals</Link>
          </Button>
        }
      />
    )
  }
  return <GoalDetail goal={goal} tasks={(tasks.data ?? []).filter((t) => t.goal_id === goal.id)} />
}

function GoalDetail({ goal, tasks }: { goal: Goal; tasks: Task[] }) {
  const navigate = useNavigate()
  const updateGoal = useUpdateGoal()
  const createTask = useCreateTask()
  const updateTask = useUpdateTask()
  const [sheet, setSheet] = useState<Sheet>({ open: false, kind: 'goal', opened: 0 })
  const open = (kind: Sheet['kind'], task?: Task) =>
    setSheet((s) => ({ open: true, kind, task, opened: s.opened + 1 }))
  const close = () => setSheet((s) => ({ ...s, open: false }))

  const todo = tasks.filter((t) => t.status === 'todo')
  const done = tasks.filter((t) => t.status === 'done')
  const todoMinutes = todo.reduce((sum, t) => sum + t.estimated_minutes, 0)

  function archive() {
    close()
    updateGoal.mutate({ id: goal.id, status: 'archived' })
    notify.undoable(`Archived “${goal.title}”`, () =>
      updateGoal.mutate({ id: goal.id, status: 'active' }),
    )
    navigate('/goals')
  }

  function removeTask(task: Task) {
    close()
    // "dropped", not deleted: past check-ins on it stay part of your history
    updateTask.mutate({ id: task.id, status: 'dropped' })
    notify.undoable(`Removed “${task.title}”`, () =>
      updateTask.mutate({ id: task.id, status: 'todo' }),
    )
  }

  return (
    <>
      <Button asChild variant="ghost" className="-ml-3 mb-2 h-10 text-muted-foreground">
        <Link to="/goals">
          <ArrowLeft aria-hidden /> Goals
        </Link>
      </Button>

      <header className="mb-6 flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {categoryLabel(goal.category)} · {PRIORITY_LABELS[goal.priority]} priority
          </p>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{goal.title}</h1>
          {goal.target_date && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CalendarDays className="size-4" aria-hidden />
              {describeTarget(goal.target_date)}
            </p>
          )}
          {goal.description && <p className="text-sm text-muted-foreground">{goal.description}</p>}
        </div>
        <Button
          variant="outline"
          size="icon"
          className="size-10 shrink-0"
          onClick={() => open('goal')}
          aria-label="Edit goal"
        >
          <Pencil />
        </Button>
      </header>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-semibold">
            To do{' '}
            {todo.length > 0 && (
              <span className="font-normal text-muted-foreground">
                · {todo.length} · {formatMinutes(todoMinutes)}
              </span>
            )}
          </h2>
          {todo.length > 0 && (
            <Button variant="outline" className="h-10" onClick={() => open('new-task')}>
              <Plus aria-hidden /> Add task
            </Button>
          )}
        </div>

        {todo.length === 0 ? (
          <EmptyState
            icon={ListTodo}
            title={done.length ? 'Nothing left to do' : 'No tasks yet'}
            description={
              done.length
                ? 'Add the next step, or mark this goal as achieved.'
                : 'Break this goal into small steps you could finish in one sitting.'
            }
            action={
              <Button className="h-11 w-full sm:w-auto" onClick={() => open('new-task')}>
                <Plus aria-hidden /> Add a task
              </Button>
            }
          />
        ) : (
          <ul className="divide-y rounded-xl border">
            {todo.map((task) => (
              <li key={task.id}>
                <button
                  type="button"
                  onClick={() => open('task', task)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/40 active:bg-secondary/70 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium leading-snug">{task.title}</span>
                    <span className="text-sm text-muted-foreground">
                      {formatMinutes(task.estimated_minutes)}
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {done.length > 0 && <DoneTasks tasks={done} />}

      <ResponsiveDialog
        open={sheet.open}
        onOpenChange={(o) => !o && close()}
        title={
          sheet.kind === 'goal' ? 'Edit goal' : sheet.kind === 'task' ? 'Edit task' : 'Add a task'
        }
      >
        {sheet.kind === 'goal' && (
          <GoalForm
            key={sheet.opened}
            goal={goal}
            pending={updateGoal.isPending}
            onArchive={archive}
            onSubmit={(input) =>
              updateGoal.mutate(
                { id: goal.id, ...input },
                {
                  onSuccess: () => {
                    close()
                    notify.success('Changes saved')
                  },
                },
              )
            }
          />
        )}
        {sheet.kind === 'new-task' && (
          <TaskForm
            key={sheet.opened}
            goals={[goal]}
            goalId={goal.id}
            pending={createTask.isPending}
            onSubmit={(input) =>
              createTask.mutate(input, {
                onSuccess: (task) => {
                  close()
                  notify.success(`Added “${task.title}”`)
                },
              })
            }
          />
        )}
        {sheet.kind === 'task' && sheet.task && (
          <TaskForm
            key={sheet.opened}
            task={sheet.task}
            goals={[goal]}
            goalId={goal.id}
            pending={updateTask.isPending}
            onRemove={() => removeTask(sheet.task!)}
            onSubmit={(input) => {
              updateTask.mutate({ id: sheet.task!.id, ...input })
              close()
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  )
}

function DoneTasks({ tasks }: { tasks: Task[] }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="mt-8">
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
        Done ({tasks.length})
      </button>
      {open && (
        <ul className="mt-2 divide-y rounded-xl border">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-center gap-3 px-4 py-3">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                <Check className="size-3.5" strokeWidth={3} aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                {task.title}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading goal">
      <Skeleton className="h-4 w-16" />
      <div className="space-y-2">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-8 w-3/4" />
      </div>
      <div className="space-y-2 rounded-xl border p-4">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  )
}
