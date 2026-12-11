import { useState, type KeyboardEvent } from 'react'
import { api, ApiError } from '../lib/api'

// 가입 전 이메일 인증 칸. 번호 받기 → 6자리 입력 → 확인. 확인되면 onVerified(토큰)를 부른다.
// 서버에 메일 계정이 설정된 경우에만 보인다(GET /auth/email).

const CODE_LENGTH = 6
const CODE_RE = new RegExp(`^\\d{${CODE_LENGTH}}$`)

type Props = {
  /** 형식이 맞는 이메일. 아니면 빈 문자열 */
  email: string
  onVerified: (emailToken: string) => void
}

export default function EmailVerify({ email, onVerified }: Props) {
  const [sentTo, setSentTo] = useState('') // 번호를 보낸 주소. 주소를 고치면 다시 받는다
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sent = sentTo !== '' && sentTo === email

  async function run(action: () => Promise<void>) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const send = () =>
    run(async () => {
      await api.sendEmailCode(email)
      setSentTo(email)
      setCode('')
    })

  const confirm = () => {
    if (!CODE_RE.test(code)) return
    void run(async () => onVerified((await api.verifyEmailCode(email, code)).emailToken))
  }

  // 입력칸에서 Enter 를 누르면 바깥 폼을 제출하지 않고 확인을 한다
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    confirm()
  }

  return (
    <div className="tc-field">
      {sent && (
        <>
          <label className="tc-field__label" htmlFor="signup-email-code">
            인증번호 {CODE_LENGTH}자리
          </label>
          <input
            id="signup-email-code"
            className={code ? 'tc-field__input is-filled' : 'tc-field__input'}
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
            onKeyDown={onKeyDown}
          />
          <span className="tc-field__help">메일로 보냈어요. 안 보이면 스팸함도 확인해 주세요. 10분 동안 쓸 수 있어요.</span>
          <button type="button" className="tc-btn tc-btn--ink" disabled={!CODE_RE.test(code) || busy} onClick={confirm}>
            인증번호 확인
          </button>
        </>
      )}
      <button
        type="button"
        className={sent ? 'tc-link tc-link--muted link-button' : 'tc-btn tc-btn--ink'}
        disabled={!email || busy}
        onClick={() => void send()}
      >
        {busy && !sent ? '보내는 중' : sent ? '번호 다시 받기' : '인증번호 받기'}
      </button>
      {error && (
        <p className="tc-field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'CODE_MISMATCH') return '인증번호가 맞지 않아요.'
    if (err.code === 'CODE_EXPIRED') return '인증번호를 쓸 수 없어요. 번호를 다시 받아 주세요.'
    if (err.status === 409) return '이미 가입한 이메일이에요. 로그인해 주세요.'
    if (err.status === 429) return '잠시 뒤에 다시 받아 주세요. 번호는 1분에 한 번 보낼 수 있어요.'
    if (err.status === 0) return err.message
  }
  return '인증 메일을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.'
}
