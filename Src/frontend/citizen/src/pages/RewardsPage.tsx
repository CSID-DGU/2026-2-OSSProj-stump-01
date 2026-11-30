import { useEffect, useState } from 'react'
import TopBar from '../components/TopBar'
import { formatMinutes } from '../content/recordOptions'
import { api, ApiError, type ActivityRanking, type Badge, type MyStats, type OfficialRanking } from '../lib/api'
import { formatShortDate, toDateKey } from '../lib/date'
import './RewardsPage.css'

type BadgeItem = Badge & { earned: boolean; earnedAt: string | null }
type Tab = 'activity' | 'official'

// 배지·순위 (#45, API #15)
// - 스탬프 = 내 활동 기록 수. 배지는 스탬프 수로 받는다(이름·횟수는 서버가 정한 임시값 #59)
// - 순위는 상위 10위까지 별명만. 10위 밖은 나에게도 숫자를 알려 주지 않는다(하위 순위 비공개)
// - 순위 끄기: 끄면 모든 순위·이달의 MVP에서 빠진다
export default function RewardsPage() {
  const [stats, setStats] = useState<MyStats | null>(null)
  const [badges, setBadges] = useState<BadgeItem[] | null>(null)
  const [tab, setTab] = useState<Tab>('activity')
  const [activity, setActivity] = useState<ActivityRanking | null>(null)
  const [official, setOfficial] = useState<OfficialRanking | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0) // 순위를 켜고 끄면 다시 받는다
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.all([api.myStats(), api.myBadges(), api.activityRanking(), api.officialRanking()])
      .then(([s, b, a, o]) => {
        if (!alive) return
        setStats(s)
        setBadges(b.badges)
        setActivity(a)
        setOfficial(o)
      })
      .catch((e) => {
        if (alive) setError(e instanceof ApiError ? e.message : '배지와 순위를 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [reloadKey])

  async function toggleRanking() {
    if (!stats) return
    setSaving(true)
    try {
      const r = await api.setRankingVisible(!stats.rankingVisible)
      setStats({ ...stats, rankingVisible: r.visible })
      setReloadKey((k) => k + 1)
    } catch {
      setError('순위 설정을 바꾸지 못했어요.')
    } finally {
      setSaving(false)
    }
  }

  const nextBadge = badges?.find((b) => !b.earned)

  return (
    <div className="app-shell tc-screen">
      <TopBar title="배지·순위" kind="back" />
      <div className="page rewards">
        {error && (
          <p className="tc-field__error" role="alert">
            {error}
          </p>
        )}
        {!stats && !error && <p className="body rewards-muted">불러오는 중이에요.</p>}

        {stats && (
          <div className="page-title">
            <h1 className="display">스탬프 {stats.stamps}개</h1>
            <p className="body">
              {nextBadge ? `${nextBadge.stamps - stats.stamps}번 더 기록하면 "${nextBadge.name}" 배지를 받아요.` : '모든 배지를 받았어요.'}
            </p>
          </div>
        )}

        {stats && (
          <div className="rewards-stats">
            <Stat n={`${stats.treeCount}그루`} l="돌본 나무" />
            <Stat n={`${stats.activityCount}번`} l="활동 기록" />
            <Stat n={formatMinutes(stats.totalMinutes)} l="활동 시간" />
          </div>
        )}

        {badges && (
          <section className="rewards-section" aria-labelledby="rw-badges">
            <h2 id="rw-badges" className="tc-section-title">
              배지
            </h2>
            <ul className="rewards-badges">
              {badges.map((b) => (
                <li key={b.code} className={b.earned ? 'rewards-badge is-earned' : 'rewards-badge'}>
                  <span className="rewards-badge__mark" aria-hidden="true">
                    {b.stamps}
                  </span>
                  <span className="rewards-badge__text">
                    <span className="label-lg">{b.name}</span>
                    <span className="caption rewards-muted">
                      {b.earned
                        ? `${b.earnedAt ? formatShortDate(toDateKey(new Date(b.earnedAt))) + '에 ' : ''}받았어요`
                        : `스탬프 ${b.stamps}개 · ${Math.max(b.stamps - (stats?.stamps ?? 0), 0)}개 남음`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {activity && official && stats && (
          <section className="rewards-section" aria-labelledby="rw-rank">
            <h2 id="rw-rank" className="tc-section-title">
              순위
            </h2>
            <div className="tc-tabs" role="tablist">
              <button type="button" role="tab" className="tc-tab" aria-selected={tab === 'activity'} onClick={() => setTab('activity')}>
                이번 달 활동
              </button>
              <button type="button" role="tab" className="tc-tab" aria-selected={tab === 'official'} onClick={() => setTab('official')}>
                봉사시간
              </button>
            </div>

            {tab === 'activity' ? (
              <>
                <p className="caption rewards-muted">나무 앞에서 위치나 사진으로 확인된 활동을 나무·날마다 한 번 세요. 폭염 날 낮(11~17시) 기록은 빼요.</p>
                <RankList
                  rows={activity.top.map((r) => ({ key: `${r.rank}-${r.nickname}`, rank: r.rank, name: r.nickname, value: `${r.activityCount}번 · ${r.treeCount}그루`, isMe: r.isMe }))}
                />
                <MyRank visible={activity.me.visible} rank={activity.me.rank} value={`${activity.me.activityCount}번 · ${activity.me.treeCount}그루`} />
              </>
            ) : (
              <>
                <p className="caption rewards-muted">구청이 월간 보고서를 승인해 기록한 봉사시간을 모두 더해요.</p>
                {official.mvp.winners.length > 0 && (
                  <p className="body rewards-mvp">
                    {Number(official.mvp.month.slice(5))}월 MVP{' '}
                    <strong>{official.mvp.winners.map((w) => (w.isMe ? `${w.nickname}(나)` : w.nickname)).join(', ')}</strong> · {formatMinutes(official.mvp.winners[0].minutes)}
                  </p>
                )}
                <RankList rows={official.top.map((r) => ({ key: `${r.rank}-${r.nickname}`, rank: r.rank, name: r.nickname, value: formatMinutes(r.minutes), isMe: r.isMe }))} />
                <MyRank visible={official.me.visible} rank={official.me.rank} value={formatMinutes(official.me.minutes)} />
              </>
            )}

            <div className="tc-rows">
              <div className="tc-row rewards-toggle">
                <span>
                  순위에 나오기
                  <span className="caption rewards-muted rewards-toggle__help">끄면 모든 순위와 MVP에서 빠지고 별명도 보이지 않아요.</span>
                </span>
                <button type="button" className="tc-choice" role="switch" aria-checked={stats.rankingVisible} aria-pressed={stats.rankingVisible} disabled={saving} onClick={toggleRanking}>
                  {stats.rankingVisible ? '켜짐' : '꺼짐'}
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function Stat({ n, l }: { n: string; l: string }) {
  return (
    <div className="rewards-stat">
      <span className="rewards-stat__n">{n}</span>
      <span className="caption rewards-muted">{l}</span>
    </div>
  )
}

type RankRow = { key: string; rank: number; name: string; value: string; isMe: boolean }

function RankList({ rows }: { rows: RankRow[] }) {
  if (rows.length === 0) return <p className="body rewards-muted">아직 순위에 오른 사람이 없어요.</p>
  return (
    <ol className="rewards-ranks">
      {rows.map((r) => (
        <li key={r.key} className={r.isMe ? 'rewards-rank is-me' : 'rewards-rank'}>
          <span className="rewards-rank__n">{r.rank}</span>
          <span className="rewards-rank__name">
            {r.name}
            {r.isMe && <span className="caption"> · 나</span>}
          </span>
          <span className="tc-row__value">{r.value}</span>
        </li>
      ))}
    </ol>
  )
}

// 내 순위: 10위 안이면 숫자, 밖이면 숫자 없이(하위 순위 비공개), 껐으면 꺼짐 안내
function MyRank({ visible, rank, value }: { visible: boolean; rank: number | null; value: string }) {
  return (
    <p className="caption rewards-me">
      {!visible ? `순위를 꺼 두었어요. 내 기록: ${value}` : rank ? `내 순위 ${rank}위 · ${value}` : `아직 10위 밖이에요. 내 기록: ${value}`}
    </p>
  )
}
