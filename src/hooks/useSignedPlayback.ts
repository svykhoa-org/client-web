import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react'

import { playableSource, type VideoPlayback } from '@/models/VideoPlayback'
import { ApiError } from '@/services/httpClient'

/** react-player renders `<hls-video>` (its `<video>` sits in a shadow root) for HLS URLs. */
export const MEDIA_SELECTOR = 'video, hls-video'

export const getMediaElement = (container: HTMLElement | null | undefined) =>
  (container?.querySelector(MEDIA_SELECTOR) as HTMLVideoElement | null) ?? null

export interface PlaybackLease {
  streamUrl: string
  expiresAt: string
  playback?: VideoPlayback
}

export interface PlaybackError {
  message: string
  code?: string
  retryable: boolean
}

export type PlaybackStatus = 'idle' | 'loading' | 'ready' | 'error'

interface UseSignedPlaybackOptions<T extends PlaybackLease> {
  /** The lesson/document being played; a new identity starts a new lease. */
  identity: string
  enabled?: boolean
  /** Fetches a fresh lease; must reject on failure and have no side effects. */
  load: () => Promise<T>
  /** Proctoring/idle prompts that must keep the video paused. */
  isPlaybackBlocked?: () => boolean
  /** Playback stopped by the hook (error, expiry, fatal media error, unmount). */
  onPlaybackStop?: () => void
  /** Real play state once a reload settles (the player's own play/pause events are muted). */
  onPlaybackSync?: (playing: boolean) => void
}

interface State<T> {
  status: PlaybackStatus
  data: T | null
  src: string | null
  error: PlaybackError | null
}

/** hls.js instance that `<hls-video>` exposes as `api`; only what this hook touches. */
interface HlsApi {
  on(event: 'hlsError', handler: (event: unknown, data: { fatal?: boolean }) => void): void
}

// Ask for a fresh signed URL this long before the current one expires.
const REFRESH_LEAD_MS = 60_000
const MIN_REFRESH_DELAY_MS = 5_000
// Any lease request (first load, renewal, retry) gives up after this long.
const LOAD_TIMEOUT_MS = 20_000
// Renewal retries after a transient failure; the last delay repeats until expiry.
const RENEW_BACKOFF_MS = [5_000, 15_000, 60_000]
// Reloads tried for one URL after the player fails; a new URL or a user retry resets it.
const RECOVERY_BUDGET = 2

const MESSAGES = {
  network: 'Không thể tải video. Vui lòng kiểm tra kết nối và thử lại.',
  expired: 'Phiên xem đã hết hạn, vui lòng thử lại.',
  playback: 'Không thể phát video. Vui lòng thử lại.',
  unsupported: 'Trình duyệt chưa hỗ trợ định dạng video này. Vui lòng tải lại trang.',
}

type Failure = { kind: 'terminal' | 'waiting' | 'transient'; error: PlaybackError }

/** Terminal: access or source is gone; waiting: still encoding; transient: worth retrying. */
function classify(error: unknown): Failure {
  if (error instanceof ApiError && error.statusCode) {
    const { statusCode, errorCode, message } = error
    if (statusCode === 409 && errorCode === 'VIDEO_PROCESSING') {
      return { kind: 'waiting', error: { message, code: errorCode, retryable: true } }
    }
    if (statusCode === 408 || statusCode === 429 || statusCode >= 500) {
      return { kind: 'transient', error: { message: MESSAGES.network, retryable: true } }
    }
    return { kind: 'terminal', error: { message, code: errorCode, retryable: false } }
  }
  return { kind: 'transient', error: { message: MESSAGES.network, retryable: true } }
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS)
    promise.then(
      value => {
        clearTimeout(timer)
        resolve(value)
      },
      error => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/**
 * Keeps a signed playback URL valid while a player is open: renews it before it expires
 * and when the tab comes back, backs off on transient failures, stops for good when
 * access is gone, and recovers from a dead player by reloading it. Every reload goes
 * back to where the viewer was. Requests and timers belong to an "epoch" that ends on
 * identity change, error, retry or unmount, so a late response never lands on a newer
 * session.
 */
export function useSignedPlayback<T extends PlaybackLease>(options: UseSignedPlaybackOptions<T>) {
  const { identity, enabled = true } = options
  const optionsRef = useRef(options)
  optionsRef.current = options

  const [state, setState] = useState<State<T>>({
    status: 'idle',
    data: null,
    src: null,
    error: null,
  })
  const statusRef = useRef<PlaybackStatus>('idle')
  const srcRef = useRef<string | null>(null)
  const leaseRef = useRef<T | null>(null)
  const epochRef = useRef(0)
  const inflightRef = useRef<{ epoch: number; promise: Promise<T> } | null>(null)
  const renewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const deadlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const backoffRef = useRef(0)
  const budgetRef = useRef<{ src: string | null; used: number }>({ src: null, used: 0 })
  // Where to put the viewer back after a reload; outlives epochs, not the identity.
  const restoreRef = useRef<{ identity: string; time: number; wasPlaying: boolean } | null>(null)
  const swappingRef = useRef(false)
  // Bumped on every media reload, so a recovery that a renewal already reloaded is skipped.
  const reloadCountRef = useRef(0)
  const mediaRef = useRef<HTMLVideoElement | null>(null)
  const hlsApisRef = useRef(new WeakSet<object>())
  const recoverRef = useRef<() => void>(() => {})
  // The epoch whose recovery is in progress: repeated error events of one failure share it.
  const recoveringRef = useRef<number | null>(null)
  // Same for a renewal: the timer and a tab coming back can both ask for one.
  const renewingRef = useRef<number | null>(null)

  /** Ends the current epoch: anything still pending from it is ignored when it settles. */
  const nextEpoch = useCallback(() => ++epochRef.current, [])

  const setStatus = useCallback((next: Partial<State<T>> & { status: PlaybackStatus }) => {
    statusRef.current = next.status
    setState(prev => ({ ...prev, ...next }))
  }, [])

  const clearTimers = useCallback(() => {
    if (renewTimerRef.current) clearTimeout(renewTimerRef.current)
    if (deadlineTimerRef.current) clearTimeout(deadlineTimerRef.current)
    renewTimerRef.current = null
    deadlineTimerRef.current = null
  }, [])

  /** Remember the viewer's spot unless an earlier reload has not put it back yet. */
  const captureRestore = useCallback(() => {
    const restore = restoreRef.current
    if (restore && restore.identity === optionsRef.current.identity) return
    const media = mediaRef.current
    restoreRef.current = media
      ? {
          identity: optionsRef.current.identity,
          time: media.currentTime,
          wasPlaying: !media.paused && !media.ended,
        }
      : null
  }, [])

  const stopPlayback = useCallback(() => {
    mediaRef.current?.pause()
    optionsRef.current.onPlaybackStop?.()
  }, [])

  /** Ends the current epoch and shows an error; `keepSpot` lets a retry resume there. */
  const fail = useCallback(
    (error: PlaybackError, keepSpot: boolean) => {
      if (statusRef.current === 'ready') {
        if (keepSpot) captureRestore()
        stopPlayback()
      }
      if (!keepSpot) restoreRef.current = null
      nextEpoch()
      clearTimers()
      swappingRef.current = false
      setStatus({ status: 'error', error })
    },
    [captureRestore, clearTimers, nextEpoch, setStatus, stopPlayback],
  )

  const fetchLease = useCallback((epoch: number) => {
    const inflight = inflightRef.current
    if (inflight && inflight.epoch === epoch) return inflight.promise
    const promise = withTimeout(optionsRef.current.load())
    inflightRef.current = { epoch, promise }
    const clear = () => {
      if (inflightRef.current?.promise === promise) inflightRef.current = null
    }
    promise.then(clear, clear)
    return promise
  }, [])

  const reloadMedia = useCallback(
    (next: string) => {
      captureRestore()
      swappingRef.current = true
      // load() can reset `paused` without a pause event: stop counting until metadata is back.
      optionsRef.current.onPlaybackSync?.(false)
      reloadCountRef.current++
      if (next !== srcRef.current) {
        srcRef.current = next
        setState(prev => ({ ...prev, src: next }))
      } else {
        mediaRef.current?.load()
      }
    },
    [captureRestore],
  )

  // Declared through a ref: schedule → renew → apply → schedule.
  const renewRef = useRef<() => void>(() => undefined)

  const schedule = useCallback(
    (lease: T, epoch: number) => {
      clearTimers()
      const expiresAt = new Date(lease.expiresAt).getTime()
      renewTimerRef.current = setTimeout(
        () => renewRef.current(),
        Math.max(MIN_REFRESH_DELAY_MS, expiresAt - Date.now() - REFRESH_LEAD_MS),
      )
      deadlineTimerRef.current = setTimeout(
        () => {
          if (epoch === epochRef.current) fail({ message: MESSAGES.expired, retryable: true }, true)
        },
        Math.max(0, expiresAt - Date.now()),
      )
    },
    [clearTimers, fail],
  )

  /** Puts a lease in place; 'renew' only reloads the player when the URL changed. */
  const apply = useCallback(
    (lease: T, epoch: number, mode: 'load' | 'renew' | 'recover', reloadsAtStart = 0) => {
      if (epoch !== epochRef.current) return
      const src = playableSource(lease)
      if (!src) return fail({ message: MESSAGES.unsupported, retryable: false }, false)
      leaseRef.current = lease
      backoffRef.current = 0
      if (mode === 'load') {
        srcRef.current = src
        setStatus({ status: 'ready', data: lease, src, error: null })
      } else {
        setState(prev => ({ ...prev, data: lease }))
        if (mode === 'renew' && src !== srcRef.current) reloadMedia(src)
        // A renewal that already reloaded the player answered this recovery too.
        if (mode === 'recover' && reloadCountRef.current === reloadsAtStart) reloadMedia(src)
      }
      schedule(lease, epoch)
    },
    [fail, reloadMedia, schedule, setStatus],
  )

  const renew = useCallback(() => {
    const epoch = epochRef.current
    if (statusRef.current !== 'ready' || renewingRef.current === epoch) return
    renewingRef.current = epoch
    const settle = () => {
      if (renewingRef.current === epoch) renewingRef.current = null
    }
    fetchLease(epoch).then(
      lease => {
        settle()
        apply(lease, epoch, 'renew')
      },
      error => {
        settle()
        if (epoch !== epochRef.current) return
        const failure = classify(error)
        if (failure.kind !== 'transient') return fail(failure.error, failure.kind === 'waiting')
        // Keep playing the current URL; the deadline timer ends it if renewals never succeed.
        const delay = RENEW_BACKOFF_MS[Math.min(backoffRef.current, RENEW_BACKOFF_MS.length - 1)]
        backoffRef.current++
        if (renewTimerRef.current) clearTimeout(renewTimerRef.current)
        renewTimerRef.current = setTimeout(() => renewRef.current(), delay)
      },
    )
  }, [apply, fail, fetchLease])
  renewRef.current = renew

  /** The player died (fatal HLS error, native media error): renew and reload, a bounded number of times. */
  const recover = useCallback(() => {
    if (statusRef.current !== 'ready') return
    const epoch = epochRef.current
    if (recoveringRef.current === epoch) return
    const budget = budgetRef.current
    if (budget.src !== srcRef.current) budgetRef.current = { src: srcRef.current, used: 0 }
    if (budgetRef.current.used >= RECOVERY_BUDGET) {
      return fail({ message: MESSAGES.playback, retryable: true }, true)
    }
    budgetRef.current.used++
    recoveringRef.current = epoch
    captureRestore()
    stopPlayback()
    const reloadsAtStart = reloadCountRef.current
    const settle = () => {
      if (recoveringRef.current === epoch) recoveringRef.current = null
    }
    fetchLease(epoch).then(
      lease => {
        settle()
        apply(lease, epoch, 'recover', reloadsAtStart)
      },
      error => {
        settle()
        if (epoch !== epochRef.current) return
        const failure = classify(error)
        // The player is already dead: a failed renewal cannot keep it going.
        if (failure.kind === 'transient')
          fail({ message: MESSAGES.playback, retryable: true }, true)
        else fail(failure.error, failure.kind === 'waiting')
      },
    )
  }, [apply, captureRestore, fail, fetchLease, stopPlayback])
  recoverRef.current = recover

  const start = useCallback(
    (epoch: number) => {
      budgetRef.current = { src: null, used: 0 }
      backoffRef.current = 0
      setStatus({ status: 'loading', error: null })
      fetchLease(epoch).then(
        lease => apply(lease, epoch, 'load'),
        error => {
          if (epoch !== epochRef.current) return
          const failure = classify(error)
          fail(failure.error, failure.kind !== 'terminal')
        },
      )
    },
    [apply, fail, fetchLease, setStatus],
  )

  // New identity, or access granted/revoked: a new epoch.
  useEffect(() => {
    const epoch = nextEpoch()
    clearTimers()
    if (restoreRef.current?.identity !== identity) restoreRef.current = null
    if (enabled) start(epoch)
    return () => {
      // Ends with this identity/enabled pair (and on unmount).
      if (statusRef.current === 'ready') stopPlayback()
      nextEpoch()
      clearTimers()
      swappingRef.current = false
      statusRef.current = 'idle'
      srcRef.current = null
      leaseRef.current = null
      setState({ status: 'idle', data: null, src: null, error: null })
    }
  }, [identity, enabled, start, clearTimers, nextEpoch, stopPlayback])

  // Timers are throttled or frozen in background tabs and while the machine sleeps.
  useEffect(() => {
    const onVisible = () => {
      const lease = leaseRef.current
      if (document.visibilityState !== 'visible' || !lease) return
      if (statusRef.current !== 'ready') return
      const expiresAt = new Date(lease.expiresAt).getTime()
      if (Date.now() >= expiresAt) fail({ message: MESSAGES.expired, retryable: true }, true)
      else if (Date.now() >= expiresAt - REFRESH_LEAD_MS) renewRef.current()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [fail])

  const retry = useCallback(() => {
    const epoch = nextEpoch()
    clearTimers()
    // Back to the same spot, but the viewer presses play.
    if (restoreRef.current) restoreRef.current.wasPlaying = false
    start(epoch)
  }, [clearTimers, nextEpoch, start])

  /**
   * hls.js reports a dead stream through its own events, not the media element's `error`.
   * `<hls-video>` makes a new hls.js instance on every load, so each one is watched once.
   */
  const watchHls = useCallback((host: HTMLVideoElement & { api?: HlsApi | null }) => {
    let tries = 0
    const attach = () => {
      const api = host.api
      if (!api) {
        // The instance is created a microtask after load() starts.
        if (tries++ < 5) setTimeout(attach, 0)
        return
      }
      if (hlsApisRef.current.has(api)) return
      hlsApisRef.current.add(api)
      api.on('hlsError', (_event, data) => {
        if (data?.fatal && mediaRef.current === host) recoverRef.current()
      })
    }
    attach()
  }, [])

  /**
   * The first load can start while React is still rendering, before the `loadstart`
   * listener exists, so the element is also watched as soon as it mounts.
   */
  const mediaElementRef = useCallback(
    (node: HTMLVideoElement | null) => {
      if (!node) return
      mediaRef.current = node
      watchHls(node)
    },
    [watchHls],
  )

  const onLoadStart = useCallback(
    (event: SyntheticEvent<HTMLVideoElement>) => {
      mediaRef.current = event.currentTarget
      watchHls(event.currentTarget)
    },
    [watchHls],
  )

  const onLoadedMetadata = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const media = event.currentTarget
    mediaRef.current = media
    const restore = restoreRef.current
    const sync = (playing: boolean) => {
      swappingRef.current = false
      optionsRef.current.onPlaybackSync?.(playing)
    }
    if (!restore || restore.identity !== optionsRef.current.identity) {
      if (swappingRef.current) sync(!media.paused)
      return
    }
    restoreRef.current = null
    // A play() still pending when the session ends must not report into the next one.
    const epoch = epochRef.current
    const current = () => epoch === epochRef.current && mediaRef.current === media
    if (Number.isFinite(media.duration) && media.duration > 0) {
      media.currentTime = Math.min(Math.max(restore.time, 0), Math.max(0, media.duration - 0.5))
    }
    if (restore.wasPlaying && !optionsRef.current.isPlaybackBlocked?.()) {
      media.play().then(
        () => current() && sync(true),
        () => current() && sync(!media.paused),
      )
    } else {
      sync(false)
    }
  }, [])

  /** Native (non-MSE) playback reports a dead stream as a media `error` event. */
  const onError = useCallback(() => recoverRef.current(), [])

  const isSwapping = useCallback(() => swappingRef.current, [])
  /** False as soon as the lease ends (identity change, error), before React re-renders. */
  const isActive = useCallback(() => statusRef.current === 'ready', [])

  return {
    status: state.status,
    data: state.data,
    src: state.src,
    error: state.error,
    retry,
    isSwapping,
    isActive,
    mediaProps: { ref: mediaElementRef, onLoadStart, onLoadedMetadata, onError },
  }
}
