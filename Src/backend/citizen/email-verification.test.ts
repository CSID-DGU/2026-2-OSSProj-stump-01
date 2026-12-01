import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { closePool, getPool } from '../common/db.js';
import { mailDeps } from '../common/mail.js';
import { createUser, resetData } from '../test/fixtures.js';

const api = createApp();
const EMAIL = 'new@example.com';
let sent: { to: string; subject: string; text: string }[] = [];

const lastCode = () => /\b(\d{6})\b/.exec(sent.at(-1)!.text)![1]!;
const wrongCode = () => (lastCode() === '000000' ? '111111' : '000000');
const requestCode = (email: string = EMAIL) => request(api).post('/auth/email/code').send({ email });
const verify = (code: string, email: string = EMAIL) => request(api).post('/auth/email/verify').send({ email, code });

async function emailToken(email: string = EMAIL): Promise<string> {
  expect((await requestCode(email)).status).toBe(204);
  const res = await verify(lastCode(), email);
  expect(res.status).toBe(200);
  return res.body.emailToken;
}

function signup(overrides: Record<string, unknown> = {}) {
  return request(api)
    .post('/auth/signup')
    .send({ email: EMAIL, password: 'password123', nickname: '길동', over14: true, ...overrides });
}

beforeEach(async () => {
  await resetData();
  sent = [];
  vi.stubEnv('SMTP_USER', 'sender@example.com');
  vi.stubEnv('SMTP_PASSWORD', 'app-password');
  vi.spyOn(mailDeps, 'send').mockImplementation(async (mail) => {
    sent.push(mail);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(closePool);

describe('GET /auth/email', () => {
  it('메일 계정이 설정돼 있으면 이메일 인증이 필요하다고 알려 준다', async () => {
    expect((await request(api).get('/auth/email')).body).toEqual({ required: true });
  });

  it('설정이 없으면 필요 없고, 번호도 보내지 않으며, 지금처럼 가입된다', async () => {
    vi.stubEnv('SMTP_USER', '');
    expect((await request(api).get('/auth/email')).body).toEqual({ required: false });
    expect((await requestCode()).status).toBe(404);
    expect((await signup()).status).toBe(201);
    expect(sent).toHaveLength(0);
  });
});

describe('POST /auth/email/code', () => {
  it('입력한 주소로 6자리 번호를 보내고, 번호는 DB에 그대로 두지 않는다', async () => {
    expect((await requestCode()).status).toBe(204);
    expect(sent[0]!.to).toBe(EMAIL);
    const { rows } = await getPool().query('SELECT * FROM email_verifications');
    expect(JSON.stringify(rows)).not.toContain(lastCode());
  });

  it('이미 가입한 이메일이면 409', async () => {
    await createUser();
    const { rows } = await getPool().query<{ email: string }>('SELECT email FROM users LIMIT 1');
    expect((await requestCode(rows[0]!.email)).status).toBe(409);
    expect(sent).toHaveLength(0);
  });

  it('60초 안에 다시 요청하면 429, 지나면 새 번호를 보낸다', async () => {
    await requestCode();
    expect((await requestCode()).status).toBe(429);
    await getPool().query("UPDATE email_verifications SET sent_at = now() - interval '61 seconds'");
    expect((await requestCode()).status).toBe(204);
    expect(sent).toHaveLength(2);
  });

  it('한 시간에 보낼 수 있는 메일 수를 넘으면 429', async () => {
    await getPool().query(
      `INSERT INTO email_verifications (email, code_hash, expires_at)
       SELECT 'bulk' || n || '@example.com', 'x', now() FROM generate_series(1, 50) AS n`,
    );
    expect((await requestCode()).status).toBe(429);
    expect(sent).toHaveLength(0);
  });

  it('메일을 보내지 못하면 503이고 바로 다시 시도할 수 있다', async () => {
    vi.spyOn(mailDeps, 'send').mockRejectedValueOnce(new Error('smtp down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await requestCode()).status).toBe(503);
    expect((await requestCode()).status).toBe(204);
  });
});

describe('POST /auth/email/verify', () => {
  it('맞는 번호는 한 번만 쓸 수 있다', async () => {
    await requestCode();
    expect((await verify(lastCode())).body.emailToken).toEqual(expect.any(String));
    expect((await verify(lastCode())).body.error.code).toBe('CODE_EXPIRED');
  });

  it('틀린 번호는 CODE_MISMATCH, 5번 틀리면 맞는 번호도 받지 않는다', async () => {
    await requestCode();
    for (let i = 0; i < 5; i += 1) expect((await verify(wrongCode())).body.error.code).toBe('CODE_MISMATCH');
    expect((await verify(lastCode())).body.error.code).toBe('CODE_EXPIRED');
  });

  it('10분이 지난 번호는 CODE_EXPIRED', async () => {
    await requestCode();
    await getPool().query("UPDATE email_verifications SET expires_at = now() - interval '1 second'");
    expect((await verify(lastCode())).body.error.code).toBe('CODE_EXPIRED');
  });
});

describe('POST /auth/signup (이메일 인증이 켜진 경우)', () => {
  it('인증한 이메일로 가입된다. 대소문자는 가리지 않는다', async () => {
    const token = await emailToken();
    expect((await signup({ emailToken: token, email: 'New@example.com' })).status).toBe(201);
  });

  it('토큰이 없거나, 위조했거나, 다른 이메일의 토큰이면 400', async () => {
    const other = await emailToken('other@example.com');
    for (const emailTokenValue of [undefined, 'forged.token.value', other]) {
      const res = await signup({ emailToken: emailTokenValue });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    }
  });

  it('이메일 인증 토큰은 로그인 토큰으로 쓸 수 없다', async () => {
    const token = await emailToken();
    expect((await request(api).get('/auth/me').set({ Authorization: `Bearer ${token}` })).status).toBe(401);
  });
});
