import { useRef, useState } from 'react'
import { api, ApiError, photoUrl } from '../lib/api'
import { squarePhoto } from '../lib/squarePhoto'
import { updateSignedInUser } from '../store/authStore'

// "나" 탭의 프로필 사진. 동그라미를 누르면 사진을 고른다. 사진은 본인 화면에만 보인다.
// 누를 수 있다는 건 오른쪽 아래 카메라 표시로 알린다(따로 "사진 넣기" 글자를 두지 않는다).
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
      <div className="me-avatar-wrap">
        <button className="me-avatar" type="button" aria-label={url ? '프로필 사진 바꾸기' : '프로필 사진 넣기'} disabled={busy} onClick={() => input.current?.click()}>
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
        <span className="me-avatar__badge" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </span>
      </div>
      {busy && (
        <span className="caption me-photo__status" role="status">
          올리는 중
        </span>
      )}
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
