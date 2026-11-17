/**
 * How the server tells a player to play a signed video (`playback` on the lesson
 * stream-url and document stream responses). `type` stays a string so a type a newer
 * server sends lands in the "not supported" branch instead of breaking the type.
 */
export interface VideoPlayback {
  type: string
  url: string
  /** ISO 8601. */
  expiresAt: string
}

/** Types this client can play: react-player picks its HLS player for `.m3u8` URLs. */
export const SUPPORTED_PLAYBACK_TYPES: readonly string[] = ['hls']

/**
 * The URL to hand the player, or null when this client cannot play the type.
 * Without `playback` (an older server) the legacy `streamUrl` is still played.
 */
export function playableSource(response: {
  streamUrl: string
  playback?: VideoPlayback
}): string | null {
  const { playback } = response
  if (!playback) return response.streamUrl
  return SUPPORTED_PLAYBACK_TYPES.includes(playback.type) ? playback.url : null
}
