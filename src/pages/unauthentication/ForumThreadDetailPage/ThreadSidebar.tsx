import RouteConfig from '@/constants/RouteConfig'
import type { ForumSubCategory, ForumThread } from '@/models/Forum'
import { getThreadsBySubCategory } from '@/services/forum/forumService'
import { formatForumRelative } from '@/utils/forumDate'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'

const RELATED_LIMIT = 5

// Side column of a thread: where it lives and what else is being discussed in
// the same category (reuses the category list endpoint, newest activity first).
export const ThreadSidebar = ({
  thread,
  subCategory,
}: {
  thread: ForumThread
  subCategory: ForumSubCategory | null
}) => {
  const [related, setRelated] = useState<ForumThread[]>([])
  const categoryPath = RouteConfig.ForumSubCategoryPage.path.replace(':id', thread.subCategoryId)

  useEffect(() => {
    let cancelled = false
    getThreadsBySubCategory(thread.subCategoryId, { page: 1, limit: RELATED_LIMIT + 1 })
      .then(res => {
        if (!cancelled)
          setRelated(res.items.filter(item => item.id !== thread.id).slice(0, RELATED_LIMIT))
      })
      .catch(() => {
        if (!cancelled) setRelated([])
      })
    return () => {
      cancelled = true
    }
  }, [thread.id, thread.subCategoryId])

  return (
    <aside className="flex flex-col gap-4">
      {subCategory && (
        <section className="rounded-xl border border-neutral-3 bg-white p-4">
          <p className="text-xs text-neutral-6">Danh mục</p>
          <Link
            to={categoryPath}
            className="mt-0.5 block text-sm font-semibold text-neutral-9 transition-colors hover:text-primary-7"
          >
            {subCategory.name}
          </Link>
          {subCategory.description && (
            <p className="mt-1 text-xs text-neutral-6">{subCategory.description}</p>
          )}
          <p className="mt-2 text-xs text-neutral-6 tabular-nums">
            {(subCategory.threadCount ?? 0).toLocaleString('vi-VN')} bài viết ·{' '}
            {(subCategory.messageCount ?? 0).toLocaleString('vi-VN')} bình luận
          </p>
        </section>
      )}

      {related.length > 0 && (
        <section className="rounded-xl border border-neutral-3 bg-white p-4">
          <h2 className="text-sm font-semibold text-neutral-9">Cùng danh mục</h2>
          <ul className="mt-2 divide-y divide-neutral-2">
            {related.map(item => (
              <li key={item.id} className="py-2.5">
                <Link
                  to={`/forum/threads/${item.id}`}
                  className="line-clamp-2 text-sm text-neutral-8 transition-colors hover:text-primary-7"
                >
                  {item.title}
                </Link>
                <p className="mt-0.5 line-clamp-1 text-xs text-neutral-6">
                  {item.author?.fullName ?? 'Ẩn danh'} ·{' '}
                  {formatForumRelative(item.lastReplyAt ?? item.createdAt)}
                </p>
              </li>
            ))}
          </ul>
          <Link
            to={categoryPath}
            className="mt-1 inline-block text-xs font-medium text-primary-7 transition-colors hover:text-primary-8"
          >
            Xem tất cả
          </Link>
        </section>
      )}
    </aside>
  )
}
