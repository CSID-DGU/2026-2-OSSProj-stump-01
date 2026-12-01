import { useState, type FormEvent } from 'react'
import TopBar from '../components/TopBar'
import { api, ApiError } from '../lib/api'
import { updateSignedInUser, useAuth } from '../store/authStore'
import './AuthPages.css'

const ADDRESS_MAX = 200
const PHONE_MAX_DIGITS = 11
const POSTAL_RE = /^\d{5}$/
const PHONE_RE = /^01\d{8,9}$/

// 내 정보 (나 → 내 정보)
// - 이름·생년월일: 돌보미 신청 때 적은 값을 보여 준다(다음 신청 때 바꿀 수 있다).
// - 휴대폰·주소: 여기서 고친다. 이미 낸 신청서에 적힌 값은 그대로다.
export default function ProfilePage() {
  const auth = useAuth()
  const user = auth.status === 'signed-in' ? auth.user : null
  const savedPhone = (user?.profile.phone ?? '').replace(/\D/g, '')
  const [phone, setPhone] = useState(savedPhone)
  const [postalCode, setPostalCode] = useState(user?.profile.postalCode ?? '')
  const [address, setAddress] = useState(user?.profile.address ?? '')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  if (!user) return null
  const { profile } = user
  const phoneChanged = phone !== savedPhone
  const addressChanged = postalCode.trim() !== (profile.postalCode ?? '') || address.trim() !== (profile.address ?? '')
  const phoneOk = !phoneChanged || PHONE_RE.test(phone)
  const addressOk = !addressChanged || (POSTAL_RE.test(postalCode.trim()) && address.trim() !== '')
  const canSave = (phoneChanged || addressChanged) && phoneOk && addressOk

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!canSave) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      updateSignedInUser(
        await api.updateMe({
          ...(phoneChanged ? { phone } : {}),
          ...(addressChanged ? { postalCode: postalCode.trim(), address: address.trim() } : {}),
        }),
      )
      setMessage('고쳤어요. 앞으로 내는 신청서에 이 정보가 채워져요.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '고치지 못했어요.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="app-shell tc-screen">
      <TopBar title="내 정보" kind="back" />
      <div className="page auth-form">
        <section className="tc-field">
          <h2 className="tc-section-title">신청인 정보</h2>
          {profile.realName ? (
            <ul className="tc-rows">
              <li className="tc-row">
                <span>이름</span>
                <span className="tc-row__value">{profile.realName}</span>
              </li>
              <li className="tc-row">
                <span>생년월일</span>
                <span className="tc-row__value">{profile.birthDate}</span>
              </li>
            </ul>
          ) : (
            <p className="body">이름과 생년월일은 돌보미를 신청할 때 적어요.</p>
          )}
          {profile.realName && <p className="micro profile-note">다음 돌보미 신청 때 바꿀 수 있어요.</p>}
        </section>

        <form className="tc-field" onSubmit={save} noValidate>
          <h2 className="tc-section-title">연락처와 주소</h2>
          <div className={phoneOk ? 'tc-field' : 'tc-field tc-field--error'}>
            <label className="tc-field__label" htmlFor="profile-phone">
              휴대폰 번호
            </label>
            <input
              id="profile-phone"
              className={phone ? 'tc-field__input is-filled' : 'tc-field__input'}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, PHONE_MAX_DIGITS))}
            />
            {phoneOk ? (
              <span className="tc-field__help">- 없이 숫자만 써 주세요.</span>
            ) : (
              <span className="tc-field__error">휴대폰 번호를 끝까지 써 주세요.</span>
            )}
          </div>
          <div className={postalCode && !POSTAL_RE.test(postalCode.trim()) ? 'tc-field tc-field--error' : 'tc-field'}>
            <label className="tc-field__label" htmlFor="profile-postal">
              우편번호
            </label>
            <input
              id="profile-postal"
              className={postalCode ? 'tc-field__input is-filled' : 'tc-field__input'}
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={5}
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
            />
            {postalCode && !POSTAL_RE.test(postalCode.trim()) && <span className="tc-field__error">숫자 5자리로 써 주세요.</span>}
          </div>
          <div className="tc-field">
            <label className="tc-field__label" htmlFor="profile-address">
              주소
            </label>
            <input
              id="profile-address"
              className={address ? 'tc-field__input is-filled' : 'tc-field__input'}
              autoComplete="street-address"
              maxLength={ADDRESS_MAX}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <span className="tc-field__help">이미 낸 신청서의 정보는 바뀌지 않아요.</span>
          </div>
          <button className="tc-btn tc-btn--ink" type="submit" disabled={!canSave || saving}>
            {saving ? '저장하는 중' : '저장'}
          </button>
        </form>

        {message && <p className="body">{message}</p>}
        {error && (
          <p className="tc-field__error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
