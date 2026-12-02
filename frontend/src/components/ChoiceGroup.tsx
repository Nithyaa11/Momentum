import { onRadioGroupKeyDown, radioTabIndex } from '@/lib/radio'
import { cn } from '@/lib/utils'

export type Choice = { value: string; label: string }

/** A row of pill buttons where exactly one can be picked (radio semantics). */
export function ChoiceGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Choice[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex flex-wrap gap-2"
      onKeyDown={(e) =>
        onRadioGroupKeyDown(
          e,
          options.map((o) => o.value),
          value,
          onChange,
        )
      }
    >
      {options.map((option, index) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={radioTabIndex(
              selected,
              index,
              options.some((o) => o.value === value),
            )}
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
