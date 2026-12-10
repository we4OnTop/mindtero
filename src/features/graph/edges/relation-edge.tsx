import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  Position,
  useInternalNode,
  useReactFlow,
  type EdgeProps,
  type EdgeTypes,
  type InternalNode,
} from '@xyflow/react'
import { memo, useState } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ArrowLeftRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSettings } from '@/lib/settings'
import { RELATIONS, RELATION_KINDS, relationSpec } from '../relations'
import { useBoards } from '../store'
import { bundleLanes, LANE_SPACING } from '../bundles'
import { isOutlineShape } from '../nodes/card-look'
import { CORNER_OPTIONS, DEFAULT_RADIUS, edgeWaypoints, orthogonalize, outlinePoint, polylineMidpoint, roundedPolylinePath, splinePath, type Point } from './edge-path'
import { EDGE_ARROWS, EDGE_SHAPES, EDGE_SHAPE_LABELS, type EdgeArrow, type EdgeShape, type MindEdge, type MindNode } from '../types'

export const ARROW_LABELS: Record<EdgeArrow, string> = {
  none: 'No arrows',
  end: 'Arrow at end',
  start: 'Arrow at start',
  both: 'Arrows at both ends',
}

export const markerId = (kind: string) => `mindtero-arrow-${kind}`

/**
 * Arrowheads live in a document-level <defs> so each relation can own a marker in
 * its exact colour; React Flow's built-in markers cannot read CSS variables.
 */
export function EdgeMarkerDefs() {
  return (
    <svg className="pointer-events-none absolute size-0" aria-hidden>
      <defs>
        {RELATION_KINDS.map((kind) => {
          const spec = RELATIONS[kind]
          return (
            <marker
              key={kind}
              id={markerId(kind)}
              viewBox="0 0 12 12"
              refX="10"
              refY="6"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
              markerUnits="strokeWidth"
            >
              {spec.marker !== 'arrow' ? (
                <path d="M 1 1 L 11 6 L 1 11 z" fill={spec.color} />
              ) : (
                <path
                  d="M 1 1 L 11 6 L 1 11"
                  fill="none"
                  stroke={spec.color}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </marker>
          )
        })}
      </defs>
    </svg>
  )
}

/**
 * Connections start from anywhere on a card, so the edge endpoint is computed
 * dynamically: the point on the source/target *card border* that faces the
 * other node. Handle coordinates only serve as a fallback until node sizes
 * are measured.
 */
function borderAnchor(
  node: InternalNode<MindNode> | undefined,
  fallbackX: number,
  fallbackY: number,
  otherX: number,
  otherY: number,
  /** Leave only through the left/right (`horizontal`) or top/bottom sides; bundles use it. */
  axis?: 'horizontal' | 'vertical',
): { x: number; y: number; position: Position } {
  const width = node?.measured.width ?? node?.width
  const height = node?.measured.height ?? node?.height
  const origin = node?.internals.positionAbsolute
  if (!origin || !width || !height) {
    return { x: fallbackX, y: fallbackY, position: Position.Left }
  }

  const center = { x: origin.x + width / 2, y: origin.y + height / 2 }
  const dx = otherX - center.x
  const dy = otherY - center.y

  const shape = node && 'look' in node.data ? node.data.look?.shape : undefined
  if (isOutlineShape(shape)) {
    const point = outlinePoint(shape, center, width / 2, height / 2, { x: otherX, y: otherY })
    const position =
      (axis ? axis === 'horizontal' : Math.abs(dx) / width >= Math.abs(dy) / height)
        ? dx > 0 ? Position.Right : Position.Left
        : dy > 0 ? Position.Bottom : Position.Top
    return { ...point, position }
  }

  // Normalised so wide cards don't always pick top/bottom.
  const horizontal = Math.abs(dx) / (width / 2)
  const vertical = Math.abs(dy) / (height / 2)

  if (axis ? axis === 'horizontal' : horizontal >= vertical) {
    const side = dx > 0 ? Position.Right : Position.Left
    return {
      x: dx > 0 ? origin.x + width : origin.x,
      y: Math.min(Math.max(otherY, origin.y + 14), origin.y + height - 14),
      position: side,
    }
  }
  const side = dy > 0 ? Position.Bottom : Position.Top
  return {
    x: Math.min(Math.max(otherX, origin.x + 18), origin.x + width - 18),
    y: dy > 0 ? origin.y + height : origin.y,
    position: side,
  }
}

function edgeCenter(
  node: InternalNode<MindNode> | undefined,
  fallback: { x: number; y: number },
): { x: number; y: number } {
  const width = node?.measured.width
  const height = node?.measured.height
  const origin = node?.internals.positionAbsolute
  if (!origin || !width || !height) return fallback
  return { x: origin.x + width / 2, y: origin.y + height / 2 }
}

/** Routing style from the edge data or the global default. */
export function resolveShape(shape: EdgeShape | undefined, fallback: EdgeShape): EdgeShape {
  return shape ?? fallback
}

/** SVG path for the chosen routing style, routed through any waypoints. */
function buildPath(
  shape: EdgeShape,
  source: Point,
  sourcePosition: Position,
  target: Point,
  targetPosition: Position,
  waypoints: Point[],
  radius: number,
  bundled = false,
): [string, number, number] {
  if (bundled && shape === 'bezier') return bundlePath(source, sourcePosition, waypoints[0]!, waypoints[1]!, target, targetPosition)
  if (waypoints.length) {
    const vertices = [source, ...waypoints, target]
    const route =
      shape === 'step' || shape === 'smoothstep'
        ? orthogonalize(vertices, sourcePosition === Position.Left || sourcePosition === Position.Right)
        : vertices
    const path = shape === 'bezier' ? splinePath(route) : roundedPolylinePath(route, radius)
    const mid = polylineMidpoint(route)
    return [path, mid.x, mid.y]
  }

  switch (shape) {
    case 'straight': {
      const [path, labelX, labelY] = getStraightPath({ sourceX: source.x, sourceY: source.y, targetX: target.x, targetY: target.y })
      return [path, labelX, labelY]
    }
    case 'step':
    case 'smoothstep': {
      const [path, labelX, labelY] = getSmoothStepPath({
        sourceX: source.x,
        sourceY: source.y,
        sourcePosition,
        targetX: target.x,
        targetY: target.y,
        targetPosition,
        borderRadius: radius,
      })
      return [path, labelX, labelY]
    }
    default: {
      const [path, labelX, labelY] = getBezierPath({
        sourceX: source.x,
        sourceY: source.y,
        sourcePosition,
        targetX: target.x,
        targetY: target.y,
        targetPosition,
      })
      return [path, labelX, labelY]
    }
  }
}

const OUTWARD: Record<Position, Point> = {
  [Position.Left]: { x: -1, y: 0 },
  [Position.Right]: { x: 1, y: 0 },
  [Position.Top]: { x: 0, y: -1 },
  [Position.Bottom]: { x: 0, y: 1 },
}

/** S-curves into and out of a bundle lane that cross the bar square-on. */
function bundlePath(
  source: Point,
  sourcePosition: Position,
  entry: Point,
  exit: Point,
  target: Point,
  targetPosition: Position,
): [string, number, number] {
  const length = Math.hypot(exit.x - entry.x, exit.y - entry.y) || 1
  const across = { x: (exit.x - entry.x) / length, y: (exit.y - entry.y) / length }
  const k1 = Math.max(30, Math.hypot(entry.x - source.x, entry.y - source.y) / 2)
  const k2 = Math.max(30, Math.hypot(target.x - exit.x, target.y - exit.y) / 2)
  const out = OUTWARD[sourcePosition]
  const into = OUTWARD[targetPosition]
  const path =
    `M ${source.x} ${source.y} C ${source.x + out.x * k1} ${source.y + out.y * k1}, ${entry.x - across.x * k1} ${entry.y - across.y * k1}, ${entry.x} ${entry.y}` +
    ` L ${exit.x} ${exit.y}` +
    ` C ${exit.x + across.x * k2} ${exit.y + across.y * k2}, ${target.x + into.x * k2} ${target.y + into.y * k2}, ${target.x} ${target.y}`
  // Label on the outgoing half, clear of the bar.
  return [path, (exit.x + target.x) / 2, (exit.y + target.y) / 2]
}

/** Within this many flow px of a neighbour's x or y, a dragged waypoint snaps level with it. */
const SNAP = 8

/** The two points where a bundled line enters and leaves its lane, or null when not bundled. */
function laneThrough(
  bundle: InternalNode<MindNode> | undefined,
  lane: string | null,
  from: Point,
  to: Point,
): Point[] | null {
  const width = bundle?.measured.width ?? bundle?.width
  const height = bundle?.measured.height ?? bundle?.height
  const origin = bundle?.internals.positionAbsolute
  if (!lane || !origin || !width || !height) return null
  const [index, count] = lane.split('/').map(Number) as [number, number]
  // Lanes sit tightly packed around the middle of the bar, however long it is.
  const spacing = Math.min(LANE_SPACING, (Math.max(width, height) - 8) / count)
  const offset = (index - (count - 1) / 2) * spacing
  const half = 10
  if (height >= width) {
    const x = origin.x + width / 2
    const y = origin.y + height / 2 + offset
    const side = to.x >= from.x ? 1 : -1
    return [{ x: x - side * half, y }, { x: x + side * half, y }]
  }
  const x = origin.x + width / 2 + offset
  const y = origin.y + height / 2
  const side = to.y >= from.y ? 1 : -1
  return [{ x, y: y - side * half }, { x, y: y + side * half }]
}

function RelationEdgeComponent({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  selected,
}: EdgeProps<MindEdge>) {
  const sourceNode = useInternalNode<MindNode>(source)
  const targetNode = useInternalNode<MindNode>(target)

  const sourceCenter = edgeCenter(sourceNode, { x: sourceX, y: sourceY })
  const targetCenter = edgeCenter(targetNode, { x: targetX, y: targetY })

  // Bundled: two points across the bar on this line's lane, so it crosses the bar square-on.
  const bundle = useInternalNode<MindNode>(data?.via ?? '')
  const lane = useBoards((state) => {
    const board = data?.via && state.activeBoardId ? state.boards[state.activeBoardId] : undefined
    return board ? (bundleLanes(board.nodes, board.edges).get(id) ?? null) : null
  })
  const bundled = laneThrough(bundle, lane, sourceCenter, targetCenter)
  const waypoints = bundled ?? edgeWaypoints(data)
  // With waypoints, each end leaves the card on the side facing its nearest waypoint.
  const sourceFacing = waypoints[0] ?? targetCenter
  const targetFacing = waypoints[waypoints.length - 1] ?? sourceCenter
  // Bundled lines leave their cards on the sides facing across the bar, so they fan in cleanly.
  const axis = bundled ? (bundled[0]!.y === bundled[1]!.y ? 'horizontal' : 'vertical') : undefined
  const sourceAnchor = borderAnchor(sourceNode, sourceX, sourceY, sourceFacing.x, sourceFacing.y, axis)
  const targetAnchor = borderAnchor(targetNode, targetX, targetY, targetFacing.x, targetFacing.y, axis)

  const spec = relationSpec(data?.kind)
  const updateEdgeData = useBoards((state) => state.updateEdgeData)
  const removeEdges = useBoards((state) => state.removeEdges)
  const globalShape = useSettings((state) => state.edgeShape)
  const viewOnly = useSettings((state) => state.viewOnly)
  const { screenToFlowPosition } = useReactFlow<MindNode, MindEdge>()
  const commit = useBoards((state) => state.commit)
  /** Index of the waypoint being dragged. */
  const [dragging, setDragging] = useState<number | null>(null)

  const shape = resolveShape(data?.shape, globalShape)
  const radius = data?.radius ?? DEFAULT_RADIUS[shape]
  const arrow = data?.arrow ?? (spec.marker === 'none' ? 'none' : 'end')
  const reverseEdges = useBoards((state) => state.reverseEdges)

  // Group links read as structure, so they are drawn heavier than card links.
  const derivedCount = data?.derived?.count
  const touchesFrame = sourceNode?.type === 'frame' || targetNode?.type === 'frame'
  const baseWidth = derivedCount
    ? Math.min(3.5 + Math.log2(derivedCount) * 1.5, 9)
    : touchesFrame
      ? spec.strokeWidth + 2
      : spec.strokeWidth
  const [path, labelX, labelY] = buildPath(
    shape,
    sourceAnchor,
    sourceAnchor.position,
    targetAnchor,
    targetAnchor.position,
    waypoints,
    radius,
    Boolean(bundled),
  )

  // Untyped "related" edges stay unlabelled to keep dense boards readable; selecting
  // one reveals the chip so its type can still be changed.
  // Timeline lines show the period they carry.
  const periodLabel = data?.period
    ? data.period.from === data.period.to
      ? String(data.period.from)
      : `${Math.min(data.period.from, data.period.to)}–${Math.max(data.period.from, data.period.to)}`
    : ''
  const label = data?.label ?? (periodLabel || (spec.kind === 'related' ? '' : spec.label))
  const showLabel = Boolean(label) || selected

  const setWaypoints = (points: Point[]) => updateEdgeData(id, { points: points.length ? points : undefined, bend: undefined })

  /**
   * Drags waypoint `index`; `insert` first adds a new one there. Listens on the
   * window because inserting re-renders the handles under the pointer.
   */
  const startDrag = (event: React.PointerEvent, index: number, insert?: Point) => {
    if (viewOnly) return
    event.preventDefault()
    event.stopPropagation()
    // History is pushed on the first real change, so a click alone leaves no undo step.
    let committed = false
    const change = (points: Point[]) => {
      if (!committed) commit()
      committed = true
      setWaypoints(points)
    }
    if (insert) change([...waypoints.slice(0, index), insert, ...waypoints.slice(index)])
    setDragging(index)

    const move = (moveEvent: PointerEvent) => {
      const { boards, activeBoardId } = useBoards.getState()
      const edge = boards[activeBoardId ?? '']?.edges.find((entry) => entry.id === id)
      const current = edgeWaypoints(edge?.data)
      if (!current[index]) return
      const point = screenToFlowPosition({ x: moveEvent.clientX, y: moveEvent.clientY })
      // Neighbours along the line, so corners can be lined up into clean right angles.
      const vertices = [sourceAnchor, ...current, targetAnchor]
      for (const neighbour of [vertices[index], vertices[index + 2]]) {
        if (!neighbour) continue
        if (Math.abs(point.x - neighbour.x) < SNAP) point.x = neighbour.x
        if (Math.abs(point.y - neighbour.y) < SNAP) point.y = neighbour.y
      }
      change(current.map((entry, entryIndex) => (entryIndex === index ? point : entry)))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setDragging(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const removeWaypoint = (index: number) => {
    if (viewOnly) return
    commit()
    setWaypoints(waypoints.filter((_, entry) => entry !== index))
  }

  // Segments between source, waypoints and target; a "+" in the middle of each adds a waypoint.
  const controls = [sourceAnchor, ...waypoints, targetAnchor]
  const editing = selected && !viewOnly && !derivedCount && !bundled

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={arrow === 'end' || arrow === 'both' ? `url(#${markerId(spec.kind)})` : undefined}
        markerStart={arrow === 'start' || arrow === 'both' ? `url(#${markerId(spec.kind)})` : undefined}
        style={{
          stroke: derivedCount ? 'var(--foreground)' : spec.color,
          strokeOpacity: derivedCount ? 0.55 : undefined,
          strokeWidth: selected ? baseWidth + 1 : baseWidth,
          strokeDasharray: derivedCount ? undefined : spec.dash || undefined,
        }}
      />

      {derivedCount && (
        <EdgeLabelRenderer>
          <span
            className="bg-background/90 text-muted-foreground pointer-events-none absolute rounded-full border px-2 py-0.5 text-[10px] font-medium shadow-sm"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {derivedCount} connection{derivedCount === 1 ? '' : 's'}
          </span>
        </EdgeLabelRenderer>
      )}

      {showLabel && !derivedCount && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan absolute flex items-center gap-1"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    'bg-background/90 text-foreground rounded-full border px-2 py-0.5 text-[10px] font-medium shadow-sm backdrop-blur',
                    'hover:bg-accent cursor-pointer transition-colors',
                    selected && 'ring-primary/60 ring-2',
                  )}
                  style={{ borderColor: spec.color }}
                >
                  {label || spec.label}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="center" className="w-56">
                <DropdownMenuLabel>Relation type</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {RELATION_KINDS.map((kind) => (
                  <DropdownMenuItem
                    key={kind}
                    onSelect={() => updateEdgeData(id, { kind, label: undefined })}
                  >
                    <span
                      className="h-0.5 w-4 rounded-full"
                      style={{ background: RELATIONS[kind].color }}
                      aria-hidden
                    />
                    {RELATIONS[kind].label}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={viewOnly} onSelect={() => reverseEdges([id])}>
                  <ArrowLeftRight /> Reverse direction
                  <DropdownMenuShortcut>R</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuLabel>Arrows</DropdownMenuLabel>
                {EDGE_ARROWS.map((option) => (
                  <DropdownMenuItem key={option} onSelect={() => updateEdgeData(id, { arrow: option })}>
                    {ARROW_LABELS[option]}
                    {arrow === option && ' ✓'}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Line style</DropdownMenuLabel>
                {EDGE_SHAPES.map((shapeOption) => (
                  <DropdownMenuItem
                    key={shapeOption}
                    onSelect={() => updateEdgeData(id, { shape: shapeOption })}
                  >
                    {EDGE_SHAPE_LABELS[shapeOption]}
                    {shape === shapeOption && ' ✓'}
                  </DropdownMenuItem>
                ))}
                {shape !== 'bezier' && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Corners</DropdownMenuLabel>
                    {CORNER_OPTIONS.map((option) => (
                      <DropdownMenuItem key={option.radius} onSelect={() => updateEdgeData(id, { radius: option.radius })}>
                        {option.label}
                        {radius === option.radius && ' ✓'}
                      </DropdownMenuItem>
                    ))}
                  </>
                )}
                {data?.via && (
                  <DropdownMenuItem onSelect={() => updateEdgeData(id, { via: undefined })}>
                    Take out of bundle
                  </DropdownMenuItem>
                )}
                {!bundled && waypoints.length > 0 && (
                  <DropdownMenuItem onSelect={() => updateEdgeData(id, { points: undefined, bend: undefined })}>
                    Remove bend points
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={viewOnly}
                  onSelect={() => removeEdges([id])}
                >
                  Delete connection
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

          </div>
        </EdgeLabelRenderer>
      )}

      {editing && (
        <EdgeLabelRenderer>
          {controls.slice(1).map((end, index) => {
            const start = controls[index]!
            if (Math.hypot(end.x - start.x, end.y - start.y) < 48) return null
            const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
            return (
              <span
                key={`add-${index}`}
                role="button"
                aria-label="Drag to add a bend point"
                title="Drag to add a bend point"
                onPointerDown={(event) => startDrag(event, index, mid)}
                className="nodrag nopan bg-background text-primary border-primary/70 absolute flex size-3.5 cursor-copy items-center justify-center rounded-full border text-[10px] leading-none opacity-70 shadow-sm hover:opacity-100"
                style={{ transform: `translate(-50%, -50%) translate(${mid.x}px, ${mid.y}px)`, pointerEvents: 'all' }}
              >
                +
              </span>
            )
          })}
          {waypoints.map((point, index) => (
            <span
              key={`point-${index}`}
              role="slider"
              aria-label="Drag to move the bend point, double-click to remove it"
              title="Drag to move · double-click to remove"
              onPointerDown={(event) => startDrag(event, index)}
              onDoubleClick={() => removeWaypoint(index)}
              className={cn(
                'bg-primary nodrag nopan border-background absolute block size-3.5 cursor-grab rounded-full border-2 shadow',
                dragging === index && 'cursor-grabbing',
              )}
              style={{ transform: `translate(-50%, -50%) translate(${point.x}px, ${point.y}px)`, pointerEvents: 'all' }}
            />
          ))}
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const RelationEdgeView = memo(RelationEdgeComponent)

export const edgeTypes = { relation: RelationEdgeView } satisfies EdgeTypes
