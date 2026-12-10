import { describe, expect, it } from 'vitest'
import { bundleLanes, newBundleRect } from './bundles'
import type { MindEdge, MindNode } from './types'

const note = (id: string, x: number, y: number): MindNode => ({
  id,
  type: 'note',
  position: { x, y },
  width: 100,
  height: 40,
  data: { text: id },
})
const bar: MindNode = { id: 'bar', type: 'bundle', position: { x: 300, y: 0 }, width: 14, height: 200, data: {} }
const edge = (id: string, source: string, target: string, via?: string): MindEdge => ({
  id,
  source,
  target,
  type: 'relation',
  data: { kind: 'related', via },
})

describe('bundleLanes', () => {
  it('orders lanes top to bottom by where the ends sit, so lines do not cross', () => {
    const nodes = [note('a', 0, 300), note('b', 0, 0), note('c', 600, 300), note('d', 600, 0), bar]
    const edges = [edge('low', 'a', 'c', 'bar'), edge('high', 'b', 'd', 'bar'), edge('free', 'a', 'd')]
    const lanes = bundleLanes(nodes, edges)
    expect(lanes.get('high')).toBe('0/2')
    expect(lanes.get('low')).toBe('1/2')
    expect(lanes.has('free')).toBe(false)
  })
  it('ignores a bundle that is no longer on the board', () => {
    expect(bundleLanes([note('a', 0, 0), note('b', 0, 0)], [edge('x', 'a', 'b', 'gone')]).size).toBe(0)
  })
})

describe('newBundleRect', () => {
  it('sits between the ends and has room for every lane', () => {
    const nodes = [note('a', 0, 0), note('b', 400, 0)]
    const rect = newBundleRect(nodes, [edge('x', 'a', 'b')])
    expect(rect.x + rect.width / 2).toBe(250)
    expect(rect.height).toBeGreaterThanOrEqual(60)
  })
})
