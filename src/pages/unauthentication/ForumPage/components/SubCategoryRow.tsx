import { useStartNewTopic } from '@/components/forum/useStartNewTopic'
import RouteConfig from '@/constants/RouteConfig'
import type { SubCategoryWithPreview } from '@/models/Forum'
import { formatForumRelative } from '@/utils/forumDate'
import { Link } from 'react-router'

interface Props {
  subCategory: SubCategoryWithPreview
}

// Forum index row: category · counts · latest activity (the classic forum
// index layout, e.g. Discourse's category list). The whole row is clickable
// through the title link's `after:` overlay; the inner links/buttons sit above
// it (`relative z-10`) so they stay separately clickable without nesting
// interactive elements inside an <a>.
export const SubCategoryRow = ({ subCategory }: Props) => {
  const startNewTopic = useStartNewTopic()
  const latest = subCategory.latestThread
  const isEmpty = subCategory.threadCount === 0
  const activityAt = latest ? (latest.lastReplyAt ?? null) : null

  return (
    <div className="relative flex items-center gap-4 bg-white px-4 py-3 transition-colors focus-within:bg-neutral-1 hover:bg-neutral-1">
      <div className="min-w-0 flex-1">
        <Link
          to={RouteConfig.ForumSubCategoryPage.path.replace(':id', subCategory.id)}
          className="line-clamp-1 text-sm font-semibold text-neutral-9 after:absolute after:inset-0 focus-visible:outline-none"
        >
          {subCategory.name}
        </Link>
        {subCategory.description && (
          <p className="mt-0.5 line-clamp-1 text-xs text-neutral-5">{subCategory.description}</p>
        )}
        {/* The count columns are hidden on phones; keep the numbers as meta. */}
        {!isEmpty && (
          <p className="mt-0.5 text-xs text-neutral-5 tabular-nums sm:hidden">
            {subCategory.threadCount.toLocaleString('vi-VN')} bài ·{' '}
            {subCategory.messageCount.toLocaleString('vi-VN')} bình luận
          </p>
        )}
      </div>

      {!isEmpty && (
        <div className="hidden shrink-0 gap-6 text-center sm:flex">
          <div className="w-16">
            <p className="text-sm font-medium text-neutral-8 tabular-nums">
              {subCategory.threadCount.toLocaleString('vi-VN')}
            </p>
            <p className="text-xs text-neutral-4">Bài viết</p>
          </div>
          <div className="w-16">
            <p className="text-sm font-medium text-neutral-8 tabular-nums">
              {subCategory.messageCount.toLocaleString('vi-VN')}
            </p>
            <p className="text-xs text-neutral-4">Bình luận</p>
          </div>
        </div>
      )}

      <div className="hidden w-64 shrink-0 md:block">
        {isEmpty || !latest ? (
          <p className="text-xs text-neutral-5">
            Chưa có bài ·{' '}
            <button
              type="button"
              onClick={() => startNewTopic(subCategory.id)}
              className="relative z-10 font-medium text-primary-7 transition-colors hover:text-primary-8"
            >
              Mở chủ đề đầu tiên
            </button>
          </p>
        ) : (
          <>
            <Link
              to={`/forum/threads/${latest.id}`}
              className="relative z-10 line-clamp-1 text-sm text-neutral-8 transition-colors hover:text-primary-7"
            >
              {latest.title}
            </Link>
            {/* lastReply* is only set once someone has replied. */}
            {(latest.lastReplyUser || activityAt) && (
              <p className="mt-0.5 line-clamp-1 text-xs text-neutral-5">
                {[latest.lastReplyUser?.fullName, activityAt && formatForumRelative(activityAt)]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
