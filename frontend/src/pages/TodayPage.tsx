import type { LucideIcon } from 'lucide-react'
import {
  CalendarPlus,
  Check,
  ChevronRight,
  Circle,
  CircleDot,
  CircleMinus,
  Pencil,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { CheckInSheet } from '@/components/CheckInSheet'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { describeCheckIn } from '@/lib/checkin'
import { isNotFound } from '@/lib/errors'
import { formatClock, formatDay, formatMinutes, todayISO } from '@/lib/format'
import { categoryLabel } from '@/lib/goals'
import { notify } from '@/lib/notify'
import { useAcceptPlan, useGoals, useTodayPlan } from '@/lib/queries'
import type { Plan, PlanItem } from '@/lib/types'
import { cn } from '@/lib/utils'

/** The whole day at a glance: what's planned, why, and what's been checked in. */
export function TodayPage() {
  const { data: plan, error, isPending, refetch, isRefetching } = useTodayPlan()
  const todayLabel = formatDay(plan?.date ?? todayISO())

  return (
    <>
      <PageHeader
        title="Today"
        subtitle={todayLabel}
        action={
          // A plan can be rebuilt until the first check-in (the API refuses after that)
          plan && !plan.items.some((i) => i.completion) ? (
            <Button asChild variant="outline" className="h-10">
              <Link to="/today/plan">
                <Pencil aria-hidden /> Edit plan
              </Link>
            </Button>
          ) : undefined
        }
      />
      {isPending ? (
        <TodaySkeleton />
      ) : isNotFound(error) ? (
        <EmptyState
          icon={CalendarPlus}
          title="No plan for today yet"
          description="Pick a few tasks for today, or let Momentum suggest a plan (coming soon)."
          action={
            <Button asChild className="h-11 w-full sm:w-auto">
              <Link to="/today/plan">Plan my day</Link>
            </Button>
          }
        />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} retrying={isRefetching} />
      ) : (
        <PlanView plan={plan} />
      )}
    </>
  )
}

function PlanView({ plan }: { plan: Plan }) {
  const proposed = plan.status === 'proposed'
  const nextId = proposed ? null : plan.items.find((i) => !i.completion)?.id
  // Item stays set while the sheet animates closed; read live from the plan
  const [sheet, setSheet] = useState<{ open: boolean; itemId: number | null }>({
    open: false,
    itemId: null,
  })
  const sheetItem = plan.items.find((i) => i.id === sheet.itemId)

  if (plan.items.length === 0) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Nothing planned today"
        description="A free day. Rest counts too."
      />
    )
  }

  return (
    <div className="space-y-6">
      {proposed ? <ReviewCard plan={plan} /> : <Summary plan={plan} />}

      <ol aria-label="Today’s plan">
        {plan.items.map((item, index) => (
          <PlanRow
            key={item.id}
            item={item}
            isNext={item.id === nextId}
            isLast={index === plan.items.length - 1}
            showStatus={!proposed}
            onOpen={proposed ? undefined : () => setSheet({ open: true, itemId: item.id })}
          />
        ))}
      </ol>

      {sheetItem && (
        <CheckInSheet
          item={sheetItem}
          open={sheet.open}
          onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
        />
      )}

      {!proposed && plan.rationale && (
        <section className="rounded-xl bg-secondary px-4 py-3 text-sm">
          <h2 className="mb-1 flex items-center gap-1.5 font-medium">
            <Sparkles className="size-4" aria-hidden /> Why this plan
          </h2>
          <p className="text-muted-foreground">{plan.rationale}</p>
        </section>
      )}
    </div>
  )
}

/** Shown while the plan is only a suggestion. One clear action: accept it. */
function ReviewCard({ plan }: { plan: Plan }) {
  const accept = useAcceptPlan()
  const total = plan.items.reduce((sum, i) => sum + i.planned_minutes, 0)

  return (
    <section className="space-y-4 rounded-xl border p-4 md:p-5">
      <div className="space-y-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Suggested plan · {plan.items.length} {plan.items.length === 1 ? 'step' : 'steps'} ·{' '}
          {formatMinutes(total)}
        </p>
        {plan.rationale && <p className="text-sm">{plan.rationale}</p>}
      </div>
      <Button
        className="h-12 w-full text-base sm:w-auto sm:px-8"
        disabled={accept.isPending}
        onClick={() =>
          accept.mutate(plan.date, {
            onSuccess: () => notify.success('Plan accepted. Start whenever you’re ready.'),
          })
        }
      >
        <Check aria-hidden /> {accept.isPending ? 'Accepting…' : 'Accept plan'}
      </Button>
    </section>
  )
}

/** Progress so far. Counts check-ins of any kind: being honest about a skip is progress too. */
function Summary({ plan }: { plan: Plan }) {
  const checked = plan.items.filter((i) => i.completion).length
  const planned = plan.items.reduce((sum, i) => sum + i.planned_minutes, 0)
  const spent = plan.items.reduce((sum, i) => sum + (i.completion?.actual_minutes ?? 0), 0)
  const allDone = checked === plan.items.length

  return (
    <section className="space-y-3 rounded-xl border p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-semibold">
          {allDone ? 'All checked in' : `${checked} of ${plan.items.length} checked in`}
        </p>
        <p className="text-sm text-muted-foreground">
          {spent ? formatMinutes(spent) : '0 min'} of {formatMinutes(planned)}
        </p>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-label="Steps checked in"
        aria-valuemin={0}
        aria-valuemax={plan.items.length}
        aria-valuenow={checked}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500"
          style={{ width: `${(checked / plan.items.length) * 100}%` }}
        />
      </div>
    </section>
  )
}

function PlanRow({
  item,
  isNext,
  isLast,
  showStatus,
  onOpen,
}: {
  item: PlanItem
  isNext: boolean
  isLast: boolean
  showStatus: boolean
  /** Opens the check-in sheet; absent while the plan is only a suggestion */
  onOpen?: () => void
}) {
  const { data: goals } = useGoals()
  const goal = goals?.find((g) => g.id === item.task.goal_id)
  const status = showStatus ? describeCheckIn(item) : null
  const settled = item.completion !== null

  return (
    <li className="flex gap-3">
      {/* Timeline rail: status icon with a line down to the next step */}
      <div className="flex flex-col items-center pt-4">
        <StatusIcon item={item} showStatus={showStatus} isNext={isNext} />
        {!isLast && <span className="mt-1 w-px flex-1 bg-border" aria-hidden />}
      </div>

      <Card
        onClick={onOpen}
        aria-label={onOpen ? `${item.task.title}: ${status ?? 'check in'}` : undefined}
        className={cn(
          'mb-3 flex min-w-0 flex-1 items-center gap-3 rounded-xl border p-4 text-left',
          isNext && 'border-primary shadow-sm',
          settled && 'bg-secondary/40',
          onOpen &&
            'transition-colors hover:bg-secondary/60 active:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-muted-foreground">
            <span>
              {item.scheduled_start ? formatClock(item.scheduled_start) : 'Anytime'} ·{' '}
              {formatMinutes(item.planned_minutes)}
            </span>
            {isNext && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] text-primary-foreground">
                Up next
              </span>
            )}
          </div>
          <p className={cn('mt-1 font-semibold leading-snug', settled && 'text-muted-foreground')}>
            {item.task.title}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {goal ? goal.title : categoryLabel(item.task.category)}
          </p>
          {item.reason && !settled && <p className="mt-2 text-sm">{item.reason}</p>}
          {status && <p className="mt-2 text-sm font-medium">{status}</p>}
          {item.completion?.note && (
            <p className="mt-1 text-sm text-muted-foreground">“{item.completion.note}”</p>
          )}
        </div>
        {onOpen && <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />}
      </Card>
    </li>
  )
}

/** The step card: a button when it can be checked in, a plain box otherwise. */
function Card({ onClick, ...props }: React.ComponentProps<'div'> & { onClick?: () => void }) {
  if (!onClick) return <div {...props} />
  return <button type="button" onClick={onClick} {...(props as React.ComponentProps<'button'>)} />
}

function StatusIcon({
  item,
  showStatus,
  isNext,
}: {
  item: PlanItem
  showStatus: boolean
  isNext: boolean
}) {
  const outcome = showStatus ? item.completion?.outcome : undefined
  const icons: Record<string, { icon: LucideIcon; label: string; className: string }> = {
    done: { icon: Check, label: 'Done', className: 'bg-primary text-primary-foreground' },
    partial: { icon: CircleDot, label: 'Partly done', className: 'text-foreground' },
    skipped: { icon: CircleMinus, label: 'Skipped', className: 'text-muted-foreground' },
  }
  const match = outcome ? icons[outcome] : undefined

  if (!match) {
    return (
      <Circle
        className={cn('size-6', isNext ? 'text-foreground' : 'text-muted-foreground/60')}
        strokeWidth={isNext ? 2.4 : 2}
        aria-label={isNext ? 'Up next' : 'Not started'}
      />
    )
  }
  const Icon = match.icon
  return (
    <span className={cn('grid size-6 place-items-center rounded-full', match.className)}>
      <Icon
        className={outcome === 'done' ? 'size-4' : 'size-6'}
        strokeWidth={2.4}
        aria-label={match.label}
      />
    </span>
  )
}

function TodaySkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading today’s plan">
      <div className="space-y-3 rounded-xl border p-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-2 w-full" />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="mt-4 size-6 rounded-full" />
          <div className="flex-1 space-y-2 rounded-xl border p-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-5 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  )
}
