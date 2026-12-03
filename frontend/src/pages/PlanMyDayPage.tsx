import { ArrowLeft, ArrowUp, ListTodo, Plus, Target, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState } from '@/components/states'
import { TaskForm } from '@/components/TaskForm'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog } from '@/components/ui/responsive-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { isNotFound } from '@/lib/errors'
import { formatMinutes, todayISO } from '@/lib/format'
import { notify } from '@/lib/notify'
import {
  useCreateTask,
  useGoals,
  useMe,
  useSaveMyPlan,
  useTasks,
  useTodayPlan,
} from '@/lib/queries'
import type { Goal, Me, Plan, Task, Weekday } from '@/lib/types'
import { cn } from '@/lib/utils'

const WEEKDAY_BY_INDEX: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MAX_ITEMS = 20 // same limit as the API

type PlanPick = { taskId: number; minutes: number }

/**
 * Build today's plan by hand: pick tasks, see how it fits your free time, start the day.
 * Later this doubles as the "Edit" step when the AI suggests a plan.
 */
export function PlanMyDayPage() {
  const me = useMe()
  const goals = useGoals()
  const tasks = useTasks()
  const plan = useTodayPlan()

  const loading = me.isPending || goals.isPending || tasks.isPending || plan.isPending
  const error =
    me.error ?? goals.error ?? tasks.error ?? (isNotFound(plan.error) ? null : plan.error)

  return (
    <>
      <Button asChild variant="ghost" className="-ml-3 mb-2 h-10 text-muted-foreground">
        <Link to="/today">
          <ArrowLeft aria-hidden /> Today
        </Link>
      </Button>
      <PageHeader title="Plan my day" subtitle="Pick a few things. Fewer is fine." />

      {loading ? (
        <PlannerSkeleton />
      ) : error ? (
        <ErrorState
          error={error}
          onRetry={() => [me, goals, tasks, plan].forEach((q) => q.refetch())}
        />
      ) : plan.data?.items.some((i) => i.completion) ? (
        <EmptyState
          icon={ListTodo}
          title="Today is already underway"
          description="You’ve checked in on today’s plan, so it can’t be rebuilt. You can still check in or undo steps on the Today page."
          action={
            <Button asChild className="h-11 w-full sm:w-auto">
              <Link to="/today">Back to today</Link>
            </Button>
          }
        />
      ) : (
        <Planner me={me.data!} goals={goals.data!} tasks={tasks.data!} plan={plan.data} />
      )}
    </>
  )
}

function Planner({
  me,
  goals,
  tasks,
  plan,
}: {
  me: Me
  goals: Goal[]
  tasks: Task[]
  plan: Plan | undefined
}) {
  const navigate = useNavigate()
  const save = useSaveMyPlan()
  const createTask = useCreateTask()
  // Start from the existing plan, if there is one
  const [picks, setPicks] = useState<PlanPick[]>(
    () => plan?.items.map((i) => ({ taskId: i.task.id, minutes: i.planned_minutes })) ?? [],
  )
  const [newTask, setNewTask] = useState({ open: false, opened: 0 })

  const activeGoals = goals
    .filter((g) => g.status === 'active')
    .sort((a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at))
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  const picked = new Set(picks.map((p) => p.taskId))
  const open = tasks.filter((t) => t.status === 'todo' && !picked.has(t.id))
  const groups = activeGoals
    .map((goal) => ({ goal, tasks: open.filter((t) => t.goal_id === goal.id) }))
    .filter((g) => g.tasks.length > 0)

  const total = picks.reduce((sum, p) => sum + p.minutes, 0)
  // Read the clock once, when the planner opens
  const [weekday] = useState(() => WEEKDAY_BY_INDEX[new Date().getDay()])
  const free = me.availability[weekday]

  const add = (task: Task) =>
    picks.length < MAX_ITEMS &&
    setPicks((ps) => [...ps, { taskId: task.id, minutes: task.estimated_minutes }])
  const remove = (taskId: number) => setPicks((ps) => ps.filter((p) => p.taskId !== taskId))
  const moveUp = (index: number) =>
    setPicks((ps) => {
      const next = [...ps]
      ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
      return next
    })

  function startDay() {
    save.mutate(
      {
        date: plan?.date ?? todayISO(),
        items: picks.map((p) => ({ task_id: p.taskId, planned_minutes: p.minutes })),
      },
      {
        onSuccess: () => {
          notify.success('Plan saved. One thing at a time.')
          navigate('/')
        },
      },
    )
  }

  if (activeGoals.length === 0) {
    return (
      <EmptyState
        icon={Target}
        title="Add a goal first"
        description="Plans are built from the tasks under your goals."
        action={
          <Button asChild className="h-11 w-full sm:w-auto">
            <Link to="/goals">Go to goals</Link>
          </Button>
        }
      />
    )
  }

  return (
    <div className="space-y-8">
      <Budget total={total} free={free} />

      <section className="space-y-3" aria-labelledby="picked-heading">
        <h2 id="picked-heading" className="font-semibold">
          Today{' '}
          <span className="font-normal text-muted-foreground">
            · {picks.length} {picks.length === 1 ? 'step' : 'steps'}
          </span>
        </h2>
        {picks.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            Tap tasks below to add them, in the order you’ll do them.
          </p>
        ) : (
          <ol className="divide-y rounded-xl border">
            {picks.map((p, index) => {
              const task = taskById.get(p.taskId)
              return (
                <li key={p.taskId} className="flex items-center gap-2 py-2 pr-2 pl-4">
                  <span className="w-5 shrink-0 text-sm font-medium text-muted-foreground tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{task?.title ?? 'Task'}</span>
                    <span className="text-sm text-muted-foreground">
                      {formatMinutes(p.minutes)}
                    </span>
                  </span>
                  {index > 0 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-10"
                      onClick={() => moveUp(index)}
                      aria-label={`Move ${task?.title ?? 'task'} earlier`}
                    >
                      <ArrowUp />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10"
                    onClick={() => remove(p.taskId)}
                    aria-label={`Remove ${task?.title ?? 'task'} from today`}
                  >
                    <X />
                  </Button>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      <section className="space-y-4" aria-labelledby="pick-heading">
        <div className="flex items-center justify-between gap-4">
          <h2 id="pick-heading" className="font-semibold">
            Your tasks
          </h2>
          <Button
            variant="outline"
            className="h-10"
            onClick={() => setNewTask((n) => ({ open: true, opened: n.opened + 1 }))}
          >
            <Plus aria-hidden /> New task
          </Button>
        </div>
        {groups.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            {picks.length
              ? 'Every open task is in today’s plan.'
              : 'No open tasks yet. Add one to get started.'}
          </p>
        ) : (
          groups.map(({ goal, tasks }) => (
            <div key={goal.id} className="space-y-2">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {goal.title}
              </h3>
              <ul className="divide-y rounded-xl border">
                {tasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => add(task)}
                      disabled={picks.length >= MAX_ITEMS}
                      aria-label={`Add ${task.title} to today`}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/40 active:bg-secondary/70 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium leading-snug">{task.title}</span>
                        <span className="text-sm text-muted-foreground">
                          {formatMinutes(task.estimated_minutes)}
                        </span>
                      </span>
                      <span className="grid size-8 shrink-0 place-items-center rounded-full border">
                        <Plus className="size-4" aria-hidden />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      {/* Sits above the phone tab bar; plain flow on desktop */}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 border-t bg-background/90 px-4 py-3 backdrop-blur-md md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        <Button
          size="lg"
          className="h-12 w-full text-base md:w-auto md:px-8"
          disabled={picks.length === 0 || save.isPending}
          onClick={startDay}
        >
          {save.isPending ? 'Saving…' : plan ? 'Save plan' : 'Start my day'}
        </Button>
      </div>

      <ResponsiveDialog
        open={newTask.open}
        onOpenChange={(o) => setNewTask((n) => ({ ...n, open: o }))}
        title="New task"
      >
        <TaskForm
          key={newTask.opened}
          goals={activeGoals}
          pending={createTask.isPending}
          onSubmit={(input) =>
            createTask.mutate(input, {
              onSuccess: (task) => {
                setNewTask((n) => ({ ...n, open: false }))
                add(task) // a new task is almost always meant for today
              },
            })
          }
        />
      </ResponsiveDialog>
    </div>
  )
}

/** How the picks fit the free time set at onboarding. Informs, never blocks. */
function Budget({ total, free }: { total: number; free: number | undefined }) {
  if (free === undefined) {
    return (
      <p className="text-sm text-muted-foreground">
        Planned so far: {total ? formatMinutes(total) : '0 min'}
      </p>
    )
  }
  const over = total - free
  return (
    <section className="space-y-2 rounded-xl border p-4" aria-label="Time today">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span className="font-semibold">
          {total ? formatMinutes(total) : '0 min'}{' '}
          <span className="font-normal text-muted-foreground">
            of {free ? formatMinutes(free) : '0 min'} free today
          </span>
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-secondary">
        <div
          className={cn('h-full rounded-full bg-primary transition-[width] duration-300')}
          style={{ width: `${free ? Math.min(1, total / free) * 100 : total ? 100 : 0}%` }}
        />
      </div>
      {over > 0 && (
        <p className="text-sm text-muted-foreground" role="status">
          {free === 0
            ? 'Today is a rest day in your settings. Plan something small if you like.'
            : `That’s ${formatMinutes(over)} more than you usually have. Fine if you’re sure, or leave something for tomorrow.`}
        </p>
      )}
    </section>
  )
}

function PlannerSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading your tasks">
      <Skeleton className="h-20 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
      <div className="space-y-2 rounded-xl border p-4">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  )
}
