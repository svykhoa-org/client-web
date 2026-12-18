import { reportForumContent } from '@/services/forum/forumService'
import { Modal, Radio, message } from 'antd'
import { useState } from 'react'

const REASONS = [
  'Spam hoặc quảng cáo',
  'Thông tin chuyên môn sai lệch',
  'Xúc phạm hoặc quấy rối',
  'Lộ thông tin bệnh nhân',
] as const
const OTHER = 'Khác'

interface Props {
  target: { type: 'thread' | 'comment'; id: string } | null
  onClose: () => void
}

// Sends a report to the moderators (admin › Forum › Báo cáo). A fixed list
// keeps reports sortable; "Khác" takes free text.
export const ReportDialog = ({ target, onClose }: Props) => {
  const [reason, setReason] = useState<string>(REASONS[0])
  const [detail, setDetail] = useState('')
  const [sending, setSending] = useState(false)

  const finalReason = reason === OTHER ? detail.trim() : reason
  const close = () => {
    setReason(REASONS[0])
    setDetail('')
    onClose()
  }

  const submit = async () => {
    if (!target || !finalReason) return
    setSending(true)
    try {
      await reportForumContent(target.type, target.id, finalReason)
      void message.success('Đã gửi báo cáo. Cảm ơn bạn.')
      close()
    } catch {
      void message.error('Không gửi được báo cáo. Vui lòng thử lại.')
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal
      open={!!target}
      title={target?.type === 'thread' ? 'Báo cáo bài viết' : 'Báo cáo bình luận'}
      okText="Gửi báo cáo"
      cancelText="Huỷ"
      onOk={() => void submit()}
      onCancel={close}
      confirmLoading={sending}
      okButtonProps={{ disabled: !finalReason }}
      destroyOnHidden
    >
      <Radio.Group
        value={reason}
        onChange={event => setReason(event.target.value)}
        className="flex flex-col gap-2"
      >
        {[...REASONS, OTHER].map(item => (
          <Radio key={item} value={item}>
            {item}
          </Radio>
        ))}
      </Radio.Group>
      {reason === OTHER && (
        <textarea
          value={detail}
          onChange={event => setDetail(event.target.value)}
          maxLength={500}
          rows={3}
          placeholder="Mô tả vấn đề"
          className="mt-3 w-full resize-none rounded-lg border border-neutral-3 px-3 py-2 text-sm outline-none focus:border-primary-7"
          aria-label="Lý do báo cáo"
        />
      )}
    </Modal>
  )
}
