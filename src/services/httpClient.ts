import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
} from 'axios'

import type { ErrorResponse, SuccessResponse } from '@/common/interface/ServiceResponse'

export class ApiError extends Error {
  errorCode?: string
  statusCode?: number

  constructor(message: string, errorCode?: string, statusCode?: number) {
    super(message)
    this.name = 'ApiError'
    this.errorCode = errorCode
    this.statusCode = statusCode
  }
}
import { apiConfig } from '@/config/api'
import {
  AUTH_COOKIE_REQUEST,
  clearLegacyTokens,
  getAccessToken,
  getLegacyRefreshToken,
} from '@/lib/axios'
import { getAuthState, useAuthStore } from '@/stores/authStore'

// Auth endpoints return 401/403 for genuine credential / refresh-token failures, not an expired
// access token — never run the refresh-and-retry flow for them (else a wrong-password login 401
// would fire a spurious POST /auth/refresh with a null token → 400 refreshToken should not be empty).
const AUTH_ENDPOINTS = [
  '/auth/login',
  '/auth/google',
  '/auth/refresh',
  '/auth/logout',
  // A wrong code is a 401 here, not an expired session.
  '/auth/2fa/authenticate',
]

const REFRESH_LOCK = 'auth-refresh'

// Thrown only when the server has definitively ended the session (/auth/refresh answered 4xx). A network error or 5xx during refresh is NOT this: the session may
// still be valid, so it must not log the user out.
class SessionExpiredError extends Error {}

// One refresh at a time across every tab of this origin (Web Locks API). The refresh token rotates
// on each use, so two tabs refreshing in parallel would leave the loser holding a dead token.
// Falls back to running unlocked where the API is unavailable.
const withRefreshLock = <T>(run: () => Promise<T>): Promise<T> =>
  typeof navigator !== 'undefined' && navigator.locks
    ? (navigator.locks.request(REFRESH_LOCK, run) as Promise<T>)
    : run()

const refreshAccessToken = (failedToken: string | null): Promise<string> =>
  withRefreshLock(async () => {
    // An earlier request in this tab already refreshed while we waited: the access token in
    // memory is no longer the one that just got a 401, so reuse it.
    const current = getAccessToken()
    if (current && current !== failedToken) return current

    // The refresh token itself travels in the HttpOnly cookie. A token left in localStorage by an
    // earlier version of the app is sent once in the body, to be traded for that cookie.
    const legacyRefreshToken = getLegacyRefreshToken()

    try {
      // Bare axios (not an HttpClient instance) so the refresh call itself can't recurse through
      // the interceptor. Hits the auth server regardless of a custom baseURL.
      const { data } = await axios.post<{ data: { accessToken: string } }>(
        `${apiConfig.apiBaseURL}/auth/refresh`,
        legacyRefreshToken ? { refreshToken: legacyRefreshToken } : {},
        {
          ...AUTH_COOKIE_REQUEST,
          headers: {
            ...AUTH_COOKIE_REQUEST.headers,
            'Content-Type': 'application/json',
            'x-api-key': apiConfig.apiKey,
          },
        },
      )
      clearLegacyTokens()
      // Into the zustand store too: the request interceptor reads getAuthState().token.
      useAuthStore.getState().setToken(data.data.accessToken)
      return data.data.accessToken
    } catch (refreshError) {
      const status = axios.isAxiosError(refreshError) ? refreshError.response?.status : undefined
      if (status && status >= 400 && status < 500) throw new SessionExpiredError()
      throw refreshError
    }
  })

// Module-level so all HttpClient instances and all concurrent 401s in this tab share one refresh.
let refreshInFlight: { failedToken: string | null; promise: Promise<string> } | null = null

const refreshOnce = (failedToken: string | null): Promise<string> => {
  if (refreshInFlight?.failedToken === failedToken) return refreshInFlight.promise
  const promise = refreshAccessToken(failedToken).finally(() => {
    if (refreshInFlight?.promise === promise) refreshInFlight = null
  })
  refreshInFlight = { failedToken, promise }
  return promise
}

// Clears the whole auth state (tokens and the persisted store, so the UI stops showing a
// signed-in user) and sends the user to login, coming back to where they were afterwards.
const endSession = () => {
  useAuthStore.getState().resetState()
  const { pathname, search } = window.location
  if (pathname.startsWith('/login')) return
  window.location.href = `/login?redirect=${encodeURIComponent(pathname + search)}`
}

class HttpClient {
  private client: AxiosInstance

  constructor(customBaseURL?: string) {
    const baseURL = customBaseURL || apiConfig.apiBaseURL

    this.client = axios.create({
      baseURL,
      timeout: apiConfig.timeout,
      headers: {
        'Content-Type': 'application/json',
      },
    })

    this.setupInterceptors()
  }

  private setupInterceptors() {
    // Request interceptor
    this.client.interceptors.request.use(
      async config => {
        // After a reload the store still says "signed in" but the access token, kept in memory
        // only, is gone: get one from the refresh cookie before the first request goes out.
        const isAuthEndpoint = AUTH_ENDPOINTS.some(path => config.url?.includes(path))
        if (!isAuthEndpoint && getAuthState().isAuthenticated && !getAuthState().token) {
          try {
            await refreshOnce(null)
          } catch (refreshError) {
            if (refreshError instanceof SessionExpiredError) {
              endSession()
              return Promise.reject(refreshError)
            }
            // Network trouble: let the request go out as it is and fail on its own.
          }
        }

        // Lấy auth state từ store
        const authState = getAuthState()

        // Thêm token vào Authorization header nếu có
        if (authState.token) {
          config.headers.Authorization = `Bearer ${authState.token}`
        }

        // Thêm user ID vào x-client-id header nếu có
        const userId = authState.user?.id || authState.user?.id
        if (userId) {
          config.headers['x-client-id'] = userId
        }

        // Thêm API Key vào header nếu có
        if (apiConfig.apiKey) {
          config.headers['x-api-key'] = apiConfig.apiKey
        }

        // 'ngrok-skip-browser-warning': 'true'
        // config.headers['ngrok-skip-browser-warning'] = 'true';

        return config
      },
      error => {
        console.log('Request error:', error)
        return Promise.reject(error)
      },
    )

    // Response interceptor
    this.client.interceptors.response.use(
      (response: AxiosResponse<SuccessResponse<unknown>>) => {
        return response
      },
      async (error: AxiosError<ErrorResponse>) => {
        const original = error.config as (typeof error.config & { _retry?: boolean }) | undefined

        const isAuthEndpoint = AUTH_ENDPOINTS.some(path => original?.url?.includes(path))
        if (error.response?.status !== 401 || !original || original._retry || isAuthEndpoint) {
          return Promise.reject(error)
        }

        original._retry = true

        const sent = original.headers.Authorization
        const failedToken = typeof sent === 'string' ? sent.replace(/^Bearer /, '') : null

        try {
          const token = await refreshOnce(failedToken)
          original.headers.Authorization = `Bearer ${token}`
          return this.client(original)
        } catch (refreshError) {
          // Only when this tab still thinks it is signed in. After a sign-out, requests that were
          // already on their way come back 401 (the server ends the session at once); bouncing to
          // the login page for those would turn every sign-out into a forced login prompt.
          if (
            refreshError instanceof SessionExpiredError &&
            useAuthStore.getState().state.isAuthenticated
          ) {
            endSession()
          }
          return Promise.reject(error)
        }
      },
    )
  }

  async get<T>(url: string, params?: Record<string, unknown>): Promise<SuccessResponse<T>> {
    try {
      // Apply direct parameter passing to avoid nesting
      const response = await this.client.get<SuccessResponse<T>>(url, {
        params,
        paramsSerializer: {
          // Ensure parameters are properly serialized
          indexes: null, // This prevents array params from being serialized with indices
        },
      })
      return response.data
    } catch (error) {
      throw this.handleError(error as AxiosError<ErrorResponse>)
    }
  }

  async post<T>(
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Promise<SuccessResponse<T>> {
    try {
      const response = await this.client.post<SuccessResponse<T>>(url, data, config)
      return response.data
    } catch (error) {
      throw this.handleError(error as AxiosError<ErrorResponse>)
    }
  }

  async put<T>(url: string, data?: unknown): Promise<SuccessResponse<T>> {
    try {
      const response = await this.client.put<SuccessResponse<T>>(url, data)
      return response.data
    } catch (error) {
      throw this.handleError(error as AxiosError<ErrorResponse>)
    }
  }

  async patch<T>(url: string, data?: unknown): Promise<SuccessResponse<T>> {
    try {
      const response = await this.client.patch<SuccessResponse<T>>(url, data)
      return response.data
    } catch (error) {
      throw this.handleError(error as AxiosError<ErrorResponse>)
    }
  }

  async delete<T>(url: string): Promise<SuccessResponse<T>> {
    try {
      const response = await this.client.delete<SuccessResponse<T>>(url)
      return response.data
    } catch (error) {
      throw this.handleError(error as AxiosError<ErrorResponse>)
    }
  }

  private handleError(error: AxiosError<ErrorResponse>): ApiError {
    if (error.response?.data) {
      const { message, errorCode, statusCode } = error.response.data
      return new ApiError(message || 'Server error', errorCode, statusCode ?? error.response.status)
    }
    if (error.request) {
      return new ApiError('Network error - Please check your connection')
    }
    return new ApiError(error.message || 'An unexpected error occurred')
  }
}

// Export class for custom instances
export { HttpClient }
