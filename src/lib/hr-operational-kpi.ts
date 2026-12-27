import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import type { HrEmployeeRecord } from '@/lib/hr-sv-2026';

export const HR_OPERATIONAL_KPI_CONFIG_KEY = 'hr_operational_kpi_config';
export const HR_WORKPLACE_INSPECTIONS_KEY = 'hr_workplace_inspections';

export type HrOperationalRoleProfile = 'BODEGA' | 'CAJA_VENTAS' | 'MOTORISTA' | 'ADMIN';
export type InspectionRating = 'CUMPLE' | 'PARCIAL' | 'NO_CUMPLE';

export interface InspectionCriterionTemplate {
  id: string;
  label: string;
}

export interface HrOperationalKpiConfig {
  /** Minutos máximos esperados desde solicitud hasta despacho en bodega */
  warehouseDispatchSlaMinutes: number;
  /** Cantidad mensual de referencia de despachos para escala 5/5 en bodega */
  warehouseMonthlyTargetDispatches: number;
  /** Cantidad mensual de referencia de ventas/facturas para escala de volumen */
  salesMonthlyTargetDocs: number;
  /** Minutos máximos esperados por entrega/diligencia de motorista */
  driverDeliverySlaMinutes: number;
  /** Peso porcentual de indicadores automáticos del ERP (0-100, por defecto 70) */
  autoKpiWeightPct: number;
  /** Criterios configurables de orden, limpieza y mantenimiento por puesto */
  checklists: Record<HrOperationalRoleProfile, InspectionCriterionTemplate[]>;
}

export interface HrWorkplaceInspectionItem {
  criterionId: string;
  label: string;
  rating: InspectionRating;
}

export interface HrWorkplaceInspectionRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  roleProfile: HrOperationalRoleProfile;
  period: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  items: HrWorkplaceInspectionItem[];
  scoreOutOf5: number; // 1.0 - 5.0
  compliancePct: number; // 0 - 100
  inspectorName: string;
  notes: string;
  createdAt: string;
}

export interface EmployeeOperationalKpiSummary {
  employeeId: string;
  employeeName: string;
  position: string;
  branchName: string;
  roleProfile: HrOperationalRoleProfile;
  roleProfileLabel: string;
  period: string;
  // Métricas reales de Bodega
  dispatchesCount: number;
  dispatchedUnits: number;
  avgDispatchMinutes: number | null;
  dispatchWithinSlaPct: number | null;
  physicalCountsCount: number;
  physicalCountAccuracyPct: number | null;
  // Métricas reales de Caja / Ventas
  salesCount: number;
  salesTotalAmount: number;
  voidedSalesCount: number;
  validInvoiceRatePct: number | null;
  quotationsCount: number;
  cashClosingsCount: number;
  exactCashClosingsCount: number;
  cashAccuracyPct: number | null;
  // Métricas reales de Motorista / Reparto
  deliveriesCompletedCount: number;
  avgDeliveryMinutes: number | null;
  deliveryWithinSlaPct: number | null;
  // Métricas reales Administrativas / Compras
  purchasesProcessedCount: number;
  crmTasksCompletedCount: number;
  // Inspecciones de orden y mantenimiento del puesto
  inspectionsCount: number;
  inspectionAvgScore: number | null; // 1.0 - 5.0
  inspectionCompliancePct: number | null;
  lastInspectionDate: string | null;
  // Puntajes objetivos sugeridos (1.0 - 5.0)
  hasAutomaticData: boolean;
  suggestedGoalsScore: number; // Eficiencia / volumen / tiempos
  suggestedQualityScore: number; // Precisión / SLA / cero errores
  suggestedWorkplaceScore: number; // Orden y mantenimiento del puesto
  suggestedOverallScore: number; // Ponderado (70% automático / 30% puesto)
  highlights: string[];
}

export const ROLE_PROFILE_META: Record<
  HrOperationalRoleProfile,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  BODEGA: {
    label: 'Bodega y Logística',
    shortLabel: 'Bodega',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  CAJA_VENTAS: {
    label: 'Caja y Ventas',
    shortLabel: 'Caja / Ventas',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  MOTORISTA: {
    label: 'Reparto y Rutas',
    shortLabel: 'Motorista',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  },
  ADMIN: {
    label: 'Administración y Compras',
    shortLabel: 'Administrativo',
    badgeClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  },
};

export const DEFAULT_HR_OPERATIONAL_KPI_CONFIG: HrOperationalKpiConfig = {
  warehouseDispatchSlaMinutes: 15,
  warehouseMonthlyTargetDispatches: 20,
  salesMonthlyTargetDocs: 40,
  driverDeliverySlaMinutes: 45,
  autoKpiWeightPct: 70,
  checklists: {
    BODEGA: [
      { id: 'bod-1', label: 'Pasillos y zonas de despacho despejados y seguros' },
      { id: 'bod-2', label: 'Estanterías ordenadas y mercadería correctamente rotulada' },
      { id: 'bod-3', label: 'Limpieza general del área de bodega y recepción' },
      { id: 'bod-4', label: 'Control ordenado de devoluciones, mermas y cajas abiertas' },
      { id: 'bod-5', label: 'Cuidado de herramientas, tarimas y equipo de despacho' },
    ],
    CAJA_VENTAS: [
      { id: 'caj-1', label: 'Mostrador, caja y punto de venta limpios y ordenados' },
      { id: 'caj-2', label: 'Exhibición y productos de sala abastecidos y con precio visible' },
      { id: 'caj-3', label: 'Resguardo ordenado de comprobantes, vouchers y fondo base' },
      { id: 'caj-4', label: 'Presentación personal y atención ágil al cliente' },
      { id: 'caj-5', label: 'Cierre de estación y respaldo ordenado al finalizar turno' },
    ],
    MOTORISTA: [
      { id: 'mot-1', label: 'Unidad limpia y en buen estado básico (llantas, luces, frenos)' },
      { id: 'mot-2', label: 'Uso correcto de equipo de seguridad y resguardo de carga' },
      { id: 'mot-3', label: 'Entrega ordenada de facturas firmadas, Quedan y cobros' },
      { id: 'mot-4', label: 'Puntualidad en salida y actualización de estados de ruta' },
    ],
    ADMIN: [
      { id: 'adm-1', label: 'Estación de trabajo y archivo documental al día y ordenados' },
      { id: 'adm-2', label: 'Seguimiento oportuno a pendientes, correos y proveedores' },
      { id: 'adm-3', label: 'Cumplimiento de cierres, reportes y controles del período' },
      { id: 'adm-4', label: 'Cuidado del equipo de oficina y confidencialidad de datos' },
    ],
  },
};

function normalizeText(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 3;
  return Number(Math.min(5, Math.max(1, value)).toFixed(2));
}

export function detectOperationalRoleProfile(emp: HrEmployeeRecord): HrOperationalRoleProfile {
  const haystack = normalizeText(`${emp.position || ''} ${emp.department || ''}`);
  if (/(bodeg|almacen|logistic|despach|inventar|picker|auxiliar de bodega)/.test(haystack)) {
    return 'BODEGA';
  }
  if (/(motorist|repart|chofer|conduct|mensajer|ruta|delivery|piloto)/.test(haystack)) {
    return 'MOTORISTA';
  }
  if (/(cajer|vended|venta|sala|mostrador|tienda|asesor|comercial|factur|pos)/.test(haystack)) {
    return 'CAJA_VENTAS';
  }
  return 'ADMIN';
}

function employeeMatchesActor(emp: HrEmployeeRecord, rawActor: unknown): boolean {
  const actor = normalizeText(rawActor);
  if (!actor || actor === 'bodega' || actor === 'bodeguero' || actor === 'operador' || actor === 'sistema') {
    return false;
  }

  const empEmail = normalizeText(emp.email);
  const empName = normalizeText(emp.fullName);
  const empId = normalizeText(emp.id);
  const linkedId = normalizeText(emp.linkedUserId);

  if (empEmail && (actor === empEmail || actor.includes(empEmail))) return true;
  if (empId && actor === empId) return true;
  if (linkedId && actor === linkedId) return true;
  if (empName && (actor === empName || actor.includes(empName) || empName.includes(actor))) {
    // Evitar coincidencias accidentales con textos demasiado cortos (< 3 letras)
    if (actor.length >= 3) return true;
  }

  if (empEmail && empEmail.includes('@')) {
    const localPart = empEmail.split('@')[0];
    if (localPart.length >= 3 && (actor === localPart || actor.startsWith(`${localPart}@`))) {
      return true;
    }
  }

  return false;
}

export function calculateInspectionScore(items: HrWorkplaceInspectionItem[]): {
  scoreOutOf5: number;
  compliancePct: number;
} {
  if (!items || items.length === 0) {
    return { scoreOutOf5: 3, compliancePct: 0 };
  }
  const points = items.reduce((acc, it) => {
    if (it.rating === 'CUMPLE') return acc + 1;
    if (it.rating === 'PARCIAL') return acc + 0.5;
    return acc;
  }, 0);
  const ratio = points / items.length;
  const compliancePct = Number((ratio * 100).toFixed(1));
  const scoreOutOf5 = clampScore(1 + ratio * 4);
  return { scoreOutOf5, compliancePct };
}

export async function loadHrOperationalKpiConfig(): Promise<HrOperationalKpiConfig> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', HR_OPERATIONAL_KPI_CONFIG_KEY)
      .maybeSingle();

    if (data?.value && typeof data.value === 'object') {
      const raw = data.value as Partial<HrOperationalKpiConfig>;
      return {
        warehouseDispatchSlaMinutes: Math.max(
          1,
          Number(raw.warehouseDispatchSlaMinutes) || DEFAULT_HR_OPERATIONAL_KPI_CONFIG.warehouseDispatchSlaMinutes
        ),
        warehouseMonthlyTargetDispatches: Math.max(
          1,
          Number(raw.warehouseMonthlyTargetDispatches) ||
            DEFAULT_HR_OPERATIONAL_KPI_CONFIG.warehouseMonthlyTargetDispatches
        ),
        salesMonthlyTargetDocs: Math.max(
          1,
          Number(raw.salesMonthlyTargetDocs) || DEFAULT_HR_OPERATIONAL_KPI_CONFIG.salesMonthlyTargetDocs
        ),
        driverDeliverySlaMinutes: Math.max(
          5,
          Number(raw.driverDeliverySlaMinutes) || DEFAULT_HR_OPERATIONAL_KPI_CONFIG.driverDeliverySlaMinutes
        ),
        autoKpiWeightPct: Math.min(
          100,
          Math.max(0, Number(raw.autoKpiWeightPct ?? DEFAULT_HR_OPERATIONAL_KPI_CONFIG.autoKpiWeightPct))
        ),
        checklists: {
          BODEGA:
            Array.isArray(raw.checklists?.BODEGA) && raw.checklists.BODEGA.length > 0
              ? raw.checklists.BODEGA
              : DEFAULT_HR_OPERATIONAL_KPI_CONFIG.checklists.BODEGA,
          CAJA_VENTAS:
            Array.isArray(raw.checklists?.CAJA_VENTAS) && raw.checklists.CAJA_VENTAS.length > 0
              ? raw.checklists.CAJA_VENTAS
              : DEFAULT_HR_OPERATIONAL_KPI_CONFIG.checklists.CAJA_VENTAS,
          MOTORISTA:
            Array.isArray(raw.checklists?.MOTORISTA) && raw.checklists.MOTORISTA.length > 0
              ? raw.checklists.MOTORISTA
              : DEFAULT_HR_OPERATIONAL_KPI_CONFIG.checklists.MOTORISTA,
          ADMIN:
            Array.isArray(raw.checklists?.ADMIN) && raw.checklists.ADMIN.length > 0
              ? raw.checklists.ADMIN
              : DEFAULT_HR_OPERATIONAL_KPI_CONFIG.checklists.ADMIN,
        },
      };
    }
  } catch {
    // Fallback defaults
  }
  return DEFAULT_HR_OPERATIONAL_KPI_CONFIG;
}

export async function saveHrOperationalKpiConfig(
  config: HrOperationalKpiConfig
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: HR_OPERATIONAL_KPI_CONFIG_KEY, value: config }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function loadHrWorkplaceInspections(): Promise<HrWorkplaceInspectionRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', HR_WORKPLACE_INSPECTIONS_KEY)
      .maybeSingle();
    return Array.isArray(data?.value) ? (data.value as HrWorkplaceInspectionRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveHrWorkplaceInspections(
  list: HrWorkplaceInspectionRecord[]
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: HR_WORKPLACE_INSPECTIONS_KEY, value: list.slice(0, 1500) }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

function getPeriodRange(periodYYYYMM: string): { startIso: string; endIso: string; prefix: string } {
  const valid = /^\d{4}-\d{2}$/.test(periodYYYYMM)
    ? periodYYYYMM
    : new Date().toISOString().slice(0, 7);
  const [yStr, mStr] = valid.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const start = new Date(Date.UTC(year, monthIdx, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthIdx + 1, 1, 0, 0, 0));
  return { startIso: start.toISOString(), endIso: end.toISOString(), prefix: valid };
}

function isInPeriod(rawDate: unknown, prefix: string): boolean {
  const s = String(rawDate || '');
  return s.startsWith(prefix);
}

/**
 * Calcula métricas reales de operación por colaborador directamente desde las tablas del ERP
 * (traslados de bodega, ventas POS, cierres de caja, cotizaciones, rutas de motoristas,
 * conteos físicos, compras y tareas CRM) + inspecciones de orden/mantenimiento del puesto.
 */
export async function computeEmployeeOperationalKpis(params: {
  employees: HrEmployeeRecord[];
  period: string;
  config: HrOperationalKpiConfig;
  inspections: HrWorkplaceInspectionRecord[];
}): Promise<EmployeeOperationalKpiSummary[]> {
  const { employees, period, config, inspections } = params;
  const activeEmployees = employees.filter((e) => e.status === 'ACTIVO');
  const { prefix } = getPeriodRange(period);

  const safeFetch = async <T,>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      return fallback;
    }
  };

  const [
    transfersRaw,
    salesRaw,
    closingsRaw,
    quotationsRaw,
    purchasesRaw,
    crmTasksRaw,
    configKeysRes,
  ] = await Promise.all([
    safeFetch(
      () =>
        fetchAllSupabaseRows<any>(
          'traslados_circuito',
          'id, estado, solicitado_por, despachado_por, recibido_por, total_items, created_at, despachado_at, recibido_at',
          { orderBy: 'created_at', ascending: false, maxPages: 10 }
        ),
      []
    ),
    safeFetch(
      () =>
        fetchAllSupabaseRows<any>(
          'sales',
          'id, total, status, seller_email, created_at',
          { orderBy: 'created_at', ascending: false, maxPages: 15 }
        ),
      []
    ),
    safeFetch(
      () =>
        fetchAllSupabaseRows<any>(
          'daily_closings',
          'id, date, difference, closed_by, created_at',
          { orderBy: 'date', ascending: false, maxPages: 5 }
        ),
      []
    ),
    safeFetch(
      () =>
        fetchAllSupabaseRows<any>(
          'quotations',
          'id, vendedor_nombre, status, created_at',
          { orderBy: 'created_at', ascending: false, maxPages: 10 }
        ),
      []
    ),
    safeFetch(
      () =>
        fetchAllSupabaseRows<any>(
          'purchases',
          'id, created_by, status, created_at, date',
          { orderBy: 'created_at', ascending: false, maxPages: 10 }
        ),
      []
    ),
    safeFetch(
      () =>
        fetchAllSupabaseRows<any>(
          'crm_tasks',
          'id, status, assigned_to, created_by, updated_at, created_at',
          { orderBy: 'created_at', ascending: false, maxPages: 10 }
        ),
      []
    ),
    safeFetch(
      async () => {
        const { data } = await supabase
          .from('system_config')
          .select('key, value')
          .in('key', [
            'physical_counts_history',
            'erp_moto_routes_state',
            'erp_moto_routes_history',
            'quotations_seller_metadata',
          ]);
        return data || [];
      },
      [] as Array<{ key: string; value: any }>
    ),
  ]);

  const configMap = new Map<string, any>();
  for (const row of configKeysRes) {
    configMap.set(row.key, row.value);
  }

  const physicalCounts: any[] = Array.isArray(configMap.get('physical_counts_history'))
    ? configMap.get('physical_counts_history')
    : [];
  const motoState: any = configMap.get('erp_moto_routes_state') || {};
  const motoHistory: any[] = Array.isArray(configMap.get('erp_moto_routes_history'))
    ? configMap.get('erp_moto_routes_history')
    : [];
  const quoteSellerMeta: Record<string, any> =
    configMap.get('quotations_seller_metadata') &&
    typeof configMap.get('quotations_seller_metadata') === 'object'
      ? configMap.get('quotations_seller_metadata')
      : {};

  // Filtrar todo al período seleccionado (YYYY-MM)
  const periodTransfers = transfersRaw.filter(
    (t) => isInPeriod(t.despachado_at || t.created_at, prefix) && String(t.estado || '').toUpperCase() !== 'CANCELADO'
  );
  const periodSales = salesRaw.filter((s) => isInPeriod(s.created_at, prefix));
  const periodClosings = closingsRaw.filter((c) => isInPeriod(c.date || c.created_at, prefix));
  const periodQuotations = quotationsRaw.filter((q) => isInPeriod(q.created_at, prefix));
  const periodPurchases = purchasesRaw.filter((p) => isInPeriod(p.created_at || p.date, prefix));
  const periodTasks = crmTasksRaw.filter((t) => isInPeriod(t.updated_at || t.created_at, prefix));
  const periodCounts = physicalCounts.filter((c) => isInPeriod(c.date || c.createdAt, prefix));

  // Unificar actividades/paradas de motoristas del estado vivo + historial
  const motoUnits: any[] = Array.isArray(motoState?.units) ? motoState.units : [];
  const motoUnitById = new Map<string, any>();
  for (const u of motoUnits) {
    if (u?.id) motoUnitById.set(String(u.id), u);
  }

  const motoActivities: Array<{
    driverActor: string;
    createdAt?: string;
    completedAt?: string;
    completed: boolean;
  }> = [];

  const pushMotoActivity = (act: any) => {
    const unit = motoUnitById.get(String(act?.motoId || ''));
    const actor = unit?.driverEmail || unit?.name || act?.motoName || act?.driverEmail || act?.createdBy || '';
    const refDate = act?.completedAt || act?.deliveredAt || act?.createdAt || act?.date || '';
    if (!isInPeriod(refDate, prefix)) return;
    const isCompleted =
      String(act?.status || '').toUpperCase() === 'COMPLETADO' || Boolean(act?.delivered || act?.completedAt);
    motoActivities.push({
      driverActor: String(actor),
      createdAt: act?.createdAt || act?.assignedAt,
      completedAt: act?.completedAt || act?.deliveredAt,
      completed: isCompleted,
    });
  };

  if (Array.isArray(motoState?.activities)) {
    motoState.activities.forEach(pushMotoActivity);
  }
  if (Array.isArray(motoState?.stops)) {
    motoState.stops.forEach(pushMotoActivity);
  }
  for (const hist of motoHistory) {
    if (Array.isArray(hist?.activities)) hist.activities.forEach(pushMotoActivity);
    if (Array.isArray(hist?.stops)) hist.stops.forEach(pushMotoActivity);
    if (hist?.motoId || hist?.driverEmail) pushMotoActivity(hist);
  }

  const autoWeight = Math.min(1, Math.max(0, config.autoKpiWeightPct / 100));
  const workplaceWeight = 1 - autoWeight;

  return activeEmployees.map((emp) => {
    const roleProfile = detectOperationalRoleProfile(emp);
    const roleMeta = ROLE_PROFILE_META[roleProfile];

    // 1. Bodega: traslados despachados + tiempos de despacho + conteos físicos
    const empDispatches = periodTransfers.filter(
      (t) =>
        (String(t.estado || '').toUpperCase() === 'DESPACHADO' ||
          String(t.estado || '').toUpperCase() === 'RECIBIDO') &&
        employeeMatchesActor(emp, t.despachado_por)
    );
    const dispatchMinutesList: number[] = [];
    let dispatchedUnits = 0;
    for (const tr of empDispatches) {
      dispatchedUnits += Math.max(0, Number(tr.total_items) || 0);
      if (tr.created_at && tr.despachado_at) {
        const diffMs = new Date(tr.despachado_at).getTime() - new Date(tr.created_at).getTime();
        if (Number.isFinite(diffMs) && diffMs >= 0 && diffMs <= 1000 * 60 * 60 * 48) {
          dispatchMinutesList.push(diffMs / 60000);
        }
      }
    }
    const avgDispatchMinutes =
      dispatchMinutesList.length > 0
        ? Number((dispatchMinutesList.reduce((a, b) => a + b, 0) / dispatchMinutesList.length).toFixed(1))
        : null;
    const dispatchWithinSlaPct =
      dispatchMinutesList.length > 0
        ? Number(
            (
              (dispatchMinutesList.filter((m) => m <= config.warehouseDispatchSlaMinutes).length /
                dispatchMinutesList.length) *
              100
            ).toFixed(1)
          )
        : null;

    const empCounts = periodCounts.filter((c) => employeeMatchesActor(emp, c.countedBy));
    let totalCountedSkus = 0;
    let totalExactSkus = 0;
    for (const c of empCounts) {
      totalCountedSkus += Math.max(0, Number(c.countedItems || c.totalItems) || 0);
      totalExactSkus += Math.max(0, Number(c.exactCount) || 0);
    }
    const physicalCountAccuracyPct =
      totalCountedSkus > 0 ? Number(((totalExactSkus / totalCountedSkus) * 100).toFixed(1)) : null;

    // 2. Caja / Ventas
    const empSales = periodSales.filter((s) => employeeMatchesActor(emp, s.seller_email));
    const voidedSalesCount = empSales.filter((s) =>
      String(s.status || '').toUpperCase().includes('ANUL')
    ).length;
    const validSales = empSales.filter((s) => !String(s.status || '').toUpperCase().includes('ANUL'));
    const salesTotalAmount = Number(
      validSales.reduce((acc, s) => acc + (Number(s.total) || 0), 0).toFixed(2)
    );
    const validInvoiceRatePct =
      empSales.length > 0
        ? Number((((empSales.length - voidedSalesCount) / empSales.length) * 100).toFixed(1))
        : null;

    const empQuotations = periodQuotations.filter((q) => {
      const meta = quoteSellerMeta[q.id];
      return (
        employeeMatchesActor(emp, q.vendedor_nombre) ||
        employeeMatchesActor(emp, meta?.sellerEmail) ||
        employeeMatchesActor(emp, meta?.sellerName)
      );
    });

    const empClosings = periodClosings.filter((c) => employeeMatchesActor(emp, c.closed_by));
    const exactCashClosingsCount = empClosings.filter((c) => Math.abs(Number(c.difference) || 0) < 0.01).length;
    const cashAccuracyPct =
      empClosings.length > 0
        ? Number(((exactCashClosingsCount / empClosings.length) * 100).toFixed(1))
        : null;

    // 3. Motorista / Reparto
    const empDeliveries = motoActivities.filter(
      (a) => a.completed && employeeMatchesActor(emp, a.driverActor)
    );
    const deliveryMinutesList: number[] = [];
    for (const act of empDeliveries) {
      if (act.createdAt && act.completedAt) {
        const diffMs = new Date(act.completedAt).getTime() - new Date(act.createdAt).getTime();
        if (Number.isFinite(diffMs) && diffMs >= 0 && diffMs <= 1000 * 60 * 60 * 24) {
          deliveryMinutesList.push(diffMs / 60000);
        }
      }
    }
    const avgDeliveryMinutes =
      deliveryMinutesList.length > 0
        ? Number((deliveryMinutesList.reduce((a, b) => a + b, 0) / deliveryMinutesList.length).toFixed(1))
        : null;
    const deliveryWithinSlaPct =
      deliveryMinutesList.length > 0
        ? Number(
            (
              (deliveryMinutesList.filter((m) => m <= config.driverDeliverySlaMinutes).length /
                deliveryMinutesList.length) *
              100
            ).toFixed(1)
          )
        : null;

    // 4. Administrativo / Compras
    const purchasesProcessedCount = periodPurchases.filter((p) =>
      employeeMatchesActor(emp, p.created_by)
    ).length;
    const crmTasksCompletedCount = periodTasks.filter(
      (t) =>
        String(t.status || '').toUpperCase() === 'COMPLETADA' &&
        (employeeMatchesActor(emp, t.assigned_to) || employeeMatchesActor(emp, t.created_by))
    ).length;

    // 5. Inspecciones de Orden y Mantenimiento del Puesto (5S) del período
    const empInspections = inspections.filter(
      (ins) => ins.employeeId === emp.id && ins.period === prefix
    );
    const inspectionAvgScore =
      empInspections.length > 0
        ? clampScore(
            empInspections.reduce((acc, i) => acc + (Number(i.scoreOutOf5) || 3), 0) /
              empInspections.length
          )
        : null;
    const inspectionCompliancePct =
      empInspections.length > 0
        ? Number(
            (
              empInspections.reduce((acc, i) => acc + (Number(i.compliancePct) || 0), 0) /
              empInspections.length
            ).toFixed(1)
          )
        : null;
    const lastInspectionDate = empInspections.length > 0 ? empInspections[0].date : null;

    // 6. Calcular puntajes sugeridos (1 a 5) según perfil operativo
    let hasAutomaticData = false;
    let suggestedGoalsScore = 3;
    let suggestedQualityScore = 3;
    const highlights: string[] = [];

    if (roleProfile === 'BODEGA') {
      if (empDispatches.length > 0 || empCounts.length > 0) {
        hasAutomaticData = true;
        const volumeRatio = Math.min(1, empDispatches.length / Math.max(1, config.warehouseMonthlyTargetDispatches));
        const speedScore =
          dispatchWithinSlaPct !== null
            ? clampScore(1 + (dispatchWithinSlaPct / 100) * 4)
            : clampScore(2.5 + volumeRatio * 2.5);
        suggestedGoalsScore = clampScore(
          dispatchWithinSlaPct !== null
            ? speedScore * 0.65 + clampScore(1 + volumeRatio * 4) * 0.35
            : clampScore(2 + volumeRatio * 3)
        );
        suggestedQualityScore =
          physicalCountAccuracyPct !== null
            ? clampScore(1 + (physicalCountAccuracyPct / 100) * 4)
            : dispatchWithinSlaPct !== null
            ? clampScore(1 + (dispatchWithinSlaPct / 100) * 4)
            : 4;
      }
      if (empDispatches.length > 0) {
        highlights.push(
          `${empDispatches.length} despachos (${dispatchedUnits} uds)${
            avgDispatchMinutes !== null ? ` · Prom. ${avgDispatchMinutes} min` : ''
          }${dispatchWithinSlaPct !== null ? ` · ${dispatchWithinSlaPct}% en SLA (≤${config.warehouseDispatchSlaMinutes}m)` : ''}`
        );
      }
      if (empCounts.length > 0) {
        highlights.push(
          `${empCounts.length} conteo(s) físico(s)${
            physicalCountAccuracyPct !== null ? ` · ${physicalCountAccuracyPct}% exactitud` : ''
          }`
        );
      }
    } else if (roleProfile === 'CAJA_VENTAS') {
      if (empSales.length > 0 || empClosings.length > 0 || empQuotations.length > 0) {
        hasAutomaticData = true;
        const volRatio = Math.min(1, validSales.length / Math.max(1, config.salesMonthlyTargetDocs));
        suggestedGoalsScore = clampScore(1.5 + volRatio * 3.5);
        const qualityParts: number[] = [];
        if (cashAccuracyPct !== null) qualityParts.push(clampScore(1 + (cashAccuracyPct / 100) * 4));
        if (validInvoiceRatePct !== null) qualityParts.push(clampScore(1 + (validInvoiceRatePct / 100) * 4));
        suggestedQualityScore =
          qualityParts.length > 0
            ? clampScore(qualityParts.reduce((a, b) => a + b, 0) / qualityParts.length)
            : 4;
      }
      if (empSales.length > 0) {
        highlights.push(
          `${validSales.length} venta(s) ($${salesTotalAmount.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })})${voidedSalesCount > 0 ? ` · ${voidedSalesCount} anul.` : ' · 0 anul.'}`
        );
      }
      if (empClosings.length > 0) {
        highlights.push(
          `${exactCashClosingsCount}/${empClosings.length} cierres exactos (${cashAccuracyPct}%)`
        );
      }
      if (empQuotations.length > 0) {
        highlights.push(`${empQuotations.length} cotización(es) emitida(s)`);
      }
    } else if (roleProfile === 'MOTORISTA') {
      if (empDeliveries.length > 0) {
        hasAutomaticData = true;
        const volRatio = Math.min(1, empDeliveries.length / 20);
        suggestedGoalsScore = clampScore(1.5 + volRatio * 3.5);
        suggestedQualityScore =
          deliveryWithinSlaPct !== null ? clampScore(1 + (deliveryWithinSlaPct / 100) * 4) : 4;
        highlights.push(
          `${empDeliveries.length} entrega(s)/diligencia(s)${
            avgDeliveryMinutes !== null ? ` · Prom. ${avgDeliveryMinutes} min` : ''
          }${deliveryWithinSlaPct !== null ? ` · ${deliveryWithinSlaPct}% en SLA` : ''}`
        );
      }
    } else {
      const adminOps = purchasesProcessedCount + crmTasksCompletedCount + validSales.length + empDispatches.length;
      if (adminOps > 0) {
        hasAutomaticData = true;
        suggestedGoalsScore = clampScore(2 + Math.min(1, adminOps / 20) * 3);
        suggestedQualityScore = validInvoiceRatePct !== null ? clampScore(1 + (validInvoiceRatePct / 100) * 4) : 4;
      }
      if (purchasesProcessedCount > 0) highlights.push(`${purchasesProcessedCount} compra(s) gestionada(s)`);
      if (crmTasksCompletedCount > 0) highlights.push(`${crmTasksCompletedCount} tarea(s) completada(s)`);
      if (validSales.length > 0) highlights.push(`${validSales.length} venta(s) registrada(s)`);
      if (empDispatches.length > 0) highlights.push(`${empDispatches.length} despacho(s) coordinado(s)`);
    }

    if (empInspections.length > 0 && inspectionCompliancePct !== null) {
      highlights.push(
        `${empInspections.length} inspección(es) de puesto · ${inspectionCompliancePct}% orden/mantenimiento`
      );
    }

    const suggestedWorkplaceScore = inspectionAvgScore ?? 3;
    const autoAvg = (suggestedGoalsScore + suggestedQualityScore) / 2;

    let suggestedOverallScore = 3;
    if (hasAutomaticData && inspectionAvgScore !== null) {
      suggestedOverallScore = clampScore(autoAvg * autoWeight + inspectionAvgScore * workplaceWeight);
    } else if (hasAutomaticData) {
      suggestedOverallScore = clampScore(autoAvg);
    } else if (inspectionAvgScore !== null) {
      suggestedOverallScore = clampScore(inspectionAvgScore);
    }

    return {
      employeeId: emp.id,
      employeeName: emp.fullName,
      position: emp.position || 'Colaborador',
      branchName: emp.branchName || 'Principal',
      roleProfile,
      roleProfileLabel: roleMeta.label,
      period: prefix,
      dispatchesCount: empDispatches.length,
      dispatchedUnits,
      avgDispatchMinutes,
      dispatchWithinSlaPct,
      physicalCountsCount: empCounts.length,
      physicalCountAccuracyPct,
      salesCount: validSales.length,
      salesTotalAmount,
      voidedSalesCount,
      validInvoiceRatePct,
      quotationsCount: empQuotations.length,
      cashClosingsCount: empClosings.length,
      exactCashClosingsCount,
      cashAccuracyPct,
      deliveriesCompletedCount: empDeliveries.length,
      avgDeliveryMinutes,
      deliveryWithinSlaPct,
      purchasesProcessedCount,
      crmTasksCompletedCount,
      inspectionsCount: empInspections.length,
      inspectionAvgScore,
      inspectionCompliancePct,
      lastInspectionDate,
      hasAutomaticData,
      suggestedGoalsScore,
      suggestedQualityScore,
      suggestedWorkplaceScore,
      suggestedOverallScore,
      highlights,
    };
  });
}
