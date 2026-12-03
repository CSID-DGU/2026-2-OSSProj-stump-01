import type { ReactNode } from 'react'

// 수종별 잎 그림 (홈의 "내가 돌보는 나무" 줄 앞에 둔다).
// 수종 카드(Src/content/species-cards.json)가 있는 상위 10종만 따로 그리고, 나머지는 공통 나무 그림이다.
// 이름 → 그림 짝은 카드의 aliases 와 같게 맞춘다 (카드 별칭을 바꾸면 여기도 고친다).
const SPECIES_KEY: Record<string, string> = {
  은행나무: 'ginkgo',
  '은행나무 암나무': 'ginkgo',
  양버즘나무: 'plane',
  느티나무: 'zelkova',
  벚나무류: 'cherry',
  왕벚나무: 'cherry',
  이팝나무: 'fringe',
  회화나무: 'pagoda',
  소나무: 'pine',
  메타세쿼이아: 'metasequoia',
  대왕참나무: 'oak',
  칠엽수: 'chestnut',
}

// 24×24 칸 안의 선 그림. 잎의 실제 특징(은행 부채꼴·가운데 홈, 소나무 바늘잎 2개 한 묶음 등)을 따랐다.
const SHAPES: Record<string, ReactNode> = {
  ginkgo: (
    <>
      <path d="M12 21v-6" />
      <path d="M12 15 3.5 7.5Q7 3 11.2 3.4L12 6.5l.8-3.1Q17 3 20.5 7.5Z" />
      <path d="M12 15 8.2 5.5M12 15l3.8-9.5" />
    </>
  ),
  plane: (
    <>
      <path d="M12 22v-4" />
      <path d="M12 18C8 18 5 16.5 4 14l-1.5-1.5L5 11 3 7l4.5.5 1-3L12 2.5l3.5 2 1 3L21 7l-2 4 2.5 1.5L20 14c-1 2.5-4 4-8 4Z" />
      <path d="M12 18V6M12 18 5 9M12 18l7-9" />
    </>
  ),
  zelkova: (
    <>
      <path d="M12 21V7" />
      <path d="M12 3C7 6 6 11 7.5 15c1.5 3 4.5 4 4.5 4s3-1 4.5-4C18 11 17 6 12 3z" />
      <path d="M12 10l-2.5-1.5M12 13l2.5-1.5M12 16l-2.5-1.5" />
    </>
  ),
  cherry: (
    <>
      <path d="M12 12c-1.5-2-2-5 0-7 2 2 1.5 5 0 7z" />
      <path d="M12 12c2.4-.6 5.4.4 6.2 3-2.8.6-5-1-6.2-3z" />
      <path d="M12 12c-2.4-.6-5.4.4-6.2 3 2.8.6 5-1 6.2-3z" />
      <path d="M12 12c1 2.3.6 5.4-1.6 6.8-1.2-2.6 0-5 1.6-6.8z" />
      <path d="M12 12c-1 2.3-.6 5.4 1.6 6.8 1.2-2.6 0-5-1.6-6.8z" />
    </>
  ),
  fringe: (
    <>
      <path d="M12 21v-3" />
      <path d="M12 18c-3.5-3-4-8-3-11 .8-2.5 2-4 3-5 1 1 2.2 2.5 3 5 1 3 .5 8-3 11z" />
      <path d="M12 18V5" />
    </>
  ),
  pagoda: (
    <>
      <path d="M12 21V4" />
      <ellipse cx="12" cy="3.5" rx="1.3" ry="1.8" />
      {[7, 11, 15].map((y) => (
        <g key={y}>
          <ellipse cx="8.6" cy={y} rx="2.2" ry="1.2" />
          <ellipse cx="15.4" cy={y} rx="2.2" ry="1.2" />
        </g>
      ))}
    </>
  ),
  pine: (
    <>
      <path d="M11 18.5h2V22h-2z" />
      <path d="M11.4 18.5Q10 11 6.5 2.5" />
      <path d="M12.6 18.5Q14 11 17.5 2.5" />
    </>
  ),
  metasequoia: (
    <>
      <path d="M12 21V3" />
      <path d="M12 6H8.5M12 6h3.5M12 9H8M12 9h4M12 12H7.5M12 12h4.5M12 15H8M12 15h4M12 18H9M12 18h3" />
    </>
  ),
  oak: (
    <>
      <path d="M12 21v-4" />
      <path d="M12 17 7 15l2-2-5-2 4-1.5L5 6l5 1 2-5 2 5 5-1-3 3.5 4 1.5-5 2 2 2z" />
    </>
  ),
  chestnut: (
    <>
      <path d="M12 21v-8" />
      {[-72, -36, 0, 36, 72].map((deg) => (
        <ellipse key={deg} cx="12" cy="7.5" rx="1.7" ry="5" transform={`rotate(${deg} 12 13)`} />
      ))}
    </>
  ),
  tree: (
    <>
      <path d="M12 21v-7" />
      <path d="M12 14c-4.5 0-7-2.5-7-6a7 7 0 0 1 14 0c0 3.5-2.5 6-7 6z" />
      <path d="M9 17h6" />
    </>
  ),
}

export default function SpeciesIcon({ species }: { species: string }) {
  return (
    <span className="species-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {SHAPES[SPECIES_KEY[species] ?? 'tree']}
      </svg>
    </span>
  )
}
