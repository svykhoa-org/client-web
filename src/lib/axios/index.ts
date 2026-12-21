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

// Earlier versions kept both tokens in localStorage. The server no longer accepts a refresh token
// from anywhere but the cookie, so whatever is left there is only removed.
if (typeof localStorage !== 'undefined') {
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
}

export const clearTokens = () => {
  accessToken = null
}
