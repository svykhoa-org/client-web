import { ForumPagination } from '@/components/forum/ForumPagination'
import { readPage } from '@/components/forum/readPage'
import type { ForumThread } from '@/models/Forum'
import { getGlobalThreads } from '@/services/forum/forumService'
import { useScrollRestoreOnBack } from '@/hooks/useScrollRestoreOnBack'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ThreadList } from '../../SubCategoryPage/components/ThreadList'
import { ThreadListItem } from '../../SubCategoryPage/components/ThreadListItem'

const PAGE_SIZE = 20

// Flat, cross-category thread list for the Hot / New tabs.
export const GlobalThreadList = ({ sort }: { sort: 'hot' | 'new' }) => {
  const [params] = useSearchParams()
  const page = readPage(params)
  const [threads, setThreads] = useState<ForumThread[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    getGlobalThreads({ sort, page, limit: PAGE_SIZE })
      .then(res => {
        if (cancelled) return
        setThreads(res.items)
        setTotal(res.pagination.totalItems)
      })
      .catch(() => {
        // keep empty; empty state shows
        if (!cancelled) setThreads([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [sort, page])

  useScrollRestoreOnBack(!loading)

  if (loading) {
    return (
      <div className="flex flex-col gap-3">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="h-20 animate-pulse rounded-lg bg-neutral-2" />
        ))}
      </div>
    )
  }

  if (threads.length === 0) {
    return (
      <p className="rounded-xl border border-neutral-3 bg-white px-4 py-10 text-center text-sm text-neutral-6">
        Chưa có bài viết nào.
      </p>
    )
  }

  return (
    <>
      <ThreadList>
        {threads.map(t => (
          <ThreadListItem key={t.id} thread={t} showPinned={false} showExcerpt />
        ))}
      </ThreadList>
      <ForumPagination total={total} pageSize={PAGE_SIZE} />
    </>
  )
}
