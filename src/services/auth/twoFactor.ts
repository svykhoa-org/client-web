import { unwrapSuccess } from '@/utils/apiResponse'

import { AUTH_COOKIE_REQUEST } from '@/lib/axios'

import { httpClient } from '../apiClient'
import type { AuthResponseData } from './types'

export interface TwoFactorSetup {
  secret: string
  qrCode: string
}

// Second step of a 2FA sign-in. The temp token from the first step is sent explicitly: there is
// no access token yet for the request interceptor to attach.
export async function authenticateTwoFactor(
  code: string,
  tempToken: string,
): Promise<AuthResponseData> {
  const response = await httpClient.post<AuthResponseData>(
    '/auth/2fa/authenticate',
    { code },
    {
      ...AUTH_COOKIE_REQUEST,
      headers: { ...AUTH_COOKIE_REQUEST.headers, Authorization: `Bearer ${tempToken}` },
    },
  )

  return unwrapSuccess(response)
}

export async function generateTwoFactorSetup(): Promise<TwoFactorSetup> {
  return unwrapSuccess(await httpClient.get<TwoFactorSetup>('/auth/2fa/generate'))
}

export async function enableTwoFactor(code: string): Promise<void> {
  await httpClient.post<{ message: string }>('/auth/2fa/enable', { code })
}

export async function disableTwoFactor(code: string): Promise<void> {
  await httpClient.post<{ message: string }>('/auth/2fa/disable', { code })
}
