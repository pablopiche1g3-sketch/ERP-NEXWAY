import { supabase } from '@/supabase/client';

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
export function calculateElSalvadorStatutory(grossTaxable: number, frequency: PayrollFrequency) {
  const safeGross = Math.max(0, Number(grossTaxable) || 0);
  const isssCap = frequency === 'QUINCENAL' ? 15.0 : 30.0;
  const isss = Number(Math.min(safeGross * 0.03, isssCap).toFixed(2));
  const afp = Number((safeGross * 0.0725).toFixed(2));
  const taxableRenta = Math.max(0, safeGross - isss - afp);

  let renta = 0;
  if (frequency === 'QUINCENAL') {
    // Tabla Oficial MH El Salvador — Pago Quincenal
    if (taxableRenta > 1019.05) {
      renta = 144.28 + (taxableRenta - 1019.05) * 0.30;
    } else if (taxableRenta > 447.62) {
      renta = 30.0 + (taxableRenta - 447.62) * 0.20;
    } else if (taxableRenta > 275.0) {
      renta = 8.83 + (taxableRenta - 275.0) * 0.10;
    }
  } else {
    // Tabla Oficial MH El Salvador — Pago Mensual
    if (taxableRenta > 2038.1) {
      renta = 288.57 + (taxableRenta - 2038.1) * 0.30;
    } else if (taxableRenta > 895.24) {
      renta = 60.0 + (taxableRenta - 895.24) * 0.20;
    } else if (taxableRenta > 550.0) {
      renta = 17.67 + (taxableRenta - 550.0) * 0.10;
    }
  }

  return {
    isss,
    afp,
    renta: Number(Math.max(0, renta).toFixed(2)),
  };
}

/**
 * Aportes patronales vigentes en El Salvador 2026:
 * - ISSS Patronal: 7.5% (techo $1,000/mes → máx. $75.00/mes o $37.50/quincena)
 * - AFP Patronal: 8.75%
 * - INCAF (antes INSAFORP): 1.0% (obligatorio con 10 o más empleados)
 */
export function calculateElSalvadorEmployerCost(
  grossTaxable: number,
  frequency: PayrollFrequency,
  applyIncaf = false
) {
  const safeGross = Math.max(0, Number(grossTaxable) || 0);
  const isssEmployerCap = frequency === 'QUINCENAL' ? 37.5 : 75.0;
  const isssEmployer = Number(Math.min(safeGross * 0.075, isssEmployerCap).toFixed(2));
  const afpEmployer = Number((safeGross * 0.0875).toFixed(2));
  const incafEmployer = applyIncaf ? Number((safeGross * 0.01).toFixed(2)) : 0;
  return {
    isssEmployer,
    afpEmployer,
    incafEmployer,
    totalEmployerTaxes: Number((isssEmployer + afpEmployer + incafEmployer).toFixed(2)),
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
 * Asiento Contable en Partida Doble al procesar Planilla de Nómina.
 * Debe: 6103 (Sueldos y Prestaciones) = Bruto + Horas Extra + Comisiones/Bonos
 * Haber: 2105 (Retenciones Laborales e ISR) = ISSS + AFP + ISR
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
}): Promise<string | null> {
  const gross = Number(params.grossTotal.toFixed(2));
  if (gross <= 0) return null;

  const retentions = Number(params.retentionsTotal.toFixed(2));
  const loans = Number(params.loansTotal.toFixed(2));
  const otherDed = Number(params.otherDeductionsTotal.toFixed(2));
  // Asegurar cuadre exacto al centavo contra el total bruto
  const computedNet = Number(Math.max(0, gross - retentions - loans - otherDed).toFixed(2));

  const description = `Planilla ${params.frequency} [${params.folio}] · Período ${params.period} (ISSS/AFP/ISR $${retentions.toFixed(2)}, Préstamos $${loans.toFixed(2)}, Neto $${computedNet.toFixed(2)})`;

  const { data: insertedJ, error: jErr } = await supabase
    .from('journal')
    .insert({
      description,
      type: 'Avanzado',
      amount: gross,
      created_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (jErr || !insertedJ) throw jErr || new Error('No se pudo crear la partida contable de planilla.');

  const lines: Array<{ journal_id: string; account_code: string; debit: number; credit: number }> = [
    { journal_id: insertedJ.id, account_code: '6103', debit: gross, credit: 0 },
  ];

  if (retentions > 0) {
    lines.push({ journal_id: insertedJ.id, account_code: '2105', debit: 0, credit: retentions });
  }
  if (loans > 0) {
    lines.push({ journal_id: insertedJ.id, account_code: '1103', debit: 0, credit: loans });
  }
  if (otherDed > 0) {
    lines.push({ journal_id: insertedJ.id, account_code: '4103', debit: 0, credit: otherDed });
  }
  if (computedNet > 0) {
    lines.push({ journal_id: insertedJ.id, account_code: params.paymentAccount, debit: 0, credit: computedNet });
  }

  const { error: lErr } = await supabase.from('journal_lines').insert(lines);
  if (lErr) {
    // Rollback atómico de la cabecera de diario para no dejar partidas huérfanas
    await supabase.from('journal').delete().eq('id', insertedJ.id);
    throw lErr;
  }

  return String(insertedJ.id);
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

  const { data: insertedJ, error: jErr } = await supabase
    .from('journal')
    .insert({
      description: `Préstamo a Empleado · ${params.employeeLabel} (${params.installmentsCount} cuotas, fin ${params.endDate}) — ${params.reason}`,
      type: 'Avanzado',
      amount: amt,
      created_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (jErr || !insertedJ) throw jErr || new Error('No se pudo registrar asiento del préstamo.');

  const { error: lErr } = await supabase.from('journal_lines').insert([
    { journal_id: insertedJ.id, account_code: '1103', debit: amt, credit: 0 },
    { journal_id: insertedJ.id, account_code: params.paymentAccount, debit: 0, credit: amt },
  ]);
  if (lErr) throw lErr;

  return String(insertedJ.id);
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

  const { data: insertedJ, error: jErr } = await supabase
    .from('journal')
    .insert({
      description: `Abono / Liquidación Préstamo Empleado · ${params.employeeLabel}`,
      type: 'Avanzado',
      amount: amt,
      created_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (jErr || !insertedJ) throw jErr || new Error('No se pudo registrar asiento del abono.');

  const { error: lErr } = await supabase.from('journal_lines').insert([
    { journal_id: insertedJ.id, account_code: params.paymentAccount, debit: amt, credit: 0 },
    { journal_id: insertedJ.id, account_code: '1103', debit: 0, credit: amt },
  ]);
  if (lErr) throw lErr;

  return String(insertedJ.id);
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

  const { data: insertedJ, error: jErr } = await supabase
    .from('journal')
    .insert({
      description: `Pago Comisión / Bono · ${params.employeeLabel} (${params.period}) — ${params.reason}`,
      type: 'Avanzado',
      amount: amt,
      created_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (jErr || !insertedJ) throw jErr || new Error('No se pudo registrar asiento de comisión.');

  const { error: lErr } = await supabase.from('journal_lines').insert([
    { journal_id: insertedJ.id, account_code: '6102', debit: amt, credit: 0 },
    { journal_id: insertedJ.id, account_code: params.paymentAccount, debit: 0, credit: amt },
  ]);
  if (lErr) throw lErr;

  return String(insertedJ.id);
}

export function formatFriendlyDateEs(ymd?: string): string {
  if (!ymd) return 'N/A';
  const [y, m, d] = ymd.slice(0, 10).split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-SV', { day: '2-digit', month: 'short', year: 'numeric' });
}
