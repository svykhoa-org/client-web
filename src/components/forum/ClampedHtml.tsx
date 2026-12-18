import { useLayoutEffect, useRef, useState } from 'react'

// 8 lines of text-sm (20px line height). Measured, not counted in characters,
// so a short comment with many line breaks is clamped and a long single
// paragraph on a wide screen is not cut early.
const COLLAPSED_HEIGHT = 160

// Long content collapses to a few lines with a fade and a "Xem thêm" toggle.
// The toggle only appears when the content really overflows.
export const ClampedHtml = ({ html, className = '' }: { html: string; className?: string }) => {
  const ref = useRef<HTMLDivElement>(null)
  const [overflows, setOverflows] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // A few pixels of slack so a ninth line is not hidden behind a toggle that
    // reveals almost nothing.
    const measure = () => setOverflows(el.scrollHeight > COLLAPSED_HEIGHT + 24)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [html])

  const clamped = overflows && !expanded

  return (
    <div>
      <div
        ref={ref}
        className={`${className} ${
          clamped
            ? 'overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]'
            : ''
        }`}
        style={clamped ? { maxHeight: COLLAPSED_HEIGHT } : undefined}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {overflows && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(v => !v)}
          className="mt-1 text-xs font-medium text-primary-7 transition-colors hover:text-primary-8"
        >
          {expanded ? 'Thu gọn' : 'Xem thêm'}
        </button>
      )}
    </div>
  )
}
