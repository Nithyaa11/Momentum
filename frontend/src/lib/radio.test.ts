import type { KeyboardEvent } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { onRadioGroupKeyDown, radioTabIndex } from '@/lib/radio'

const VALUES = ['a', 'b', 'c'] as const

function press(key: string, current: string | null) {
  const focus = vi.fn()
  const event = {
    key,
    preventDefault: vi.fn(),
    currentTarget: { querySelectorAll: () => VALUES.map(() => ({ focus })) },
  } as unknown as KeyboardEvent<HTMLElement>
  const select = vi.fn()
  onRadioGroupKeyDown(event, VALUES, current as (typeof VALUES)[number] | null, select)
  return {
    select,
    focus,
    prevented: (event.preventDefault as ReturnType<typeof vi.fn>).mock.calls.length > 0,
  }
}

describe('onRadioGroupKeyDown', () => {
  it('moves forward and back, wrapping around', () => {
    expect(press('ArrowRight', 'a').select).toHaveBeenCalledWith('b')
    expect(press('ArrowDown', 'c').select).toHaveBeenCalledWith('a')
    expect(press('ArrowLeft', 'a').select).toHaveBeenCalledWith('c')
  })

  it('jumps with Home and End', () => {
    expect(press('Home', 'b').select).toHaveBeenCalledWith('a')
    expect(press('End', 'a').select).toHaveBeenCalledWith('c')
  })

  it('starts from the first option when nothing is selected', () => {
    expect(press('ArrowRight', null).select).toHaveBeenCalledWith('b')
  })

  it('ignores other keys so Tab and typing still work', () => {
    const { select, prevented } = press('Tab', 'a')
    expect(select).not.toHaveBeenCalled()
    expect(prevented).toBe(false)
  })
})

describe('radioTabIndex', () => {
  it('puts only the selected option in the tab order', () => {
    expect([0, 1, 2].map((i) => radioTabIndex(i === 1, i, true))).toEqual([-1, 0, -1])
  })

  it('falls back to the first option when none is selected', () => {
    expect([0, 1, 2].map((i) => radioTabIndex(false, i, false))).toEqual([0, -1, -1])
  })
})
