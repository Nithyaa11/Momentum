import { Archive } from 'lucide-react'
import { useId, useState } from 'react'

import { ChoiceGroup } from '@/components/ChoiceGroup'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { categoryChoices, PRIORITY_LABELS } from '@/lib/goals'
import type { Goal, GoalInput } from '@/lib/types'

const PRIORITY_CHOICES = [1, 2, 3].map((p) => ({ value: String(p), label: PRIORITY_LABELS[p] }))

/** Add or edit a goal. Used inside ResponsiveDialog. */
export function GoalForm({
  goal,
  pending,
  onSubmit,
  onArchive,
}: {
  goal?: Goal
  pending: boolean
  onSubmit: (input: GoalInput) => void
  onArchive?: () => void
}) {
  const ids = { title: useId(), date: useId(), notes: useId() }
  const [title, setTitle] = useState(goal?.title ?? '')
  const [category, setCategory] = useState(goal?.category ?? '')
  const [priority, setPriority] = useState<1 | 2 | 3>(goal?.priority ?? 2)
  const [targetDate, setTargetDate] = useState(goal?.target_date ?? '')
  const [notes, setNotes] = useState(goal?.description ?? '')

  const ready = title.trim() !== '' && category !== ''

  return (
    <form
      className="flex flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready) return
        onSubmit({
          title: title.trim(),
          category,
          priority,
          target_date: targetDate || null,
          description: notes.trim() || null,
        })
      }}
    >
      <div className="space-y-6 px-5 pt-4 pb-6">
        <Field label="Goal" htmlFor={ids.title}>
          <Input
            id={ids.title}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Get comfortable with SQL"
            maxLength={200}
            autoFocus={!goal}
          />
        </Field>

        <Field label="Category">
          <ChoiceGroup
            label="Category"
            options={categoryChoices(goal?.category)}
            value={category}
            onChange={setCategory}
          />
        </Field>

        <Field label="Priority" hint="High-priority goals get the best time slots.">
          <ChoiceGroup
            label="Priority"
            options={PRIORITY_CHOICES}
            value={String(priority)}
            onChange={(v) => setPriority(Number(v) as 1 | 2 | 3)}
          />
        </Field>

        <Field label="Target date" optional htmlFor={ids.date}>
          <div className="flex items-center gap-2">
            <Input
              id={ids.date}
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-auto min-w-44"
            />
            {targetDate && (
              <Button
                type="button"
                variant="ghost"
                className="h-11"
                onClick={() => setTargetDate('')}
              >
                Clear
              </Button>
            )}
          </div>
        </Field>

        <Field label="Notes" optional htmlFor={ids.notes}>
          <Textarea
            id={ids.notes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Why it matters, or what “done” looks like"
            maxLength={2000}
          />
        </Field>
      </div>

      {/* Stays visible while the form scrolls on small screens */}
      <div className="sticky bottom-0 flex flex-col-reverse gap-2 border-t bg-background px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between md:pb-4">
        {onArchive ? (
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            onClick={onArchive}
            disabled={pending}
          >
            <Archive aria-hidden /> Archive goal
          </Button>
        ) : (
          <span className="hidden sm:block" />
        )}
        <Button type="submit" className="h-11 sm:px-6" disabled={!ready || pending}>
          {pending ? 'Saving…' : goal ? 'Save changes' : 'Add goal'}
        </Button>
      </div>
    </form>
  )
}

function Field({
  label,
  htmlFor,
  hint,
  optional = false,
  children,
}: {
  label: string
  htmlFor?: string
  hint?: string
  optional?: boolean
  children: React.ReactNode
}) {
  const Label = htmlFor ? 'label' : 'p'
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="block text-sm font-medium">
        {label} {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
