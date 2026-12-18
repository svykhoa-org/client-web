import type { ReactNode } from 'react'

// The block a list of ThreadListItem rows sits in: one surface with dividers,
// so a list scans as one table instead of a stack of separate cards.
export const ThreadList = ({ title, children }: { title?: string; children: ReactNode }) => (
  <section className="overflow-hidden rounded-xl border border-neutral-3 bg-white">
    {title && (
      <h2 className="border-b border-neutral-3 bg-neutral-1 px-4 py-2 text-xs font-semibold text-neutral-6">
        {title}
      </h2>
    )}
    <div className="divide-y divide-neutral-2">{children}</div>
  </section>
)
