import { describe, expect, it } from 'vitest'
import { edgeWaypoints, orthogonalize, outlinePoint, polylineMidpoint, roundedPolylinePath, splinePath } from './edge-path'

describe('edgeWaypoints', () => {
  it('reads the legacy single bend point of older boards', () => {
    expect(edgeWaypoints({ kind: 'related', bend: { x: 5, y: 6 } })).toEqual([{ x: 5, y: 6 }])
  })
  it('prefers waypoints over a stale bend', () => {
    expect(edgeWaypoints({ kind: 'related', bend: { x: 5, y: 6 }, points: [{ x: 1, y: 2 }] })).toEqual([{ x: 1, y: 2 }])
    expect(edgeWaypoints(undefined)).toEqual([])
  })
})

describe('orthogonalize', () => {
  it('inserts one elbow per diagonal hop, alternating direction', () => {
    const route = orthogonalize([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 20 }], true)
    expect(route).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 20, y: 20 },
    ])
  })
  it('keeps already aligned hops straight', () => {
    expect(orthogonalize([{ x: 0, y: 0 }, { x: 0, y: 10 }], true)).toHaveLength(2)
  })
})

describe('roundedPolylinePath', () => {
  it('draws sharp corners at radius 0 and arcs otherwise', () => {
    const points = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]
    expect(roundedPolylinePath(points, 0)).toBe('M 0 0 L 100 0 L 100 100')
    expect(roundedPolylinePath(points, 20)).toBe('M 0 0 L 80 0 Q 100 0 100 20 L 100 100')
  })
  it('clamps the arc to half the shorter segment', () => {
    expect(roundedPolylinePath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 100 }], 50)).toContain('L 5 0 Q 10 0 10 5')
  })
})

describe('splinePath', () => {
  it('passes through every point', () => {
    const path = splinePath([{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 0 }])
    expect(path.startsWith('M 0 0')).toBe(true)
    expect(path).toContain('50 50 C')
    expect(path.endsWith('100 0')).toBe(true)
  })
})

describe('polylineMidpoint', () => {
  it('finds the halfway point by length', () => {
    expect(polylineMidpoint([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }])).toEqual({ x: 100, y: 0 })
  })
})

describe('outlinePoint', () => {
  const center = { x: 0, y: 0 }
  it('meets an ellipse and a diamond on their outline', () => {
    expect(outlinePoint('ellipse', center, 100, 50, { x: 500, y: 0 })).toEqual({ x: 100, y: 0 })
    const onDiamond = outlinePoint('diamond', center, 100, 50, { x: 100, y: 50 })
    expect(onDiamond.x / 100 + onDiamond.y / 50).toBeCloseTo(1)
  })
  it('meets the flat top of a hexagon and its pointy side', () => {
    expect(outlinePoint('hexagon', center, 100, 50, { x: 0, y: -300 })).toEqual({ x: 0, y: -50 })
    expect(outlinePoint('hexagon', center, 100, 50, { x: 300, y: 0 })).toEqual({ x: 100, y: 0 })
  })
})
