import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import EmailVerify from '../components/EmailVerify'
import TopBar from '../components/TopBar'
import { safeNext } from '../lib/safeNext'
import { api, ApiError } from '../lib/api'
import { signup, useAuth } from '../store/authStore'
import './AuthPages.css'

// 서버(openapi.yaml)와 같은 기준
const PASSWORD_MIN = 8
const PASSWORD_MAX = 72
const NICKNAME_MAX = 20
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// 회원가입 (시민 계정). 이메일·비밀번호·활동 이름만 받는다.
// 서버에 메일 계정이 있으면 이메일 인증번호를 확인해야 가입할 수 있다.
// 이름·생년월일·휴대폰·주소는 돌보미를 신청할 때 받는다. 단체 초대 코드 연결은 "우리 단체"에서 한다(#83).
export default function SignupPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))

  const [email, setEmail] = useState('')
  const [emailRequired, setEmailRequired] = useState(false)
  const [emailToken, setEmailToken] = useState('')
  const [password, setPassword] = useState('')
  const [nickname, setNickname] = useState('')
  const [over14, setOver14] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [touched, setTouched] = useState({ email: false, password: false })

  useEffect(() => {
    api.emailRequirement().then((r) => setEmailRequired(r.required), () => {})
  }, [])

  if (auth.status === 'signed-in') return <Navigate to={next} replace />

  const emailValid = EMAIL_RE.test(email.trim())
  const emailDone = !emailRequired || emailToken !== ''
  const ready =
    emailValid && emailDone && password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX && nickname.trim() !== '' && over14 && agreed

  // 입력 칸 아래에 바로 알려 주는 문제
  const emailProblem = touched.email && email && !emailValid ? '이메일 형식이 맞지 않아요. 예: name@example.com' : ''
  const passwordProblem =
    touched.password && password && password.length < PASSWORD_MIN ? `${PASSWORD_MIN}자 이상으로 써 주세요. 지금 ${password.length}자예요.` : ''

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready) return
    setError('')
    setSending(true)
    try {
      await signup({
        email: email.trim(),
        emailToken: emailToken || undefined,
        password,
        nickname: nickname.trim(),
        over14: true,
      })
      navigate(next, { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        setEmailRequired(true)
        setEmailToken('')
      }
      setError(signupErrorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="app-shell tc-screen">
      <TopBar title="회원가입" kind="close" />
      <form className="page auth-form signup" onSubmit={submit} noValidate>
        <div className="page-title">
          <h1 className="display">계정을 만들어요</h1>
          <p className="body">이름과 연락처는 돌보미를 신청할 때 적어요. 만 14세부터 가입할 수 있어요.</p>
        </div>

        <div className={emailProblem ? 'tc-field tc-field--error' : 'tc-field'}>
          <label className="tc-field__label" htmlFor="signup-email">
            이메일
          </label>
          <input
            id="signup-email"
            className={email ? 'tc-field__input is-filled' : 'tc-field__input'}
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            readOnly={emailToken !== ''}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, email: true }))}
          />
          {emailProblem && <span className="tc-field__error">{emailProblem}</span>}
          {emailToken && <span className="tc-field__help">이메일 인증을 마쳤어요.</span>}
        </div>

        {emailToken ? (
          <button type="button" className="tc-link tc-link--muted link-button" onClick={() => setEmailToken('')}>
            이메일 바꾸기
          </button>
        ) : (
          emailRequired && <EmailVerify email={emailValid ? email.trim() : ''} onVerified={setEmailToken} />
        )}

        <div className={passwordProblem ? 'tc-field tc-field--error' : 'tc-field'}>
          <label className="tc-field__label" htmlFor="signup-password">
            비밀번호
          </label>
          <input
            id="signup-password"
            className={password ? 'tc-field__input is-filled' : 'tc-field__input'}
            type="password"
            autoComplete="new-password"
            maxLength={PASSWORD_MAX}
            placeholder={`${PASSWORD_MIN}자 이상`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, password: true }))}
          />
          {passwordProblem ? (
            <span className="tc-field__error">{passwordProblem}</span>
          ) : (
            <span className="tc-field__help">
              {PASSWORD_MIN}자 이상 {PASSWORD_MAX}자 이하로 써 주세요.
            </span>
          )}
        </div>

        <div className="tc-field">
          <label className="tc-field__label" htmlFor="signup-nickname">
            활동 이름
          </label>
          <input
            id="signup-nickname"
            className={nickname ? 'tc-field__input is-filled' : 'tc-field__input'}
            type="text"
            autoComplete="nickname"
            maxLength={NICKNAME_MAX}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />
          <span className="tc-field__help">이야기와 응답에 이 이름이 보여요. {NICKNAME_MAX}자까지 쓸 수 있어요.</span>
        </div>

        <label className="tc-check">
          <input type="checkbox" checked={over14} onChange={(e) => setOver14(e.target.checked)} />
          <span>만 14세 이상입니다.</span>
        </label>
        <label className="tc-check">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>이용약관과 개인정보 처리방침에 동의합니다.</span>
        </label>

        {error && (
          <p className="tc-field__error" role="alert">
            {error}
          </p>
        )}

        <div className="page-bottom">
          <button className="tc-btn tc-btn--primary" type="submit" disabled={!ready || sending}>
            {sending ? '가입하는 중' : '가입하기'}
          </button>
          <Link className="tc-link tc-link--muted auth-switch" to={`/login${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`} replace>
            이미 계정이 있어요
          </Link>
        </div>
      </form>
    </div>
  )
}

function signupErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'EMAIL_NOT_VERIFIED') return '이메일 인증 시간이 지났어요. 인증번호를 다시 받아 주세요.'
    if (err.status === 409) return '이미 가입한 이메일이에요. 다른 이메일을 쓰거나 로그인해 주세요.'
    if (err.status === 400) return `입력한 내용을 다시 확인해 주세요. (${err.message})`
    if (err.status === 0) return err.message
  }
  return '가입하지 못했어요. 잠시 뒤 다시 해 주세요.'
}
