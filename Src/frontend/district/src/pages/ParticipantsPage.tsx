// 돌보미·단체 목록. 그 달에 내 관리청 나무를 돌보는 시민과, 그런 회원이 있는 단체를 본다.
// - 돌보미: 전체 / 이달 활동 / 활동 끊김. 실명·연락처는 구청 담당자만 보는 화면이라 보인다
// - 단체: 회원 수·돌보미 수·이달 활동한 회원·활동 합계·관심 구간. 단체를 누르면 그 단체 돌보미 목록으로 간다
// 보기·달·탭·단체·쪽은 주소(?view=&month=&status=&organizationId=&offset=)에 남아 새로고침해도 같은 화면이다.
import { useSearchParams } from 'react-router-dom';
import { listCaregivers, listOrganizations, type CaregiverStatus } from '../api/participants';
import { useAsync } from '../api/useAsync';
import { OrgFilter } from '../components/OrgFilter';
import { Pagination } from '../components/Pagination';
import { PersonName } from '../components/PersonName';
import { StatusTabs } from '../components/StatusTabs';
import ui from '../components/ui.module.css';
import { addMonths, currentMonth, daysSince, formatMinutes, formatShortDate, monthLabel } from '../lib/format';
import { selectableRow } from '../lib/listParams';
import { OLD_INCIDENT_DAYS } from '../lib/thresholds';
import styles from './ParticipantsPage.module.css';

const PAGE_SIZE = 50;
const MONTH_OPTIONS = 12; // 이번 달부터 거꾸로
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const STATUSES = ['all', 'active', 'inactive'] as const;
const STATUS_LABEL: Record<CaregiverStatus, string> = { all: '전체', active: '이달 활동', inactive: '활동 끊김' };
const STALE_DAYS = OLD_INCIDENT_DAYS; // 마지막 활동이 이보다 오래되면 빨갛게 (구청 확인 전 임시값, 신고 기준과 같게)

type View = 'caregivers' | 'organizations';

export function ParticipantsPage() {
  const [params, setParams] = useSearchParams();
  const thisMonth = currentMonth();
  const view: View = params.get('view') === 'organizations' ? 'organizations' : 'caregivers';
  const monthParam = params.get('month');
  const month = monthParam && MONTH_RE.test(monthParam) ? monthParam : thisMonth;
  const rawStatus = params.get('status');
  const status: CaregiverStatus = STATUSES.includes(rawStatus as CaregiverStatus) ? (rawStatus as CaregiverStatus) : 'all';
  const rawOrg = Number(params.get('organizationId'));
  const organizationId = Number.isInteger(rawOrg) && rawOrg > 0 ? rawOrg : null;
  const rawOffset = Number(params.get('offset'));
  const offset = Number.isInteger(rawOffset) && rawOffset > 0 ? rawOffset : 0;

  function update(next: Record<string, string | null>, resetOffset = true) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    if (resetOffset) p.delete('offset');
    setParams(p, { replace: true });
  }

  const months = Array.from({ length: MONTH_OPTIONS }, (_, i) => addMonths(thisMonth, -i));
  if (!months.includes(month)) months.push(month);

  return (
    <div className={ui.page}>
      <header className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>돌보미·단체</h1>
          <p className={ui.lead}>고른 달에 우리 관리청 나무를 돌보는 돌보미와 단체입니다. 실명·연락처는 구청 담당자만 봅니다.</p>
        </div>
        <div className={styles.filters}>
          {view === 'caregivers' && <OrgFilter value={organizationId} onChange={(id) => update({ organizationId: id ? String(id) : null })} />}
          <label className={ui.filter}>
            <span>달</span>
            <select className={ui.filterSelect} value={month} onChange={(e) => update({ month: e.target.value === thisMonth ? null : e.target.value })}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <div className={styles.views} role="tablist" aria-label="보기">
        {(['caregivers', 'organizations'] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            className={view === v ? `${styles.view} ${styles.viewActive}` : styles.view}
            onClick={() => update({ view: v === 'caregivers' ? null : v, status: null })}
          >
            {v === 'caregivers' ? '돌보미' : '단체'}
          </button>
        ))}
      </div>

      {view === 'caregivers' ? (
        <Caregivers month={month} status={status} organizationId={organizationId} offset={offset} update={update} />
      ) : (
        <Organizations month={month} onPick={(id) => update({ view: null, organizationId: String(id), status: null })} />
      )}
    </div>
  );
}

function Caregivers({
  month,
  status,
  organizationId,
  offset,
  update,
}: {
  month: string;
  status: CaregiverStatus;
  organizationId: number | null;
  offset: number;
  update: (next: Record<string, string | null>, resetOffset?: boolean) => void;
}) {
  const { data, error, loading } = useAsync(
    () => listCaregivers({ month, status, organizationId, limit: PAGE_SIZE, offset }),
    [month, status, organizationId, offset],
  );
  const tabs = STATUSES.map((value) => ({ value, label: `${STATUS_LABEL[value]}${data ? ` ${data.counts[value]}` : ''}` }));

  return (
    <section aria-label="돌보미 목록">
      <StatusTabs tabs={tabs} value={status} onChange={(s) => update({ status: s === 'all' ? null : s })} label="돌보미 활동" />
      {error && (
        <p className={ui.error} role="alert">
          돌보미 목록을 불러오지 못했습니다. {error.message}
        </p>
      )}
      {loading && !data && <p className={ui.muted}>불러오는 중…</p>}
      {data && data.items.length === 0 && <p className={ui.empty}>{monthLabel(month)}에 해당하는 돌보미가 없습니다.</p>}
      {data && data.items.length > 0 && (
        <>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>돌보미</th>
                <th>연락처</th>
                <th>단체</th>
                <th>돌보는 나무</th>
                <th className={ui.num}>{monthLabel(month)} 활동</th>
                <th className={ui.num}>마지막 활동</th>
                <th className={ui.num}>올해 봉사시간</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((c) => {
                const stale = c.lastActivityDate === null || daysSince(c.lastActivityDate) > STALE_DAYS;
                return (
                  <tr key={c.userId}>
                    <td>
                      <PersonName person={c} />
                      <span className={styles.sub}>{c.educationCompleted ? '교육 이수' : '교육 전'}</span>
                    </td>
                    <td>{c.phone ?? '-'}</td>
                    <td>{c.organizations.length > 0 ? c.organizations.map((o) => o.name).join(', ') : '-'}</td>
                    <td>
                      <ul className={styles.trees}>
                        {c.trees.map((t) => (
                          <li key={t.id}>
                            {t.name}
                            {t.code && <span className={styles.sub}>{t.code}</span>}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className={ui.num}>
                      {c.monthActivity.count > 0 ? (
                        <>
                          {c.monthActivity.count}건
                          <span className={styles.sub}>
                            {formatMinutes(c.monthActivity.minutes)} · {c.monthActivity.days}일
                          </span>
                        </>
                      ) : (
                        <span className={ui.muted}>없음</span>
                      )}
                    </td>
                    <td className={ui.num}>
                      <span className={stale ? styles.stale : undefined}>{c.lastActivityDate ? formatShortDate(c.lastActivityDate) : '활동 전'}</span>
                    </td>
                    <td className={ui.num}>{formatMinutes(c.volunteerMinutesYear)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pagination total={data.total} limit={data.limit} offset={data.offset} onChange={(o) => update({ offset: o ? String(o) : null }, false)} />
        </>
      )}
    </section>
  );
}

function Organizations({ month, onPick }: { month: string; onPick: (id: number) => void }) {
  const { data, error, loading } = useAsync(() => listOrganizations(month), [month]);

  return (
    <section aria-label="단체 목록">
      {error && (
        <p className={ui.error} role="alert">
          단체 목록을 불러오지 못했습니다. {error.message}
        </p>
      )}
      {loading && !data && <p className={ui.muted}>불러오는 중…</p>}
      {data && data.organizations.length === 0 && <p className={ui.empty}>{monthLabel(month)}에 우리 관리청 나무를 돌보는 단체가 없습니다.</p>}
      {data && data.organizations.length > 0 && (
        <>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>단체</th>
                <th className={ui.num}>회원</th>
                <th className={ui.num}>우리 관리청 돌보미</th>
                <th className={ui.num}>{monthLabel(month)} 활동한 회원</th>
                <th className={ui.num}>활동</th>
                <th className={styles.after}>관심 구간</th>
              </tr>
            </thead>
            <tbody>
              {data.organizations.map((o) => (
                <tr key={o.id} className={ui.rowButton} {...selectableRow(() => onPick(o.id))} aria-label={`${o.name} 돌보미 보기`}>
                  <td>{o.name}</td>
                  <td className={ui.num}>{o.memberCount}명</td>
                  <td className={ui.num}>{o.caregiverCount}명</td>
                  <td className={ui.num}>{o.activeCount}명</td>
                  <td className={ui.num}>
                    {o.monthActivity.count}건
                    <span className={styles.sub}>
                      {formatMinutes(o.monthActivity.minutes)} · 나무 {o.monthActivity.treeCount}그루
                    </span>
                  </td>
                  <td className={styles.after}>{o.sections.length > 0 ? o.sections.join(', ') : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={ui.muted}>단체를 누르면 그 단체 돌보미 목록으로 갑니다.</p>
        </>
      )}
    </section>
  );
}
