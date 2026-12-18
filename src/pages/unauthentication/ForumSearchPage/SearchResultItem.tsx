import type { ForumThread } from '@/models/Forum'
import { Clock3, Eye, MessageSquare } from 'lucide-react'
import { Link } from 'react-router'
import { PrefixTagBadge } from '@/components/forum/PrefixTagBadge'
import { formatForumDate } from '@/utils/forumDate'
import { plainText } from '@/utils/forumText'

interface Props {
  thread: ForumThread
  query: string
}

const highlight = (text: string, query: string) => {
  const normalizedQuery = query.trim()
  if (!normalizedQuery) return text
  const escaped = normalizedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'))

  return parts.map((part, index) =>
    part.toLocaleLowerCase('vi-VN') === normalizedQuery.toLocaleLowerCase('vi-VN') ? (
      <mark key={`${part}-${index}`} className="bg-warning-1 text-neutral-9">
        {part}
      </mark>
    ) : (
      part
    ),
  )
}

export const SearchResultItem = ({ thread, query }: Props) => {
  const content = plainText(thread.content)
  const excerpt = content.slice(0, 220)

  return (
    <article className="overflow-hidden rounded-xl border border-neutral-3 bg-white transition-colors hover:border-primary-3">
      <Link
        to={`/forum/threads/${thread.id}`}
        className="block w-full p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-3 sm:p-5"
      >
        <span className="flex flex-wrap items-center gap-2">
          {thread.prefixTag && <PrefixTagBadge tag={thread.prefixTag} />}
          {thread.subCategory?.name && (
            <span className="text-xs font-medium text-neutral-6">{thread.subCategory.name}</span>
          )}
        </span>

        <span className="mt-2 block text-base leading-6 font-semibold text-neutral-9">
          {highlight(thread.title, query)}
        </span>

        {excerpt && (
          <span className="mt-1.5 line-clamp-2 block text-sm leading-6 text-neutral-6">
            {highlight(excerpt, query)}
            {content.length > excerpt.length ? '…' : ''}
          </span>
        )}

        <span className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-6">
          <span>{thread.author?.fullName ?? 'Ẩn danh'}</span>
          <span className="inline-flex items-center gap-1">
            <Clock3 className="h-3.5 w-3.5" />
            {formatForumDate(thread.createdAt)}
          </span>
          {thread.commentCount !== undefined && (
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5" />
              {thread.commentCount.toLocaleString('vi-VN')} bình luận
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Eye className="h-3.5 w-3.5" />
            {thread.viewCount.toLocaleString('vi-VN')} lượt xem
          </span>
        </span>
      </Link>
    </article>
  )
}
