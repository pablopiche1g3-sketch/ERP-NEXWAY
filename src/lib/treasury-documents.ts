import { supabase } from '@/supabase/client';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';

export type TreasuryReceiptType = 'CXC_RECIBO' | 'CXP_EGRESO';

export interface TreasuryAppliedDoc {
  docId: string;
  docLabel: string;
  previousBalance: number;
  appliedAmount: number;
  newBalance: number;
  statusAfter: 'PAGADO' | 'PARCIAL';
}

export interface TreasuryReceiptRecord {
  id: string;
  correlative: string;
  type: TreasuryReceiptType;
  entityName: string;
  entityNit?: string;
  totalAmount: number;
  paymentMethod: string;
  bankAccountId?: string;
  bankAccountName?: string;
  reference: string;
  notes?: string;
  authorizedBy?: string;
  createdAt: string;
  appliedDocs: TreasuryAppliedDoc[];
}

export interface CollectionFollowUp {
  clientKey: string;
  clientName: string;
  promiseDate: string; // YYYY-MM-DD
  note: string;
  level: 'NIVEL_1' | 'NIVEL_2' | 'NIVEL_3';
  updatedAt: string;
}

export interface TreasuryBankAccount {
  id: string;
  bank_name: string;
  account_number?: string;
  account_type?: string;
  current_balance: number;
}

const SEQ_CONFIG_KEY = 'treasury_correlatives_seq';
const RECEIPTS_LOG_KEY = 'treasury_receipts_log';
const FOLLOWUPS_KEY = 'cxc_collection_followups';
const BANKS_REGISTRY_KEY = 'bank_accounts_registry';

export async function generateNextTreasuryCorrelative(type: TreasuryReceiptType): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = type === 'CXC_RECIBO' ? 'REC' : 'EGR';
  const seqField = `${prefix}_${year}`;

  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', SEQ_CONFIG_KEY)
      .maybeSingle();

    const currentMap: Record<string, number> =
      data?.value && typeof data.value === 'object' ? { ...(data.value as Record<string, number>) } : {};
    const nextNum = (Number(currentMap[seqField]) || 0) + 1;
    currentMap[seqField] = nextNum;

    await supabase
      .from('system_config')
      .upsert({ key: SEQ_CONFIG_KEY, value: currentMap }, { onConflict: 'key' });

    return `${prefix}-${year}-${String(nextNum).padStart(4, '0')}`;
  } catch {
    const fallbackNum = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-${year}-${fallbackNum}`;
  }
}

export async function loadTreasuryReceipts(type?: TreasuryReceiptType): Promise<TreasuryReceiptRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', RECEIPTS_LOG_KEY)
      .maybeSingle();

    const list: TreasuryReceiptRecord[] = Array.isArray(data?.value) ? data.value : [];
    if (!type) return list;
    return list.filter((r) => r.type === type);
  } catch {
    return [];
  }
}

export async function saveTreasuryReceipt(record: TreasuryReceiptRecord): Promise<TreasuryReceiptRecord> {
  try {
    const existing = await loadTreasuryReceipts();
    const updated = [record, ...existing].slice(0, 500);
    await supabase
      .from('system_config')
      .upsert({ key: RECEIPTS_LOG_KEY, value: updated }, { onConflict: 'key' });
  } catch (err) {
    console.warn('Error guardando comprobante de tesorería:', err);
  }
  return record;
}

export async function postTreasuryDoubleEntry(params: {
  type: TreasuryReceiptType;
  correlative: string;
  entityName: string;
  totalAmount: number;
  paymentMethod: string;
  bankAccountName?: string;
  docsSummary: string;
}) {
  const { type, correlative, entityName, totalAmount, paymentMethod, bankAccountName, docsSummary } = params;
  const isCash = paymentMethod.toLowerCase().includes('efectivo');
  const cashOrBankCode = isCash ? '1101' : '1102';
  const cashOrBankName = isCash
    ? 'Caja General'
    : bankAccountName
    ? `Bancos — ${bankAccountName}`
    : 'Bancos Locales';

  if (type === 'CXC_RECIBO') {
    await postDoubleEntryJournal({
      description: `[${correlative}] Cobro CXC — ${entityName} (${paymentMethod}) · Docs: ${docsSummary}`,
      amount: totalAmount,
      type: 'Ingreso',
      lines: [
        { account_code: cashOrBankCode, account_name: cashOrBankName, debit: totalAmount, credit: 0 },
        { account_code: '1103', account_name: 'Cuentas por Cobrar Clientes', debit: 0, credit: totalAmount },
      ],
    });
  } else {
    await postDoubleEntryJournal({
      description: `[${correlative}] Pago CXP — ${entityName} (${paymentMethod}) · Docs: ${docsSummary}`,
      amount: totalAmount,
      type: 'Egreso',
      lines: [
        { account_code: '2101', account_name: 'Proveedores Locales C/P', debit: totalAmount, credit: 0 },
        { account_code: cashOrBankCode, account_name: cashOrBankName, debit: 0, credit: totalAmount },
      ],
    });
  }
}

export async function loadCollectionFollowUps(): Promise<Record<string, CollectionFollowUp>> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', FOLLOWUPS_KEY)
      .maybeSingle();
    if (data?.value && typeof data.value === 'object') {
      return data.value as Record<string, CollectionFollowUp>;
    }
    return {};
  } catch {
    return {};
  }
}

export async function saveCollectionFollowUp(
  entry: CollectionFollowUp
): Promise<Record<string, CollectionFollowUp>> {
  const current = await loadCollectionFollowUps();
  const next: Record<string, CollectionFollowUp> = {
    ...current,
    [entry.clientKey]: {
      ...entry,
      updatedAt: new Date().toISOString(),
    },
  };
  await supabase
    .from('system_config')
    .upsert({ key: FOLLOWUPS_KEY, value: next }, { onConflict: 'key' });
  return next;
}

export async function clearCollectionFollowUp(
  clientKey: string
): Promise<Record<string, CollectionFollowUp>> {
  const current = await loadCollectionFollowUps();
  const next = { ...current };
  delete next[clientKey];
  await supabase
    .from('system_config')
    .upsert({ key: FOLLOWUPS_KEY, value: next }, { onConflict: 'key' });
  return next;
}

export async function loadBankAccountsForTreasury(): Promise<TreasuryBankAccount[]> {
  try {
    const [tblRes, cfgRes] = await Promise.all([
      supabase.from('bank_accounts').select('*').order('bank_name'),
      supabase.from('system_config').select('value').eq('key', BANKS_REGISTRY_KEY).maybeSingle(),
    ]);

    if (Array.isArray(tblRes.data) && tblRes.data.length > 0) {
      return tblRes.data.map((b: any) => ({
        id: String(b.id),
        bank_name: String(b.bank_name || b.name || 'Cuenta Bancaria'),
        account_number: b.account_number || '',
        account_type: b.account_type || 'Corriente',
        current_balance: Number(b.current_balance ?? b.balance ?? 0),
      }));
    }

    if (Array.isArray(cfgRes.data?.value) && cfgRes.data.value.length > 0) {
      return cfgRes.data.value.map((b: any) => ({
        id: String(b.id),
        bank_name: String(b.bank_name || b.name || 'Cuenta Bancaria'),
        account_number: b.account_number || '',
        account_type: b.account_type || 'Corriente',
        current_balance: Number(b.current_balance ?? b.balance ?? 0),
      }));
    }
  } catch {}
  return [];
}

export async function adjustBankAccountBalance(bankAccountId: string, delta: number): Promise<void> {
  if (!bankAccountId || bankAccountId === 'none' || !Number.isFinite(delta) || delta === 0) return;

  try {
    const { data: tblRow } = await supabase
      .from('bank_accounts')
      .select('id, current_balance')
      .eq('id', bankAccountId)
      .maybeSingle();

    if (tblRow?.id) {
      const nextBal = Number(((Number(tblRow.current_balance) || 0) + delta).toFixed(2));
      await supabase.from('bank_accounts').update({ current_balance: nextBal }).eq('id', tblRow.id);
      return;
    }
  } catch {}

  try {
    const { data: cfgRes } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', BANKS_REGISTRY_KEY)
      .maybeSingle();

    if (Array.isArray(cfgRes?.value)) {
      const nextList = cfgRes.value.map((b: any) =>
        String(b.id) === String(bankAccountId)
          ? { ...b, current_balance: Number(((Number(b.current_balance) || 0) + delta).toFixed(2)) }
          : b
      );
      await supabase
        .from('system_config')
        .upsert({ key: BANKS_REGISTRY_KEY, value: nextList }, { onConflict: 'key' });
    }
  } catch {}
}
