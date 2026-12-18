import { ForumPagination } from '@/components/forum/ForumPagination'
import { readPage } from '@/components/forum/readPage'
import { NewTopicButton } from '@/components/forum/NewTopicButton'
import { useScrollRestoreOnBack } from '@/hooks/useScrollRestoreOnBack'
import { ThreadStatus, type ForumThread } from '@/models/Forum'
import { getMyForumThreads } from '@/services/forum/forumService'
import { FileText, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ThreadList } from '../../SubCategoryPage/components/ThreadList'
import { ThreadListItem } from '../../SubCategoryPage/components/ThreadListItem'

const PAGE_SIZE = 20

export const MyThreadList = () => {
  const [params] = useSearchParams()
  const page = readPage(params)
  const [threads, setThreads] = useState<ForumThread[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      const response = await getMyForumThreads({ page, limit: PAGE_SIZE })
      setThreads(response.items)
      setTotal(response.pagination.totalItems)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [page])

  useEffect(() => {
    void load()
  }, [load])

  useScrollRestoreOnBack(!loading)

  if (loading) {
    return (
      <div className="flex flex-col gap-3" aria-label="Đang tải bài viết của tôi">
        {[0, 1, 2, 3].map(item => (
          <div key={item} className="h-20 animate-pulse rounded-lg bg-neutral-2" />
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-lg border border-error-1 bg-white px-5 py-10 text-center">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-danger-1 text-danger-6">
          <RefreshCw className="h-5 w-5" />
        </span>
        <h2 className="mt-3 text-base font-semibold text-neutral-9">Chưa thể tải bài viết</h2>
        <p className="mt-1 text-sm text-neutral-5">Vui lòng thử lại sau ít phút.</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-4 h-8 rounded-lg bg-primary-7 px-3 text-sm font-medium text-white transition-colors hover:bg-primary-8"
        >
          Thử lại
        </button>
      </div>
    )
  }

  if (threads.length === 0) {
    return (
      <div className="rounded-lg border border-neutral-3 bg-white px-5 py-10 text-center">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-primary-1 text-primary-7">
          <FileText className="h-5 w-5" />
        </span>
        <h2 className="mt-3 text-base font-semibold text-neutral-9">Bạn chưa có bài viết nào</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-neutral-5">
          Đặt câu hỏi hoặc chia sẻ kinh nghiệm chuyên môn với cộng đồng.
        </p>
        <div className="mt-4">
          <NewTopicButton />
        </div>
      </div>
    )
  }

  return (
    <>
      <ThreadList>
        {threads.map(thread => (
          <ThreadListItem
            key={thread.id}
            thread={thread}
            showStatus
            canOpen={thread.status === ThreadStatus.Published}
          />
        ))}
      </ThreadList>
      <ForumPagination total={total} pageSize={PAGE_SIZE} />
    </>
  )
}
