import { useRef, useState } from 'react'
import { api, ApiError, photoUrl } from '../lib/api'
import { squarePhoto } from '../lib/squarePhoto'
import { updateSignedInUser } from '../store/authStore'

// "나" 탭의 프로필 사진. 동그라미를 누르면 사진을 고른다. 사진은 본인 화면에만 보인다.
export default function ProfilePhoto({ url }: { url: string | null }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '이 사진은 쓸 수 없어요. 다른 사진을 골라 주세요.')
    } finally {
      setBusy(false)
    }
  }

  const upload = (file: File) => run(async () => updateSignedInUser(await api.setProfilePhoto(await squarePhoto(file))))
  const remove = () => run(async () => updateSignedInUser(await api.removeProfilePhoto()))

  return (
    <div className="me-photo">
      <button className="me-avatar" type="button" aria-label="프로필 사진 고르기" disabled={busy} onClick={() => input.current?.click()}>
        {url ? (
          <img src={photoUrl(url)} alt="내 프로필 사진" />
        ) : (
          // 기본 그림: 새싹을 단 사람
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="22" r="8" />
            <path d="M9 48c0-11 6.5-16 15-16s15 5 15 16z" />
            <path className="me-avatar__leaf" d="M24 15c0-6 4-9 10-9 0 6-4 9-10 9z" />
          </svg>
        )}
      </button>
      <button className="tc-link me-photo__action" type="button" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? '올리는 중' : url ? '사진 바꾸기' : '사진 넣기'}
      </button>
      {url && (
        <button className="tc-link tc-link--muted me-photo__action" type="button" disabled={busy} onClick={remove}>
          기본 그림으로
        </button>
      )}
      {error && (
        <span className="tc-field__error me-photo__error" role="alert">
          {error}
        </span>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) upload(file)
        }}
      />
    </div>
  )
}
