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
      Math.abs(dx) / width >= Math.abs(dy) / height
        ? dx > 0 ? Position.Right : Position.Left
        : dy > 0 ? Position.Bottom : Position.Top
    return { ...point, position }
  }

  // Normalised so wide cards don't always pick top/bottom.
  const horizontal = Math.abs(dx) / (width / 2)
  const vertical = Math.abs(dy) / (height / 2)

  if (horizontal >= vertical) {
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
): [string, number, number] {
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

/** Within this many flow px of a neighbour's x or y, a dragged waypoint snaps level with it. */
const SNAP = 8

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

  const waypoints = edgeWaypoints(data)
  // With waypoints, each end leaves the card on the side facing its nearest waypoint.
  const sourceFacing = waypoints[0] ?? targetCenter
  const targetFacing = waypoints[waypoints.length - 1] ?? sourceCenter
  const sourceAnchor = borderAnchor(sourceNode, sourceX, sourceY, sourceFacing.x, sourceFacing.y)
  const targetAnchor = borderAnchor(targetNode, targetX, targetY, targetFacing.x, targetFacing.y)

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
  const editing = selected && !viewOnly && !derivedCount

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
                {waypoints.length > 0 && (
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
