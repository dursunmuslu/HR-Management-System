export type FocusArea = 'ANKET' | 'PUANTAJ' | 'MOLA' | 'QUIZ';
export type Severity = 'HIGH' | 'MEDIUM' | 'LOW';
export type NoteCategory = 'PERFORMANS' | 'MOLA' | 'PUANTAJ' | 'QUIZ' | 'GENEL' | 'TAKDIR';
export type NotePriority = 'LOW' | 'NORMAL' | 'HIGH';

export interface FocusItem {
  area: FocusArea;
  title: string;
  period: string;
  target: number;
  actual: number;
  gap: number;
  unit: string;
  severity?: Severity;
  detail: string;
}

export interface EmployeeNoteItem {
  id: number;
  employee_id: number;
  author_user_id: number | null;
  author_name: string;
  author_role: string;
  category: NoteCategory;
  priority: NotePriority;
  related_metric: string | null;
  content: string;
  is_acknowledged: boolean;
  acknowledged_at: string | null;
  employee_reply: string | null;
  created_at: string | null;
}

export interface PerformanceKpis {
  below_target_count: number;
  high_severity_count: number;
  survey_on_target_rate: number | null;
  missing_minutes_30d: number;
  break_overtime_minutes_30d: number;
  break_compliance_rate: number;
  unacknowledged_notes: number;
  total_notes: number;
}

export interface EmployeeSummary {
  id: number;
  full_name: string;
  position: string;
  department: string;
  team_name: string;
  employee_number: string;
}

export interface PerformanceInsights {
  employee: EmployeeSummary;
  kpis: PerformanceKpis;
  focus_areas: FocusItem[];
  strengths: FocusItem[];
  survey_trend: { period: string; avg_actual: number; avg_target: number }[];
  notes: EmployeeNoteItem[];
}

export interface TeamPerformanceRow extends EmployeeSummary {
  kpis: PerformanceKpis;
  top_focus: FocusItem[];
  last_note_at: string | null;
}

export interface TeamPerformanceOverview {
  summary: {
    employees: number;
    employees_below_target: number;
    high_severity_items: number;
    notes_awaiting_ack: number;
    without_feedback: number;
  };
  employees: TeamPerformanceRow[];
}

export interface NoteCreatePayload {
  category: NoteCategory;
  priority: NotePriority;
  related_metric: string | null;
  content: string;
}

export const AREA_LABELS: Record<FocusArea, string> = {
  ANKET: 'Anket / KPI',
  PUANTAJ: 'Puantaj',
  MOLA: 'Mola Disiplini',
  QUIZ: 'Değerlendirme'
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  HIGH: 'Kritik',
  MEDIUM: 'Orta',
  LOW: 'Düşük'
};

export const CATEGORY_LABELS: Record<NoteCategory, string> = {
  PERFORMANS: 'Performans',
  MOLA: 'Mola',
  PUANTAJ: 'Puantaj',
  QUIZ: 'Değerlendirme',
  GENEL: 'Genel',
  TAKDIR: 'Takdir'
};

export const PRIORITY_LABELS: Record<NotePriority, string> = {
  LOW: 'Bilgi',
  NORMAL: 'Normal',
  HIGH: 'Öncelikli'
};

export const ROLE_LABELS: Record<string, string> = {
  YONETICI: 'Şirket Yöneticisi',
  TAKIM_LIDERI: 'Takım Lideri',
  PERSONEL: 'Personel'
};
