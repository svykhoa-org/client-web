import type { SuccessResponse } from '@/common/interface/ServiceResponse'
import type { User } from '@/models/User'

import { httpClient } from '../apiClient'

// --- Interfaces ---

export interface LoginRequest {
  email: string
  password: string
}

export interface RegisterRequest {
  email: string
  password: string
  fullName: string
}

// Response for Login/Register/Refresh
export interface AuthResponseData {
  isTwoFactorRequired?: boolean
  accessToken?: string
  refreshToken?: string
  tempToken?: string // For 2FA case
  user: User
}

export interface RefreshTokenRequest {
  refreshToken: string
}

export interface ChangePasswordRequest {
  oldPassword: string
  newPassword: string
}

export interface ForgotPasswordRequest {
  email: string
}

export interface VerifyEmailRequest {
  email: string
  code: string
  /** The password chosen at registration; the server refuses the code without it. */
  password: string
}

export interface ResendVerifyEmailRequest {
  email: string
}

export interface ResetPasswordRequest {
  email: string
  code: string
  newPassword: string
}

// --- API Methods ---

// 1. Authentication (Core)

export const register = async (
  userData: RegisterRequest,
): Promise<SuccessResponse<AuthResponseData>> => {
  return await httpClient.post<AuthResponseData>('/auth/register', userData)
}

export const login = async (
  credentials: LoginRequest,
): Promise<SuccessResponse<AuthResponseData>> => {
  return await httpClient.post<AuthResponseData>('/auth/login', credentials)
}

export const logout = async (): Promise<SuccessResponse<null>> => {
  return await httpClient.post<null>('/auth/logout')
}

export const refreshToken = async (
  data: RefreshTokenRequest,
): Promise<SuccessResponse<AuthResponseData>> => {
  return await httpClient.post<AuthResponseData>('/auth/refresh', data)
}

// 2. User Management

export const getCurrentUser = async (): Promise<SuccessResponse<User>> => {
  return await httpClient.get<User>('/auth/profile')
}

export interface UpdateProfileRequest {
  fullName?: string
  headline?: string | null
  bio?: string | null
}

export const updateProfile = async (data: UpdateProfileRequest): Promise<SuccessResponse<User>> => {
  return await httpClient.patch<User>('/auth/profile', data)
}

// Sends the photo as-is; the server crops it to a square, re-encodes it and
// replaces the previous upload. Returns the updated user.
export const uploadAvatar = async (file: File): Promise<SuccessResponse<User>> => {
  const form = new FormData()
  form.append('file', file)
  return await httpClient.post<User>('/auth/profile/avatar', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

export const changePassword = async (
  data: ChangePasswordRequest,
): Promise<SuccessResponse<{ message: string }>> => {
  return await httpClient.post<{ message: string }>('/auth/change-password', data)
}

// 3. Account Recovery

export const verifyEmail = async (
  data: VerifyEmailRequest,
): Promise<SuccessResponse<{ message: string }>> => {
  return await httpClient.post<{ message: string }>('/auth/verify-email', data)
}

export const resendVerifyEmail = async (
  data: ResendVerifyEmailRequest,
): Promise<SuccessResponse<{ message: string }>> => {
  return await httpClient.post<{ message: string }>('/auth/resend-verify-email', data)
}

export const forgotPassword = async (
  data: ForgotPasswordRequest,
): Promise<SuccessResponse<{ message: string }>> => {
  return await httpClient.post<{ message: string }>('/auth/forgot-password', data)
}

export const resetPassword = async (
  data: ResetPasswordRequest,
): Promise<SuccessResponse<{ message: string }>> => {
  return await httpClient.post<{ message: string }>('/auth/reset-password', data)
}
