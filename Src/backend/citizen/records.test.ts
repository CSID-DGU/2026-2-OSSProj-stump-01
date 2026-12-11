import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closePool, getPool } from '../common/db.js';
import { createApplication, createTree, createUser, resetData } from '../test/fixtures.js';
import { recordDeps } from './records.js';

const api = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const UPLOAD_DIR = process.env.UPLOAD_DIR!;

// 작은 가짜 이미지. 서버는 파일 형식(MIME)만 보고 내용은 해석하지 않는다.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const photo = (name = 'leaf.jpg') => ({ buffer: JPEG, name, type: 'image/jpeg' });

/** 오늘(한국 시간)에서 days일 옮긴 날짜 'YYYY-MM-DD' */
function seoulDate(days = 0): string {
  return new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}

let me: { id: number; token: string };
let officer: { id: number; token: string };
let tree: number;

beforeEach(async () => {
  await resetData();
  me = await createUser();
  officer = await createUser({ role: 'officer', agency: '중구' });
  tree = await createTree({ agency: '중구' });
});
afterAll(closePool);

/**
 * 오늘을 포함하는 기간으로 승인된 돌보미를 만든다.
 * 기본은 교육을 이수한 상태다(교육 조건은 '교육 이수 후에 활동을 기록한다' 시험에서 따로 본다).
 * educated: false 면 교육 전, waived: true 면 교육 면제(교육 조건이 생기기 전에 승인된 신청)로 만든다.
 */
async function approveCaregiver(
  userId: number,
  treeId: number,
  period = { start: seoulDate(-30), end: seoulDate(300) },
  opts: { educated?: boolean; waived?: boolean } = {},
) {
  const { educated = true, waived = false } = opts;
  await getPool().query(
    `INSERT INTO caregiver_applications (user_id, tree_id, status, period_start, period_end, reviewed_by, reviewed_at, education_waived)
     VALUES ($1, $2, 'approved', $3, $4, $5, now(), $6)`,
    [userId, treeId, period.start, period.end, officer.id, waived],
  );
  if (educated) await getPool().query('UPDATE users SET education_completed_at = COALESCE(education_completed_at, now()) WHERE id = $1', [userId]);
}

type Fields = Record<string, string | string[]>;

/** multipart/form-data 로 기록을 보낸다. 같은 이름을 여러 번 보내면 배열이 된다. */
function submit(fields: Fields, photos: ReturnType<typeof photo>[] = [], token = me.token) {
  let req = request(api).post('/records').set(auth(token));
  for (const [k, v] of Object.entries(fields)) {
    for (const one of Array.isArray(v) ? v : [v]) req = req.field(k, one);
  }
  for (const p of photos) req = req.attach('photos', p.buffer, { filename: p.name, contentType: p.type });
  return req;
}

const activity = (over: Fields = {}): Fields => ({
  type: 'activity',
  treeId: String(tree),
  activityKinds: ['쓰레기 줍기', '보호틀 정리'],
  durationMin: '30',
  memo: '보호틀 안 낙엽을 치웠어요',
  ...over,
});

const report = (over: Fields = {}): Fields => ({
  type: 'report',
  treeId: String(tree),
  category: 'leaning',
  memo: '바람에 기울었어요',
  lat: '37.5601',
  lng: '126.9701',
  ...over,
});

/** 나무 자리(위도·경도). north 미터만큼 북쪽으로 옮긴 위치를 준다 (위도 1° ≈ 111km) */
async function spotNearTree(treeId: number, north = 0): Promise<Fields> {
  const { rows } = await getPool().query<{ lat: number; lng: number }>(
    'SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng FROM trees WHERE id = $1',
    [treeId],
  );
  return { lat: String(rows[0]!.lat + north / 111_000), lng: String(rows[0]!.lng) };
}

async function countRecords(userId: number): Promise<number> {
  const { rows } = await getPool().query<{ count: number }>('SELECT count(*)::int FROM records WHERE user_id = $1', [userId]);
  return rows[0]!.count;
}

const uploadedFiles = () => (existsSync(UPLOAD_DIR) ? readdirSync(UPLOAD_DIR).length : 0);

describe('POST /records (type=activity)', () => {
  it('승인된 돌보미는 사진과 함께 오늘 활동을 기록한다', async () => {
    await approveCaregiver(me.id, tree);

    const res = await submit(activity(), [photo('a.jpg'), photo('b.jpg')]);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      type: 'activity',
      activityDate: seoulDate(0),
      activityKinds: ['쓰레기 줍기', '보호틀 정리'],
      durationMin: 30,
      memo: '보호틀 안 낙엽을 치웠어요',
      monthlyReportId: null,
      report: null,
      verification: 'photo', // 위치를 안 보냈으니 '위치 확인 안 됨'
      tree: { id: tree, name: '은행나무, 명동길' }, // 번호를 매기기 전이라 번호 없이
    });
    expect(res.body.photos).toHaveLength(2);
    for (const url of res.body.photos) {
      expect(url).toMatch(/^\/uploads\/[\w-]+\.jpg$/);
      expect(existsSync(join(UPLOAD_DIR, url.replace('/uploads/', '')))).toBe(true);
    }
    // 구청 화면이 읽는 records.photo_url 에는 첫 사진이 들어간다
    const { rows } = await getPool().query('SELECT photo_url FROM records WHERE id = $1', [res.body.id]);
    expect(rows[0].photo_url).toBe(res.body.photos[0]);
    // 참여 보상(#15): 고마워요 반응과 스탬프
    expect(res.body.reward).toMatchObject({ stamps: 1, newBadges: [] });
    expect(res.body.reward.thanks).toContain('고마워요');
  });

  it('5번째 활동 기록이면 배지를 주고, 한 번 받은 배지는 다시 주지 않는다 (#15)', async () => {
    await approveCaregiver(me.id, tree);
    for (let i = 0; i < 4; i++) {
      await getPool().query(`INSERT INTO records (tree_id, user_id, type, activity_date, duration_min) VALUES ($1, $2, 'activity', $3, 30)`, [
        tree,
        me.id,
        seoulDate(-1 - i),
      ]);
    }

    const fifth = await submit(activity(), [photo()]);
    expect(fifth.body.reward).toMatchObject({ stamps: 5, newBadges: [{ code: 'caregiver_5', stamps: 5 }] });

    // 같은 나무는 하루 1건이라(#198) 여섯 번째는 다른 나무에 남긴다
    const otherTree = await createTree({ agency: '중구' });
    await approveCaregiver(me.id, otherTree);
    const sixth = await submit(activity({ treeId: String(otherTree) }), [photo()]);
    expect(sixth.body.reward).toMatchObject({ stamps: 6, newBadges: [] });
    const { rows } = await getPool().query('SELECT badge_code FROM user_badges WHERE user_id = $1', [me.id]);
    expect(rows).toEqual([{ badge_code: 'caregiver_5' }]);
  });

  it('올린 사진은 /uploads 주소로 내려받을 수 있다', async () => {
    await approveCaregiver(me.id, tree);
    const res = await submit(activity(), [photo()]);

    const file = await request(api).get(res.body.photos[0]);

    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('image/jpeg');
  });

  it('나무 근처(30m 안) 위치가 확인되면 현장 확인(location)으로 남긴다', async () => {
    await approveCaregiver(me.id, tree);
    const res = await submit(activity({ ...(await spotNearTree(tree, 20)), accuracy: '10' }), [photo()]);
    expect(res.status).toBe(201);
    expect(res.body.verification).toBe('location');
  });

  it('나무 근처여도 사진이 없으면 400 PHOTO_REQUIRED 이고 저장하지 않는다', async () => {
    await approveCaregiver(me.id, tree);
    const res = await submit(activity({ ...(await spotNearTree(tree, 20)), accuracy: '10' }));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PHOTO_REQUIRED');
    expect(await countRecords(me.id)).toBe(0);
  });

  it('휴대폰 위치 오차가 30m보다 크면 가까워도 위치 확인 안 됨(photo)으로 저장한다', async () => {
    await approveCaregiver(me.id, tree);
    const blurry = { ...(await spotNearTree(tree, 5)), accuracy: '45' };
    const res = await submit(activity(blurry), [photo()]);
    expect(res.status).toBe(201);
    expect(res.body.verification).toBe('photo');
  });

  it('위치를 안 보내면 사진이 있어야 한다: 없으면 400 PHOTO_REQUIRED 이고 저장하지 않는다 (#13)', async () => {
    await approveCaregiver(me.id, tree);

    const res = await submit(activity());

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PHOTO_REQUIRED');
    expect(await countRecords(me.id)).toBe(0);
  });

  it('위치가 나무에서 멀면(30m 밖) 저장은 하고 위치 확인 안 됨(photo)으로 남긴다 (나중에 집에서 기록)', async () => {
    await approveCaregiver(me.id, tree);
    const res = await submit(activity(await spotNearTree(tree, 40)), [photo()]);
    expect(res.status).toBe(201);
    expect(res.body.verification).toBe('photo');
  });

  it('활동 기록에는 내 위치 좌표를 저장하지 않는다 (확인 결과만 남긴다)', async () => {
    await approveCaregiver(me.id, tree);
    const res = await submit(activity(await spotNearTree(tree)), [photo()]);

    const { rows } = await getPool().query('SELECT location, verification FROM records WHERE id = $1', [res.body.id]);
    expect(rows[0]).toEqual({ location: null, verification: 'location' });
    expect(res.body.location).toBeNull();
  });

  it('위도·경도는 함께 보내야 한다 (하나만 보내면 400), 정확도가 음수면 400', async () => {
    await approveCaregiver(me.id, tree);
    expect((await submit(activity({ lat: '37.56' }), [photo()])).status).toBe(400);
    expect((await submit(activity({ ...(await spotNearTree(tree)), accuracy: '-1' }), [photo()])).status).toBe(400);
  });

  it('승인되지 않은(대기 중) 돌보미는 403이고 저장하지 않는다', async () => {
    await createApplication({ userId: me.id, treeId: tree, status: 'pending' });
    const res = await submit(activity());
    expect(res.status).toBe(403);
    expect(await countRecords(me.id)).toBe(0);
  });

  it('승인됐어도 오늘이 활동 기간 밖이면 403', async () => {
    await approveCaregiver(me.id, tree, { start: seoulDate(10), end: seoulDate(300) });
    const res = await submit(activity());
    expect(res.status).toBe(403);
  });

  it('구청 담당자 계정은 기록할 수 없다(403)', async () => {
    const res = await submit(activity(), [], officer.token);
    expect(res.status).toBe(403);
  });

  it('사진이 4장이면 400이고 올린 파일도 남기지 않는다', async () => {
    await approveCaregiver(me.id, tree);
    const before = uploadedFiles();
    const res = await submit(activity(), [photo(), photo(), photo(), photo()]);
    expect(res.status).toBe(400);
    expect(await countRecords(me.id)).toBe(0);
    expect(uploadedFiles()).toBe(before);
  });

  it('이미지가 아닌 파일은 400', async () => {
    await approveCaregiver(me.id, tree);
    const res = await submit(activity(), [{ buffer: Buffer.from('hello'), name: 'a.txt', type: 'text/plain' }]);
    expect(res.status).toBe(400);
  });

  it('입력 값이 틀리면 올린 사진을 지운다', async () => {
    await approveCaregiver(me.id, tree);
    const before = uploadedFiles();
    const res = await submit(activity({ durationMin: '0' }), [photo()]);
    expect(res.status).toBe(400);
    expect(uploadedFiles()).toBe(before);
  });

  it.each<[string, string, Fields]>([
    ['한 일을 안 고르면', 'activityKinds', { activityKinds: [] }],
    ['한 일에 쉼표가 있으면', 'activityKinds', { activityKinds: ['청소, 물주기'] }],
    ['활동 시간이 0분이면', 'durationMin', { durationMin: '0' }],
    ['활동 시간이 숫자가 아니면', 'durationMin', { durationMin: '삼십' }],
    ['한 일 설명이 200자를 넘으면', 'memo', { memo: '가'.repeat(201) }],
    ['한 일 설명이 10자보다 짧으면', 'memo', { memo: '낙엽을 치웠어요' }],
    ['한 일 설명이 공백뿐이면', 'memo', { memo: '            ' }],
    ['한 일 설명을 안 보내면', 'memo', { memo: [] }],
  ])('%s 400', async (_, field, over) => {
    await approveCaregiver(me.id, tree);
    const fields = activity(over);
    if (Array.isArray(fields.activityKinds) && fields.activityKinds.length === 0) delete fields.activityKinds;
    const res = await submit(fields);
    expect(res.status).toBe(400);
    expect(res.body.error.issues.map((i: { path: string[] }) => i.path[0])).toEqual([field]);
  });

  it('토큰 없으면 401', async () => {
    const res = await request(api).post('/records').field('type', 'activity');
    expect(res.status).toBe(401);
  });
});

describe('POST /records 하루 1건·시간대 (#198)', () => {
  // 오늘(한국 시간) 오후 6시 반으로 고정해 "아직 오지 않은 시간대"를 확인한다
  const sixThirtyToday = () => new Date(`${seoulDate(0)}T18:30:00+09:00`);
  beforeEach(() => {
    recordDeps.now = sixThirtyToday;
  });
  afterEach(() => {
    recordDeps.now = () => new Date();
  });

  it('시간대를 여러 개 보내면 이른 것부터 저장하고, 활동 시간은 시간대 길이의 합이다', async () => {
    await approveCaregiver(me.id, tree);

    const res = await submit({ ...activity({ sessions: ['18:00-18:30', '08:00-08:20'] }), durationMin: [] }, [photo()]);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      durationMin: 20 + 30,
      sessions: [
        { start: '08:00', end: '08:20' },
        { start: '18:00', end: '18:30' },
      ],
    });
    const mine = await request(api).get('/records/me').set(auth(me.token));
    expect(mine.body.records[0].sessions).toEqual(res.body.sessions);
  });

  it('활동 시간만 보내는 이전 화면의 요청도 받고, 시간대는 빈 배열이다', async () => {
    await approveCaregiver(me.id, tree);
    const res = await submit(activity(), [photo()]);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ durationMin: 30, sessions: [] });
  });

  it('같은 나무에 같은 날 두 번째 활동 기록은 409 ALREADY_RECORDED 이고 저장하지 않는다', async () => {
    await approveCaregiver(me.id, tree);
    expect((await submit(activity(), [photo()])).status).toBe(201);

    const res = await submit(activity(), [photo()]);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_RECORDED');
    expect(await countRecords(me.id)).toBe(1);
  });

  it('다른 나무, 다른 날, 신고는 하루 1건에 걸리지 않는다', async () => {
    const otherTree = await createTree({ agency: '중구' });
    await approveCaregiver(me.id, tree);
    await approveCaregiver(me.id, otherTree);
    await getPool().query(`INSERT INTO records (tree_id, user_id, type, activity_date, duration_min) VALUES ($1, $2, 'activity', $3, 30)`, [
      tree,
      me.id,
      seoulDate(-1),
    ]);

    expect((await submit(activity(), [photo()])).status).toBe(201);
    expect((await submit(activity({ treeId: String(otherTree) }), [photo()])).status).toBe(201);
    expect((await submit(report(), [photo()])).status).toBe(201);
  });

  it('아직 오지 않은 시간대는 400 SESSION_IN_FUTURE (5분 차이는 받는다)', async () => {
    await approveCaregiver(me.id, tree);
    const late = await submit({ ...activity({ sessions: '18:00-19:00' }), durationMin: [] }, [photo()]);
    expect(late.status).toBe(400);
    expect(late.body.error.code).toBe('SESSION_IN_FUTURE');

    const nearNow = await submit({ ...activity({ sessions: '18:00-18:35' }), durationMin: [] }, [photo()]);
    expect(nearNow.status).toBe(201);
  });

  it.each<[string, Fields]>([
    ['시간대 형식이 틀리면', { sessions: '8시-9시' }],
    ['끝이 시작보다 이르면', { sessions: '09:00-08:00' }],
    ['시간대가 겹치면', { sessions: ['08:00-09:00', '08:30-09:30'] }],
    ['시간대가 7개면', { sessions: ['01:00-01:10', '02:00-02:10', '03:00-03:10', '04:00-04:10', '05:00-05:10', '06:00-06:10', '07:00-07:10'] }],
    ['시간대와 활동 시간을 둘 다 보내면', { sessions: '08:00-08:30', durationMin: '30' }],
    ['둘 다 안 보내면', { durationMin: [] }],
  ])('%s 400', async (_, over) => {
    await approveCaregiver(me.id, tree);
    const res = await submit({ ...activity({ durationMin: [] }), ...over }, [photo()]);
    expect(res.status).toBe(400);
    expect(res.body.error.issues.map((i: { path: string[] }) => i.path[0])).toEqual(['sessions']);
  });
});

describe('홈 위치 확인 POST /records/arrivals/nearby', () => {
  const check = async (spot: Fields, accuracy = '10', token = me.token) =>
    request(api).post('/records/arrivals/nearby').set(auth(token)).send({ ...spot, accuracy });

  it('내 나무 30m 안이면 나무를 고르지 않아도 도착 확인이 남는다', async () => {
    await approveCaregiver(me.id, tree);
    const res = await check(await spotNearTree(tree, 10));
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('confirmed');
    expect(res.body.arrivals).toHaveLength(1);
    expect(res.body.arrivals[0]).toMatchObject({ treeId: tree });
    expect(res.body.nearest).toMatchObject({ treeId: tree, distanceM: 10 });

    const today = await request(api).get('/records/arrivals/today').set(auth(me.token));
    expect(today.body.arrivals.map((a: { treeId: number }) => a.treeId)).toEqual([tree]);
    // 그날 위치 없이 기록해도 현장 확인
    expect((await submit(activity(), [photo()])).body.verification).toBe('location');
  });

  it('같은 날 다시 눌러도 첫 확인 시각을 그대로 둔다', async () => {
    await approveCaregiver(me.id, tree);
    const first = await check(await spotNearTree(tree, 5));
    const again = await check(await spotNearTree(tree, 8));
    expect(again.body.arrivals[0].arrivedAt).toBe(first.body.arrivals[0].arrivedAt);
  });

  it('30m보다 멀면 far 와 가장 가까운 내 나무 거리를 알려 주고 남기지 않는다', async () => {
    await approveCaregiver(me.id, tree);
    const res = await check(await spotNearTree(tree, 100));
    expect(res.body).toMatchObject({ result: 'far', arrivals: [], nearest: { treeId: tree, distanceM: 100 } });
    expect((await request(api).get('/records/arrivals/today').set(auth(me.token))).body.arrivals).toEqual([]);
  });

  it('위치 오차가 30m보다 크면 blurry 이고 남기지 않는다', async () => {
    await approveCaregiver(me.id, tree);
    const res = await check(await spotNearTree(tree, 5), '45');
    expect(res.body.result).toBe('blurry');
    expect(res.body.arrivals).toEqual([]);
  });

  it('오늘 돌볼 나무가 없으면 no_trees (승인 전·활동 기간 밖·남의 나무)', async () => {
    await createApplication({ userId: me.id, treeId: tree, status: 'pending' });
    expect((await check(await spotNearTree(tree))).body).toMatchObject({ result: 'no_trees', nearest: null });
    const other = await createUser();
    await approveCaregiver(other.id, tree);
    expect((await check(await spotNearTree(tree))).body.result).toBe('no_trees');
  });

  it('위치 오차를 안 보내면 400, 구청 담당자는 403, 토큰이 없으면 401', async () => {
    await approveCaregiver(me.id, tree);
    const noAccuracy = await request(api).post('/records/arrivals/nearby').set(auth(me.token)).send(await spotNearTree(tree));
    expect(noAccuracy.status).toBe(400);
    expect((await check(await spotNearTree(tree), '10', officer.token)).status).toBe(403);
    expect((await request(api).post('/records/arrivals/nearby').send({})).status).toBe(401);
  });

  it('다른 나무의 도착 확인은 이 나무 기록에 쓰이지 않는다', async () => {
    const otherTree = await createTree({ agency: '중구', lng: 126.99, lat: 37.57 }); // 이 나무에서 1km 넘게 떨어진 나무
    await approveCaregiver(me.id, tree);
    await approveCaregiver(me.id, otherTree);
    await check(await spotNearTree(otherTree));
    const res = await submit(activity(), [photo()]);
    expect(res.body.verification).toBe('photo');
  });

  it('지난날의 도착 확인은 오늘 기록에 쓰이지 않는다', async () => {
    await approveCaregiver(me.id, tree);
    await getPool().query('INSERT INTO tree_arrivals (user_id, tree_id, arrival_date) VALUES ($1, $2, $3)', [me.id, tree, seoulDate(-1)]);
    const res = await submit(activity(), [photo()]);
    expect(res.body.verification).toBe('photo');
  });
});

describe('교육을 마친 뒤에 활동을 기록한다 (#209)', () => {
  const noEducation = { educated: false };
  const period = { start: seoulDate(-30), end: seoulDate(300) };
  const check = async (spot: Fields) => request(api).post('/records/arrivals/nearby').set(auth(me.token)).send({ ...spot, accuracy: '10' });

  it('승인됐어도 교육을 이수하지 않았으면 활동 기록은 403 EDUCATION_REQUIRED 이고 아무것도 남기지 않는다', async () => {
    await approveCaregiver(me.id, tree, period, noEducation);
    const filesBefore = uploadedFiles();

    const res = await submit(activity(), [photo()]);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EDUCATION_REQUIRED');
    expect(await countRecords(me.id)).toBe(0);
    expect(uploadedFiles()).toBe(filesBefore); // 올린 사진도 지운다
  });

  it('같은 신청이라도 교육을 이수하면 기록된다', async () => {
    await approveCaregiver(me.id, tree, period, noEducation);
    expect((await submit(activity(), [photo()])).status).toBe(403);

    await getPool().query('UPDATE users SET education_completed_at = now() WHERE id = $1', [me.id]);

    expect((await submit(activity(), [photo()])).status).toBe(201);
  });

  it('교육 면제로 표시된 신청(교육 조건이 생기기 전에 승인된 돌보미)은 교육 없이도 기록한다', async () => {
    await approveCaregiver(me.id, tree, period, { educated: false, waived: true });
    expect((await submit(activity(), [photo()])).status).toBe(201);
  });

  it('교육을 이수하지 않은 돌보미도 이상 신고는 할 수 있다', async () => {
    await approveCaregiver(me.id, tree, period, noEducation);
    const res = await submit(report(), [photo()]);
    expect(res.status).toBe(201);
    const { rows } = await getPool().query('SELECT is_trusted FROM reports');
    expect(rows[0]).toEqual({ is_trusted: false }); // 이수 여부는 신뢰도 표시에만 쓴다
  });

  it('홈 위치 확인도 교육 전에는 403 EDUCATION_REQUIRED 이고 도착 확인을 남기지 않는다', async () => {
    await approveCaregiver(me.id, tree, period, noEducation);

    const res = await check(await spotNearTree(tree, 10));

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EDUCATION_REQUIRED');
    expect((await request(api).get('/records/arrivals/today').set(auth(me.token))).body.arrivals).toEqual([]);
  });

  it('교육을 이수했으면 홈 위치 확인이 된다. 나무가 둘이고 하나만 면제면 면제인 나무만 확인한다', async () => {
    const otherTree = await createTree({ agency: '중구' });
    await approveCaregiver(me.id, tree, period, { educated: false, waived: true });
    await approveCaregiver(me.id, otherTree, period, noEducation);

    const res = await check(await spotNearTree(tree, 10));

    expect(res.status).toBe(200);
    expect(res.body.arrivals.map((a: { treeId: number }) => a.treeId)).toEqual([tree]);
  });
});

describe('POST /records (type=report)', () => {
  it('돌보미가 아니어도 신고하면 "확인 필요" 상태로 그 나무 관리청 신고 큐에 들어간다', async () => {
    const res = await submit(report(), [photo()]);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      type: 'report',
      memo: '바람에 기울었어요',
      location: { lat: 37.5601, lng: 126.9701 },
      report: { category: 'leaning', urgency: 'high', status: 'pending' },
      reward: null, // 신고는 스탬프를 주지 않는다 (#15)
    });

    const queue = await request(api).get('/admin/incident-reports').set(auth(officer.token));
    expect(queue.status).toBe(200);
    expect(JSON.stringify(queue.body)).toContain(res.body.photos[0]);
  });

  it('긴급도는 유형으로 정하고, 교육을 이수했으면 신뢰도를 남긴다', async () => {
    await getPool().query('UPDATE users SET education_completed_at = now() WHERE id = $1', [me.id]);

    const res = await submit(report({ category: 'pest' }));

    expect(res.status).toBe(201);
    expect(res.body.report).toMatchObject({ category: 'pest', urgency: 'low' });
    const { rows } = await getPool().query('SELECT agency, is_trusted FROM reports');
    expect(rows[0]).toEqual({ agency: '중구', is_trusted: true });
  });

  it('위치 없이도 신고한다', async () => {
    const fields = report();
    delete fields.lat;
    delete fields.lng;
    const res = await submit(fields);
    expect(res.status).toBe(201);
    expect(res.body.location).toBeNull();
  });

  it('없는 나무는 404', async () => {
    const res = await submit(report({ treeId: '999999' }));
    expect(res.status).toBe(404);
  });

  it.each<[string, string, Fields]>([
    ['신고 유형이 목록에 없으면', 'category', { category: 'fire' }],
    ['위도만 있고 경도가 없으면', 'lng', { lng: '' }],
    ['위도가 범위를 벗어나면', 'lat', { lat: '120' }],
  ])('%s 400', async (_, field, over) => {
    const fields = report(over);
    if (over.lng === '') delete fields.lng;
    const res = await submit(fields);
    expect(res.status).toBe(400);
    expect(res.body.error.issues.map((i: { path: string[] }) => i.path[0])).toEqual([field]);
  });
});

describe('GET /records/me', () => {
  it('이번 달 내 기록을 최신순으로, 신고는 처리 상태와 함께 준다', async () => {
    await approveCaregiver(me.id, tree);
    const other = await createUser();
    const act = await submit(activity(), [photo()]);
    const rep = await submit(report());
    await submit(report(), [], other.token);
    // 지난달 기록은 이번 달 목록에 안 나온다
    await getPool().query(
      `INSERT INTO records (tree_id, user_id, type, activity_date, activity_kind, duration_min)
       VALUES ($1, $2, 'activity', $3, '쓰레기 줍기', 20)`,
      [tree, me.id, seoulDate(-45)],
    );

    const res = await request(api).get('/records/me').set(auth(me.token));

    expect(res.status).toBe(200);
    expect(res.body.month).toBe(seoulDate(0).slice(0, 7));
    expect(res.body.records.map((r: { id: number }) => r.id)).toEqual([rep.body.id, act.body.id]);
    expect(res.body.records[0].report.status).toBe('pending');
  });

  it('month 로 다른 달을 고른다', async () => {
    await getPool().query(
      `INSERT INTO records (tree_id, user_id, type, activity_date, activity_kind, duration_min)
       VALUES ($1, $2, 'activity', '2026-10-05', '쓰레기 줍기', 20)`,
      [tree, me.id],
    );
    const res = await request(api).get('/records/me?month=2026-10').set(auth(me.token));
    expect(res.body.records).toHaveLength(1);
    expect(res.body.records[0]).toMatchObject({ activityDate: '2026-10-05', activityKinds: ['쓰레기 줍기'] });
  });

  it('month 형식이 틀리면 400', async () => {
    const res = await request(api).get('/records/me?month=2026-13').set(auth(me.token));
    expect(res.status).toBe(400);
  });
});

describe('내 신고 경과와 다시 알려요 (#203)', () => {
  const remind = (id: number, token = me.token) => request(api).post(`/records/${id}/remind`).set(auth(token));
  const getOne = (id: number, token = me.token) => request(api).get(`/records/${id}`).set(auth(token));

  it('내 신고 한 건에 접수·확인·조치 시각과 경과일, 처리 메모, 다시 알릴 수 있는지가 담긴다', async () => {
    const rep = await submit(report());
    const fresh = await getOne(rep.body.id);
    expect(fresh.status).toBe(200);
    expect(fresh.body.report).toMatchObject({
      status: 'pending',
      inspectedAt: null,
      resolvedAt: null,
      elapsedDays: 0,
      actionNote: null,
      remindedAt: null,
      canRemind: true,
    });
    expect(typeof fresh.body.report.createdAt).toBe('string');

    // 구청이 현장 확인을 하고 메모를 남기면 신고자에게 보인다. 접수는 21일 전으로 돌려 둔다
    await getPool().query(
      `UPDATE reports SET status = 'inspecting', inspected_at = now(), action_note = '전지 업체 계약 후 12월 중 처리 예정',
                          created_at = now() - interval '21 days'
       WHERE record_id = $1`,
      [rep.body.id],
    );
    const later = await getOne(rep.body.id);
    expect(later.body.report).toMatchObject({ status: 'inspecting', elapsedDays: 21, actionNote: '전지 업체 계약 후 12월 중 처리 예정' });
    expect(later.body.report.inspectedAt).not.toBeNull();
  });

  it('남의 기록이나 없는 기록은 404', async () => {
    const other = await createUser();
    const rep = await submit(report(), [], other.token);
    expect((await getOne(rep.body.id)).status).toBe(404);
    expect((await getOne(999999)).status).toBe(404);
  });

  it('다시 알려요를 누르면 remindedAt이 남고 상태는 그대로다. 7일 안에는 다시 못 누른다(409)', async () => {
    const rep = await submit(report());
    const first = await remind(rep.body.id);
    expect(first.status).toBe(200);
    expect(first.body.report).toMatchObject({ status: 'pending', canRemind: false });
    expect(first.body.report.remindedAt).not.toBeNull();

    const again = await remind(rep.body.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('REMIND_TOO_SOON');

    // 마지막 알림이 8일 전이면 다시 누를 수 있다
    await getPool().query(`UPDATE reports SET reminded_at = now() - interval '8 days' WHERE record_id = $1`, [rep.body.id]);
    expect((await getOne(rep.body.id)).body.report.canRemind).toBe(true);
    expect((await remind(rep.body.id)).status).toBe(200);
  });

  it('조치 완료된 신고나 활동 기록, 남의 신고에는 다시 알려요가 안 된다', async () => {
    await approveCaregiver(me.id, tree);
    const done = await submit(report());
    await getPool().query(
      `UPDATE reports SET status = 'resolved', inspected_at = now(), resolved_at = now(), action_note = '조치 완료' WHERE record_id = $1`,
      [done.body.id],
    );
    const resolved = await remind(done.body.id);
    expect(resolved.status).toBe(409);
    expect(resolved.body.error.code).toBe('ALREADY_RESOLVED');
    expect((await getOne(done.body.id)).body.report.canRemind).toBe(false);

    const act = await submit(activity(), [photo()]);
    expect((await remind(act.body.id)).status).toBe(404);

    const other = await createUser();
    const theirs = await submit(report(), [], other.token);
    expect((await remind(theirs.body.id)).status).toBe(404);
    expect((await remind(theirs.body.id, other.token)).status).toBe(200);
  });

  it('로그인 없이는 401', async () => {
    expect((await request(api).get('/records/1')).status).toBe(401);
    expect((await request(api).post('/records/1/remind')).status).toBe(401);
  });
});
