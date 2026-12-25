// import React from 'react';
// import ReactQuill from 'react-quill-new';
// import 'react-quill-new/dist/quill.snow.css';
// interface EditorProps {
//   value?: string;
//   onChange?: (value: string) => void;
//   placeholder?: string;
// }
// const Editor: React.FC<EditorProps> = ({ value, onChange, placeholder }) => (
//   <ReactQuill
//     theme="snow"
//     value={value}
//     onChange={onChange}
//     placeholder={placeholder}
//     style={{ height: '100%' }}
//   />
// );
// export default Editor;
import React, { useCallback, useMemo, useRef } from 'react'
import { message } from 'antd'
import ReactQuill from 'react-quill-new'
import 'react-quill-new/dist/quill.snow.css'

import { ApiError } from '@/services/httpClient'
import './style.css'

// Same limits as the server's inline-image upload.
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const IMAGE_MAX_BYTES = 10 * 1024 * 1024
const IMAGE_TOO_LARGE = 'Ảnh phải nhỏ hơn 10 MB'

// Định nghĩa type cho Quill
interface QuillInstance {
  getSelection(): { index: number; length: number } | null
  insertEmbed(index: number, type: string, value: string): void
}

interface EditorProps {
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
  onImageUpload?: (file: File) => Promise<string> // Callback để upload ảnh
}

const Editor: React.FC<EditorProps> = ({ value, onChange, placeholder, onImageUpload }) => {
  const quillRef = useRef<ReactQuill>(null)

  // Xử lý upload ảnh
  const imageHandler = useCallback(() => {
    const input = document.createElement('input')
    input.setAttribute('type', 'file')
    input.setAttribute('accept', IMAGE_TYPES.join(','))
    input.click()

    input.onchange = async () => {
      const file = input.files?.[0]
      if (file && onImageUpload && quillRef.current) {
        if (!IMAGE_TYPES.includes(file.type)) {
          void message.error('Chỉ hỗ trợ ảnh JPG, PNG, WebP hoặc GIF')
          return
        }
        if (file.size > IMAGE_MAX_BYTES) {
          void message.error(IMAGE_TOO_LARGE)
          return
        }
        try {
          // Upload ảnh và nhận URL
          const imageUrl = await onImageUpload(file)

          // Chèn ảnh vào editor
          const quill = quillRef.current.getEditor() as QuillInstance
          const range = quill.getSelection()
          if (range) {
            quill.insertEmbed(range.index, 'image', imageUrl)
          }
        } catch (error) {
          const tooLarge = error instanceof ApiError && error.statusCode === 413
          void message.error(
            tooLarge
              ? IMAGE_TOO_LARGE
              : error instanceof ApiError
                ? error.message
                : 'Không thể tải ảnh lên. Vui lòng thử lại.',
          )
        }
      }
    }
  }, [onImageUpload])

  // Cấu hình modules
  const modules = useMemo(
    () => ({
      toolbar: {
        container: [
          [{ header: [1, 2, 3, 4, 5, 6, false] }],
          ['bold', 'italic', 'underline', 'strike'],
          [{ color: [] }, { background: [] }],
          [{ script: 'sub' }, { script: 'super' }],
          ['blockquote', 'code-block'],
          [{ list: 'ordered' }, { list: 'bullet' }],
          [{ indent: '-1' }, { indent: '+1' }],
          [{ align: [] }],
          // Chỉ hiện nút chèn ảnh khi caller cung cấp onImageUpload (tránh nút
          // "chết" ở các Editor không hỗ trợ upload).
          onImageUpload ? ['link', 'image'] : ['link'],
          ['clean'],
        ],
        handlers: {
          image: imageHandler,
        },
      },
    }),
    [imageHandler, onImageUpload],
  )

  // Cấu hình formats
  const formats = [
    'header',
    'font',
    'size',
    'bold',
    'italic',
    'underline',
    'strike',
    'color',
    'background',
    'script',
    'blockquote',
    'code-block',
    'list',
    'indent',
    'align',
    'link',
    'image',
    'video',
  ]

  return (
    <ReactQuill
      ref={quillRef}
      theme="snow"
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      modules={modules}
      formats={formats}
    />
  )
}

export default Editor
