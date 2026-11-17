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

import { getMediaElement, useSignedPlayback } from '@/hooks/useSignedPlayback'
import { useLessonLearning, useUpdateWatchTime } from '@/lib/tanstack-query'
import { getLessonDetail } from '@/services/Lesson/getLessonDetail'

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
  const containerRef = useRef<HTMLDivElement>(null)
  const watchedSecondsRef = useRef(0)
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)

  useImperativeHandle(ref, () => ({
    seekTo: (seconds: number) => {
      const videoEl = getMediaElement(containerRef.current)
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
  const getVideoEl = useCallback(() => getMediaElement(containerRef.current), [])
  const pauseVideo = useCallback(() => {
    getVideoEl()?.pause()
  }, [getVideoEl])
  const playVideo = useCallback(() => {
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

  const stream = useSignedPlayback({
    identity: props.lessonId,
    enabled: !!learningData?.isAccessible,
    load: async () =>
      (await getLessonDetail({ courseId: props.courseId, lessonId: props.lessonId })).data,
    isPlaybackBlocked: () => blockedRef.current,
    onPlaybackStop: () => {
      stopTicking()
      flushWatchTime()
    },
    onPlaybackSync: playing => (playing ? startTicking() : stopTicking()),
  })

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
    <div ref={containerRef}>
      <MediaController className="relative aspect-video w-full">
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
