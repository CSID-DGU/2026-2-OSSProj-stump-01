// 돌보미·단체 목록 (구청)
// 그 달에 담당자 관리청 나무를 돌보는 시민(돌보미)과, 그런 회원이 있는 단체를 본다.
// - 돌보미: 실명·연락처·소속 단체·돌보는 나무·그 달 활동·마지막 활동일·올해 인정 봉사시간·교육 이수.
//   실명·연락처는 개인정보라 구청 담당자만 본다(CLAUDE.md 절대 규칙). 신청서에 이미 있는 정보다.
// - 돌보미 기준은 관리 사각지대(#22)와 같다: 그 달에 활동 기간이 걸친 승인(또는 기간이 끝나 종료된) 신청서
// - 단체: 회원 수, 이 관리청 돌보미인 회원 수, 그 달 활동한 회원 수, 활동 합계, 관심 구간
// 집계 쿼리는 load*()에 모아 라우터와 분리한다(CLAUDE.md).
import { Router } from 'express';
import { z } from 'zod';
import { officerOf } from '../common/auth.js';
import { activeCaregiverSql } from '../common/care-gaps.js';
import { getPool, type Db } from '../common/db.js';
import { treeNameSql } from '../common/tree-name.js';
import { currentMonth } from './dashboard.js';
import { findOrganization, memberOfSql, organizationIdQuery } from './organization-filter.js';

// ── 기준값 ──
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const CAREGIVER_STATUSES = ['all', 'active', 'inactive'] as const; // 전체 / 그 달 활동 / 그 달 활동 끊김
type CaregiverStatus = (typeof CAREGIVER_STATUSES)[number];

// ── 요청 형식 ──
const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM 형식')
  .optional();
const caregiversQuery = z.object({
  month,
  status: z.enum(CAREGIVER_STATUSES).default('all'),
  organizationId: organizationIdQuery,
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  offset: z.coerce.number().int().min(0).default(0),
});
const organizationsQuery = z.object({ month });

// ── 응답 형식 ──
export type CaregiverView = {
  userId: number;
  nickname: string;
  realName: string | null;
  phone: string | null;
  educationCompleted: boolean;
  organizations: { id: number; name: string }[];
  trees: { id: number; name: string; code: string | null }[]; // 그 달 이 관리청에서 돌보는 나무
  monthActivity: { count: number; minutes: number; days: number }; // 그 달 활동
  lastActivityDate: string | null; // 그 달 말까지의 마지막 활동일
  volunteerMinutesYear: number; // 그 해 이 관리청에서 인정받은 봉사시간
};

export type CaregiverList = {
  month: string;
  status: CaregiverStatus;
  counts: { all: number; active: number; inactive: number }; // 탭에 보일 수(단체 필터 반영)
  items: CaregiverView[];
  total: number;
  limit: number;
  offset: number;
};

export type OrganizationView = {
  id: number;
  name: string;
  memberCount: number; // 단체 전체 회원
  caregiverCount: number; // 그중 그 달 이 관리청 돌보미
  activeCount: number; // 그중 그 달 활동한 사람
  monthActivity: { count: number; minutes: number; treeCount: number };
  sections: string[]; // 관심 구간(길 이름)
};

/** 그 달 이 관리청 돌보미와 그 달 활동 합계. $1 관리청, $2 달 첫날, $3 단체(없으면 null) */
function caregiverBaseSql(): string {
  const ms = '$2::date';
  return `
    WITH cared AS (
      SELECT a.user_id, a.tree_id
      FROM caregiver_applications a JOIN trees t ON t.id = a.tree_id
      WHERE t.agency = $1 AND ${activeCaregiverSql('a', ms)} AND ${memberOfSql('a.user_id', '$3')}
      GROUP BY a.user_id, a.tree_id
    ),
    people AS (
      SELECT c.user_id,
             (SELECT count(*) FROM records r JOIN cared x ON x.user_id = r.user_id AND x.tree_id = r.tree_id
               WHERE r.user_id = c.user_id AND r.type = 'activity'
                 AND r.activity_date >= ${ms} AND r.activity_date < ${ms} + interval '1 month')::int AS cnt
      FROM (SELECT DISTINCT user_id FROM cared) c
    )`;
}

export async function loadCaregivers(
  db: Db,
  opts: { agency: string; month: string; status: CaregiverStatus; organizationId?: number | null; limit: number; offset: number },
): Promise<CaregiverList> {
  const params = [opts.agency, `${opts.month}-01`, opts.organizationId ?? null];
  const ms = '$2::date';
  const where = opts.status === 'active' ? 'p.cnt > 0' : opts.status === 'inactive' ? 'p.cnt = 0' : 'true';
  // 이달 활동: 많이 한 순 / 끊김: 오래 끊긴 순(활동한 적 없으면 먼저) / 전체: 별명 순
  const order =
    opts.status === 'active'
      ? 'month_minutes DESC, u.nickname, u.id'
      : opts.status === 'inactive'
        ? 'last_activity_date ASC NULLS FIRST, u.nickname, u.id'
        : 'u.nickname, u.id';

  const counts = db.query<{ all: number; active: number; inactive: number }>(
    `${caregiverBaseSql()}
     SELECT count(*)::int AS "all", count(*) FILTER (WHERE cnt > 0)::int AS active, count(*) FILTER (WHERE cnt = 0)::int AS inactive
     FROM people`,
    params,
  );

  const rows = db.query<{
    user_id: number;
    nickname: string;
    real_name: string | null;
    phone: string | null;
    education_completed: boolean;
    organizations: { id: number; name: string }[];
    trees: { id: number; name: string; code: string | null }[];
    month_count: number;
    month_minutes: number;
    month_days: number;
    last_activity_date: string | null;
    volunteer_minutes_year: number;
  }>(
    `${caregiverBaseSql()}
     SELECT u.id AS user_id, u.nickname, u.real_name, u.phone, u.education_completed_at IS NOT NULL AS education_completed,
            COALESCE((SELECT json_agg(json_build_object('id', o.id, 'name', o.name) ORDER BY o.name)
                      FROM organization_members om JOIN organizations o ON o.id = om.organization_id
                      WHERE om.user_id = u.id), '[]') AS organizations,
            (SELECT json_agg(json_build_object('id', t.id, 'name', ${treeNameSql('t')}, 'code', t.code) ORDER BY t.id)
             FROM cared c JOIN trees t ON t.id = c.tree_id WHERE c.user_id = u.id) AS trees,
            p.cnt AS month_count,
            (SELECT COALESCE(sum(r.duration_min), 0)::int FROM records r JOIN cared x ON x.user_id = r.user_id AND x.tree_id = r.tree_id
              WHERE r.user_id = u.id AND r.type = 'activity' AND r.activity_date >= ${ms} AND r.activity_date < ${ms} + interval '1 month') AS month_minutes,
            (SELECT count(DISTINCT r.activity_date)::int FROM records r JOIN cared x ON x.user_id = r.user_id AND x.tree_id = r.tree_id
              WHERE r.user_id = u.id AND r.type = 'activity' AND r.activity_date >= ${ms} AND r.activity_date < ${ms} + interval '1 month') AS month_days,
            (SELECT to_char(max(r.activity_date), 'YYYY-MM-DD') FROM records r JOIN trees t ON t.id = r.tree_id
              WHERE r.user_id = u.id AND r.type = 'activity' AND t.agency = $1 AND r.activity_date < ${ms} + interval '1 month') AS last_activity_date,
            (SELECT COALESCE(sum(v.minutes), 0)::int FROM volunteer_hours v JOIN monthly_reports m ON m.id = v.monthly_report_id
              WHERE v.user_id = u.id AND m.agency = $1
                AND v.recorded_at >= (date_trunc('year', ${ms})::timestamp AT TIME ZONE 'Asia/Seoul')
                AND v.recorded_at < ((date_trunc('year', ${ms}) + interval '1 year')::timestamp AT TIME ZONE 'Asia/Seoul')) AS volunteer_minutes_year
     FROM people p JOIN users u ON u.id = p.user_id
     WHERE ${where}
     ORDER BY ${order}
     LIMIT $4 OFFSET $5`,
    [...params, opts.limit, opts.offset],
  );

  const [c, r] = await Promise.all([counts, rows]);
  const tabCounts = c.rows[0]!;
  return {
    month: opts.month,
    status: opts.status,
    counts: tabCounts,
    items: r.rows.map((x) => ({
      userId: x.user_id,
      nickname: x.nickname,
      realName: x.real_name,
      phone: x.phone,
      educationCompleted: x.education_completed,
      organizations: x.organizations,
      trees: x.trees ?? [],
      monthActivity: { count: x.month_count, minutes: x.month_minutes, days: x.month_days },
      lastActivityDate: x.last_activity_date,
      volunteerMinutesYear: x.volunteer_minutes_year,
    })),
    total: tabCounts[opts.status],
    limit: opts.limit,
    offset: opts.offset,
  };
}

/** 그 달 이 관리청 나무를 돌보는 회원이 있는 단체 (활동한 회원이 많은 순) */
export async function loadOrganizations(db: Db, opts: { agency: string; month: string }): Promise<OrganizationView[]> {
  const ms = '$2::date';
  const { rows } = await db.query<{
    id: number;
    name: string;
    member_count: number;
    caregiver_count: number;
    active_count: number;
    activity_count: number;
    minutes: number;
    tree_count: number;
    sections: string[] | null;
  }>(
    `WITH cared AS (
       SELECT a.user_id, a.tree_id
       FROM caregiver_applications a JOIN trees t ON t.id = a.tree_id
       WHERE t.agency = $1 AND ${activeCaregiverSql('a', ms)}
       GROUP BY a.user_id, a.tree_id
     ),
     acts AS (
       SELECT r.user_id, r.tree_id, r.duration_min
       FROM records r JOIN cared c ON c.user_id = r.user_id AND c.tree_id = r.tree_id
       WHERE r.type = 'activity' AND r.activity_date >= ${ms} AND r.activity_date < ${ms} + interval '1 month'
     )
     SELECT o.id, o.name,
            (SELECT count(*)::int FROM organization_members m WHERE m.organization_id = o.id) AS member_count,
            (SELECT count(DISTINCT c.user_id)::int FROM cared c JOIN organization_members m ON m.user_id = c.user_id AND m.organization_id = o.id) AS caregiver_count,
            (SELECT count(DISTINCT x.user_id)::int FROM acts x JOIN organization_members m ON m.user_id = x.user_id AND m.organization_id = o.id) AS active_count,
            (SELECT count(*)::int FROM acts x JOIN organization_members m ON m.user_id = x.user_id AND m.organization_id = o.id) AS activity_count,
            (SELECT COALESCE(sum(x.duration_min), 0)::int FROM acts x JOIN organization_members m ON m.user_id = x.user_id AND m.organization_id = o.id) AS minutes,
            (SELECT count(DISTINCT x.tree_id)::int FROM acts x JOIN organization_members m ON m.user_id = x.user_id AND m.organization_id = o.id) AS tree_count,
            (SELECT array_agg(s.place ORDER BY s.place) FROM organization_sections s WHERE s.organization_id = o.id) AS sections
     FROM organizations o
     WHERE EXISTS (SELECT 1 FROM cared c JOIN organization_members m ON m.user_id = c.user_id WHERE m.organization_id = o.id)
     ORDER BY active_count DESC, minutes DESC, o.name, o.id`,
    [opts.agency, `${opts.month}-01`],
  );
  return rows.map((o) => ({
    id: o.id,
    name: o.name,
    memberCount: o.member_count,
    caregiverCount: o.caregiver_count,
    activeCount: o.active_count,
    monthActivity: { count: o.activity_count, minutes: o.minutes, treeCount: o.tree_count },
    sections: o.sections ?? [],
  }));
}

// ── 라우터 (/admin/caregivers, /admin/organizations) ──
export const caregiversRouter = Router();
caregiversRouter.get('/', async (req, res) => {
  const { agency } = officerOf(req);
  const q = caregiversQuery.parse(req.query);
  const pool = getPool();
  await findOrganization(pool, q.organizationId); // 없는 단체면 404
  res.json(await loadCaregivers(pool, { agency, month: q.month ?? currentMonth(), status: q.status, organizationId: q.organizationId, limit: q.limit, offset: q.offset }));
});

export const organizationsRouter = Router();
organizationsRouter.get('/', async (req, res) => {
  const { agency } = officerOf(req);
  const q = organizationsQuery.parse(req.query);
  const m = q.month ?? currentMonth();
  res.json({ month: m, organizations: await loadOrganizations(getPool(), { agency, month: m }) });
});
