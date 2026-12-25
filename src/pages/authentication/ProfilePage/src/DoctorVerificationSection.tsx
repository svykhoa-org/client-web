import type { MyVerification, UserVerificationStatus } from '@/models/DoctorVerification'
import { getMyVerification, submitVerification, uploadLicenseFile } from '@/services/Verification'
import { SafetyCertificateOutlined } from '@ant-design/icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, DatePicker, Form, Input, Modal, Spin, Upload, message } from 'antd'
import type { UploadFile } from 'antd/es/upload/interface'
import dayjs from 'dayjs'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { StatusDot, VerifiedMark } from './ProfileStatus'
import type { Tone } from './ProfileStatus'

const STATUS_META: Record<UserVerificationStatus, { tone: Tone; label: string; desc: string }> = {
  none: {
    tone: 'neutral',
    label: 'Chưa xác minh',
    desc: 'Khai báo giấy phép hành nghề để được duyệt và mở khoá các khoá học dành cho bác sĩ',
  },
  pending: {
    tone: 'warning',
    label: 'Đang chờ duyệt',
    desc: 'Quản trị viên đang kiểm tra giấy phép này',
  },
  verified: {
    tone: 'success',
    label: 'Đã xác minh',
    desc: 'Bạn có thể đăng ký các khoá học dành riêng cho bác sĩ',
  },
  rejected: {
    tone: 'danger',
    label: 'Bị từ chối',
    desc: 'Sửa thông tin theo lý do bên dưới rồi gửi lại',
  },
  expired: {
    tone: 'danger',
    label: 'Giấy phép đã hết hạn',
    desc: 'Xác minh hết hiệu lực theo ngày hết hạn trên giấy phép. Nộp giấy phép mới để tiếp tục.',
  },
}

// Same limit as the server's licence upload.
const LICENSE_MAX_BYTES = 10 * 1024 * 1024

const fmt = (iso: string) => dayjs(iso).format('DD/MM/YYYY')

/** The licence as a card: what the admin checks, in the order printed on a
 *  Vietnamese practising certificate. The personal ID and phone stay off it. */
const LicenseCard = ({
  data,
  status,
  action,
}: {
  data: NonNullable<MyVerification['verification']>
  status: UserVerificationStatus
  action?: React.ReactNode
}) => {
  const meta = STATUS_META[status]
  const fields: [string, React.ReactNode][] = [
    ['Số CCHN', <span className="font-mono">{data.licenseNumber}</span>],
    ['Nơi cấp', data.issuingAuthority],
    ['Ngày cấp', <span className="tabular-nums">{fmt(data.issuedDate)}</span>],
    [
      'Hết hạn',
      <span className={cn('tabular-nums', status === 'expired' && 'text-danger-6')}>
        {fmt(data.expiryDate)}
      </span>,
    ],
  ]
  if (data.academicTitle) fields.push(['Học vị', data.academicTitle])
  if (data.workplace) fields.push(['Nơi công tác', data.workplace])

  return (
    <section
      aria-label="Giấy phép hành nghề"
      className="relative overflow-hidden rounded-lg border border-neutral-3 bg-white"
    >
      {/* Seal: the one decorative mark, drawn faint so the text stays first. */}
      <SafetyCertificateOutlined
        aria-hidden
        className="pointer-events-none absolute top-10 -right-5 !text-[136px] !text-primary-1"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-neutral-2 px-6 py-3">
        <p className="text-xs text-neutral-6">Chứng chỉ hành nghề khám bệnh, chữa bệnh</p>
        {status === 'verified' ? (
          <VerifiedMark />
        ) : (
          <StatusDot tone={meta.tone} label={meta.label} />
        )}
      </div>
      <div className="relative px-6 pt-5 pb-6">
        <p className="text-base font-medium text-neutral-10">{data.fullNameOnLicense}</p>
        <p className="mt-1 text-sm text-neutral-7">{data.scopeOfPractice}</p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {fields.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-xs text-neutral-6">{k}</dt>
              <dd className="mt-1 text-sm break-words text-neutral-10">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-neutral-2 bg-neutral-1 px-6 py-3">
        <p className="text-sm text-neutral-7">{meta.desc}</p>
        {action}
      </div>
    </section>
  )
}

interface FormShape {
  fullNameOnLicense: string
  personalId: string
  licenseNumber: string
  scopeOfPractice: string
  issuingAuthority: string
  issuedDate: dayjs.Dayjs
  expiryDate: dayjs.Dayjs
  workplace?: string
  academicTitle?: string
  phone?: string
}

export const DoctorVerificationSection = () => {
  const queryClient = useQueryClient()
  const [form] = Form.useForm<FormShape>()
  const [fileList, setFileList] = useState<UploadFile[]>([])
  // Existing asset id when editing without re-uploading a file.
  const [existingAssetId, setExistingAssetId] = useState<string | null>(null)
  // A checked or waiting licence shows as a card; its form opens on request.
  const [isFormOpen, setIsFormOpen] = useState(false)

  const { data, isLoading } = useQuery<MyVerification>({
    queryKey: ['verification', 'me'],
    queryFn: getMyVerification,
  })

  useEffect(() => {
    if (!data?.verification) return
    const v = data.verification
    form.setFieldsValue({
      fullNameOnLicense: v.fullNameOnLicense,
      personalId: v.personalId,
      licenseNumber: v.licenseNumber,
      scopeOfPractice: v.scopeOfPractice,
      issuingAuthority: v.issuingAuthority,
      issuedDate: dayjs(v.issuedDate),
      expiryDate: dayjs(v.expiryDate),
      workplace: v.workplace ?? undefined,
      academicTitle: v.academicTitle ?? undefined,
      phone: v.phone ?? undefined,
    })
    setExistingAssetId(v.licenseFileAssetId)
  }, [data, form])

  const mutation = useMutation({
    mutationFn: async (values: FormShape) => {
      let assetId = existingAssetId
      if (fileList[0]?.originFileObj) {
        assetId = await uploadLicenseFile(fileList[0].originFileObj as File)
      }
      if (!assetId) throw new Error('Vui lòng tải lên ảnh giấy phép hành nghề')
      return submitVerification({
        fullNameOnLicense: values.fullNameOnLicense,
        personalId: values.personalId,
        licenseNumber: values.licenseNumber,
        scopeOfPractice: values.scopeOfPractice,
        issuingAuthority: values.issuingAuthority,
        issuedDate: values.issuedDate.format('YYYY-MM-DD'),
        expiryDate: values.expiryDate.format('YYYY-MM-DD'),
        licenseFileAssetId: assetId,
        workplace: values.workplace,
        academicTitle: values.academicTitle,
        phone: values.phone,
      })
    },
    onSuccess: () => {
      void message.success('Đã gửi hồ sơ, vui lòng chờ quản trị viên duyệt')
      void queryClient.invalidateQueries({ queryKey: ['verification', 'me'] })
      setFileList([])
      setIsFormOpen(false)
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (err as Error).message ||
        'Có lỗi xảy ra'
      void message.error(msg)
    },
  })

  const status = data?.status ?? 'none'
  const record = data?.verification ?? null
  // Without a record, or when it must be redone, the form is the whole point.
  const showForm = !record || status === 'rejected' || status === 'expired' || isFormOpen

  const handleSubmit = (values: FormShape) => {
    // Editing an already-submitted profile resets it to pending — warn first.
    if (status === 'verified' || status === 'pending') {
      Modal.confirm({
        title: 'Gửi lại hồ sơ xác minh?',
        content:
          'Chỉnh sửa sẽ đưa hồ sơ về trạng thái chờ duyệt và bạn tạm mất quyền xác minh cho tới khi được duyệt lại. Các khoá học đang học không bị ảnh hưởng.',
        okText: 'Gửi lại',
        cancelText: 'Huỷ',
        onOk: () => mutation.mutate(values),
      })
      return
    }
    mutation.mutate(values)
  }

  if (isLoading) {
    return (
      <div className="py-12 text-center">
        <Spin />
      </div>
    )
  }

  const verificationForm = (
    <Form
      form={form}
      layout="vertical"
      onFinish={handleSubmit}
      requiredMark={false}
      className="[&_.ant-form-item-label>label]:!text-neutral-7"
    >
      <div className="grid gap-x-6 sm:grid-cols-2">
        <Form.Item
          label="Họ tên trên giấy phép"
          name="fullNameOnLicense"
          rules={[{ required: true, message: 'Vui lòng nhập họ tên' }]}
        >
          <Input placeholder="Như in trên giấy phép" className="rounded-lg" />
        </Form.Item>

        <Form.Item
          label="Số CCCD"
          name="personalId"
          extra="Chỉ dùng để đối chiếu, không hiển thị công khai"
          rules={[{ required: true, message: 'Vui lòng nhập số CCCD' }]}
        >
          <Input inputMode="numeric" className="rounded-lg" />
        </Form.Item>

        <Form.Item
          label="Số chứng chỉ hành nghề (CCHN)"
          name="licenseNumber"
          rules={[{ required: true, message: 'Vui lòng nhập số giấy phép' }]}
        >
          <Input className="rounded-lg font-mono" />
        </Form.Item>

        <Form.Item
          label="Phạm vi hành nghề"
          name="scopeOfPractice"
          rules={[{ required: true, message: 'Vui lòng nhập phạm vi hành nghề' }]}
        >
          <Input placeholder="VD: Răng hàm mặt" className="rounded-lg" />
        </Form.Item>

        <Form.Item
          label="Nơi cấp"
          name="issuingAuthority"
          rules={[{ required: true, message: 'Vui lòng nhập nơi cấp' }]}
        >
          <Input placeholder="VD: Sở Y tế Hà Nội" className="rounded-lg" />
        </Form.Item>

        <div className="grid grid-cols-2 gap-x-4">
          <Form.Item
            label="Ngày cấp"
            name="issuedDate"
            rules={[{ required: true, message: 'Chọn ngày cấp' }]}
          >
            <DatePicker className="w-full rounded-lg" format="DD/MM/YYYY" placeholder="" />
          </Form.Item>
          <Form.Item
            label="Ngày hết hạn"
            name="expiryDate"
            rules={[{ required: true, message: 'Chọn ngày hết hạn' }]}
          >
            <DatePicker className="w-full rounded-lg" format="DD/MM/YYYY" placeholder="" />
          </Form.Item>
        </div>

        <Form.Item
          label="Ảnh hoặc PDF giấy phép"
          required
          className="sm:col-span-2"
          extra={
            existingAssetId && !fileList.length
              ? 'Đã có file giấy phép. Chọn file mới nếu muốn thay.'
              : undefined
          }
        >
          <Upload
            maxCount={1}
            fileList={fileList}
            beforeUpload={file => {
              if (file.size > LICENSE_MAX_BYTES) {
                void message.error('File phải nhỏ hơn 10 MB')
                return Upload.LIST_IGNORE
              }
              return false
            }}
            onChange={({ fileList: fl }) => setFileList(fl.slice(-1))}
            accept="image/*,application/pdf"
          >
            <Button className="rounded-lg">Chọn file</Button>
          </Upload>
        </Form.Item>
      </div>

      <div className="mt-1 mb-1 border-t border-neutral-2 pt-5">
        <p className="mb-3 text-sm font-medium text-neutral-10">
          Thông tin thêm <span className="font-normal text-neutral-6">(không bắt buộc)</span>
        </p>
        <div className="grid gap-x-6 sm:grid-cols-2">
          <Form.Item label="Nơi công tác" name="workplace">
            <Input placeholder="Bệnh viện hoặc phòng khám" className="rounded-lg" />
          </Form.Item>
          <Form.Item label="Học hàm, học vị" name="academicTitle">
            <Input placeholder="VD: ThS, BS CKII" className="rounded-lg" />
          </Form.Item>
          <Form.Item label="Số điện thoại" name="phone">
            <Input inputMode="tel" className="rounded-lg" />
          </Form.Item>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="primary"
          htmlType="submit"
          loading={mutation.isPending}
          className="rounded-lg"
        >
          {record ? 'Gửi lại hồ sơ' : 'Gửi hồ sơ xác minh'}
        </Button>
        {isFormOpen && (
          <Button className="rounded-lg" onClick={() => setIsFormOpen(false)}>
            Huỷ
          </Button>
        )}
      </div>
    </Form>
  )

  return (
    <div className="space-y-4">
      {record && (
        <LicenseCard
          data={record}
          status={status}
          action={
            !showForm && (
              <Button className="rounded-lg" onClick={() => setIsFormOpen(true)}>
                Cập nhật hồ sơ
              </Button>
            )
          }
        />
      )}

      {status === 'rejected' && record?.rejectionReason && (
        <div className="rounded-lg border border-neutral-3 bg-white px-6 py-4">
          <p className="text-sm font-medium text-danger-6">Lý do từ chối</p>
          <p className="mt-1 text-sm whitespace-pre-line text-neutral-7">
            {record.rejectionReason}
          </p>
        </div>
      )}

      {showForm && (
        <section className="rounded-lg border border-neutral-3 bg-white p-6">
          <h2 className="text-base font-medium text-neutral-10">
            {record ? 'Cập nhật hồ sơ xác minh' : 'Xác minh hành nghề'}
          </h2>
          <p className="mt-1 mb-5 text-sm text-neutral-6">
            {record ? 'Gửi lại sẽ đưa hồ sơ về trạng thái chờ duyệt' : STATUS_META.none.desc}
          </p>
          {verificationForm}
        </section>
      )}
    </div>
  )
}
