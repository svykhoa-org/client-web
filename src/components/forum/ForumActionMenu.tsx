import { Dropdown, type MenuProps } from 'antd'
import { MoreHorizontal } from 'lucide-react'
import type { ReactNode } from 'react'

export interface ForumAction {
  key: string
  label: string
  icon: ReactNode
  danger?: boolean
  onClick: () => void
}

// The "…" menu on a post or a comment: secondary actions (edit, delete, report,
// copy link) stay out of the way of the main ones (like, reply).
export const ForumActionMenu = ({ actions, label }: { actions: ForumAction[]; label: string }) => {
  if (actions.length === 0) return null
  const items: MenuProps['items'] = actions.map(action => ({
    key: action.key,
    label: action.label,
    icon: action.icon,
    danger: action.danger,
    onClick: action.onClick,
  }))

  return (
    <Dropdown menu={{ items }} trigger={['click']} placement="bottomRight">
      <button
        type="button"
        aria-label={label}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-neutral-6 transition-colors hover:bg-neutral-2 hover:text-neutral-8"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
    </Dropdown>
  )
}
