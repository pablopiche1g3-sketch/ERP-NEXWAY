import { supabase } from '@/supabase/client';

export const HR_VACATIONS_CONFIG_KEY = 'hr_vacation_requests';
export const HR_PERFORMANCE_CONFIG_KEY = 'hr_performance_reviews';
export const HR_TRAINING_CONFIG_KEY = 'hr_training_records';

export interface HrVacationRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  days: number;
  status: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  notes?: string;
  createdAt: string;
}

export interface HrPerformanceReview {
  id: string;
  employeeId: string;
  employeeName: string;
  period: string; // YYYY-MM o Trimestre
  scoreGoals: number; // 1-5
  scoreQuality: number; // 1-5
  scoreTeamwork: number; // 1-5
  averageScore: number;
  reviewerName: string;
  comments: string;
  createdAt: string;
}

export interface HrTrainingRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  courseTitle: string;
  provider: string;
  date: string;
  hours: number;
  status: 'PROGRAMADA' | 'EN_CURSO' | 'COMPLETADA';
  createdAt: string;
}

async function loadConfigList<T>(key: string): Promise<T[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', key)
      .maybeSingle();
    return Array.isArray(data?.value) ? (data.value as T[]) : [];
  } catch {
    return [];
  }
}

async function saveConfigList<T>(key: string, list: T[]): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('system_config')
    .upsert({ key, value: list.slice(0, 1000) }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export const loadHrVacations = () => loadConfigList<HrVacationRequest>(HR_VACATIONS_CONFIG_KEY);
export const saveHrVacations = (list: HrVacationRequest[]) => saveConfigList(HR_VACATIONS_CONFIG_KEY, list);

export const loadHrPerformanceReviews = () => loadConfigList<HrPerformanceReview>(HR_PERFORMANCE_CONFIG_KEY);
export const saveHrPerformanceReviews = (list: HrPerformanceReview[]) => saveConfigList(HR_PERFORMANCE_CONFIG_KEY, list);

export const loadHrTrainings = () => loadConfigList<HrTrainingRecord>(HR_TRAINING_CONFIG_KEY);
export const saveHrTrainings = (list: HrTrainingRecord[]) => saveConfigList(HR_TRAINING_CONFIG_KEY, list);
