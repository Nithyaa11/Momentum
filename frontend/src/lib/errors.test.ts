import { describe, expect, it } from 'vitest'

import { ApiError } from '@/lib/api'
import { errorMessage, isNotFound } from '@/lib/errors'

describe('errorMessage', () => {
  it('hides server details on 5xx', () => {
    expect(errorMessage(new ApiError(500, 'Traceback ...'))).toMatch(/on our side/)
  })

  it('explains an unreachable server', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toMatch(/Can’t reach Momentum/)
  })

  it('shows the first FastAPI validation error readably', () => {
    const detail = [{ loc: ['body', 'title'], msg: 'Value error, title is too long' }]
    expect(errorMessage(new ApiError(422, detail))).toBe('title: title is too long')
  })

  it('passes through plain API messages', () => {
    expect(errorMessage(new ApiError(409, 'Plan already has check-ins'))).toBe(
      'Plan already has check-ins',
    )
  })

  it('falls back for anything else', () => {
    expect(errorMessage('weird')).toBe('Something unexpected happened.')
  })
})

describe('isNotFound', () => {
  it('is true only for API 404s', () => {
    expect(isNotFound(new ApiError(404, 'nope'))).toBe(true)
    expect(isNotFound(new ApiError(500, 'boom'))).toBe(false)
    expect(isNotFound(new Error('404'))).toBe(false)
  })
})
