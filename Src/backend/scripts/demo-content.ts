// 시연용 목업 데이터에 쓰는 글·이름·그림 (scripts/seed-demo.ts)
// 실제 사람·단체와 겹치지 않도록 지어낸 이름만 쓴다. 사진은 저작권 문제가 없도록 직접 그린 SVG다.

export const SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '류', '홍'];
export const GIVEN_NAMES = [
  '민준', '서연', '도윤', '지우', '하준', '서윤', '은우', '하윤', '지호', '수아', '예준', '지안', '시우', '하은', '주원', '윤서',
  '건우', '채원', '우진', '다은', '현우', '소율', '선우', '예린', '연우', '지민', '정훈', '미숙', '영호', '순자', '상철', '경희',
];
export const NICKNAMES = [
  '은행잎지기', '느티나무친구', '아침산책', '신당동주민', '나무사랑', '초록손', '물뿌리개', '잎새', '가로수지기', '동네숲',
  '참새', '그늘아래', '봄비', '단풍', '산책하는고양이', '나무곁', '새싹', '바람결', '햇살', '도토리',
  '푸른길', '장충동이웃', '중림동지기', '숲길', '열매', '나이테', '보호틀', '오솔길', '꽃샘', '솔잎',
  '하늘빛', '골목나무', '은행알', '플라타너스', '벚꽃길', '연두', '이끼', '뿌리', '가지', '버들',
  '노을', '새벽길', '다산로', '퇴근길', '등굣길', '나무그늘', '토끼풀', '민들레',
];

export const ACTIVITY_KINDS = ['보호틀 정리', '쓰레기 줍기', '잎·가지 상태 살피기', '주변 잡초 정리'] as const;
export const DURATIONS = [20, 30, 30, 30, 60, 60, 90];

/** 달별 짧은 글 (활동 기록 메모) */
export const MEMOS: Record<'spring' | 'summer' | 'autumn' | 'winter', string[]> = {
  spring: ['새순이 많이 올라왔어요', '보호틀 안에 꽃잎이 가득', '꽃가루가 많아 마스크 쓰고 정리했어요', '잎이 연두색으로 반짝여요'],
  summer: ['더워서 해 지고 나왔어요', '매미 소리가 엄청 커요', '보호틀에 담배꽁초가 많았어요', '소나기 뒤라 흙이 촉촉했어요', '그늘이 넓어져서 사람들이 많이 쉬어 가요'],
  autumn: ['잎이 노랗게 물들기 시작했어요', '은행이 많이 떨어져 있어 치웠어요', '낙엽을 모아 봉투에 담았어요', '하늘이 맑아서 사진이 잘 나왔어요'],
  winter: ['가지만 남았지만 겨울눈이 보여요', '눈이 쌓여 보호틀 주변만 쓸었어요', '추워서 짧게 살피고 왔어요', '제설제가 뿌리 쪽에 쌓여 있었어요'],
};

/** 신고 유형별 메모와 구청 조치 내용 */
export const REPORT_TEXT: Record<string, { memo: string[]; action: string[] }> = {
  leaning: {
    memo: ['나무가 인도 쪽으로 많이 기울었어요', '어제 바람 뒤로 지지대가 풀려 흔들려요'],
    action: ['지지대를 다시 묶고 기울기를 바로잡았습니다', '현장 확인 후 지주목을 새로 설치했습니다'],
  },
  broken_branch: {
    memo: ['큰 가지가 꺾여 보행로로 늘어져 있어요', '가지가 부러져 버스정류장 쪽에 걸려 있어요'],
    action: ['꺾인 가지를 제거하고 주변을 정리했습니다', '위험 가지를 잘라 내고 상처 부위를 보호 처리했습니다'],
  },
  pest: {
    memo: ['잎에 하얀 벌레집 같은 게 많아요', '잎이 구멍투성이고 벌레가 보여요'],
    action: ['방제 업체가 약제 방제를 마쳤습니다', '현장 확인 결과 미국흰불나방으로 보여 방제했습니다'],
  },
  withering: {
    memo: ['한쪽 가지 잎이 다 말라 버렸어요', '여름인데 잎이 갈색으로 변했어요'],
    action: ['토양을 개량하고 관수 일정을 잡았습니다', '수세 회복을 위해 영양제를 주입했습니다'],
  },
  other: {
    memo: ['보호틀 덮개가 깨져 발이 빠질 것 같아요', '나무에 현수막 끈이 감겨 있어요'],
    action: ['보호틀 덮개를 교체했습니다', '나무에 감긴 끈과 현수막을 제거했습니다'],
  },
};

export const MOTIVATIONS = [
  '출근길에 매일 보는 나무라서 돌보고 싶어요',
  '아이와 함께 봉사하며 동네 나무를 알아가고 싶어요',
  '은퇴하고 시간이 생겨 동네에 도움이 되고 싶습니다',
  '집 앞 나무 보호틀에 쓰레기가 늘 쌓여 있어서요',
  '학교 봉사 동아리 친구들과 같이 하려고 해요',
];
export const ACTIVITY_PLANS = [
  '주 2회 아침에 보호틀 정리와 쓰레기 줍기',
  '주말마다 가족과 함께 잎 상태를 살피고 기록',
  '퇴근길에 주 1~2회 들러 주변 정리',
  '동아리 회원이 돌아가며 주 3회 방문',
];
export const REJECT_REASONS = [
  '해당 나무는 내년 상반기 수종 교체 예정이라 돌보미를 받지 않습니다',
  '도로 공사 구간이라 안전 문제로 신청을 받기 어렵습니다',
  '신청서의 활동 계획이 비어 있어 보완 후 다시 신청해 주세요',
];
export const REVISION_NOTES = [
  '활동 시간이 하루 기록과 맞지 않습니다. 날짜별 시간을 확인해 다시 내 주세요',
  '사진이 없는 날이 많아 현장 확인이 어렵습니다. 사진을 붙여 다시 내 주세요',
];
export const RENTAL_REJECT_REASONS = ['이번 달 재고가 모두 나갔습니다. 다음 달에 다시 신청해 주세요', '같은 물품을 이미 받으셨습니다'];

export const STORY_ENTRIES: Record<'spring' | 'summer' | 'autumn' | 'winter', string[]> = {
  spring: [
    '올해 처음 새순이 나온 걸 봤어요. 겨우내 걱정했는데 다행이에요.',
    '아이가 이 나무 이름을 지어 줬어요. 이제 지나갈 때마다 인사해요.',
    '꽃잎이 보호틀에 가득 쌓여서 한참 쓸었어요. 봄이 왔네요.',
  ],
  summer: [
    '폭염이라 해 지고 나왔는데 나무 아래만 시원했어요. 고마운 그늘이에요.',
    '장마 뒤에 흙이 많이 쓸려 나가서 구청에 알렸어요. 금방 와 주셨어요.',
    '버스 기다리는 분들이 다 이 나무 그늘에 서 계셨어요.',
  ],
  autumn: [
    '잎이 노랗게 물들었어요. 동네에서 제일 먼저 물드는 나무예요.',
    '은행 냄새 때문에 민원이 많다는데, 그래도 이 길이 제일 예뻐요.',
    '낙엽을 모아 화단 거름으로 쓰자고 이웃분이 제안해 주셨어요.',
  ],
  winter: [
    '잎이 다 졌지만 가지 끝에 겨울눈이 단단히 맺혀 있어요.',
    '눈 온 날 보호틀 주변만 쓸었는데 지나가던 분이 고맙다고 하셨어요.',
    '한 해 동안 이 나무를 돌보며 동네 이웃을 많이 알게 됐어요.',
  ],
};
export const REPLIES = ['저도 매일 지나가요!', '덕분에 길이 깨끗해요', '고맙습니다', '이 나무 정말 예뻐요', '응원해요', '우리 아이도 좋아해요'];

export const RENTAL_ITEMS = [
  { name: '쿨토시', initial: 60, season: [5, 6, 7, 8, 9] },
  { name: '챙 넓은 모자', initial: 40, season: [5, 6, 7, 8, 9] },
  { name: '목장갑', initial: 150, season: null },
  { name: '집게', initial: 40, season: null },
  { name: '쓰레기봉투 20L', initial: 300, season: null },
] as const;

// 관심 구간은 seed-demo.ts가 회원들이 실제로 돌보는 나무의 길 이름으로 정한다(지어낸 길 이름은 나무와 맞지 않는다)
export const ORGANIZATIONS = [
  { name: '신당동 나무마을', code: 'DEMO-SINDANG' },
  { name: '충무로 직장인 봉사단', code: 'DEMO-CHUNGMU' },
  { name: '중림 청소년 숲지기', code: 'DEMO-JUNGNIM' },
] as const;

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export function seasonOf(month: number): Season {
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

// ── 사진 대신 쓰는 그림 (SVG) ──
const SEASON_COLORS: Record<Season, { sky: string; ground: string; leaves: string[] }> = {
  spring: { sky: '#e8f4fb', ground: '#b9d7a0', leaves: ['#f6c6d6', '#bfe3a4', '#f9dbe5'] },
  summer: { sky: '#d9efff', ground: '#8fbf6a', leaves: ['#3f8f3a', '#5aa64a', '#2e7a32'] },
  autumn: { sky: '#fdf1df', ground: '#c9a46b', leaves: ['#f2b636', '#e8902c', '#f6d04d'] },
  winter: { sky: '#eef1f4', ground: '#f7f9fb', leaves: [] },
};

/** 계절 나무 그림. variant로 모양을 조금씩 바꾼다 */
export function treeSvg(season: Season, variant: number): string {
  const c = SEASON_COLORS[season];
  const sway = (variant % 3) * 8 - 8;
  const crowns = c.leaves
    .map((color, i) => {
      const cx = 200 + sway + (i - 1) * 55;
      const cy = 150 - (i === 1 ? 30 : 0) + variant * 3;
      return `<circle cx="${cx}" cy="${cy}" r="${70 - i * 6}" fill="${color}" opacity="0.92"/>`;
    })
    .join('');
  const branches =
    season === 'winter'
      ? `<path d="M200 230 L${150 + sway} 120 M200 200 L${255 + sway} 110 M200 180 L${190 + sway} 80 M${150 + sway} 120 L${120 + sway} 95 M${255 + sway} 110 L${285 + sway} 90" stroke="#6b4f3a" stroke-width="6" stroke-linecap="round" fill="none"/>`
      : '';
  const snow = season === 'winter' ? '<rect x="0" y="300" width="400" height="100" fill="#ffffff"/>' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
<rect width="400" height="400" fill="${c.sky}"/>
<rect x="0" y="300" width="400" height="100" fill="${c.ground}"/>${snow}
<rect x="80" y="318" width="240" height="22" rx="3" fill="#8a8f93"/><rect x="92" y="322" width="216" height="14" fill="#5b4a3c"/>
<rect x="188" y="200" width="24" height="125" rx="6" fill="#6b4f3a"/>${branches}${crowns}
<text x="16" y="388" font-family="sans-serif" font-size="14" fill="#555">TreeCare 시연용 그림</text>
</svg>`;
}

/** 신고 사진 대신 쓰는 그림 */
export function reportSvg(category: string): string {
  const label: Record<string, string> = {
    leaning: '기울어짐', broken_branch: '가지 꺾임', pest: '병해충 의심', withering: '시듦', other: '보호틀 파손',
  };
  const tilt = category === 'leaning' ? 'rotate(14 200 320)' : '';
  const broken =
    category === 'broken_branch'
      ? '<path d="M215 180 L300 230 L330 300" stroke="#6b4f3a" stroke-width="10" fill="none" stroke-linecap="round"/>'
      : '';
  const dots =
    category === 'pest'
      ? Array.from({ length: 14 }, (_, i) => `<circle cx="${140 + (i * 37) % 130}" cy="${110 + (i * 53) % 90}" r="5" fill="#ffffff"/>`).join('')
      : '';
  const leaf = category === 'withering' ? '#b58a3c' : '#5aa64a';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
<rect width="400" height="400" fill="#e9eef1"/><rect x="0" y="300" width="400" height="100" fill="#b8b2a7"/>
<g transform="${tilt}"><rect x="188" y="180" width="24" height="140" rx="6" fill="#6b4f3a"/><circle cx="200" cy="150" r="75" fill="${leaf}"/>${dots}</g>${broken}
<rect x="12" y="12" width="150" height="34" rx="6" fill="#c0392b"/><text x="24" y="35" font-family="sans-serif" font-size="16" fill="#fff">${label[category] ?? '이상'}</text>
<text x="16" y="388" font-family="sans-serif" font-size="14" fill="#555">TreeCare 시연용 그림</text>
</svg>`;
}
