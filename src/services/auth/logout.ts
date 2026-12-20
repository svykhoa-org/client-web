import { AUTH_COOKIE_REQUEST } from '@/lib/axios'

import { httpClient } from '../apiClient'

const AUTH_LOGOUT_ENDPOINT = '/auth/logout'

// Takes the access token explicitly: the auth store clears itself before this request goes out,
// so the request interceptor has no token left to attach. The server ends the session that token
// belongs to and clears the refresh cookie.
export async function logout(accessToken: string): Promise<void> {
  await httpClient.post<null>(AUTH_LOGOUT_ENDPOINT, undefined, {
    ...AUTH_COOKIE_REQUEST,
    headers: { ...AUTH_COOKIE_REQUEST.headers, Authorization: `Bearer ${accessToken}` },
  })
}
