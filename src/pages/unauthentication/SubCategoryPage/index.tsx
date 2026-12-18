import { ForumBreadcrumb } from '@/components/forum/ForumBreadcrumb'
import { forumGroupPath } from '@/components/forum/forumGroupLink'
import { ForumComposer } from '@/components/forum/ForumComposer'
import { ForumPagination } from '@/components/forum/ForumPagination'
import { readPage } from '@/components/forum/readPage'
import { NewTopicButton } from '@/components/forum/NewTopicButton'
import { useStartNewTopic } from '@/components/forum/useStartNewTopic'
import { AsyncLoading } from '@/components/ui/AsyncLoading'
import { useAsyncState } from '@/hooks/useAsyncState'
import { useLayout } from '@/hooks/useLayout'
import { useScrollRestoreOnBack } from '@/hooks/useScrollRestoreOnBack'
import type { ForumPrefixTag, ForumSubCategory, ForumThread } from '@/models/Forum'
import { ThreadSortOption } from '@/models/Forum'
import type { ListResponseDataV2 } from '@/common/interface/ServiceResponse'
import {
  getPrefixTags,
  getSubCategoryById,
  getThreadsBySubCategory,
} from '@/services/forum/forumService'
import { Select } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { ThreadList } from './components/ThreadList'
import { ThreadListItem } from './components/ThreadListItem'

const SORT_OPTIONS = [
  { label: 'Mới nhất', value: ThreadSortOption.LastReply },
  { label: 'Ngày tạo', value: ThreadSortOption.CreatedAt },
]

const PAGE_SIZE = 20

export const SubCategoryPage = () => {
  const { id } = useParams<{ id: string }>()
  const { setLeftSidebar, setRightSidebar, setBanner } = useLayout()
  const startNewTopic = useStartNewTopic()

  // Sort, tag and page live in the URL so reload, sharing and Back keep them.
  const [searchParams, setSearchParams] = useSearchParams()
  const sort =
    searchParams.get('sort') === ThreadSortOption.CreatedAt
      ? ThreadSortOption.CreatedAt
      : ThreadSortOption.LastReply
  const prefixTagId = searchParams.get('tag') ?? undefined
  const page = readPage(searchParams)
  // Changing a filter starts from page 1 (drops `?page=`).
  const setFilter = (key: 'sort' | 'tag', value: string | undefined, fallback?: string) => {
    const next = new URLSearchParams(searchParams)
    if (value && value !== fallback) next.set(key, value)
    else next.delete(key)
    next.delete('page')
    setSearchParams(next)
  }
  const [prefixTags, setPrefixTags] = useState<ForumPrefixTag[]>([])
  const [subCategory, setSubCategory] = useState<ForumSubCategory | null>(null)
  const threadsState = useAsyncState<ListResponseDataV2<ForumThread>>()

  const load = useCallback(() => {
    if (!id) return
    void threadsState.execute(() =>
      getThreadsBySubCategory(id, { page, limit: PAGE_SIZE, sort, prefixTagId }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, page, prefixTagId, sort])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!id) return
    setSubCategory(null)
    void getSubCategoryById(id)
      .then(setSubCategory)
      .catch(() => setSubCategory(null))
  }, [id])

  useEffect(() => {
    void getPrefixTags()
      .then(setPrefixTags)
      .catch(() => setPrefixTags([]))
  }, [])

  useEffect(() => {
    if (!subCategory) return
    const prev = document.title
    document.title = subCategory.name
    return () => {
      document.title = prev
    }
  }, [subCategory])

  useEffect(() => {
    setLeftSidebar(null)
    setRightSidebar(null)
    setBanner(null)
    return () => {
      setBanner(null)
    }
  }, [setLeftSidebar, setRightSidebar, setBanner])

  const threads = threadsState.state.data?.items ?? []
  const totalItems = threadsState.state.data?.pagination.totalItems ?? 0
  // The server lists pinned threads first; show them as their own group.
  const pinned = threads.filter(thread => thread.isPinned)
  const rest = threads.filter(thread => !thread.isPinned)

  useScrollRestoreOnBack(!threadsState.state.loading && !!threadsState.state.data)

  return (
    <div className="bg-neutral-2 pb-8">
      <div className="container mx-auto px-4 pt-4">
        <ForumBreadcrumb
          className="mb-2"
          items={[
            ...(subCategory?.group
              ? [{ label: subCategory.group.name, to: forumGroupPath(subCategory.group.id) }]
              : []),
            { label: subCategory?.name ?? 'Danh mục' },
          ]}
        />

        <div className="mb-4 flex flex-col items-stretch gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-neutral-9">
              {subCategory?.name ?? 'Danh mục'}
            </h1>
            {subCategory?.description && (
              <p className="mt-1 text-sm text-neutral-6">{subCategory.description}</p>
            )}
            {subCategory && (
              <p className="mt-1 text-xs text-neutral-6 tabular-nums">
                {(subCategory.threadCount ?? 0).toLocaleString('vi-VN')} bài viết ·{' '}
                {(subCategory.messageCount ?? 0).toLocaleString('vi-VN')} bình luận
              </p>
            )}
          </div>

          {/* Phones: the two filters share a row, the button takes the next one. */}
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
            <Select
              value={sort}
              onChange={value => setFilter('sort', value, ThreadSortOption.LastReply)}
              options={SORT_OPTIONS}
              size="middle"
              aria-label="Sắp xếp bài viết"
              className="w-full min-w-0 sm:w-44"
            />

            <Select
              value={prefixTagId}
              onChange={value => setFilter('tag', value)}
              options={prefixTags.map(tag => ({ label: tag.name, value: tag.id }))}
              placeholder="Tất cả nhãn"
              allowClear
              showSearch
              optionFilterProp="label"
              size="middle"
              aria-label="Lọc theo nhãn"
              className="w-full min-w-0 sm:w-48"
            />

            <NewTopicButton subCategoryId={id} className="col-span-2 sm:col-span-1" />
          </div>
        </div>

        <AsyncLoading
          loading={threadsState.state.loading}
          type="skeleton"
          skeleton={{ rows: 8, title: true }}
        >
          {threadsState.state.error ? (
            <div className="rounded-xl border border-neutral-3 bg-white px-6 py-8 text-center">
              <p className="text-sm text-danger-6">{threadsState.state.error}</p>
              <button onClick={load} className="mt-3 text-sm text-primary-7 underline">
                Thử lại
              </button>
            </div>
          ) : (
            <>
              {pinned.length > 0 && (
                <div className="mb-4">
                  <ThreadList title="Đã ghim">
                    {pinned.map(thread => (
                      <ThreadListItem key={thread.id} thread={thread} showPinned={false} />
                    ))}
                  </ThreadList>
                </div>
              )}
              {rest.length > 0 && (
                <ThreadList title={pinned.length > 0 ? 'Chủ đề' : undefined}>
                  {rest.map(thread => (
                    <ThreadListItem key={thread.id} thread={thread} showPinned={false} />
                  ))}
                </ThreadList>
              )}
              {threads.length === 0 && !threadsState.state.loading && (
                <div className="rounded-xl border border-neutral-3 bg-white px-6 py-12 text-center">
                  <p className="text-sm font-medium text-neutral-8">
                    {prefixTagId
                      ? 'Không có bài viết nào với nhãn này'
                      : 'Chưa có bài viết nào trong danh mục này'}
                  </p>
                  {/* A filtered-out list offers the way back; an empty category
                      offers the first post. */}
                  {prefixTagId ? (
                    <button
                      type="button"
                      onClick={() => setFilter('tag', undefined)}
                      className="mt-4 rounded-lg border border-neutral-3 px-4 py-2 text-sm font-medium text-neutral-7 transition-colors hover:bg-neutral-1"
                    >
                      Bỏ lọc nhãn
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startNewTopic(id)}
                      className="mt-4 rounded-lg bg-primary-7 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-8"
                    >
                      Mở chủ đề đầu tiên
                    </button>
                  )}
                </div>
              )}

              <ForumPagination total={totalItems} pageSize={PAGE_SIZE} />
            </>
          )}
        </AsyncLoading>
      </div>
      <ForumComposer />
    </div>
  )
}
