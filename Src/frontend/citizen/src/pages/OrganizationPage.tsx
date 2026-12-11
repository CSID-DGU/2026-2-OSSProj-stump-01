import { useEffect, useState, type FormEvent } from 'react'
import PageTitle from '../components/PageTitle'
import ChoiceGroup from '../components/ChoiceGroup'
import { formatMinutes } from '../content/recordOptions'
import { api, ApiError, downloadFile, type MemberActivities, type MyOrganization, type OrganizationSection, type OrganizationSummary, type SectionReport } from '../lib/api'
import { currentMonthKey, formatMonth, shiftMonth } from '../lib/date'
import './OrganizationPage.css'

const MONTHS_BACK = 12 // 리포트를 거슬러 볼 수 있는 달 수 (임시값)
const DEFAULT_DISTRICT = '중구' // 관심 구간을 더할 때 처음 넣어 두는 자치구 (시연 범위)

const TREE_STATUS = {
  cared: { label: '돌봄 중', className: 'tc-status--done' },
  inactive: { label: '활동 끊김', className: 'tc-status--wait' },
  no_caregiver: { label: '돌보미 없음', className: 'tc-status--alert' },
} as const

// 하단 탭 "우리 단체" (#83, API #66)
// 환경단체·학교·기업이 회원 활동을 단체 이름으로 묶어 본다. 단체는 기록을 읽기만 하고 상태를 바꾸지 않는다(경계 규칙).
// - 단체가 없으면: 초대 코드로 연결하거나 단체를 만든다
// - 회원·관리자: 이번 달 회원 활동 합계·구간별·회원별, 회원을 누르면 그 회원의 활동(날짜·나무·한 일·시간), 관심 구간 리포트(익명 합계)
//   같은 단체 회원끼리만 별명과 활동이 보인다. 실명·연락처·사진·메모는 보이지 않는다(CLAUDE.md 절대 규칙)
// - 관리자만: 초대 코드, 관심 구간 관리, CSV 받기
export default function OrganizationPage() {
  const [orgs, setOrgs] = useState<MyOrganization[] | null>(null)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<number[]>([])

  function load(selectId?: number) {
    api
      .myOrganizations()
      .then((r) => {
        setOrgs(r.organizations)
        const first = selectId ?? r.organizations[0]?.id
        if (first) setSelectedId([first])
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : '단체 정보를 불러오지 못했어요.'))
  }

  useEffect(() => load(), [])

  if (error) {
    return (
      <div className="page">
        <PageTitle title="우리 단체" />
        <p className="tc-field__error" role="alert">
          {error}
        </p>
      </div>
    )
  }
  if (!orgs) {
    return (
      <div className="page">
        <PageTitle title="우리 단체" description="불러오는 중이에요." />
      </div>
    )
  }

  const org = orgs.find((o) => o.id === selectedId[0])

  return (
    <div className="page org">
      {org ? (
        <>
          <PageTitle title={org.name} />
          {/* 내 역할(칩)과 단체 인원을 나눠, "회원 · 회원 6명"처럼 같은 말이 겹치지 않게 */}
          <p className="body org-role">
            <span className={org.role === 'admin' ? 'org-role__chip org-role__chip--admin' : 'org-role__chip'}>
              내 역할 · {org.role === 'admin' ? '단체 관리자' : '회원'}
            </span>
            함께하는 회원 {org.memberCount}명
          </p>
          {orgs.length > 1 && (
            <ChoiceGroup label="내 단체" options={orgs.map((o) => o.id)} selected={selectedId} onChange={(n) => n.length > 0 && setSelectedId(n)} format={(id) => orgs.find((o) => o.id === id)?.name ?? ''} />
          )}
          {/* 단체가 바뀌면 아래 화면 상태를 처음부터 (key) */}
          <OrganizationView key={org.id} org={org} />
          <details className="org-more">
            <summary className="tc-link">다른 단체에도 연결하기</summary>
            <JoinOrCreate onDone={(id) => load(id)} />
          </details>
        </>
      ) : (
        <>
          <PageTitle title="우리 단체" description="환경단체·학교·기업 회원이라면 단체에 연결해 회원들의 활동을 단체 이름으로 함께 볼 수 있어요." />
          <JoinOrCreate onDone={(id) => load(id)} />
        </>
      )}
    </div>
  )
}

// 초대 코드로 연결 / 단체 만들기
function JoinOrCreate({ onDone }: { onDone: (orgId: number) => void }) {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function join(e: FormEvent) {
    e.preventDefault()
    if (!code.trim()) return
    setBusy(true)
    setError('')
    try {
      const org = await api.joinOrganization(code.trim())
      onDone(org.id)
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setError('없는 초대 코드예요. 단체 관리자에게 코드를 다시 확인해 주세요.')
      else if (err instanceof ApiError && err.status === 409) setError('이미 이 단체의 회원이에요.')
      else setError('연결하지 못했어요. 잠시 뒤 다시 해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    setError('')
    try {
      const org = await api.createOrganization(name.trim())
      onDone(org.id)
    } catch {
      setError('단체를 만들지 못했어요. 잠시 뒤 다시 해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="org-join">
      <form className="tc-field" onSubmit={join}>
        <label className="tc-field__label" htmlFor="org-code">
          초대 코드
        </label>
        <div className="tc-field__row">
          <input
            id="org-code"
            className="tc-field__input org-code-input"
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="K7QM2XPA"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" className="tc-chip" disabled={!code.trim() || busy}>
            연결
          </button>
        </div>
        <span className="tc-field__help">단체 관리자에게 받은 코드를 넣어 주세요. 대소문자는 가리지 않아요.</span>
      </form>

      <p className="caption org-create__lead">단체 관리자라면</p>
      <details className="org-create">
        <summary className="org-create__button">단체 만들기</summary>
        <form className="tc-field" onSubmit={create}>
          <label className="tc-field__label" htmlFor="org-name">
            단체 이름
          </label>
          <div className="tc-field__row">
            <input id="org-name" className="tc-field__input" maxLength={50} placeholder="서울환경연합 중구지부" value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="tc-chip" disabled={!name.trim() || busy}>
              만들기
            </button>
          </div>
          <span className="tc-field__help">만든 사람이 단체 관리자가 되고, 회원을 초대할 코드를 받아요.</span>
        </form>
      </details>

      {error && (
        <p className="tc-field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

// 단체 하나의 화면
function OrganizationView({ org }: { org: MyOrganization }) {
  const isAdmin = org.role === 'admin'
  const thisMonth = currentMonthKey()
  const [month, setMonth] = useState(thisMonth)
  const [summary, setSummary] = useState<OrganizationSummary | null>(null)
  const [report, setReport] = useState<SectionReport | null>(null)
  const [sections, setSections] = useState<OrganizationSection[]>([])
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0) // 구간을 더하거나 지우면 다시 받는다

  useEffect(() => {
    let alive = true
    Promise.all([
      api.organizationSummary(org.id, month),
      api.sectionReport(org.id, month),
      api.organizationSections(org.id),
    ])
      .then(([s, r, sec]) => {
        if (!alive) return
        setSummary(s)
        setReport(r)
        setSections(sec.sections)
        setError('')
      })
      .catch((e) => {
        if (alive) setError(e instanceof ApiError ? e.message : '단체 리포트를 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [org.id, month, reloadKey])

  const earliest = shiftMonth(thisMonth, -MONTHS_BACK)

  return (
    <>
      {isAdmin && org.inviteCode && <InviteCode code={org.inviteCode} />}

      <div className="tc-month-nav">
        <button type="button" aria-label="이전 달" disabled={month <= earliest} onClick={() => setMonth(shiftMonth(month, -1))}>
          ‹
        </button>
        <span className="tc-month-nav__label">{formatMonth(month)}</span>
        <button type="button" aria-label="다음 달" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
          ›
        </button>
      </div>

      {error && (
        <p className="tc-field__error" role="alert">
          {error}
        </p>
      )}

      {/* 회원 활동 리포트 (단체 회원 누구나) */}
      {summary && (
        <section className="org-section" aria-labelledby="org-summary">
          <h2 id="org-summary" className="tc-section-title">
            회원 활동
          </h2>
          <div className="org-totals">
            <Total n={formatMinutes(summary.totals.minutes)} l="활동 시간" />
            <Total n={`${summary.totals.count}건`} l="기록" />
            <Total n={`${summary.totals.treeCount}그루`} l="돌본 나무" />
            <Total n={`${summary.totals.activityDays}일`} l="활동한 날" />
          </div>

          {summary.sections.length > 0 && (
            <>
              <h3 className="caption org-sub">길별</h3>
              <ul className="tc-rows org-list">
                {summary.sections.map((s) => (
                  <li key={`${s.district}-${s.place}`} className="tc-row">
                    <span>{s.place}</span>
                    <span className="tc-row__value">
                      {formatMinutes(s.minutes)} · {s.treeCount}그루 · {s.memberCount}명
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="caption org-sub">회원별</h3>
          <ul className="tc-rows org-list">
            {summary.members.map((m) => (
              <li key={`${m.userId}-${month}`}>
                {/* 달이 바뀌면 key가 바뀌어 새로 만든다(펼친 상태·받은 활동이 지난달 것으로 남지 않게) */}
                <MemberRow orgId={org.id} month={month} member={m} />
              </li>
            ))}
          </ul>
          <p className="caption org-muted">구청 승인과 상관없이 회원들이 남긴 기록 그대로예요. 회원을 누르면 활동이 보여요. 같은 단체 회원끼리만 별명과 활동이 보이고, 실명·사진·메모는 보이지 않아요.</p>
        </section>
      )}

      {/* 관심 구간 리포트 (회원 누구나, 익명 합계) */}
      <section className="org-section" aria-labelledby="org-areas">
        <h2 id="org-areas" className="tc-section-title">
          관심 구간
        </h2>
        <p className="caption org-muted">단체가 함께 지켜보는 길이에요. 그 길의 모든 돌보미 활동을 사람 이름 없이 합계로 보여요.</p>

        {report && report.sections.length === 0 && (
          <p className="body org-muted">{isAdmin ? '아직 관심 구간이 없어요. 아래에서 길을 더해 주세요.' : '아직 관심 구간이 없어요. 단체 관리자가 길을 더하면 여기에 보여요.'}</p>
        )}

        {report?.sections.map((s) => (
          <details key={s.id} className="org-area">
            <summary className="org-area__head">
              <span className="label-lg">{s.place}</span>
              {/* caredTreeCount(돌보미 있음)에 inactiveTreeCount(이번 달 활동 끊김)가 들어 있다. 더하면 treeCount */}
              <span className="caption org-muted">
                {s.treeCount}그루 · 돌보미 있음 {s.caredTreeCount}
                {s.inactiveTreeCount > 0 && `(그중 활동 끊김 ${s.inactiveTreeCount})`} · 돌보미 없음 {s.noCaregiverTreeCount}
              </span>
            </summary>
            <div className="tc-rows">
              <div className="tc-row">
                <span>돌보미</span>
                <span className="tc-row__value">{s.caregiverCount}명</span>
              </div>
              <div className="tc-row">
                <span>활동</span>
                <span className="tc-row__value">
                  {formatMinutes(s.minutes)} · {s.activityCount}건 · {s.activityDays}일
                </span>
              </div>
              {(s.reported > 0 || s.resolved > 0) && (
                <div className="tc-row">
                  <span>신고</span>
                  <span className="tc-row__value">
                    접수 {s.reported} · 조치 {s.resolved}
                  </span>
                </div>
              )}
            </div>
            <SectionTrees trees={s.trees} />
            {isAdmin && (
              <RemoveSection
                orgId={org.id}
                sectionId={s.id}
                place={s.place}
                onDone={() => setReloadKey((k) => k + 1)}
              />
            )}
          </details>
        ))}

        {isAdmin && <AddSection orgId={org.id} existing={sections} onDone={() => setReloadKey((k) => k + 1)} />}

        {report && report.sections.length > 0 && <CsvButton orgId={org.id} orgName={org.name} month={month} />}
      </section>
    </>
  )
}

// 구간의 나무 목록. 길 하나에 수백 그루가 있어서, 돌보미가 있는 나무만 먼저 보이고
// 돌보미가 없는 나무는 눌러서 NO_CAREGIVER_PAGE그루씩 더 본다.
const NO_CAREGIVER_PAGE = 30

function SectionTrees({ trees }: { trees: SectionReport['sections'][number]['trees'] }) {
  const [shown, setShown] = useState(0) // 보여 주는 "돌보미 없는 나무" 수
  const cared = trees.filter((t) => t.status !== 'no_caregiver')
  const waiting = trees.filter((t) => t.status === 'no_caregiver')
  const row = (t: (typeof trees)[number]) => (
    <li key={t.treeId} className="org-tree">
      <span className="body">{t.name}</span>
      <span className={`tc-status ${TREE_STATUS[t.status].className}`}>{TREE_STATUS[t.status].label}</span>
    </li>
  )
  return (
    <>
      <ul className="org-trees">
        {cared.map(row)}
        {waiting.slice(0, shown).map(row)}
      </ul>
      {waiting.length > shown && (
        <button type="button" className="tc-link org-remove" onClick={() => setShown(shown + NO_CAREGIVER_PAGE)}>
          {shown === 0 ? `돌보미 없는 나무 ${waiting.length}그루 보기` : `${Math.min(NO_CAREGIVER_PAGE, waiting.length - shown)}그루 더 보기`}
        </button>
      )}
    </>
  )
}

function Total({ n, l }: { n: string; l: string }) {
  return (
    <div className="org-total">
      <span className="org-total__n">{n}</span>
      <span className="caption org-muted">{l}</span>
    </div>
  )
}

// 초대 코드 + 복사 (관리자)
function InviteCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false) // 복사가 막힌 브라우저: 코드를 직접 눌러 선택하게 둔다
    }
  }
  return (
    <div className="tc-rows">
      <div className="tc-row org-invite">
        <span>
          초대 코드 <strong className="org-invite__code">{code}</strong>
        </span>
        <button type="button" className="tc-chip" onClick={copy}>
          {copied ? '복사했어요' : '복사'}
        </button>
      </div>
    </div>
  )
}

// 관심 구간 더하기 (관리자). 구간 = 자치구 + 길 이름(노선 → 동 → 자치구 중 있는 것)
function AddSection({ orgId, existing, onDone }: { orgId: number; existing: OrganizationSection[]; onDone: () => void }) {
  const [district, setDistrict] = useState(DEFAULT_DISTRICT)
  const [place, setPlace] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!place.trim() || !district.trim()) return
    setBusy(true)
    setError('')
    try {
      await api.addOrganizationSection(orgId, district.trim(), place.trim())
      setPlace('')
      onDone()
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setError(`${district}에 "${place}" 길의 가로수가 없어요. 길 이름을 지도에서 확인해 주세요.`)
      else if (err instanceof ApiError && err.status === 409) setError('이미 더한 구간이에요.')
      else if (err instanceof ApiError && err.code === 'SECTION_LIMIT') setError('관심 구간은 20개까지 더할 수 있어요.')
      else setError('구간을 더하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="org-add" onSubmit={add}>
      <span className="tc-field__label">관심 구간 더하기 ({existing.length}/20)</span>
      <div className="org-add__row">
        <input className="tc-field__input org-add__district" aria-label="자치구" value={district} onChange={(e) => setDistrict(e.target.value)} />
        <input className="tc-field__input" aria-label="길 이름" placeholder="길 이름 (예: 명동길)" value={place} onChange={(e) => setPlace(e.target.value)} />
        <button type="submit" className="tc-chip" disabled={!place.trim() || busy}>
          더하기
        </button>
      </div>
      {error && <span className="tc-field__error">{error}</span>}
    </form>
  )
}

function RemoveSection({ orgId, sectionId, place, onDone }: { orgId: number; sectionId: number; place: string; onDone: () => void }) {
  const [confirm, setConfirm] = useState(false)
  if (!confirm) {
    return (
      <button type="button" className="tc-link tc-link--muted org-remove" onClick={() => setConfirm(true)}>
        이 구간 빼기
      </button>
    )
  }
  return (
    <div className="org-remove-confirm">
      <span className="caption">{place}를 관심 구간에서 뺄까요? 기록은 지워지지 않아요.</span>
      <button
        type="button"
        className="tc-chip"
        onClick={async () => {
          await api.removeOrganizationSection(orgId, sectionId).catch(() => undefined)
          onDone()
        }}
      >
        빼기
      </button>
      <button type="button" className="tc-link tc-link--muted org-remove" onClick={() => setConfirm(false)}>
        그대로 두기
      </button>
    </div>
  )
}

// 관심 구간 리포트 엑셀(CSV) 받기
function CsvButton({ orgId, orgName, month }: { orgId: number; orgName: string; month: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="org-csv">
      <button
        type="button"
        className="tc-choice"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError('')
          try {
            await downloadFile(api.sectionReportCsvPath(orgId, month), `${orgName}_관심구간_${month}.csv`)
          } catch {
            setError('파일을 받지 못했어요.')
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? '받는 중' : `${formatMonth(month)} 리포트 엑셀로 받기`}
      </button>
      {error && <span className="tc-field__error">{error}</span>}
    </div>
  )
}

// 회원 한 줄. 누르면 그 회원의 그 달 활동을 불러와 펼친다(같은 단체 회원만 볼 수 있다)
function MemberRow({ orgId, month, member }: { orgId: number; month: string; member: OrganizationSummary['members'][number] }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<MemberActivities | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || data || member.count === 0) return
    let alive = true
    api
      .memberActivities(orgId, member.userId, month)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e instanceof ApiError ? e.message : '활동을 불러오지 못했어요.'))
    return () => {
      alive = false
    }
  }, [open, data, orgId, member.userId, member.count, month])

  return (
    <details className="org-member" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="tc-row org-member__head">
        <span>
          {member.nickname}
          {member.role === 'admin' && <span className="caption org-muted"> · 관리자</span>}
        </span>
        <span className={member.count > 0 ? 'tc-row__value' : 'tc-row__value org-muted'}>
          {member.count > 0 ? `${formatMinutes(member.minutes)} · ${member.count}건` : '이번 달 기록 없음'}
        </span>
      </summary>
      {member.count === 0 ? null : error ? (
        <p className="tc-field__error" role="alert">
          {error}
        </p>
      ) : !data ? (
        <p className="caption org-muted org-member__body">불러오는 중…</p>
      ) : (
        <ul className="org-member__body org-activities">
          {data.activities.map((a) => (
            <li key={a.id} className="org-activity">
              <span className="caption org-muted">{a.date.slice(5).replace('-', '.')}</span>
              <span className="org-activity__main">
                {a.tree.name}
                {a.activityKinds.length > 0 && <span className="caption org-muted"> · {a.activityKinds.join(', ')}</span>}
              </span>
              <span className="caption">{formatMinutes(a.minutes)}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
