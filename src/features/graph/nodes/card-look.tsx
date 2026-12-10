import { Paintbrush, Plus, RotateCcw, X } from 'lucide-react'
import { useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useSettings } from '@/lib/settings'
import { CARD_SHAPES, type CardLook, type CardShape } from '../types'

export const SHAPE_LABELS: Record<CardShape, string> = {
  rounded: 'Rounded',
  rect: 'Rectangle',
  pill: 'Pill',
  ellipse: 'Ellipse',
  diamond: 'Diamond',
  hexagon: 'Hexagon',
}

/** Outlines drawn as SVG; the rest are plain CSS borders. Coordinates in a 0–100 box. */
const SVG_SHAPES: Partial<Record<CardShape, string>> = {
  diamond: '50,0 100,50 50,100 0,50',
  hexagon: '0,50 25,0 75,0 100,50 75,100 25,100',
}

export function isOutlineShape(shape: CardShape | undefined): shape is 'ellipse' | 'diamond' | 'hexagon' {
  return shape === 'ellipse' || shape === 'diamond' || shape === 'hexagon'
}

/** Room the text needs so it stays inside slanted or curved outlines. */
const SHAPE_PADDING: Partial<Record<CardShape, string>> = {
  ellipse: 'px-8 py-5',
  diamond: 'px-12 py-9',
  hexagon: 'px-10 py-4',
}

const RADIUS: Partial<Record<CardShape, string>> = { rect: '2px', pill: '9999px' }

export const PALETTE = [
  '#ffffff', '#f1f5f9', '#94a3b8', '#334155', '#0f172a',
  '#fee2e2', '#ef4444', '#ffedd5', '#f97316', '#fef9c3',
  '#eab308', '#dcfce7', '#22c55e', '#ccfbf1', '#14b8a6',
  '#dbeafe', '#3b82f6', '#e0e7ff', '#6366f1', '#f3e8ff',
  '#a855f7', '#fce7f3', '#ec4899',
]

/** Black or white, whichever reads better on `fill` (#rgb or #rrggbb). */
export function textColorFor(fill: string | undefined): string | undefined {
  const hex = fill?.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1]
  if (!hex) return undefined
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
  const luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  return luminance > 0.55 ? '#111827' : '#f9fafb'
}

/**
 * The visible body of a note or text card. Without a look it renders exactly the
 * classes it is given, so cards from older boards look as they always did.
 */
export function CardSurface({
  look,
  className,
  children,
  ...rest
}: { look: CardLook | undefined; className: string; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const shape = look?.shape
  const outline = isOutlineShape(shape)
  const style: CSSProperties = {}
  if (look?.fill) style.background = look.fill
  if (look?.fill) style.color = textColorFor(look.fill)
  if (!outline) {
    if (look?.border) style.borderColor = look.border
    if (look?.borderWidth !== undefined) style.borderWidth = look.borderWidth
    if (look?.borderStyle) style.borderStyle = look.borderStyle
    if (shape && RADIUS[shape]) style.borderRadius = RADIUS[shape]
  } else {
    // The SVG below draws fill and outline; the box itself stays invisible.
    style.background = 'transparent'
    style.border = 'none'
    style.boxShadow = 'none'
  }

  const stroke = {
    fill: look?.fill ?? 'var(--card)',
    stroke: look?.border ?? 'var(--border)',
    strokeWidth: look?.borderWidth ?? 1.5,
    strokeDasharray: look?.borderStyle === 'dashed' ? '6 4' : look?.borderStyle === 'dotted' ? '1.5 3' : undefined,
    vectorEffect: 'non-scaling-stroke' as const,
  }

  return (
    <div {...rest} className={cn(className, outline && 'relative isolate', shape && SHAPE_PADDING[shape])} style={style}>
      {outline && (
        <svg className="pointer-events-none absolute inset-0 -z-10 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {shape === 'ellipse' ? <ellipse cx="50" cy="50" rx="50" ry="50" {...stroke} /> : <polygon points={SVG_SHAPES[shape]} {...stroke} />}
        </svg>
      )}
      {children}
    </div>
  )
}

function ShapeIcon({ shape }: { shape: CardShape }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 }
  return (
    <svg viewBox="0 0 24 16" className="h-4 w-6" aria-hidden>
      {shape === 'rounded' && <rect x="1" y="1" width="22" height="14" rx="4" {...common} />}
      {shape === 'rect' && <rect x="1" y="1" width="22" height="14" {...common} />}
      {shape === 'pill' && <rect x="1" y="1" width="22" height="14" rx="7" {...common} />}
      {shape === 'ellipse' && <ellipse cx="12" cy="8" rx="11" ry="7" {...common} />}
      {shape === 'diamond' && <polygon points="12,1 23,8 12,15 1,8" {...common} />}
      {shape === 'hexagon' && <polygon points="1,8 6,1 18,1 23,8 18,15 6,15" {...common} />}
    </svg>
  )
}

function Swatches({
  value,
  onPick,
  onBegin,
  noneLabel,
}: {
  value: string | undefined
  onPick: (color: string | undefined) => void
  onBegin: () => void
  noneLabel: string
}) {
  return (
    <div className="flex flex-wrap gap-1">
      <button
        type="button"
        title={noneLabel}
        aria-label={noneLabel}
        onClick={() => {
          onBegin()
          onPick(undefined)
        }}
        className={cn('relative size-5 rounded-full border bg-transparent', !value && 'ring-primary ring-2')}
      >
        <span className="bg-muted-foreground absolute top-1/2 left-0 h-px w-full -rotate-45" />
      </button>
      {PALETTE.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={color}
          onClick={() => {
            onBegin()
            onPick(color)
          }}
          className={cn('size-5 rounded-full border', value === color && 'ring-primary ring-2')}
          style={{ background: color }}
        />
      ))}
      <label
        title="Custom colour"
        className="relative size-5 cursor-pointer overflow-hidden rounded-full border"
        style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }}
      >
        <input
          type="color"
          className="absolute inset-0 cursor-pointer opacity-0"
          value={value?.startsWith('#') && value.length === 7 ? value : '#888888'}
          // One undo step for the whole drag through the colour picker.
          onPointerDown={onBegin}
          onChange={(event) => onPick(event.target.value)}
        />
      </label>
    </div>
  )
}

/**
 * Shape, fill and border of cards, plus the user's named styles. `onBegin` is
 * called before every distinct change so the caller can push one undo step.
 */
export function LookEditor({
  value,
  onChange,
  onBegin,
}: {
  value: CardLook | undefined
  onChange: (look: CardLook | undefined) => void
  onBegin: () => void
}) {
  const presets = useSettings((state) => state.lookPresets)
  const setPresets = useSettings((state) => state.setLookPresets)
  const [name, setName] = useState('')
  const look = value ?? {}
  const set = (patch: Partial<CardLook>, begin = true) => {
    if (begin) onBegin()
    onChange({ ...look, ...patch })
  }

  const savePreset = () => {
    const trimmed = name.trim()
    if (!trimmed) return
    setPresets([...presets.filter((preset) => preset.name !== trimmed), { name: trimmed, look }])
    setName('')
  }

  return (
    <div className="space-y-3">
      {presets.length > 0 && (
        <div className="space-y-1.5">
          <Label className="text-muted-foreground text-xs">My styles</Label>
          <div className="flex flex-wrap gap-1">
            {presets.map((preset) => (
              <span key={preset.name} className="group relative">
                <button
                  type="button"
                  onClick={() => {
                    onBegin()
                    onChange(preset.look)
                  }}
                  className="rounded-md border px-2 py-0.5 text-xs"
                  style={{
                    background: preset.look.fill,
                    color: textColorFor(preset.look.fill),
                    borderColor: preset.look.border,
                    borderWidth: preset.look.borderWidth,
                    borderStyle: preset.look.borderStyle,
                  }}
                >
                  {preset.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete style ${preset.name}`}
                  onClick={() => setPresets(presets.filter((entry) => entry.name !== preset.name))}
                  className="bg-background absolute -top-1.5 -right-1.5 hidden rounded-full border group-hover:block"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-muted-foreground text-xs">Shape</Label>
        <div className="grid grid-cols-6 gap-1">
          {CARD_SHAPES.map((shape) => (
            <button
              key={shape}
              type="button"
              title={SHAPE_LABELS[shape]}
              aria-label={SHAPE_LABELS[shape]}
              onClick={() => set({ shape: shape === 'rounded' ? undefined : shape })}
              className={cn(
                'hover:bg-accent flex items-center justify-center rounded-md border py-1',
                (look.shape ?? 'rounded') === shape && 'bg-accent border-primary',
              )}
            >
              <ShapeIcon shape={shape} />
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-muted-foreground text-xs">Fill</Label>
        <Swatches value={look.fill} onBegin={onBegin} noneLabel="Default fill" onPick={(fill) => set({ fill }, false)} />
      </div>

      <div className="space-y-1.5">
        <Label className="text-muted-foreground text-xs">Border</Label>
        <Swatches value={look.border} onBegin={onBegin} noneLabel="Default border" onPick={(border) => set({ border }, false)} />
        <div className="flex flex-wrap gap-1">
          {[0, 1, 2, 3, 5].map((width) => (
            <Button
              key={width}
              size="xs"
              variant={(look.borderWidth ?? 1) === width ? 'secondary' : 'outline'}
              onClick={() => set({ borderWidth: width })}
            >
              {width === 0 ? 'None' : `${width}px`}
            </Button>
          ))}
        </div>
        <div className="flex gap-1">
          {(['solid', 'dashed', 'dotted'] as const).map((borderStyle) => (
            <Button
              key={borderStyle}
              size="xs"
              variant={(look.borderStyle ?? 'solid') === borderStyle ? 'secondary' : 'outline'}
              onClick={() => set({ borderStyle })}
            >
              {borderStyle === 'solid' ? 'Solid' : borderStyle === 'dashed' ? 'Dashed' : 'Dotted'}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex gap-1">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') savePreset()
          }}
          placeholder="Save as style, e.g. Main topic"
          className="h-7 text-xs"
        />
        <Button size="icon-xs" variant="outline" aria-label="Save style" disabled={!name.trim()} onClick={savePreset}>
          <Plus />
        </Button>
      </div>

      {value && (
        <Button
          size="xs"
          variant="ghost"
          onClick={() => {
            onBegin()
            onChange(undefined)
          }}
        >
          <RotateCcw /> Reset to default look
        </Button>
      )}
    </div>
  )
}

/** Toolbar button that opens the look editor for one card. */
export function LookPopover({
  value,
  onChange,
  onBegin,
  disabled,
}: {
  value: CardLook | undefined
  onChange: (look: CardLook | undefined) => void
  onBegin: () => void
  disabled?: boolean
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="icon-xs" variant="ghost" aria-label="Shape and colours" disabled={disabled}>
          <Paintbrush />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <LookEditor value={value} onChange={onChange} onBegin={onBegin} />
      </PopoverContent>
    </Popover>
  )
}
