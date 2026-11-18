import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { getMediaElement } from '@/hooks/useSignedPlayback'

// How often the burnt-in identity jumps to a new spot, so cropping one corner
// cannot remove it for the whole recording.
const OVERLAY_MOVE_INTERVAL_MS = 10_000
const OVERLAY_GUARD_INTERVAL_MS = 3_000
const OVERLAY_MIN_OPACITY = 0.05

// Paired with `translate(-left%, -top%)` on the overlay, a percentage in [0, 100] keeps the
// whole overlay inside the frame at any size: its edge lands at p·(frame − overlay).
const randomPercent = () => 5 + Math.random() * 90
const randomPosition = () => ({ top: randomPercent(), left: randomPercent() })

export interface UsePlayerWatermarkOptions {
  /** The overlay is rendered (stream ready and an identity to show). */
  enabled: boolean
  /** The playback lease is live: a player removed because the lease ended is not tampering. */
  isActive: () => boolean
  /** The lesson/document being played: a new one clears the tampered state. */
  resetKey: string
  /** Runs synchronously when tampering is detected, before the player is replaced. */
  onTamper?: () => void
}

export interface PlayerWatermark {
  containerRef: RefObject<HTMLDivElement | null>
  attachContainer: (container: HTMLDivElement | null) => void
  attachFullscreenTarget: (controller: HTMLElement | null) => void
  overlayRef: RefObject<HTMLDivElement | null>
  position: { top: number; left: number }
  tampered: boolean
  /** Read from a ref: true as soon as tampering is detected, before React re-renders. */
  isTampered: () => boolean
  /** Bumped on every detection, so a callback started before it can tell it is stale. */
  tamperGeneration: () => number
  reload: () => void
}

/**
 * The moving identity overlay shared by the lesson and document players.
 *
 * The overlay must be a SIBLING of <MediaController> inside a wrapper that is the controller's
 * fullscreenElement: media-chrome fades every slotted child of <media-controller> while the
 * viewer is idle, and the wrapper (not the controller) is what goes fullscreen.
 *
 * Tamper guard: removing or hiding the overlay pauses playback and the caller swaps the player
 * for a notice. It stops casual devtools edits only. It deters and traces leaks recorded from
 * this player; a file downloaded from the signed URL carries no watermark. Known gap: iOS
 * Safari's native <video> fullscreen bypasses DOM overlays.
 */
export function usePlayerWatermark({
  enabled,
  isActive,
  resetKey,
  onTamper,
}: UsePlayerWatermarkOptions): PlayerWatermark {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const controllerRef = useRef<HTMLElement | null>(null)
  const overlayRef = useRef<HTMLDivElement | null>(null)

  const [position, setPosition] = useState(randomPosition)

  // Tampering is recorded against the key it happened on, so a new lesson starts clean
  // without an effect resetting it.
  const [tamperedKey, setTamperedKey] = useState<string | null>(null)
  const tamperedKeyRef = useRef<string | null>(null)
  const resetKeyRef = useRef(resetKey)
  resetKeyRef.current = resetKey
  const generationRef = useRef(0)
  const onTamperRef = useRef(onTamper)
  onTamperRef.current = onTamper

  // Leaving the tampered lesson forgets it, so coming back to it starts clean as well
  // (https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
  if (tamperedKey !== null && tamperedKey !== resetKey) {
    tamperedKeyRef.current = null
    setTamperedKey(null)
  }

  const isTampered = useCallback(() => tamperedKeyRef.current === resetKeyRef.current, [])
  const tamperGeneration = useCallback(() => generationRef.current, [])
  const tampered = tamperedKey === resetKey

  // Linked from whichever ref arrives last: React attaches a child's ref before its parent's.
  // Runs for every controller instance, since an error or a retry mounts a new one.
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

  // A Picture-in-Picture window shows the bare video without the overlay
  // (https://www.w3.org/TR/picture-in-picture/#concepts). react-player does not forward the
  // prop, but custom-media-element forwards the attribute and the event to the inner <video>.
  // The HLS element is lazy-loaded and can mount after this effect, so it is guarded on mount.
  useEffect(() => {
    const container = containerRef.current
    if (!container || !enabled || tampered) return
    let media: HTMLMediaElement | null = null
    const leavePictureInPicture = () => {
      media?.pause()
      if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {})
    }
    const guardMedia = () => {
      const next = getMediaElement(container)
      if (!next || next === media) return
      media?.removeEventListener('enterpictureinpicture', leavePictureInPicture)
      media = next
      media.setAttribute('disablepictureinpicture', '')
      media.addEventListener('enterpictureinpicture', leavePictureInPicture)
    }
    guardMedia()
    const observer = new MutationObserver(guardMedia)
    observer.observe(container, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      media?.removeEventListener('enterpictureinpicture', leavePictureInPicture)
    }
  }, [enabled, tampered])

  useEffect(() => {
    const container = containerRef.current
    if (!container || !enabled || tampered) return

    const restore = () => {
      tamperedKeyRef.current = resetKeyRef.current
      generationRef.current++
      // Called directly: the media `pause` event is queued and can arrive after unmount.
      getMediaElement(containerRef.current)?.pause()
      onTamperRef.current?.()
      setTamperedKey(resetKeyRef.current)
    }
    const check = () => {
      // The lease ending removes the overlay with the player before this effect is cleaned up.
      if (!isActive()) return
      // So does a lesson switch or lock, in the same commit and before the lease notices:
      // a player removed as a whole is not tampering.
      if (!containerRef.current?.isConnected) return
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
  }, [enabled, tampered, isActive])

  const reload = useCallback(() => {
    tamperedKeyRef.current = null
    setTamperedKey(null)
  }, [])

  return {
    containerRef,
    attachContainer,
    attachFullscreenTarget,
    overlayRef,
    position,
    tampered,
    isTampered,
    tamperGeneration,
    reload,
  }
}
