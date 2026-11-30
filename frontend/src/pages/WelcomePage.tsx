import { ArrowLeft, Moon, Plus, Sun, Sunrise, Sunset, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import { useCompleteOnboarding, useMe } from '@/lib/queries'
import { WEEKDAYS, type TimeOfDay, type Weekday } from '@/lib/types'
import { cn } from '@/lib/utils'

/**
 * Welcome flow: 3 short steps, aiming for under 2 minutes.
 * Nothing is saved until the last step, then everything is sent in one request.
 */

const CATEGORIES = ['Learning', 'Fitness', 'Career', 'Project', 'Health', 'Personal']
const MAX_GOALS = 3
const DAY_OPTIONS = [0, 15, 30, 45, 60, 90, 120, 180]
const DAY_NAMES: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}
const TIMES: { value: TimeOfDay; label: string; hours: string; icon: LucideIcon }[] = [
  { value: 'morning', label: 'Morning', hours: '5am – 12pm', icon: Sunrise },
  { value: 'afternoon', label: 'Afternoon', hours: '12pm – 5pm', icon: Sun },
  { value: 'evening', label: 'Evening', hours: '5pm – 9pm', icon: Sunset },
  { value: 'night', label: 'Night', hours: '9pm – late', icon: Moon },
]

type GoalDraft = { key: number; title: string; category: string }

export function WelcomePage() {
  const { data: me } = useMe()
  const navigate = useNavigate()
  const onboarding = useCompleteOnboarding()

  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [goals, setGoals] = useState<GoalDraft[]>([{ key: 0, title: '', category: '' }])
  const [week, setWeek] = useState<Record<Weekday, number>>({
    mon: 45, tue: 45, wed: 45, thu: 45, fri: 45, sat: 90, sun: 90,
  })
  const [bestTime, setBestTime] = useState<TimeOfDay | null>(null)

  if (me?.onboarded) return <Navigate to="/" replace />

  const filledGoals = goals.filter((g) => g.title.trim())
  const titles = filledGoals.map((g) => g.title.trim().toLowerCase())
  const hasDuplicate = new Set(titles).size !== titles.length
  const step1Ready =
    name.trim() !== '' &&
    filledGoals.length > 0 &&
    filledGoals.every((g) => g.category) &&
    !hasDuplicate
  const weekTotal = WEEKDAYS.reduce((sum, day) => sum + week[day], 0)

  const steps = [
    {
      title: 'Welcome to Momentum',
      subtitle: 'Tell us what you want to make progress on. You can change all of this later.',
      ready: step1Ready,
      hint: hasDuplicate ? 'Each goal needs a different name.' : undefined,
      body: <GoalsStep name={name} setName={setName} goals={goals} setGoals={setGoals} />,
    },
    {
      title: 'How much time do you have?',
      subtitle: 'Be honest, not hopeful. Momentum plans around this so days feel doable.',
      ready: weekTotal > 0,
      hint: weekTotal === 0 ? 'Pick some time on at least one day.' : undefined,
      body: <TimeStep week={week} setWeek={setWeek} />,
    },
    {
      title: 'When do you focus best?',
      subtitle: 'Harder tasks go here first. Momentum adjusts as it learns.',
      ready: bestTime !== null,
      body: <BestTimeStep value={bestTime} onChange={setBestTime} />,
    },
  ]
  const current = steps[step]
  const isLast = step === steps.length - 1

  function next() {
    if (!current.ready) return
    if (!isLast) {
      setStep(step + 1)
      window.scrollTo({ top: 0 })
      return
    }
    onboarding.mutate(
      {
        name: name.trim(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        availability: week,
        best_time_of_day: bestTime!,
        goals: filledGoals.map((g) => ({ title: g.title.trim(), category: g.category.toLowerCase() })),
      },
      {
        onSuccess: (saved) => {
          notify.success(`You’re all set, ${saved.name}.`)
          navigate('/', { replace: true })
        },
      },
    )
  }

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <form
        className="mx-auto flex w-full max-w-lg flex-1 flex-col px-4 pt-[calc(1rem+env(safe-area-inset-top))] md:pt-12"
        onSubmit={(e) => {
          e.preventDefault()
          next()
        }}
      >
        <div className="flex h-11 items-center gap-2">
          {step > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="-ml-2 size-11"
              onClick={() => setStep(step - 1)}
              aria-label="Back"
            >
              <ArrowLeft className="size-5" />
            </Button>
          )}
          <p className="text-xs font-medium text-muted-foreground">
            Step {step + 1} of {steps.length}
          </p>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5" aria-hidden>
          {steps.map((s, i) => (
            <span
              key={s.title}
              className={cn('h-1 rounded-full', i <= step ? 'bg-primary' : 'bg-secondary')}
            />
          ))}
        </div>

        <header className="mt-8 mb-6 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{current.title}</h1>
          <p className="text-sm text-muted-foreground">{current.subtitle}</p>
        </header>

        <div className="flex-1 pb-6 md:flex-none">{current.body}</div>

        {/* Sticky on phones so the main action is always under the thumb */}
        <div className="sticky bottom-0 -mx-4 border-t bg-background/90 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:pb-12">
          {current.hint && (
            <p className="mb-2 text-center text-sm text-muted-foreground" role="status">
              {current.hint}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            className="h-12 w-full text-base"
            disabled={!current.ready || onboarding.isPending}
          >
            {isLast ? (onboarding.isPending ? 'Setting up…' : 'Start using Momentum') : 'Continue'}
          </Button>
        </div>
      </form>
    </div>
  )
}

// ---------- Step 1: name and goals ----------

function GoalsStep({
  name,
  setName,
  goals,
  setGoals,
}: {
  name: string
  setName: (v: string) => void
  goals: GoalDraft[]
  setGoals: (g: GoalDraft[]) => void
}) {
  const nameId = useId()
  const update = (key: number, patch: Partial<GoalDraft>) =>
    setGoals(goals.map((g) => (g.key === key ? { ...g, ...patch } : g)))

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <label htmlFor={nameId} className="text-sm font-medium">
          What should we call you?
        </label>
        <Input
          id={nameId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your first name"
          autoComplete="given-name"
          maxLength={100}
          autoFocus
        />
      </div>

      <fieldset className="space-y-4">
        <legend className="mb-2 text-sm font-medium">
          Your goals <span className="font-normal text-muted-foreground">(1 to 3)</span>
        </legend>
        {goals.map((goal, index) => (
          <div key={goal.key} className="space-y-3 rounded-xl border p-4">
            <div className="flex items-center gap-2">
              <Input
                value={goal.title}
                onChange={(e) => update(goal.key, { title: e.target.value })}
                placeholder={index === 0 ? 'e.g. Get comfortable with SQL' : 'Another goal'}
                aria-label={`Goal ${index + 1}`}
                maxLength={200}
              />
              {goals.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0"
                  onClick={() => setGoals(goals.filter((g) => g.key !== goal.key))}
                  aria-label={`Remove goal ${index + 1}`}
                >
                  <X className="size-4" />
                </Button>
              )}
            </div>
            <ChoiceGroup
              label={`Category for goal ${index + 1}`}
              options={CATEGORIES.map((c) => ({ value: c, label: c }))}
              value={goal.category}
              onChange={(category) => update(goal.key, { category })}
            />
          </div>
        ))}
        {goals.length < MAX_GOALS && (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={() =>
              setGoals([...goals, { key: Math.max(...goals.map((g) => g.key)) + 1, title: '', category: '' }])
            }
          >
            <Plus /> Add another goal
          </Button>
        )}
      </fieldset>
    </div>
  )
}

// ---------- Step 2: time per day ----------

function TimeStep({
  week,
  setWeek,
}: {
  week: Record<Weekday, number>
  setWeek: (w: Record<Weekday, number>) => void
}) {
  const weekdays = WEEKDAYS.slice(0, 5)
  const weekend = WEEKDAYS.slice(5)
  const sameAll = (days: Weekday[]) => days.every((d) => week[d] === week[days[0]])
  // Start simple (weekdays / weekend); open per-day editing if the values already differ
  const [perDay, setPerDay] = useState(!sameAll(weekdays) || !sameAll(weekend))

  const setDays = (days: Weekday[], minutes: number) =>
    setWeek({ ...week, ...Object.fromEntries(days.map((d) => [d, minutes])) })
  const options = DAY_OPTIONS.map((m) => ({ value: String(m), label: formatMinutes(m) }))
  const total = WEEKDAYS.reduce((sum, d) => sum + week[d], 0)

  return (
    <div className="space-y-8">
      {perDay ? (
        WEEKDAYS.map((day) => (
          <TimeRow key={day} label={DAY_NAMES[day]}>
            <ChoiceGroup
              label={DAY_NAMES[day]}
              options={options}
              value={String(week[day])}
              onChange={(v) => setDays([day], Number(v))}
            />
          </TimeRow>
        ))
      ) : (
        <>
          <TimeRow label="Weekdays" note="Monday to Friday, per day">
            <ChoiceGroup
              label="Weekdays"
              options={options}
              value={String(week.mon)}
              onChange={(v) => setDays(weekdays, Number(v))}
            />
          </TimeRow>
          <TimeRow label="Weekends" note="Saturday and Sunday, per day">
            <ChoiceGroup
              label="Weekends"
              options={options}
              value={String(week.sat)}
              onChange={(v) => setDays(weekend, Number(v))}
            />
          </TimeRow>
        </>
      )}

      <div className="flex items-center justify-between gap-4 rounded-xl bg-secondary px-4 py-3 text-sm">
        <span>
          About <strong className="font-semibold">{formatMinutes(total)}</strong> a week
        </span>
        {!perDay && (
          <button
            type="button"
            className="font-medium underline underline-offset-4"
            onClick={() => setPerDay(true)}
          >
            Set each day
          </button>
        )}
      </div>
    </div>
  )
}

function TimeRow({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">
        {label} {note && <span className="font-normal text-muted-foreground">· {note}</span>}
      </p>
      {children}
    </div>
  )
}

// ---------- Step 3: best time of day ----------

function BestTimeStep({
  value,
  onChange,
}: {
  value: TimeOfDay | null
  onChange: (v: TimeOfDay) => void
}) {
  return (
    <div role="radiogroup" aria-label="Best time to focus" className="grid grid-cols-2 gap-3">
      {TIMES.map(({ value: option, label, hours, icon: Icon }) => {
        const selected = value === option
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option)}
            className={cn(
              'flex min-h-28 flex-col items-start justify-between rounded-xl border p-4 text-left transition-colors',
              'focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
              selected
                ? 'border-primary bg-primary text-primary-foreground'
                : 'hover:bg-secondary/60 active:bg-secondary',
            )}
          >
            <Icon className="size-6" aria-hidden />
            <span>
              <span className="block font-semibold">{label}</span>
              <span className={cn('text-xs', selected ? 'opacity-80' : 'text-muted-foreground')}>
                {hours}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

// ---------- Shared ----------

/** A row of pill buttons where exactly one can be picked (radio semantics). */
function ChoiceGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'h-10 rounded-full border px-4 text-sm font-medium transition-colors',
              'focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
              selected
                ? 'border-primary bg-primary text-primary-foreground'
                : 'hover:bg-secondary/60 active:bg-secondary',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function formatMinutes(minutes: number): string {
  if (minutes === 0) return 'None'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest ? `${hours} h ${rest}` : `${hours} h`
}
