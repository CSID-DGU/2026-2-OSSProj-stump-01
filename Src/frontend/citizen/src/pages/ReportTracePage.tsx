import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import TopBar from '../components/TopBar'
import { reportLabel } from '../content/recordOptions'
import { api, ApiError, type ApiRecord } from '../lib/api'
import { formatShortDate, toDateKey } from '../lib/date'
import './ReportTracePage.css'

// 내 신고 경과 (#203)
// 신고한 본인에게만 접수 → 현장 확인 → 조치 완료 경과와 구청의 처리 메모를 보여 준다(신고는 공개 게시판처럼 보여 주지 않는다).
// 조치 전 신고에는 "다시 알려요"로 구청 처리 큐에 한 번 더 알릴 수 있다(서버가 7일에 한 번만 받는다).

const LONG_WAIT_DAYS = 14 // 이만큼 기다리면 "오래 기다리고 있어요" 안내를 띄운다 (임시값 #59)

type Report = NonNullable<ApiRecord['report']>
type Step = { label: string; at: string | null; reached: boolean; current: boolean }

/** ISO 시각 → '11월 17일' (한국 날짜) */
function dayOf(iso: string): string {
  return formatShortDate(toDateKey(new Date(iso)))
}

function buildSteps(report: Report): Step[] {
  const { status } = report
  return [
    { label: '접수', at: report.createdAt, reached: true, current: status === 'pending' },
    { label: '현장 확인', at: report.inspectedAt, reached: status !== 'pending', current: status === 'inspecting' },
    { label: '조치 완료', at: report.resolvedAt, reached: status === 'resolved', current: false },
  ]
}

function stepDetail(step: Step, report: Report): string {
  if (step.at) return dayOf(step.at)
  if (step.label === '현장 확인') return `아직이에요 · ${report.elapsedDays}일째 기다리는 중`
  return '아직이에요'
}

export default function ReportTracePage() {
  const { id } = useParams()
  const recordId = Number(id)
  const [record, setRecord] = useState<ApiRecord | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    api
      .myRecord(recordId)
      .then((r) => {
        if (alive) setRecord(r)
      })
      .catch((e) => {
        if (alive) setError(e instanceof ApiError && e.status === 404 ? '신고를 찾을 수 없어요.' : '신고를 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [recordId])

  async function remind() {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      setRecord(await api.remindReport(recordId))
      setNotice('구청 처리 큐에 다시 알렸어요.')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '다시 알리지 못했어요. 잠시 뒤 다시 눌러 주세요.')
    } finally {
      setBusy(false)
    }
  }

  const report = record?.report ?? null
  const open = report !== null && report.status !== 'resolved'

  return (
    <div className="app-shell tc-screen">
      <TopBar title="내 신고" kind="back" />
      <div className="page">
        {!record && !error && <p className="body">불러오는 중이에요.</p>}
        {error && !record && (
          <p className="tc-field__error" role="alert">
            {error}
          </p>
        )}

        {record && report && (
          <>
            <section className="trace-head">
              <h1 className="trace-head__title">{record.tree.name}</h1>
              <p className="caption">
                {reportLabel(report.category)} · {dayOf(report.createdAt)} 접수
              </p>
            </section>

            {open && report.elapsedDays >= LONG_WAIT_DAYS && (
              <div className="trace-wait" role="status">
                <b>접수한 지 {report.elapsedDays}일째예요</b>
                <span>
                  {report.status === 'pending'
                    ? '구청이 아직 현장을 확인하지 않았어요.'
                    : '현장 확인은 했지만 아직 조치가 끝나지 않았어요.'}
                  {report.canRemind && ' 아래 "다시 알려요"로 구청 처리 큐에 한 번 더 알릴 수 있어요.'}
                </span>
              </div>
            )}

            <ol className="trace-steps">
              {buildSteps(report).map((step) => (
                <li key={step.label} className={`trace-step ${step.reached ? 'is-done' : ''} ${step.current ? 'is-now' : ''}`}>
                  <i className="trace-step__dot" aria-hidden="true" />
                  <span className="trace-step__label">{step.label}</span>
                  <span className="caption trace-step__detail">{stepDetail(step, report)}</span>
                </li>
              ))}
            </ol>

            {report.actionNote && (
              <section className="trace-note" aria-label="구청 메모">
                <p className="body">{report.actionNote}</p>
                <p className="caption">구청이 남긴 메모예요</p>
              </section>
            )}

            {open && (
              <div className="trace-remind">
                <button className="tc-btn tc-btn--outline" type="button" onClick={remind} disabled={busy || !report.canRemind}>
                  {busy ? '알리는 중' : '다시 알려요'}
                </button>
                <p className="caption">
                  {report.canRemind
                    ? '7일에 한 번 누를 수 있어요. 구청 처리 큐에 "다시 접수됨"으로 보여요.'
                    : report.remindedAt
                      ? `${dayOf(report.remindedAt)}에 다시 알렸어요. 7일 뒤에 다시 누를 수 있어요.`
                      : ''}
                </p>
              </div>
            )}

            {notice && (
              <p className="body" role="status">
                {notice}
              </p>
            )}
            {error && (
              <p className="tc-field__error" role="alert">
                {error}
              </p>
            )}
            <p className="caption trace-private">이 화면은 신고한 나만 볼 수 있어요. 신고 내용은 공개되지 않아요.</p>
          </>
        )}
      </div>
    </div>
  )
}
