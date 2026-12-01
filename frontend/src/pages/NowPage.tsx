import { CalendarPlus, Check, Clock, ListChecks, Pause, Play, Sparkles } from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router'

import { FocusRing } from '@/components/FocusRing'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { isNotFound } from '@/lib/errors'
import { useFocusTimer } from '@/hooks/useFocusTimer'
import { formatClock, formatClockDuration, formatMinutes } from '@/lib/format'
import { notify } from '@/lib/notify'
import { useCheckIn, useTodayPlan, useUndoCheckIn } from '@/lib/queries'
import type { Plan, PlanItem } from '@/lib/types'

/** "Do this now": the single next thing from today's plan, with a focus timer. */
export function NowPage() {
  return (
    <>
      <PageHeader title="Do this now" subtitle="One thing. Then the next." />
      <NowContent />
    </>
  )
}

function NowContent() {
  const { data: plan, error, isPending, refetch, isRefetching } = useTodayPlan()

  if (isPending) return <NowSkeleton />

  if (isNotFound(error)) {
    return (
      <EmptyState
        icon={CalendarPlus}
        title="No plan for today yet"
        description="When today’s plan is ready, your next task shows up here."
        action={
          <LinkButton to="/goals" variant="outline">
            See your goals
          </LinkButton>
        }
      />
    )
  }

  if (error) return <ErrorState error={error} onRetry={() => refetch()} retrying={isRefetching} />

  if (plan.status === 'proposed') {
    return (
      <EmptyState
        icon={ListChecks}
        title="Your plan is ready to review"
        description="Have a look, change anything you like, then accept it."
        action={<LinkButton to="/today">Review today’s plan</LinkButton>}
      />
    )
  }

  const next = plan.items.find((item) => item.completion === null)
  if (!next) {
    return (
      <EmptyState
        icon={Sparkles}
        title={plan.items.length ? 'That’s everything for today' : 'Nothing planned today'}
        description={plan.items.length ? 'Nice work. Rest counts too.' : 'Enjoy the free time.'}
        action={
          <LinkButton to="/today" variant="outline">
            See today
          </LinkButton>
        }
      />
    )
  }

  return <NextUpCard key={next.id} item={next} plan={plan} />
}

function NextUpCard({ item, plan }: { item: PlanItem; plan: Plan }) {
  const done = plan.items.filter((i) => i.completion !== null).length
  const timer = useFocusTimer(item.id)
  const checkIn = useCheckIn()
  const undo = useUndoCheckIn()
  const active = timer.state !== 'idle'

  // Time left in the browser tab, so it's visible from other tabs
  useEffect(() => {
    if (timer.state !== 'running') return
    const left = item.planned_minutes * 60_000 - timer.elapsedMs
    document.title = `${left >= 0 ? formatClockDuration(left) : '+' + formatClockDuration(-left)} · Momentum`
    return () => {
      document.title = 'Momentum'
    }
  }, [timer.state, timer.elapsedMs, item.planned_minutes])

  function finish() {
    const minutes = Math.min(600, Math.max(1, Math.round(timer.elapsedMs / 60_000)))
    checkIn.mutate(
      { itemId: item.id, outcome: 'done', actual_minutes: minutes },
      {
        onSuccess: () => {
          timer.reset()
          notify.undoable(`Done: ${item.task.title} · ${formatMinutes(minutes)}`, () =>
            undo.mutate(item.id),
          )
        },
      },
    )
  }

  return (
    <Card className="gap-6">
      <CardHeader className="space-y-2">
        <CardDescription className="flex justify-between text-xs font-medium tracking-wide uppercase">
          <span>{item.task.category}</span>
          <span>
            {done + 1} of {plan.items.length}
          </span>
        </CardDescription>
        <CardTitle className="text-2xl leading-tight md:text-3xl">{item.task.title}</CardTitle>
        {!active && (
          <>
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Clock className="size-4" aria-hidden />
              {item.planned_minutes} minutes
              {item.scheduled_start && <> · from {formatClock(item.scheduled_start)}</>}
            </p>
            {item.reason && <p className="text-sm">{item.reason}</p>}
          </>
        )}
      </CardHeader>

      <CardContent className="space-y-6">
        {!active ? (
          // Full width on phones: the main action should be easy to hit with a thumb
          <Button
            size="lg"
            className="h-12 w-full text-base sm:w-auto sm:px-8"
            onClick={timer.start}
          >
            <Play aria-hidden /> Start
          </Button>
        ) : (
          <>
            <FocusRing
              elapsedMs={timer.elapsedMs}
              plannedMinutes={item.planned_minutes}
              paused={timer.state === 'paused'}
            />
            <div className="grid grid-cols-2 gap-3">
              {timer.state === 'running' ? (
                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 text-base"
                  onClick={timer.pause}
                >
                  <Pause aria-hidden /> Pause
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 text-base"
                  onClick={timer.resume}
                >
                  <Play aria-hidden /> Resume
                </Button>
              )}
              <Button
                size="lg"
                className="h-12 text-base"
                onClick={finish}
                disabled={checkIn.isPending}
              >
                <Check aria-hidden /> {checkIn.isPending ? 'Saving…' : 'Done'}
              </Button>
            </div>
            <div className="text-center">
              <Button variant="ghost" className="h-11 text-muted-foreground" onClick={timer.reset}>
                Cancel timer
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

/** Same shape as the real card, so nothing jumps when data arrives. */
function NowSkeleton() {
  return (
    <Card className="gap-6" aria-busy="true" aria-label="Loading your next task">
      <CardHeader className="space-y-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-4 w-32" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-12 w-full sm:w-36" />
      </CardContent>
    </Card>
  )
}

function LinkButton({
  to,
  children,
  variant = 'default',
}: {
  to: string
  children: React.ReactNode
  variant?: 'default' | 'outline'
}) {
  return (
    <Button asChild variant={variant} className="h-11 w-full sm:w-auto">
      <Link to={to}>{children}</Link>
    </Button>
  )
}
