import { ForumAvatar } from '@/components/forum/ForumAvatar'
import { PrefixTagBadge } from '@/components/forum/PrefixTagBadge'
import { ThreadStatus, type ForumThread } from '@/models/Forum'
import { formatForumRelative } from '@/utils/forumDate'
import { plainText } from '@/utils/forumText'
import { Lock, Pin } from 'lucide-react'
import { Link } from 'react-router'

interface Props {
  thread: ForumThread
  showPinned?: boolean
  showStatus?: boolean
  canOpen?: boolean
  // One or two lines of the post under the title (cross-category feeds).
  showExcerpt?: boolean
}

export const ThreadListItem = ({
  thread,
  showPinned = true,
  showStatus = false,
  canOpen = true,
  showExcerpt = false,
}: Props) => {
  // A row inside a ThreadList block (divided list, not a standalone card).
  const className = `flex items-start gap-3 bg-white px-4 py-3 transition-colors ${
    canOpen
      ? 'cursor-pointer hover:bg-neutral-1 focus-visible:bg-neutral-1 focus-visible:outline-none'
      : 'cursor-default'
  }`
  const excerpt = showExcerpt ? plainText(thread.content ?? '') : ''
  const commentCount = thread.commentCount
  // Last activity: the latest reply, or the post itself when nobody replied.
  const activityAt = thread.lastReplyAt ?? thread.createdAt

  const body = (
    <>
      <ForumAvatar name={thread.author?.fullName} src={thread.author?.avatar} size={32} />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {showStatus && thread.status === ThreadStatus.Pending && (
            <span className="inline-flex rounded-md border border-warning-2 bg-warning-1 px-1.5 py-0.5 text-xs font-medium text-neutral-8">
              Chờ đăng
            </span>
          )}
          {showPinned && thread.isPinned && (
            <span className="inline-flex items-center gap-1 rounded-md bg-primary-1 px-1.5 py-0.5 text-xs font-medium text-primary-7">
              <Pin className="h-3 w-3" />
              Ghim
            </span>
          )}
          {thread.isLocked && (
            <span className="inline-flex items-center gap-1 rounded-md bg-neutral-2 px-1.5 py-0.5 text-xs text-neutral-6">
              <Lock className="h-3 w-3" />
              Đã khóa
            </span>
          )}
          {thread.prefixTag && <PrefixTagBadge tag={thread.prefixTag} />}
          <h3 className="line-clamp-2 text-sm font-semibold text-neutral-9">{thread.title}</h3>
        </div>

        {excerpt && <p className="mt-1 line-clamp-2 text-sm text-neutral-6">{excerpt}</p>}

        {/* One meta line, relative time: easier to scan than two absolute dates. */}
        <p className="mt-1 text-xs text-neutral-6 tabular-nums">
          <span className="font-medium text-neutral-7">{thread.author?.fullName ?? 'Ẩn danh'}</span>
          {thread.subCategory?.name && ` · ${thread.subCategory.name}`}
          {commentCount !== undefined && (
            <span className="sm:hidden"> · {commentCount.toLocaleString('vi-VN')} bình luận</span>
          )}
          {` · ${thread.viewCount.toLocaleString('vi-VN')} lượt xem`}
          {` · ${thread.lastReplyAt ? 'hoạt động' : 'đăng'} ${formatForumRelative(activityAt)}`}
        </p>
      </div>

      {commentCount !== undefined && (
        <div className="hidden w-16 shrink-0 text-center sm:block">
          <p className="text-sm font-medium text-neutral-8 tabular-nums">
            {commentCount.toLocaleString('vi-VN')}
          </p>
          <p className="text-xs text-neutral-6">Bình luận</p>
        </div>
      )}
    </>
  )

  // A real link: middle-click / open in new tab, keyboard focus and crawlers
  // all work, unlike a clickable div.
  return canOpen ? (
    <Link to={`/forum/threads/${thread.id}`} className={className}>
      {body}
    </Link>
  ) : (
    <div aria-disabled className={className}>
      {body}
    </div>
  )
}
