import { httpClient } from '../apiClient'

const AUTH_LOGOUT_ENDPOINT = '/auth/logout'

// Takes the tokens explicitly: the auth store clears itself before this request goes out, so the
// request interceptor has no token left to attach. The refresh token tells the server which
// session to end.
export async function logout(accessToken: string, refreshToken: string | null): Promise<void> {
  await httpClient.post<null>(AUTH_LOGOUT_ENDPOINT, refreshToken ? { refreshToken } : undefined, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}
