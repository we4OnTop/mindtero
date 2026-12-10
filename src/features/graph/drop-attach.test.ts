import { describe, expect, it } from 'vitest'
import { ATTACH_GAP, attachPositions, sideAt } from './drop-attach'

const card = { x: 0, y: 0, width: 400, height: 100 }

describe('sideAt', () => {
  it('picks the side the pointer is nearest to, relative to the card size', () => {
    expect(sideAt(card, { x: 10, y: 50 })).toBe('left')
    expect(sideAt(card, { x: 390, y: 50 })).toBe('right')
    expect(sideAt(card, { x: 200, y: 5 })).toBe('top')
    expect(sideAt(card, { x: 200, y: 95 })).toBe('bottom')
  })
})

describe('attachPositions', () => {
  it('places one card left of the card, centred on it', () => {
    expect(attachPositions(card, 'left', [{ width: 200, height: 60 }])).toEqual([{ x: -ATTACH_GAP - 200, y: 20 }])
  })
  it('stacks several cards below without overlap', () => {
    const [a, b] = attachPositions(card, 'bottom', [
      { width: 100, height: 50 },
      { width: 100, height: 50 },
    ])
    expect(a!.y).toBe(100 + ATTACH_GAP)
    expect(b!.x - a!.x).toBeGreaterThanOrEqual(100)
  })
})
