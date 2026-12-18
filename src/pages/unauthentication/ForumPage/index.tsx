import { AsyncLoading } from '@/components/ui/AsyncLoading'
import RouteConfig from '@/constants/RouteConfig'
import { useAsyncState } from '@/hooks/useAsyncState'
import { useAuth } from '@/hooks/useAuth'
import { useLayout } from '@/hooks/useLayout'
import type { ForumCategoryGroup } from '@/models/Forum'
import { getForumHomepage } from '@/services/forum/forumService'
import { Clock, FileText, Flame, LayoutGrid, Search } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useScrollRestoreOnBack } from '@/hooks/useScrollRestoreOnBack'
import { CategoryGroupSection } from './components/CategoryGroupSection'
import { ForumSidebar } from './components/ForumSidebar'
import { GlobalThreadList } from './components/GlobalThreadList'
import { MyThreadList } from './components/MyThreadList'
import { ForumComposer } from '@/components/forum/ForumComposer'
import { NewTopicButton } from '@/components/forum/NewTopicButton'

type ForumTab = 'categories' | 'hot' | 'new' | 'mine'

const TAB_KEYS: ForumTab[] = ['categories', 'hot', 'new', 'mine']
const readTab = (value: string | null): ForumTab =>
  TAB_KEYS.includes(value as ForumTab) ? (value as ForumTab) : 'categories'

const TABS: { key: ForumTab; label: string; icon: typeof Flame }[] = [
  { key: 'categories', label: 'Danh mục', icon: LayoutGrid },
  { key: 'hot', label: 'Nổi bật', icon: Flame },
  { key: 'new', label: 'Mới nhất', icon: Clock },
]

const MY_POSTS_TAB: { key: ForumTab; label: string; icon: typeof Flame } = {
  key: 'mine',
  label: 'Bài viết của tôi',
  icon: FileText,
}

const ForumHero = () => {
  const navigate = useNavigate()

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const query = String(new FormData(event.currentTarget).get('q') ?? '').trim()
    if (query.length < 2) return
    navigate(`${RouteConfig.ForumSearchPage.path}?q=${encodeURIComponent(query)}`)
  }

  // Compact page header: says what the forum is and offers forum-only search.
  // The site-wide search stays in the global header.
  return (
    <section className="border-b border-neutral-3 bg-white">
      <div className="container mx-auto flex flex-col gap-4 px-4 py-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-neutral-9">Diễn đàn nha khoa</h1>
          <p className="mt-1 text-sm text-neutral-6">
            Hỏi đáp ca lâm sàng và chia sẻ kinh nghiệm điều trị giữa nha sĩ và sinh viên Răng Hàm
            Mặt.
          </p>
        </div>

        <form
          onSubmit={handleSearch}
          role="search"
          className="flex w-full items-center gap-2 rounded-lg border border-neutral-3 bg-neutral-1 p-1 transition-colors focus-within:border-primary-5 focus-within:bg-white lg:max-w-md"
        >
          <Search className="ml-2 h-4 w-4 shrink-0 text-neutral-5" />
          <input
            name="q"
            minLength={2}
            maxLength={200}
            placeholder="Tìm trong diễn đàn"
            className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-sm text-neutral-9 outline-none placeholder:text-neutral-5"
            aria-label="Tìm trong diễn đàn"
          />
          <button
            type="submit"
            className="h-8 shrink-0 rounded-lg bg-primary-7 px-3 text-sm font-medium text-white transition-colors hover:bg-primary-8"
          >
            Tìm
          </button>
        </form>
      </div>
    </section>
  )
}

// Height of the global sticky header (it changes per breakpoint), so the forum
// toolbar can stick right below it.
const useStickyHeaderHeight = () => {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.sv-header')
    if (!header) return
    const update = () => setHeight(header.getBoundingClientRect().height)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(header)
    return () => observer.disconnect()
  }, [])
  return height
}

export const ForumPage = () => {
  const { isAuthenticated } = useAuth()
  const { setLeftSidebar, setRightSidebar, setBanner } = useLayout()
  const forumState = useAsyncState<ForumCategoryGroup[]>()
  // The tab lives in `?tab=` so reload, sharing and Back keep it.
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = readTab(searchParams.get('tab'))
  // Switching tab starts that list from page 1 (drops `?page=`).
  const setTab = (next: ForumTab, replace = false) =>
    setSearchParams(next === 'categories' ? {} : { tab: next }, { replace })
  const visibleTabs = isAuthenticated ? [...TABS, MY_POSTS_TAB] : TABS
  const headerHeight = useStickyHeaderHeight()

  useEffect(() => {
    void forumState.execute(() => getForumHomepage().then(data => data))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setBanner(<ForumHero />)
    setLeftSidebar(null)
    setRightSidebar(null)

    return () => {
      setBanner(null)
    }
  }, [setBanner, setLeftSidebar, setRightSidebar])

  useEffect(() => {
    if (!isAuthenticated && tab === 'mine') setTab('categories', true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, tab])

  useScrollRestoreOnBack(tab === 'categories' && !forumState.state.loading)

  return (
    <div className="bg-neutral-2 pb-8">
      <div className="container mx-auto px-4">
        {/* Toolbar sticks under the global header so tabs and "new topic" stay
            within reach on long lists. */}
        <div className="sticky z-30 -mx-4 mb-4 bg-neutral-2 px-4" style={{ top: headerHeight }}>
          <div className="flex items-center justify-between gap-2 border-b border-neutral-3">
            {/* Phones: the tab bar scrolls sideways instead of wrapping labels. */}
            <div className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {visibleTabs.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={tab === key}
                  onClick={() => setTab(key)}
                  className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors sm:px-4 ${
                    tab === key
                      ? 'border-primary-7 text-primary-7'
                      : 'border-transparent text-neutral-5 hover:text-neutral-8'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
            <div className="shrink-0 pb-1.5">
              <NewTopicButton />
            </div>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            {tab === 'categories' ? (
              <AsyncLoading
                loading={forumState.state.loading}
                type="skeleton"
                skeleton={{ rows: 6, title: true }}
              >
                {forumState.state.error ? (
                  <div className="rounded-lg border border-neutral-3 bg-white px-6 py-8 text-center">
                    <p className="text-sm text-danger-6">{forumState.state.error}</p>
                    <button
                      onClick={() => void forumState.execute(() => getForumHomepage())}
                      className="mt-3 text-sm text-primary-7 underline"
                    >
                      Thử lại
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    {(forumState.state.data ?? []).map(group => (
                      <CategoryGroupSection key={group.id} group={group} />
                    ))}
                  </div>
                )}
              </AsyncLoading>
            ) : tab === 'mine' ? (
              <MyThreadList />
            ) : (
              <GlobalThreadList sort={tab === 'hot' ? 'hot' : 'new'} />
            )}
          </div>

          {forumState.state.data && (
            <div className="hidden xl:block">
              <ForumSidebar groups={forumState.state.data} />
            </div>
          )}
        </div>
      </div>
      <ForumComposer />
    </div>
  )
}
