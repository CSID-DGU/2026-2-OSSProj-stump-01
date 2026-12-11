// 사계절 사진 (#47): 돌봄 기록 사진을 나무별·계절별로 묶는다. 화면과 분리한 순수 함수.
import type { ApiRecord } from './api'

export type Season = 'spring' | 'summer' | 'autumn' | 'winter'

// 기상청 계절 구분: 봄 3~5월, 여름 6~8월, 가을 9~11월, 겨울 12~2월
export const SEASONS: { id: Season; name: string; months: number[] }[] = [
  { id: 'spring', name: '봄', months: [3, 4, 5] },
  { id: 'summer', name: '여름', months: [6, 7, 8] },
  { id: 'autumn', name: '가을', months: [9, 10, 11] },
  { id: 'winter', name: '겨울', months: [12, 1, 2] },
]

export const SEASON_MONTHS_BACK = 12 // 지난 1년(이번 달 포함 12달)의 기록을 모은다

export function seasonOf(dateKey: string): Season {
  const m = Number(dateKey.slice(5, 7))
  return SEASONS.find((s) => s.months.includes(m))!.id
}

export type SeasonPhoto = { src: string; date: string; recordId: number }
export type TreeSeasons = { treeId: number; treeName: string; photoCount: number; seasons: Record<Season, SeasonPhoto[]> }

// 활동 기록 → 나무별 { 계절 → 사진(최근 것 먼저) }. 사진이 있는 나무만, 사진 많은 나무 먼저
export function groupBySeason(records: ApiRecord[]): TreeSeasons[] {
  const trees = new Map<number, TreeSeasons>()
  for (const r of records) {
    if (r.type !== 'activity' || r.photos.length === 0) continue
    const date = r.activityDate ?? r.recordedAt.slice(0, 10)
    let t = trees.get(r.tree.id)
    if (!t) {
      t = { treeId: r.tree.id, treeName: r.tree.name, photoCount: 0, seasons: { spring: [], summer: [], autumn: [], winter: [] } }
      trees.set(r.tree.id, t)
    }
    for (const src of r.photos) t.seasons[seasonOf(date)].push({ src, date, recordId: r.id })
    t.photoCount += r.photos.length
  }
  for (const t of trees.values()) for (const s of SEASONS) t.seasons[s.id].sort((a, b) => b.date.localeCompare(a.date))
  return [...trees.values()].sort((a, b) => b.photoCount - a.photoCount)
}
