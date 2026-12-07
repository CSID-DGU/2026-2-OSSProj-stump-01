import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import PageTitle from '../components/PageTitle'
import { formatMinutes, reportLabel, VERIFICATION_LABEL } from '../content/recordOptions'
import { formatSessions } from '../lib/timeSessions'
import { api, ApiError, type ApiRecord, type MyMonthlyReport } from '../lib/api'
import { formatShortDate, toDateKey } from '../lib/date'
import './ReportPages.css'

const REPORT_STATUS = {
  pending: { label: '확인 필요', className: 'tc-status--alert' },
  inspecting: { label: '현장 확인', className: 'tc-status--wait' },
  resolved: { label: '조치 완료', className: 'tc-status--done' },
} as const

// 하단 탭 "기록": 월간 보고서 쓰기·내 봉사시간 입구와 이번 달 기록 목록 (API #5, #62)
export default function RecordsPage() {
  const [records, setRecords] = useState<ApiRecord[] | null>(null)
  const [reports, setReports] = useState<MyMonthlyReport[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    Promise.all([api.myRecords(), api.myReports()])
      .then(([r, m]) => {
        if (!alive) return
        setRecords(r.records)
        setReports(m.reports)
      })
      .catch((e) => {
        if (alive) setError(e instanceof ApiError ? e.message : '기록을 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [])

  const activities = (records ?? []).filter((r) => r.type === 'activity')
  const openDays = new Set(activities.filter((r) => r.monthlyReportId === null).map((r) => r.activityDate)).size
  const approvedMinutes = (reports ?? []).reduce((sum, r) => sum + (r.status === 'approved' ? (r.volunteerMinutes ?? 0) : 0), 0)
  const waiting = (reports ?? []).filter((r) => r.status === 'submitted').length
  // 불러오는 동안 "낼 기록 없음"·"0분 인정" 같은 틀린 값을 먼저 보이지 않게 자리만 둔다
  const loading = (records === null || reports === null) && !error
  const skeleton = <span className="menu__skeleton" aria-label="불러오는 중" />

  return (
    <div className="page">
      <PageTitle title="내 기록" description={records ? `이번 달 돌봄 기록 ${activities.length}건이 있어요.` : '불러오는 중이에요.'} />

      {error && (
        <p className="tc-field__error" role="alert">
          {error}
        </p>
      )}

      <nav className="menu" aria-label="기록 메뉴">
        <Link className="menu__item" to="/reports/new">
          <span className="label-lg">월간 보고서 쓰기</span>
          {loading ? (
            skeleton
          ) : (
            <span className={openDays > 0 ? 'tc-row__value' : 'tc-row__value hours-help'}>{openDays > 0 ? `아직 안 낸 날 ${openDays}일` : '낼 기록 없음'}</span>
          )}
        </Link>
        <Link className="menu__item" to="/seasons">
          <span className="label-lg">사계절 사진</span>
          <span className="tc-row__value">보기</span>
        </Link>
        <Link className="menu__item" to="/volunteer-hours">
          <span className="label-lg">내 봉사시간</span>
          {loading ? (
            skeleton
          ) : (
            <span className="tc-row__value">
              {formatMinutes(approvedMinutes)} 인정{waiting > 0 ? ` · 검토 대기 ${waiting}건` : ''}
            </span>
          )}
        </Link>
      </nav>

      {records && (
        <section className="hours-section" aria-labelledby="this-month">
          <h2 id="this-month" className="tc-section-title">
            이번 달 기록
          </h2>
          {records.length === 0 ? (
            <p className="body hours-help">아직 이번 달 기록이 없어요.</p>
          ) : (
            <ul className="tc-rows hours-list">
              {records.map((r) => {
                const day = r.activityDate ?? toDateKey(new Date(r.recordedAt))
                return (
                  <li key={r.id} className="tc-row hours-item">
                    <div className="hours-item__main">
                      <span className="caption hours-help">
                        {formatShortDate(day)} · {r.tree.name}
                      </span>
                      <span className="body">
                        {r.type === 'activity'
                          ? `${r.activityKinds.join(', ')} · ${r.sessions.length ? `${formatSessions(r.sessions)} (${formatMinutes(r.durationMin ?? 0)})` : formatMinutes(r.durationMin ?? 0)}${r.photos.length ? ` · 사진 ${r.photos.length}장` : ''}${r.verification !== 'none' ? ` · ${VERIFICATION_LABEL[r.verification]}` : ''}`
                          : `신고: ${reportLabel(r.report?.category ?? '')}`}
                      </span>
                    </div>
                    <div className="hours-item__side">
                      {r.type === 'activity' ? (
                        r.monthlyReportId ? <span className="caption hours-help">보고서에 넣음</span> : <span className="caption">아직 안 냄</span>
                      ) : (
                        r.report && (
                          <Link className="hours-item__trace" to={`/reports/${r.id}`}>
                            <span className={`tc-status ${REPORT_STATUS[r.report.status].className}`}>{REPORT_STATUS[r.report.status].label}</span>
                            <span className="caption hours-help"> · {r.report.status === 'resolved' ? '경과 보기' : `${r.report.elapsedDays}일째`} ›</span>
                          </Link>
                        )
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      <div className="page-bottom">
        <Link className="tc-btn tc-btn--primary" to="/records/new">
          오늘 돌봄 기록하기
        </Link>
      </div>
    </div>
  )
}
