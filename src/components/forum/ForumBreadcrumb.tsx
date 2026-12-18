import { HomeOutlined } from '@ant-design/icons'
import { Breadcrumb } from 'antd'
import { ArrowLeft, ChevronLeft } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import RouteConfig from '@/constants/RouteConfig'

export interface ForumCrumb {
  label: string
  to?: string
}

interface Props {
  /** Crumbs after "Diễn đàn"; the last one is the current page. */
  items?: ForumCrumb[]
  /** When set, shows a back button that returns to the previous in-app page
   *  (keeping its tab, page and scroll) or, on a direct visit, to this path. */
  backFallback?: string
  className?: string
}

const crumbTitle = ({ label, to }: ForumCrumb, isLast: boolean) =>
  to && !isLast ? (
    <Link to={to}>{label}</Link>
  ) : (
    <span className="line-clamp-1 max-w-[160px] align-bottom sm:max-w-[260px]">{label}</span>
  )

// One breadcrumb for every forum page, shaped like the article breadcrumb
// (ArticleDetailPage.tsx): home icon › section › … › current page.
export const ForumBreadcrumb = ({ items = [], backFallback, className = '' }: Props) => {
  const navigate = useNavigate()
  const location = useLocation()

  // 'default' is the key of the first entry React Router sees, i.e. the page
  // was opened directly (new tab, shared link) and there is no in-app page to
  // go back to.
  const goBack = () => {
    if (location.key !== 'default') navigate(-1)
    else if (backFallback) navigate(backFallback)
  }

  const crumbs: ForumCrumb[] = [{ label: 'Diễn đàn', to: RouteConfig.ForumPage.path }, ...items]
  // Phones show only the nearest linked level above this page: the full trail
  // wraps to four lines at 375px.
  const parent = crumbs
    .slice(0, -1)
    .reverse()
    .find(crumb => crumb.to)

  return (
    <div className={`flex items-center justify-between gap-3 ${className}`}>
      {parent?.to && (
        <Link
          to={parent.to}
          className="inline-flex min-w-0 items-center gap-1 text-sm text-neutral-6 transition-colors hover:text-neutral-9 sm:hidden"
        >
          <ChevronLeft className="h-4 w-4 shrink-0" />
          <span className="truncate">{parent.label}</span>
        </Link>
      )}
      <Breadcrumb
        className="hidden min-w-0 sm:block"
        items={[
          {
            title: (
              <Link to="/" aria-label="Trang chủ">
                <HomeOutlined />
              </Link>
            ),
          },
          ...crumbs.map((crumb, index) => ({
            title: crumbTitle(crumb, index === crumbs.length - 1),
          })),
        ]}
      />
      {backFallback && (
        <button
          type="button"
          onClick={goBack}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-sm text-neutral-6 transition-colors hover:bg-neutral-3 hover:text-neutral-9"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại
        </button>
      )}
    </div>
  )
}
