import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'

import {
  DownloadOutlined,
  FileTextOutlined,
  HistoryOutlined,
  IdcardOutlined,
  ReadOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  UserOutlined,
} from '@ant-design/icons'
import {
  Alert,
  Avatar,
  Button,
  Form,
  Input,
  Progress,
  Spin,
  Switch,
  Table,
  Tooltip,
  Upload,
  message,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'

import { useRequest } from '@/hooks'
import { useAuth } from '@/hooks/useAuth'
import { changePassword, updateProfile, uploadAvatar } from '@/services/auth/authService'
import { ApiError } from '@/services/httpClient'
import { getMyVerification } from '@/services/Verification'
import { useStickyHeaderHeight } from '@/hooks/useStickyHeaderHeight'
import { useAuthStore } from '@/stores/authStore'
import { httpClient } from '@/services/apiClient'
import { cn } from '@/lib/utils'
import { DocumentKind } from '@/models/Document'
import { UserRole } from '@/models/User'
import { FileSize } from '@/models/enum/FileSize'
import RouteConfig from '@/constants/RouteConfig'
import { RoutePath } from '@/routes'
import {
  getDocumentDownloadUrl,
  listMyDocuments,
  type PurchasedDocument,
} from '@/services/Document'
import { formatFileSize } from '@/utils/file/formatFileSize'
import { getPublicUrl } from '@/utils/getPublicUrl'
import { commonPasswordMessage, newPasswordRules } from '@/utils/authForm'
import { DoctorVerificationSection } from './DoctorVerificationSection'
import { EmptyState, StatusDot, TONE, VerifiedMark } from './ProfileStatus'
import type { Tone } from './ProfileStatus'
import { TwoFactorModal } from './TwoFactorModal'

import './ProfilePage.css'

// ─── Local Types ─────────────────────────────────────────────────────────────

type Tab = 'info' | 'medical' | 'courses' | 'certs' | 'docs' | 'orders' | 'settings'
type CourseFilter = 'active' | 'completed' | 'other'

interface Enrollment {
  id: string
  courseId: string
  status: 'active' | 'completed' | 'expired' | 'refunded'
  enrolledAt: string
  expireAt: string | null
  completedAt: string | null
  progress: number
  pricePaid: number
  courseSnapshot: {
    title: string
    price: number
    thumbnail: string | null
    instructorIds: string[]
  }
}

interface MyCertificate {
  id: string
  certificateCode: string
  courseId: string
  courseSnapshot: { title: string; price: number; thumbnail: string | null }
  issuedAt: string
  digitalUrl: string | null
  physicalStatus: 'none' | 'pending' | 'shipped' | 'delivered'
}

interface MyOrder {
  id: string
  orderCode: string
  productType: 'COURSE' | 'DOCUMENT'
  productName: string
  status: 'PENDING' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED'
  totalAmount: number
  paidAt: string | null
  createdAt: string
}

// ─── Inline Service Functions ─────────────────────────────────────────────────

const fetchMyEnrollments = async (): Promise<Enrollment[]> => {
  const res = await httpClient.get<Enrollment[]>('/enrollments/my')
  return (res.data as Enrollment[]) ?? []
}

const fetchMyCertificates = async (): Promise<MyCertificate[]> => {
  const res = await httpClient.get<MyCertificate[]>('/certificates/my')
  return Array.isArray(res.data) ? (res.data as MyCertificate[]) : []
}

const fetchMyOrders = async (): Promise<MyOrder[]> => {
  const res = await httpClient.get<{ items: MyOrder[] }>('/orders/my')
  return (res.data as { items: MyOrder[] })?.items ?? []
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatDateVN = (isoDate: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(isoDate))

const ROLE_LABEL: Record<UserRole, string> = {
  [UserRole.SuperAdmin]: 'Quản trị cấp cao',
  [UserRole.Admin]: 'Quản trị viên',
  [UserRole.Instructor]: 'Giảng viên',
  [UserRole.Mod]: 'Kiểm duyệt viên',
  [UserRole.User]: 'Thành viên',
}

const formatCurrency = (amount: number) => new Intl.NumberFormat('vi-VN').format(amount) + '₫'

// ─── Sidebar Config ───────────────────────────────────────────────────────────

interface NavItem {
  key: Tab
  label: string
  icon: React.ReactNode
  group: 'profile' | 'learn' | 'account'
}

const NAV_ITEMS: NavItem[] = [
  {
    key: 'info',
    label: 'Thông tin cá nhân',
    icon: <UserOutlined />,
    group: 'profile',
  },
  {
    key: 'medical',
    label: 'Thông tin hành nghề',
    icon: <IdcardOutlined />,
    group: 'profile',
  },
  {
    key: 'courses',
    label: 'Khoá học của tôi',
    icon: <ReadOutlined />,
    group: 'learn',
  },
  {
    key: 'certs',
    label: 'Chứng chỉ',
    icon: <SafetyCertificateOutlined />,
    group: 'learn',
  },
  {
    key: 'docs',
    label: 'Tài liệu đã mua',
    icon: <FileTextOutlined />,
    group: 'learn',
  },
  {
    key: 'orders',
    label: 'Lịch sử đơn hàng',
    icon: <HistoryOutlined />,
    group: 'account',
  },
  {
    key: 'settings',
    label: 'Cài đặt & bảo mật',
    icon: <SettingOutlined />,
    group: 'account',
  },
]

const GROUP_LABEL: Record<NavItem['group'], string> = {
  profile: 'Hồ sơ',
  learn: 'Học tập',
  account: 'Tài khoản',
}

// ─── Shared primitives ────────────────────────────────────────────────────────

/** Wrapper card — flat, consistent radius, light border */
const Section = ({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode
  className?: string
  onClick?: React.MouseEventHandler<HTMLDivElement>
}) => (
  <div
    className={cn('rounded-lg border border-neutral-3 bg-white p-6', className)}
    onClick={onClick}
  >
    {children}
  </div>
)

/** The one block header on this page: 16/500 title, 14 muted line 4px under it. */
const BlockHeader = ({ title, description }: { title: string; description?: React.ReactNode }) => (
  <div className="min-w-0">
    <h2 className="text-base font-medium text-neutral-10">{title}</h2>
    {description && <p className="mt-1 text-sm text-neutral-6">{description}</p>}
  </div>
)

/** Cover image that falls back to an icon when the file is missing or broken. */
const Thumb = ({
  src,
  icon,
  className,
}: {
  src: string | null | undefined
  icon: React.ReactNode
  className: string
}) => {
  const [failed, setFailed] = useState(false)
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-2 text-lg text-neutral-6',
        className,
      )}
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        icon
      )}
    </div>
  )
}

/** Definition row: fixed label column on the left, value on the right.
 *  Shares its grid with the edit form so view and edit modes line up. */
const DefRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-1 gap-1 border-b border-neutral-2 py-2 last:border-0 sm:grid-cols-[160px_1fr] sm:gap-4">
    <span className="text-sm text-neutral-7 sm:leading-8">{label}</span>
    <div className="min-w-0 px-3 text-sm text-neutral-10 sm:leading-8">{children}</div>
  </div>
)

/** Editable counterpart of DefRow: same grid, label column hosts a form control */
const FieldRow = ({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) => (
  <div className="grid grid-cols-1 gap-1 border-b border-neutral-2 py-2 last:border-0 sm:grid-cols-[160px_1fr] sm:gap-4">
    <label className="text-sm text-neutral-7 sm:leading-8">
      {label}
      {hint && <span className="block text-xs text-neutral-6">{hint}</span>}
    </label>
    <div className="min-w-0">{children}</div>
  </div>
)

// ─── Component ────────────────────────────────────────────────────────────────

const ProfilePage: React.FC = () => {
  const { user } = useAuth()
  const setUser = useAuthStore(s => s.setUser)
  const [isSavingProfile, setIsSavingProfile] = useState(false)
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  // The tab lives only in `?tab=`, so links from the header account menu switch
  // tabs while /profile is already open. Unknown values fall back to 'info'.
  const tabParam = searchParams.get('tab')
  const activeTab: Tab = NAV_ITEMS.some(n => n.key === tabParam) ? (tabParam as Tab) : 'info'

  const [form] = Form.useForm()
  const [passwordForm] = Form.useForm()
  const [isEditing, setIsEditing] = useState(false)
  const watchedName = Form.useWatch('name', form) as string | undefined
  const watchedHeadline = Form.useWatch('headline', form) as string | undefined
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false)
  const [downloadingDocumentId, setDownloadingDocumentId] = useState<string | null>(null)
  const [twoFactorModal, setTwoFactorModal] = useState<'enable' | 'disable' | null>(null)
  // Staff also sign in to the admin app, which has no second step yet: turning 2FA on would lock
  // them out of it.
  const canUseTwoFactor = !user?.role || user.role === UserRole.User
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  // null = pick the first group that has courses
  const [courseFilter, setCourseFilter] = useState<CourseFilter | null>(null)
  // Accounts created through Google sign-in have no password to change; the server
  // only tells us when one tries, so the form gives way to a reset link then.
  const [hasNoPassword, setHasNoPassword] = useState(false)
  const logout = useAuthStore(s => s.logout)
  const headerHeight = useStickyHeaderHeight()
  const mobileTabsRef = useRef<HTMLDivElement>(null)

  // Same query key as DoctorVerificationSection, so both share one request.
  const { data: verification } = useQuery({
    queryKey: ['verification', 'me'],
    queryFn: getMyVerification,
  })
  const isVerified = verification?.status === 'verified'

  const {
    data: purchasedDocuments,
    isLoading: isLoadingPurchasedDocuments,
    execute: fetchPurchasedDocuments,
  } = useRequest(listMyDocuments)

  const {
    data: enrollments,
    isLoading: isLoadingEnrollments,
    execute: executeEnrollments,
  } = useRequest(fetchMyEnrollments)

  const {
    data: certificates,
    isLoading: isLoadingCertificates,
    execute: executeCertificates,
  } = useRequest(fetchMyCertificates)

  const {
    data: orders,
    isLoading: isLoadingOrders,
    execute: executeOrders,
  } = useRequest(fetchMyOrders)

  useEffect(() => {
    void fetchPurchasedDocuments()
  }, [fetchPurchasedDocuments])
  useEffect(() => {
    if (activeTab === 'courses') void executeEnrollments()
  }, [activeTab, executeEnrollments])
  useEffect(() => {
    if (activeTab === 'certs') void executeCertificates()
  }, [activeTab, executeCertificates])
  useEffect(() => {
    if (activeTab === 'orders') void executeOrders()
  }, [activeTab, executeOrders])

  useEffect(() => {
    if (!user) return
    form.setFieldsValue({
      name: user.fullName,
      headline: user.headline || '',
      bio: user.bio || '',
    })
  }, [user, form])

  useEffect(() => {
    mobileTabsRef.current
      ?.querySelector<HTMLElement>('[data-active]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeTab])

  const handleTabChange = (tab: Tab) => {
    setSearchParams({ tab })
  }

  const handleChangePassword = async (values: { currentPassword: string; newPassword: string }) => {
    setIsChangingPassword(true)
    try {
      await changePassword({ oldPassword: values.currentPassword, newPassword: values.newPassword })
      // The server signs the account out of every session, this one included, so
      // sign in again now rather than being dropped at the next token refresh.
      void message.success('Đã đổi mật khẩu. Vui lòng đăng nhập lại bằng mật khẩu mới.')
      logout()
      const back = `${RouteConfig.ProfilePage.path}?tab=settings`
      navigate(`${RouteConfig.LoginPage.path}?redirect=${encodeURIComponent(back)}`, {
        replace: true,
      })
    } catch (error) {
      const serverMessage = error instanceof ApiError ? error.message : ''
      if (serverMessage === 'Old password does not match') {
        passwordForm.setFields([
          { name: 'currentPassword', errors: ['Mật khẩu hiện tại không đúng'] },
        ])
      } else if (serverMessage === 'User does not have a password set') {
        setHasNoPassword(true)
      } else if (commonPasswordMessage(error)) {
        passwordForm.setFields([
          { name: 'newPassword', errors: [commonPasswordMessage(error) as string] },
        ])
      } else {
        void message.error('Không thể đổi mật khẩu. Vui lòng thử lại.')
      }
    } finally {
      setIsChangingPassword(false)
    }
  }

  // Uploads as soon as a photo is picked: the avatar is not part of the
  // edit form, so "Huỷ" there never has to undo it.
  const handleAvatarFile = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      void message.error('Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      void message.error('Ảnh phải nhỏ hơn 2MB')
      return
    }
    setIsUploadingAvatar(true)
    try {
      const response = await uploadAvatar(file)
      if (user) setUser({ ...user, ...response.data })
      void message.success('Đã cập nhật ảnh đại diện')
    } catch (error) {
      const tooLarge = error instanceof ApiError && error.statusCode === 413
      void message.error(
        tooLarge
          ? 'Ảnh phải nhỏ hơn 2MB'
          : error instanceof ApiError
            ? error.message
            : 'Không thể tải ảnh lên. Vui lòng thử lại.',
      )
    } finally {
      setIsUploadingAvatar(false)
    }
  }

  const handleDownloadDocument = async (documentId: string) => {
    try {
      setDownloadingDocumentId(documentId)
      const response = await getDocumentDownloadUrl({ documentId })
      if (!response.downloadUrl) {
        message.warning('Không nhận được đường dẫn tải xuống.')
        return
      }
      window.open(response.downloadUrl, '_blank', 'noopener,noreferrer')
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không thể tải xuống tài liệu.')
    } finally {
      setDownloadingDocumentId(null)
    }
  }

  // ─── Tab: Thông tin cá nhân ──────────────────────────────────────────────

  const renderTabInfo = () => {
    // One layout for both modes — only the input border toggles, so nothing reflows.
    const readOnly = !isEditing
    const variant = readOnly ? 'borderless' : 'outlined'
    // While editing, the identity block reads the form, so it shows the public page
    // as it will look once saved.
    const name = (isEditing ? watchedName : user?.fullName) || 'Chưa có tên'
    const headline = isEditing ? watchedHeadline : user?.headline
    return (
      <div className="space-y-4">
        <Section className="p-0">
          <div className="flex items-start justify-between gap-4 px-6 pt-6">
            <BlockHeader
              title="Hồ sơ công khai"
              description={
                <>
                  Hiện ở{' '}
                  {user?.id ? (
                    <Link
                      to={RouteConfig.PublicProfilePage.getPath(user.id)}
                      className="text-primary-7 transition-colors hover:text-primary-8"
                    >
                      trang hồ sơ của bạn
                    </Link>
                  ) : (
                    'trang hồ sơ của bạn'
                  )}
                </>
              }
            />
            {!isEditing && (
              <Button onClick={() => setIsEditing(true)} className="shrink-0 rounded-lg">
                Chỉnh sửa
              </Button>
            )}
          </div>

          {/* Identity: the block /u/:id opens with. The only avatar on the page
              besides the header's, and where it is changed. */}
          <div className="mx-6 mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-neutral-2 pb-5">
            <Avatar
              size={64}
              icon={<UserOutlined />}
              src={user?.avatar ?? undefined}
              className="bg-primary-9 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-medium text-neutral-10">{name}</p>
              <p className={cn('truncate text-sm', headline ? 'text-neutral-7' : 'text-neutral-6')}>
                {headline || 'Chưa có chức danh'}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3">
                {isVerified && <VerifiedMark />}
                <span className="text-xs text-neutral-6">
                  {user?.role === UserRole.Instructor ? 'Giảng viên' : 'Thành viên'}
                </span>
              </div>
            </div>
            {/* Shown while editing, so the card has one button at a time. The
                photo still saves on its own, the moment it is picked. */}
            {isEditing && (
              <div className="flex basis-full flex-col gap-1 sm:basis-auto sm:items-end">
                <Upload
                  accept="image/jpeg,image/png,image/webp"
                  showUploadList={false}
                  beforeUpload={file => {
                    void handleAvatarFile(file)
                    return false
                  }}
                >
                  <Button loading={isUploadingAvatar} className="rounded-lg">
                    {user?.avatar ? 'Đổi ảnh' : 'Tải ảnh lên'}
                  </Button>
                </Upload>
                <span className="text-xs text-neutral-6">JPG, PNG, WebP · tối đa 2MB</span>
              </div>
            )}
          </div>

          <div className="px-6 pt-2 pb-6">
            <Form
              form={form}
              layout="vertical"
              onFinish={async (values: { name: string; headline?: string; bio?: string }) => {
                setIsSavingProfile(true)
                try {
                  const response = await updateProfile({
                    fullName: values.name,
                    headline: values.headline ?? null,
                    bio: values.bio ?? null,
                  })
                  if (user) setUser({ ...user, ...response.data })
                  message.success('Đã cập nhật thông tin của bạn')
                  setIsEditing(false)
                } catch (error) {
                  message.error(
                    error instanceof Error ? error.message : 'Không thể cập nhật thông tin.',
                  )
                } finally {
                  setIsSavingProfile(false)
                }
              }}
            >
              <FieldRow label="Họ và tên">
                <Form.Item
                  name="name"
                  className="!mb-0"
                  rules={[{ required: true, message: 'Vui lòng nhập họ tên' }]}
                >
                  <Input
                    variant={variant}
                    readOnly={readOnly}
                    className="rounded-lg placeholder:!text-neutral-6"
                    placeholder="Chưa cập nhật"
                  />
                </Form.Item>
              </FieldRow>

              <FieldRow label="Chức danh">
                <Form.Item name="headline" className="!mb-0">
                  <Input
                    variant={variant}
                    readOnly={readOnly}
                    className="rounded-lg placeholder:!text-neutral-6"
                    maxLength={150}
                    placeholder={isEditing ? 'VD: BS CKII Răng Hàm Mặt' : 'Chưa cập nhật'}
                  />
                </Form.Item>
              </FieldRow>

              <FieldRow label="Giới thiệu">
                <Form.Item name="bio" className="!mb-0">
                  <Input.TextArea
                    variant={variant}
                    readOnly={readOnly}
                    autoSize={{ minRows: isEditing ? 3 : 1, maxRows: 8 }}
                    className="rounded-lg placeholder:!text-neutral-6"
                    showCount={isEditing}
                    maxLength={1000}
                    placeholder={isEditing ? 'Vài dòng về chuyên môn của bạn' : 'Chưa cập nhật'}
                  />
                </Form.Item>
              </FieldRow>

              {isEditing && (
                <div className="mt-6 flex justify-end gap-2">
                  <Button
                    onClick={() => {
                      // Drop unsaved edits so the identity block and the next edit start from saved values.
                      form.setFieldsValue({
                        name: user?.fullName,
                        headline: user?.headline || '',
                        bio: user?.bio || '',
                      })
                      setIsEditing(false)
                    }}
                    className="rounded-lg"
                  >
                    Huỷ
                  </Button>
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={isSavingProfile}
                    className="rounded-lg"
                  >
                    Lưu thay đổi
                  </Button>
                </div>
              )}
            </Form>
          </div>
        </Section>

        <Section>
          <BlockHeader title="Tài khoản" description="Chỉ bạn nhìn thấy" />
          <div className="mt-2">
            <DefRow label="Email">
              <span className="break-all">{user?.email}</span>
            </DefRow>
            <DefRow label="Ngày tham gia">
              <span className="tabular-nums">
                {user?.createdAt ? formatDateVN(user.createdAt) : '—'}
              </span>
            </DefRow>
            <DefRow label="Vai trò">{ROLE_LABEL[user?.role ?? UserRole.User]}</DefRow>
          </div>
        </Section>
      </div>
    )
  }

  // ─── Tab: Thông tin hành nghề ────────────────────────────────────────────

  const renderTabMedical = () => <DoctorVerificationSection />

  // ─── Tab: Khoá học ───────────────────────────────────────────────────────

  const renderTabCourses = () => {
    const statusConfig: Record<Enrollment['status'], { tone: Tone; label: string }> = {
      active: { tone: 'primary', label: 'Đang học' },
      completed: { tone: 'success', label: 'Hoàn thành' },
      expired: { tone: 'danger', label: 'Hết hạn' },
      refunded: { tone: 'neutral', label: 'Đã hoàn tiền' },
    }

    if (isLoadingEnrollments)
      return (
        <div className="flex justify-center py-16">
          <Spin />
        </div>
      )

    if (!enrollments?.length) {
      return (
        <Section className="p-0">
          <EmptyState
            title="Bạn chưa đăng ký khoá học nào"
            action={
              <Button
                type="primary"
                className="rounded-lg"
                onClick={() => navigate(RouteConfig.CoursePage.path)}
              >
                Xem khoá học
              </Button>
            }
          />
        </Section>
      )
    }

    // Expired and refunded enrolments are history, not learning: they sit under "Khác".
    const bucketOf = (e: Enrollment): CourseFilter =>
      e.status === 'active' ? 'active' : e.status === 'completed' ? 'completed' : 'other'
    const filters: { key: CourseFilter; label: string; count: number }[] = [
      { key: 'active', label: 'Đang học', count: 0 },
      { key: 'completed', label: 'Hoàn thành', count: 0 },
      { key: 'other', label: 'Khác', count: 0 },
    ]
    enrollments.forEach(e => filters.find(f => f.key === bucketOf(e))!.count++)
    const current = courseFilter ?? filters.find(f => f.count > 0)!.key
    const visible = enrollments.filter(e => bucketOf(e) === current)

    return (
      <div className="space-y-4">
        <div role="tablist" aria-label="Lọc khoá học" className="flex flex-wrap gap-2">
          {filters.map(f => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={current === f.key}
              onClick={() => setCourseFilter(f.key)}
              className={cn(
                'flex h-8 items-center gap-2 rounded-lg border px-2 text-sm transition-colors sm:px-3',
                current === f.key
                  ? 'border-primary-3 bg-primary-1 font-medium text-primary-9'
                  : 'border-neutral-3 bg-white text-neutral-7 hover:text-neutral-10',
              )}
            >
              {f.label}
              <span className="tabular-nums text-neutral-6">{f.count}</span>
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <Section className="p-0">
            <EmptyState title="Không có khoá học nào ở mục này" />
          </Section>
        ) : (
          <Section className="divide-y divide-neutral-2 overflow-hidden p-0">
            {visible.map(enrollment => {
              const cfg = statusConfig[enrollment.status]
              const isOpenable = enrollment.status === 'active' || enrollment.status === 'completed'
              const body = (
                <>
                  <Thumb
                    src={enrollment.courseSnapshot.thumbnail}
                    icon={<ReadOutlined />}
                    className="h-10 w-16 sm:h-14 sm:w-24"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium text-neutral-10">
                      {enrollment.courseSnapshot.title}
                    </p>
                    {/* The filter already names active/completed; only history rows say why. */}
                    {isOpenable ? (
                      <div className="mt-2 flex max-w-xs items-center gap-3">
                        <Progress
                          percent={enrollment.progress}
                          size={['100%', 4]}
                          showInfo={false}
                          strokeColor={TONE[cfg.tone].stroke}
                          className="!mb-0 flex-1 [&_.ant-progress-bg]:!rounded-sm [&_.ant-progress-inner]:!rounded-sm"
                        />
                        <span className="w-8 shrink-0 text-right text-xs tabular-nums text-neutral-6">
                          {enrollment.progress}%
                        </span>
                      </div>
                    ) : (
                      <div className="mt-1">
                        <StatusDot tone={cfg.tone} label={cfg.label} />
                      </div>
                    )}
                  </div>
                  {isOpenable && (
                    <span className="hidden shrink-0 text-sm text-neutral-7 sm:inline">
                      {enrollment.status === 'completed'
                        ? 'Xem lại'
                        : enrollment.progress > 0
                          ? 'Tiếp tục học'
                          : 'Bắt đầu học'}
                    </span>
                  )}
                  {isOpenable && <RightOutlined className="shrink-0 text-xs text-neutral-6" />}
                </>
              )
              // Phones get 16px sides so the title keeps room next to the thumbnail.
              const rowClass = 'flex items-center gap-3 px-4 py-4 sm:gap-4 sm:px-6'
              // The whole row is the link: one target per course instead of a
              // button repeated down the list.
              return isOpenable ? (
                <Link
                  key={enrollment.id}
                  to={`${RouteConfig.CourseDetailPage.path.replace(':id', enrollment.courseId)}?learn=1`}
                  className={cn(rowClass, 'group transition-colors hover:bg-neutral-1')}
                >
                  {body}
                </Link>
              ) : (
                <div key={enrollment.id} className={rowClass}>
                  {body}
                </div>
              )
            })}
          </Section>
        )}
      </div>
    )
  }

  // ─── Tab: Chứng chỉ ─────────────────────────────────────────────────────

  const renderTabCerts = () => {
    // No paper copy requested ('none') is the normal case and shows nothing.
    const physicalConfig: Partial<
      Record<MyCertificate['physicalStatus'], { tone: Tone; label: string }>
    > = {
      pending: { tone: 'warning', label: 'Bản giấy đang xử lý' },
      shipped: { tone: 'primary', label: 'Bản giấy đang giao' },
      delivered: { tone: 'success', label: 'Đã nhận bản giấy' },
    }

    if (isLoadingCertificates)
      return (
        <div className="flex justify-center py-16">
          <Spin />
        </div>
      )

    if (!certificates?.length) {
      return (
        <Section className="p-0">
          <EmptyState
            title="Bạn chưa có chứng chỉ"
            hint="Chứng chỉ được cấp khi bạn hoàn thành một khoá học"
            action={
              <Button className="rounded-lg" onClick={() => handleTabChange('courses')}>
                Xem khoá học của tôi
              </Button>
            }
          />
        </Section>
      )
    }

    return (
      <Section className="divide-y divide-neutral-2 overflow-hidden p-0">
        {certificates.map(cert => {
          const phys = physicalConfig[cert.physicalStatus]
          return (
            <div key={cert.id} className="flex items-center gap-4 px-6 py-4">
              <div className="bg-primary-1 text-primary-7 flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-xl">
                <SafetyCertificateOutlined />
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-medium text-neutral-10">
                  {cert.courseSnapshot.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-6">
                  <span className="font-mono">{cert.certificateCode}</span>
                  <span className="tabular-nums">Cấp ngày {formatDateVN(cert.issuedAt)}</span>
                  {phys && <StatusDot tone={phys.tone} label={phys.label} />}
                </div>
              </div>
              {cert.digitalUrl && (
                <Tooltip title="Tải PDF">
                  <Button
                    type="text"
                    icon={<DownloadOutlined />}
                    aria-label="Tải PDF"
                    className="shrink-0 rounded-lg !text-neutral-7"
                    onClick={() => window.open(cert.digitalUrl!, '_blank', 'noopener,noreferrer')}
                  />
                </Tooltip>
              )}
            </div>
          )
        })}
      </Section>
    )
  }

  // ─── Tab: Tài liệu đã mua ────────────────────────────────────────────────

  const renderDocumentRow = (item: PurchasedDocument) => {
    const document = item.document
    const isVideo = document.kind === DocumentKind.VIDEO
    const meta = isVideo
      ? `Video${document.durationMinutes ? ` · ${document.durationMinutes} phút` : ''}`
      : document.fileSize
        ? `PDF · ${formatFileSize({ bytes: document.fileSize, toUnit: FileSize.MB })}`
        : 'PDF'
    return (
      <div
        key={item.licenseId}
        className="flex items-center gap-2 pr-4 transition-colors hover:bg-neutral-1"
      >
        {/* The row opens the reader; download is the one extra action. */}
        <Link
          to={RoutePath.DocumentDetailPage.getPath(document.id)}
          className="flex min-w-0 flex-1 items-center gap-4 py-4 pl-6"
        >
          <Thumb
            src={getPublicUrl(document.thumbnail)}
            icon={<FileTextOutlined />}
            className="h-12 w-12"
          />
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-sm font-medium text-neutral-10">{document.title}</p>
            <p className="mt-1 text-xs tabular-nums text-neutral-6">
              {meta} · Mua ngày {formatDateVN(item.purchasedAt)}
            </p>
          </div>
        </Link>
        {/* Video documents are watch-only: no watermarked-PDF download exists. */}
        <div className="flex w-8 shrink-0 justify-center">
          {!isVideo && (
            <Tooltip title="Tải xuống">
              <Button
                type="text"
                icon={<DownloadOutlined />}
                aria-label="Tải xuống"
                className="rounded-lg !text-neutral-7"
                onClick={() => void handleDownloadDocument(document.id)}
                loading={downloadingDocumentId === document.id}
              />
            </Tooltip>
          )}
        </div>
        <Link
          to={RoutePath.DocumentDetailPage.getPath(document.id)}
          aria-hidden
          tabIndex={-1}
          className="flex w-4 shrink-0 justify-center"
        >
          <RightOutlined className="text-xs text-neutral-6" />
        </Link>
      </div>
    )
  }

  const renderTabDocs = () => {
    if (isLoadingPurchasedDocuments)
      return (
        <div className="flex justify-center py-16">
          <Spin />
        </div>
      )
    if (!purchasedDocuments?.length) {
      return (
        <Section className="p-0">
          <EmptyState
            title="Bạn chưa mua tài liệu nào"
            action={
              <Button
                type="primary"
                className="rounded-lg"
                onClick={() => navigate(RoutePath.DocumentListPage.path)}
              >
                Vào Tàng kinh các
              </Button>
            }
          />
        </Section>
      )
    }
    return (
      <div className="space-y-3">
        <p className="text-sm tabular-nums text-neutral-7">{purchasedDocuments.length} tài liệu</p>
        <Section className="divide-y divide-neutral-2 overflow-hidden p-0">
          {purchasedDocuments.map(renderDocumentRow)}
        </Section>
      </div>
    )
  }

  // ─── Tab: Lịch sử đơn hàng ───────────────────────────────────────────────

  const renderTabOrders = () => {
    const statusConfig: Record<MyOrder['status'], { tone: Tone; label: string }> = {
      COMPLETED: { tone: 'success', label: 'Hoàn thành' },
      PENDING: { tone: 'warning', label: 'Chờ thanh toán' },
      CANCELLED: { tone: 'neutral', label: 'Đã huỷ' },
      REFUNDED: { tone: 'neutral', label: 'Đã hoàn tiền' },
    }
    const formatAmount = (amount: number) => (amount === 0 ? 'Miễn phí' : formatCurrency(amount))
    const typeLabel = (type: MyOrder['productType']) =>
      type === 'COURSE' ? 'Khoá học' : 'Tài liệu'

    const columns: ColumnsType<MyOrder> = [
      {
        title: 'Sản phẩm',
        dataIndex: 'productName',
        render: (name: string, order) => (
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm text-neutral-10">{name}</p>
            <p className="text-xs text-neutral-6">
              {typeLabel(order.productType)} · <span className="font-mono">{order.orderCode}</span>
            </p>
          </div>
        ),
      },
      {
        title: 'Ngày mua',
        dataIndex: 'createdAt',
        render: (date: string) => (
          <span className="text-sm tabular-nums text-neutral-7">{formatDateVN(date)}</span>
        ),
      },
      {
        title: 'Số tiền',
        dataIndex: 'totalAmount',
        align: 'right',
        render: (amount: number) => (
          <span className="text-sm tabular-nums text-neutral-10">{formatAmount(amount)}</span>
        ),
      },
      {
        title: 'Trạng thái',
        dataIndex: 'status',
        render: (status: MyOrder['status']) => <StatusDot {...statusConfig[status]} />,
      },
    ]

    if (isLoadingOrders)
      return (
        <div className="flex justify-center py-16">
          <Spin />
        </div>
      )

    if (!orders?.length) {
      return (
        <Section className="p-0">
          <EmptyState
            title="Bạn chưa có đơn hàng nào"
            hint="Khoá học và tài liệu bạn mua sẽ hiện ở đây"
          />
        </Section>
      )
    }

    const totalSpent = orders
      .filter(o => o.status === 'COMPLETED')
      .reduce((sum, o) => sum + o.totalAmount, 0)

    return (
      <div className="space-y-3">
        <p className="text-sm tabular-nums text-neutral-7">
          {orders.length} đơn · Đã chi {formatCurrency(totalSpent)}
        </p>

        {/* Tablets and up: a table */}
        <Section className="hidden overflow-hidden p-0 sm:block [&_.ant-pagination-item-active]:!font-medium [&_.ant-table-thead_th]:!font-medium [&_.ant-table-thead_th]:!text-neutral-7 [&_.ant-table-thead_th::before]:!hidden [&_.ant-table]:!rounded-none [&_.ant-table-container]:!rounded-none [&_.ant-table-thead_th]:!rounded-none [&_table]:!rounded-none">
          <Table<MyOrder>
            columns={columns}
            dataSource={orders}
            rowKey="id"
            pagination={{ pageSize: 10, size: 'small', hideOnSinglePage: true }}
          />
        </Section>

        {/* Phones: one row per order, no sideways scrolling */}
        <Section className="divide-y divide-neutral-2 p-0 sm:hidden">
          {orders.map(order => (
            <div key={order.id} className="px-4 py-4">
              <div className="flex items-start justify-between gap-3">
                <p className="line-clamp-2 min-w-0 text-sm text-neutral-10">{order.productName}</p>
                <span className="shrink-0 text-sm tabular-nums text-neutral-10">
                  {formatAmount(order.totalAmount)}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-3">
                <span className="text-xs tabular-nums text-neutral-6">
                  {typeLabel(order.productType)} · {formatDateVN(order.createdAt)}
                </span>
                <StatusDot {...statusConfig[order.status]} />
              </div>
              {/* Own line so the full code stays readable, e.g. to quote it to support. */}
              <p className="mt-1 font-mono text-xs break-all text-neutral-6">{order.orderCode}</p>
            </div>
          ))}
        </Section>
      </div>
    )
  }

  // ─── Tab: Cài đặt & Bảo mật ─────────────────────────────────────────────

  const renderTabSettings = () => (
    <div className="space-y-4">
      <Section>
        <BlockHeader
          title="Đổi mật khẩu"
          description="Sau khi đổi, mọi thiết bị đều bị đăng xuất và cần đăng nhập lại"
        />
        <div className="mt-5">
          {hasNoPassword ? (
            <Alert
              type="info"
              showIcon
              className="max-w-md rounded-lg"
              message="Tài khoản chưa có mật khẩu"
              description={
                <>
                  Bạn đăng nhập bằng Google nên tài khoản chưa có mật khẩu. Đặt mật khẩu qua{' '}
                  <Link
                    to={RouteConfig.ForgotPasswordPage.path}
                    className="font-medium text-primary-7 hover:text-primary-8"
                  >
                    Quên mật khẩu
                  </Link>{' '}
                  bằng email của bạn.
                </>
              }
            />
          ) : (
            <Form
              form={passwordForm}
              layout="vertical"
              onFinish={handleChangePassword}
              requiredMark={false}
              className="max-w-md [&_.ant-form-item-label>label]:!text-neutral-7"
            >
              <Form.Item
                name="currentPassword"
                label="Mật khẩu hiện tại"
                rules={[{ required: true, message: 'Vui lòng nhập mật khẩu hiện tại' }]}
              >
                <Input.Password className="rounded-lg" />
              </Form.Item>

              <Form.Item
                name="newPassword"
                label="Mật khẩu mới"
                rules={[
                  { required: true, message: 'Vui lòng nhập mật khẩu mới' },
                  ...newPasswordRules,
                ]}
              >
                <Input.Password className="rounded-lg" />
              </Form.Item>

              <Form.Item
                name="confirmPassword"
                label="Xác nhận mật khẩu mới"
                dependencies={['newPassword']}
                rules={[
                  { required: true, message: 'Vui lòng xác nhận mật khẩu' },
                  ({ getFieldValue }) => ({
                    validator(_, value) {
                      if (!value || getFieldValue('newPassword') === value) return Promise.resolve()
                      return Promise.reject(new Error('Mật khẩu xác nhận không khớp'))
                    },
                  }),
                ]}
              >
                <Input.Password className="rounded-lg" />
              </Form.Item>

              <Form.Item className="!mb-0">
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={isChangingPassword}
                  className="rounded-lg"
                >
                  Đổi mật khẩu
                </Button>
              </Form.Item>
            </Form>
          )}
        </div>
      </Section>

      {canUseTwoFactor && (
        <Section>
          <div className="flex items-start justify-between gap-4">
            <BlockHeader
              title="Xác thực 2 bước"
              description={
                user?.isTwoFactorEnabled
                  ? 'Đang bật: mỗi lần đăng nhập cần thêm mã từ ứng dụng xác thực'
                  : 'Đang tắt: bật để mỗi lần đăng nhập cần thêm mã từ ứng dụng xác thực'
              }
            />
            <Switch
              checked={!!user?.isTwoFactorEnabled}
              onChange={checked => setTwoFactorModal(checked ? 'enable' : 'disable')}
            />
          </div>
        </Section>
      )}

      <TwoFactorModal
        mode={twoFactorModal}
        onClose={() => setTwoFactorModal(null)}
        onChanged={enabled => {
          if (user) setUser({ ...user, isTwoFactorEnabled: enabled })
          void message.success(enabled ? 'Đã bật xác thực 2 bước' : 'Đã tắt xác thực 2 bước')
        }}
      />
    </div>
  )

  // ─── Render ──────────────────────────────────────────────────────────────

  const tabContentMap: Record<Tab, () => React.ReactNode> = {
    info: renderTabInfo,
    medical: renderTabMedical,
    courses: renderTabCourses,
    certs: renderTabCerts,
    docs: renderTabDocs,
    orders: renderTabOrders,
    settings: renderTabSettings,
  }

  const activeItem = NAV_ITEMS.find(n => n.key === activeTab)
  const groups = ['profile', 'learn', 'account'] as const

  const renderNavButton = (item: NavItem) => {
    const isActive = activeTab === item.key
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => handleTabChange(item.key)}
        aria-current={isActive ? 'page' : undefined}
        className={cn(
          'flex h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors',
          isActive
            ? 'bg-primary-1 text-primary-9 font-medium'
            : 'text-neutral-7 hover:bg-neutral-2 hover:text-neutral-10',
        )}
      >
        <span className={cn('text-base', isActive ? 'text-primary-7' : 'text-neutral-6')}>
          {item.icon}
        </span>
        {item.label}
      </button>
    )
  }

  return (
    <div className="bg-page min-h-screen">
      <div className="container mx-auto px-4 pb-10 lg:flex lg:gap-8 lg:pt-8">
        {/* Sidebar (desktop): who this is, then every section of the account */}
        <aside className="hidden lg:block lg:w-64 lg:shrink-0">
          <div
            className="sticky overflow-hidden rounded-lg border border-neutral-3 bg-white"
            style={{ top: headerHeight + 24 }}
          >
            <nav aria-label="Mục hồ sơ" className="p-2">
              {groups.map(group => (
                <div key={group} className="mt-4 first:mt-0">
                  <p className="px-3 pt-1 pb-2 text-xs font-medium text-neutral-6">
                    {GROUP_LABEL[group]}
                  </p>
                  <div className="space-y-1">
                    {NAV_ITEMS.filter(n => n.group === group).map(renderNavButton)}
                  </div>
                </div>
              ))}
            </nav>
          </div>
        </aside>

        {/* Phones and tablets: one tab bar that scrolls sideways and sticks under
            the header, so the open section starts on the first screen. */}
        <div
          className="bg-page sticky z-30 -mx-4 mb-5 px-4 lg:hidden"
          style={{ top: headerHeight }}
        >
          <div
            ref={mobileTabsRef}
            role="tablist"
            aria-label="Mục hồ sơ"
            className="flex gap-1 overflow-x-auto border-b border-neutral-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {NAV_ITEMS.map(item => {
              const isActive = activeTab === item.key
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-active={isActive || undefined}
                  onClick={() => handleTabChange(item.key)}
                  className={cn(
                    'relative shrink-0 px-3 py-3 text-sm font-medium whitespace-nowrap transition-colors after:absolute after:inset-x-3 after:-bottom-px after:h-0.5',
                    isActive
                      ? 'text-primary-7 after:bg-primary-7'
                      : 'text-neutral-7 after:bg-transparent hover:text-neutral-10',
                  )}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Content */}
        <main className="min-w-0 flex-1">
          <h1 className="mb-4 text-xl font-medium text-neutral-10">{activeItem?.label}</h1>
          {tabContentMap[activeTab]()}
        </main>
      </div>
    </div>
  )
}

export default ProfilePage
