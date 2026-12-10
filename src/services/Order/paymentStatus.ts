import type { PaymentStatusContract } from '@/models/PaymentDomain'
import { unwrapSuccess } from '@/utils/apiResponse'

import { httpClient } from '../apiClient'
import { ApiError } from '../httpClient'

/**
 * Checkout refuses a second purchase while an earlier one for the same product
 * is still settling (paid but not yet granted, or a transfer under review). The
 * server message is already user-facing Vietnamese.
 */
const PURCHASE_IN_FLIGHT_CODES = new Set(['ORDER_AWAITING_FULFILLMENT', 'ORDER_UNDER_REVIEW'])

export function getPurchaseInFlightMessage(error: unknown): string | null {
  return error instanceof ApiError &&
    error.errorCode &&
    PURCHASE_IN_FLIGHT_CODES.has(error.errorCode)
    ? error.message
    : null
}

export async function getOrderPaymentStatus(orderId: string): Promise<PaymentStatusContract> {
  const response = await httpClient.get<PaymentStatusContract>(`/orders/${orderId}/payment`)
  return unwrapSuccess(response)
}

export async function waitForOrderFulfillment(
  orderId: string,
  timeoutMs = 60_000,
): Promise<PaymentStatusContract> {
  const startedAt = Date.now()
  let latest = await getOrderPaymentStatus(orderId)

  while (latest.fulfillment.status !== 'FULFILLED') {
    if (latest.fulfillment.status === 'FAILED' || latest.fulfillment.status === 'REVOKED') {
      throw new Error(
        `Không cấp được quyền truy cập cho đơn ${latest.order.orderCode}. Vui lòng liên hệ hỗ trợ.`,
      )
    }
    if (Date.now() - startedAt >= timeoutMs) return latest

    const hidden = typeof document !== 'undefined' && document.hidden
    const offline = typeof navigator !== 'undefined' && !navigator.onLine
    const elapsed = Date.now() - startedAt
    const interval = hidden || offline ? 5_000 : elapsed < 30_000 ? 2_000 : 5_000
    await new Promise(resolve =>
      window.setTimeout(resolve, interval + Math.floor(Math.random() * 500)),
    )
    latest = await getOrderPaymentStatus(orderId)
  }

  return latest
}
