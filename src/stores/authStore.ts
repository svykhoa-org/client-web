import { clearTokens, getLegacyRefreshToken, setAccessToken } from '@/lib/axios'
import type { User } from '@/models/User'
import type { AuthResponseData, LoginRequest, RegisterRequest } from '@/services/auth'
import {
  authenticateTwoFactor,
  googleLogin as authGoogleLogin,
  login as authLogin,
  logout as authLogout,
  register as authRegister,
} from '@/services/auth'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

interface AuthState {
  isLoggingIn: boolean
  token: string | null
  user: User | null
  error: string | null
  isAuthenticated: boolean
  isTwoFactorRequired: boolean
  tempToken: string | null
}

interface AuthActions {
  login: (email: string, password: string) => Promise<void>
  loginWithGoogle: (credential: string) => Promise<void>
  completeTwoFactor: (code: string) => Promise<void>
  cancelTwoFactor: () => void
  register: (data: RegisterRequest) => Promise<void>
  logout: () => void
  setToken: (token: string) => void
  setUser: (user: User) => void
  clearError: () => void
  setAuthenticated: (isAuthenticated: boolean) => void
  resetState: () => void
}

interface AuthStore extends AuthActions {
  state: AuthState
}

// The access token is deliberately not persisted: after a reload the HTTP client gets a fresh one
// from the refresh cookie.
type PersistedAuthState = Pick<AuthState, 'user' | 'isAuthenticated'>

const defaultAuthState: AuthState = {
  isLoggingIn: false,
  token: null,
  user: null,
  error: null,
  isAuthenticated: false,
  isTwoFactorRequired: false,
  tempToken: null,
}

const normalizeAuthError = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}

const applyAuthenticatedSession = (data: AuthResponseData) => {
  const accessToken = data.accessToken ?? null

  if (!accessToken) {
    throw new Error('Phan hoi khong hop le tu may chu: Thieu accessToken')
  }

  // The refresh token arrived as an HttpOnly cookie; only the access token is ours to keep.
  setAccessToken(accessToken)

  return {
    token: accessToken,
    user: data.user,
    isAuthenticated: true,
    isTwoFactorRequired: false,
    tempToken: null,
  } satisfies Pick<
    AuthState,
    'token' | 'user' | 'isAuthenticated' | 'isTwoFactorRequired' | 'tempToken'
  >
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      state: defaultAuthState,

      login: async (email: string, password: string) => {
        set(prev => ({
          state: {
            ...prev.state,
            isLoggingIn: true,
            error: null,
          },
        }))

        try {
          const credentials: LoginRequest = { email, password }
          const data = await authLogin(credentials)

          if (data.isTwoFactorRequired && data.tempToken) {
            clearTokens()
            set(prev => ({
              state: {
                ...prev.state,
                isLoggingIn: false,
                token: null,
                isAuthenticated: false,
                isTwoFactorRequired: true,
                tempToken: data.tempToken ?? null,
                user: data.user,
                error: null,
              },
            }))
            return
          }

          set(prev => ({
            state: {
              ...prev.state,
              isLoggingIn: false,
              ...applyAuthenticatedSession(data),
              error: null,
            },
          }))
        } catch (error) {
          clearTokens()
          set(prev => ({
            state: {
              ...prev.state,
              isLoggingIn: false,
              token: null,
              user: null,
              isAuthenticated: false,
              isTwoFactorRequired: false,
              tempToken: null,
              error: normalizeAuthError(error, 'Dang nhap that bai'),
            },
          }))

          throw error
        }
      },

      loginWithGoogle: async (credential: string) => {
        set(prev => ({
          state: {
            ...prev.state,
            isLoggingIn: true,
            error: null,
          },
        }))

        try {
          const data = await authGoogleLogin(credential)

          if (data.isTwoFactorRequired && data.tempToken) {
            clearTokens()
            set(prev => ({
              state: {
                ...prev.state,
                isLoggingIn: false,
                token: null,
                isAuthenticated: false,
                isTwoFactorRequired: true,
                tempToken: data.tempToken ?? null,
                user: data.user,
                error: null,
              },
            }))
            return
          }

          set(prev => ({
            state: {
              ...prev.state,
              isLoggingIn: false,
              ...applyAuthenticatedSession(data),
              error: null,
            },
          }))
        } catch (error) {
          clearTokens()
          set(prev => ({
            state: {
              ...prev.state,
              isLoggingIn: false,
              token: null,
              user: null,
              isAuthenticated: false,
              isTwoFactorRequired: false,
              tempToken: null,
              error: normalizeAuthError(error, 'Dang nhap Google that bai'),
            },
          }))

          throw error
        }
      },

      // Second step of a 2FA sign-in. A failure leaves the pending step in place so the user
      // can retry with another code.
      completeTwoFactor: async (code: string) => {
        const tempToken = get().state.tempToken
        if (!tempToken) {
          throw new Error('Phien dang nhap 2 buoc da het han')
        }

        const data = await authenticateTwoFactor(code, tempToken)
        set(prev => ({
          state: {
            ...prev.state,
            ...applyAuthenticatedSession(data),
            error: null,
          },
        }))
      },

      cancelTwoFactor: () => {
        clearTokens()
        set({ state: { ...defaultAuthState } })
      },

      register: async (payload: RegisterRequest) => {
        set(prev => ({
          state: {
            ...prev.state,
            isLoggingIn: true,
            error: null,
          },
        }))

        try {
          const data = await authRegister(payload)

          if (data.accessToken) {
            set(prev => ({
              state: {
                ...prev.state,
                isLoggingIn: false,
                ...applyAuthenticatedSession(data),
                error: null,
              },
            }))
            return
          }

          set(prev => ({
            state: {
              ...prev.state,
              isLoggingIn: false,
              user: data.user ?? null,
              error: null,
            },
          }))
        } catch (error) {
          clearTokens()
          set(prev => ({
            state: {
              ...prev.state,
              isLoggingIn: false,
              token: null,
              user: null,
              isAuthenticated: false,
              isTwoFactorRequired: false,
              tempToken: null,
              error: normalizeAuthError(error, 'Dang ky that bai'),
            },
          }))
          throw error
        }
      },

      logout: () => {
        const accessToken = get().state.token
        const legacyRefreshToken = getLegacyRefreshToken()

        set({ state: { ...defaultAuthState } })
        clearTokens()

        if (accessToken) {
          void authLogout(accessToken, legacyRefreshToken).catch(() => undefined)
        }
      },

      setToken: (token: string) => {
        setAccessToken(token)
        set(prev => ({
          state: {
            ...prev.state,
            token,
            isAuthenticated: !!token,
          },
        }))
      },

      setUser: (user: User) => {
        set(prev => ({
          state: {
            ...prev.state,
            user,
            isAuthenticated: !!(prev.state.token && user),
          },
        }))
      },

      clearError: () => {
        set(prev => ({
          state: {
            ...prev.state,
            error: null,
          },
        }))
      },

      setAuthenticated: (isAuthenticated: boolean) => {
        set(prev => ({
          state: {
            ...prev.state,
            isAuthenticated,
          },
        }))
      },

      resetState: () => {
        clearTokens()
        set({ state: { ...defaultAuthState } })
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: state => ({
        state: {
          user: state.state.user,
          isAuthenticated: state.state.isAuthenticated,
        } satisfies PersistedAuthState,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState as { state?: Partial<PersistedAuthState> }).state ?? {}
        // This also runs when another tab changes the stored state. The in-memory access token
        // is only kept while the same account is still signed in; otherwise it is dropped and
        // the next request fetches one for whoever is signed in now.
        const sameAccount =
          !!persisted.isAuthenticated &&
          !!persisted.user &&
          persisted.user.id === currentState.state.user?.id
        const token = sameAccount ? currentState.state.token : null
        if (!sameAccount) setAccessToken(null)

        const mergedState = {
          ...currentState.state,
          user: persisted.user ?? null,
          isAuthenticated: !!persisted.isAuthenticated,
          token,
        }

        return {
          ...currentState,
          state: mergedState,
        }
      },
    },
  ),
)

export const getAuthState = () => useAuthStore.getState().state
export const isAuthenticated = () => useAuthStore.getState().state.isAuthenticated
export const getCurrentUser = () => useAuthStore.getState().state.user
export const getAuthToken = () => useAuthStore.getState().state.token
export const getAuthError = () => useAuthStore.getState().state.error
