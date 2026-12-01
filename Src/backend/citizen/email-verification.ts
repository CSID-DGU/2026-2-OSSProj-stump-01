// 가입 전 이메일 인증: 번호를 메일로 보내고, 맞게 입력하면 가입에 쓸 토큰을 준다.
// 메일 계정(SMTP_USER·SMTP_PASSWORD)이 없으면 꺼진다. 본인인증(common/identity.ts)과는 별개로,
// "이 메일을 실제로 쓰는가"만 확인한다.
import { createHmac, randomInt } from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { jwtSecret } from '../common/config.js';
import { getPool } from '../common/db.js';
import { conflict, HttpError, notFound } from '../common/errors.js';
import { mailDeps, mailEnabled } from '../common/mail.js';

// ── 기준값 ──
const CODE_LENGTH = 6;
const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_AFTER_SECONDS = 60;
const MAX_MAILS_PER_HOUR = 50; // 남의 주소로 메일을 쏟아 보내는 것을 막는 서버 전체 상한
const TOKEN_EXPIRES_IN = '30m'; // 인증하고 가입을 끝낼 때까지
const TOKEN_AUDIENCE = 'treecare-email';

const emailField = z.email().trim().max(254).transform((v) => v.toLowerCase());
const codeBody = z.object({ email: emailField });
const verifyBody = z.object({ email: emailField, code: z.string().trim().regex(/^\d{6}$/, '인증번호는 6자리 숫자다.') });

const codeHash = (email: string, code: string) => createHmac('sha256', jwtSecret()).update(`${email}|${code}`).digest('hex');

const tooMany = (message: string) => new HttpError(429, 'TOO_MANY_REQUESTS', message);

/** 이메일 인증이 켜져 있으면, 가입하는 이메일을 인증했다는 토큰이 있어야 한다 */
export function assertEmailVerified(email: string, token: string | undefined): void {
  if (!mailEnabled()) return;
  try {
    const payload = jwt.verify(token ?? '', jwtSecret(), { audience: TOKEN_AUDIENCE }) as { email?: string };
    if (payload.email === email.toLowerCase()) return;
  } catch {
    // 아래에서 같은 오류로 알린다
  }
  throw new HttpError(400, 'EMAIL_NOT_VERIFIED', '이메일 인증이 필요하다. 인증번호를 다시 받는다.');
}

// ── 라우터 (/auth/email) ──
export const emailRouter = Router();

emailRouter.get('/', (_req, res) => {
  res.json({ required: mailEnabled() });
});

emailRouter.use((_req, _res, next) => {
  if (!mailEnabled()) throw notFound('없는 경로다.');
  next();
});

emailRouter.post('/code', async (req, res) => {
  const { email } = codeBody.parse(req.body);
  const pool = getPool();

  const registered = await pool.query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
  if (registered.rows.length > 0) throw conflict('이미 가입된 이메일이다.');

  const recent = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM email_verifications WHERE sent_at > now() - interval '1 hour'",
  );
  if (recent.rows[0]!.count >= MAX_MAILS_PER_HOUR) throw tooMany('지금은 메일을 더 보낼 수 없다. 잠시 뒤 다시 시도한다.');

  const code = String(randomInt(10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
  // 같은 주소는 일정 시간 안에 다시 보내지 않는다. 한 문장으로 확인하고 바꿔 동시 요청에도 한 번만 보낸다
  const saved = await pool.query(
    `INSERT INTO email_verifications (email, code_hash, expires_at)
     VALUES ($1, $2, now() + make_interval(mins => $3))
     ON CONFLICT (email) DO UPDATE
       SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0, sent_at = now()
       WHERE email_verifications.sent_at <= now() - make_interval(secs => $4)
     RETURNING email`,
    [email, codeHash(email, code), CODE_TTL_MINUTES, RESEND_AFTER_SECONDS],
  );
  if (saved.rows.length === 0) throw tooMany(`인증번호는 ${RESEND_AFTER_SECONDS}초 뒤에 다시 받을 수 있다.`);

  try {
    await mailDeps.send({
      to: email,
      subject: '[서울 TreeCare] 이메일 인증번호',
      text: `서울 TreeCare 가입 인증번호는 ${code} 입니다.\n${CODE_TTL_MINUTES}분 안에 입력해 주세요.\n직접 요청하지 않았다면 이 메일은 무시하세요.`,
    });
  } catch (err) {
    console.error('[mail]', err);
    await pool.query('DELETE FROM email_verifications WHERE email = $1', [email]); // 바로 다시 시도할 수 있게
    throw new HttpError(503, 'MAIL_UNAVAILABLE', '인증 메일을 보내지 못했다. 잠시 뒤 다시 시도한다.');
  }
  res.status(204).end();
});

emailRouter.post('/verify', async (req, res) => {
  const { email, code } = verifyBody.parse(req.body);
  const pool = getPool();

  // 시도 횟수를 먼저 올려, 동시에 여러 번 보내도 상한을 넘지 못하게 한다
  const { rows } = await pool.query<{ code_hash: string }>(
    `UPDATE email_verifications SET attempts = attempts + 1
     WHERE email = $1 AND attempts < $2 AND expires_at > now()
     RETURNING code_hash`,
    [email, MAX_ATTEMPTS],
  );
  if (!rows[0]) throw new HttpError(400, 'CODE_EXPIRED', '인증번호가 만료됐거나 너무 많이 틀렸다. 번호를 다시 받는다.');
  if (rows[0].code_hash !== codeHash(email, code)) throw new HttpError(400, 'CODE_MISMATCH', '인증번호가 맞지 않다.');

  // 한 번 쓴 번호는 끝낸다. 행은 남겨 재발송 간격과 시간당 상한 계산에 쓴다
  await pool.query('UPDATE email_verifications SET expires_at = now() WHERE email = $1', [email]);
  res.json({ emailToken: jwt.sign({ email }, jwtSecret(), { audience: TOKEN_AUDIENCE, expiresIn: TOKEN_EXPIRES_IN }) });
});
