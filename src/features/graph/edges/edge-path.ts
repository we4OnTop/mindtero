import type { EdgeShape, RelationEdgeData } from '../types'

/**
 * Geometry for hand-routed connections: a line runs from the source border through
 * the user's waypoints to the target border. Pure functions, so they are testable
 * without a canvas.
 */

export type Point = { x: number; y: number }

/** Corner radius a shape uses when the edge sets none. */
export const DEFAULT_RADIUS: Record<EdgeShape, number> = { bezier: 0, straight: 0, step: 0, smoothstep: 12 }

export const CORNER_OPTIONS = [
  { label: 'Sharp corners', radius: 0 },
  { label: 'Slightly rounded', radius: 8 },
  { label: 'Rounded', radius: 20 },
  { label: 'Very rounded', radius: 48 },
] as const

/** Waypoints of an edge; boards from before waypoints carry a single `bend`. */
export function edgeWaypoints(data: RelationEdgeData | undefined): Point[] {
  if (data?.points?.length) return data.points
  return data?.bend ? [data.bend] : []
}

/**
 * Squared routing through waypoints: each hop becomes one horizontal and one
 * vertical run. The first run follows the side the line leaves the source from.
 */
export function orthogonalize(points: Point[], startHorizontal: boolean): Point[] {
  const result: Point[] = points.length ? [points[0]!] : []
  let horizontal = startHorizontal
  for (let index = 1; index < points.length; index++) {
    const from = points[index - 1]!
    const to = points[index]!
    if (from.x !== to.x && from.y !== to.y) {
      result.push(horizontal ? { x: to.x, y: from.y } : { x: from.x, y: to.y })
      horizontal = !horizontal
    }
    result.push(to)
  }
  return result
}

/** Polyline with each inner corner cut by an arc of up to `radius` px. */
export function roundedPolylinePath(points: Point[], radius: number): string {
  if (points.length === 0) return ''
  const [first] = points
  let path = `M ${first!.x} ${first!.y}`
  for (let index = 1; index < points.length - 1; index++) {
    const prev = points[index - 1]!
    const corner = points[index]!
    const next = points[index + 1]!
    const inLength = Math.hypot(corner.x - prev.x, corner.y - prev.y)
    const outLength = Math.hypot(next.x - corner.x, next.y - corner.y)
    // Never cut more than half a segment, or neighbouring arcs would overlap.
    const r = Math.min(radius, inLength / 2, outLength / 2)
    if (r <= 0.5 || inLength === 0 || outLength === 0) {
      path += ` L ${corner.x} ${corner.y}`
      continue
    }
    const before = { x: corner.x - ((corner.x - prev.x) / inLength) * r, y: corner.y - ((corner.y - prev.y) / inLength) * r }
    const after = { x: corner.x + ((next.x - corner.x) / outLength) * r, y: corner.y + ((next.y - corner.y) / outLength) * r }
    path += ` L ${before.x} ${before.y} Q ${corner.x} ${corner.y} ${after.x} ${after.y}`
  }
  const last = points[points.length - 1]!
  if (points.length > 1) path += ` L ${last.x} ${last.y}`
  return path
}

/** Smooth curve passing through every point (Catmull-Rom as cubic Béziers). */
export function splinePath(points: Point[]): string {
  if (points.length === 0) return ''
  let path = `M ${points[0]!.x} ${points[0]!.y}`
  for (let index = 0; index < points.length - 1; index++) {
    const p0 = points[index - 1] ?? points[index]!
    const p1 = points[index]!
    const p2 = points[index + 1]!
    const p3 = points[index + 2] ?? p2
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    path += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`
  }
  return path
}

/** Point halfway along a polyline, where the label sits. */
export function polylineMidpoint(points: Point[]): Point {
  if (points.length < 2) return points[0] ?? { x: 0, y: 0 }
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index]!.x, point.y - points[index]!.y))
  let remaining = lengths.reduce((sum, length) => sum + length, 0) / 2
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index]!
    if (remaining <= length && length > 0) {
      const t = remaining / length
      const from = points[index]!
      const to = points[index + 1]!
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }
    }
    remaining -= length
  }
  return points[points.length - 1]!
}

/**
 * Where a line from the centre of a non-rectangular card towards `toward` crosses
 * its outline. In coordinates scaled to the half-size (u, v in -1..1) every outline
 * is `f(u, v) = 1`, so the crossing is the ray scaled by 1 / f.
 */
export function outlinePoint(
  shape: 'ellipse' | 'diamond' | 'hexagon',
  center: Point,
  halfWidth: number,
  halfHeight: number,
  toward: Point,
): Point {
  const dx = toward.x - center.x
  const dy = toward.y - center.y
  const u = Math.abs(dx) / halfWidth
  const v = Math.abs(dy) / halfHeight
  const f =
    shape === 'ellipse'
      ? Math.hypot(u, v)
      : shape === 'diamond'
        ? u + v
        : // Pointy left/right, flat top/bottom; corners at u = ±0.5 (see SHAPE_POINTS).
          Math.max(v, u + 0.5 * v)
  if (f === 0) return center
  return { x: center.x + dx / f, y: center.y + dy / f }
}
