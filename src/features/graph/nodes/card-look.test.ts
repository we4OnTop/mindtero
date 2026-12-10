import { describe, expect, it } from 'vitest'
import { textColorFor } from './card-look'

describe('textColorFor', () => {
  it('picks dark text on light fills and light text on dark fills', () => {
    expect(textColorFor('#ffffff')).toBe('#111827')
    expect(textColorFor('#fff')).toBe('#111827')
    expect(textColorFor('#0f172a')).toBe('#f9fafb')
  })
  it('leaves non-hex or missing fills alone', () => {
    expect(textColorFor(undefined)).toBeUndefined()
    expect(textColorFor('var(--card)')).toBeUndefined()
  })
})
