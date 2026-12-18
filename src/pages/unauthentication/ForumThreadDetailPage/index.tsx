import { ClampedHtml } from '@/components/forum/ClampedHtml'
import { ForumAvatar as Avatar } from '@/components/forum/ForumAvatar'
import { ForumActionMenu, type ForumAction } from '@/components/forum/ForumActionMenu'
import { ForumBreadcrumb } from '@/components/forum/ForumBreadcrumb'
import { forumGroupPath } from '@/components/forum/forumGroupLink'
import { ReportDialog } from '@/components/forum/ReportDialog'
import Editor from '@/components/ui/Editor'
// Same editor styling as the composer, for the edit-post modal.
import '@/components/forum/forumComposer.css'
import { PrefixTagBadge } from '@/components/forum/PrefixTagBadge'
import { ThreadSidebar } from './ThreadSidebar'
import { AsyncLoading } from '@/components/ui/AsyncLoading'
import RouteConfig from '@/constants/RouteConfig'
import { useAsyncState } from '@/hooks/useAsyncState'
import { useAuth } from '@/hooks/useAuth'
import { useLayout } from '@/hooks/useLayout'
import type { ForumComment, ForumSubCategory, ForumThread } from '@/models/Forum'
import {
  createComment,
  FORUM_COMMENT_MAX_LENGTH,
  getSubCategoryById,
  getThreadById,
  getThreadComments,
  setAcceptedAnswer,
  toggleCommentReaction,
  toggleThreadReaction,
  deleteComment,
  deleteThread,
  updateComment,
  updateThread,
  uploadForumImage,
} from '@/services/forum/forumService'
import { formatForumDateTime, formatForumRelative } from '@/utils/forumDate'
import { sanitizeHtml } from '@/utils/sanitizeHtml'
import {
  CheckCircle2,
  CornerDownRight,
  Eye,
  Lock,
  MessageSquare,
  Send,
  ThumbsUp,
  Flag,
  Link2,
  Pencil,
  Share2,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { Modal, message } from 'antd'

// ─── helpers ──────────────────────────────────────────────────────────────────

const countComments = (nodes: ForumComment[]): number =>
  nodes.reduce((sum, n) => sum + 1 + countComments(n.replies ?? []), 0)

const loginRedirect = () =>
  `${RouteConfig.LoginPage.path}?redirect=${encodeURIComponent(window.location.pathname)}`

// Card elevation for the post, the comments and errors: the workspace's soft
// default rather than a custom two-layer shadow.
const SOFT_SHADOW = 'shadow-sm'
const MAX_DEPTH = 2 // 0-indexed → tối đa 3 cấp comment
const ROOT_PAGE_SIZE = 10
const COMPOSER_ID = 'forum-comment-composer'
const COMMENTS_ID = 'forum-comments'
// The submit shortcut reads ⌘ on Apple devices, Ctrl elsewhere (handler
// accepts both).
const SUBMIT_MODIFIER =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'
const threadUrl = (threadId: string, commentId?: string) =>
  `${window.location.origin}/forum/threads/${threadId}${commentId ? `#${commentAnchor(commentId)}` : ''}`

const copyLink = async (url: string) => {
  try {
    await navigator.clipboard.writeText(url)
    void message.success('Đã sao chép liên kết')
  } catch {
    void message.error('Không sao chép được liên kết')
  }
}

const confirmDelete = (title: string, content: string, onOk: () => Promise<void>) =>
  Modal.confirm({
    title,
    content,
    okText: 'Xoá',
    okButtonProps: { danger: true },
    cancelText: 'Huỷ',
    onOk,
  })

const KEYCAP =
  'inline-flex h-5 min-w-5 items-center justify-center rounded border border-neutral-3 bg-neutral-1 px-1 font-sans text-xs text-neutral-6'
const commentAnchor = (id: string) => `comment-${id}`

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Author names in the loaded comment tree, longest first so "@Nguyễn Văn An"
// wins over "@Nguyễn Văn".
const collectAuthorNames = (nodes: ForumComment[]): string[] => {
  const names = new Set<string>()
  const walk = (list: ForumComment[]) =>
    list.forEach(c => {
      if (c.author?.fullName) names.add(c.author.fullName)
      walk(c.replies ?? [])
    })
  walk(nodes)
  return [...names].sort((a, b) => b.length - a.length)
}

// Replies at the deepest level start with "@Name " (prefilled by ReplyBox);
// colour that leading mention. Runs on already-sanitized HTML and inserts only
// escaped text, so it adds no markup from user input.
const highlightLeadingMention = (html: string, names: string[]) => {
  if (!html.startsWith('@')) return html
  const name = names.find(n => html.startsWith(`@${escapeHtml(n)}`))
  if (!name) return html
  const mention = `@${escapeHtml(name)}`
  return `<span class="font-medium text-primary-7">${mention}</span>${html.slice(mention.length)}`
}

// ─── article reaction (real, persisted) ─────────────────────────────────────────

const ReactionBar = ({ thread }: { thread: ForumThread }) => {
  const { isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const [reacted, setReacted] = useState(!!thread.hasReacted)
  const [count, setCount] = useState(thread.reactionCount ?? 0)
  const [busy, setBusy] = useState(false)

  const toggle = async () => {
    if (!isAuthenticated) {
      navigate(loginRedirect())
      return
    }
    if (busy) return
    // Optimistic: flip at once, then settle on the server's numbers; roll back
    // and say so if the request fails.
    const prev = { reacted, count }
    setReacted(!reacted)
    setCount(count + (reacted ? -1 : 1))
    setBusy(true)
    try {
      const res = await toggleThreadReaction(thread.id)
      setReacted(res.reacted)
      setCount(res.count)
    } catch {
      setReacted(prev.reacted)
      setCount(prev.count)
      void message.error('Không thể cập nhật lượt thích. Vui lòng thử lại.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-7">
      <button
        onClick={() => void toggle()}
        disabled={busy}
        className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${
          reacted
            ? 'border-primary-7 bg-primary-1 text-primary-7'
            : 'border-neutral-3 text-neutral-6 hover:bg-neutral-1'
        }`}
      >
        <ThumbsUp className={`h-4 w-4 ${reacted ? 'fill-current' : ''}`} />
        Thích{count > 0 ? ` · ${count}` : ''}
      </button>
    </div>
  )
}

// ─── article (OP) ───────────────────────────────────────────────────────────────

const ThreadArticle = ({
  thread,
  onUpdated,
}: {
  thread: ForumThread
  onUpdated: (thread: ForumThread) => void
}) => {
  const { isAuthenticated, user } = useAuth()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [reporting, setReporting] = useState(false)
  const isOwn = !!user && user.id === thread.authorId
  const categoryPath = RouteConfig.ForumSubCategoryPage.path.replace(':id', thread.subCategoryId)

  const share = async () => {
    const url = threadUrl(thread.id)
    // Phones get the native share sheet; desktops copy the link.
    if (navigator.share) {
      try {
        await navigator.share({ title: thread.title, url })
        return
      } catch {
        // cancelled or unsupported: fall back to copying
      }
    }
    await copyLink(url)
  }

  const actions: ForumAction[] = [
    {
      key: 'share',
      label: 'Chia sẻ',
      icon: <Share2 className="h-4 w-4" />,
      onClick: () => void share(),
    },
    ...(isOwn
      ? [
          {
            key: 'edit',
            label: 'Sửa bài viết',
            icon: <Pencil className="h-4 w-4" />,
            onClick: () => setEditing(true),
          },
          {
            key: 'delete',
            label: 'Xoá bài viết',
            icon: <Trash2 className="h-4 w-4" />,
            danger: true,
            onClick: () =>
              confirmDelete(
                'Xoá bài viết này?',
                'Bài viết và toàn bộ bình luận sẽ không còn hiển thị.',
                async () => {
                  try {
                    await deleteThread(thread.id)
                    void message.success('Đã xoá bài viết')
                    navigate(categoryPath, { replace: true })
                  } catch {
                    void message.error('Không xoá được bài viết. Vui lòng thử lại.')
                  }
                },
              ),
          },
        ]
      : [
          {
            key: 'report',
            label: 'Báo cáo',
            icon: <Flag className="h-4 w-4" />,
            onClick: () => (isAuthenticated ? setReporting(true) : navigate(loginRedirect())),
          },
        ]),
  ]

  return (
    <article className={`rounded-xl bg-white p-4 sm:p-8 ${SOFT_SHADOW}`}>
      <div className="float-right -mt-1 -mr-1 ml-2">
        <ForumActionMenu actions={actions} label="Tuỳ chọn bài viết" />
      </div>
      {thread.prefixTag && (
        <span className="mb-4 inline-block">
          <PrefixTagBadge tag={thread.prefixTag} />
        </span>
      )}

      {thread.isSolved && (
        <span className="mb-4 ml-2 inline-flex items-center gap-1 rounded-md bg-success-1 px-2 py-0.5 text-xs font-medium text-neutral-8">
          <CheckCircle2 className="h-3.5 w-3.5 text-success-3" />
          Đã giải quyết
        </span>
      )}

      <h1 className="mb-5 text-2xl leading-tight font-semibold tracking-tight text-neutral-9 sm:text-3xl">
        {thread.isLocked && (
          <Lock
            aria-label="Chủ đề đã khóa"
            className="mr-2 inline-block h-5 w-5 align-[-0.1em] text-neutral-6 sm:h-6 sm:w-6"
          />
        )}
        {thread.title}
      </h1>

      <div className="flex items-center gap-3">
        <Avatar name={thread.author?.fullName} src={thread.author?.avatar} size={40} />
        <div>
          <p className="text-sm font-semibold text-neutral-8">
            {thread.author?.fullName ?? 'Ẩn danh'}
          </p>
          {/* Wraps between groups, never inside one ("14:21 10/12/2026" stays whole). */}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-neutral-6 tabular-nums">
            <span className="whitespace-nowrap">{formatForumDateTime(thread.createdAt)}</span>
            <span aria-hidden>·</span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <Eye className="h-3 w-3" />
              {thread.viewCount.toLocaleString('vi-VN')} lượt xem
            </span>
            <span aria-hidden>·</span>
            {/* Long posts: jump straight to the discussion. */}
            <a
              href={`#${COMMENTS_ID}`}
              onClick={event => {
                event.preventDefault()
                document
                  .getElementById(COMMENTS_ID)
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
              className="font-medium whitespace-nowrap text-primary-7 transition-colors hover:text-primary-8"
            >
              Tới bình luận
            </a>
          </div>
        </div>
      </div>

      <div className="my-6 h-px bg-neutral-2" />

      <div
        // Forum-only tweaks on top of the shared .prose (globals.css is also used
        // by articles): readable size, images that fit, wide tables scroll.
        className="prose max-w-none text-base leading-7 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg [&_table]:block [&_table]:overflow-x-auto"
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(thread.content) }}
      />

      <ReactionBar thread={thread} />

      <EditThreadModal
        thread={thread}
        open={editing}
        onClose={() => setEditing(false)}
        onSaved={updated => {
          setEditing(false)
          onUpdated(updated)
        }}
      />
      <ReportDialog
        target={reporting ? { type: 'thread', id: thread.id } : null}
        onClose={() => setReporting(false)}
      />
    </article>
  )
}

// Edit title + body with the same editor the composer uses.
const EditThreadModal = ({
  thread,
  open,
  onClose,
  onSaved,
}: {
  thread: ForumThread
  open: boolean
  onClose: () => void
  onSaved: (thread: ForumThread) => void
}) => {
  const [title, setTitle] = useState(thread.title)
  const [content, setContent] = useState(thread.content)
  // Quill re-emits the stored HTML in its own shape (wraps plain text in <p>),
  // which the server would record as a content revision. Send the body only
  // after the user actually edits it.
  const [contentTouched, setContentTouched] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setTitle(thread.title)
    setContent(thread.content)
    setContentTouched(false)
  }, [open, thread.title, thread.content])

  const save = async () => {
    if (!title.trim()) return
    setSaving(true)
    try {
      const updated = await updateThread(thread.id, {
        title: title.trim(),
        ...(contentTouched ? { content } : {}),
      })
      void message.success('Đã lưu thay đổi')
      onSaved(updated)
    } catch {
      void message.error('Không lưu được thay đổi. Vui lòng thử lại.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title="Sửa bài viết"
      okText="Lưu"
      cancelText="Huỷ"
      onOk={() => void save()}
      onCancel={onClose}
      confirmLoading={saving}
      okButtonProps={{ disabled: !title.trim() }}
      width={760}
      destroyOnHidden
      // Long posts scroll inside the body so Lưu/Huỷ stay on screen.
      styles={{ body: { maxHeight: 'calc(100vh - 260px)', overflowY: 'auto' } }}
    >
      <input
        value={title}
        onChange={event => setTitle(event.target.value)}
        maxLength={500}
        aria-label="Tiêu đề"
        className="mb-3 w-full rounded-lg border border-neutral-3 px-3 py-2 text-base font-semibold text-neutral-9 outline-none focus:border-primary-7"
      />
      <div
        className="forum-composer-editor"
        onKeyDownCapture={() => setContentTouched(true)}
        onPasteCapture={() => setContentTouched(true)}
        onDropCapture={() => setContentTouched(true)}
        onMouseDownCapture={event => {
          if ((event.target as HTMLElement).closest('.ql-toolbar')) setContentTouched(true)
        }}
      >
        <Editor
          value={content}
          onChange={setContent}
          placeholder="Nội dung bài viết…"
          onImageUpload={async file => (await uploadForumImage(file)).url}
        />
      </div>
    </Modal>
  )
}

// Shown only once the text nears the limit, so short comments stay uncluttered.
const CommentLengthHint = ({ length }: { length: number }) => {
  if (length < FORUM_COMMENT_MAX_LENGTH * 0.9) return null
  const full = length >= FORUM_COMMENT_MAX_LENGTH
  return (
    <span className={`text-xs ${full ? 'text-danger-6' : 'text-neutral-6'}`}>
      {length.toLocaleString('vi-VN')} / {FORUM_COMMENT_MAX_LENGTH.toLocaleString('vi-VN')} ký tự
      {full ? ' — đã đạt giới hạn' : ''}
    </span>
  )
}

// ─── reply box (inline) ─────────────────────────────────────────────────────────

const ReplyBox = ({
  threadId,
  parentId,
  initialValue,
  onDone,
  onCancel,
}: {
  threadId: string
  parentId: string
  initialValue?: string
  onDone: (newId: string) => void
  onCancel: () => void
}) => {
  const [value, setValue] = useState(initialValue ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const content = value.trim()
    if (!content || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const created = await createComment(threadId, content, parentId)
      onDone(created.id)
    } catch {
      setError('Không thể gửi trả lời. Vui lòng thử lại.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mt-2.5">
      <textarea
        autoFocus
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            void submit()
          }
        }}
        rows={2}
        maxLength={FORUM_COMMENT_MAX_LENGTH}
        placeholder="Viết trả lời…"
        disabled={submitting}
        className="w-full resize-none rounded-lg border border-neutral-3 px-3 py-2 text-sm text-neutral-9 placeholder:text-neutral-4 focus:border-primary-7 focus:outline-none disabled:opacity-60"
      />
      <div className="mt-2 flex items-center gap-2">
        <button
          onClick={() => void submit()}
          disabled={!value.trim() || submitting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary-7 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-primary-8 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Trả lời
        </button>
        <button
          onClick={onCancel}
          className="rounded-lg px-3 py-1.5 text-sm text-neutral-6 transition-colors hover:text-neutral-8"
        >
          Hủy
        </button>
        <CommentLengthHint length={value.length} />
      </div>
      {error && <p className="mt-1 text-xs text-danger-6">{error}</p>}
    </div>
  )
}

// ─── comment node (nested) ──────────────────────────────────────────────────────

const CommentNode = ({
  comment,
  threadId,
  depth,
  expandedIds,
  onToggleExpand,
  onReplied,
  acceptedCommentId,
  canAccept,
  onAccept,
  mentionNames,
  onChanged,
  onReport,
}: {
  comment: ForumComment
  threadId: string
  depth: number
  expandedIds: Set<string>
  onToggleExpand: (id: string) => void
  onReplied: (parentId: string, newId: string) => void
  acceptedCommentId: string | null
  canAccept: boolean
  onAccept: (commentId: string | null) => void
  mentionNames: string[]
  onChanged: () => void
  onReport: (commentId: string) => void
}) => {
  const { isAuthenticated, user } = useAuth()
  const navigate = useNavigate()
  const [replying, setReplying] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(comment.content)
  const [savingEdit, setSavingEdit] = useState(false)
  const isOwn = !!user && user.id === comment.authorId

  const saveEdit = async () => {
    const content = editValue.trim()
    if (!content || savingEdit) return
    setSavingEdit(true)
    try {
      await updateComment(comment.id, content)
      setEditing(false)
      onChanged()
    } catch {
      void message.error('Không lưu được bình luận. Vui lòng thử lại.')
    } finally {
      setSavingEdit(false)
    }
  }

  const actions: ForumAction[] = [
    {
      key: 'link',
      label: 'Sao chép liên kết',
      icon: <Link2 className="h-4 w-4" />,
      onClick: () => void copyLink(threadUrl(threadId, comment.id)),
    },
    ...(isOwn
      ? [
          {
            key: 'edit',
            label: 'Sửa',
            icon: <Pencil className="h-4 w-4" />,
            onClick: () => {
              setEditValue(comment.content)
              setEditing(true)
            },
          },
          {
            key: 'delete',
            label: 'Xoá',
            icon: <Trash2 className="h-4 w-4" />,
            danger: true,
            onClick: () =>
              confirmDelete('Xoá bình luận này?', 'Không thể hoàn tác.', async () => {
                try {
                  await deleteComment(comment.id)
                  void message.success('Đã xoá bình luận')
                  onChanged()
                } catch {
                  void message.error('Không xoá được bình luận. Vui lòng thử lại.')
                }
              }),
          },
        ]
      : [
          {
            key: 'report',
            label: 'Báo cáo',
            icon: <Flag className="h-4 w-4" />,
            onClick: () => (isAuthenticated ? onReport(comment.id) : navigate(loginRedirect())),
          },
        ]),
  ]
  const replies = comment.replies ?? []
  // Two replies or fewer are shown right away; longer branches start folded.
  const autoOpen = countComments(replies) <= 2
  const isExpanded = autoOpen || expandedIds.has(comment.id)
  const isAccepted = !comment.isDeleted && comment.id === acceptedCommentId
  const [reacted, setReacted] = useState(!!comment.hasReacted)
  const [reactCount, setReactCount] = useState(comment.reactionCount ?? 0)
  const [reactBusy, setReactBusy] = useState(false)

  const handleLike = async () => {
    if (!isAuthenticated) {
      navigate(loginRedirect())
      return
    }
    if (reactBusy) return
    const prev = { reacted, reactCount }
    setReacted(!reacted)
    setReactCount(reactCount + (reacted ? -1 : 1))
    setReactBusy(true)
    try {
      const r = await toggleCommentReaction(comment.id)
      setReacted(r.reacted)
      setReactCount(r.count)
    } catch {
      setReacted(prev.reacted)
      setReactCount(prev.reactCount)
      void message.error('Không thể cập nhật lượt thích. Vui lòng thử lại.')
    } finally {
      setReactBusy(false)
    }
  }

  // Cấp 3 (depth 2): reply flatten thành sibling — parent là ancestor cấp 2,
  // prefill @mention người được trả lời (kiểu Facebook).
  const atMaxDepth = depth >= MAX_DEPTH
  const replyParentId = atMaxDepth ? (comment.parentId ?? comment.id) : comment.id
  const replyPrefill = atMaxDepth ? `@${comment.author?.fullName ?? 'Ẩn danh'} ` : undefined

  const handleReplyClick = () => {
    if (!isAuthenticated) {
      navigate(loginRedirect())
      return
    }
    setReplying(v => !v)
  }

  return (
    <div id={commentAnchor(comment.id)} className="scroll-mt-32">
      <div
        className={`flex gap-3 border-t border-neutral-2 px-1 py-4 first:border-t-0 ${
          isAccepted ? 'rounded-lg border-t-0 bg-success-1 px-3' : ''
        }`}
      >
        <Avatar name={comment.author?.fullName} src={comment.author?.avatar} size={32} />
        <div className="min-w-0 flex-1">
          {comment.isDeleted ? (
            // Soft-deleted comment kept only to preserve the reply thread below it.
            <p className="py-1 text-sm text-neutral-6">Bình luận đã bị xoá</p>
          ) : (
            <>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-neutral-8">
                  {comment.author?.fullName ?? 'Ẩn danh'}
                </span>
                <span className="text-xs text-neutral-6">
                  {formatForumRelative(comment.createdAt)}
                </span>
                {comment.isEdited && <span className="text-xs text-neutral-6">(đã sửa)</span>}
                {isAccepted && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 text-xs font-medium text-neutral-8">
                    <CheckCircle2 className="h-3.5 w-3.5 text-success-3" />
                    Câu trả lời được chấp nhận
                  </span>
                )}
                <span className="ml-auto">
                  <ForumActionMenu actions={actions} label="Tuỳ chọn bình luận" />
                </span>
              </div>

              {editing ? (
                <div className="mt-1">
                  <textarea
                    value={editValue}
                    onChange={event => setEditValue(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void saveEdit()
                      if (event.key === 'Escape') setEditing(false)
                    }}
                    maxLength={FORUM_COMMENT_MAX_LENGTH}
                    rows={4}
                    autoFocus
                    aria-label="Sửa bình luận"
                    className="w-full resize-y rounded-lg border border-neutral-3 px-3 py-2 text-sm text-neutral-8 outline-none focus:border-primary-7"
                  />
                  <div className="mt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="rounded-lg px-3 py-1.5 text-sm text-neutral-6 transition-colors hover:bg-neutral-2"
                    >
                      Huỷ
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveEdit()}
                      disabled={!editValue.trim() || savingEdit}
                      className="rounded-lg bg-primary-7 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-primary-8 disabled:opacity-50"
                    >
                      {savingEdit ? 'Đang lưu…' : 'Lưu'}
                    </button>
                  </div>
                </div>
              ) : (
                <ClampedHtml
                  // Comments are plain text from a textarea: keep the author's line breaks.
                  className="prose max-w-none whitespace-pre-line text-sm text-neutral-8"
                  html={highlightLeadingMention(sanitizeHtml(comment.content), mentionNames)}
                />
              )}

              <div className="mt-1.5 flex items-center gap-3">
                <button
                  onClick={handleLike}
                  disabled={reactBusy}
                  className={`flex items-center gap-1 text-xs transition-colors disabled:opacity-60 ${
                    reacted ? 'font-medium text-primary-7' : 'text-neutral-6 hover:text-neutral-8'
                  }`}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  {reactCount > 0 ? reactCount : 'Thích'}
                </button>
                <button
                  onClick={handleReplyClick}
                  className="flex items-center gap-1 text-xs text-neutral-6 transition-colors hover:text-neutral-8"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Trả lời
                </button>
                {canAccept && (
                  <button
                    onClick={() => onAccept(isAccepted ? null : comment.id)}
                    className="flex items-center gap-1 text-xs text-neutral-6 transition-colors hover:text-neutral-8"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isAccepted ? 'Bỏ chọn câu trả lời' : 'Chọn làm câu trả lời'}
                  </button>
                )}
              </div>

              {replying && (
                <ReplyBox
                  threadId={threadId}
                  parentId={replyParentId}
                  initialValue={replyPrefill}
                  onDone={newId => {
                    setReplying(false)
                    onReplied(replyParentId, newId)
                  }}
                  onCancel={() => setReplying(false)}
                />
              )}
            </>
          )}
        </div>
      </div>

      {replies.length > 0 && (
        <div
          className={depth < MAX_DEPTH ? 'ml-4 border-l border-neutral-2 pl-3 sm:ml-7 sm:pl-4' : ''}
        >
          {isExpanded ? (
            <>
              {replies.map(reply => (
                <CommentNode
                  key={reply.id}
                  comment={reply}
                  threadId={threadId}
                  depth={depth + 1}
                  expandedIds={expandedIds}
                  onToggleExpand={onToggleExpand}
                  onReplied={onReplied}
                  acceptedCommentId={acceptedCommentId}
                  canAccept={canAccept}
                  onAccept={onAccept}
                  mentionNames={mentionNames}
                  onChanged={onChanged}
                  onReport={onReport}
                />
              ))}
              {!autoOpen && (
                <button
                  onClick={() => onToggleExpand(comment.id)}
                  className="flex items-center gap-1.5 rounded-lg py-2 text-xs font-medium text-neutral-6 transition-colors hover:text-neutral-8"
                >
                  Ẩn phản hồi
                </button>
              )}
            </>
          ) : (
            <button
              onClick={() => onToggleExpand(comment.id)}
              className="flex items-center gap-1.5 rounded-lg py-2 text-xs font-medium text-neutral-6 transition-colors hover:text-neutral-8"
            >
              <CornerDownRight className="h-3.5 w-3.5" />
              Xem {countComments(replies)} phản hồi
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ─── permalink ───────────────────────────────────────────────────────────────

const PERMALINK_FLASH = ['rounded-lg', 'ring-2', 'ring-primary-3']

// Ids from a root comment down to `id`, or null when it is not loaded.
const findPath = (nodes: ForumComment[], id: string): string[] | null => {
  for (const node of nodes) {
    if (node.id === id) return [node.id]
    const sub = findPath(node.replies ?? [], id)
    if (sub) return [node.id, ...sub]
  }
  return null
}

// ─── accepted answer ─────────────────────────────────────────────────────────

const findComment = (nodes: ForumComment[], id: string): ForumComment | null => {
  for (const node of nodes) {
    if (node.id === id) return node.isDeleted ? null : node
    const found = findComment(node.replies ?? [], id)
    if (found) return found
  }
  return null
}

// The thread's answer, pinned above the discussion so a reader with the same
// question gets it without scrolling through every reply (the Stack Overflow /
// Discourse "solution" pattern). Shown only once its comment is loaded.
const AcceptedAnswer = ({ comment }: { comment: ForumComment }) => (
  <div className="mb-6 rounded-lg border border-success-2 bg-success-1 p-4">
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <CheckCircle2 className="h-4 w-4 text-success-3" />
      <span className="text-sm font-semibold text-neutral-9">Câu trả lời được chấp nhận</span>
      <span className="text-xs text-neutral-6">
        {comment.author?.fullName ?? 'Ẩn danh'} · {formatForumRelative(comment.createdAt)}
      </span>
    </div>
    <ClampedHtml
      className="prose max-w-none whitespace-pre-line text-sm text-neutral-8"
      html={sanitizeHtml(comment.content)}
    />
    <button
      type="button"
      onClick={() =>
        document
          .getElementById(commentAnchor(comment.id))
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
      className="mt-2 text-xs font-medium text-primary-7 transition-colors hover:text-primary-8"
    >
      Xem trong luồng
    </button>
  </div>
)

// ─── root composer ──────────────────────────────────────────────────────────────

const Composer = ({
  threadId,
  locked,
  onPosted,
}: {
  threadId: string
  locked: boolean
  onPosted: (newId: string) => void
}) => {
  const { isAuthenticated, user } = useAuth()
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const autoResize = () => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 22 * 12)}px`
  }

  const submit = async () => {
    const content = value.trim()
    if (!content || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const created = await createComment(threadId, content)
      setValue('')
      if (textareaRef.current) textareaRef.current.style.height = 'auto'
      onPosted(created.id)
    } catch {
      setError('Không thể gửi bình luận. Vui lòng thử lại.')
    } finally {
      setSubmitting(false)
    }
  }

  if (locked) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-neutral-3 bg-neutral-1 px-5 py-3 text-sm text-neutral-6">
        <Lock className="h-4 w-4 shrink-0" />
        Chủ đề này đã bị khóa — không thể bình luận thêm.
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="rounded-xl border border-primary-2 bg-primary-1 px-6 py-5">
        <p className="mb-1 text-sm font-semibold text-neutral-8">Tham gia thảo luận</p>
        <p className="mb-4 text-sm text-neutral-6">
          Đăng nhập để hỏi, trả lời và chia sẻ kinh nghiệm nha khoa
        </p>
        <button
          onClick={() => navigate(loginRedirect())}
          className="rounded-lg bg-primary-7 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-8"
        >
          Đăng nhập để bình luận
        </button>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-neutral-3 bg-white">
      <div className="flex gap-3 px-4 pt-4">
        <Avatar name={user?.fullName} src={user?.avatarUrl} size={32} />
        <textarea
          ref={textareaRef}
          value={value}
          onChange={e => {
            setValue(e.target.value)
            autoResize()
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              void submit()
            }
          }}
          rows={3}
          maxLength={FORUM_COMMENT_MAX_LENGTH}
          placeholder="Viết bình luận của bạn…"
          disabled={submitting}
          className="w-full resize-none pt-1 text-sm text-neutral-9 placeholder:text-neutral-4 focus:outline-none disabled:opacity-60"
        />
      </div>
      <div className="flex items-center justify-between border-t border-neutral-2 px-4 py-2.5">
        <span className="flex items-center gap-3 text-xs text-neutral-6">
          <span className="hidden items-center gap-1 sm:inline-flex">
            <kbd className={KEYCAP}>{SUBMIT_MODIFIER}</kbd>
            <kbd className={KEYCAP}>Enter</kbd>
            gửi nhanh
          </span>
          <CommentLengthHint length={value.length} />
        </span>
        <button
          onClick={() => void submit()}
          disabled={!value.trim() || submitting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary-7 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-primary-8 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          {submitting ? 'Đang gửi…' : 'Gửi'}
        </button>
      </div>
      {error && <p className="px-4 pb-3 text-xs text-danger-6">{error}</p>}
    </div>
  )
}

// ─── replies section ─────────────────────────────────────────────────────────────

const RepliesSection = ({ thread }: { thread: ForumThread }) => {
  const { user } = useAuth()
  const [comments, setComments] = useState<ForumComment[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [page, setPage] = useState(1)
  const [hasNext, setHasNext] = useState(false)
  const [totalComments, setTotalComments] = useState(0)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [loadError, setLoadError] = useState(false)
  const [reportingId, setReportingId] = useState<string | null>(null)
  const [acceptedCommentId, setAcceptedCommentId] = useState<string | null>(
    thread.acceptedCommentId ?? null,
  )

  // Only the thread author may pick the accepted answer (admins use the admin UI).
  const canAccept = !!user && user.id === thread.authorId

  const handleAccept = useCallback(
    async (commentId: string | null) => {
      try {
        const updated = await setAcceptedAnswer(thread.id, commentId)
        setAcceptedCommentId(updated.acceptedCommentId ?? null)
      } catch {
        void message.error('Không thể cập nhật câu trả lời được chấp nhận.')
      }
    },
    [thread.id],
  )

  // Load pages 1..upTo from the server and replace the list. Used on first load
  // and after a mutation so already-loaded pages stay visible.
  const load = useCallback(
    async (upTo = 1) => {
      try {
        const all: ForumComment[] = []
        let last: Awaited<ReturnType<typeof getThreadComments>> | undefined
        for (let p = 1; p <= upTo; p++) {
          last = await getThreadComments(thread.id, { page: p, limit: ROOT_PAGE_SIZE })
          all.push(...last.items)
        }
        setComments(all)
        setPage(upTo)
        setHasNext(last?.pagination.hasNext ?? false)
        setTotalComments(last?.totalComments ?? all.length)
        setLoadError(false)
      } catch {
        // Keep whatever is already shown; flag it so an empty list is not
        // mistaken for "no comments yet".
        setLoadError(true)
      } finally {
        setLoading(false)
      }
    },
    [thread.id],
  )

  const loadMore = useCallback(async () => {
    setLoadingMore(true)
    try {
      const next = page + 1
      const res = await getThreadComments(thread.id, { page: next, limit: ROOT_PAGE_SIZE })
      setComments(prev => [...prev, ...res.items])
      setPage(next)
      setHasNext(res.pagination.hasNext)
      setTotalComments(res.totalComments)
    } catch {
      void message.error('Không tải thêm được bình luận. Vui lòng thử lại.')
    } finally {
      setLoadingMore(false)
    }
  }, [thread.id, page])

  // Permalink: /forum/threads/:id#comment-<id> opens folded branches on the
  // way, scrolls to the comment and flashes it once. Only comments on the
  // pages already loaded can be reached.
  // The same move takes the author to a comment they just posted.
  const { hash } = useLocation()
  const [focusId, setFocusId] = useState<string | null>(() =>
    hash.startsWith('#comment-') ? hash.slice('#comment-'.length) : null,
  )
  useEffect(() => {
    if (loading || !focusId) return
    const targetId = focusId
    const path = findPath(comments, targetId)
    if (!path) return
    setFocusId(null)
    setExpandedIds(prev => new Set([...prev, ...path.slice(0, -1)]))
    requestAnimationFrame(() => {
      const el = document.getElementById(commentAnchor(targetId))
      if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      el.classList.add(...PERMALINK_FLASH)
      window.setTimeout(() => el.classList.remove(...PERMALINK_FLASH), 2400)
    })
  }, [loading, focusId, comments])

  useEffect(() => {
    void load(1)
  }, [load])

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // Giữ nhánh vừa reply ở trạng thái mở; reload các trang đã tải để thấy comment mới.
  const handleReplied = useCallback(
    (parentId: string, newId: string) => {
      setExpandedIds(prev => new Set(prev).add(parentId))
      setFocusId(newId)
      void load(page)
    },
    [load, page],
  )

  // Read first, then write: the composer sits after the comments; this jumps to it.
  const jumpToComposer = () => {
    const box = document.getElementById(COMPOSER_ID)
    box?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    box?.querySelector('textarea')?.focus({ preventScroll: true })
  }

  const mentionNames = useMemo(() => collectAuthorNames(comments), [comments])
  const acceptedComment = useMemo(
    () => (acceptedCommentId ? findComment(comments, acceptedCommentId) : null),
    [comments, acceptedCommentId],
  )

  return (
    <section
      id={COMMENTS_ID}
      className={`mt-6 scroll-mt-32 rounded-xl bg-white p-4 sm:p-8 ${SOFT_SHADOW}`}
    >
      {acceptedComment && <AcceptedAnswer comment={acceptedComment} />}

      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-neutral-9">
          Bình luận <span className="font-normal text-neutral-6 tabular-nums">{totalComments}</span>
        </h2>
        {!thread.isLocked && comments.length > 0 && (
          <button
            type="button"
            onClick={jumpToComposer}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-primary-7 transition-colors hover:bg-primary-1"
          >
            <MessageSquare className="h-4 w-4" />
            Viết bình luận
          </button>
        )}
      </div>

      {loading ? (
        <div className="mt-3 flex flex-col gap-4">
          {[0, 1, 2].map(i => (
            <div key={i} className="flex gap-3 py-2">
              <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-neutral-2" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-32 animate-pulse rounded bg-neutral-2" />
                <div className="h-3 w-full animate-pulse rounded bg-neutral-2" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-neutral-2" />
              </div>
            </div>
          ))}
        </div>
      ) : loadError && comments.length === 0 ? (
        <div className="py-8 text-center">
          <p className="mb-3 text-sm text-danger-6">Không tải được bình luận.</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              void load(1)
            }}
            className="rounded-lg border border-neutral-3 px-4 py-2 text-sm font-medium text-neutral-7 transition-colors hover:bg-neutral-1"
          >
            Thử lại
          </button>
        </div>
      ) : comments.length === 0 ? (
        <div className="py-8 text-center">
          <MessageSquare className="mx-auto mb-3 h-10 w-10 text-neutral-3" />
          <p className="mb-1 text-sm font-semibold text-neutral-6">Chưa có bình luận nào</p>
          <p className="text-xs text-neutral-6">Hãy là người đầu tiên chia sẻ ý kiến</p>
        </div>
      ) : (
        <div className="mt-2">
          {comments.map(c => (
            <CommentNode
              key={c.id}
              comment={c}
              threadId={thread.id}
              depth={0}
              expandedIds={expandedIds}
              onToggleExpand={toggleExpand}
              onReplied={handleReplied}
              acceptedCommentId={acceptedCommentId}
              canAccept={canAccept}
              onAccept={handleAccept}
              mentionNames={mentionNames}
              onChanged={() => void load(page)}
              onReport={setReportingId}
            />
          ))}
          {hasNext && (
            <button
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="mt-2 w-full rounded-lg border border-neutral-3 py-2.5 text-sm font-medium text-neutral-6 transition-colors hover:bg-neutral-1 disabled:opacity-60"
            >
              {loadingMore ? 'Đang tải…' : 'Xem thêm bình luận'}
            </button>
          )}
        </div>
      )}

      <ReportDialog
        target={reportingId ? { type: 'comment', id: reportingId } : null}
        onClose={() => setReportingId(null)}
      />

      <div id={COMPOSER_ID} className="mt-6">
        <Composer
          threadId={thread.id}
          locked={thread.isLocked}
          onPosted={newId => {
            setFocusId(newId)
            void load(page)
          }}
        />
      </div>
    </section>
  )
}

// ─── page ─────────────────────────────────────────────────────────────────────

export const ForumThreadDetailPage = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { setLeftSidebar, setRightSidebar, setBanner } = useLayout()
  const threadState = useAsyncState<ForumThread>()
  const [subCategory, setSubCategory] = useState<ForumSubCategory | null>(null)

  useEffect(() => {
    setLeftSidebar(null)
    setRightSidebar(null)
    setBanner(null)
    return () => setBanner(null)
  }, [setLeftSidebar, setRightSidebar, setBanner])

  useEffect(() => {
    if (!id) return
    void threadState.execute(async () => {
      const thread = await getThreadById(id)
      getSubCategoryById(thread.subCategoryId)
        .then(setSubCategory)
        .catch(() => {
          // fallback: show back button only
        })
      return thread
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const thread = threadState.state.data

  useEffect(() => {
    if (!thread) return
    const prev = document.title
    document.title = thread.title
    return () => {
      document.title = prev
    }
  }, [thread])

  return (
    <div className="bg-neutral-2 pb-12">
      <div className="container mx-auto px-4 pt-5">
        {/* Reading column stays ~760px; on wide screens a side column holds the
            category and related threads instead of empty margins. */}
        <div className="mx-auto max-w-[760px] xl:max-w-[1084px]">
          <AsyncLoading
            loading={threadState.state.loading}
            type="skeleton"
            skeleton={{ rows: 8, title: true, avatar: true }}
          >
            {threadState.state.error ? (
              <div className={`rounded-xl bg-white px-6 py-14 text-center ${SOFT_SHADOW}`}>
                <p className="mb-3 text-sm text-neutral-6">{threadState.state.error}</p>
                <button
                  onClick={() => navigate(RouteConfig.ForumPage.path)}
                  className="text-sm text-primary-7 underline transition-colors hover:text-primary-8"
                >
                  Quay về diễn đàn
                </button>
              </div>
            ) : thread ? (
              <>
                <ForumBreadcrumb
                  className="mb-4"
                  backFallback={RouteConfig.ForumSubCategoryPage.path.replace(
                    ':id',
                    thread.subCategoryId,
                  )}
                  items={[
                    ...(subCategory?.group
                      ? [
                          {
                            label: subCategory.group.name,
                            to: forumGroupPath(subCategory.group.id),
                          },
                        ]
                      : []),
                    {
                      label: subCategory?.name ?? thread.subCategory?.name ?? 'Danh mục',
                      to: RouteConfig.ForumSubCategoryPage.path.replace(
                        ':id',
                        thread.subCategoryId,
                      ),
                    },
                    { label: thread.title },
                  ]}
                />
                <div className="grid gap-6 xl:grid-cols-[minmax(0,760px)_300px]">
                  <div className="min-w-0">
                    <ThreadArticle thread={thread} onUpdated={threadState.setData} />
                    <RepliesSection thread={thread} />
                  </div>
                  <div className="hidden xl:block">
                    <ThreadSidebar thread={thread} subCategory={subCategory} />
                  </div>
                </div>
              </>
            ) : null}
          </AsyncLoading>
        </div>
      </div>
    </div>
  )
}

export default ForumThreadDetailPage
