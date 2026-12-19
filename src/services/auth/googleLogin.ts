import { unwrapSuccess } from '@/utils/apiResponse'

import { AUTH_COOKIE_REQUEST } from '@/lib/axios'

import { httpClient } from '../apiClient'
import type { AuthResponseData } from './types'

const AUTH_GOOGLE_ENDPOINT = '/auth/google'

export async function googleLogin(credential: string): Promise<AuthResponseData> {
  const response = await httpClient.post<AuthResponseData>(
    AUTH_GOOGLE_ENDPOINT,
    { credential },
    AUTH_COOKIE_REQUEST,
  )

  return unwrapSuccess(response)
}
