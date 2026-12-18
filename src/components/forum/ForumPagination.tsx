import { Pagination } from 'antd'
import { useSearchParams } from 'react-router'
import { readPage } from './readPage'

interface Props {
  total: number
  pageSize: number
}

export const ForumPagination = ({ total, pageSize }: Props) => {
  const [params, setParams] = useSearchParams()
  if (total <= pageSize) return null

  const onChange = (page: number) => {
    const next = new URLSearchParams(params)
    if (page > 1) next.set('page', String(page))
    else next.delete('page')
    setParams(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="mt-6 flex justify-center">
      <Pagination
        current={readPage(params)}
        pageSize={pageSize}
        total={total}
        showSizeChanger={false}
        onChange={onChange}
      />
    </div>
  )
}
