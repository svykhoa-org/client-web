import { Link } from 'react-router'

import { FacebookFilled, InstagramOutlined, YoutubeFilled } from '@ant-design/icons'
import { Mail, MapPin, Phone } from 'lucide-react'

import fallbackLogo from '@/assets/images/logo.png'
import { APP_VERSION, BRAND_NAME } from '@/constants/brand'
import { PRIMARY_NAV_ITEMS } from '@/constants/nav'
import RouteConfig from '@/constants/RouteConfig'
import { useSiteSettings } from '@/hooks/useSiteSettings'
import { resolveUrl } from '@/utils/resolveUrl'

// Sections of the site; "Trang chủ" is left out because the logo already goes home.
const EXPLORE_LINKS = PRIMARY_NAV_ITEMS.filter(item => item.path !== '/')

const INFO_LINKS = [
  { label: 'Bài viết', to: RouteConfig.ArticleListPage.path },
  { label: 'Văn bản pháp luật', to: RouteConfig.BulletinListPage.path },
  // No dedicated pages yet: these go to the home page for now.
  { label: 'Về chúng tôi', to: '/' },
  { label: 'Điều khoản sử dụng', to: '/' },
  { label: 'Chính sách bảo mật', to: '/' },
]

const linkClass = 'text-neutral-7 transition-colors hover:text-primary-7'

const ColumnTitle = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mb-3 text-sm font-medium text-neutral-10">{children}</h2>
)

const Footer = () => {
  const currentYear = new Date().getFullYear()
  const { settings } = useSiteSettings()
  const logoSrc = resolveUrl(settings.logoUrl) ?? fallbackLogo

  const socials = [
    { href: settings.facebookUrl, label: 'Facebook', icon: <FacebookFilled /> },
    { href: settings.youtubeUrl, label: 'YouTube', icon: <YoutubeFilled /> },
    { href: settings.instagramUrl, label: 'Instagram', icon: <InstagramOutlined /> },
  ].filter(s => !!s.href)

  const contacts = [
    settings.contactAddress && {
      icon: MapPin,
      text: settings.contactAddress,
    },
    settings.contactPhone && {
      icon: Phone,
      text: settings.contactPhone,
      href: `tel:${settings.contactPhone.replace(/[^\d+]/g, '')}`,
    },
    settings.contactEmail && {
      icon: Mail,
      text: settings.contactEmail,
      href: `mailto:${settings.contactEmail}`,
    },
  ].filter(Boolean) as { icon: typeof MapPin; text: string; href?: string }[]

  return (
    <footer className="border-t border-neutral-3 bg-white">
      {/* Same container as the header and page content, so the edges line up. */}
      <div className="container mx-auto px-4 pt-10 pb-6">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-[1.3fr_1fr_1fr_1.3fr] lg:gap-x-10">
          {/* Brand */}
          <div className="col-span-2 flex flex-col items-start gap-3 lg:col-span-1">
            <Link to="/" aria-label="Về trang chủ" className="rounded-lg">
              <img src={logoSrc} alt={BRAND_NAME} className="h-12 w-auto object-contain" />
            </Link>
            <p className="max-w-xs text-sm leading-6 text-neutral-7">
              {settings.tagline ??
                'Nền tảng học tập dành cho sinh viên y khoa, cung cấp khóa học chuyên ngành và tài liệu y học chất lượng cao.'}
            </p>
            {socials.length > 0 && (
              <div className="-ml-2 flex gap-1">
                {socials.map(s => (
                  <a
                    key={s.label}
                    href={s.href ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.label}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-base text-neutral-6 transition-colors hover:bg-neutral-2 hover:text-neutral-9"
                  >
                    {s.icon}
                  </a>
                ))}
              </div>
            )}
          </div>

          <nav aria-label="Khám phá">
            <ColumnTitle>Khám phá</ColumnTitle>
            <ul className="flex flex-col gap-2.5 text-sm">
              {EXPLORE_LINKS.map(item => (
                <li key={item.path}>
                  <Link to={item.path} className={linkClass}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Thông tin">
            <ColumnTitle>Thông tin</ColumnTitle>
            <ul className="flex flex-col gap-2.5 text-sm">
              {INFO_LINKS.map(item => (
                <li key={item.label}>
                  <Link to={item.to} className={linkClass}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {contacts.length > 0 && (
            <div className="col-span-2 lg:col-span-1">
              <ColumnTitle>Liên hệ</ColumnTitle>
              <ul className="flex flex-col gap-2.5 text-sm">
                {contacts.map(({ icon: Icon, text, href }) => (
                  <li key={text} className="flex items-start gap-2.5 text-neutral-7">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-neutral-6" strokeWidth={1.5} />
                    {href ? (
                      <a href={href} className="transition-colors hover:text-primary-7">
                        {text}
                      </a>
                    ) : (
                      <span>{text}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="mt-10 border-t border-neutral-3 pt-5">
          {/* The build version stays reachable for support (hover), without a line of its own. */}
          <p className="text-sm text-neutral-6" title={`Phiên bản ${APP_VERSION}`}>
            © {currentYear} {BRAND_NAME}. Tất cả quyền được bảo lưu.
          </p>
        </div>
      </div>
    </footer>
  )
}

export default Footer
