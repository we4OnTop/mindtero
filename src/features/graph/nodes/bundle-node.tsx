import { NodeResizer, type NodeProps } from '@xyflow/react'
import { memo } from 'react'
import { cn } from '@/lib/utils'
import { useSettings } from '@/lib/settings'
import { useBoards } from '../store'
import type { BundleNode } from '../types'

/**
 * A "cable tie" the bundled connections pass through. No handles: nothing connects
 * *to* it. Drag to move every line in it, pull the grips to make it longer.
 */
function BundleNodeComponent({ selected }: NodeProps<BundleNode>) {
  const viewOnly = useSettings((state) => state.viewOnly)
  const commit = useBoards((state) => state.commit)
  return (
    <>
      <NodeResizer
        isVisible={selected && !viewOnly}
        onResizeStart={commit}
        minWidth={8}
        minHeight={8}
        lineClassName="!border-primary/40"
        handleClassName="!size-2 !rounded-sm !bg-primary !border-none"
      />
      <div
        title="Bundle: drag to move the lines, pull a grip to make it longer"
        className={cn(
          'size-full rounded-[5px] border border-white/60 bg-slate-400/25 shadow-sm backdrop-blur-[1px] dark:border-white/30 dark:bg-white/15',
          selected && 'ring-primary ring-2',
        )}
      />
    </>
  )
}

export const BundleNodeView = memo(BundleNodeComponent)
