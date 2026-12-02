import type { KeyboardEvent } from 'react'

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/**
 * Keyboard behavior of a native radio group, for custom role="radio" buttons:
 * arrows move and select (wrapping), Home/End jump to the ends.
 * Attach to the role="radiogroup" element.
 */
export function onRadioGroupKeyDown<T extends string>(
  event: KeyboardEvent<HTMLElement>,
  values: readonly T[],
  current: T | null | undefined,
  select: (value: T) => void,
) {
  const count = values.length
  const index = Math.max(0, current == null ? 0 : values.indexOf(current))
  let next: number
  if (event.key in STEP) next = (index + STEP[event.key] + count) % count
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = count - 1
  else return

  event.preventDefault()
  select(values[next])
  event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus()
}

/** Only one radio is in the tab order: the selected one, or the first if none is. */
export function radioTabIndex(selected: boolean, index: number, hasSelection: boolean): 0 | -1 {
  return selected || (!hasSelection && index === 0) ? 0 : -1
}
