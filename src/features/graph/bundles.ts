import { nodeRect } from './groups'
import type { MindEdge, MindNode } from './types'

/**
 * Bundles ("cable ties"): a bar that connections pass through, each on its own
 * lane. A bundled connection stays one A→B edge with `data.via`, so the argument
 * read from the board is unchanged; only its route goes through the bar.
 */

/** Width of a new bar and the space each lane takes along it. */
export const BUNDLE_THICKNESS = 14
export const LANE_SPACING = 18

const center = (node: MindNode) => {
  const rect = nodeRect(node)
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

let laneCache: { nodes: MindNode[]; edges: MindEdge[]; lanes: Map<string, string> } | null = null

/**
 * Edge id → "index/count" of its lane in its bundle. Lanes are sorted by where the
 * two ends sit along the bar, so lines run through it without crossing. A string,
 * so render selectors compare by value. Cached per board state.
 */
export function bundleLanes(nodes: MindNode[], edges: MindEdge[]): Map<string, string> {
  if (laneCache?.nodes === nodes && laneCache.edges === edges) return laneCache.lanes
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const groups = new Map<string, { id: string; key: number }[]>()
  for (const edge of edges) {
    const bar = edge.data?.via ? byId.get(edge.data.via) : undefined
    const source = byId.get(edge.source)
    const target = byId.get(edge.target)
    if (bar?.type !== 'bundle' || !source || !target) continue
    const rect = nodeRect(bar)
    const vertical = rect.height >= rect.width
    const a = center(source)
    const b = center(target)
    // Order by the end before the bar (left / above), so lines fan in without crossing;
    // the far end only breaks ties.
    const [near, far] = vertical ? (a.x <= b.x ? [a, b] : [b, a]) : a.y <= b.y ? [a, b] : [b, a]
    const key = vertical ? near.y * 1e4 + far.y : near.x * 1e4 + far.x
    groups.set(bar.id, [...(groups.get(bar.id) ?? []), { id: edge.id, key }])
  }
  const lanes = new Map<string, string>()
  for (const lane of groups.values()) {
    lane.sort((a, b) => a.key - b.key)
    lane.forEach((entry, index) => lanes.set(entry.id, `${index}/${lane.length}`))
  }
  laneCache = { nodes, edges, lanes }
  return lanes
}

/** A new bar across the middle of `edges`, long enough for one lane each. */
export function newBundleRect(nodes: MindNode[], edges: MindEdge[]): { x: number; y: number; width: number; height: number } {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const ends = edges.flatMap((edge) => [edge.source, edge.target].flatMap((id) => (byId.has(id) ? [center(byId.get(id)!)] : [])))
  const mx = ends.reduce((sum, point) => sum + point.x, 0) / Math.max(ends.length, 1)
  const my = ends.reduce((sum, point) => sum + point.y, 0) / Math.max(ends.length, 1)
  const height = Math.max(60, edges.length * LANE_SPACING + 24)
  return { x: mx - BUNDLE_THICKNESS / 2, y: my - height / 2, width: BUNDLE_THICKNESS, height }
}
