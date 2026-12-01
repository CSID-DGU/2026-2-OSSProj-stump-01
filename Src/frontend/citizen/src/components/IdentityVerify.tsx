import { useState, type KeyboardEvent } from 'react'
import { api, ApiError, type IdentityInput } from '../lib/api'

// 본인인증 칸 (가입, 내 정보에서 다시 인증)
// 실제 휴대폰 본인인증은 인증 업체와 계약이 있어야 해서, 지금은 "시험용 인증"이다. 흐름(방법 고르기 → 정보 입력 → 확인)만
// 실제와 비슷하게 보여 주고, 문자·앱 알림은 보내지 않는다. 마지막에 서버의 가짜 인증(POST /auth/identity/mock)이 거래 번호를 준다.
// 실서비스에서는 이 자리에 인증 업체 창을 띄운다. 업체·통신사의 이름이나 로고는 흉내 내지 않는다.
// 인증이 끝나면 onVerified(거래 번호, 인증한 값)를 부른다. 거래 번호는 10분 동안 쓸 수 있다.

const PHONE_RE = /^01\d{8,9}$/ // 하이픈 없이 숫자만 (서버가 저장할 때 010-1234-5678 형식으로 맞춘다)
const PHONE_MAX_DIGITS = 11
const CODE_LENGTH = 6
const CODE_RE = new RegExp(`^\\d{${CODE_LENGTH}}$`)

type Method = 'app' | 'sms'

const METHODS: { id: Method; title: string; detail: string; requestLabel: string; confirmLabel: string }[] = [
  { id: 'app', title: '앱으로 인증', detail: '휴대폰에 온 알림에서 확인해요', requestLabel: '인증 요청하기', confirmLabel: '앱에서 확인했어요' },
  { id: 'sms', title: '문자로 인증', detail: `문자로 받은 숫자 ${CODE_LENGTH}자리를 넣어요`, requestLabel: '인증번호 받기', confirmLabel: '인증번호 확인' },
]

type Props = {
  onVerified: (identityToken: string, who: IdentityInput) => void
  /** 마지막 확인 버튼 글자. 없으면 방법에 맞는 기본 글자 */
  buttonLabel?: string
}

export default function IdentityVerify({ onVerified, buttonLabel }: Props) {
  const [methodId, setMethodId] = useState<Method | null>(null)
  const [requested, setRequested] = useState(false) // 인증 요청(문자 발송)을 흉내 낸 다음인지
  const [name, setName] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [verified, setVerified] = useState<IdentityInput | null>(null)

  const method = METHODS.find((m) => m.id === methodId)
  const infoReady = name.trim() !== '' && /^\d{4}-\d{2}-\d{2}$/.test(birthDate) && PHONE_RE.test(phone)
  const confirmReady = methodId === 'app' || CODE_RE.test(code)

  function startOver() {
    setVerified(null)
    setMethodId(null)
    setRequested(false)
    setCode('')
    setError('')
  }

  function request() {
    if (!infoReady) return
    setError('')
    setCode('')
    setRequested(true)
  }

  async function confirm() {
    if (!confirmReady || sending) return
    setError('')
    setSending(true)
    try {
      const who = { name: name.trim(), birthDate, phone }
      const { identityToken } = await api.mockIdentity(who)
      setVerified(who)
      onVerified(identityToken, who)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '본인인증을 하지 못했어요. 잠시 뒤 다시 해 주세요.')
    } finally {
      setSending(false)
    }
  }

  // 입력칸에서 Enter 를 누르면 바깥 폼을 제출하지 않고 이 칸의 다음 단계를 한다
  function onEnter(action: () => void) {
    return (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      action()
    }
  }

  if (verified) {
    return (
      <div className="tc-field">
        <span className="tc-field__label">본인인증</span>
        <p className="body identity-done">
          인증했어요 · {verified.name} · {verified.birthDate} · {verified.phone}
        </p>
        <button type="button" className="tc-link tc-link--muted identity-again" onClick={startOver}>
          다시 인증하기
        </button>
      </div>
    )
  }

  return (
    <fieldset className="identity-box">
      <legend className="tc-field__label">{method ? `본인인증 (${method.title})` : '본인인증 방법을 골라 주세요'}</legend>
      <p className="micro identity-note">
        <strong>시험용 인증이에요.</strong> 실제 문자나 앱 알림은 가지 않고 본인 확인 효력도 없어요. 주민등록번호는 받지 않아요.
      </p>

      {!method &&
        METHODS.map((m) => (
          <button key={m.id} type="button" className="identity-method" onClick={() => setMethodId(m.id)}>
            <span className="label-lg">{m.title}</span>
            <span className="caption identity-note">{m.detail}</span>
          </button>
        ))}

      {method && !requested && (
        <>
          <div className="tc-field">
            <label className="tc-field__label" htmlFor="identity-name">
              이름
            </label>
            <input
              id="identity-name"
              className={name ? 'tc-field__input is-filled' : 'tc-field__input'}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={onEnter(request)}
            />
          </div>
          <div className="tc-field">
            <label className="tc-field__label" htmlFor="identity-birth">
              생년월일
            </label>
            <input
              id="identity-birth"
              className={birthDate ? 'tc-field__input is-filled' : 'tc-field__input'}
              type="date"
              autoComplete="bday"
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              onKeyDown={onEnter(request)}
            />
          </div>
          <div className={phone && !PHONE_RE.test(phone) ? 'tc-field tc-field--error' : 'tc-field'}>
            <label className="tc-field__label" htmlFor="identity-phone">
              휴대폰 번호
            </label>
            <input
              id="identity-phone"
              className={phone ? 'tc-field__input is-filled' : 'tc-field__input'}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="01012345678"
              value={phone}
              // 하이픈·빈칸을 넣거나 붙여 넣어도 숫자만 남긴다
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, PHONE_MAX_DIGITS))}
              onKeyDown={onEnter(request)}
            />
            {phone && !PHONE_RE.test(phone) ? (
              <span className="tc-field__error">휴대폰 번호를 끝까지 써 주세요. 예: 01012345678</span>
            ) : (
              <span className="tc-field__help">- 없이 숫자만 써 주세요.</span>
            )}
          </div>
          <button type="button" className="tc-btn tc-btn--ink" disabled={!infoReady} onClick={request}>
            {method.requestLabel}
          </button>
          <button type="button" className="tc-link tc-link--muted identity-again" onClick={startOver}>
            다른 방법 고르기
          </button>
        </>
      )}

      {method && requested && (
        <>
          {method.id === 'sms' ? (
            <div className="tc-field">
              <label className="tc-field__label" htmlFor="identity-code">
                인증번호 {CODE_LENGTH}자리
              </label>
              <input
                id="identity-code"
                className={code ? 'tc-field__input is-filled' : 'tc-field__input'}
                inputMode="numeric"
                autoComplete="off"
                maxLength={CODE_LENGTH}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                onKeyDown={onEnter(confirm)}
              />
              <span className="tc-field__help">
                시험용이라 문자는 가지 않아요. 아무 숫자 {CODE_LENGTH}자리를 넣어 주세요.
              </span>
            </div>
          ) : (
            <p className="body" role="status">
              {phone} 휴대폰으로 알림을 보낸 것으로 해요. 시험용이라 실제 알림은 없으니 아래 버튼을 눌러 주세요.
            </p>
          )}
          {error && (
            <p className="tc-field__error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="tc-btn tc-btn--ink" disabled={!confirmReady || sending} onClick={confirm}>
            {sending ? '인증하는 중' : (buttonLabel ?? method.confirmLabel)}
          </button>
          <button type="button" className="tc-link tc-link--muted identity-again" onClick={() => setRequested(false)}>
            입력한 정보 고치기
          </button>
        </>
      )}
    </fieldset>
  )
}
