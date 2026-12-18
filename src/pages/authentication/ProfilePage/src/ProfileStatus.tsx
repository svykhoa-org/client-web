import { SafetyCertificateFilled } from '@ant-design/icons'
import { cn } from '@/lib/utils'

/** One palette for every status on the profile page (courses, orders, certificates,
 *  licence): in progress = primary, done = success, waiting = warning, lapsed = danger,
 *  closed = neutral. The dot carries the color; the label stays dark, since amber
 *  and green text on white fall short of 4.5:1 at 12px. */
export const TONE = {
  primary: { dot: 'bg-primary-7', stroke: 'var(--color-primary-7)' },
  success: { dot: 'bg-success-3', stroke: 'var(--color-success-3)' },
  warning: { dot: 'bg-warning-3', stroke: 'var(--color-warning-3)' },
  danger: { dot: 'bg-danger-6', stroke: 'var(--color-danger-6)' },
  neutral: { dot: 'bg-neutral-6', stroke: 'var(--color-neutral-6)' },
} as const
export type Tone = keyof typeof TONE

export const StatusDot = ({ tone, label }: { tone: Tone; label: string }) => (
  <span className="inline-flex items-center gap-2 whitespace-nowrap">
    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', TONE[tone].dot)} />
    <span className="text-xs text-neutral-7">{label}</span>
  </span>
)

/** The mark of a licence an admin has checked. Used only where the licence is
 *  what is being shown: the public identity block and the licence card. */
export const VerifiedMark = ({ className }: { className?: string }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap text-primary-7',
      className,
    )}
  >
    <SafetyCertificateFilled />
    Đã xác minh hành nghề
  </span>
)

/** Empty list: one plain line, an optional second line, and one way forward. */
export const EmptyState = ({
  title,
  hint,
  action,
}: {
  title: string
  hint?: string
  action?: React.ReactNode
}) => (
  <div className="flex flex-col items-center px-6 py-12 text-center">
    <p className="text-sm font-medium text-neutral-10">{title}</p>
    {hint && <p className="mt-1 max-w-sm text-sm text-neutral-6">{hint}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
)
