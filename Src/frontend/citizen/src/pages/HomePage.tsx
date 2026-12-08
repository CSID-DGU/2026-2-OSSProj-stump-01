import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import PageTitle from '../components/PageTitle'
import ArrivalCheck from '../components/ArrivalCheck'
import SpeciesIcon from '../components/SpeciesIcon'
import WeatherToday from '../components/WeatherToday'
import { formatMinutes } from '../content/recordOptions'
import { api, ApiError, type ApiRecord, type MyApplication, type TreeArrival } from '../lib/api'
import { currentMonthKey, todayKey } from '../lib/date'
import { daysBetween, myActiveTrees, summarizeMonth } from '../lib/homeSummary'
import { useAuth } from '../store/authStore'
import { refreshNotifications, useNotifications } from '../store/notificationStore'

// 이 날 수 넘게 기록이 없으면 나무 줄에 빨간 글씨로 알려 준다 (임시값, 팀 확정 전)
const QUIET_DAYS = 7

// 홈 화면 (#79): 오늘의 날씨·활동 추천 시간, 내가 돌보는 나무, 이번 달 활동 요약.
// 나이테(#44)는 이 화면에 더할 예정이다.
export default function HomePage() {
  const auth = useAuth()
  const nickname = auth.status === 'signed-in' ? auth.user.nickname : ''
  // 승인됐는데 돌보미 교육 전이면 활동을 기록할 수 없다(서버가 막는다). 교육으로 이어 준다
  const educationRequired = auth.status === 'signed-in' && auth.user.educationRequired
  const { unreadCount } = useNotifications()
  const today = todayKey()
  const month = Number(currentMonthKey().slice(5))

  const [applications, setApplications] = useState<MyApplication[] | null>(null)
  const [records, setRecords] = useState<ApiRecord[] | null>(null)
  const [arrivals, setArrivals] = useState<TreeArrival[]>([]) // 오늘 위치를 확인한 나무
  const [error, setError] = useState('')

  useEffect(() => {
    refreshNotifications() // 새 알림이 있으면 맨 위에 알려 준다 (#41)
    let alive = true
    Promise.all([api.myApplications(), api.myRecords(), api.arrivalsToday().catch(() => ({ arrivals: [] }))])
      .then(([a, r, today]) => {
        if (!alive) return
        setApplications(a.applications)
        setRecords(r.records)
        setArrivals(today.arrivals)
      })
      .catch((e) => {
        if (alive) setError(e instanceof ApiError ? e.message : '내 활동을 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [])

  const loaded = applications !== null && records !== null
  const trees = loaded ? myActiveTrees(applications, records, today) : []
  const summary = loaded ? summarizeMonth(records) : null
  const firstTree = trees[0]

  return (
    <div className="page home">
      <PageTitle
        title={summary && summary.activityDays > 0 ? `이번 달 ${summary.activityDays}일 돌봤어요` : `${nickname} 님, 안녕하세요`}
        description={trees.length > 0 ? `돌보는 나무 ${trees.length}그루` : '오늘 나무 곁에서 할 일을 확인해 보세요.'}
      />

      {educationRequired && (
        <Link className="menu__item home-alert" to="/education">
          <span className="home-alert__label">돌보미 교육을 마쳐야 활동을 기록할 수 있어요</span>
          <span className="tc-row__value tc-row__value--earth">교육 받기</span>
        </Link>
      )}

      {unreadCount > 0 && (
        // 누르는 줄인 걸 알 수 있게 '기록'·'나' 화면 메뉴처럼 테두리 + › 로 둔다
        <Link className="menu__item home-alert" to="/notifications" aria-label={`알림, 새 알림 ${unreadCount}개`}>
          <span className="home-alert__label">
            <svg className="home-alert__icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
            알림
          </span>
          <span className="home-alert__count">{unreadCount}</span>
        </Link>
      )}

      {/* 오늘의 날씨: 내 첫 나무 위치 기준, 나무가 없으면 서울시청 기준 */}
      <WeatherToday
        key={firstTree?.id ?? 0}
        treeId={firstTree?.id}
        placeLabel={firstTree ? `${firstTree.name} 기준` : '서울 기준'}
      />

      {error && (
        <p className="tc-field__error" role="alert">
          {error}
        </p>
      )}

      {/* 이번 달 활동 요약 */}
      {summary && (
        <section className="home-section" aria-labelledby="home-month">
          <h2 id="home-month" className="tc-section-title">
            {month}월 활동
          </h2>
          <div className="tc-rows">
            <div className="tc-row">
              <span>기록한 날</span>
              <span className="tc-row__value">{summary.activityDays}일</span>
            </div>
            <div className="tc-row">
              <span>활동 시간</span>
              <span className="tc-row__value">{formatMinutes(summary.activityMinutes)}</span>
            </div>
            <Link className="tc-row home-notice" to="/reports/new">
              <span>보고서에 아직 안 넣은 날</span>
              <span className={summary.notInReportDays > 0 ? 'tc-row__value tc-row__value--earth' : 'tc-row__value'}>
                {summary.notInReportDays}일
              </span>
            </Link>
            {summary.openReports > 0 && (
              <div className="tc-row">
                <span>처리 중인 내 신고</span>
                <span className="tc-row__value tc-row__value--earth">{summary.openReports}건</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 나무 앞에서 누르는 위치 확인: 오늘 도착으로 남아 기록이 '현장 확인'이 된다 */}
      {loaded && trees.length > 0 && !educationRequired && (
        <ArrivalCheck
          done={arrivals
            .flatMap((a) => {
              const t = trees.find((x) => x.id === a.treeId)
              return t ? [{ name: t.name, arrivedAt: a.arrivedAt }] : []
            })
            .sort((x, y) => x.arrivedAt.localeCompare(y.arrivedAt))}
          onConfirmed={(list) => setArrivals((prev) => [...prev.filter((p) => !list.some((l) => l.treeId === p.treeId)), ...list])}
        />
      )}

      {/* 내가 돌보는 나무 */}
      {loaded && (
        <section className="home-section" aria-labelledby="home-trees">
          <h2 id="home-trees" className="tc-section-title">
            내가 돌보는 나무
          </h2>
          {trees.length === 0 ? (
            <div className="home-empty">
              <p className="body home-muted">아직 돌보는 나무가 없어요. 지도에서 나무를 골라 돌보미를 신청해 보세요.</p>
              <Link className="tc-link" to="/map">
                지도에서 나무 고르기
              </Link>
            </div>
          ) : (
            <div className="menu">
              {trees.map((t) => {
                const gap = t.lastActivityDate ? daysBetween(t.lastActivityDate, today) : null
                const quiet = gap === null || gap >= QUIET_DAYS
                let meta = '이번 달 기록 없음'
                if (gap === 0) meta = '오늘 기록'
                else if (gap !== null) meta = `${gap}일 전 기록`
                const arrivedAt = arrivals.find((a) => a.treeId === t.id)?.arrivedAt
                // 줄 앞 잎 그림 + 아래 줄에 "누르면 이야기·나이테를 본다"는 안내
                return (
                  <Link key={t.id} className="menu__item home-tree" to={`/trees/${t.id}`}>
                    <span className="home-tree__body">
                      <SpeciesIcon species={t.species} />
                      <span className="home-tree__text">
                        <span className="tc-tree__name">{t.name}</span>
                        <span className="tc-tree__meta">
                          <span className={quiet && gap !== 0 ? 'tc-tree__meta--danger' : undefined}>{meta}</span>
                          {arrivedAt && ' · ✓ 위치 확인'} · 이야기·나이테 보기
                        </span>
                      </span>
                    </span>
                  </Link>
                )
              })}
            </div>
          )}
        </section>
      )}

      <div className="page-bottom">
        {trees.length > 0 ? (
          <Link className="tc-btn tc-btn--primary" to="/records/new">
            오늘 돌봄 기록하기
          </Link>
        ) : (
          <Link className="tc-btn tc-btn--primary" to="/map">
            돌볼 나무 찾기
          </Link>
        )}
        {/* 신고는 돌보미가 아니어도 할 수 있다(서버도 시민 계정이면 받는다). 나무가 없는 신규 가입자도 알 수 있게 늘 보인다 */}
        <Link className="tc-btn tc-btn--outline home-report-btn" to="/records/new?type=report">
          <svg className="home-report-btn__icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3 2 20h20z" />
            <path d="M12 10v4M12 17h.01" />
          </svg>
          나무 이상 신고하기
        </Link>
        <p className="caption home-report-help">
          {trees.length > 0 ? '나무가 아파 보이면 사진과 함께 구청에 알려요' : '돌보미가 아니어도 나무가 아파 보이면 구청에 알릴 수 있어요'}
        </p>
      </div>
    </div>
  )
}
