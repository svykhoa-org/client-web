import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'

import { Button, Result, Spin, message } from 'antd'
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

import { useLocation, useNavigate } from 'react-router'

import { TamperedNotice, WatermarkOverlay } from '@/components/PlayerWatermark/PlayerWatermark'
import {
  type PlayerWatermark,
  usePlayerWatermark,
} from '@/components/PlayerWatermark/usePlayerWatermark'
import RouteConfig from '@/constants/RouteConfig'
import { getMediaElement, useSignedPlayback } from '@/hooks/useSignedPlayback'
import { useLessonLearning, useUpdateWatchTime } from '@/lib/tanstack-query'
import { getLessonDetail } from '@/services/Lesson/getLessonDetail'
import { useAuthStore } from '@/stores/authStore'

import { IdlePrompt } from './IdlePrompt'
import { LockedLessonNotice } from './LockedLessonNotice'
import { ProctoringModal } from './ProctoringModal'
import { useProctoring } from '../hooks/useProctoring'

export interface VideoPlayerHandle {
  seekTo: (seconds: number) => void
}

interface VideoPlayerProps {
  courseId: string
  lessonId: string
  onProgress?: (progress: { played: number; playedSeconds: number }) => void
  onEnded?: () => void
  onUnlock?: (unlockedLessonId: string) => void
  onCourseComplete?: () => void
}

const HEARTBEAT_INTERVAL_MS = 30_000

export const VideoPlayer = forwardRef<VideoPlayerHandle, VideoPlayerProps>((props, ref) => {
  // Read by callbacks declared before the watermark hook (it needs the lease's isActive).
  const watermarkRef = useRef<PlayerWatermark | null>(null)
  const watchedSecondsRef = useRef(0)
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)

  useImperativeHandle(ref, () => ({
    seekTo: (seconds: number) => {
      const videoEl = getMediaElement(watermarkRef.current?.containerRef.current)
      if (videoEl) videoEl.currentTime = seconds
    },
  }))

  const {
    data: learningData,
    isLoading: isLearningLoading,
    isError: isLearningError,
  } = useLessonLearning(props.lessonId, !!props.lessonId)

  const { mutate: sendWatchTime, mutateAsync: sendWatchTimeAsync } = useUpdateWatchTime(
    props.lessonId,
    props.courseId,
    {
      onUnlock: props.onUnlock,
      onCourseComplete: props.onCourseComplete,
    },
  )

  // Part A optimization: stop checking once the lesson is already passed.
  const isCompleted = learningData?.progress?.status === 'completed'
  const proctoringConfig = learningData?.proctoringConfig ?? null
  const proctoringActive = !!(
    proctoringConfig?.enabled &&
    learningData?.isAccessible &&
    !isCompleted
  )

  // ── Video element controls (used by proctoring) ──
  const getVideoEl = useCallback(
    () => getMediaElement(watermarkRef.current?.containerRef.current),
    [],
  )
  // Proctoring pauses before a check and resumes when it is answered. A tamper in between
  // (the player was replaced, then reloaded) voids that resume: the viewer presses play.
  const pausedGenerationRef = useRef(0)
  const pauseVideo = useCallback(() => {
    pausedGenerationRef.current = watermarkRef.current?.tamperGeneration() ?? 0
    getVideoEl()?.pause()
  }, [getVideoEl])
  const playVideo = useCallback(() => {
    const watermark = watermarkRef.current
    if (
      watermark &&
      (watermark.isTampered() || watermark.tamperGeneration() !== pausedGenerationRef.current)
    ) {
      return
    }
    void getVideoEl()
      ?.play()
      .catch(() => undefined)
  }, [getVideoEl])
  const getVideoPositionSeconds = useCallback(
    () => Math.floor(getVideoEl()?.currentTime ?? 0),
    [getVideoEl],
  )

  const proctoring = useProctoring({
    lessonId: props.lessonId,
    config: proctoringConfig,
    active: proctoringActive,
    isPlaying,
    getVideoPositionSeconds,
    pauseVideo,
    playVideo,
  })

  // One-time consent notice when a proctored lesson is opened.
  const consentShownRef = useRef<string | null>(null)
  useEffect(() => {
    if (proctoringActive && consentShownRef.current !== props.lessonId) {
      consentShownRef.current = props.lessonId
      message.info(
        'Khoá học này được giám sát: hệ thống có thể yêu cầu bật camera trong quá trình học.',
      )
    }
  }, [proctoringActive, props.lessonId])

  // The one place watch time is sent outside the heartbeat interval. The server compares and
  // saves without a lock, so overlapping sends can store an older value: send only what is
  // newer than what is acknowledged or already on its way, and resend after a failure.
  const flushRef = useRef({ lessonId: props.lessonId, acked: 0, inFlight: 0 })
  const flushWatchTime = useCallback(() => {
    const seconds = watchedSecondsRef.current
    const flush = flushRef.current
    if (isCompleted || seconds <= Math.max(flush.acked, flush.inFlight)) return
    flush.inFlight = seconds
    sendWatchTimeAsync({ lessonId: flush.lessonId, watchedSeconds: seconds }).then(
      () => {
        flush.acked = Math.max(flush.acked, seconds)
        if (flush.inFlight === seconds) flush.inFlight = 0
      },
      () => {
        if (flush.inFlight === seconds) flush.inFlight = 0
      },
    )
  }, [isCompleted, sendWatchTimeAsync])

  const startTicking = () => {
    setIsPlaying(true)
    // Already-completed lessons no longer need watch-time tracking.
    if (isCompleted) return
    if (heartbeatRef.current) return
    heartbeatRef.current = setInterval(() => {
      if (watchedSecondsRef.current > 0) {
        sendWatchTime(watchedSecondsRef.current)
      }
    }, HEARTBEAT_INTERVAL_MS)
  }

  const stopTicking = useCallback(() => {
    setIsPlaying(false)
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current)
      heartbeatRef.current = null
    }
  }, [])

  // Proctoring is declared after the stream hook but gates its resume.
  const blockedRef = useRef(false)
  blockedRef.current = proctoring.presenceCheckOpen || proctoring.idlePromptOpen

  // The overlay shows who is watching; no URL is requested without someone to show.
  const user = useAuthStore(store => store.state.user)
  const logout = useAuthStore(store => store.logout)
  const navigate = useNavigate()
  const location = useLocation()
  const hasIdentity = !!user?.email

  const stream = useSignedPlayback({
    identity: props.lessonId,
    enabled: !!learningData?.isAccessible && hasIdentity,
    load: async () =>
      (await getLessonDetail({ courseId: props.courseId, lessonId: props.lessonId })).data,
    isPlaybackBlocked: () => blockedRef.current || !!watermarkRef.current?.isTampered(),
    onPlaybackStop: () => {
      stopTicking()
      flushWatchTime()
    },
    // A late callback must not restart counting while the tamper notice is shown.
    onPlaybackSync: playing =>
      playing && !watermarkRef.current?.isTampered() ? startTicking() : stopTicking(),
  })

  const watermark = usePlayerWatermark({
    enabled: stream.status === 'ready' && !!stream.src && hasIdentity,
    isActive: stream.isActive,
    resetKey: props.lessonId,
    // Directly, not through the media `pause` event: that one can arrive after unmount.
    onTamper: () => {
      stopTicking()
      flushWatchTime()
    },
  })
  watermarkRef.current = watermark

  // A reload of the player fires its own pause/play: not the viewer's, so not sent.
  const handlePlay = () => {
    if (!stream.isSwapping()) startTicking()
  }
  const handlePause = () => {
    stopTicking()
    // A pause fired by the hook itself (lesson switch, error) was already flushed.
    if (stream.isActive() && !stream.isSwapping()) flushWatchTime()
  }

  // Cleanup heartbeat on unmount / lesson change
  useEffect(() => {
    watchedSecondsRef.current = 0
    flushRef.current = { lessonId: props.lessonId, acked: 0, inFlight: 0 }
    return () => {
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current)
        heartbeatRef.current = null
      }
      flushWatchTime()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.lessonId])

  const handleTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    // The previous lesson's media can still tick after the switch: not this lesson's time.
    if (!stream.isActive()) return
    const video = e.currentTarget
    if (video.duration) {
      const currentTime = video.currentTime
      watchedSecondsRef.current = Math.max(watchedSecondsRef.current, Math.floor(currentTime))
      props.onProgress?.({
        played: currentTime / video.duration,
        playedSeconds: currentTime,
      })
    }
  }

  if (isLearningLoading) {
    return (
      <div className="relative aspect-video w-full bg-black flex items-center justify-center">
        <Spin size="large" />
      </div>
    )
  }

  if (isLearningError || !learningData) {
    return (
      <div className="relative aspect-video w-full bg-black flex items-center justify-center">
        <Result status="error" title="Không thể tải bài học" />
      </div>
    )
  }

  if (!learningData.isAccessible) {
    return (
      <LockedLessonNotice
        courseId={props.courseId}
        prerequisite={learningData.prerequisite}
        className="relative aspect-video w-full bg-slate-900 flex flex-col items-center justify-center gap-3 text-white"
        dark
      />
    )
  }

  if (!hasIdentity) {
    return (
      <div className="relative aspect-video w-full bg-black flex items-center justify-center">
        <Result
          status="warning"
          title="Không xác định được tài khoản"
          subTitle="Vui lòng đăng nhập lại để tiếp tục xem video."
          extra={
            <Button
              type="primary"
              onClick={() => {
                logout()
                navigate(
                  `${RouteConfig.LoginPage.path}?redirect=${encodeURIComponent(location.pathname)}`,
                )
              }}
            >
              Đăng nhập lại
            </Button>
          }
        />
      </div>
    )
  }

  if (watermark.tampered) {
    return (
      <TamperedNotice
        className="rounded-none bg-black"
        onReload={() => {
          watermark.reload()
          // A new lease: drops renewals/recoveries still in flight and never resumes playing.
          stream.retry()
        }}
      />
    )
  }

  if (stream.status === 'error' && stream.error) {
    const processing = stream.error.code === 'VIDEO_PROCESSING'
    return (
      <div className="relative aspect-video w-full bg-black flex items-center justify-center">
        <Result
          status="warning"
          title={
            processing
              ? 'Video đang được xử lý'
              : stream.error.retryable
                ? 'Không thể phát video'
                : 'Video chưa sẵn sàng'
          }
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

  if (stream.status !== 'ready' || !stream.src) {
    return (
      <div className="relative aspect-video w-full bg-black flex items-center justify-center">
        <Spin size="large" />
      </div>
    )
  }

  return (
    <div
      ref={watermark.attachContainer}
      className="bg-black [&:fullscreen]:flex [&:fullscreen]:items-center [&:fullscreen]:justify-center"
      onContextMenu={event => event.preventDefault()}
    >
      {/* The frame matches the video, so the overlay sits on the picture even in fullscreen. */}
      <div className="relative aspect-video w-full overflow-hidden [:fullscreen>&]:w-[min(100vw,calc(100vh*16/9))]">
        <MediaController ref={watermark.attachFullscreenTarget} className="h-full w-full">
          <ReactPlayer
            controls={false}
            slot="media"
            src={stream.src}
            preload="auto"
            style={{ width: '100%', height: '100%' }}
            onPlay={handlePlay}
            onPause={handlePause}
            onEnded={() => {
              handlePause()
              props.onEnded?.()
            }}
            onTimeUpdate={handleTimeUpdate}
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
          {user.fullName && <div className="truncate">{user.fullName}</div>}
          <div className="break-all">{user.email}</div>
        </WatermarkOverlay>
      </div>

      <ProctoringModal
        open={proctoring.presenceCheckOpen}
        cameraRequired={proctoring.cameraRequired}
        submitting={proctoring.submitting}
        onSubmit={proctoring.submitPhoto}
        onDecline={proctoring.declineCheck}
      />
      <IdlePrompt open={proctoring.idlePromptOpen} onContinue={proctoring.dismissIdlePrompt} />
    </div>
  )
})

VideoPlayer.displayName = 'VideoPlayer'
