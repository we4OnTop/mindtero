import type { XYPosition } from '@xyflow/react'

/**
 * Dropping onto a card attaches the new cards on the side the pointer is on and
 * links them to it. Pure geometry, so it is testable without a canvas.
 */

export type Side = 'top' | 'right' | 'bottom' | 'left'
export type Rect = { x: number; y: number; width: number; height: number }
type Size = { width: number; height: number }

/** Space between the card and what is attached to it. */
export const ATTACH_GAP = 90
/** Space between several cards attached in one drop. */
const STACK_GAP = 24

/** Side of `rect` facing `point`; scaled by the half-size so wide cards don't always pick top/bottom. */
export function sideAt(rect: Rect, point: XYPosition): Side {
  const dx = (point.x - (rect.x + rect.width / 2)) / (rect.width / 2)
  const dy = (point.y - (rect.y + rect.height / 2)) / (rect.height / 2)
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'left' : 'right'
  return dy < 0 ? 'top' : 'bottom'
}

/** Positions for `sizes` next to `rect` on `side`, stacked and centred on the card. */
export function attachPositions(rect: Rect, side: Side, sizes: Size[]): XYPosition[] {
  const vertical = side === 'left' || side === 'right'
  const total =
    sizes.reduce((sum, size) => sum + (vertical ? size.height : size.width), 0) + STACK_GAP * Math.max(sizes.length - 1, 0)
  let offset = vertical ? rect.y + rect.height / 2 - total / 2 : rect.x + rect.width / 2 - total / 2
  return sizes.map((size) => {
    const along = offset
    offset += (vertical ? size.height : size.width) + STACK_GAP
    switch (side) {
      case 'left':
        return { x: rect.x - ATTACH_GAP - size.width, y: along }
      case 'right':
        return { x: rect.x + rect.width + ATTACH_GAP, y: along }
      case 'top':
        return { x: along, y: rect.y - ATTACH_GAP - size.height }
      default:
        return { x: along, y: rect.y + rect.height + ATTACH_GAP }
    }
  })
}
