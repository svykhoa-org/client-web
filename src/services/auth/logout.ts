import { AUTH_COOKIE_REQUEST } from '@/lib/axios'

import { httpClient } from '../apiClient'

const AUTH_LOGOUT_ENDPOINT = '/auth/logout'

// Takes the access token explicitly: the auth store clears itself before this request goes out,
// so the request interceptor has no token left to attach. The session to end is named by the
// refresh cookie; `legacyRefreshToken` covers a session opened by an earlier version of the app,
// which kept that token in localStorage.
export async function logout(
  accessToken: string,
  legacyRefreshToken: string | null,
): Promise<void> {
  await httpClient.post<null>(
    AUTH_LOGOUT_ENDPOINT,
    legacyRefreshToken ? { refreshToken: legacyRefreshToken } : undefined,
    {
      ...AUTH_COOKIE_REQUEST,
      headers: { ...AUTH_COOKIE_REQUEST.headers, Authorization: `Bearer ${accessToken}` },
    },
  )
}
