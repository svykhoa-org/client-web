import { Component, useRef, type ReactNode } from 'react'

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

import { TamperedNotice, WatermarkOverlay } from '@/components/PlayerWatermark/PlayerWatermark'
import {
  type PlayerWatermark,
  usePlayerWatermark,
} from '@/components/PlayerWatermark/usePlayerWatermark'
import { useSignedPlayback } from '@/hooks/useSignedPlayback'
import { getDocumentStream } from '@/services/Document'

interface WatermarkedVideoPlayerProps {
  documentId: string
}

/**
 * Plays a purchased VIDEO document with the viewer's name/email/license code as a moving
 * overlay (usePlayerWatermark explains the layout and the tamper guard). It does not prevent
 * downloading: the signed URL can still be copied during its TTL.
 */
const WatermarkedVideoPlayerInner = ({ documentId }: WatermarkedVideoPlayerProps) => {
  // Read by the lease's callbacks; set once the watermark hook below exists.
  const watermarkRef = useRef<PlayerWatermark | null>(null)

  // Lease, renewal, recovery and resume; the watermark comes with the same response.
  const stream = useSignedPlayback({
    identity: documentId,
    load: () => getDocumentStream({ documentId }),
    // Nothing resumes on its own while the player is replaced by the tamper notice.
    isPlaybackBlocked: () => watermarkRef.current?.isTampered() ?? false,
  })

  const watermark = usePlayerWatermark({
    enabled: stream.status === 'ready' && !!stream.data && !!stream.src,
    isActive: stream.isActive,
    resetKey: documentId,
  })
  watermarkRef.current = watermark

  if (watermark.tampered) {
    return (
      <TamperedNotice
        onReload={() => {
          watermark.reload()
          // A new lease: drops renewals/recoveries still in flight and never resumes playing.
          stream.retry()
        }}
      />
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
      ref={watermark.attachContainer}
      className="rounded-lg bg-neutral-10 [&:fullscreen]:flex [&:fullscreen]:items-center [&:fullscreen]:justify-center"
      onContextMenu={event => event.preventDefault()}
    >
      {/* The frame matches the video, so the overlay sits on the picture even in fullscreen. */}
      <div className="relative aspect-video w-full overflow-hidden rounded-lg [:fullscreen>&]:w-[min(100vw,calc(100vh*16/9))] [:fullscreen>&]:rounded-none">
        <MediaController ref={watermark.attachFullscreenTarget} className="h-full w-full">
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
        <WatermarkOverlay overlayRef={watermark.overlayRef} position={watermark.position}>
          <div className="truncate">{fullName}</div>
          <div className="break-all">{email}</div>
          <div className="truncate font-mono tracking-widest">{code}</div>
        </WatermarkOverlay>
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
