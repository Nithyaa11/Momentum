import { CalendarPlus, Check, Clock, ListChecks, Pause, Play, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { CheckInSheet } from '@/components/CheckInSheet'
import { FocusRing } from '@/components/FocusRing'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { isNotFound } from '@/lib/errors'
import { useCheckInFlow } from '@/hooks/useCheckInFlow'
import { useFocusTimer } from '@/hooks/useFocusTimer'
import { formatClock, formatClockDuration } from '@/lib/format'
import { useTodayPlan } from '@/lib/queries'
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
  const submit = useCheckInFlow()
  const [sheet, setSheet] = useState<{ open: boolean; outcome?: 'partial' }>({ open: false })
  const active = timer.state !== 'idle'
  const timerMinutes = active
    ? Math.min(600, Math.max(1, Math.round(timer.elapsedMs / 60_000)))
    : undefined

  // Time left in the browser tab, so it's visible from other tabs
  useEffect(() => {
    if (timer.state !== 'running') return
    const left = item.planned_minutes * 60_000 - timer.elapsedMs
    document.title = `${left >= 0 ? formatClockDuration(left) : '+' + formatClockDuration(-left)} · Momentum`
    return () => {
      document.title = 'Momentum'
    }
  }, [timer.state, timer.elapsedMs, item.planned_minutes])

  /** One tap: done, with the timer's minutes. */
  function finish() {
    submit(item, { outcome: 'done', actual_minutes: timerMinutes })
      .then(timer.reset)
      .catch(() => {})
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
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              size="lg"
              className="h-12 w-full text-base sm:w-auto sm:px-8"
              onClick={timer.start}
            >
              <Play aria-hidden /> Start
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-12 w-full text-base sm:w-auto sm:px-6"
              onClick={() => setSheet({ open: true })}
            >
              Check in
            </Button>
          </div>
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
              <Button size="lg" className="h-12 text-base" onClick={finish}>
                <Check aria-hidden /> Done
              </Button>
            </div>
            <div className="flex justify-center gap-2">
              <Button variant="ghost" className="h-11 text-muted-foreground" onClick={timer.reset}>
                Cancel timer
              </Button>
              <Button
                variant="ghost"
                className="h-11 text-muted-foreground"
                onClick={() => setSheet({ open: true, outcome: 'partial' })}
              >
                Didn’t finish?
              </Button>
            </div>
          </>
        )}
      </CardContent>

      <CheckInSheet
        item={item}
        open={sheet.open}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
        initialOutcome={sheet.outcome}
        timerMinutes={timerMinutes}
        onSaved={timer.reset}
      />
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
