export type BreakType = 'SHORT' | 'MEAL';
export type ShiftPhase = 'PRE_SHIFT' | 'ON_SHIFT' | 'POST_SHIFT';
export type PlanSource = 'EXCEL' | 'MANAGER' | 'EMPLOYEE' | 'COMPANY_DEFAULT' | 'SYSTEM_DEFAULT';
export type TeamMemberStatus = 'OVERTIME' | 'ON_BREAK' | 'WORKING' | 'NOT_STARTED' | 'OFF_SHIFT';

export interface BreakPlan {
  schedule_id: number | null;
  work_date: string;
  start_time: string;
  end_time: string;
  shift_start_at: string;
  shift_end_at: string;
  short_break_quota: number;
  short_break_minutes: number;
  meal_break_minutes: number;
  planned_breaks: (string | null)[];
  planned_meal: string | null;
  source: PlanSource;
  is_locked: boolean;
  can_edit: boolean;
}

export interface BreakUsage {
  short_used: number;
  short_remaining: number;
  meal_used: boolean;
  breaks_taken: number;
  total_break_seconds: number;
  allowed_break_seconds: number;
  total_overtime_seconds: number;
  overtime_count: number;
  compliance_rate: number;
}

export interface BreakSessionItem {
  id: number;
  work_date: string;
  break_type: BreakType;
  sequence_no: number;
  title: string;
  planned_time: string | null;
  deviation_minutes: number | null;
  allowed_seconds: number;
  started_at: string;
  expected_end_at: string;
  ended_at: string | null;
  elapsed_seconds: number;
  remaining_seconds: number;
  overtime_seconds: number;
  status: 'ACTIVE' | 'COMPLETED';
  is_overtime: boolean;
}

export interface PlannedMoment {
  break_type?: BreakType;
  sequence_no?: number;
  time: string;
  at: string;
}

export interface MyBreakState {
  server_time: string;
  employee: {
    id: number;
    full_name: string;
    position: string;
    team_name: string | null;
  };
  work_date: string;
  phase: ShiftPhase;
  plan: BreakPlan;
  usage: BreakUsage;
  active_break: BreakSessionItem | null;
  next_planned_break: PlannedMoment | null;
  planned_meal: PlannedMoment | null;
  sessions: BreakSessionItem[];
}

export interface BreakPlanUpdate {
  short_break_quota: number;
  planned_breaks: (string | null)[];
  planned_meal: string | null;
  start_time?: string | null;
  end_time?: string | null;
}

export interface BreakHistoryDay {
  work_date: string;
  breaks_taken: number;
  total_break_seconds: number;
  total_overtime_seconds: number;
  overtime_count: number;
  compliance_rate: number;
}

export interface TeamBreakMember {
  employee_id: number;
  full_name: string;
  employee_number: string;
  position: string;
  team_name: string;
  status: TeamMemberStatus;
  plan: BreakPlan;
  usage: BreakUsage;
  active_break: BreakSessionItem | null;
  next_planned_break: PlannedMoment | null;
}

export interface TeamBreakOverview {
  server_time: string;
  work_date: string;
  summary: {
    total_employees: number;
    on_break: number;
    in_overtime: number;
    working: number;
    breaks_taken: number;
    total_overtime_seconds: number;
    compliance_rate: number;
    excel_plans: number;
  };
  employees: TeamBreakMember[];
}

export interface ShiftImportResult {
  status: 'success' | 'warning';
  processed: number;
  created: number;
  updated: number;
  skipped: number;
  dates: string[];
  issues: { row: number; identifier: string; reason: string }[];
  message: string;
}

export const PLAN_SOURCE_LABELS: Record<PlanSource, string> = {
  EXCEL: 'Günlük Excel planı',
  MANAGER: 'Yönetici ataması',
  EMPLOYEE: 'Kişisel plan',
  COMPANY_DEFAULT: 'Şirket varsayılanı',
  SYSTEM_DEFAULT: 'Sistem varsayılanı'
};
