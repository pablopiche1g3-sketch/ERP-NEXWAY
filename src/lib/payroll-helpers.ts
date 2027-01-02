import { supabase } from '@/supabase/client';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';
import { getActiveHrLegalParams } from '@/lib/hr-legal-params-store';

export type PayrollFrequency = 'QUINCENAL' | 'MENSUAL';
export type PayrollPaymentAccount = '1102' | '1101'; // 1102 Bancos, 1101 Efectivo

export interface LoanScheduleRow {
  installmentNumber: number;
  dueDate: string; // YYYY-MM-DD
  amount: number;
  remainingBalance: number;
}

export interface LoanPlanSummary {
  totalAmount: number;
  installmentAmount: number;
  frequency: PayrollFrequency;
  startDate: string;
  totalInstallments: number;
  lastInstallmentAmount: number;
  endDate: string;
  schedule: LoanScheduleRow[];
}

export interface PayrollRunEmployeeDetail {
  profile_id: string;
  employee_email: string;
  employee_name: string;
  role: string;
  baseSalary: number;
  overtimeBonus: number;
  commissionsBonus: number;
  otherDeductions: number;
  isss: number;
  afp: number;
  renta: number;
  loanDeduction: number;
  netPaid: number;
}

export interface PayrollRunRecord {
  id: string;
  folio: string;
  period: string;
  frequency: PayrollFrequency;
  paymentAccount: PayrollPaymentAccount;
  processedAt: string;
  processedBy: string;
  journalId?: string | null;
  status: 'PAGADA' | 'ANULADA';
  totals: {
    gross: number;
    overtime: number;
    commissions: number;
    isss: number;
    afp: number;
    renta: number;
    loans: number;
    otherDeductions: number;
    net: number;
    employeesCount: number;
    employerIsss?: number;
    employerAfp?: number;
    employerIncaf?: number;
    employerTotal?: number;
  };
  loanDeductionsApplied: Array<{ loanId: string; amount: number }>;
  bonusIdsPaid: string[];
  details: PayrollRunEmployeeDetail[];
}

export interface CommissionGoalConfig {
  profile_id: string;
  employee_email: string;
  employee_name: string;
  monthlyGoal: number;
  commissionPct: number;
  requireFullGoal: boolean; // true = solo si alcanza >= 100% de la meta; false = sobre total vendido
  updatedAt: string;
}

/**
 * Devuelve la próxima fecha quincenal (día 15 o último día del mes) a partir de una fecha dada.
 */
export function getNextQuincenaDate(fromDate = new Date()): string {
  const year = fromDate.getFullYear();
  const month = fromDate.getMonth();
  const day = fromDate.getDate();

  if (day <= 15) {
    return formatYmd(year, month, 15);
  }
  const lastDay = new Date(year, month + 1, 0).getDate();
  return formatYmd(year, month, lastDay);
}

function formatYmd(year: number, monthZeroIdx: number, day: number): string {
  const m = String(monthZeroIdx + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

/**
 * Avanza 1 período (quincena calendario 15 / fin de mes, o 1 mes calendario).
 */
export function advancePayPeriodDate(ymd: string, frequency: PayrollFrequency): string {
  const [yStr, mStr, dStr] = ymd.split('-');
  const year = parseInt(yStr, 10) || new Date().getFullYear();
  const month = (parseInt(mStr, 10) || 1) - 1;
  const day = parseInt(dStr, 10) || 15;

  if (frequency === 'MENSUAL') {
    const nextMonthDate = new Date(year, month + 1, 1);
    const maxDay = new Date(nextMonthDate.getFullYear(), nextMonthDate.getMonth() + 1, 0).getDate();
    return formatYmd(nextMonthDate.getFullYear(), nextMonthDate.getMonth(), Math.min(day, maxDay));
  }

  // Quincenal: si está en <= 15 pasa al último día del mismo mes; si > 15 pasa al día 15 del mes siguiente
  if (day <= 15) {
    const lastDay = new Date(year, month + 1, 0).getDate();
    return formatYmd(year, month, lastDay);
  }
  const nextMonthDate = new Date(year, month + 1, 1);
  return formatYmd(nextMonthDate.getFullYear(), nextMonthDate.getMonth(), 15);
}

/**
 * Genera el plan explícito de cuotas de un préstamo (por quincena o mensual) y su fecha exacta de finalización.
 */
export function buildLoanSchedule(params: {
  totalAmount: number;
  installmentAmount: number;
  frequency: PayrollFrequency;
  startDate: string;
}): LoanPlanSummary {
  const totalAmount = Math.max(0, Number(params.totalAmount) || 0);
  const installmentAmount = Math.max(0.01, Number(params.installmentAmount) || totalAmount || 1);
  const frequency = params.frequency || 'QUINCENAL';
  const startDate = params.startDate || getNextQuincenaDate();

  if (totalAmount <= 0) {
    return {
      totalAmount: 0,
      installmentAmount,
      frequency,
      startDate,
      totalInstallments: 0,
      lastInstallmentAmount: 0,
      endDate: startDate,
      schedule: [],
    };
  }

  const schedule: LoanScheduleRow[] = [];
  let remaining = Number(totalAmount.toFixed(2));
  let currentDate = startDate;
  let idx = 1;
  const maxSafety = 120;

  while (remaining > 0.009 && idx <= maxSafety) {
    const pay = Number(Math.min(installmentAmount, remaining).toFixed(2));
    remaining = Number(Math.max(0, remaining - pay).toFixed(2));
    schedule.push({
      installmentNumber: idx,
      dueDate: currentDate,
      amount: pay,
      remainingBalance: remaining,
    });
    if (remaining > 0.009) {
      currentDate = advancePayPeriodDate(currentDate, frequency);
    }
    idx++;
  }

  const lastRow = schedule[schedule.length - 1];
  return {
    totalAmount: Number(totalAmount.toFixed(2)),
    installmentAmount: Number(installmentAmount.toFixed(2)),
    frequency,
    startDate,
    totalInstallments: schedule.length,
    lastInstallmentAmount: lastRow ? lastRow.amount : 0,
    endDate: lastRow ? lastRow.dueDate : startDate,
    schedule,
  };
}

/**
 * Cálculo de deducciones legales de El Salvador (ISSS, AFP, ISR) adaptado a modalidad Quincenal o Mensual.
 */
function roundMoney2(n: number): number {
  const val = Number(n || 0);
  const sign = val < 0 ? -1 : 1;
  return (sign * Math.round((Math.abs(val) + 1e-9) * 100)) / 100;
}

export function calculateElSalvadorStatutory(grossTaxable: number, frequency: PayrollFrequency) {
  const cfg = getActiveHrLegalParams();
  const safeGross = Math.max(0, Number(grossTaxable) || 0);
  const monthlyIsssCap = Number(cfg.isssMonthlyCapSalary || 1000) * Number(cfg.isssEmployeeRate || 0.03);
  const isssCap = frequency === 'QUINCENAL' ? monthlyIsssCap / 2 : monthlyIsssCap;
  const isss = roundMoney2(Math.min(safeGross * Number(cfg.isssEmployeeRate || 0.03), isssCap));
  const afp = roundMoney2(safeGross * Number(cfg.afpEmployeeRate || 0.0725));
  const taxableRenta = Math.max(0, roundMoney2(safeGross - isss - afp));

  const exemptMonthly = Number(cfg.isrMonthlyExemptThreshold ?? 550);
  const tramo2MaxMonthly = Number(cfg.isrTramo2MaxMonthly ?? 895.24);
  const tramo2Rate = Number(cfg.isrTramo2Rate ?? 0.10);
  const tramo2FixedMonthly = Number(cfg.isrTramo2FixedMonthly ?? 17.67);
  const tramo3MaxMonthly = Number(cfg.isrTramo3MaxMonthly ?? 2038.1);
  const tramo3Rate = Number(cfg.isrTramo3Rate ?? 0.20);
  const tramo3FixedMonthly = Number(cfg.isrTramo3FixedMonthly ?? 60.0);
  const tramo4Rate = Number(cfg.isrTramo4Rate ?? 0.30);
  const tramo4FixedMonthly = Number(cfg.isrTramo4FixedMonthly ?? 288.57);

  const div = frequency === 'QUINCENAL' ? 2 : 1;
  const t1Max = roundMoney2(exemptMonthly / div);
  const t2Max = roundMoney2(tramo2MaxMonthly / div);
  const t3Max = roundMoney2(tramo3MaxMonthly / div);
  const t2Fixed = roundMoney2(tramo2FixedMonthly / div);
  const t3Fixed = roundMoney2(tramo3FixedMonthly / div);
  const t4Fixed = roundMoney2(tramo4FixedMonthly / div);

  let renta = 0;
  // Tabla MH El Salvador (tramos editables en Parámetros de Ley; quincenal = mensual / 2)
  if (taxableRenta > t3Max) {
    renta = t4Fixed + (taxableRenta - t3Max) * tramo4Rate;
  } else if (taxableRenta > t2Max) {
    renta = t3Fixed + (taxableRenta - t2Max) * tramo3Rate;
  } else if (taxableRenta > t1Max) {
    renta = t2Fixed + (taxableRenta - t1Max) * tramo2Rate;
  }

  return {
    isss,
    afp,
    renta: roundMoney2(Math.max(0, renta)),
  };
}

/**
 * Aportes patronales vigentes en El Salvador (lee parámetros activos de `hr_legal_params_sv`).
 */
export function calculateElSalvadorEmployerCost(
  grossTaxable: number,
  frequency: PayrollFrequency,
  applyIncaf = false
) {
  const cfg = getActiveHrLegalParams();
  const safeGross = Math.max(0, Number(grossTaxable) || 0);
  const monthlyCap = Number(cfg.isssMonthlyCapSalary || 1000) * Number(cfg.isssEmployerRate || 0.075);
  const isssEmployerCap = frequency === 'QUINCENAL' ? monthlyCap / 2 : monthlyCap;
  const isssEmployer = roundMoney2(Math.min(safeGross * Number(cfg.isssEmployerRate || 0.075), isssEmployerCap));
  const afpEmployer = roundMoney2(safeGross * Number(cfg.afpEmployerRate || 0.0875));
  const incafEmployer = applyIncaf ? roundMoney2(safeGross * Number(cfg.incafEmployerRate || 0.01)) : 0;
  return {
    isssEmployer,
    afpEmployer,
    incafEmployer,
    totalEmployerTaxes: roundMoney2(isssEmployer + afpEmployer + incafEmployer),
  };
}

/**
 * Verifica si el mes tributario de una fecha ya fue cerrado en Contabilidad (`accounting_closed_periods`).
 */
export async function isAccountingPeriodClosedForDate(dateLike: Date = new Date()): Promise<{ closed: boolean; periodKey: string }> {
  const y = dateLike.getFullYear().toString();
  const m = String(dateLike.getMonth() + 1).padStart(2, '0');
  const periodKey = `${y}-${m}`;
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', 'accounting_closed_periods')
      .maybeSingle();
    const closedMap = (data?.value && typeof data.value === 'object' ? data.value : {}) as Record<string, any>;
    return { closed: Boolean(closedMap[periodKey]), periodKey };
  } catch {
    return { closed: false, periodKey };
  }
}

/**
 * Asiento Contable en Partida Doble al procesar Planilla de Nómina (incluyendo Aportes Patronales SV).
 * Debe: 6103 (Sueldos y Salarios) = Bruto + Horas Extra + Comisiones/Bonos
 * Debe: 6104 (Cuotas Patronales ISSS/AFP/INCAF) = Aportes patronales de ley (si > 0)
 * Haber: 2105 (Retenciones y Aportes por Pagar) = (ISSS/AFP/ISR empleado) + (ISSS/AFP/INCAF patronal)
 * Haber: 1103 (Recuperación Préstamos a Empleados) = Cuotas descontadas
 * Haber: 4103 (Otros Descuentos / Recuperaciones) = Otros descuentos si existen
 * Haber: 1102/1101 (Bancos o Efectivo) = Neto Pagado
 */
export async function postPayrollAccountingEntry(params: {
  folio: string;
  period: string;
  frequency: PayrollFrequency;
  paymentAccount: PayrollPaymentAccount;
  grossTotal: number;
  retentionsTotal: number;
  loansTotal: number;
  otherDeductionsTotal: number;
  netPaidTotal: number;
  employerIsssTotal?: number;
  employerAfpTotal?: number;
  employerIncafTotal?: number;
}): Promise<string | null> {
  const gross = Number(params.grossTotal.toFixed(2));
  if (gross <= 0) return null;

  const retentions = Number(params.retentionsTotal.toFixed(2));
  const loans = Number(params.loansTotal.toFixed(2));
  const otherDed = Number(params.otherDeductionsTotal.toFixed(2));
  const empIsss = Number(Math.max(0, Number(params.employerIsssTotal || 0)).toFixed(2));
  const empAfp = Number(Math.max(0, Number(params.employerAfpTotal || 0)).toFixed(2));
  const empIncaf = Number(Math.max(0, Number(params.employerIncafTotal || 0)).toFixed(2));
  const employerTotal = Number((empIsss + empAfp + empIncaf).toFixed(2));

  // Asegurar cuadre exacto al centavo contra el total bruto + aportes patronales
  const computedNet = Number(Math.max(0, gross - retentions - loans - otherDed).toFixed(2));
  const totalPayableTaxes = Number((retentions + employerTotal).toFixed(2));
  const totalEntryAmount = Number((gross + employerTotal).toFixed(2));

  const employerNote =
    employerTotal > 0
      ? `, Patronal $${employerTotal.toFixed(2)} (ISSS $${empIsss.toFixed(2)} / AFP $${empAfp.toFixed(2)}${empIncaf > 0 ? ` / INCAF $${empIncaf.toFixed(2)}` : ''})`
      : '';
  const description = `Planilla ${params.frequency} [${params.folio}] · Período ${params.period} (Retenciones $${retentions.toFixed(2)}${employerNote}, Préstamos $${loans.toFixed(2)}, Neto $${computedNet.toFixed(2)})`;

  const lines: Array<{ account_code: string; account_name: string; debit: number; credit: number }> = [
    { account_code: '6103', account_name: 'Sueldos y Salarios', debit: gross, credit: 0 },
  ];

  if (employerTotal > 0) {
    lines.push({
      account_code: '6104',
      account_name: 'Cuotas Patronales ISSS / AFP / INCAF',
      debit: employerTotal,
      credit: 0,
    });
  }
  if (totalPayableTaxes > 0) {
    lines.push({
      account_code: '2105',
      account_name: 'Retenciones y Aportes Patronales por Pagar',
      debit: 0,
      credit: totalPayableTaxes,
    });
  }
  if (loans > 0) {
    lines.push({ account_code: '1103', account_name: 'Cuentas por Cobrar Empleados', debit: 0, credit: loans });
  }
  if (otherDed > 0) {
    lines.push({ account_code: '4103', account_name: 'Otras Deducciones / Recuperaciones', debit: 0, credit: otherDed });
  }
  if (computedNet > 0) {
    lines.push({ account_code: params.paymentAccount, account_name: 'Efectivo / Bancos', debit: 0, credit: computedNet });
  }

  const res = await postDoubleEntryJournal({
    description,
    amount: totalEntryAmount,
    type: 'Avanzado',
    lines,
  });
  if (!res.success || !res.journalId) {
    throw (res.error as any) || new Error('No se pudo crear la partida contable de planilla.');
  }
  return String(res.journalId);
}

/**
 * Asiento Contable al otorgar Préstamo a Empleado:
 * Debe 1103 (Cuentas por Cobrar / Préstamo Empleado) / Haber 1102 o 1101
 */
export async function postLoanDisbursementAccountingEntry(params: {
  employeeLabel: string;
  amount: number;
  paymentAccount: PayrollPaymentAccount;
  reason: string;
  installmentsCount: number;
  endDate: string;
}): Promise<string | null> {
  const amt = Number(params.amount.toFixed(2));
  if (amt <= 0) return null;

  const res = await postDoubleEntryJournal({
    description: `Préstamo a Empleado · ${params.employeeLabel} (${params.installmentsCount} cuotas, fin ${params.endDate}) — ${params.reason}`,
    type: 'Avanzado',
    amount: amt,
    lines: [
      { account_code: '1103', account_name: 'Préstamos a Empleados', debit: amt, credit: 0 },
      { account_code: params.paymentAccount, account_name: 'Efectivo / Bancos', debit: 0, credit: amt },
    ],
  });
  if (!res.success || !res.journalId) {
    throw (res.error as any) || new Error('No se pudo registrar asiento del préstamo.');
  }
  return String(res.journalId);
}

/**
 * Asiento Contable de Abono Extra / Liquidación directa de Préstamo de Empleado:
 * Debe 1101/1102 / Haber 1103
 */
export async function postLoanExtraPaymentAccountingEntry(params: {
  employeeLabel: string;
  amount: number;
  paymentAccount: PayrollPaymentAccount;
}): Promise<string | null> {
  const amt = Number(params.amount.toFixed(2));
  if (amt <= 0) return null;

  const res = await postDoubleEntryJournal({
    description: `Abono / Liquidación Préstamo Empleado · ${params.employeeLabel}`,
    type: 'Avanzado',
    amount: amt,
    lines: [
      { account_code: params.paymentAccount, account_name: 'Efectivo / Bancos', debit: amt, credit: 0 },
      { account_code: '1103', account_name: 'Préstamos a Empleados', debit: 0, credit: amt },
    ],
  });
  if (!res.success || !res.journalId) {
    throw (res.error as any) || new Error('No se pudo registrar asiento del abono.');
  }
  return String(res.journalId);
}

/**
 * Asiento Contable de Pago Directo de Comisión / Bonificación:
 * Debe 6102 (Gastos de Venta y Distribución — Comisiones) / Haber 1102 o 1101
 */
export async function postCommissionDirectAccountingEntry(params: {
  employeeLabel: string;
  amount: number;
  paymentAccount: PayrollPaymentAccount;
  reason: string;
  period: string;
}): Promise<string | null> {
  const amt = Number(params.amount.toFixed(2));
  if (amt <= 0) return null;

  const res = await postDoubleEntryJournal({
    description: `Pago Comisión / Bono · ${params.employeeLabel} (${params.period}) — ${params.reason}`,
    type: 'Avanzado',
    amount: amt,
    lines: [
      { account_code: '6102', account_name: 'Gastos de Venta — Comisiones', debit: amt, credit: 0 },
      { account_code: params.paymentAccount, account_name: 'Efectivo / Bancos', debit: 0, credit: amt },
    ],
  });
  if (!res.success || !res.journalId) {
    throw (res.error as any) || new Error('No se pudo registrar asiento de comisión.');
  }
  return String(res.journalId);
}

export function formatFriendlyDateEs(ymd?: string): string {
  if (!ymd) return 'N/A';
  const [y, m, d] = ymd.slice(0, 10).split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-SV', { day: '2-digit', month: 'short', year: 'numeric' });
}
