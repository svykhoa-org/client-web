import { useEffect, useState } from 'react'

import { Alert, Button, Input, Modal, Spin, Typography } from 'antd'

import type { TwoFactorSetup } from '@/services/auth'
import { disableTwoFactor, enableTwoFactor, generateTwoFactorSetup } from '@/services/auth'
import { ApiError } from '@/services/httpClient'

const { Text } = Typography

const CODE_LENGTH = 6

interface Props {
  // 'enable' walks through scanning the QR code; 'disable' only asks for a current code.
  mode: 'enable' | 'disable' | null
  onClose: () => void
  // Called with the new state once the server has confirmed it — also when the server reports
  // that the account already is in the state the user asked for.
  onChanged: (enabled: boolean) => void
}

const errorStatus = (err: unknown) => (err instanceof ApiError ? err.statusCode : undefined)

export const TwoFactorModal = ({ mode, onClose, onChanged }: Props) => {
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null)
  const [loadingSetup, setLoadingSetup] = useState(false)
  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSetup(null)
    setCode('')
    setError(null)
    if (mode !== 'enable') return

    let cancelled = false
    setLoadingSetup(true)
    generateTwoFactorSetup()
      .then(data => {
        if (!cancelled) setSetup(data)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (errorStatus(err) === 409) {
          // Turned on from another device since this page loaded.
          onChanged(true)
          onClose()
          return
        }
        setError('Không thể tạo mã thiết lập. Vui lòng thử lại.')
      })
      .finally(() => {
        if (!cancelled) setLoadingSetup(false)
      })
    return () => {
      cancelled = true
    }
    // onChanged/onClose are stable enough for one open/close cycle; re-running on their identity
    // would request a new secret on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  const submit = async () => {
    if (code.length !== CODE_LENGTH || submitting || !mode) return
    setSubmitting(true)
    setError(null)
    try {
      if (mode === 'enable') {
        await enableTwoFactor(code)
      } else {
        await disableTwoFactor(code)
      }
      onChanged(mode === 'enable')
      onClose()
    } catch (err) {
      const status = errorStatus(err)
      setCode('')
      if (status === 429) {
        setError('Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau vài phút.')
      } else if (status === 409 && mode === 'disable') {
        // Already off (turned off from another device).
        onChanged(false)
        onClose()
      } else if (status === 400) {
        setError('Mã không đúng. Vui lòng kiểm tra lại ứng dụng xác thực.')
      } else {
        setError('Không thể thực hiện lúc này. Vui lòng thử lại.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const canEnterCode = mode === 'disable' || !!setup

  return (
    <Modal
      open={mode !== null}
      title={mode === 'disable' ? 'Tắt xác thực 2 bước' : 'Bật xác thực 2 bước'}
      onCancel={onClose}
      destroyOnHidden
      maskClosable={!submitting}
      footer={[
        <Button key="cancel" className="rounded-lg" onClick={onClose} disabled={submitting}>
          Huỷ
        </Button>,
        <Button
          key="ok"
          type="primary"
          danger={mode === 'disable'}
          className="rounded-lg"
          loading={submitting}
          disabled={!canEnterCode || code.length !== CODE_LENGTH}
          onClick={() => void submit()}
        >
          {mode === 'disable' ? 'Tắt 2FA' : 'Xác nhận và bật'}
        </Button>,
      ]}
    >
      {error && <Alert description={error} type="error" showIcon className="mb-4" />}

      {mode === 'enable' && (
        <div className="mb-4">
          <p className="mb-3 text-sm text-neutral-9">
            1. Mở ứng dụng xác thực (Google Authenticator, Microsoft Authenticator, Authy…) và quét
            mã QR này.
          </p>
          <div className="flex min-h-48 items-center justify-center">
            {loadingSetup && <Spin />}
            {setup && (
              <img
                src={setup.qrCode}
                alt="Mã QR thiết lập xác thực 2 bước"
                className="h-48 w-48 rounded-lg"
              />
            )}
          </div>
          {setup && (
            <p className="mt-2 text-center text-xs text-neutral-5">
              Không quét được? Nhập khoá này vào ứng dụng: <Text copyable>{setup.secret}</Text>
            </p>
          )}
          <p className="mt-4 text-sm text-neutral-9">2. Nhập mã 6 số mà ứng dụng hiển thị.</p>
        </div>
      )}

      {mode === 'disable' && (
        <p className="mb-4 text-sm text-neutral-9">
          Nhập mã 6 số từ ứng dụng xác thực để tắt. Sau khi tắt, tài khoản chỉ còn được bảo vệ bằng
          mật khẩu.
        </p>
      )}

      {canEnterCode && (
        <div className="flex justify-center">
          <Input.OTP
            length={CODE_LENGTH}
            size="large"
            value={code}
            disabled={submitting}
            onChange={setCode}
            onInput={cells => setCode(cells.join(''))}
            inputMode="numeric"
            aria-label="Mã xác thực 2 bước"
          />
        </div>
      )}

      {mode === 'enable' && (
        <p className="mt-4 text-xs text-neutral-5">
          Lưu ý: nếu mất thiết bị có ứng dụng xác thực, bạn sẽ cần liên hệ hỗ trợ để mở lại tài
          khoản.
        </p>
      )}
    </Modal>
  )
}
