// #3 회원·인증 (시민·구청 담당자 공통)
// 회원가입·로그인은 여기서 토큰을 발급하고, 보호할 경로는 common/auth.ts 의 authenticate 를 쓴다.
// 비밀번호는 Node 내장 scrypt 로 해시한다(추가 라이브러리 없음). 저장 형식: scrypt$<salt>$<hash>
// 시민 가입은 이메일·비밀번호·활동 이름만 받는다(메일 계정이 설정된 서버는 이메일 인증을 거친다, email-verification.ts).
// 이름·생년월일·휴대폰·주소는 돌보미 신청 때 받아 프로필에 남긴다(applications.ts). 만 14세 미만은 쓸 수 없다.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, signToken } from '../common/auth.js';
import { getPool } from '../common/db.js';
import { badRequest, conflict, HttpError, notFound } from '../common/errors.js';
import { normalizePhone, PHONE_PATTERN } from '../common/person.js';
import { photoUpload, photoUrl, removePhotoByUrl, removeUploadedFiles, uploadedFiles } from '../common/uploads.js';
import { assertEmailVerified, emailRouter } from './email-verification.js';

const scrypt = promisify(scryptCb);

// ── 기준값 ──
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 72;
const NICKNAME_MAX_LENGTH = 20;
const SCRYPT_KEY_LENGTH = 64;
const ADDRESS_MAX_LENGTH = 200;

// ── 요청 형식 ──
const nickname = z.string().trim().min(1).max(NICKNAME_MAX_LENGTH); // 활동 이름. 이야기·응답에 보인다
const postalCode = z.string().regex(/^\d{5}$/, '우편번호는 5자리 숫자다.');
const address = z.string().trim().min(1).max(ADDRESS_MAX_LENGTH);

const signupBody = z.object({
  email: z.email().trim().max(254),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
  nickname,
  over14: z.literal(true, '만 14세 이상만 가입할 수 있다.'),
  emailToken: z.string().optional(), // 이메일 인증이 켜진 서버에서만 필요하다(email-verification.ts)
});

const phone = z.string().trim().regex(PHONE_PATTERN, '휴대폰 번호 형식이어야 한다.').transform(normalizePhone);

const updateMeBody = z
  .object({ nickname: nickname.optional(), postalCode: postalCode.optional(), address: address.optional(), phone: phone.optional() })
  .refine((b) => (b.postalCode === undefined) === (b.address === undefined), '우편번호와 주소는 같이 고친다.')
  .refine((b) => Object.values(b).some((v) => v !== undefined), '고칠 값이 없다.');

const loginBody = z.object({
  email: z.email().trim(),
  password: z.string().min(1),
});

// ── 응답 형식 ──
export type UserView = {
  id: number;
  email: string;
  nickname: string;
  role: 'citizen' | 'officer';
  agency: string | null; // 구청 담당자의 소속 관리청
  educationCompleted: boolean; // 돌보미 교육 이수 여부(#10)
  educationRequired: boolean; // 교육을 마쳐야 활동을 기록할 수 있는 상태인지(#209). 시민 웹이 교육 안내를 띄우는 기준
  photoUrl: string | null; // 본인이 고른 프로필 사진
  profile: {
    realName: string | null; // 돌보미 신청 때 적은 값(다음 신청 때 바뀐다)
    birthDate: string | null;
    phone: string | null;
    postalCode: string | null; // 휴대폰·주소는 내 정보에서도 고친다
    address: string | null;
  };
};

type UserRow = {
  id: number;
  email: string;
  nickname: string;
  role: 'citizen' | 'officer';
  agency: string | null;
  education_completed_at: Date | null;
  education_required: boolean;
  real_name: string | null;
  birth_date: string | null;
  phone: string | null;
  postal_code: string | null;
  address: string | null;
  profile_photo_url: string | null;
};

// education_required: 교육을 이수하지 않았고, 활동 기간이 안 끝난 승인 신청 중 교육 면제가 아닌 것이 있으면 true (#209)
const USER_COLUMNS = `id, email, nickname, role, agency, education_completed_at,
  (education_completed_at IS NULL AND EXISTS (
     SELECT 1 FROM caregiver_applications a
     WHERE a.user_id = users.id AND a.status = 'approved' AND NOT a.education_waived
       AND a.period_end >= (now() AT TIME ZONE 'Asia/Seoul')::date)) AS education_required,
  real_name, to_char(birth_date, 'YYYY-MM-DD') AS birth_date, phone, postal_code, address, profile_photo_url`;

// 비밀번호 해시는 절대 응답에 넣지 않는다
function toView(r: UserRow): UserView {
  return {
    id: r.id,
    email: r.email,
    nickname: r.nickname,
    role: r.role,
    agency: r.agency,
    educationCompleted: r.education_completed_at !== null,
    educationRequired: r.education_required,
    photoUrl: r.profile_photo_url, // 본인 응답에만 담는다
    profile: {
      realName: r.real_name,
      birthDate: r.birth_date,
      phone: r.phone,
      postalCode: r.postal_code,
      address: r.address,
    },
  };
}

async function findUser(id: number): Promise<UserRow> {
  const { rows } = await getPool().query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  if (!rows[0]) throw notFound('사용자를 찾을 수 없다.');
  return rows[0];
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, SCRYPT_KEY_LENGTH)) as Buffer;
  return `scrypt$${salt}$${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, salt, hashHex] = stored.split('$');
  if (algo !== 'scrypt' || !salt || !hashHex) return false;
  const hash = (await scrypt(password, salt, SCRYPT_KEY_LENGTH)) as Buffer;
  const expected = Buffer.from(hashHex, 'hex');
  return hash.length === expected.length && timingSafeEqual(hash, expected);
}

// ── 라우터 (/auth) ──
export const authRouter = Router();
authRouter.use('/email', emailRouter); // 가입 전 이메일 인증

// 회원가입: 시민 계정을 만든다. 구청 담당자 계정은 관리청과 함께 운영자가 DB 에서 만든다.
authRouter.post('/signup', async (req, res) => {
  const b = signupBody.parse(req.body);
  assertEmailVerified(b.email, b.emailToken);
  const pool = getPool();

  const exists = await pool.query('SELECT 1 FROM users WHERE lower(email) = lower($1)', [b.email]);
  if (exists.rows.length > 0) throw conflict('이미 가입된 이메일이다.');

  const passwordHash = await hashPassword(b.password);
  const { rows } = await pool.query<UserRow>(
    `INSERT INTO users (email, password_hash, nickname) VALUES ($1, $2, $3) RETURNING ${USER_COLUMNS}`,
    [b.email, passwordHash, b.nickname],
  );
  const user = toView(rows[0]!);
  res.status(201).json({ token: signToken(user.id), user });
});
// 로그인: 이메일이 없는 경우와 비밀번호가 틀린 경우를 구분해 알려 주지 않는다
authRouter.post('/login', async (req, res) => {
  const { email, password } = loginBody.parse(req.body);
  const { rows } = await getPool().query<UserRow & { password_hash: string }>(
    `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = $1`,
    [email],
  );
  const row = rows[0];
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    throw new HttpError(401, 'UNAUTHORIZED', '이메일 또는 비밀번호가 맞지 않다.');
  }
  res.json({ token: signToken(row.id), user: toView(row) });
});

// 내 정보
authRouter.get('/me', authenticate, async (req, res) => {
  res.json(toView(await findUser(req.user!.id)));
});

// 내 정보 고치기: 별명, 휴대폰, 주소(우편번호와 같이). 이름·생년월일은 돌보미 신청 때 적는다
authRouter.patch('/me', authenticate, async (req, res) => {
  const b = updateMeBody.parse(req.body);
  await getPool().query(
    `UPDATE users SET nickname = coalesce($2, nickname), postal_code = coalesce($3, postal_code), address = coalesce($4, address),
                      phone = coalesce($5, phone)
     WHERE id = $1`,
    [req.user!.id, b.nickname ?? null, b.postalCode ?? null, b.address ?? null, b.phone ?? null],
  );
  res.json(toView(await findUser(req.user!.id)));
});

/** 프로필 사진 칸을 바꾸고 옛 파일을 지운다 */
async function setProfilePhoto(userId: number, url: string | null): Promise<void> {
  const { rows } = await getPool().query<{ old: string | null }>(
    `UPDATE users u SET profile_photo_url = $2
     FROM (SELECT id, profile_photo_url AS old FROM users WHERE id = $1 FOR UPDATE) before
     WHERE u.id = before.id RETURNING before.old`,
    [userId, url],
  );
  await removePhotoByUrl(rows[0]?.old ?? null);
}

// 프로필 사진 올리기·바꾸기: "photos" 칸에 한 장
authRouter.put('/me/photo', authenticate, photoUpload(), async (req, res) => {
  const files = uploadedFiles(req);
  try {
    if (files.length !== 1) throw badRequest('프로필 사진은 한 장만 올린다.');
    await setProfilePhoto(req.user!.id, photoUrl(files[0]!));
  } catch (err) {
    await removeUploadedFiles(req);
    throw err;
  }
  res.json(toView(await findUser(req.user!.id)));
});

// 프로필 사진 없애기(기본 그림으로)
authRouter.delete('/me/photo', authenticate, async (req, res) => {
  await setProfilePhoto(req.user!.id, null);
  res.json(toView(await findUser(req.user!.id)));
});
