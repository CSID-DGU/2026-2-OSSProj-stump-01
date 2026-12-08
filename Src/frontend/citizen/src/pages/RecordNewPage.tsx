import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import TopBar from '../components/TopBar'
import ChoiceGroup from '../components/ChoiceGroup'
import PhotoPicker, { type PickedPhoto } from '../components/PhotoPicker'
import SessionsField from '../components/SessionsField'
import RecordSaved from './RecordSaved'
import {
  ACTIVITY_OPTIONS,
  MAX_PHOTOS,
  NOTE_MAX_LENGTH,
  NOTE_MIN_LENGTH,
  REPORT_TYPES,
  reportLabel,
  type ReportCategory,
} from '../content/recordOptions'
import { api, ApiError, type ApiRecord, type TimeSession } from '../lib/api'
import { useAuth } from '../store/authStore'
import { formatClockTime, formatKoreanDate, todayKey } from '../lib/date'
import { formatDistance } from '../lib/geo'
import { myActiveTrees } from '../lib/homeSummary'
import { checkSite, LOCATION_CHECK_DISTANCE_M, MAX_LOCATION_ACCURACY_M } from '../lib/siteCheck'
import { defaultSession, nowMinuteOfDay, sessionProblem, sortSessions } from '../lib/timeSessions'
import './RecordNewPage.css'

type Mode = 'activity' | 'report'
type Located = { lat: number; lng: number; accuracy: number }
type TreeOption = { id: number; name: string; agency: string; mine: boolean } // mine: 내가 돌보는 나무

// 날짜별 활동 기록·이상 신고 화면 (#39, API #5)
// 주소 예: /records/new (돌봄)  /records/new?type=report&tree=2 (2번 나무 신고)
// - 돌봄 기록은 내가 돌보는 나무에만 쓸 수 있다 (서버 403). 날짜는 서버가 오늘로 정한다.
// - 신고는 로그인한 시민이면 어느 나무든 할 수 있다 (나무 상세에서 ?tree= 로 넘어온다).
export default function RecordNewPage() {
  const [params, setParams] = useSearchParams()
  const mode: Mode = params.get('type') === 'report' ? 'report' : 'activity'
  const auth = useAuth()
  // 돌봄 기록은 돌보미 교육을 마친 뒤에 쓸 수 있다. 신고는 교육과 상관없다
  const educationBlocked = mode === 'activity' && auth.status === 'signed-in' && auth.user.educationRequired
  const urlTreeId = Number(params.get('tree')) || null

  // 나무 목록과 이번 달 기록한 날 (저장 뒤 "이번 달 N일째" 계산용)
  const [trees, setTrees] = useState<TreeOption[] | null>(null)
  const [monthDays, setMonthDays] = useState<Set<string>>(new Set())
  // 오늘 이미 활동을 기록한 나무 (나무마다 하루 1건, #198)
  const [recordedToday, setRecordedToday] = useState<Set<number>>(new Set())
  const [arrivedToday, setArrivedToday] = useState<Map<number, string>>(new Map()) // 나무 → 오늘 도착 확인 시각
  const [loadError, setLoadError] = useState('')

  const [treeIds, setTreeIds] = useState<number[]>([])
  const [photos, setPhotos] = useState<PickedPhoto[]>([])
  const [note, setNote] = useState('')
  const [activities, setActivities] = useState<string[]>([])
  const [sessions, setSessions] = useState<TimeSession[]>(() => [defaultSession(nowMinuteOfDay())])
  const [reportType, setReportType] = useState<ReportCategory[]>([])
  const [location, setLocation] = useState<Located | null>(null)
  const [locating, setLocating] = useState(false)
  const [locationMessage, setLocationMessage] = useState('')
  // 현장 확인에 쓸 나무 좌표 (위치를 확인한 뒤 고른 나무의 상세에서 받는다)
  const [treeSpot, setTreeSpot] = useState<{ treeId: number; lat: number; lng: number } | null>(null)

  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<{ record: ApiRecord; tree: TreeOption; daysBefore: number; daysAfter: number } | null>(null)

  const date = todayKey()

  useEffect(() => {
    let alive = true
    Promise.all([
      api.myApplications(),
      api.myRecords(),
      urlTreeId ? api.tree(urlTreeId).catch(() => null) : Promise.resolve(null),
      api.arrivalsToday().catch(() => ({ arrivals: [] })), // 못 받아도 저장할 때 서버가 도착 확인을 본다
    ])
      .then(([apps, recs, urlTree, arrivals]) => {
        if (!alive) return
        const mine: TreeOption[] = myActiveTrees(apps.applications, recs.records, date).map((t) => ({
          id: t.id,
          name: t.name,
          agency: apps.applications.find((a) => a.tree.id === t.id)?.tree.district ?? '',
          mine: true,
        }))
        // 신고하려고 들어온 나무가 내 나무가 아니면 목록 맨 앞에 더한다
        const list =
          urlTree && !mine.some((t) => t.id === urlTree.id)
            ? [{ id: urlTree.id, name: urlTree.name, agency: urlTree.agency, mine: false }, ...mine]
            : mine
        setTrees(list)
        setMonthDays(new Set(recs.records.filter((r) => r.type === 'activity' && r.activityDate).map((r) => r.activityDate as string)))
        setArrivedToday(new Map(arrivals.arrivals.map((a) => [a.treeId, a.arrivedAt])))
        setRecordedToday(new Set(recs.records.filter((r) => r.type === 'activity' && r.activityDate === date).map((r) => r.tree.id)))
        const first = (urlTreeId && list.find((t) => t.id === urlTreeId)) || list.find((t) => t.mine) || list[0]
        if (first) setTreeIds([first.id])
      })
      .catch((e) => {
        if (alive) setLoadError(e instanceof ApiError ? e.message : '내 나무를 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [urlTreeId, date])

  // 위치를 확인했으면 고른 나무의 좌표를 받아 둔다 (나무까지 거리를 화면에서 바로 보여 주려고)
  const pickedTreeId = treeIds[0]
  useEffect(() => {
    if (mode !== 'activity' || !location || !pickedTreeId || treeSpot?.treeId === pickedTreeId) return
    let alive = true
    api
      .tree(pickedTreeId)
      .then((t) => {
        if (alive) setTreeSpot({ treeId: t.id, lat: t.location.lat, lng: t.location.lng })
      })
      .catch(() => {}) // 못 받으면 거리 없이 두고, 판정은 저장할 때 서버가 한다
    return () => {
      alive = false
    }
  }, [mode, location, pickedTreeId, treeSpot?.treeId])

  if (saved) {
    return <RecordSaved record={saved.record} treeName={saved.tree.name} agency={saved.tree.agency} daysBefore={saved.daysBefore} daysAfter={saved.daysAfter} />
  }

  // 돌봄 기록은 내 나무에만, 신고는 아무 나무에나
  const options = (trees ?? []).filter((t) => mode === 'report' || t.mine)
  const tree = options.find((t) => t.id === treeIds[0])
  // 현장 확인 미리 보기: 나무까지 거리와 통과 여부 (최종 판정은 저장할 때 서버)
  const site = location && treeSpot && treeSpot.treeId === tree?.id ? checkSite(location, treeSpot) : null
  const timeProblem = mode === 'activity' ? sessionProblem(sessions, nowMinuteOfDay()) : null
  const alreadyToday = mode === 'activity' && !!tree && recordedToday.has(tree.id)
  const arrivedAt = tree ? arrivedToday.get(tree.id) : undefined

  const missing: string[] = []
  if (!tree) missing.push('나무')
  if (mode === 'activity') {
    if (activities.length === 0) missing.push('한 일')
    if (timeProblem) missing.push('활동 시간대')
    // 기록 검증(#13): 사진은 늘 필요하다. 위치는 확인되면 '현장 확인'으로 남는다
    if (photos.length === 0) missing.push('사진')
    if (note.trim().length < NOTE_MIN_LENGTH) missing.push(`한 일 설명 ${NOTE_MIN_LENGTH}자 이상`)
  } else {
    if (reportType.length === 0) missing.push('신고 유형')
    if (photos.length === 0) missing.push('사진')
  }

  function switchMode(next: Mode) {
    const nextParams = new URLSearchParams(params)
    if (next === 'report') nextParams.set('type', 'report')
    else nextParams.delete('type')
    setParams(nextParams, { replace: true })
    setError('')
  }

  function findMyLocation() {
    // 위치를 못 쓸 때: 신고는 나무 위치로 보내고, 활동 기록은 '위치 확인 안 됨'으로 저장한다(#13)
    const fallback = mode === 'activity' ? "저장은 되지만 '위치 확인 안 됨'으로 남아요." : '나무 위치로 보낼게요.'
    if (!('geolocation' in navigator)) {
      setLocationMessage(`이 브라우저는 위치를 알려 주지 않아요. ${fallback}`)
      return
    }
    setLocating(true)
    setLocationMessage('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) })
        setLocating(false)
      },
      () => {
        setLocating(false)
        setLocationMessage(`위치를 가져오지 못했어요. ${fallback}`)
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  async function submit() {
    if (missing.length > 0 || alreadyToday || !tree || sending) return
    setSending(true)
    setError('')
    try {
      const files = photos.map((p) => p.file)
      const record =
        mode === 'activity'
          ? await api.createRecord({
              type: 'activity',
              treeId: tree.id,
              activityKinds: activities,
              sessions: sortSessions(sessions),
              memo: note.trim(),
              photos: files,
              ...(location && { lat: location.lat, lng: location.lng, accuracy: location.accuracy }), // 나무 근처 확인에만 쓰고 서버가 저장하지 않는다
            })
          : await api.createRecord({
              type: 'report',
              treeId: tree.id,
              category: reportType[0],
              memo: note.trim(),
              photos: files,
              ...(location && { lat: location.lat, lng: location.lng }),
            })
      const daysBefore = monthDays.size
      const day = record.activityDate ?? date
      const daysAfter = record.type === 'activity' && !monthDays.has(day) ? daysBefore + 1 : daysBefore
      setSaved({ record, tree, daysBefore, daysAfter })
    } catch (err) {
      setError(recordErrorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="app-shell tc-screen">
      <TopBar title="기록하기" kind="close" />

      <div className="record-tabs">
        <div className="tc-tabs" role="tablist" aria-label="기록 종류">
          <button className="tc-tab" role="tab" type="button" aria-selected={mode === 'activity'} onClick={() => switchMode('activity')}>
            돌봄
          </button>
          <button className="tc-tab" role="tab" type="button" aria-selected={mode === 'report'} onClick={() => switchMode('report')}>
            신고
          </button>
        </div>
      </div>

      <form
        className="page record-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="page-title">
          <h1 className="display">{mode === 'activity' ? '오늘 한 일을 남겨요' : '나무가 아파 보이면 알려 주세요'}</h1>
          <p className="body">
            {mode === 'activity'
              ? `${formatKoreanDate(date)} 기록이에요. 월말에 보고서로 묶어 구청에 낼 수 있어요.`
              : `신고는 공개되지 않고 ${tree?.agency || '관리청'} 담당자에게만 가요. 처리되면 알림으로 알려 드려요.`}
          </p>
        </div>

        {loadError && (
          <p className="tc-field__error" role="alert">
            {loadError}
          </p>
        )}
        {trees === null && !loadError && <p className="body record-muted">내 나무를 불러오는 중이에요.</p>}

        {educationBlocked ? (
          <div className="record-empty">
            <p className="body">돌보미 교육을 마쳐야 활동을 기록할 수 있어요. 교육 카드를 읽고 퀴즈를 통과하면 바로 기록할 수 있어요.</p>
            <Link className="tc-link" to="/education">
              돌보미 교육 받으러 가기
            </Link>
          </div>
        ) : trees !== null && options.length === 0 ? (
          <div className="record-empty">
            <p className="body">
              {mode === 'activity'
                ? '돌보는 나무가 있어야 활동을 기록할 수 있어요. 돌보미로 승인되면 여기에 나무가 나와요.'
                : '신고할 나무를 지도에서 골라 주세요. 나무 상세의 "나무가 아파 보여요"로 들어오면 돼요.'}
            </p>
            <Link className="tc-link" to="/map">
              지도에서 나무 찾기
            </Link>
          </div>
        ) : (
          trees !== null && (
            <>
              <ChoiceGroup
                label="어느 나무인가요"
                options={options.map((t) => t.id)}
                selected={treeIds}
                onChange={(next) => next.length > 0 && setTreeIds(next)}
                format={(id) => options.find((t) => t.id === id)?.name ?? ''}
              />

              {mode === 'activity' ? (
                <>
                  <ChoiceGroup label="한 일 (여러 개 고를 수 있어요)" options={ACTIVITY_OPTIONS} selected={activities} onChange={setActivities} multiple />
                  {alreadyToday && (
                    <p className="tc-field__error" role="alert">
                      오늘 이 나무 기록은 이미 남겼어요. 기록은 나무마다 하루 한 번이에요. 다른 나무를 골라 주세요.
                    </p>
                  )}
                  <SessionsField
                    sessions={sessions}
                    onChange={setSessions}
                    onAdd={() => setSessions([...sessions, defaultSession(nowMinuteOfDay())])}
                    problem={timeProblem}
                  />
                  <div className="tc-field">
                    <span className="tc-field__label">현장 확인</span>
                    {arrivedAt ? (
                      <>
                        <div className="tc-rows">
                          <div className="tc-row">
                            <span>도착 확인</span>
                            <span className="tc-row__value">오늘 {formatClockTime(arrivedAt)}</span>
                          </div>
                        </div>
                        <p className="body record-site record-site--ok" role="status">
                          오늘 나무 앞에서 도착 확인을 해 뒀어요. '현장 확인' 기록으로 남아요.
                        </p>
                      </>
                    ) : (
                      <>
                      <div className="tc-rows">
                        <div className="tc-row">
                          <span>{location ? '나무까지' : '위치 확인 전'}</span>
                          <span className={site && site.verdict !== 'near' ? 'tc-row__value tc-row__value--earth' : 'tc-row__value'}>
                            {!location ? '안 하면 위치 확인 안 됨으로 남아요' : site ? `약 ${formatDistance(site.distance)}` : '계산 중'}
                          </span>
                        </div>
                      </div>
                      {site && (
                        <p className={site.verdict === 'near' ? 'body record-site record-site--ok' : 'body record-site'} role="status">
                          {site.verdict === 'near' && "현장으로 확인됐어요. '현장 확인' 기록으로 남아요."}
                          {site.verdict === 'far' &&
                            `나무에서 ${LOCATION_CHECK_DISTANCE_M}m보다 멀어요. 나무 앞에서 다시 확인하거나, 이대로 저장하면 '위치 확인 안 됨'으로 남아요.`}
                          {site.verdict === 'blurry' &&
                            `위치 오차가 약 ${location!.accuracy}m로 커서(${MAX_LOCATION_ACCURACY_M}m 넘음) 현장인지 알 수 없어요. 이대로 저장하면 '위치 확인 안 됨'으로 남아요.`}
                        </p>
                      )}
                      <div className="tc-choices__list field-only">
                        <button type="button" className="tc-choice" onClick={findMyLocation} disabled={locating}>
                          {locating ? '위치 찾는 중' : location ? '위치 다시 확인' : '나무 앞에서 위치 확인하기'}
                        </button>
                      </div>
                      <span className="tc-field__help">
                        {locationMessage ||
                          (location
                            ? `내 위치 오차 약 ${location.accuracy}m · 위치는 확인에만 쓰고 저장하지 않아요.`
                            : `나무 ${LOCATION_CHECK_DISTANCE_M}m 안에서 위치가 확인되면 '현장 확인'으로 남아요. 나중에 집에서 기록하려면 나무 앞에서 '내 나무 찾아가기'의 도착 확인을 먼저 눌러 두세요. 아니면 '위치 확인 안 됨'으로 남아요. 위치는 확인에만 쓰고 저장하지 않아요.`)}
                      </span>
                      </>
                    )}
                  </div>
                  <PhotoPicker
                    label="사진 (꼭 필요해요)"
                    photos={photos}
                    onChange={setPhotos}
                    max={MAX_PHOTOS}
                    help="오늘 돌본 나무가 보이게 한 장 이상 올려 주세요."
                  />
                </>
              ) : (
                <>
                  <ChoiceGroup
                    label="무엇이 문제인가요"
                    options={REPORT_TYPES.map((t) => t.code)}
                    selected={reportType}
                    onChange={setReportType}
                    format={reportLabel}
                  />
                  <PhotoPicker label="사진 (꼭 필요해요)" photos={photos} onChange={setPhotos} max={MAX_PHOTOS} help="담당자가 현장에 가기 전에 상태를 볼 수 있게 한 장 이상 올려 주세요." />
                  <div className="tc-field">
                    <span className="tc-field__label">위치</span>
                    <div className="tc-rows">
                      <div className="tc-row">
                        <span>{location ? '내 위치' : '나무 위치'}</span>
                        <span className="tc-row__value">{location ? `오차 약 ${location.accuracy}m` : tree?.name ?? ''}</span>
                      </div>
                    </div>
                    {!location && (
                      <div className="tc-choices__list field-only">
                        <button type="button" className="tc-choice" onClick={findMyLocation} disabled={locating}>
                          {locating ? '위치 찾는 중' : '내 위치도 함께 보내기'}
                        </button>
                      </div>
                    )}
                    {locationMessage && <span className="tc-field__help">{locationMessage}</span>}
                  </div>
                </>
              )}

              <div className="tc-field">
                <label className="tc-field__label" htmlFor="record-note">
                  {mode === 'activity' ? `한 일 설명 (${NOTE_MIN_LENGTH}자 이상)` : '상황 설명 (선택)'}
                </label>
                <textarea
                  id="record-note"
                  className={note ? 'tc-field__input is-filled' : 'tc-field__input'}
                  value={note}
                  maxLength={NOTE_MAX_LENGTH}
                  placeholder={mode === 'activity' ? '보호틀 안 쓰레기를 줍고 흙을 골랐다' : '지지대가 줄기를 파고들어 있다'}
                  onChange={(e) => setNote(e.target.value)}
                />
                <span className="tc-field__count">
                  {note.length}/{NOTE_MAX_LENGTH}
                </span>
                {mode === 'activity' && <span className="tc-field__help">월간 보고서의 활동 내용에 들어가요.</span>}
              </div>

              {error && (
                <p className="tc-field__error" role="alert">
                  {error}
                </p>
              )}

              <div className="page-bottom">
                {missing.length > 0 && <p className="micro record-missing">아직 채우지 않은 것: {missing.join(', ')}</p>}
                <button className="tc-btn tc-btn--primary" type="submit" disabled={missing.length > 0 || alreadyToday || sending}>
                  {sending ? '올리는 중' : mode === 'activity' ? '기록 저장' : '신고 보내기'}
                </button>
              </div>
            </>
          )
        )}
      </form>
    </div>
  )
}

function recordErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return '이 나무의 승인된 돌보미만 활동을 기록할 수 있어요. 활동 기간도 확인해 주세요.'
    if (err.status === 400 && err.code === 'UPLOAD_ERROR') return '사진을 올리지 못했어요. jpg·png·webp·heic 사진을 한 장 10MB 이하로 올려 주세요.'
    if (err.status === 400 && err.code === 'PHOTO_REQUIRED') return '나무 사진을 한 장 이상 올려 주세요.'
    if (err.status === 400 && err.code === 'SESSION_IN_FUTURE') return '아직 오지 않은 시각은 적을 수 없어요. 시간대를 다시 확인해 주세요.'
    if (err.status === 409 && err.code === 'ALREADY_RECORDED') return '오늘 이 나무 기록은 이미 남겼어요. 기록은 나무마다 하루 한 번이에요.'
    if (err.status === 400) return '입력한 내용을 다시 확인해 주세요.'
    if (err.status === 0) return err.message
  }
  return '기록을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.'
}
