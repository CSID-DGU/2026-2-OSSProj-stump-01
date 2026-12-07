// 홈의 "내 위치 확인" 버튼. 나무를 고르지 않고 지금 위치만 보내면, 서버가 내 나무 중 30m 안에 있는 나무를 찾아
// 오늘 도착 확인으로 남긴다. 그날 그 나무의 기록은 나중에 집에서 남겨도 '현장 확인'이 되고, 구청 검토 화면에도 시각이 보인다.
import { useState } from 'react'
import { api, ApiError, type NearbyArrival, type TreeArrival } from '../lib/api'
import { formatClockTime } from '../lib/date'
import { formatDistance } from '../lib/geo'
import { LOCATION_CHECK_DISTANCE_M, MAX_LOCATION_ACCURACY_M } from '../lib/siteCheck'

type Props = {
  done: { name: string; arrivedAt: string }[] // 오늘 이미 위치를 확인한 내 나무 (이른 시각순)
  onConfirmed: (arrivals: TreeArrival[]) => void // 확인된 나무를 홈 화면이 알도록
}

// 두 모습: 오늘 확인 전이면 안내 카드 + 버튼, 확인했으면 한 줄로 접힌다("다시 확인"으로 카드를 다시 펼 수 있다)
export default function ArrivalCheck({ done, onConfirmed }: Props) {
  const [again, setAgain] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<NearbyArrival | null>(null)
  const [accuracy, setAccuracy] = useState(0)
  const [error, setError] = useState('')

  function check() {
    if (busy) return
    setError('')
    setResult(null)
    if (!('geolocation' in navigator) || !window.isSecureContext) {
      setError('이 브라우저에서는 위치를 쓸 수 없어요. https 주소로 열었는지 확인해 주세요.')
      return
    }
    setBusy(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const at = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) }
        try {
          const r = await api.checkMyLocation(at)
          setAccuracy(at.accuracy)
          setResult(r)
          if (r.result === 'confirmed') {
            onConfirmed(r.arrivals)
            setAgain(false)
          }
        } catch (e) {
          setError(e instanceof ApiError && e.status === 0 ? e.message : '위치를 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.')
        } finally {
          setBusy(false)
        }
      },
      (e) => {
        setBusy(false)
        setError(e.code === e.PERMISSION_DENIED ? '위치 권한을 허용해야 확인할 수 있어요.' : '지금 위치를 찾지 못했어요. 잠시 뒤 다시 눌러 주세요.')
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    )
  }

  // 확인 후: 한 줄
  if (done.length > 0 && !again) {
    return (
      <div className="arrival-done" role="status">
        <svg className="arrival-done__icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5 10 17.5 19 7.5" />
        </svg>
        <span className="arrival-done__text">
          오늘 {formatClockTime(done[0]!.arrivedAt)} 위치 확인됨 · {done.map((d) => d.name).join(', ')}
        </span>
        <button className="tc-link" type="button" onClick={() => setAgain(true)}>
          다시 확인
        </button>
      </div>
    )
  }

  return (
    <section className="arrival-card" aria-labelledby="home-arrival">
      <h2 id="home-arrival" className="arrival-card__title">
        나무 앞이라면 위치부터 확인해요
      </h2>
      <p className="caption home-muted">집에서 기록해도 '현장 확인'이 되고, 구청이 검토할 때도 보여요.</p>
      <button className="tc-btn tc-btn--outline" type="button" onClick={check} disabled={busy}>
        {busy ? '위치 찾는 중' : '내 위치 확인하기'}
      </button>
      <div role="status" aria-live="polite">
        {result?.result === 'far' && result.nearest && (
          <p className="body">
            가장 가까운 내 나무({result.nearest.name})까지 약 {formatDistance(result.nearest.distanceM)}예요. 나무 {LOCATION_CHECK_DISTANCE_M}m 안에서 다시 눌러 주세요.
          </p>
        )}
        {result?.result === 'blurry' && (
          <p className="body">
            위치 오차가 약 {accuracy}m로 커서(
            {MAX_LOCATION_ACCURACY_M}m 넘음) 확인할 수 없어요. 하늘이 트인 곳에서 다시 눌러 주세요.
          </p>
        )}
        {result?.result === 'no_trees' && <p className="body">오늘 돌볼 수 있는 나무가 없어요. 활동 기간을 확인해 주세요.</p>}
      </div>
      <p className="caption home-muted">내 나무 {LOCATION_CHECK_DISTANCE_M}m 안에서 눌러 주세요. 위치는 확인에만 쓰고 저장하지 않아요.</p>
      {error && (
        <p className="tc-field__error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
