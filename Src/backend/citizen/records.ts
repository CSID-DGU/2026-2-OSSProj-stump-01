// #5 날짜별 활동 기록·이상 신고 생성 (시민)
// - 활동 기록(type=activity): 그 나무에 승인된 돌보미만, 오늘이 활동 기간 안일 때 남긴다. 활동일은 서버가 오늘(한국 시간)로 정한다.
//   월간 보고서(#62)가 이 기록을 모은다.
//   기록 검증(#13, Src/용어.md): 보낸 내 위치가 나무에서 LOCATION_CHECK_DISTANCE_M 안이고 위치 오차가 MAX_LOCATION_ACCURACY_M 이하면 '위치 확인'(location),
//   아니면 사진이 꼭 있어야 하고 '사진 확인'(photo)으로 남긴다. 확인에 쓴 내 위치 좌표는 저장하지 않는다(필요한 것만 받는다).
//   하루 1건(#198): 같은 사람·같은 나무·같은 날 활동 기록은 하나만 남긴다(나이테 두께를 부풀리지 않게, 월간 보고서도 날짜 단위).
//   하루에 여러 번 나눠 돌봤으면 시간대(sessions, "08:00-08:20")를 여러 개 보내고, 활동 시간은 시간대 길이의 합으로 정한다.
//   시간대 없이 활동 시간(durationMin)만 보내는 이전 화면의 요청도 받는다.
//   교육 이수(#209): 돌보미 교육을 이수했거나 교육 면제로 표시된 신청(이 조건이 생기기 전에 승인된 신청)이어야 한다.
//   아니면 403 EDUCATION_REQUIRED. 홈 위치 확인(/arrivals/nearby)도 같다.
// - 이상 신고(type=report): 로그인한 시민이면 누구나 한다. 교육 이수와 상관없다(이수 여부는 신뢰도 표시에만 쓴다). '확인 필요'(pending)로 그 나무 관리청의 신고 처리 큐에 들어간다.
//   공개 게시판처럼 보여 주지 않고, 상태 변경·조치 완료 알림은 구청-BE가 한다(CLAUDE.md 경계 규칙).
// 사진은 multipart/form-data 의 photos 칸으로 3장까지 받는다(common/uploads.ts).
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../common/auth.js';
import { getPool, withTransaction, type Db } from '../common/db.js';
import { HttpError, notFound } from '../common/errors.js';
import { treeNameSql } from '../common/tree-name.js';
import { photoUpload, photoUrl, removeUploadedFiles, uploadedFiles } from '../common/uploads.js';
import { awardStamps, THANKS_MESSAGE, type BadgeView } from './rewards.js';

// ── 기준값 (구청 보고서 양식 확인 전 임시값, #59) ──
const MAX_ACTIVITY_KINDS = 5; // 한 기록의 '한 일' 개수
const ACTIVITY_KIND_MAX_LENGTH = 30;
const MAX_DURATION_MIN = 600; // 하루 활동 시간 상한 (10시간)
const MAX_SESSIONS = 6; // 한 기록에 적을 수 있는 시간대 수 (db record_sessions.position 과 같다)
const SESSION_FUTURE_TOLERANCE_MIN = 5; // 시간대 끝이 지금보다 이만큼 늦어도 받는다(휴대폰 시계 차이)
const MEMO_MAX_LENGTH = 200; // 짧은 글 (시민 웹 NOTE_MAX_LENGTH 와 같다)
const ACTIVITY_MEMO_MIN_LENGTH = 10; // 활동 기록의 '한 일 설명'은 꼭 적는다. 보고서 활동 내용에 들어간다 (시민 웹 NOTE_MIN_LENGTH 와 같다)
const KIND_SEPARATOR = ', '; // '한 일' 여러 개를 records.activity_kind 한 칸에 이어 저장한다
const TIME_ZONE = 'Asia/Seoul'; // 활동일·"이번 달"은 한국 시간 달력 기준
const LOCATION_CHECK_DISTANCE_M = 30; // 위치 확인 거리: 내 위치가 나무에서 이 안이면 현장으로 본다 (임시값 #59)
const MAX_LOCATION_ACCURACY_M = 30; // 휴대폰이 알려 준 위치 오차 반경이 이보다 크면 위치를 믿지 않는다(위치 확인 안 됨) (임시값 #59)
const REMIND_INTERVAL_DAYS = 7; // 같은 신고에 "다시 알려요"를 다시 누를 수 있기까지의 날 수 (임시값 #59)
const EDUCATION_REQUIRED_MESSAGE = '돌보미 교육을 마쳐야 활동을 기록할 수 있다.'; // 시민 웹은 code(EDUCATION_REQUIRED)로 교육 안내를 띄운다

// 신고 유형 → 긴급도. 시민이 고르지 않고 유형으로 정한다(db/ERD.md "신고 유형과 긴급도").
const URGENCY_BY_CATEGORY = {
  leaning: 'high', // 기울어짐·쓰러짐
  broken_branch: 'high', // 가지 꺾임
  pest: 'low', // 병해충 의심
  withering: 'low', // 시듦·고사 의심
  other: 'low', // 기타
} as const;
type ReportCategory = keyof typeof URGENCY_BY_CATEGORY;
const REPORT_CATEGORIES = Object.keys(URGENCY_BY_CATEGORY) as [ReportCategory, ...ReportCategory[]];

// 지금 시각. 테스트가 "아직 오지 않은 시간대" 판정을 고정된 시각으로 확인하려고 바꿔 끼운다
export const recordDeps = { now: () => new Date() };

/** 오늘 날짜(한국 시간) 'YYYY-MM-DD' */
function seoulToday(): string {
  return recordDeps.now().toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
}

/** 지금 시각(한국 시간)을 자정부터 센 분 */
function seoulMinuteOfDay(): number {
  const [h, m] = recordDeps
    .now()
    .toLocaleTimeString('en-GB', { timeZone: TIME_ZONE, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })
    .split(':')
    .map(Number);
  return h! * 60 + m!;
}

// 시간대 "08:00-08:20" → 자정부터 센 분. 자정을 넘는 시간대는 받지 않는다(끝이 시작보다 늦어야 한다)
const SESSION_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;
type Session = { start: number; end: number };
const toHhmm = (minuteOfDay: number) =>
  `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;

// ── 요청 형식 (multipart 라 숫자도 글자로 온다) ──
const memo = z
  .string()
  .trim()
  .max(MEMO_MAX_LENGTH)
  .optional()
  .transform((v) => v || null);
// 활동 기록의 한 일 설명: 필수, 앞뒤 공백을 뺀 10자 이상
const activityMemo = z.string().trim().min(ACTIVITY_MEMO_MIN_LENGTH).max(MEMO_MAX_LENGTH);
const treeId = z.coerce.number().int().positive();

// 위치(선택). 둘 다 보내거나 둘 다 빼야 한다
const latLng = {
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
};
const bothOrNeither = (b: { lat?: number; lng?: number }) => (b.lat === undefined) === (b.lng === undefined);
const bothOrNeitherIssue = { path: ['lng'], message: '위도와 경도는 함께 보내야 한다.' };

const activityBody = z
  .object({
    type: z.literal('activity'),
    treeId,
    // 같은 이름으로 여러 번 보내면 배열, 한 번이면 글자 하나로 온다
    activityKinds: z.preprocess(
      (v) => (typeof v === 'string' ? [v] : v),
      z
        .array(
          z
            .string()
            .trim()
            .min(1)
            .max(ACTIVITY_KIND_MAX_LENGTH)
            .refine((k) => !k.includes(','), '한 일에는 쉼표를 쓸 수 없다.'),
        )
        .min(1)
        .max(MAX_ACTIVITY_KINDS),
    ),
    // 시간대 "HH:MM-HH:MM" 여러 개 (#198). 이른 시간대부터 정렬해 둔다
    sessions: z
      .preprocess(
        (v) => (typeof v === 'string' ? [v] : v),
        z
          .array(
            z
              .string()
              .regex(SESSION_PATTERN, '시간대는 HH:MM-HH:MM 형식이다.')
              .transform((s): Session => {
                const [, sh, sm, eh, em] = SESSION_PATTERN.exec(s)!;
                return { start: Number(sh) * 60 + Number(sm), end: Number(eh) * 60 + Number(em) };
              })
              .refine((s) => s.end > s.start, '시간대의 끝이 시작보다 늦어야 한다.'),
          )
          .min(1)
          .max(MAX_SESSIONS),
      )
      .transform((list) => [...list].sort((a, b) => a.start - b.start))
      .refine((list) => list.every((s, i) => i === 0 || s.start >= list[i - 1]!.end), '시간대가 서로 겹친다.')
      .refine((list) => list.reduce((sum, s) => sum + s.end - s.start, 0) <= MAX_DURATION_MIN, `시간대 합이 ${MAX_DURATION_MIN}분을 넘는다.`)
      .optional(),
    // 시간대 없이 활동 시간만 보내는 이전 화면의 요청
    durationMin: z.coerce.number().int().min(1).max(MAX_DURATION_MIN).optional(),
    memo: activityMemo,
    ...latLng, // 기록할 때 내 위치 → 나무 근처인지 확인하는 데만 쓰고 저장하지 않는다
    accuracy: z.coerce.number().min(0).max(100_000).optional(), // 휴대폰이 알려 준 위치 오차 반경(m, 선택)
  })
  .refine(bothOrNeither, bothOrNeitherIssue)
  .refine((b) => (b.sessions === undefined) !== (b.durationMin === undefined), {
    path: ['sessions'],
    message: '시간대(sessions)와 활동 시간(durationMin) 중 하나만 보낸다.',
  });

const reportBody = z
  .object({
    type: z.literal('report'),
    treeId,
    category: z.enum(REPORT_CATEGORIES),
    memo,
    ...latLng, // 신고할 때 내 위치 → 구청이 현장을 찾도록 저장한다
  })
  .refine(bothOrNeither, bothOrNeitherIssue);

const recordBody = z.discriminatedUnion('type', [activityBody, reportBody]);

const monthQuery = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM 형식')
    .optional(),
});

// ── 응답 형식 ──
type ReportStatus = 'pending' | 'inspecting' | 'resolved'; // 확인 필요 / 현장 확인 / 조치 완료
type Verification = 'none' | 'location' | 'photo'; // records.verification

export type RecordView = {
  id: number;
  type: 'activity' | 'report';
  recordedAt: string;
  activityDate: string | null; // 활동 기록만
  activityKinds: string[]; // 한 일 (활동 기록만, 신고는 빈 배열)
  durationMin: number | null;
  sessions: { start: string; end: string }[]; // 활동 시간대 'HH:MM' (#198). 이른 것부터. 시간대 없이 남긴 기록·신고는 빈 배열
  memo: string | null;
  photos: string[]; // /uploads/... 올린 순서대로
  location: { lat: number; lng: number } | null; // 신고한 위치 (활동 기록은 위치를 저장하지 않아 늘 null)
  verification: Verification; // 기록 검증(#13): location 사진+현장 확인 / photo 사진만(위치 확인 안 됨) / none 신고·이전 기록
  monthlyReportId: number | null; // 월간 보고서에 넣었으면 그 보고서 id
  // 신고 경과는 신고한 본인에게만 내려간다(공개 게시판처럼 보여 주지 않는다)
  report: {
    category: ReportCategory;
    urgency: 'low' | 'high';
    status: ReportStatus;
    createdAt: string; // 접수 시각
    inspectedAt: string | null; // 현장 확인으로 넘어간 시각
    resolvedAt: string | null; // 조치 완료 시각
    elapsedDays: number; // 접수 후 지난 날 수(한국 날짜 기준). 조치 완료면 완료까지 걸린 날 수
    actionNote: string | null; // 구청이 남긴 처리 메모(처리 예정일·보류 사유·조치 내용). 신고자에게 보인다
    remindedAt: string | null; // 마지막으로 "다시 알려요"를 누른 시각
    canRemind: boolean; // 지금 "다시 알려요"를 누를 수 있는지(조치 전이고 마지막 알림 뒤 REMIND_INTERVAL_DAYS 일이 지났을 때)
  } | null;
  // name: "은행나무, 소파로 3번" (common/tree-name.ts)
  tree: { id: number; code: string | null; name: string; species: string; district: string; dong: string | null; roadName: string | null };
};

// 기록을 만든 응답에만 붙는 참여 보상(#15). 활동 기록이면 고마워요 반응·스탬프 수·새로 받은 배지, 신고면 null
export type RecordReward = { thanks: string; stamps: number; newBadges: BadgeView[] };
export type RecordCreatedView = RecordView & { reward: RecordReward | null };

// 생성 응답과 내 기록 목록이 같은 모양을 쓰도록 SELECT를 하나로 둔다. $1 = 기록한 시민
const SELECT_MY_RECORD = `
  SELECT r.id, r.type, r.recorded_at, r.activity_date, r.activity_kind, r.duration_min, r.memo, r.monthly_report_id, r.verification,
         ST_Y(r.location::geometry) AS lat, ST_X(r.location::geometry) AS lng,
         (SELECT coalesce(json_agg(p.url ORDER BY p.position), '[]'::json) FROM record_photos p WHERE p.record_id = r.id) AS photos,
         (SELECT coalesce(json_agg(json_build_object('start', to_char(s.start_time, 'HH24:MI'), 'end', to_char(s.end_time, 'HH24:MI'))
                                   ORDER BY s.position), '[]'::json)
            FROM record_sessions s WHERE s.record_id = r.id) AS sessions,
         rp.category, rp.urgency, rp.status AS report_status,
         rp.created_at AS report_created_at, rp.inspected_at AS report_inspected_at, rp.resolved_at AS report_resolved_at,
         rp.action_note, rp.reminded_at,
         ((coalesce(rp.resolved_at, now()) AT TIME ZONE '${TIME_ZONE}')::date - (rp.created_at AT TIME ZONE '${TIME_ZONE}')::date) AS elapsed_days,
         (rp.status <> 'resolved' AND (rp.reminded_at IS NULL OR rp.reminded_at <= now() - make_interval(days => ${REMIND_INTERVAL_DAYS}))) AS can_remind,
         t.id AS tree_id, t.code, ${treeNameSql('t')} AS tree_name, t.species, t.district, t.dong, t.road_name
  FROM records r
  JOIN trees t ON t.id = r.tree_id
  LEFT JOIN reports rp ON rp.record_id = r.id
  WHERE r.user_id = $1`;

type RecordRow = {
  id: number;
  type: 'activity' | 'report';
  recorded_at: Date;
  activity_date: string | null;
  activity_kind: string | null;
  duration_min: number | null;
  memo: string | null;
  monthly_report_id: number | null;
  verification: Verification;
  lat: number | null;
  lng: number | null;
  photos: string[];
  sessions: { start: string; end: string }[];
  category: ReportCategory | null;
  urgency: 'low' | 'high' | null;
  report_status: ReportStatus | null;
  report_created_at: Date | null;
  report_inspected_at: Date | null;
  report_resolved_at: Date | null;
  action_note: string | null;
  reminded_at: Date | null;
  elapsed_days: number | null;
  can_remind: boolean | null;
  tree_id: number;
  code: string | null;
  tree_name: string;
  species: string;
  district: string;
  dong: string | null;
  road_name: string | null;
};

function toView(r: RecordRow): RecordView {
  return {
    id: r.id,
    type: r.type,
    recordedAt: r.recorded_at.toISOString(),
    activityDate: r.activity_date,
    activityKinds: r.activity_kind ? r.activity_kind.split(KIND_SEPARATOR) : [],
    durationMin: r.duration_min,
    sessions: r.sessions,
    memo: r.memo,
    photos: r.photos,
    location: r.lat === null || r.lng === null ? null : { lat: r.lat, lng: r.lng },
    verification: r.verification,
    monthlyReportId: r.monthly_report_id,
    report:
      r.category && r.urgency && r.report_status && r.report_created_at
        ? {
            category: r.category,
            urgency: r.urgency,
            status: r.report_status,
            createdAt: r.report_created_at.toISOString(),
            inspectedAt: r.report_inspected_at?.toISOString() ?? null,
            resolvedAt: r.report_resolved_at?.toISOString() ?? null,
            elapsedDays: r.elapsed_days ?? 0,
            actionNote: r.action_note,
            remindedAt: r.reminded_at?.toISOString() ?? null,
            canRemind: r.can_remind ?? false,
          }
        : null,
    tree: { id: r.tree_id, code: r.code, name: r.tree_name, species: r.species, district: r.district, dong: r.dong, roadName: r.road_name },
  };
}

// ── 라우터 (/records) ──
/** 내 위치가 나무에서 LOCATION_CHECK_DISTANCE_M 안인지. 위치가 없거나 오차가 크면(accuracy 미전송은 따지지 않음) false */
async function isNearTree(db: Db, treeId: number, at: { lat?: number; lng?: number; accuracy?: number }): Promise<boolean> {
  if (at.lat === undefined || at.lng === undefined) return false;
  if (at.accuracy !== undefined && at.accuracy > MAX_LOCATION_ACCURACY_M) return false;
  const { rows } = await db.query<{ near: boolean }>(
    `SELECT ST_DWithin(location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $3) AS near FROM trees WHERE id = $4`,
    [at.lat, at.lng, LOCATION_CHECK_DISTANCE_M, treeId],
  );
  return rows[0]?.near ?? false;
}

export const recordsRouter = Router();
recordsRouter.use(authenticate);

// 기록 만들기. 사진을 먼저 저장하고, 검증·권한에서 막히면 저장한 사진을 지운다.
recordsRouter.post('/', photoUpload(), async (req, res) => {
  try {
    const { id: userId, role } = req.user!;
    if (role !== 'citizen') throw new HttpError(403, 'FORBIDDEN', '시민 계정만 기록할 수 있다.');
    const body = recordBody.parse(req.body);
    const photos = uploadedFiles(req).map(photoUrl);

    const { recordId, reward } = await withTransaction(async (db) => {
      let id: number;
      let reward: RecordReward | null = null;
      if (body.type === 'activity') {
        const today = seoulToday();
        // 신청서 줄을 잠가, 같은 사람이 같은 나무에 동시에 두 번 저장해도(버튼 두 번 누름) 하루 1건 확인이 차례로 돈다
        const { rows: approved } = await db.query<{ cleared: boolean }>(
          `SELECT (u.education_completed_at IS NOT NULL OR a.education_waived) AS cleared
           FROM caregiver_applications a JOIN users u ON u.id = a.user_id
           WHERE a.user_id = $1 AND a.tree_id = $2 AND a.status = 'approved' AND $3::date BETWEEN a.period_start AND a.period_end
           FOR UPDATE OF a`,
          [userId, body.treeId, today],
        );
        if (approved.length === 0) throw new HttpError(403, 'FORBIDDEN', '이 나무의 승인된 돌보미만 활동 기간 안에 기록할 수 있다.');
        if (!approved.some((a) => a.cleared)) throw new HttpError(403, 'EDUCATION_REQUIRED', EDUCATION_REQUIRED_MESSAGE);

        // 하루 1건 (#198)
        const { rowCount: already } = await db.query(
          `SELECT 1 FROM records WHERE user_id = $1 AND tree_id = $2 AND type = 'activity' AND activity_date = $3`,
          [userId, body.treeId, today],
        );
        if (already) throw new HttpError(409, 'ALREADY_RECORDED', '오늘 이 나무의 활동은 이미 기록했다. 활동 기록은 나무마다 하루 1건이다.');

        // 아직 오지 않은 시간대는 받지 않는다
        if (body.sessions && body.sessions.at(-1)!.end > seoulMinuteOfDay() + SESSION_FUTURE_TOLERANCE_MIN) {
          throw new HttpError(400, 'SESSION_IN_FUTURE', '아직 오지 않은 시간대는 기록할 수 없다.');
        }
        const durationMin = body.sessions ? body.sessions.reduce((sum, s) => sum + s.end - s.start, 0) : body.durationMin!;

        // 기록 검증(#13): 사진은 늘 1장 이상 필요하다.
        // 나무 근처 위치까지 확인되면 '현장 확인'(location), 아니면 '위치 확인 안 됨'(photo)으로 남기고 저장은 한다
        // (집에 가서 나중에 기록하는 사람도 있다). 위치 오차가 크면(실내·건물 사이 등) 가까워 보여도 믿지 않는다
        if (photos.length === 0) throw new HttpError(400, 'PHOTO_REQUIRED', '활동 기록에는 사진이 1장 이상 필요하다.');
        // 그날 그 나무에서 도착 확인을 해 두었으면 나중에 집에서 기록해도 현장 확인이다
        const nearTree = await isNearTree(db, body.treeId, body);
        const { rowCount: arrived } = await db.query(
          'SELECT 1 FROM tree_arrivals WHERE user_id = $1 AND tree_id = $2 AND arrival_date = $3',
          [userId, body.treeId, today],
        );
        const verification: Verification = nearTree || arrived ? 'location' : 'photo';

        const { rows } = await db.query<{ id: number }>(
          `INSERT INTO records (tree_id, user_id, type, activity_date, activity_kind, duration_min, memo, photo_url, verification)
           VALUES ($1, $2, 'activity', $3, $4, $5, $6, $7, $8) RETURNING id`,
          [body.treeId, userId, today, body.activityKinds.join(KIND_SEPARATOR), durationMin, body.memo, photos[0] ?? null, verification],
        );
        id = rows[0]!.id;
        for (const [i, s] of (body.sessions ?? []).entries()) {
          await db.query('INSERT INTO record_sessions (record_id, position, start_time, end_time) VALUES ($1, $2, $3, $4)', [
            id,
            i + 1,
            toHhmm(s.start),
            toHhmm(s.end),
          ]);
        }
        // 같은 트랜잭션: 스탬프를 세고 5·10회 배지를 준다(#15)
        reward = { thanks: THANKS_MESSAGE, ...(await awardStamps(db, userId)) };
      } else {
        const { rows: trees } = await db.query<{ agency: string }>('SELECT agency FROM trees WHERE id = $1', [body.treeId]);
        if (!trees[0]) throw notFound('나무를 찾을 수 없다.');

        const { rows } = await db.query<{ id: number }>(
          `INSERT INTO records (tree_id, user_id, type, memo, photo_url, location)
           VALUES ($1, $2, 'report', $3, $4,
                   CASE WHEN $5::float8 IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($6, $5), 4326)::geography END)
           RETURNING id`,
          [body.treeId, userId, body.memo, photos[0] ?? null, body.lat ?? null, body.lng ?? null],
        );
        id = rows[0]!.id;
        // 신뢰도: 신고할 때의 교육 이수 여부를 복사해 둔다(db/ERD.md)
        await db.query(
          `INSERT INTO reports (record_id, category, urgency, agency, is_trusted)
           SELECT $1, $2, $3, $4, education_completed_at IS NOT NULL FROM users WHERE id = $5`,
          [id, body.category, URGENCY_BY_CATEGORY[body.category], trees[0].agency, userId],
        );
      }

      for (const [i, url] of photos.entries()) {
        await db.query('INSERT INTO record_photos (record_id, url, position) VALUES ($1, $2, $3)', [id, url, i + 1]);
      }
      return { recordId: id, reward };
    });

    const { rows } = await getPool().query<RecordRow>(`${SELECT_MY_RECORD} AND r.id = $2`, [userId, recordId]);
    const view: RecordCreatedView = { ...toView(rows[0]!), reward };
    res.status(201).json(view);
  } catch (err) {
    await removeUploadedFiles(req);
    throw err;
  }
});

// 홈 화면의 "위치 확인" 버튼: 나무를 고르지 않고 지금 위치만 보낸다. 내가 오늘 돌볼 수 있는(승인·활동 기간 안) 나무 중
// 30m 안에 있는 나무를 서버가 찾아 모두 도착 확인으로 남긴다. 확인되지 않아도 오류가 아니라 결과(result)로 알려 준다:
// confirmed 확인됨 / far 가장 가까운 내 나무가 멀다 / blurry 위치 오차가 크다 / no_trees 오늘 돌볼 나무가 없다
const nearbyArrivalBody = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  accuracy: z.coerce.number().min(0).max(100_000),
});

recordsRouter.post('/arrivals/nearby', async (req, res) => {
  const { id: userId, role } = req.user!;
  if (role !== 'citizen') throw new HttpError(403, 'FORBIDDEN', '시민 계정만 위치를 확인할 수 있다.');
  const body = nearbyArrivalBody.parse(req.body);
  const today = seoulToday();
  const result = await withTransaction(async (db) => {
    const { rows: approved } = await db.query<{ id: string; name: string; distance: number; cleared: boolean }>(
      `SELECT t.id, ${treeNameSql('t')} AS name,
              ST_Distance(t.location, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography) AS distance,
              (u.education_completed_at IS NOT NULL OR a.education_waived) AS cleared
       FROM caregiver_applications a JOIN trees t ON t.id = a.tree_id JOIN users u ON u.id = a.user_id
       WHERE a.user_id = $1 AND a.status = 'approved' AND $4::date BETWEEN a.period_start AND a.period_end
       ORDER BY distance, t.id`,
      [userId, body.lat, body.lng, today],
    );
    // 오늘 돌볼 나무가 있는데 교육 때문에 하나도 기록할 수 없으면 알려 준다(#209). 일부만 막혔으면 기록할 수 있는 나무만 쓴다
    if (approved.length > 0 && !approved.some((t) => t.cleared)) throw new HttpError(403, 'EDUCATION_REQUIRED', EDUCATION_REQUIRED_MESSAGE);
    const mine = approved.filter((t) => t.cleared);
    const nearest = mine[0] ? { treeId: Number(mine[0].id), name: mine[0].name, distanceM: Math.round(mine[0].distance) } : null;
    if (!nearest) return { result: 'no_trees' as const, arrivals: [], nearest };
    if (body.accuracy > MAX_LOCATION_ACCURACY_M) return { result: 'blurry' as const, arrivals: [], nearest };
    const here = mine.filter((t) => t.distance <= LOCATION_CHECK_DISTANCE_M);
    if (here.length === 0) return { result: 'far' as const, arrivals: [], nearest };

    const arrivals = [];
    for (const t of here) {
      await db.query(
        `INSERT INTO tree_arrivals (user_id, tree_id, arrival_date) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [userId, t.id, today],
      );
      const { rows } = await db.query<{ arrived_at: Date }>(
        'SELECT arrived_at FROM tree_arrivals WHERE user_id = $1 AND tree_id = $2 AND arrival_date = $3',
        [userId, t.id, today],
      );
      arrivals.push({ treeId: Number(t.id), name: t.name, arrivedAt: rows[0]!.arrived_at.toISOString() });
    }
    return { result: 'confirmed' as const, arrivals, nearest };
  });
  res.json(result);
});

// 오늘(한국 시간) 내가 도착 확인한 나무들
recordsRouter.get('/arrivals/today', async (req, res) => {
  const today = seoulToday();
  const { rows } = await getPool().query<{ tree_id: string; arrived_at: Date }>(
    'SELECT tree_id, arrived_at FROM tree_arrivals WHERE user_id = $1 AND arrival_date = $2 ORDER BY arrived_at',
    [req.user!.id, today],
  );
  res.json({ date: today, arrivals: rows.map((r) => ({ treeId: Number(r.tree_id), arrivedAt: r.arrived_at.toISOString() })) });
});

// 내 기록: 고른 달(기본 이번 달, 한국 시간)의 활동 기록과 신고. 최신순
recordsRouter.get('/me', async (req, res) => {
  const month = monthQuery.parse(req.query).month ?? seoulToday().slice(0, 7);
  const { rows } = await getPool().query<RecordRow>(
    `SELECT * FROM (${SELECT_MY_RECORD}) x
     WHERE to_char(COALESCE(x.activity_date, (x.recorded_at AT TIME ZONE '${TIME_ZONE}')::date), 'YYYY-MM') = $2
     ORDER BY COALESCE(x.activity_date, (x.recorded_at AT TIME ZONE '${TIME_ZONE}')::date) DESC, x.recorded_at DESC, x.id DESC`,
    [req.user!.id, month],
  );
  res.json({ month, records: rows.map(toView) });
});

const recordIdParam = z.object({ id: z.coerce.number().int().positive() });

/** 내 기록 한 건. 없거나 남의 기록이면 undefined */
async function findMyRecord(db: Db, userId: number, id: number): Promise<RecordView | undefined> {
  const { rows } = await db.query<RecordRow>(`${SELECT_MY_RECORD} AND r.id = $2`, [userId, id]);
  return rows[0] && toView(rows[0]);
}

// 내 기록 한 건 (시민 웹 "내 신고" 경과 화면). 남의 기록은 404
recordsRouter.get('/:id', async (req, res) => {
  const { id } = recordIdParam.parse(req.params);
  const record = await findMyRecord(getPool(), req.user!.id, id);
  if (!record) throw notFound('기록을 찾을 수 없다.');
  res.json(record);
});

// 다시 알려요: 아직 조치되지 않은 내 신고를 구청 처리 큐에 한 번 더 알린다. REMIND_INTERVAL_DAYS 일에 한 번만 된다.
// 상태는 바꾸지 않고 reports.reminded_at 만 남긴다(구청 처리 큐에 "다시 접수됨"으로 보인다).
recordsRouter.post('/:id/remind', async (req, res) => {
  const { id } = recordIdParam.parse(req.params);
  const userId = req.user!.id;
  const db = getPool();
  const { rowCount } = await db.query(
    `UPDATE reports rp SET reminded_at = now()
     FROM records r
     WHERE rp.record_id = r.id AND r.id = $1 AND r.user_id = $2
       AND rp.status <> 'resolved'
       AND (rp.reminded_at IS NULL OR rp.reminded_at <= now() - make_interval(days => $3))`,
    [id, userId, REMIND_INTERVAL_DAYS],
  );
  const record = await findMyRecord(db, userId, id);
  if (!record?.report) throw notFound('신고를 찾을 수 없다.');
  if (!rowCount) {
    if (record.report.status === 'resolved') throw new HttpError(409, 'ALREADY_RESOLVED', '이미 조치 완료된 신고예요.');
    throw new HttpError(409, 'REMIND_TOO_SOON', `다시 알리기는 ${REMIND_INTERVAL_DAYS}일에 한 번만 할 수 있어요.`);
  }
  res.json(record);
});
