import type { ReactNode, RefObject } from 'react'

import { Button, Result } from 'antd'

import { cn } from '@/lib/utils'

interface WatermarkOverlayProps {
  overlayRef: RefObject<HTMLDivElement | null>
  position: { top: number; left: number }
  children: ReactNode
}

/**
 * Place inside the same `relative` frame as the video so it always lies on the picture, not on
 * fullscreen letterboxing. The translate keeps it fully inside the frame (see usePlayerWatermark)
 * as long as it is not taller than the frame: on narrow frames it may widen to 18rem (never past
 * the frame) so a long email wraps into fewer lines instead of being cut off.
 */
export const WatermarkOverlay = ({ overlayRef, position, children }: WatermarkOverlayProps) => (
  <div
    ref={overlayRef}
    aria-hidden
    className="pointer-events-none absolute z-10 max-w-[max(40%,min(100%,18rem))] select-none text-xs font-medium text-white/50 drop-shadow transition-all duration-1000"
    style={{
      top: `${position.top}%`,
      left: `${position.left}%`,
      transform: `translate(-${position.left}%, -${position.top}%)`,
    }}
  >
    {children}
  </div>
)

interface TamperedNoticeProps {
  onReload: () => void
  className?: string
}

export const TamperedNotice = ({ onReload, className }: TamperedNoticeProps) => (
  <div
    className={cn(
      'flex aspect-video w-full items-center justify-center rounded-lg bg-neutral-10',
      className,
    )}
  >
    <Result
      status="warning"
      title="Phát hiện thay đổi giao diện trình phát"
      subTitle="Video đã được tạm dừng. Vui lòng tải lại trình phát để tiếp tục xem."
      extra={
        <Button type="primary" onClick={onReload}>
          Tải lại trình phát
        </Button>
      }
    />
  </div>
)
