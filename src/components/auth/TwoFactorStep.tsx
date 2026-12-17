import { useEffect, useRef, useState } from 'react'

import { Alert, Button, Input, Typography } from 'antd'
import type { GetRef } from 'antd'

import { ApiError } from '@/services/httpClient'
import { useAuthStore } from '@/stores/authStore'

const { Title, Text } = Typography

const CODE_LENGTH = 6

interface Props {
  // Called once the code is accepted and the session is open.
  onSuccess: () => void
}

/**
 * Second step of a sign-in for an account with two-factor authentication: asks for the six-digit
 * code of the authenticator app. Shown in place of the login form while the auth store holds a
 * pending two-factor sign-in.
 */
export const TwoFactorStep = ({ onSuccess }: Props) => {
  const completeTwoFactor = useAuthStore(store => store.completeTwoFactor)
  const cancelTwoFactor = useAuthStore(store => store.cancelTwoFactor)
  const email = useAuthStore(store => store.state.user?.email)

  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expired, setExpired] = useState(false)
  const inputRef = useRef<GetRef<typeof Input.OTP>>(null)

  // The cells are disabled while a code is checked, which drops focus: put it back so the next
  // attempt can be typed straight away.
  useEffect(() => {
    if (error && !submitting) inputRef.current?.focus()
  }, [error, submitting])

  const submit = async (value: string) => {
    if (value.length !== CODE_LENGTH || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await completeTwoFactor(value)
      onSuccess()
    } catch (err) {
      const status = err instanceof ApiError ? err.statusCode : undefined
      const message = err instanceof ApiError ? err.message : ''
      setCode('')
      if (status === 429) {
        setError('Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau vài phút.')
      } else if (status === 401 && message.toLowerCase().includes('code')) {
        setError('Mã không đúng. Vui lòng kiểm tra lại ứng dụng xác thực.')
      } else if (status === 401 || !(err instanceof ApiError)) {
        // The temp token of the first step is only valid for a few minutes.
        setExpired(true)
        setError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
      } else {
        setError('Không thể xác thực lúc này. Vui lòng thử lại.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <div className="mb-8 text-center">
        <Title level={2} className="mb-1">
          Xác thực 2 bước
        </Title>
        <Text className="text-neutral-5">
          Nhập mã 6 số từ ứng dụng xác thực{email ? ` cho ${email}` : ''}
        </Text>
      </div>

      {error && <Alert description={error} type="error" showIcon className="mb-6" />}

      {!expired && (
        <>
          <div className="mb-6 flex justify-center">
            <Input.OTP
              ref={inputRef}
              length={CODE_LENGTH}
              size="large"
              autoFocus
              value={code}
              disabled={submitting}
              onChange={value => {
                setCode(value)
                void submit(value)
              }}
              onInput={cells => setCode(cells.join(''))}
              inputMode="numeric"
              aria-label="Mã xác thực 2 bước"
            />
          </div>

          <Button
            type="primary"
            size="large"
            className="h-11 w-full rounded-lg"
            loading={submitting}
            disabled={code.length !== CODE_LENGTH}
            onClick={() => void submit(code)}
          >
            Xác nhận
          </Button>
        </>
      )}

      <div className="mt-6 text-center">
        <Button type="link" onClick={cancelTwoFactor} disabled={submitting}>
          Quay lại đăng nhập
        </Button>
      </div>
    </div>
  )
}
