import type { ForumCategoryGroup } from '@/models/Forum'
import { formatForumRelative, toDate } from '@/utils/forumDate'
import { Link } from 'react-router'

const RECENT_LIMIT = 5

// Side column of the forum home. Built only from the category payload the page
// already loads (counts + each category's latest thread), so it costs no extra
// request and shows nothing that is not real data.
export const ForumSidebar = ({ groups }: { groups: ForumCategoryGroup[] }) => {
  const subCategories = groups.flatMap(group => group.subCategories)
  const totalThreads = subCategories.reduce((sum, sc) => sum + sc.threadCount, 0)
  const totalComments = subCategories.reduce((sum, sc) => sum + sc.messageCount, 0)

  const recent = subCategories
    .flatMap(sc =>
      sc.latestThread?.lastReplyAt ? [{ ...sc.latestThread, category: sc.name }] : [],
    )
    .sort((a, b) => toDate(b.lastReplyAt!).getTime() - toDate(a.lastReplyAt!).getTime())
    .slice(0, RECENT_LIMIT)

  return (
    <aside className="flex flex-col gap-4">
      <section className="rounded-lg border border-neutral-3 bg-white p-4">
        <h2 className="text-sm font-semibold text-neutral-9">Diễn đàn</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs text-neutral-5">Bài viết</dt>
            <dd className="text-lg font-semibold text-neutral-9 tabular-nums">
              {totalThreads.toLocaleString('vi-VN')}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-5">Bình luận</dt>
            <dd className="text-lg font-semibold text-neutral-9 tabular-nums">
              {totalComments.toLocaleString('vi-VN')}
            </dd>
          </div>
        </dl>
      </section>

      {recent.length > 0 && (
        <section className="rounded-lg border border-neutral-3 bg-white p-4">
          <h2 className="text-sm font-semibold text-neutral-9">Hoạt động mới</h2>
          <ul className="mt-2 divide-y divide-neutral-2">
            {recent.map(item => (
              <li key={item.id} className="py-2.5">
                <Link
                  to={`/forum/threads/${item.id}`}
                  className="line-clamp-2 text-sm text-neutral-8 transition-colors hover:text-primary-7"
                >
                  {item.title}
                </Link>
                <p className="mt-0.5 line-clamp-1 text-xs text-neutral-5">
                  {item.category} · {formatForumRelative(item.lastReplyAt!)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  )
}
