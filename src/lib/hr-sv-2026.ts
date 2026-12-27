import { supabase } from '@/supabase/client';
import { fetchSystemAppUsers, isPlatformOwnerHiddenEmail } from '@/lib/session-operator';
import { calculateElSalvadorStatutory, type PayrollFrequency } from '@/lib/payroll-helpers';

export const HR_EMPLOYEES_DIRECTORY_KEY = 'hr_employees_directory';
export const PAYROLL_HR_REGISTRY_KEY = 'payroll_hr_registry';
export const HR_LEGAL_PARAMS_CONFIG_KEY = 'hr_legal_params_sv';
export const HR_UPDATED_EVENT = 'nexway:hr-updated';

/**
 * Parámetros oficiales vigentes 2026 — Ministerio de Trabajo (MTPS) y Ministerio de Hacienda (MH) El Salvador
 */
export const SV_2026_LEGAL_PARAMS = {
  // Salarios mínimos vigentes MTPS (Decreto salarial vigente 2026)
  minimumWages: {
    COMERCIO_SERVICIOS: { label: 'Comercio, Servicios e Industria', monthly: 408.8, daily: 13.44 },
    MAQUILA: { label: 'Maquila Textil y Confección', monthly: 402.32, daily: 13.23 },
    CANA_CAFE: { label: 'Caña de Azúcar y Beneficios de Café', monthly: 305.23, daily: 10.04 },
    AGROPECUARIO: { label: 'Agropecuario, Pesca y Recolección Café', monthly: 272.53, daily: 8.96 },
  },
  // ISSS Salud
  isssEmployeeRate: 0.03,
  isssEmployerRate: 0.075,
  isssMonthlyCapSalary: 1000.0,
  isssMaxEmployeeMonthly: 30.0,
  isssMaxEmployerMonthly: 75.0,
  // AFP Previsional
  afpEmployeeRate: 0.0725,
  afpEmployerRate: 0.0875,
  // INCAF (antes INSAFORP) — obligatorio con 10 o más trabajadores en planilla
  incafEmployerRate: 0.01,
  incafMinEmployeesThreshold: 10,
  // Tabla ISR Decreto Ejecutivo N.° 10 MH (Tramo I exento hasta $550.00/mes)
  isrMonthlyExemptThreshold: 550.0,
  // Aguinaldo 2026 — Decreto Legislativo N.° 669 (sep 2026)
  aguinaldoWindowLabel: '1 de octubre al 20 de diciembre',
  aguinaldoReferenceMonthDay: '12-12', // 12 de diciembre
  aguinaldoIsrExemptCap: 1500.0,
  // Vacaciones — Código de Trabajo SV
  vacationDaysPerYear: 15,
  vacationBonusRate: 0.3, // +30% de recargo
} as const;

export type MinimumWageSector = keyof typeof SV_2026_LEGAL_PARAMS.minimumWages;
export type HrContractType = 'TIEMPO_COMPLETO' | 'MEDIO_TIEMPO' | 'SERVICIOS_FSE';
export type HrFiscalRegime = 'PLANILLA' | 'FSE_10';

export interface HrEmployeeRecord {
  /** ID estable: coincide con user.id si es usuario ERP, o 'hr-...' si es colaborador sin cuenta ERP */
  id: string;
  linkedUserId?: string | null;
  hasErpAccount: boolean;
  fullName: string;
  email?: string;
  dui?: string;
  nit?: string;
  isssNumber?: string;
  nupNumber?: string;
  afpProvider?: 'CONFIA' | 'CRECER' | 'OTRA' | '';
  phone?: string;
  emergencyContact?: string;
  hireDate?: string; // YYYY-MM-DD
  branchId?: string | null;
  branchName?: string;
  department?: string;
  position?: string;
  managerName?: string;
  contractType: HrContractType;
  fiscalRegime: HrFiscalRegime;
  wageSector: MinimumWageSector;
  baseSalary: number;
  bankName?: string;
  bankAccount?: string;
  paymentMethod: 'TRANSFERENCIA' | 'EFECTIVO';
  status: 'ACTIVO' | 'INACTIVO';
  notes?: string;
  updatedAt?: string;
}

export interface EmployerCostBreakdown {
  grossSalary: number;
  // Empleado
  isssEmployee: number;
  afpEmployee: number;
  isrEmployee: number;
  netEmployee: number;
  // Patrono
  isssEmployer: number;
  afpEmployer: number;
  incafEmployer: number;
  totalEmployerTaxes: number;
  // Provisiones mensuales de prestaciones de ley
  monthlyAguinaldoProvision: number;
  monthlyVacationProvision: number;
  totalMonthlyProvisions: number;
  // Costo Total Real para la Empresa
  totalCompanyCost: number;
}

export interface Aguinaldo2026Calculation {
  yearsOfService: number;
  daysWorkedInYear: number;
  entitledDays: number;
  isProportional: boolean;
  dailySalary: number;
  grossAguinaldo: number;
  exemptAmount: number;
  taxableExcess: number;
  estimatedIsrOnExcess: number;
  netAguinaldo: number;
}

export interface VacationSvCalculation {
  dailySalary: number;
  base15Days: number;
  bonus30Pct: number;
  totalVacationPay: number;
  monthlyProvision: number;
}

export function notifyHrUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HR_UPDATED_EVENT));
  }
}

/**
 * Calcula deducciones del empleado, aportes patronales SV 2026 (ISSS 7.5%, AFP 8.75%, INCAF 1% si >=10 empleados)
 * y provisiones mensuales de Aguinaldo y Vacaciones (+30%).
 */
export function calculateSv2026FullCost(params: {
  grossSalary: number;
  frequency?: PayrollFrequency;
  fiscalRegime?: HrFiscalRegime;
  applyIncaf?: boolean;
  yearsOfService?: number;
}): EmployerCostBreakdown {
  const safeGross = Math.max(0, Number(params.grossSalary) || 0);
  const frequency: PayrollFrequency = params.frequency || 'MENSUAL';
  const regime: HrFiscalRegime = params.fiscalRegime || 'PLANILLA';

  if (regime === 'FSE_10') {
    const isr10 = Number((safeGross * 0.1).toFixed(2));
    return {
      grossSalary: Number(safeGross.toFixed(2)),
      isssEmployee: 0,
      afpEmployee: 0,
      isrEmployee: isr10,
      netEmployee: Number(Math.max(0, safeGross - isr10).toFixed(2)),
      isssEmployer: 0,
      afpEmployer: 0,
      incafEmployer: 0,
      totalEmployerTaxes: 0,
      monthlyAguinaldoProvision: 0,
      monthlyVacationProvision: 0,
      totalMonthlyProvisions: 0,
      totalCompanyCost: Number(safeGross.toFixed(2)),
    };
  }

  const empStatutory = calculateElSalvadorStatutory(safeGross, frequency);
  const isssEmployerCap = frequency === 'QUINCENAL' ? 37.5 : SV_2026_LEGAL_PARAMS.isssMaxEmployerMonthly;
  const isssEmployer = Number(
    Math.min(safeGross * SV_2026_LEGAL_PARAMS.isssEmployerRate, isssEmployerCap).toFixed(2)
  );
  const afpEmployer = Number((safeGross * SV_2026_LEGAL_PARAMS.afpEmployerRate).toFixed(2));
  const incafEmployer = params.applyIncaf
    ? Number((safeGross * SV_2026_LEGAL_PARAMS.incafEmployerRate).toFixed(2))
    : 0;
  const totalEmployerTaxes = Number((isssEmployer + afpEmployer + incafEmployer).toFixed(2));

  // Provisiones de prestaciones sobre base mensual equivalente
  const monthlyEquivalent = frequency === 'QUINCENAL' ? safeGross * 2 : safeGross;
  const daily = monthlyEquivalent / 30;
  const yrs = Number(params.yearsOfService || 0);
  const aguinaldoDays = yrs >= 10 ? 21 : yrs >= 3 ? 19 : 15;
  const monthlyAguinaldoFull = (daily * aguinaldoDays) / 12;
  const monthlyVacationFull = (daily * SV_2026_LEGAL_PARAMS.vacationDaysPerYear * (1 + SV_2026_LEGAL_PARAMS.vacationBonusRate)) / 12;

  const divisor = frequency === 'QUINCENAL' ? 2 : 1;
  const monthlyAguinaldoProvision = Number((monthlyAguinaldoFull / divisor).toFixed(2));
  const monthlyVacationProvision = Number((monthlyVacationFull / divisor).toFixed(2));
  const totalMonthlyProvisions = Number((monthlyAguinaldoProvision + monthlyVacationProvision).toFixed(2));

  const netEmployee = Number(
    Math.max(0, safeGross - empStatutory.isss - empStatutory.afp - empStatutory.renta).toFixed(2)
  );
  const totalCompanyCost = Number((safeGross + totalEmployerTaxes + totalMonthlyProvisions).toFixed(2));

  return {
    grossSalary: Number(safeGross.toFixed(2)),
    isssEmployee: empStatutory.isss,
    afpEmployee: empStatutory.afp,
    isrEmployee: empStatutory.renta,
    netEmployee,
    isssEmployer,
    afpEmployer,
    incafEmployer,
    totalEmployerTaxes,
    monthlyAguinaldoProvision,
    monthlyVacationProvision,
    totalMonthlyProvisions,
    totalCompanyCost,
  };
}

/**
 * Calcula Aguinaldo SV 2026 bajo Decreto Legislativo N.° 669:
 * - Corte de antigüedad: 12 de diciembre del año indicado.
 * - Escala: 1–3 años = 15 días; 3–10 años = 19 días; +10 años = 21 días; <1 año = proporcional sobre 15 días.
 * - Exención ISR 2026: exento hasta $1,500.00 (solo grava excedente).
 */
export function calculateAguinaldo2026(
  monthlySalary: number,
  hireDateStr?: string | null,
  referenceYear = new Date().getFullYear()
): Aguinaldo2026Calculation {
  const safeMonthly = Math.max(0, Number(monthlySalary) || 0);
  const dailySalary = safeMonthly / 30;
  const refDate = new Date(referenceYear, 11, 12); // 12 de diciembre

  if (!hireDateStr) {
    return {
      yearsOfService: 0,
      daysWorkedInYear: 0,
      entitledDays: 0,
      isProportional: false,
      dailySalary: Number(dailySalary.toFixed(4)),
      grossAguinaldo: 0,
      exemptAmount: 0,
      taxableExcess: 0,
      estimatedIsrOnExcess: 0,
      netAguinaldo: 0,
    };
  }

  const parsedHire = new Date(`${hireDateStr}T00:00:00`);
  if (Number.isNaN(parsedHire.getTime()) || parsedHire > refDate) {
    return {
      yearsOfService: 0,
      daysWorkedInYear: 0,
      entitledDays: 0,
      isProportional: true,
      dailySalary: Number(dailySalary.toFixed(4)),
      grossAguinaldo: 0,
      exemptAmount: 0,
      taxableExcess: 0,
      estimatedIsrOnExcess: 0,
      netAguinaldo: 0,
    };
  }

  const diffDays = Math.max(0, Math.floor((refDate.getTime() - parsedHire.getTime()) / (1000 * 60 * 60 * 24)));
  const yearsOfService = Number((diffDays / 365.25).toFixed(2));

  let grossAguinaldo = 0;
  let entitledDays = 15;
  let isProportional = false;

  if (diffDays < 365) {
    isProportional = true;
    entitledDays = Number(((15 * diffDays) / 365).toFixed(2));
    grossAguinaldo = Number((dailySalary * entitledDays).toFixed(2));
  } else if (yearsOfService >= 10) {
    entitledDays = 21;
    grossAguinaldo = Number((dailySalary * 21).toFixed(2));
  } else if (yearsOfService >= 3) {
    entitledDays = 19;
    grossAguinaldo = Number((dailySalary * 19).toFixed(2));
  } else {
    entitledDays = 15;
    grossAguinaldo = Number((dailySalary * 15).toFixed(2));
  }

  const exemptAmount = Number(Math.min(grossAguinaldo, SV_2026_LEGAL_PARAMS.aguinaldoIsrExemptCap).toFixed(2));
  const taxableExcess = Number(Math.max(0, grossAguinaldo - SV_2026_LEGAL_PARAMS.aguinaldoIsrExemptCap).toFixed(2));
  // Si hay excedente gravado, aplica retención estimada según tabla mensual MH sobre el excedente
  const estimatedIsrOnExcess = taxableExcess > 0 ? calculateElSalvadorStatutory(taxableExcess, 'MENSUAL').renta : 0;
  const netAguinaldo = Number(Math.max(0, grossAguinaldo - estimatedIsrOnExcess).toFixed(2));

  return {
    yearsOfService,
    daysWorkedInYear: Math.min(365, diffDays),
    entitledDays,
    isProportional,
    dailySalary: Number(dailySalary.toFixed(4)),
    grossAguinaldo,
    exemptAmount,
    taxableExcess,
    estimatedIsrOnExcess,
    netAguinaldo,
  };
}

export function calculateVacationSv(monthlySalary: number): VacationSvCalculation {
  const safeMonthly = Math.max(0, Number(monthlySalary) || 0);
  const dailySalary = safeMonthly / 30;
  const base15Days = Number((dailySalary * SV_2026_LEGAL_PARAMS.vacationDaysPerYear).toFixed(2));
  const bonus30Pct = Number((base15Days * SV_2026_LEGAL_PARAMS.vacationBonusRate).toFixed(2));
  const totalVacationPay = Number((base15Days + bonus30Pct).toFixed(2));
  const monthlyProvision = Number((totalVacationPay / 12).toFixed(2));
  return {
    dailySalary: Number(dailySalary.toFixed(4)),
    base15Days,
    bonus30Pct,
    totalVacationPay,
    monthlyProvision,
  };
}

/**
 * Carga la lista real y unificada de colaboradores (reutilizando usuarios reales del ERP + colaboradores sin cuenta ERP).
 * Cero datos demo.
 */
export async function loadUnifiedHrEmployees(): Promise<HrEmployeeRecord[]> {
  const [erpUsers, dirRow, payrollRow, branchesRes] = await Promise.all([
    fetchSystemAppUsers().catch(() => []),
    supabase
      .from('system_config')
      .select('value')
      .eq('key', HR_EMPLOYEES_DIRECTORY_KEY)
      .maybeSingle()
      .then((r) => r.data?.value, () => null),
    supabase
      .from('system_config')
      .select('value')
      .eq('key', PAYROLL_HR_REGISTRY_KEY)
      .maybeSingle()
      .then((r) => r.data?.value, () => null),
    supabase
      .from('branches')
      .select('id, name')
      .order('name')
      .then((r) => r.data || [], () => []),
  ]);

  const branchNameById = new Map<string, string>();
  (branchesRes || []).forEach((b: any) => branchNameById.set(b.id, b.name || 'Sucursal'));

  const payrollBaseSalaries: Record<string, number> =
    payrollRow && typeof payrollRow === 'object' && (payrollRow as any).baseSalaries && typeof (payrollRow as any).baseSalaries === 'object'
      ? ((payrollRow as any).baseSalaries as Record<string, number>)
      : {};

  const savedMap: Record<string, Partial<HrEmployeeRecord>> = {};
  if (Array.isArray(dirRow)) {
    dirRow.forEach((rec: any) => {
      if (rec?.id) savedMap[String(rec.id)] = rec;
    });
  } else if (dirRow && typeof dirRow === 'object') {
    Object.entries(dirRow as Record<string, any>).forEach(([k, v]) => {
      if (v && typeof v === 'object') savedMap[k] = v;
    });
  }

  const unified: HrEmployeeRecord[] = [];
  const seenIds = new Set<string>();

  // 1. Usuarios reales existentes en el ERP (excluyendo cuentas internas ocultas de plataforma)
  (erpUsers || [])
    .filter((u: any) => !isPlatformOwnerHiddenEmail(u?.email))
    .forEach((u: any) => {
      const uid = String(u.id || u.email || '');
      if (!uid || seenIds.has(uid)) return;
      seenIds.add(uid);
      const saved = savedMap[uid] || {};
      const resolvedBranchId = saved.branchId !== undefined ? saved.branchId : (u.branch_id || null);
      const resolvedBranchName =
        saved.branchName ||
        (resolvedBranchId ? branchNameById.get(resolvedBranchId) : '') ||
        'Sin sucursal';

      unified.push({
        id: uid,
        linkedUserId: uid,
        hasErpAccount: true,
        fullName: saved.fullName || u.full_name || u.name || u.email || 'Colaborador',
        email: saved.email || u.email || '',
        dui: saved.dui || '',
        nit: saved.nit || '',
        isssNumber: saved.isssNumber || '',
        nupNumber: saved.nupNumber || '',
        afpProvider: (saved.afpProvider as any) || '',
        phone: saved.phone || '',
        emergencyContact: saved.emergencyContact || '',
        hireDate: saved.hireDate || '',
        branchId: resolvedBranchId,
        branchName: resolvedBranchName,
        department: saved.department || '',
        position: saved.position || u.job_title || u.role || '',
        managerName: saved.managerName || '',
        contractType: (saved.contractType as HrContractType) || 'TIEMPO_COMPLETO',
        fiscalRegime: (saved.fiscalRegime as HrFiscalRegime) || 'PLANILLA',
        wageSector: (saved.wageSector as MinimumWageSector) || 'COMERCIO_SERVICIOS',
        baseSalary:
          (Number(payrollBaseSalaries[uid]) > 0
            ? Number(payrollBaseSalaries[uid])
            : Number(saved.baseSalary) > 0
            ? Number(saved.baseSalary)
            : Number(u.base_salary ?? 0)) || 0,
        bankName: saved.bankName || '',
        bankAccount: saved.bankAccount || '',
        paymentMethod: (saved.paymentMethod as any) || 'TRANSFERENCIA',
        status: (saved.status as any) || 'ACTIVO',
        notes: saved.notes || '',
        updatedAt: saved.updatedAt,
      });
    });

  // 2. Colaboradores registrados solo en RRHH (sin cuenta de usuario ERP: bodegueros, motoristas, etc.)
  Object.entries(savedMap).forEach(([id, rec]) => {
    if (seenIds.has(id) || rec.hasErpAccount === true) return;
    seenIds.add(id);
    const resolvedBranchId = rec.branchId || null;
    const resolvedBranchName =
      rec.branchName || (resolvedBranchId ? branchNameById.get(resolvedBranchId) : '') || 'Sin sucursal';

    unified.push({
      id,
      linkedUserId: null,
      hasErpAccount: false,
      fullName: rec.fullName || 'Colaborador',
      email: rec.email || '',
      dui: rec.dui || '',
      nit: rec.nit || '',
      isssNumber: rec.isssNumber || '',
      nupNumber: rec.nupNumber || '',
      afpProvider: (rec.afpProvider as any) || '',
      phone: rec.phone || '',
      emergencyContact: rec.emergencyContact || '',
      hireDate: rec.hireDate || '',
      branchId: resolvedBranchId,
      branchName: resolvedBranchName,
      department: rec.department || '',
      position: rec.position || '',
      managerName: rec.managerName || '',
      contractType: (rec.contractType as HrContractType) || 'TIEMPO_COMPLETO',
      fiscalRegime: (rec.fiscalRegime as HrFiscalRegime) || 'PLANILLA',
      wageSector: (rec.wageSector as MinimumWageSector) || 'COMERCIO_SERVICIOS',
      baseSalary:
        (Number(payrollBaseSalaries[id]) > 0
          ? Number(payrollBaseSalaries[id])
          : Number(rec.baseSalary || 0)) || 0,
      bankName: rec.bankName || '',
      bankAccount: rec.bankAccount || '',
      paymentMethod: (rec.paymentMethod as any) || 'TRANSFERENCIA',
      status: (rec.status as any) || 'ACTIVO',
      notes: rec.notes || '',
      updatedAt: rec.updatedAt,
    });
  });

  return unified.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export async function saveHrEmployeeRecord(record: HrEmployeeRecord): Promise<{ ok: boolean; error?: string }> {
  try {
    const { data: existingRow } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', HR_EMPLOYEES_DIRECTORY_KEY)
      .maybeSingle();

    const currentMap: Record<string, HrEmployeeRecord> =
      existingRow?.value && typeof existingRow.value === 'object' && !Array.isArray(existingRow.value)
        ? { ...(existingRow.value as Record<string, HrEmployeeRecord>) }
        : {};

    currentMap[record.id] = {
      ...record,
      updatedAt: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('system_config')
      .upsert({ key: HR_EMPLOYEES_DIRECTORY_KEY, value: currentMap }, { onConflict: 'key' });

    if (error) return { ok: false, error: error.message };

    // Si está vinculado a un usuario ERP, sincronizar también base_salary en profiles (best-effort)
    if (record.hasErpAccount && record.linkedUserId && Number(record.baseSalary) >= 0) {
      await supabase
        .from('profiles')
        .update({ base_salary: Number(record.baseSalary) })
        .eq('id', record.linkedUserId)
        .then(() => {}, () => {});
    }

    // Sincronizar también el salario en payroll_hr_registry.baseSalaries (para mantener Planilla y Liquidaciones alineados)
    if (Number(record.baseSalary) >= 0) {
      try {
        const { data: payrollCfg } = await supabase
          .from('system_config')
          .select('value')
          .eq('key', PAYROLL_HR_REGISTRY_KEY)
          .maybeSingle();
        const curPayroll =
          payrollCfg?.value && typeof payrollCfg.value === 'object' && !Array.isArray(payrollCfg.value)
            ? { ...(payrollCfg.value as Record<string, any>) }
            : {};
        const nextSalaries = {
          ...(curPayroll.baseSalaries && typeof curPayroll.baseSalaries === 'object' ? curPayroll.baseSalaries : {}),
          [record.id]: Number(record.baseSalary || 0),
        };
        await supabase
          .from('system_config')
          .upsert({ key: PAYROLL_HR_REGISTRY_KEY, value: { ...curPayroll, baseSalaries: nextSalaries } }, { onConflict: 'key' });
      } catch {}
    }

    notifyHrUpdated();
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'No se pudo guardar el expediente.' };
  }
}

export async function deleteHrOnlyEmployeeRecord(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { data: existingRow } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', HR_EMPLOYEES_DIRECTORY_KEY)
      .maybeSingle();

    const currentMap: Record<string, HrEmployeeRecord> =
      existingRow?.value && typeof existingRow.value === 'object' && !Array.isArray(existingRow.value)
        ? { ...(existingRow.value as Record<string, HrEmployeeRecord>) }
        : {};

    delete currentMap[id];

    const { error } = await supabase
      .from('system_config')
      .upsert({ key: HR_EMPLOYEES_DIRECTORY_KEY, value: currentMap }, { onConflict: 'key' });

    if (error) return { ok: false, error: error.message };
    notifyHrUpdated();
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'No se pudo eliminar el colaborador.' };
  }
}

// ============================================================================
// FASE 2: ASISTENCIA (PIN), HORAS EXTRAS, INCAPACIDADES ISSS Y FINIQUITO SV 2026
// ============================================================================

export const HR_ATTENDANCE_LOGS_KEY = 'hr_attendance_logs';
export const HR_OVERTIME_LEAVES_KEY = 'hr_overtime_and_leaves';

export interface HrAttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  branchName: string;
  date: string; // YYYY-MM-DD
  checkInTime: string; // HH:mm
  checkOutTime?: string; // HH:mm
  workedHours?: number;
  isLate?: boolean;
  lateMinutes?: number;
  verifiedByPin?: boolean;
  verifiedBy?: string;
  note?: string;
  createdAt: string;
}

export type HrOvertimeType = 'DIURNA_2X' | 'NOCTURNA_2_5X' | 'ASUETO_2X';
export type HrLeaveType = 'INCAPACIDAD_ISSS' | 'PERMISO_CON_GOCE' | 'PERMISO_SIN_GOCE' | 'VACACION_GOZADA';

export interface HrOvertimeOrLeaveRecord {
  id: string;
  kind: 'OVERTIME' | 'LEAVE';
  employeeId: string;
  employeeName: string;
  branchName: string;
  date: string; // YYYY-MM-DD
  // Para horas extras
  overtimeType?: HrOvertimeType;
  hours?: number;
  amountUsd?: number;
  // Para permisos / incapacidades
  leaveType?: HrLeaveType;
  days?: number;
  employerPaidDays?: number;
  isssSubsidyDays?: number;
  employerCostUsd?: number;
  deductionUsd?: number;
  isssCertNumber?: string;
  reason?: string;
  approvedBy?: string;
  createdAt: string;
}

export type TerminationTypeSv = 'DESPIDO_SIN_CAUSA' | 'RENUNCIA_VOLUNTARIA' | 'RENUNCIA_ORDINARIA';

export interface SeveranceSv2026Result {
  yearsOfService: number;
  totalDaysWorked: number;
  dailySalary: number;
  indemnityCapApplied: boolean;
  indemnityCappedDailySalary: number;
  indemnityAmount: number;
  pendingSalaryAmount: number;
  proportionalVacationDays: number;
  proportionalVacationAmount: number;
  proportionalAguinaldoDays: number;
  proportionalAguinaldoAmount: number;
  aguinaldoExemptAmount: number;
  aguinaldoTaxableExcess: number;
  grossTotal: number;
  loansDeduction: number;
  netTotal: number;
}

/**
 * Horas extras y recargos de ley Código de Trabajo El Salvador (Art. 168, 169, 192):
 * - Diurna: 2.0× valor hora ordinaria
 * - Nocturna: 2.5× (hora ordinaria + 25% nocturnidad, luego +100%)
 * - Asueto / Descanso laborado: 2.0×
 */
export function calculateOvertimeSv(
  monthlySalary: number,
  hours: number,
  type: HrOvertimeType
): { hourlyRate: number; multiplier: number; totalUsd: number } {
  const safeSalary = Math.max(0, Number(monthlySalary) || 0);
  const safeHours = Math.max(0, Number(hours) || 0);
  const hourlyRate = safeSalary / 30 / 8;
  const multiplier = type === 'NOCTURNA_2_5X' ? 2.5 : 2.0;
  const totalUsd = Number((hourlyRate * multiplier * safeHours).toFixed(2));
  return {
    hourlyRate: Number(hourlyRate.toFixed(4)),
    multiplier,
    totalUsd,
  };
}

/**
 * Incapacidad ISSS El Salvador:
 * - Días 1 al 3: patrono cubre el 75% del salario diario.
 * - Día 4 en adelante: subsidio lo cubre el ISSS (75%).
 */
export function calculateIsssLeaveSv(monthlySalary: number, totalDays: number) {
  const daily = Math.max(0, Number(monthlySalary) || 0) / 30;
  const safeDays = Math.max(1, Math.round(Number(totalDays) || 1));
  const employerPaidDays = Math.min(3, safeDays);
  const isssSubsidyDays = Math.max(0, safeDays - 3);
  const employerCostUsd = Number((employerPaidDays * daily * 0.75).toFixed(2));
  return {
    totalDays: safeDays,
    employerPaidDays,
    isssSubsidyDays,
    employerCostUsd,
  };
}

/**
 * Simulador oficial de Liquidación / Finiquito El Salvador 2026:
 * - Despido sin causa (Art. 58 CT): 30 días/año, tope legal 4 salarios mínimos diarios del sector (mín. 15 días).
 * - Renuncia Voluntaria (Ley Prestación Económica Renuncia Voluntaria): si >= 2 años, 15 días/año, tope 2 salarios mínimos diarios.
 * - Siempre incluye días pendientes trabajados + vacación proporcional (+30%) + aguinaldo proporcional (Decreto 669, corte 12 dic, exento <= $1,500).
 */
export function calculateSeveranceSv2026(params: {
  monthlySalary: number;
  hireDate: string;
  terminationDate: string;
  terminationType: TerminationTypeSv;
  wageSector: MinimumWageSector;
  pendingWorkedDays: number;
  pendingLoansDeduction: number;
}): SeveranceSv2026Result {
  const safeMonthly = Math.max(0, Number(params.monthlySalary) || 0);
  const dailySalary = safeMonthly / 30;
  const sectorDailyMin = SV_2026_LEGAL_PARAMS.minimumWages[params.wageSector]?.daily || 13.44;

  const hire = new Date(`${params.hireDate}T00:00:00`);
  const term = new Date(`${params.terminationDate}T00:00:00`);
  const validDates = !Number.isNaN(hire.getTime()) && !Number.isNaN(term.getTime()) && term >= hire;

  const totalDaysWorked = validDates
    ? Math.max(1, Math.floor((term.getTime() - hire.getTime()) / (1000 * 60 * 60 * 24)))
    : 0;
  const yearsOfService = Number((totalDaysWorked / 365.25).toFixed(2));

  // 1. Indemnización / Prestación
  let indemnityCapApplied = false;
  let indemnityCappedDailySalary = dailySalary;
  let indemnityAmount = 0;

  if (params.terminationType === 'DESPIDO_SIN_CAUSA' && totalDaysWorked > 0) {
    const cap4x = sectorDailyMin * 4;
    if (dailySalary > cap4x) {
      indemnityCapApplied = true;
      indemnityCappedDailySalary = cap4x;
    }
    const rawIndemnity = indemnityCappedDailySalary * 30 * (totalDaysWorked / 365);
    const min15Days = indemnityCappedDailySalary * 15;
    indemnityAmount = Number(Math.max(rawIndemnity, totalDaysWorked >= 30 ? min15Days : rawIndemnity).toFixed(2));
  } else if (params.terminationType === 'RENUNCIA_VOLUNTARIA' && yearsOfService >= 2) {
    const cap2x = sectorDailyMin * 2;
    if (dailySalary > cap2x) {
      indemnityCapApplied = true;
      indemnityCappedDailySalary = cap2x;
    }
    indemnityAmount = Number((indemnityCappedDailySalary * 15 * (totalDaysWorked / 365)).toFixed(2));
  }

  // 2. Salario días pendientes trabajados
  const pendingSalaryAmount = Number((dailySalary * Math.max(0, Number(params.pendingWorkedDays) || 0)).toFixed(2));

  // 3. Vacación proporcional (desde último aniversario laboral hasta fecha retiro)
  let daysSinceLastAnniversary = 0;
  if (validDates) {
    const lastAnniv = new Date(term.getFullYear(), hire.getMonth(), hire.getDate());
    if (lastAnniv > term) lastAnniv.setFullYear(lastAnniv.getFullYear() - 1);
    daysSinceLastAnniversary = Math.max(
      0,
      Math.floor((term.getTime() - lastAnniv.getTime()) / (1000 * 60 * 60 * 24))
    );
  }
  const proportionalVacationDays = Number(((15 * Math.min(365, daysSinceLastAnniversary)) / 365).toFixed(2));
  const proportionalVacationAmount = Number((dailySalary * proportionalVacationDays * 1.3).toFixed(2));

  // 4. Aguinaldo proporcional (desde el último 12 de diciembre o fecha de ingreso si es más reciente)
  let daysSinceLastDec12 = 0;
  if (validDates) {
    const lastDec12 = new Date(term.getFullYear(), 11, 12);
    if (lastDec12 > term) lastDec12.setFullYear(lastDec12.getFullYear() - 1);
    const effectiveStart = hire > lastDec12 ? hire : lastDec12;
    daysSinceLastDec12 = Math.max(
      0,
      Math.floor((term.getTime() - effectiveStart.getTime()) / (1000 * 60 * 60 * 24))
    );
  }
  const fullAguinaldoScale = yearsOfService >= 10 ? 21 : yearsOfService >= 3 ? 19 : 15;
  const proportionalAguinaldoDays = Number(
    ((fullAguinaldoScale * Math.min(365, daysSinceLastDec12)) / 365).toFixed(2)
  );
  const proportionalAguinaldoAmount = Number((dailySalary * proportionalAguinaldoDays).toFixed(2));
  const aguinaldoExemptAmount = Number(
    Math.min(proportionalAguinaldoAmount, SV_2026_LEGAL_PARAMS.aguinaldoIsrExemptCap).toFixed(2)
  );
  const aguinaldoTaxableExcess = Number(
    Math.max(0, proportionalAguinaldoAmount - SV_2026_LEGAL_PARAMS.aguinaldoIsrExemptCap).toFixed(2)
  );

  const grossTotal = Number(
    (pendingSalaryAmount + indemnityAmount + proportionalVacationAmount + proportionalAguinaldoAmount).toFixed(2)
  );
  const loansDeduction = Number(Math.max(0, Number(params.pendingLoansDeduction) || 0).toFixed(2));
  const netTotal = Number(Math.max(0, grossTotal - loansDeduction).toFixed(2));

  return {
    yearsOfService,
    totalDaysWorked,
    dailySalary: Number(dailySalary.toFixed(4)),
    indemnityCapApplied,
    indemnityCappedDailySalary: Number(indemnityCappedDailySalary.toFixed(4)),
    indemnityAmount,
    pendingSalaryAmount,
    proportionalVacationDays,
    proportionalVacationAmount,
    proportionalAguinaldoDays,
    proportionalAguinaldoAmount,
    aguinaldoExemptAmount,
    aguinaldoTaxableExcess,
    grossTotal,
    loansDeduction,
    netTotal,
  };
}

export async function loadHrAttendanceLogs(): Promise<HrAttendanceRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', HR_ATTENDANCE_LOGS_KEY)
      .maybeSingle();
    return Array.isArray(data?.value) ? (data.value as HrAttendanceRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveHrAttendanceLogs(list: HrAttendanceRecord[]): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: HR_ATTENDANCE_LOGS_KEY, value: list.slice(0, 1000) }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message };
  notifyHrUpdated();
  return { ok: true };
}

export async function loadHrOvertimeAndLeaves(): Promise<HrOvertimeOrLeaveRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', HR_OVERTIME_LEAVES_KEY)
      .maybeSingle();
    return Array.isArray(data?.value) ? (data.value as HrOvertimeOrLeaveRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveHrOvertimeAndLeaves(
  list: HrOvertimeOrLeaveRecord[]
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: HR_OVERTIME_LEAVES_KEY, value: list.slice(0, 1000) }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message };
  notifyHrUpdated();
  return { ok: true };
}

/**
 * Carga parámetros legales laborales SV editables desde system_config('hr_legal_params_sv')
 * con respaldo automático a SV_2026_LEGAL_PARAMS.
 */
export async function loadEditableHrLegalParams(): Promise<typeof SV_2026_LEGAL_PARAMS> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', HR_LEGAL_PARAMS_CONFIG_KEY)
      .maybeSingle();
    if (data?.value && typeof data.value === 'object') {
      return {
        ...SV_2026_LEGAL_PARAMS,
        ...(data.value as any),
        minimumWages: {
          ...SV_2026_LEGAL_PARAMS.minimumWages,
          ...((data.value as any).minimumWages || {}),
        },
      };
    }
  } catch {
    // fallback
  }
  return SV_2026_LEGAL_PARAMS;
}

export async function saveEditableHrLegalParams(
  overrides: Partial<Record<string, any>>
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: HR_LEGAL_PARAMS_CONFIG_KEY, value: overrides }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message };
  notifyHrUpdated();
  return { ok: true };
}
