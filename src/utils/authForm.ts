import type { Rule } from 'antd/es/form'

import { ApiError } from '@/services/httpClient'

// Mirrors the server rule for a password being set: at least 8 characters, and at most 72 bytes
// because the server's hash function ignores anything beyond that.
const PASSWORD_MIN_LENGTH = 8
const PASSWORD_MAX_BYTES = 72

export const newPasswordRules: Rule[] = [
  { min: PASSWORD_MIN_LENGTH, message: `Mật khẩu phải có ít nhất ${PASSWORD_MIN_LENGTH} ký tự` },
  {
    validator: (_, value?: string) =>
      !value || new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES
        ? Promise.resolve()
        : Promise.reject(new Error('Mật khẩu quá dài, vui lòng rút ngắn lại')),
  },
]

/** Message for a request the server refused because of too many attempts (HTTP 429), else null. */
export const rateLimitMessage = (err: unknown): string | null =>
  err instanceof ApiError && err.statusCode === 429
    ? 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau khoảng 15 phút.'
    : null

// The server checks new passwords against a list of the most common ones, which the client does
// not carry. This is the server's wording for that refusal.
const PASSWORD_TOO_COMMON = 'Password is too common, please choose another one'

/** Message for a new password the server refused as too common, else null. */
export const commonPasswordMessage = (err: unknown): string | null =>
  err instanceof ApiError && err.message === PASSWORD_TOO_COMMON
    ? 'Mật khẩu này quá phổ biến và dễ bị đoán. Vui lòng chọn mật khẩu khác.'
    : null
