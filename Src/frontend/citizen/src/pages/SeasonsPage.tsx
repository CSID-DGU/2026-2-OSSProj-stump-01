import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import TopBar from '../components/TopBar'
import ChoiceGroup from '../components/ChoiceGroup'
import { api, ApiError, photoUrl, type ApiRecord } from '../lib/api'
import { currentMonthKey, formatShortDate, todayKey, shiftMonth } from '../lib/date'
import { groupBySeason, seasonOf, SEASON_MONTHS_BACK, SEASONS, type TreeSeasons } from '../lib/seasons'
import './SeasonsPage.css'

// 사계절 사진 (#47)
// 따로 올리는 곳 없이, 돌봄 기록에 올린 사진을 나무별로 봄·여름·가을·겨울에 모아 보여 준다.
// 사진을 더하려면 그 나무의 돌봄 기록에 사진을 올린다(기록하기로 이동).
// ?tree=나무id 로 열면 그 나무를 먼저 보여 준다 (나무 상세에서 올 때)
export default function SeasonsPage() {
  const [params] = useSearchParams()
  const [trees, setTrees] = useState<TreeSeasons[] | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<number[]>(() => (params.get('tree') ? [Number(params.get('tree'))] : []))

  useEffect(() => {
    let alive = true
    // 기록 API는 달 단위라 지난 12달을 한꺼번에 받는다
    const thisMonth = currentMonthKey()
    const months = Array.from({ length: SEASON_MONTHS_BACK }, (_, i) => shiftMonth(thisMonth, -i))
    Promise.all(months.map((m) => api.myRecords(m)))
      .then((res) => {
        if (!alive) return
        const records: ApiRecord[] = res.flatMap((r) => r.records)
        setTrees(groupBySeason(records))
      })
      .catch((e) => {
        if (alive) setError(e instanceof ApiError ? e.message : '사진을 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [])

  const tree = trees?.find((t) => t.treeId === selected[0]) ?? trees?.[0]
  const nowSeason = seasonOf(todayKey())

  return (
    <div className="app-shell tc-screen">
      <TopBar title="사계절 사진" kind="back" />
      <div className="page seasons">
        <div className="page-title">
          <h1 className="display">{tree ? tree.treeName : '사계절 사진'}</h1>
          <p className="body">돌봄 기록에 올린 사진을 계절별로 모았어요. 지난 1년 동안 한 나무가 어떻게 달라졌는지 볼 수 있어요.</p>
        </div>

        {error && (
          <p className="tc-field__error" role="alert">
            {error}
          </p>
        )}
        {!trees && !error && <p className="body seasons-muted">사진을 모으는 중이에요.</p>}
        {trees?.length === 0 && <p className="body seasons-muted">아직 사진을 올린 돌봄 기록이 없어요. 기록할 때 사진을 올리면 여기에 계절별로 모여요.</p>}

        {trees && trees.length > 1 && (
          <ChoiceGroup label="나무" options={trees.map((t) => t.treeId)} selected={[tree!.treeId]} onChange={(n) => n.length > 0 && setSelected(n)} format={(id) => trees.find((t) => t.treeId === id)?.treeName ?? ''} />
        )}

        {tree && (
          <div className="seasons-list">
            {SEASONS.map((s) => {
              const photos = tree.seasons[s.id]
              return (
                <section key={s.id} className="season" aria-labelledby={`season-${s.id}`}>
                  <h2 id={`season-${s.id}`} className="season__title">
                    {s.name}
                    <span className="caption seasons-muted">
                      {' '}
                      {s.months.join('·')}월{photos.length > 0 ? ` · ${photos.length}장` : ''}
                      {s.id === nowSeason ? ' · 지금 계절' : ''}
                    </span>
                  </h2>
                  {photos.length > 0 ? (
                    <ul className="season__photos">
                      {photos.map((p) => (
                        <li key={p.src} className="season__photo">
                          <img src={photoUrl(p.src)} alt={`${s.name} 사진, ${formatShortDate(p.date)}`} loading="lazy" />
                          <span className="micro season__date">{formatShortDate(p.date)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="caption seasons-muted season__empty">{s.id === nowSeason ? '지금 계절의 첫 사진을 남겨 보세요.' : '이 계절의 사진이 아직 없어요.'}</p>
                  )}
                </section>
              )
            })}
          </div>
        )}

        {tree && (
          <div className="page-bottom">
            <Link className="tc-btn tc-btn--primary" to={`/records/new?tree=${tree.treeId}`}>
              {SEASONS.find((s) => s.id === nowSeason)!.name} 사진 남기기
            </Link>
            <p className="micro seasons-muted seasons-center">돌봄 기록에 사진을 올리면 여기에 모여요.</p>
          </div>
        )}
      </div>
    </div>
  )
}
