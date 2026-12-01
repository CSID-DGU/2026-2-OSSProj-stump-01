import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closePool, getPool } from '../common/db.js';
import { createActivity, createApplication, createTree, createUser, resetData } from '../test/fixtures.js';

const api = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const db = () => getPool();
const YEAR = { status: 'approved' as const, periodStart: '2026-01-01', periodEnd: '2026-12-31' };

let officer: { id: number; token: string };
let busy: { id: number; token: string }; // 11월에 활동함, 단체 회원
let quiet: { id: number; token: string }; // 9월 뒤로 활동 없음
let never: { id: number; token: string }; // 활동한 적 없음
let orgId: number;
let t1: number;
let t2: number;

beforeEach(async () => {
  await resetData();
  officer = await createUser({ role: 'officer', agency: '중구' });
  busy = await createUser({ nickname: '바쁨' });
  quiet = await createUser({ nickname: '조용' });
  never = await createUser({ nickname: '처음' });
  [t1, t2] = [await createTree({ agency: '중구' }), await createTree({ agency: '중구' })];
  const other = await createTree({ agency: '종로구' });
  await createApplication({ userId: busy.id, treeId: t1, ...YEAR, reviewedBy: officer.id });
  await createApplication({ userId: busy.id, treeId: t2, ...YEAR, reviewedBy: officer.id });
  await createApplication({ userId: quiet.id, treeId: t1, ...YEAR, reviewedBy: officer.id });
  await createApplication({ userId: never.id, treeId: t2, ...YEAR, reviewedBy: officer.id });
  await createApplication({ userId: (await createUser()).id, treeId: other, ...YEAR, reviewedBy: officer.id }); // 다른 관리청
  await createApplication({ userId: (await createUser()).id, treeId: t1 }); // 대기 신청은 돌보미 아님

  await createActivity({ userId: busy.id, treeId: t1, date: '2026-11-03', minutes: 30 });
  await createActivity({ userId: busy.id, treeId: t2, date: '2026-11-03', minutes: 20 });
  await createActivity({ userId: busy.id, treeId: t1, date: '2026-11-15', minutes: 60 });
  await createActivity({ userId: quiet.id, treeId: t1, date: '2026-09-10', minutes: 40 });

  const { rows } = await db().query("INSERT INTO organizations (name, invite_code) VALUES ('시티트리클럽', 'CITY') RETURNING id");
  orgId = rows[0].id;
  await db().query('INSERT INTO organization_members (organization_id, user_id) VALUES ($1, $2)', [orgId, busy.id]);
  await db().query("INSERT INTO organization_sections (organization_id, district, place) VALUES ($1, '중구', '명동길')", [orgId]);
});
afterAll(closePool);

const caregivers = (q: string) => request(api).get(`/admin/caregivers?month=2026-11${q}`).set(auth(officer.token));

describe('GET /admin/caregivers', () => {
  it('그 달 이 관리청 돌보미를 실명·연락처·단체·나무·그 달 활동·마지막 활동일과 함께 준다', async () => {
    const res = await caregivers('');
    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual({ all: 3, active: 1, inactive: 2 });
    expect(res.body.items.map((c: { nickname: string }) => c.nickname)).toEqual(['바쁨', '조용', '처음']); // 전체는 별명 순
    expect(res.body.items[0]).toMatchObject({
      userId: busy.id,
      realName: expect.any(String),
      phone: expect.any(String),
      organizations: [{ id: orgId, name: '시티트리클럽' }],
      monthActivity: { count: 3, minutes: 110, days: 2 },
      lastActivityDate: '2026-11-15',
    });
    expect(res.body.items[0].trees.map((t: { id: number }) => t.id).sort()).toEqual([t1, t2].sort());
  });

  it('이달 활동 탭은 많이 한 순, 활동 끊김 탭은 오래 끊긴 순(활동한 적 없으면 먼저)', async () => {
    expect((await caregivers('&status=active')).body.items.map((c: { userId: number }) => c.userId)).toEqual([busy.id]);
    const inactive = await caregivers('&status=inactive');
    expect(inactive.body.items.map((c: { userId: number; lastActivityDate: string | null }) => [c.userId, c.lastActivityDate])).toEqual([
      [never.id, null],
      [quiet.id, '2026-09-10'],
    ]);
    expect(inactive.body.total).toBe(2);
  });

  it('올해 이 관리청에서 인정받은 봉사시간을 센다', async () => {
    const { rows } = await db().query(
      "INSERT INTO monthly_reports (user_id, agency, status, total_minutes, reviewed_by, reviewed_at) VALUES ($1, '중구', 'approved', 90, $2, now()) RETURNING id",
      [busy.id, officer.id],
    );
    await db().query("INSERT INTO volunteer_hours (user_id, monthly_report_id, minutes, recorded_by, recorded_at) VALUES ($1, $2, 90, $3, '2026-10-05T03:00:00Z')", [busy.id, rows[0].id, officer.id]);
    expect((await caregivers('&status=active')).body.items[0].volunteerMinutesYear).toBe(90);
  });

  it('단체를 고르면 그 단체 회원만, 없는 단체는 404, 잘못된 값은 400, 시민은 403', async () => {
    expect((await caregivers(`&organizationId=${orgId}`)).body.counts).toEqual({ all: 1, active: 1, inactive: 0 });
    expect((await caregivers('&organizationId=9999')).status).toBe(404);
    expect((await caregivers('&status=sleeping')).status).toBe(400);
    expect((await request(api).get('/admin/caregivers?month=2026-13').set(auth(officer.token))).status).toBe(400);
    expect((await request(api).get('/admin/caregivers').set(auth(busy.token))).status).toBe(403);
  });
});

describe('GET /admin/organizations', () => {
  it('이 관리청 돌보미가 있는 단체를 회원 수·돌보미 수·활동·관심 구간과 함께 준다', async () => {
    await db().query("INSERT INTO organizations (name, invite_code) VALUES ('관계없는 단체', 'NONE')"); // 이 관리청 돌보미 없음
    const res = await request(api).get('/admin/organizations?month=2026-11').set(auth(officer.token));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      month: '2026-11',
      organizations: [
        { id: orgId, name: '시티트리클럽', memberCount: 1, caregiverCount: 1, activeCount: 1, monthActivity: { count: 3, minutes: 110, treeCount: 2 }, sections: ['명동길'] },
      ],
    });
  });
});
