// Shared date formatting for the forum pages, so list, search and thread
// detail always show the same time for the same timestamp.

// Timestamps without a zone (from `timestamp` columns) are UTC.
export const toDate = (dateStr: string) => {
  const hasTz = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(dateStr)
  return new Date(hasTz ? dateStr : `${dateStr.replace(' ', 'T')}Z`)
}

export const formatForumDate = (dateStr: string | null | undefined) =>
  dateStr
    ? toDate(dateStr).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : ''

export const formatForumDateTime = (dateStr: string) =>
  toDate(dateStr).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

export const formatForumRelative = (dateStr: string) => {
  const diff = Date.now() - toDate(dateStr).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'Vừa xong'
  if (m < 60) return `${m} phút trước`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} giờ trước`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d} ngày trước`
  return formatForumDateTime(dateStr)
}
