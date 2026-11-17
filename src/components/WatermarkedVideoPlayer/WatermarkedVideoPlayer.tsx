import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import { Button, Result, Spin } from 'antd'
import {
  MediaControlBar,
  MediaController,
  MediaFullscreenButton,
  MediaMuteButton,
  MediaPlayButton,
  MediaPlaybackRateButton,
  MediaSeekBackwardButton,
  MediaSeekForwardButton,
  MediaTimeDisplay,
  MediaTimeRange,
  MediaVolumeRange,
} from 'media-chrome/react'
import ReactPlayer from 'react-player'

import { getMediaElement, useSignedPlayback } from '@/hooks/useSignedPlayback'
import { getDocumentStream } from '@/services/Document'

interface WatermarkedVideoPlayerProps {
  documentId: string
}

// How often the burnt-in identity jumps to a new spot, so cropping one corner
// cannot remove it for the whole recording.
const OVERLAY_MOVE_INTERVAL_MS = 10_000
const OVERLAY_GUARD_INTERVAL_MS = 3_000
const OVERLAY_MIN_OPACITY = 0.05

const randomInRange = (min: number, max: number) => min + Math.random() * (max - min)
const randomPosition = () => ({ top: randomInRange(8, 72), left: randomInRange(4, 55) })

/**
 * Plays a purchased VIDEO document. The viewer's name/email/license code is
 * rendered as a moving overlay. It is a SIBLING of <MediaController> inside a
 * wrapper that is set as the controller's fullscreenElement, because:
 *  - media-chrome fades every slotted child of <media-controller> to opacity 0
 *    while the user is idle (`userinactive`), which would hide a child overlay
 *    exactly while the video plays;
 *  - the wrapper (not the controller) is what goes fullscreen, so the sibling
 *    overlay still shows there.
 * It deters and traces leaks made through this player; it does not prevent
 * downloading (without HLS the signed mp4 URL can still be copied during its
 * TTL). Known gap: iOS
 * Safari's native <video> fullscreen bypasses DOM overlays.
 */
const WatermarkedVideoPlayerInner = ({ documentId }: WatermarkedVideoPlayerProps) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)

  const [position, setPosition] = useState(randomPosition)
  const [tampered, setTampered] = useState(false)

  const getVideoElement = useCallback(() => getMediaElement(containerRef.current), [])

  // Lease, renewal, recovery and resume; the watermark comes with the same response.
  const stream = useSignedPlayback({
    identity: documentId,
    load: () => getDocumentStream({ documentId }),
  })
  const { isActive } = stream

  // Make the wrapper (controller + overlay) the fullscreen target, for every controller
  // instance: an error or a retry mounts a new one.
  // Linked from whichever ref arrives last: React attaches a child's ref before its parent's.
  const controllerRef = useRef<HTMLElement | null>(null)
  const linkFullscreenTarget = useCallback(() => {
    const container = containerRef.current
    const controller = controllerRef.current
    if (container && controller) {
      ;(controller as HTMLElement & { fullscreenElement: HTMLElement }).fullscreenElement =
        container
    }
  }, [])
  const attachFullscreenTarget = useCallback(
    (controller: HTMLElement | null) => {
      controllerRef.current = controller
      linkFullscreenTarget()
    },
    [linkFullscreenTarget],
  )
  const attachContainer = useCallback(
    (container: HTMLDivElement | null) => {
      containerRef.current = container
      linkFullscreenTarget()
    },
    [linkFullscreenTarget],
  )

  useEffect(() => {
    const timer = setInterval(() => setPosition(randomPosition()), OVERLAY_MOVE_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [])

  // Tamper guard: if the overlay node is removed or hidden, stop playback by
  // unmounting the whole player (a notice replaces it). Rebuilding only the
  // overlay via a React key would make React call removeChild on a node the
  // user already detached and crash the page. Stops casual devtools edits only
  // — a determined user can still bypass.
  useEffect(() => {
    const container = containerRef.current
    if (!container || stream.status !== 'ready' || tampered) return

    const restore = () => {
      getVideoElement()?.pause()
      setTampered(true)
    }
    const check = () => {
      // The lease ending removes the overlay with the player before this effect is cleaned up.
      if (!isActive()) return
      const overlay = overlayRef.current
      if (!overlay || !overlay.isConnected) return restore()
      const style = window.getComputedStyle(overlay)
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        Number(style.opacity) < OVERLAY_MIN_OPACITY
      ) {
        restore()
      }
    }

    const observer = new MutationObserver(check)
    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden'],
    })
    const timer = setInterval(check, OVERLAY_GUARD_INTERVAL_MS)
    return () => {
      observer.disconnect()
      clearInterval(timer)
    }
  }, [stream.status, tampered, getVideoElement, isActive])

  if (tampered) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-neutral-10">
        <Result
          status="warning"
          title="Phát hiện thay đổi giao diện trình phát"
          subTitle="Video đã được tạm dừng. Vui lòng tải lại trình phát để tiếp tục xem."
          extra={
            <Button type="primary" onClick={() => setTampered(false)}>
              Tải lại trình phát
            </Button>
          }
        />
      </div>
    )
  }

  if (stream.status === 'error' && stream.error) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-neutral-10">
        <Result
          status="warning"
          title="Không thể phát video"
          subTitle={stream.error.message}
          extra={
            stream.error.retryable ? (
              <Button type="primary" onClick={stream.retry}>
                Thử lại
              </Button>
            ) : undefined
          }
        />
      </div>
    )
  }

  if (stream.status !== 'ready' || !stream.data || !stream.src) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-neutral-10">
        <Spin />
      </div>
    )
  }

  const { fullName, email, code } = stream.data.watermark

  return (
    <div
      ref={attachContainer}
      className="relative overflow-hidden rounded-lg bg-neutral-10 [&:fullscreen]:flex [&:fullscreen]:items-center [&:fullscreen]:justify-center"
      onContextMenu={event => event.preventDefault()}
    >
      <MediaController ref={attachFullscreenTarget} className="aspect-video w-full">
        <ReactPlayer
          controls={false}
          slot="media"
          src={stream.src}
          preload="auto"
          playsInline
          style={{ width: '100%', height: '100%' }}
          {...stream.mediaProps}
        />

        <MediaControlBar>
          <MediaPlayButton className="aspect-square" />
          <MediaSeekBackwardButton seekOffset={10} className="aspect-square" />
          <MediaSeekForwardButton seekOffset={10} className="aspect-square" />
          <MediaTimeRange />
          <MediaTimeDisplay showDuration />
          <MediaMuteButton className="aspect-square" />
          <MediaVolumeRange className="aspect-square" />
          <MediaPlaybackRateButton className="aspect-square" />
          <MediaFullscreenButton className="aspect-square" />
        </MediaControlBar>
      </MediaController>
      {/* Sibling of MediaController: immune to media-chrome's idle fade. */}
      <div
        ref={overlayRef}
        aria-hidden
        className="pointer-events-none absolute z-10 select-none text-xs font-medium text-white/50 drop-shadow transition-all duration-1000"
        style={{ top: `${position.top}%`, left: `${position.left}%` }}
      >
        <div>{fullName}</div>
        <div>{email}</div>
        <div className="font-mono tracking-widest">{code}</div>
      </div>
    </div>
  )
}

interface BoundaryState {
  failed: boolean
}

// Contain any render/commit crash (e.g. a browser extension or devtools mutating
// the player's DOM) to the player instead of blanking the whole route.
class PlayerErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { failed: false }

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-neutral-10">
        <Result
          status="warning"
          title="Không thể hiển thị trình phát"
          subTitle="Vui lòng thử lại."
          extra={
            <Button type="primary" onClick={() => this.setState({ failed: false })}>
              Thử lại
            </Button>
          }
        />
      </div>
    )
  }
}

export const WatermarkedVideoPlayer = (props: WatermarkedVideoPlayerProps) => (
  <PlayerErrorBoundary>
    <WatermarkedVideoPlayerInner {...props} />
  </PlayerErrorBoundary>
)
