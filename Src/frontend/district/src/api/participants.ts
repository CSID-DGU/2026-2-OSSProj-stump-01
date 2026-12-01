// 돌보미·단체 목록 API. 형식은 Src/backend/openapi.yaml의 /admin/caregivers, /admin/organizations와 같다.
import { api } from './client';

export type CaregiverStatus = 'all' | 'active' | 'inactive';

export type Caregiver = {
  userId: number;
  nickname: string;
  realName: string | null;
  phone: string | null;
  educationCompleted: boolean;
  organizations: { id: number; name: string }[];
  trees: { id: number; name: string; code: string | null }[];
  monthActivity: { count: number; minutes: number; days: number };
  lastActivityDate: string | null;
  volunteerMinutesYear: number;
};

export type CaregiverList = {
  month: string;
  status: CaregiverStatus;
  counts: Record<CaregiverStatus, number>;
  items: Caregiver[];
  total: number;
  limit: number;
  offset: number;
};

export type Organization = {
  id: number;
  name: string;
  memberCount: number;
  caregiverCount: number;
  activeCount: number;
  monthActivity: { count: number; minutes: number; treeCount: number };
  sections: string[];
};

export function listCaregivers(opts: { month: string; status: CaregiverStatus; organizationId: number | null; limit: number; offset: number }) {
  return api<CaregiverList>('/admin/caregivers', { query: opts });
}

export function listOrganizations(month: string) {
  return api<{ month: string; organizations: Organization[] }>('/admin/organizations', { query: { month } });
}
