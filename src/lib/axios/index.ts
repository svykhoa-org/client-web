// Where the tokens are kept. The access token lives in memory only, so it is gone with the tab;
// the refresh token is an HttpOnly cookie set by the API, which page scripts cannot read. The
// single HTTP client + its auth/refresh interceptor live in `src/services/httpClient.ts`.

let accessToken: string | null = null

export const getAccessToken = () => accessToken

export const setAccessToken = (token: string | null) => {
  accessToken = token
}

// Sent with every call that sets, uses or clears the refresh cookie. `withCredentials` lets the
// browser attach/store the cookie on this cross-origin call; the header names this app to the
// server and, being a custom header, forces a CORS preflight that other sites cannot pass.
export const AUTH_COOKIE_REQUEST = {
  withCredentials: true,
  headers: { 'x-auth-app': 'web' },
} as const

// Earlier versions kept both tokens in localStorage. The refresh token left there is traded for
// the cookie on the next refresh, then both keys are removed.
const LEGACY_ACCESS_TOKEN_KEY = 'access_token'
const LEGACY_REFRESH_TOKEN_KEY = 'refresh_token'

export const getLegacyRefreshToken = () => localStorage.getItem(LEGACY_REFRESH_TOKEN_KEY)

export const clearLegacyTokens = () => {
  localStorage.removeItem(LEGACY_ACCESS_TOKEN_KEY)
  localStorage.removeItem(LEGACY_REFRESH_TOKEN_KEY)
}

export const clearTokens = () => {
  accessToken = null
  clearLegacyTokens()
}
