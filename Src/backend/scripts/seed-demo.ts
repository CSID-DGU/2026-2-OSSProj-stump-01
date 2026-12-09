// 시연용 목업 데이터 넣기 (중구 관리청)
//   npm run seed:demo            기존 목업을 지우고 새로 넣는다
//   npm run seed:demo -- --reset 목업만 지운다
//
// 무엇을 넣나: 시민 48명(본인인증·주소 완료), 단체 3곳, 돌보미 신청(승인·종료·대기·반려), 지난 1년의 활동 기록과 사진,
// 월간 보고서(승인·검토 대기·보완 요청)와 봉사시간, 이상 신고(확인 필요·현장 확인·조치 완료), 물품 신청, 나무 이야기와 받은 호응,
// 배지, 알림. 나이테(#12), 한눈에 보기·처리 큐(#71·#20), 사각지대(#22), 상부 보고(#73)가 진짜처럼 보이게 한다.
//
// - 날짜는 실행하는 날(한국 시간) 기준으로 만든다. 언제 돌려도 "지난 1년"처럼 보인다.
// - 같은 씨앗값의 난수를 써서 다시 돌려도 같은 모양이 나온다.
// - 목업 계정은 이메일이 모두 @demo.treecare.local 이라 쉽게 지운다. 비밀번호는 Src/.env 의 DEMO_PASSWORD(8자 이상)로
//   정하고 저장소에는 적지 않는다. 구청 담당자 계정도 같이 만들며, 기존 담당자 계정(중구)으로 봐도 같은 데이터가 보인다.
// - 폭염일(weather.is_heatwave)에는 활동을 거의 하지 않고, 여름·겨울엔 활동이 줄고, 몇 명은 가을부터 활동을 멈춘다.
//   기상 자료가 없으면 폭염 반영 없이 넣는다(data/README.md로 먼저 기상 자료를 넣는 것을 권한다).
// - 실서비스 DB에서 돌리지 않는다. NODE_ENV=production이면 멈춘다.
import { createHash } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { hashPassword } from '../citizen/auth.js';
import { uploadDir } from '../common/config.js';
import { closePool, getPool } from '../common/db.js';
import {
  ACTIVITY_KINDS, ACTIVITY_PLANS, DURATIONS, GIVEN_NAMES, MEMOS, MOTIVATIONS, NICKNAMES, ORGANIZATIONS, REJECT_REASONS,
  RENTAL_ITEMS, RENTAL_REJECT_REASONS, REPLIES, REPORT_TEXT, REVISION_NOTES, STORY_ENTRIES, SURNAMES, reportSvg, seasonOf, treeSvg,
  type Season,
} from './demo-content.js';

// ── 기준값 ──
const AGENCY = '중구';
const DONGS = ['신당동', '장충동2가', '중림동', '순화동', '남대문로5가'];
const DEMO_DOMAIN = 'demo.treecare.local';
const PASSWORD = process.env.DEMO_PASSWORD ?? ''; // .env 에서 받는다(저장소에 비밀번호를 적지 않는다)
const MIN_PASSWORD_LENGTH = 8; // 가입 API(/auth/signup)의 최소 길이와 같다
const CITIZENS = 48;
const CARED_TREES = 40; // 돌보미가 붙는 나무
const EXTRA_REPORT_TREES = 10; // 돌보미 없이 신고만 있는 나무
const SEED = 20261201;
const FILE_PREFIX = 'demo-'; // uploads 폴더의 목업 그림 파일 이름 앞부분

// 월별 하루 활동 확률(한 사람·한 나무 기준). 봄·가을이 많고 한여름·한겨울이 적다
const DAILY_CHANCE: Record<number, number> = { 1: 0.1, 2: 0.12, 3: 0.2, 4: 0.26, 5: 0.27, 6: 0.22, 7: 0.12, 8: 0.1, 9: 0.22, 10: 0.27, 11: 0.2, 12: 0.12 };

// ── 난수 (씨앗값이 같으면 같은 결과) ──
let rngState = SEED;
function rand(): number {
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const chance = (p: number) => rand() < p;
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const pickSome = <T>(xs: readonly T[], n: number): T[] => [...xs].sort(() => rand() - 0.5).slice(0, n);

// ── 날짜 (YYYY-MM-DD 문자열, 한국 시간) ──
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
function addDays(d: string, n: number): string {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
const addYears = (d: string, n: number) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;
const at = (d: string, hour: number, minute = 0) => new Date(`${d}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+09:00`);
const monthOf = (d: string) => Number(d.slice(5, 7));
const monthKey = (d: string) => d.slice(0, 7);
const lastDayOfMonth = (key: string) => addDays(`${addMonthKey(key, 1)}-01`, -1);
function addMonthKey(key: string, n: number): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
const minDate = (a: string, b: string) => (a < b ? a : b);
const maxDate = (a: string, b: string) => (a > b ? a : b);
const now = new Date();
/** 만든 시각이 지금보다 뒤로 가지 않게 한다(새벽에 돌려도 미래 시각이 생기지 않게) */
const past = (d: Date) => (d > now ? new Date(now.getTime() - 60_000 * int(5, 50)) : d);
const daysAgo = (n: number, hour = 10) => at(addDays(today, -n), hour, int(0, 59));
const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];

// ── 지우기 ──
async function reset(db: PoolClient): Promise<void> {
  const demo = `SELECT id FROM users WHERE email LIKE '%@${DEMO_DOMAIN}'`;
  const storyIds = (
    await db.query<{ story_id: number }>(`SELECT DISTINCT story_id FROM story_entries WHERE user_id IN (${demo})`)
  ).rows.map((r) => r.story_id);
  await db.query(`DELETE FROM notifications WHERE user_id IN (${demo})`);
  await db.query(`DELETE FROM story_reactions WHERE story_entry_id IN (SELECT id FROM story_entries WHERE user_id IN (${demo}))`);
  await db.query(`DELETE FROM story_entries WHERE user_id IN (${demo})`);
  // 목업 글만 있던 이야기는 같이 지운다(다른 사람 글이 남은 이야기는 그대로)
  await db.query('DELETE FROM stories s WHERE s.id = ANY($1::bigint[]) AND NOT EXISTS (SELECT 1 FROM story_entries e WHERE e.story_id = s.id)', [storyIds]);
  await db.query(`DELETE FROM volunteer_hours WHERE user_id IN (${demo})`);
  await db.query(`DELETE FROM notifications WHERE report_id IN (SELECT p.id FROM reports p JOIN records r ON r.id = p.record_id WHERE r.user_id IN (${demo}))`);
  await db.query(`DELETE FROM reports WHERE record_id IN (SELECT id FROM records WHERE user_id IN (${demo}))`);
  await db.query(`DELETE FROM record_photos WHERE record_id IN (SELECT id FROM records WHERE user_id IN (${demo}))`);
  await db.query(`DELETE FROM records WHERE user_id IN (${demo})`);
  await db.query(`DELETE FROM monthly_reports WHERE user_id IN (${demo})`);
  await db.query(`DELETE FROM caregiver_applications WHERE user_id IN (${demo})`);
  await db.query(`DELETE FROM rentals WHERE user_id IN (${demo})`);
  await db.query(`DELETE FROM user_badges WHERE user_id IN (${demo})`);
  await db.query(`DELETE FROM organization_members WHERE user_id IN (${demo}) OR organization_id IN (SELECT id FROM organizations WHERE invite_code LIKE 'DEMO-%')`);
  await db.query("DELETE FROM organization_sections WHERE organization_id IN (SELECT id FROM organizations WHERE invite_code LIKE 'DEMO-%')");
  await db.query("DELETE FROM organizations WHERE invite_code LIKE 'DEMO-%'");
  // 목업 담당자가 실제 데이터를 처리한 적이 있으면(심사·검토·신고 처리) 그 계정은 남긴다
  await db.query('SAVEPOINT officer');
  try {
    await db.query(`DELETE FROM users WHERE email LIKE '%@${DEMO_DOMAIN}'`);
  } catch {
    await db.query('ROLLBACK TO SAVEPOINT officer');
    await db.query(`DELETE FROM users WHERE email LIKE '%@${DEMO_DOMAIN}' AND role = 'citizen'`);
    console.log('  목업 담당자 계정은 실제 데이터를 처리한 기록이 있어 남겼다.');
  }
}

async function removeDemoFiles(): Promise<void> {
  const dir = uploadDir();
  const files = await readdir(dir).catch(() => [] as string[]);
  await Promise.all(files.filter((f) => f.startsWith(FILE_PREFIX)).map((f) => rm(join(dir, f))));
}

// ── 그림 파일 ──
async function writeDemoFiles(): Promise<{ season: Record<Season, string[]>; report: Record<string, string> }> {
  const dir = uploadDir();
  await mkdir(dir, { recursive: true });
  const season = { spring: [], summer: [], autumn: [], winter: [] } as Record<Season, string[]>;
  for (const s of SEASONS) {
    for (let v = 0; v < 3; v += 1) {
      const name = `${FILE_PREFIX}${s}-${v}.svg`;
      await writeFile(join(dir, name), treeSvg(s, v));
      season[s].push(`/uploads/${name}`);
    }
  }
  const report: Record<string, string> = {};
  for (const category of Object.keys(REPORT_TEXT)) {
    const name = `${FILE_PREFIX}report-${category}.svg`;
    await writeFile(join(dir, name), reportSvg(category));
    report[category] = `/uploads/${name}`;
  }
  return { season, report };
}

// ── 넣기 ──
type Citizen = { id: number; name: string; nickname: string; phone: string; address: string; educated: boolean; diligence: number; quitFrom: string | null };
type Tree = { id: number; district: string; dong: string; road: string | null; lng: number; lat: number; species: string };
type Caregiving = { userId: number; treeId: number; start: string; end: string };

async function seed(db: PoolClient): Promise<Record<string, number>> {
  const count: Record<string, number> = {};
  const add = (k: string, n = 1) => (count[k] = (count[k] ?? 0) + n);
  const pics = await writeDemoFiles();
  const passwordHash = await hashPassword(PASSWORD);

  // 기상: 폭염일
  const heat = new Set(
    (
      await db.query<{ d: string }>(
        "SELECT to_char(date, 'YYYY-MM-DD') AS d FROM weather WHERE region = 'seoul' AND is_heatwave AND date >= $1::date - 400",
        [today],
      )
    ).rows.map((r) => r.d),
  );

  // 구청 담당자
  const officer = (
    await db.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, nickname, real_name, role, agency) VALUES ($1, $2, '중구 녹지과 담당자', '김주무관', 'officer', $3) RETURNING id`,
      [`junggu@${DEMO_DOMAIN}`, passwordHash, AGENCY],
    )
  ).rows[0]!.id;
  add('구청 담당자');

  // 시민
  const citizens: Citizen[] = [];
  for (let i = 0; i < CITIZENS; i += 1) {
    const name = SURNAMES[i % SURNAMES.length]! + GIVEN_NAMES[(i * 7) % GIVEN_NAMES.length]!;
    const nickname = NICKNAMES[i % NICKNAMES.length]!;
    const birth = `${int(1952, 2010)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`;
    const phone = `010-5${String(200 + i).padStart(3, '0')}-${String(int(1000, 9999))}`;
    const dong = pick(DONGS);
    const address = `서울특별시 중구 ${dong} ${int(1, 400)}-${int(1, 30)}`;
    const educated = chance(0.7);
    const joined = daysAgo(int(200, 420));
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, nickname, real_name, role, birth_date, phone, postal_code, address,
                          identity_ci_hash, identity_verified_at, education_completed_at, ranking_hidden, created_at)
       VALUES ($1, $2, $3, $4, 'citizen', $5, $6, $7, $8, $9, $10, $11, $12, $10) RETURNING id`,
      [
        `citizen${String(i + 1).padStart(2, '0')}@${DEMO_DOMAIN}`, passwordHash, nickname, name, birth, phone, `04${int(500, 620)}`, address,
        createHash('sha256').update(`demo-ci-${i}`).digest('hex'), joined, educated ? new Date(joined.getTime() + 86400000 * int(3, 40)) : null, i % 23 === 5,
      ],
    );
    citizens.push({ id: rows[0]!.id, name, nickname, phone, address, educated, diligence: 0.5 + rand() * 0.9, quitFrom: null });
  }
  add('시민', citizens.length);

  // 단체: 앞 18명을 6명씩 나눠 가입시킨다(첫 사람이 관리자). 관심 구간은 회원들이 돌보는 나무가 정해진 뒤 넣는다
  const orgIds: number[] = [];
  for (const [k, org] of ORGANIZATIONS.entries()) {
    const { rows } = await db.query<{ id: number }>('INSERT INTO organizations (name, invite_code, created_at) VALUES ($1, $2, $3) RETURNING id', [org.name, org.code, daysAgo(int(300, 380))]);
    const orgId = rows[0]!.id;
    for (let j = 0; j < 6; j += 1) {
      await db.query('INSERT INTO organization_members (organization_id, user_id, role, joined_at) VALUES ($1, $2, $3, $4)', [orgId, citizens[k * 6 + j]!.id, j === 0 ? 'admin' : 'member', daysAgo(int(200, 300))]);
    }
    orgIds.push(orgId);
    add('단체');
  }
  const orgOf = (idx: number) => (idx < 18 ? ORGANIZATIONS[Math.floor(idx / 6)]! : null);

  // 나무: 동마다 노선을 따라 고르게 고른다
  const trees: Tree[] = [];
  const perDong = Math.ceil((CARED_TREES + EXTRA_REPORT_TREES) / DONGS.length);
  for (const dong of DONGS) {
    const { rows } = await db.query<Tree>(
      `SELECT id, district, dong, road_name AS road, ST_X(location::geometry) AS lng, ST_Y(location::geometry) AS lat, species
       FROM trees WHERE agency = $1 AND dong = $2 ORDER BY road_name NULLS LAST, id`,
      [AGENCY, dong],
    );
    const step = Math.max(1, Math.floor(rows.length / perDong));
    for (let i = 0; i < rows.length && trees.filter((t) => t.dong === dong).length < perDong; i += step) trees.push(rows[i]!);
  }
  if (trees.length < CARED_TREES + EXTRA_REPORT_TREES) throw new Error(`중구 나무가 부족하다(${trees.length}그루). data/README.md로 가로수를 먼저 적재한다.`);
  const caredTrees = trees.slice(0, CARED_TREES);
  const reportOnlyTrees = trees.slice(CARED_TREES, CARED_TREES + EXTRA_REPORT_TREES);

  // 돌보미: 앞 34명. 한 나무에 1~3명. 6명은 가을부터 활동을 멈춘다(사각지대), 3명은 기간이 끝났다(종료)
  const caregivers = citizens.slice(0, 34);
  for (const c of pickSome(caregivers, 6)) c.quitFrom = addDays(today, -int(25, 80));
  const caregivings: Caregiving[] = [];
  const insertApplication = async (o: {
    citizen: Citizen; tree: Tree; status: 'approved' | 'ended' | 'pending' | 'rejected'; start: string; createdAt: Date; reviewedAt?: Date; rejectReason?: string;
  }) => {
    const idx = citizens.indexOf(o.citizen);
    const org = orgOf(idx);
    const asGroup = org !== null && chance(0.5);
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO caregiver_applications
         (user_id, tree_id, status, period_start, period_end, motivation, reject_reason, reviewed_by, reviewed_at, created_at,
          applicant_name, contact_person, headcount, postal_code, address, phone, participation_type, activity_plan, organization_intro, agreed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$10) RETURNING id`,
      [
        o.citizen.id, o.tree.id, o.status, o.start, addDays(addYears(o.start, 1), -1), pick(MOTIVATIONS), o.rejectReason ?? null,
        o.reviewedAt ? officer : null, o.reviewedAt ?? null, o.createdAt,
        asGroup ? org.name : o.citizen.name, asGroup ? `${o.citizen.name} (총무)` : null, asGroup ? int(4, 15) : int(1, 3), '04600', o.citizen.address, o.citizen.phone,
        asGroup ? 'civic_group' : 'individual', pick(ACTIVITY_PLANS), asGroup ? `${org.name}은(는) 중구 주민이 모여 동네 가로수를 함께 돌보는 모임입니다.` : null,
      ],
    );
    return rows[0]!.id;
  };
  const notify = (userId: number, type: string, title: string, body: string, createdAt: Date, extra: { treeId?: number; reportId?: number } = {}) =>
    db.query(
      'INSERT INTO notifications (user_id, type, tree_id, report_id, title, body, created_at, read_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [userId, type, extra.treeId ?? null, extra.reportId ?? null, title, body, past(createdAt), createdAt < daysAgo(5) && chance(0.85) ? past(new Date(createdAt.getTime() + 3600000 * int(1, 30))) : null],
    );
  const treeLabel = (t: Tree) => `${t.road ?? t.dong} ${t.species}`;

  for (const [i, tree] of caredTrees.entries()) {
    const n = i < 4 ? 3 : i < 14 ? 2 : 1; // 앞 4그루는 돌보미가 많은 "대표 나무"
    for (let k = 0; k < n; k += 1) {
      const c = caregivers[(i * 3 + k * 11) % caregivers.length]!;
      if (caregivings.some((g) => g.userId === c.id && g.treeId === tree.id)) continue;
      const ended = caregivings.length % 17 === 3; // 몇 건은 지난 기간이 끝나 종료
      const start = ended ? addDays(today, -int(380, 420)) : addDays(today, -int(150, 345));
      const end = addDays(addYears(start, 1), -1);
      const createdAt = at(addDays(start, -int(5, 20)), int(9, 22));
      const reviewedAt = past(new Date(createdAt.getTime() + 86400000 * int(1, 5)));
      await insertApplication({ citizen: c, tree, status: end < today ? 'ended' : 'approved', start, createdAt, reviewedAt });
      await notify(c.id, 'application_result', '돌보미 신청이 승인되었어요', `${treeLabel(tree)} 돌보미로 승인되었어요. 활동 기간: ${start} ~ ${end}`, reviewedAt, { treeId: tree.id });
      caregivings.push({ userId: c.id, treeId: tree.id, start, end });
      add(end < today ? '신청서(종료)' : '신청서(승인)');
    }
  }
  // 단체 관심 구간: 회원들이 돌보는 나무가 가장 많은 길 2곳(단체끼리 겹치지 않게).
  // "길"은 구간 리포트(citizen/organization-sections.ts)와 같은 기준: 노선명 → 동 → 자치구 중 있는 것, 자치구는 나무가 서 있는 곳
  const takenPlaces = new Set<string>();
  for (const [k, orgId] of orgIds.entries()) {
    const memberIds = new Set(citizens.slice(k * 6, k * 6 + 6).map((c) => c.id));
    const placeCount = new Map<string, { district: string; place: string; n: number }>();
    for (const g of caregivings.filter((x) => memberIds.has(x.userId))) {
      const t = trees.find((x) => x.id === g.treeId)!;
      const place = t.road ?? t.dong ?? t.district;
      const key = `${t.district}|${place}`;
      placeCount.set(key, { district: t.district, place, n: (placeCount.get(key)?.n ?? 0) + 1 });
    }
    const top = [...placeCount.entries()].filter(([key]) => !takenPlaces.has(key)).sort((a, b) => b[1].n - a[1].n).slice(0, 2);
    for (const [key, v] of top) {
      takenPlaces.add(key);
      await db.query('INSERT INTO organization_sections (organization_id, district, place) VALUES ($1, $2, $3)', [orgId, v.district, v.place]);
      add('단체 관심 구간');
    }
  }

  // 심사 대기: 새로 온 시민 14명과 나무를 더 맡으려는 돌보미 3명. 1~26일 전에 냈다(오래 기다린 순으로 보인다)
  const hasOpen = new Set(caregivings.map((g) => `${g.userId}|${g.treeId}`));
  const takeTree = (c: Citizen, pool: Tree[]) => {
    const tree = pool.find((t) => !hasOpen.has(`${c.id}|${t.id}`) && chance(0.3)) ?? pool.find((t) => !hasOpen.has(`${c.id}|${t.id}`))!;
    hasOpen.add(`${c.id}|${tree.id}`);
    return tree;
  };
  for (const c of [...citizens.slice(34), ...pickSome(caregivers, 3)]) {
    await insertApplication({ citizen: c, tree: takeTree(c, trees), status: 'pending', start: addDays(today, int(3, 30)), createdAt: daysAgo(int(1, 26), int(8, 23)) });
    add('신청서(심사 대기)');
  }
  for (const c of pickSome(citizens.slice(34), 3)) {
    const tree = takeTree(c, reportOnlyTrees);
    const created = daysAgo(int(30, 120));
    const reviewedAt = new Date(created.getTime() + 86400000 * int(2, 6));
    const reason = pick(REJECT_REASONS);
    await insertApplication({ citizen: c, tree, status: 'rejected', start: addDays(today, -int(10, 25)), createdAt: created, reviewedAt, rejectReason: reason });
    await notify(c.id, 'application_result', '돌보미 신청이 반려되었어요', `${treeLabel(tree)} 돌보미 신청이 반려되었어요. 사유: ${reason}`, reviewedAt, { treeId: tree.id });
    add('신청서(반려)');
  }

  // 활동 기록: 돌봄 기간마다 날짜를 하루씩 보며 확률로 남긴다
  const treeById = new Map(trees.map((t) => [t.id, t]));
  type Rec = { id: number; userId: number; date: string; minutes: number };
  const records: Rec[] = [];
  const firstDay = addDays(today, -365);
  for (const g of caregivings) {
    const c = citizens.find((x) => x.id === g.userId)!;
    const tree = treeById.get(g.treeId)!;
    const from = maxDate(g.start, firstDay);
    const to = minDate(g.end, minDate(today, c.quitFrom ?? today));
    for (let d = from; d <= to; d = addDays(d, 1)) {
      let p = DAILY_CHANCE[monthOf(d)]! * c.diligence;
      if (heat.has(d)) p *= 0.15; // 폭염일엔 거의 나가지 않는다
      if (d === today) p = 0.45; // 오늘 아침에 다녀온 사람도 있다
      if (!chance(p)) continue;
      const month = monthOf(d);
      const season = seasonOf(month);
      const kinds = pickSome(ACTIVITY_KINDS, chance(0.6) ? 1 : 2).join(', ');
      const minutes = pick(DURATIONS);
      const verification = chance(0.48) ? 'location' : chance(0.92) ? 'photo' : 'none';
      const photoCount = verification === 'photo' ? int(1, 2) : chance(0.3) ? 1 : 0;
      const hour = season === 'summer' ? pick([6, 7, 19, 20]) : pick([7, 8, 12, 17, 18]);
      const recordedAt = d === today ? at(d, int(6, 9), int(0, 59)) : at(d, hour, int(0, 59));
      if (recordedAt > now) continue;
      const photos = Array.from({ length: photoCount }, () => pick(pics.season[season]));
      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO records (tree_id, user_id, type, recorded_at, created_at, activity_date, activity_kind, duration_min, memo, verification, photo_url)
         VALUES ($1, $2, 'activity', $3, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [tree.id, c.id, recordedAt, d, kinds, minutes, chance(0.35) ? pick(MEMOS[season]) : null, verification, photos[0] ?? null],
      );
      for (const [pos, url] of photos.entries()) {
        await db.query('INSERT INTO record_photos (record_id, url, position, created_at) VALUES ($1, $2, $3, $4)', [rows[0]!.id, url, pos + 1, recordedAt]);
      }
      records.push({ id: rows[0]!.id, userId: c.id, date: d, minutes });
    }
  }
  add('활동 기록', records.length);

  // 배지: 활동 기록 5회·10회째 날
  for (const c of citizens) {
    const mine = records.filter((r) => r.userId === c.id).sort((a, b) => (a.date < b.date ? -1 : 1));
    for (const [code, nth] of [['caregiver_5', 5], ['caregiver_10', 10]] as const) {
      if (mine.length >= nth) {
        await db.query('INSERT INTO user_badges (user_id, badge_code, earned_at) VALUES ($1, $2, $3)', [c.id, code, at(mine[nth - 1]!.date, 20)]);
        add('배지');
      }
    }
  }

  // 월간 보고서: 지난달까지, 사람·달마다 하나. 월말~다음 달 6일 사이에 낸다
  const thisMonth = monthKey(today);
  const byUserMonth = new Map<string, Rec[]>();
  for (const r of records) {
    if (monthKey(r.date) >= thisMonth) continue;
    const key = `${r.userId}|${monthKey(r.date)}`;
    byUserMonth.set(key, [...(byUserMonth.get(key) ?? []), r]);
  }
  for (const [key, recs] of byUserMonth) {
    const [userIdText, month] = key.split('|') as [string, string];
    const userId = Number(userIdText);
    const c = citizens.find((x) => x.id === userId)!;
    if (c.quitFrom && month >= monthKey(c.quitFrom)) continue; // 활동을 멈춘 사람은 마지막 달 보고서를 안 냈다
    if (chance(0.06)) continue; // 가끔 그냥 안 낸 달도 있다
    const submitDay = addDays(lastDayOfMonth(month), int(-2, 6));
    const submittedAt = at(submitDay, int(19, 23), int(0, 59));
    if (submittedAt > now) continue; // 아직 안 냄(미제출)
    const total = recs.reduce((s, r) => s + r.minutes, 0);
    const age = (now.getTime() - submittedAt.getTime()) / 86400000;
    const status = age < 9 ? 'submitted' : chance(0.03) ? 'revision_requested' : 'approved';
    const reviewedAt = status === 'submitted' ? null : past(new Date(submittedAt.getTime() + 86400000 * int(1, Math.min(7, Math.floor(age)))));
    const note = status === 'revision_requested' ? pick(REVISION_NOTES) : status === 'approved' && chance(0.3) ? '수고 많으셨습니다' : null;
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO monthly_reports (user_id, agency, status, total_minutes, review_note, reviewed_by, reviewed_at, submitted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [userId, AGENCY, status, total, note, reviewedAt ? officer : null, reviewedAt, submittedAt],
    );
    const reportId = rows[0]!.id;
    await db.query('UPDATE records SET monthly_report_id = $1 WHERE id = ANY($2::bigint[])', [reportId, recs.map((r) => r.id)]);
    add(`월간 보고서(${status === 'approved' ? '승인' : status === 'submitted' ? '검토 대기' : '보완 요청'})`);
    if (status === 'approved' && reviewedAt) {
      await db.query('INSERT INTO volunteer_hours (user_id, monthly_report_id, minutes, recorded_by, recorded_at) VALUES ($1, $2, $3, $4, $5)', [userId, reportId, total, officer, reviewedAt]);
      await notify(userId, 'monthly_report_result', '월간 보고서가 승인되었어요', `${month.replace('-', '년 ')}월 보고서가 승인되어 봉사시간 ${Math.floor(total / 60)}시간 ${total % 60}분이 기록되었어요.`, reviewedAt);
    } else if (status === 'revision_requested' && reviewedAt) {
      await notify(userId, 'monthly_report_result', '월간 보고서 보완 요청이 있어요', `${month.replace('-', '년 ')}월 보고서: ${note}`, reviewedAt);
    }
  }

  // 이상 신고: 지난 10개월. 오래된 것은 대부분 조치 완료, 최근 것은 확인 필요·현장 확인
  const URGENCY: Record<string, 'low' | 'high'> = { leaning: 'high', broken_branch: 'high', pest: 'low', withering: 'low', other: 'low' };
  const CATEGORY_WEIGHT = ['broken_branch', 'broken_branch', 'pest', 'pest', 'withering', 'leaning', 'other', 'other'];
  const caregiversOf = (treeId: number) => caregivings.filter((g) => g.treeId === treeId).map((g) => g.userId);
  const reportPlans: { age: number; status: 'pending' | 'inspecting' | 'resolved' }[] = [
    ...[1, 2, 3, 4, 6, 9, 13, 21, 34, 47].map((age) => ({ age, status: 'pending' as const })),
    ...[3, 5, 8, 12, 17, 26].map((age) => ({ age, status: 'inspecting' as const })),
    ...Array.from({ length: 26 }, () => ({ age: int(12, 300), status: 'resolved' as const })),
  ];
  for (const plan of reportPlans) {
    const tree = chance(0.6) ? pick(caredTrees) : pick(reportOnlyTrees);
    const cares = caregiversOf(tree.id);
    const caregiverId = cares.length > 0 && chance(0.6) ? pick(cares) : null; // 그 나무 돌보미가 신고한 경우
    const reporter = caregiverId !== null ? citizens.find((c) => c.id === caregiverId)! : pick(citizens);
    const category = pick(CATEGORY_WEIGHT);
    const createdAt = daysAgo(plan.age, int(7, 21));
    const photo = pics.report[category]!;
    const { rows: rec } = await db.query<{ id: number }>(
      `INSERT INTO records (tree_id, user_id, type, recorded_at, created_at, memo, photo_url, location)
       VALUES ($1, $2, 'report', $3, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography) RETURNING id`,
      [tree.id, reporter.id, createdAt, pick(REPORT_TEXT[category]!.memo), photo, tree.lng + (rand() - 0.5) / 20000, tree.lat + (rand() - 0.5) / 20000],
    );
    await db.query('INSERT INTO record_photos (record_id, url, position, created_at) VALUES ($1, $2, 1, $3)', [rec[0]!.id, photo, createdAt]);
    const inspectedAt = plan.status === 'pending' ? null : past(new Date(createdAt.getTime() + 86400000 * Math.min(plan.age - 0.5, int(1, 5))));
    const resolvedAt = plan.status === 'resolved' ? past(new Date(inspectedAt!.getTime() + 86400000 * Math.min(Math.max(plan.age - 6, 0.5), int(1, 15)))) : null;
    const action = plan.status === 'resolved' ? pick(REPORT_TEXT[category]!.action) : plan.status === 'inspecting' && chance(0.6) ? '현장 확인 일정을 잡았습니다' : null;
    const { rows: rep } = await db.query<{ id: number }>(
      `INSERT INTO reports (record_id, category, urgency, status, agency, is_trusted, handled_by, action_note, inspected_at, resolved_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [rec[0]!.id, category, URGENCY[category], plan.status, AGENCY, reporter.educated, plan.status === 'pending' ? null : officer, action, inspectedAt, resolvedAt, createdAt],
    );
    add(`이상 신고(${plan.status === 'pending' ? '확인 필요' : plan.status === 'inspecting' ? '현장 확인' : '조치 완료'})`);
    if (resolvedAt) {
      await notify(reporter.id, 'report_resolved', '신고하신 나무의 조치가 끝났어요', `${treeLabel(tree)} 신고가 조치 완료되었어요. 조치 내용: ${action}`, resolvedAt, { treeId: tree.id, reportId: rep[0]!.id });
      for (const uid of cares.filter((u) => u !== reporter.id)) {
        await notify(uid, 'report_resolved', '돌보는 나무의 신고가 조치되었어요', `${treeLabel(tree)} 신고가 조치 완료되었어요. 조치 내용: ${action}`, resolvedAt, { treeId: tree.id, reportId: rep[0]!.id });
      }
    }
  }

  // 물품: 지급 목록과 신청. 여름 물품은 5~9월에만
  const itemIds = new Map<string, number>();
  for (const item of RENTAL_ITEMS) {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO rental_items (agency, name, stock) VALUES ($1, $2, $3)
       ON CONFLICT (agency, name) DO UPDATE SET stock = EXCLUDED.stock RETURNING id`,
      [AGENCY, item.name, item.initial],
    );
    itemIds.set(item.name, rows[0]!.id);
  }
  const used = new Map<string, number>();
  // 지난 신청은 대부분 수령까지 끝났고, 최근 신청 11건은 승인 대기 7건·수령 대기 4건으로 남긴다(처리 화면에 일감이 보이게)
  const rentalPlans: { c: Citizen; age: number; recent?: 'requested' | 'approved' }[] = [];
  for (const c of caregivers) for (let n = int(1, 3); n > 0; n -= 1) rentalPlans.push({ c, age: int(10, 330) });
  for (const [k, c] of pickSome(caregivers, 11).entries()) rentalPlans.push({ c, age: k < 7 ? int(0, 6) : int(2, 9), recent: k < 7 ? 'requested' : 'approved' });
  for (const { c, age, recent } of rentalPlans) {
    {
      const created = past(daysAgo(age, int(9, 21)));
      const month = monthOf(addDays(today, -age));
      const options = RENTAL_ITEMS.filter((it) => it.season === null || (it.season as readonly number[]).includes(month));
      const item = pick(options);
      const quantity = item.name.startsWith('쓰레기봉투') ? int(5, 10) : 1;
      const status = recent ?? (chance(0.06) ? 'rejected' : 'received');
      const handledAt = status === 'requested' ? null : past(new Date(created.getTime() + 86400000 * Math.min(age - 0.3, int(1, 3))));
      const receivedAt = status === 'received' ? past(new Date(handledAt!.getTime() + 86400000 * int(1, 5))) : null;
      const reason = status === 'rejected' ? pick(RENTAL_REJECT_REASONS) : null;
      await db.query(
        `INSERT INTO rentals (item_id, user_id, quantity, status, handled_by, handled_at, received_at, created_at, reject_reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [itemIds.get(item.name), c.id, quantity, status, handledAt ? officer : null, handledAt, receivedAt, created, reason],
      );
      if (status === 'approved' || status === 'received') used.set(item.name, (used.get(item.name) ?? 0) + quantity);
      if (handledAt && status !== 'received') {
        await notify(c.id, 'rental_result', status === 'rejected' ? '물품 신청이 반려되었어요' : '물품 신청이 승인되었어요',
          status === 'rejected' ? `${item.name} 신청이 반려되었어요. 사유: ${reason}` : `${item.name} ${quantity}개 신청이 승인되었어요. 구청에서 받아 가세요.`, handledAt);
      }
      add(`물품 신청(${{ requested: '승인 대기', approved: '수령 대기', received: '수령', rejected: '반려' }[status]})`);
    }
  }
  for (const item of RENTAL_ITEMS) {
    await db.query('UPDATE rental_items SET stock = $2 WHERE id = $1', [itemIds.get(item.name), Math.max(3, item.initial - (used.get(item.name) ?? 0))]);
  }

  // 나무 이야기: 대표 나무와 몇 그루에 돌보미들이 계절마다 글을 덧붙인다. 공개 글에는 지나가는 시민의 호응
  for (const tree of caredTrees.slice(0, 14)) {
    const cares = caregivings.filter((g) => g.treeId === tree.id);
    if (cares.length === 0) continue;
    const { rows: st } = await db.query<{ id: number }>('INSERT INTO stories (tree_id, created_at) VALUES ($1, $2) RETURNING id', [tree.id, at(maxDate(cares[0]!.start, firstDay), 20)]);
    const entries = tree === caredTrees[0] ? 6 : int(1, 4);
    for (let e = 0; e < entries; e += 1) {
      const g = pick(cares);
      const from = maxDate(g.start, firstDay);
      const span = Math.max(1, (new Date(`${minDate(g.end, today)}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86400000);
      const d = addDays(from, Math.floor((span * (e + rand())) / entries));
      const createdAt = at(d, int(19, 22), int(0, 59));
      if (createdAt > now) continue;
      const season = seasonOf(monthOf(d));
      const isPublic = chance(0.85);
      const { rows: en } = await db.query<{ id: number }>(
        `INSERT INTO story_entries (story_id, user_id, body, photo_url, created_at, author_display, is_public)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [st[0]!.id, g.userId, pick(STORY_ENTRIES[season]), chance(0.5) ? pick(pics.season[season]) : null, createdAt, chance(0.3) ? 'real_name' : 'nickname', isPublic],
      );
      add('이야기 글');
      if (!isPublic) continue;
      const reactions = int(0, tree === caredTrees[0] ? 18 : 9);
      for (let x = 0; x < reactions; x += 1) {
        const reactedOn = minDate(today, addDays(d, int(0, 60)));
        const reply = chance(0.2);
        await db.query(
          'INSERT INTO story_reactions (story_entry_id, kind, body, device_key, reacted_on, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
          [en[0]!.id, reply ? 'reply' : 'like', reply ? pick(REPLIES) : null, Array.from({ length: 24 }, () => '0123456789abcdef'[int(0, 15)]).join(''), reactedOn, past(at(reactedOn, int(8, 21)))],
        );
        add('받은 호응');
      }
      if (reactions > 0) {
        await notify(g.userId, 'story_reaction', '이야기에 호응이 왔어요', `${treeLabel(tree)} 이야기에 지나가는 시민이 ${reactions}번 호응했어요.`, at(minDate(today, addDays(d, 2)), 12), { treeId: tree.id });
      }
    }
  }
  return count;
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('실서비스(NODE_ENV=production)에서는 목업 데이터를 넣지 않는다.');
  const onlyReset = process.argv.includes('--reset');
  if (!onlyReset && PASSWORD.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Src/.env 에 DEMO_PASSWORD(${MIN_PASSWORD_LENGTH}자 이상)를 먼저 넣어야 한다.`);
  }
  const pool = getPool();
  const db = await pool.connect();
  try {
    await removeDemoFiles();
    await db.query('BEGIN');
    await reset(db);
    const count = onlyReset ? {} : await seed(db);
    await db.query('COMMIT');
    console.log(onlyReset ? '목업 데이터를 지웠다.' : `목업 데이터를 넣었다 (${today} 기준, ${AGENCY}).`);
    for (const [k, v] of Object.entries(count)) console.log(`  ${k}: ${v}`);
    if (!onlyReset) console.log(`\n  로그인: 이메일이 @${DEMO_DOMAIN} 인 계정(구청 1개·시민 ${CITIZENS}개), 비밀번호는 .env 의 DEMO_PASSWORD`);
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
    await closePool();
  }
}

main().catch((err) => {
  console.error('목업 데이터를 넣지 못했다:', err.message);
  console.error(err.stack?.split('\n').slice(1, 4).join('\n'));
  process.exit(1);
});
