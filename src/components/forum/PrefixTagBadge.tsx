import type { ForumPrefixTag } from '@/models/Forum'

// Admins pick any colour for a tag, so white text on it often fails contrast
// and a list turns into a rainbow. The colour goes into a small dot; the label
// stays neutral and readable.
export const PrefixTagBadge = ({ tag }: { tag: ForumPrefixTag }) => (
  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-neutral-3 bg-white px-1.5 py-0.5 text-xs font-medium text-neutral-7">
    <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: tag.colorHex }} />
    {tag.name}
  </span>
)
