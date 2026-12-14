import { supabase } from '@/supabase/client';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';
import { adjustBankAccountBalance } from '@/lib/treasury-documents';
import { logAuditEvent } from '@/lib/audit-trail';

export const BANK_REMITTANCES_CONFIG_KEY = 'bank_remittances_registry';

export type RemittanceReviewStatus = 'PENDIENTE_REVISION' | 'APROBADO' | 'OBSERVADO';

export interface NormalizedDailyClosing {
  date: string; // YYYY-MM-DD
  closedBy: string;
  cashFloat: number;
  systemCashSales: number;
  physicalCashFound: number;
  expenses: number;
  deliveryCashCounted: number;
  deliveryCashExpected: number;
  cashDifference: number;
  systemCardSales: number;
  physicalCardFound: number;
  cardDifference: number;
  systemCheckSales: number;
  physicalCheckFound: number;
  checkDifference: number;
  systemTransferSales: number;
  physicalTransferFound: number;
  transferDifference: number;
  systemCreditSales: number;
  physicalCreditFound: number;
  creditDifference: number;
  /** Monto físico remesable al banco: Efectivo neto a entregar + Cheques */
  remittableTotal: number;
  /** Monto que ingresa directo a banco sin pasar por boleta física: Tarjetas POS + Transferencias */
  directBankTotal: number;
  /** Venta total reportada en el cierre (Efectivo + Tarjeta + Cheque + Transferencia + Crédito) */
  grossClosingTotal: number;
  closingNote: string;
  incomingCashier?: string;
}

export interface BankRemittanceRecord {
  id: string;
  code: string; // REM-YYYYMMDD-XXX
  closingDates: string[]; // Fechas YYYY-MM-DD cubiertas
  bankAccountId: string;
  bankAccountName: string;
  bankAccountNumber?: string;
  depositDate: string; // YYYY-MM-DD
  voucherNumber: string; // Nº de boleta bancaria
  depositedBy: string;
  expectedCash: number;
  expectedChecks: number;
  expectedTotal: number;
  depositedAmount: number;
  difference: number; // depositedAmount - expectedTotal
  notes?: string;
  createdAt: string;
  createdBy: string;
  journalId?: string | null;
  reviewStatus: RemittanceReviewStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export type TwoDayPresetKey =
  | 'last_2_days'
  | 'lun_mar'
  | 'mie_jue'
  | 'vie_sab'
  | 'this_week'
  | 'last_14_days';

const round2 = (n: number) => Number((Number(n || 0)).toFixed(2));

export function toLocalIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatClosingDateEs(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((x) => !Number.isFinite(x))) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString('es-SV', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Calcula rangos de fechas para bloques rápidos de 2 días (ej. Lun–Mar para revisar el Miércoles).
 */
export function getTwoDayPresetRange(
  preset: TwoDayPresetKey,
  availableClosingDates: string[] = []
): { from: string; to: string; label: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Lunes de la semana actual (lunes = 0 ... domingo = 6)
  const dayOfWeek = (today.getDay() + 6) % 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - dayOfWeek);

  const shiftDays = (base: Date, days: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    return d;
  };

  if (preset === 'last_2_days') {
    if (availableClosingDates.length >= 2) {
      const sorted = [...availableClosingDates].sort().reverse();
      return {
        from: sorted[1],
        to: sorted[0],
        label: 'Últimos 2 días cerrados',
      };
    }
    return {
      from: toLocalIsoDate(shiftDays(today, -2)),
      to: toLocalIsoDate(shiftDays(today, -1)),
      label: 'Últimos 2 días',
    };
  }

  if (preset === 'lun_mar') {
    const targetMon = dayOfWeek < 1 ? shiftDays(monday, -7) : monday;
    return {
      from: toLocalIsoDate(targetMon),
      to: toLocalIsoDate(shiftDays(targetMon, 1)),
      label: 'Bloque Lunes – Martes',
    };
  }

  if (preset === 'mie_jue') {
    const targetWed = dayOfWeek < 3 ? shiftDays(monday, -5) : shiftDays(monday, 2);
    return {
      from: toLocalIsoDate(targetWed),
      to: toLocalIsoDate(shiftDays(targetWed, 1)),
      label: 'Bloque Miércoles – Jueves',
    };
  }

  if (preset === 'vie_sab') {
    const targetFri = dayOfWeek < 5 ? shiftDays(monday, -3) : shiftDays(monday, 4);
    return {
      from: toLocalIsoDate(targetFri),
      to: toLocalIsoDate(shiftDays(targetFri, 1)),
      label: 'Bloque Viernes – Sábado',
    };
  }

  if (preset === 'this_week') {
    return {
      from: toLocalIsoDate(monday),
      to: toLocalIsoDate(today),
      label: 'Semana Actual',
    };
  }

  return {
    from: toLocalIsoDate(shiftDays(today, -13)),
    to: toLocalIsoDate(today),
    label: 'Últimos 14 días',
  };
}

export function normalizeDailyClosingRow(row: any): NormalizedDailyClosing {
  const meta =
    row?.denominations && typeof row.denominations === 'object' && row.denominations._meta
      ? row.denominations._meta
      : {};

  const cashFloat = round2(Number(row?.cash_float ?? meta.base_float_counted ?? 0));
  const physicalCashFound = round2(Number(row?.physical_cash_found ?? 0));
  const systemCashSales = round2(Number(row?.system_cash_sales ?? 0));
  const expenses = round2(Number(row?.expenses ?? 0));
  const cashDifference = round2(Number(row?.difference ?? 0));

  const deliveryCashCounted = round2(
    meta.delivery_cash_counted !== undefined && meta.delivery_cash_counted !== null
      ? Number(meta.delivery_cash_counted)
      : Math.max(0, physicalCashFound - cashFloat)
  );
  const deliveryCashExpected = round2(
    meta.delivery_cash_expected !== undefined && meta.delivery_cash_expected !== null
      ? Number(meta.delivery_cash_expected)
      : Math.max(0, systemCashSales - expenses)
  );

  const systemCardSales = round2(Number(row?.system_card_sales ?? 0));
  const physicalCardFound = round2(Number(row?.physical_card_found ?? systemCardSales));
  const cardDifference = round2(Number(row?.card_difference ?? 0));

  const systemCheckSales = round2(Number(row?.system_check_sales ?? 0));
  const physicalCheckFound = round2(Number(row?.physical_check_found ?? systemCheckSales));
  const checkDifference = round2(Number(row?.check_difference ?? 0));

  const systemTransferSales = round2(Number(row?.system_transfer_sales ?? 0));
  const physicalTransferFound = round2(Number(row?.physical_transfer_found ?? systemTransferSales));
  const transferDifference = round2(Number(row?.transfer_difference ?? 0));

  const systemCreditSales = round2(Number(row?.system_credit_sales ?? 0));
  const physicalCreditFound = round2(Number(row?.physical_credit_found ?? systemCreditSales));
  const creditDifference = round2(Number(row?.credit_difference ?? 0));

  const remittableTotal = round2(deliveryCashCounted + physicalCheckFound);
  const directBankTotal = round2(physicalCardFound + physicalTransferFound);
  const grossClosingTotal = round2(
    systemCashSales + systemCardSales + systemCheckSales + systemTransferSales + systemCreditSales
  );

  return {
    date: String(row?.date || '').slice(0, 10),
    closedBy: String(row?.closed_by || 'Cajero'),
    cashFloat,
    systemCashSales,
    physicalCashFound,
    expenses,
    deliveryCashCounted,
    deliveryCashExpected,
    cashDifference,
    systemCardSales,
    physicalCardFound,
    cardDifference,
    systemCheckSales,
    physicalCheckFound,
    checkDifference,
    systemTransferSales,
    physicalTransferFound,
    transferDifference,
    systemCreditSales,
    physicalCreditFound,
    creditDifference,
    remittableTotal,
    directBankTotal,
    grossClosingTotal,
    closingNote: String(meta.closing_note || ''),
    incomingCashier: meta.incoming_cashier ? String(meta.incoming_cashier) : undefined,
  };
}

export async function loadDailyClosingsForRemittance(limit = 90): Promise<NormalizedDailyClosing[]> {
  try {
    const { data, error } = await supabase
      .from('daily_closings')
      .select('*')
      .order('date', { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(data)) return [];
    return data
      .filter((r: any) => r && r.date)
      .map(normalizeDailyClosingRow);
  } catch (err) {
    console.error('Error cargando daily_closings para remesas:', err);
    return [];
  }
}

export async function loadBankRemittances(): Promise<BankRemittanceRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', BANK_REMITTANCES_CONFIG_KEY)
      .maybeSingle();

    if (Array.isArray(data?.value)) {
      return (data.value as BankRemittanceRecord[]).sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      );
    }
    return [];
  } catch (err) {
    console.error('Error cargando registro de remesas:', err);
    return [];
  }
}

export async function saveBankRemittances(records: BankRemittanceRecord[]): Promise<void> {
  const trimmed = records.slice(0, 400);
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: BANK_REMITTANCES_CONFIG_KEY, value: trimmed }, { onConflict: 'key' });
  if (error) throw error;
}

/**
 * Devuelve un mapa de fecha YYYY-MM-DD -> Remesa que cubrió esa fecha (para bloquear duplicados).
 */
export function mapRemittanceByClosingDate(
  remittances: BankRemittanceRecord[]
): Record<string, BankRemittanceRecord> {
  const map: Record<string, BankRemittanceRecord> = {};
  for (const rem of remittances) {
    for (const dt of rem.closingDates || []) {
      const key = String(dt).slice(0, 10);
      if (key && !map[key]) {
        map[key] = rem;
      }
    }
  }
  return map;
}

export interface RegisterRemittanceInput {
  closings: NormalizedDailyClosing[];
  bankAccountId: string;
  bankAccountName: string;
  bankAccountNumber?: string;
  depositDate: string;
  voucherNumber: string;
  depositedBy: string;
  depositedAmount: number;
  notes?: string;
  createdBy: string;
}

export async function registerBankRemittance(
  input: RegisterRemittanceInput
): Promise<BankRemittanceRecord> {
  if (!input.closings.length) {
    throw new Error('Selecciona al menos un día de cierre para remesar.');
  }
  if (!input.voucherNumber.trim()) {
    throw new Error('Ingresa el número de boleta o comprobante bancario.');
  }
  if (!Number.isFinite(input.depositedAmount) || input.depositedAmount <= 0) {
    throw new Error('El monto depositado debe ser mayor a $0.00.');
  }

  const existing = await loadBankRemittances();
  const alreadyMapped = mapRemittanceByClosingDate(existing);

  const selectedDates = [...input.closings.map((c) => c.date)].sort();
  const duplicated = selectedDates.filter((d) => Boolean(alreadyMapped[d]));
  if (duplicated.length > 0) {
    throw new Error(
      `Las fecha(s) ${duplicated.join(', ')} ya pertenecen a la remesa ${alreadyMapped[duplicated[0]].code}.`
    );
  }

  const expectedCash = round2(input.closings.reduce((s, c) => s + c.deliveryCashCounted, 0));
  const expectedChecks = round2(input.closings.reduce((s, c) => s + c.physicalCheckFound, 0));
  const expectedTotal = round2(expectedCash + expectedChecks);
  const depositedAmount = round2(input.depositedAmount);
  const difference = round2(depositedAmount - expectedTotal);

  const dateStamp = input.depositDate.replace(/-/g, '') || toLocalIsoDate(new Date()).replace(/-/g, '');
  const seq = String(existing.length + 1).padStart(3, '0');
  const code = `REM-${dateStamp}-${seq}`;

  const bankLabel = input.bankAccountNumber
    ? `${input.bankAccountName} (${input.bankAccountNumber})`
    : input.bankAccountName;

  const datesLabel =
    selectedDates.length === 1
      ? selectedDates[0]
      : `${selectedDates[0]} a ${selectedDates[selectedDates.length - 1]}`;

  // 1. Asiento Contable Doble Entrada: Débito 1102 Bancos / Crédito 1101 Caja General
  const diffSuffix =
    Math.abs(difference) >= 0.01
      ? ` | Dif. Remesa: ${difference > 0 ? '+' : '-'}$${Math.abs(difference).toFixed(2)}`
      : '';

  const journalRes = await postDoubleEntryJournal({
    description: `[${code}] Remesa Bancaria (${datesLabel}) · Boleta #${input.voucherNumber.trim()} · ${bankLabel}${diffSuffix}`,
    amount: depositedAmount,
    type: 'Ingreso',
    lines: [
      {
        account_code: '1102',
        account_name: `Bancos — ${input.bankAccountName}`,
        debit: depositedAmount,
        credit: 0,
      },
      {
        account_code: '1101',
        account_name: 'Caja General (Depósito de Cierres)',
        debit: 0,
        credit: depositedAmount,
      },
    ],
  });

  // 2. Actualizar saldo de cuenta bancaria en Finanzas
  if (input.bankAccountId && input.bankAccountId !== 'none') {
    await adjustBankAccountBalance(input.bankAccountId, depositedAmount);
  }

  // 3. Persistir lote en system_config (bank_remittances_registry)
  const record: BankRemittanceRecord = {
    id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    code,
    closingDates: selectedDates,
    bankAccountId: input.bankAccountId,
    bankAccountName: input.bankAccountName,
    bankAccountNumber: input.bankAccountNumber,
    depositDate: input.depositDate,
    voucherNumber: input.voucherNumber.trim(),
    depositedBy: input.depositedBy.trim() || input.createdBy,
    expectedCash,
    expectedChecks,
    expectedTotal,
    depositedAmount,
    difference,
    notes: input.notes?.trim() || '',
    createdAt: new Date().toISOString(),
    createdBy: input.createdBy,
    journalId: journalRes?.journalId || null,
    reviewStatus: 'PENDIENTE_REVISION',
  };

  await saveBankRemittances([record, ...existing]);

  // 4. Bitácora de Auditoría
  await logAuditEvent({
    module: 'FINANZAS',
    action: 'REGISTRAR_REMESA_BANCARIA',
    entity: code,
    summary: `Remesa ${code} por $${depositedAmount.toFixed(2)} (Boleta #${record.voucherNumber}) a ${bankLabel} cubriendo ${selectedDates.length} cierre(s): ${datesLabel}.${diffSuffix}`,
    userEmail: input.createdBy,
    severity: Math.abs(difference) >= 0.01 ? 'WARNING' : 'INFO',
  });

  return record;
}

export async function updateRemittanceExecutiveReview(params: {
  remittanceId: string;
  status: RemittanceReviewStatus;
  reviewedBy: string;
  reviewNote?: string;
}): Promise<BankRemittanceRecord[]> {
  const existing = await loadBankRemittances();
  const target = existing.find((r) => r.id === params.remittanceId);
  if (!target) throw new Error('No se encontró la remesa seleccionada.');

  const next = existing.map((r) =>
    r.id === params.remittanceId
      ? {
          ...r,
          reviewStatus: params.status,
          reviewedBy: params.reviewedBy,
          reviewedAt: new Date().toISOString(),
          reviewNote: params.reviewNote?.trim() || r.reviewNote || '',
        }
      : r
  );

  await saveBankRemittances(next);

  await logAuditEvent({
    module: 'GERENCIA',
    action: params.status === 'APROBADO' ? 'APROBAR_REMESA' : 'OBSERVAR_REMESA',
    entity: target.code,
    summary: `Gerencia marcó ${target.code} ($${target.depositedAmount.toFixed(2)} · Boleta #${target.voucherNumber}) como ${params.status}${params.reviewNote?.trim() ? `: ${params.reviewNote.trim()}` : ''}.`,
    userEmail: params.reviewedBy,
    severity: params.status === 'OBSERVADO' ? 'WARNING' : 'INFO',
  });

  return next;
}

export async function revertBankRemittance(
  remittanceId: string,
  actorEmail: string
): Promise<BankRemittanceRecord[]> {
  const existing = await loadBankRemittances();
  const target = existing.find((r) => r.id === remittanceId);
  if (!target) throw new Error('Remesa no encontrada.');

  if (target.bankAccountId && target.bankAccountId !== 'none') {
    await adjustBankAccountBalance(target.bankAccountId, -target.depositedAmount);
  }

  const next = existing.filter((r) => r.id !== remittanceId);
  await saveBankRemittances(next);

  await logAuditEvent({
    module: 'FINANZAS',
    action: 'REVERTIR_REMESA_BANCARIA',
    entity: target.code,
    summary: `Se revirtió la remesa ${target.code} ($${target.depositedAmount.toFixed(2)} · Boleta #${target.voucherNumber}); los días ${target.closingDates.join(', ')} volvieron a Pendiente de Remesa.`,
    userEmail: actorEmail,
    severity: 'WARNING',
  });

  return next;
}
