import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closePool, getPool } from '../common/db.js';
import { createApplication, createTree, createUser, resetData } from '../test/fixtures.js';

const api = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

let officer: { id: number; token: string };
let citizen: { id: number; token: string };
let myTree: number;
let otherTree: number;

beforeEach(async () => {
  await resetData();
  officer = await createUser({ role: 'officer', agency: '중구' });
  citizen = await createUser({ nickname: '은행지기' });
  myTree = await createTree({ agency: '중구', code: '11140-00001' });
  otherTree = await createTree({ agency: '종로구' });
});
afterAll(closePool);

describe('GET /admin/applications', () => {
  it('내 관리청의 대기 신청만 오래된 순으로 준다', async () => {
    const other = await createUser();
    const newer = await createApplication({ userId: citizen.id, treeId: myTree, createdAt: '2026-11-10T00:00:00Z' });
    const older = await createApplication({ userId: other.id, treeId: myTree, createdAt: '2026-11-01T00:00:00Z' });
    await createApplication({ userId: citizen.id, treeId: otherTree }); // 다른 관리청
    await createApplication({ userId: (await createUser()).id, treeId: myTree, status: 'approved', reviewedBy: officer.id });

    const res = await request(api).get('/admin/applications').set(auth(officer.token));

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items.map((a: { id: number }) => a.id)).toEqual([older, newer]);
    expect(res.body.items[1]).toMatchObject({
      status: 'pending',
      periodStart: '2026-12-01',
      applicant: { id: citizen.id, nickname: '은행지기' },
      applicantName: '김은행',
      participationType: 'individual',
      tree: { id: myTree, code: '11140-00001', species: '은행나무', caregiverCount: 1 },
    });
  });

  it('status로 다른 상태를 고른다', async () => {
    await createApplication({ userId: citizen.id, treeId: myTree, status: 'rejected', reviewedBy: officer.id });
    const res = await request(api).get('/admin/applications?status=rejected').set(auth(officer.token));
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].rejectReason).toBe('테스트 반려');
  });

  it('잘못된 status는 400', async () => {
    const res = await request(api).get('/admin/applications?status=active').set(auth(officer.token));
    expect(res.status).toBe(400);
  });

  it('시민은 403', async () => {
    const res = await request(api).get('/admin/applications').set(auth(citizen.token));
    expect(res.status).toBe(403);
  });
});

describe('GET /admin/applications/:id', () => {
  it('다른 관리청 신청서는 404', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: otherTree });
    const res = await request(api).get(`/admin/applications/${id}`).set(auth(officer.token));
    expect(res.status).toBe(404);
  });

  it('내 관리청 신청서는 상세를 준다', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: myTree });
    const res = await request(api).get(`/admin/applications/${id}`).set(auth(officer.token));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, motivation: '집 앞 나무를 돌보고 싶어요' });
  });

  it('구청 양식(#6) 항목과 나무 관리번호를 준다', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: myTree });
    const res = await request(api).get(`/admin/applications/${id}`).set(auth(officer.token));
    expect(res.body).toMatchObject({
      applicantName: '김은행',
      contactPerson: null,
      headcount: 1,
      postalCode: '04536',
      address: '서울특별시 중구 명동 2', // 신청인 주소
      phone: '010-1234-5678',
      participationType: 'individual',
      activityPlan: '주 1회 물 주기와 주변 정리',
      organizationIntro: null,
      agreedAt: '2026-11-20T00:00:00.000Z',
      tree: { code: '11140-00001', address: '서울특별시 중구 명동 1' }, // 나무 주소는 따로
    });
  });

  it('양식을 넣기 전에 낸 신청서는 양식 칸이 null이다', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: myTree, withForm: false });
    const res = await request(api).get(`/admin/applications/${id}`).set(auth(officer.token));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ applicantName: null, headcount: null, participationType: null, agreedAt: null });
    expect(res.body.motivation).toBe('집 앞 나무를 돌보고 싶어요');
  });
});

describe('PATCH /admin/applications/:id', () => {
  async function notificationsOf(userId: number) {
    const { rows } = await getPool().query('SELECT type, tree_id, title, body FROM notifications WHERE user_id = $1', [userId]);
    return rows;
  }

  it('승인하면 심사자·시각을 남기고 신청자에게 알림을 만든다', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: myTree });
    const res = await request(api).patch(`/admin/applications/${id}`).set(auth(officer.token)).send({ status: 'approved' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'approved', reviewedBy: officer.id, rejectReason: null });
    expect(res.body.reviewedAt).not.toBeNull();
    expect(res.body.tree.caregiverCount).toBe(1);
    const notes = await notificationsOf(citizen.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: 'application_result', tree_id: myTree, title: '돌보미 신청이 승인되었어요' });
    // 승인 알림에서 교육을 안내한다(#209). 교육을 마쳐야 활동을 기록할 수 있다
    expect(notes[0].body).toContain('돌보미 교육');
  });

  it('승인으로 만든 신청은 교육 면제가 아니다(교육을 마쳐야 기록한다)', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: myTree });
    await request(api).patch(`/admin/applications/${id}`).set(auth(officer.token)).send({ status: 'approved' });
    const { rows } = await getPool().query('SELECT education_waived FROM caregiver_applications WHERE id = $1', [id]);
    expect(rows[0]).toEqual({ education_waived: false });
  });

  it('반려는 사유가 필요하다', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: myTree });
    const noReason = await request(api).patch(`/admin/applications/${id}`).set(auth(officer.token)).send({ status: 'rejected' });
    expect(noReason.status).toBe(400);
    const blank = await request(api)
      .patch(`/admin/applications/${id}`)
      .set(auth(officer.token))
      .send({ status: 'rejected', rejectReason: '   ' });
    expect(blank.status).toBe(400);

    const res = await request(api)
      .patch(`/admin/applications/${id}`)
      .set(auth(officer.token))
      .send({ status: 'rejected', rejectReason: '이미 돌보미가 충분해요' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'rejected', rejectReason: '이미 돌보미가 충분해요' });
    const notes = await notificationsOf(citizen.id);
    expect(notes[0].body).toContain('이미 돌보미가 충분해요');
  });

  it('이미 심사한 신청서는 409, 알림도 더 만들지 않는다', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: myTree });
    await request(api).patch(`/admin/applications/${id}`).set(auth(officer.token)).send({ status: 'approved' });
    const again = await request(api)
      .patch(`/admin/applications/${id}`)
      .set(auth(officer.token))
      .send({ status: 'rejected', rejectReason: '변심' });
    expect(again.status).toBe(409);
    expect(await notificationsOf(citizen.id)).toHaveLength(1);
  });

  it('다른 관리청 신청서는 404이고 바뀌지 않는다', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: otherTree });
    const res = await request(api).patch(`/admin/applications/${id}`).set(auth(officer.token)).send({ status: 'approved' });
    expect(res.status).toBe(404);
    const { rows } = await getPool().query('SELECT status FROM caregiver_applications WHERE id = $1', [id]);
    expect(rows[0].status).toBe('pending');
  });

  it('승인·반려 말고 다른 상태로는 못 바꾼다', async () => {
    const id = await createApplication({ userId: citizen.id, treeId: myTree });
    const res = await request(api).patch(`/admin/applications/${id}`).set(auth(officer.token)).send({ status: 'ended' });
    expect(res.status).toBe(400);
  });
});
