import { supabase } from '@/supabase/client';

export const COST_CENTERS_CONFIG_KEY = 'accounting_cost_centers';

export interface CostCenterRecord {
  id: string;
  code: string;
  name: string;
  department: string;
  active: boolean;
}

export const DEFAULT_COST_CENTERS: CostCenterRecord[] = [
  { id: 'cc-ventas', code: 'CC-01', name: 'Sala de Ventas y Atención', department: 'Comercial', active: true },
  { id: 'cc-bodega', code: 'CC-02', name: 'Bodega y Logística', department: 'Operaciones', active: true },
  { id: 'cc-admin', code: 'CC-03', name: 'Administración y Gerencia', department: 'Administración', active: true },
  { id: 'cc-produccion', code: 'CC-04', name: 'Producción y Envasado', department: 'Producción', active: true },
  { id: 'cc-reparto', code: 'CC-05', name: 'Reparto y Flota', department: 'Distribución', active: true },
];

export async function loadCostCenters(): Promise<CostCenterRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', COST_CENTERS_CONFIG_KEY)
      .maybeSingle();
    if (Array.isArray(data?.value) && data.value.length > 0) {
      return data.value as CostCenterRecord[];
    }
  } catch {
    // fallback
  }
  return DEFAULT_COST_CENTERS;
}

export async function saveCostCenters(list: CostCenterRecord[]): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: COST_CENTERS_CONFIG_KEY, value: list }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
