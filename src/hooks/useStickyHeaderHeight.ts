import { useEffect, useState } from 'react'

/**
 * Height of the global sticky header (`.sv-header`, it changes per breakpoint),
 * so page toolbars and sidebars can stick right below it.
 */
export const useStickyHeaderHeight = () => {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.sv-header')
    if (!header) return
    const update = () => setHeight(header.getBoundingClientRect().height)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(header)
    return () => observer.disconnect()
  }, [])
  return height
}
