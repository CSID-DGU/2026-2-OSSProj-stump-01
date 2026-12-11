import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closePool, getPool } from '../common/db.js';
import { createApplication, createTree, createUser, resetData } from '../test/fixtures.js';
import { hashPassword, verifyPassword } from './auth.js';

const api = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

/** 가입 본문. 이름·연락처·주소는 가입 때가 아니라 돌보미 신청 때 받는다 */
function account(overrides: Record<string, unknown> = {}) {
  return {
    email: 'kth@example.com',
    password: 'password123',
    nickname: '태형',
    over14: true,
    ...overrides,
  };
}

beforeEach(resetData);
afterAll(closePool);
describe('비밀번호 해시', () => {
  it('같은 비밀번호는 통과, 다른 비밀번호는 거부', async () => {
    const stored = await hashPassword('password123');
    expect(stored.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('password123', stored)).toBe(true);
    expect(await verifyPassword('password124', stored)).toBe(false);
  });
});

describe('POST /auth/signup', () => {
  it('가입하면 201, 토큰과 사용자를 주고 비밀번호는 평문으로 저장하지 않는다', async () => {
    const res = await request(api).post('/auth/signup').send(account());

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user).toEqual({
      id: expect.any(Number),
      email: 'kth@example.com',
      nickname: '태형',
      role: 'citizen',
      agency: null,
      educationCompleted: false,
      educationRequired: false,
      photoUrl: null,
      profile: { realName: null, birthDate: null, phone: null, postalCode: null, address: null },
    });
    expect(JSON.stringify(res.body)).not.toContain('scrypt$');

    const { rows } = await getPool().query('SELECT password_hash FROM users WHERE email = $1', ['kth@example.com']);
    expect(rows[0].password_hash).not.toBe('password123');
    expect(rows[0].password_hash).toMatch(/^scrypt\$/);
  });

  it('만 14세 이상이라는 확인이 없으면 400', async () => {
    const missing = await request(api).post('/auth/signup').send(account({ over14: undefined }));
    const no = await request(api).post('/auth/signup').send(account({ over14: false }));
    expect([missing.status, no.status]).toEqual([400, 400]);
  });

  it('짧은 비밀번호·잘못된 이메일·빈 활동 이름은 400', async () => {
    const short = await request(api).post('/auth/signup').send(account({ password: 'short' }));
    const badEmail = await request(api).post('/auth/signup').send(account({ email: 'not-an-email' }));
    const blank = await request(api).post('/auth/signup').send(account({ nickname: '   ' }));
    expect([short.status, badEmail.status, blank.status]).toEqual([400, 400, 400]);
    expect(short.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('이미 가입된 이메일은 409. 대소문자만 달라도 같은 주소로 본다', async () => {
    await request(api).post('/auth/signup').send(account());
    const res = await request(api).post('/auth/signup').send(account({ email: 'KTH@example.com', nickname: '다른이름' }));
    expect(res.status).toBe(409);
  });
});
describe('POST /auth/login, GET /auth/me', () => {
  beforeEach(async () => {
    await request(api).post('/auth/signup').send(account());
  });

  it('맞는 비밀번호면 토큰을 주고, 그 토큰으로 /auth/me 가 열린다', async () => {
    const login = await request(api).post('/auth/login').send({ email: 'kth@example.com', password: 'password123' });
    expect(login.status).toBe(200);
    expect(login.body.user.nickname).toBe('태형');

    const me = await request(api).get('/auth/me').set(auth(login.body.token));
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email: 'kth@example.com', role: 'citizen', profile: { realName: null } });
  });

  it('틀린 비밀번호와 없는 이메일은 같은 401 메시지', async () => {
    const wrong = await request(api).post('/auth/login').send({ email: 'kth@example.com', password: 'nope-nope-nope' });
    const missing = await request(api).post('/auth/login').send({ email: 'ghost@example.com', password: 'nope-nope-nope' });
    expect(wrong.status).toBe(401);
    expect(missing.status).toBe(401);
    expect(wrong.body.error.message).toBe(missing.body.error.message);
  });

  it('토큰 없이 /auth/me 는 401, 구청 담당자는 agency 가 보인다', async () => {
    expect((await request(api).get('/auth/me')).status).toBe(401);

    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO users (email, password_hash, nickname, role, agency) VALUES ('officer@test.local', $1, '김주무관', 'officer', '중구') RETURNING id`,
      [await hashPassword('password123')],
    );
    const login = await request(api).post('/auth/login').send({ email: 'officer@test.local', password: 'password123' });
    expect(login.body.user).toMatchObject({ id: rows[0]!.id, role: 'officer', agency: '중구' });
  });
});

describe('GET /auth/me 의 educationRequired (#209)', () => {
  let me: { id: number; token: string };
  let officerId: number;
  let treeId: number;
  const required = async () => (await request(api).get('/auth/me').set(auth(me.token))).body.educationRequired;

  beforeEach(async () => {
    me = await createUser();
    officerId = (await createUser({ role: 'officer' })).id;
    treeId = await createTree({ agency: '중구' });
  });

  it('승인된 신청이 없으면(신청만 했거나 반려) false 다. 교육이 필요한 건 승인된 돌보미뿐이다', async () => {
    expect(await required()).toBe(false);
    await createApplication({ userId: me.id, treeId, status: 'pending' });
    expect(await required()).toBe(false);
  });

  it('활동 기간이 안 끝난 승인 신청이 있고 교육을 이수하지 않았으면 true, 이수하면 false 다', async () => {
    await createApplication({ userId: me.id, treeId, status: 'approved', reviewedBy: officerId });
    expect(await required()).toBe(true);

    await getPool().query('UPDATE users SET education_completed_at = now() WHERE id = $1', [me.id]);
    expect(await required()).toBe(false);
  });

  it('교육 면제로 승인된 신청뿐이면 false 다', async () => {
    await createApplication({ userId: me.id, treeId, status: 'approved', reviewedBy: officerId });
    await getPool().query('UPDATE caregiver_applications SET education_waived = true WHERE user_id = $1', [me.id]);
    expect(await required()).toBe(false);
  });

  it('활동 기간이 이미 끝난 승인 신청은 교육을 요구하지 않는다', async () => {
    await createApplication({ userId: me.id, treeId, status: 'approved', reviewedBy: officerId, periodStart: '2025-01-01', periodEnd: '2025-12-31' });
    expect(await required()).toBe(false);
  });
});

describe('PATCH /auth/me', () => {
  let token: string;
  beforeEach(async () => {
    token = (await request(api).post('/auth/signup').send(account())).body.token;
  });

  it('별명·주소·휴대폰은 본인이 고치고, 이름·생년월일은 보내도 바뀌지 않는다', async () => {
    const res = await request(api)
      .patch('/auth/me')
      .set(auth(token))
      .send({ nickname: '은행지기', postalCode: '04538', address: '서울특별시 중구 명동길 1', phone: '01055556666', realName: '가짜이름', birthDate: '1990-01-01' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      nickname: '은행지기',
      profile: { realName: null, birthDate: null, phone: '010-5555-6666', postalCode: '04538', address: '서울특별시 중구 명동길 1' },
    });
  });

  it('고칠 값이 없거나, 우편번호 없이 주소만 보내거나, 휴대폰 형식이 아니면 400', async () => {
    for (const bad of [{ realName: '가짜이름' }, { address: '다른 주소' }, { phone: '02-123-4567' }]) {
      expect((await request(api).patch('/auth/me').set(auth(token)).send(bad)).status).toBe(400);
    }
  });
});
