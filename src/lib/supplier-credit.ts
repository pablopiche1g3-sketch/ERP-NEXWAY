import { supabase } from '@/supabase/client';

export interface SupplierCreditProfile {
  is_authorized_credit: boolean;
  credit_limit: number;
  credit_days: number;
}

export interface CreditDueAlert {
  id: string;
  side: 'CLIENTE' | 'PROVEEDOR';
  entityName: string;
  docLabel: string;
  balance: number;
  dueDate: string;
  daysDiff: number; // < 0 vencida, 0..5 por vencer
  isOverdue: boolean;
}

const SUPPLIER_CREDIT_KEY = 'supplier_credit_profiles';

export async function loadSupplierCreditProfiles(): Promise<Record<string, SupplierCreditProfile>> {
  try {
    const { data, error } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', SUPPLIER_CREDIT_KEY)
      .maybeSingle();

    if (error || !data?.value || typeof data.value !== 'object') return {};
    return data.value as Record<string, SupplierCreditProfile>;
  } catch {
    return {};
  }
}

export async function saveSupplierCreditProfile(
  supplierId: string,
  profile: SupplierCreditProfile
): Promise<boolean> {
  const existing = await loadSupplierCreditProfiles();
  const next = {
    ...existing,
    [supplierId]: {
      is_authorized_credit: Boolean(profile.is_authorized_credit),
      credit_limit: Math.max(0, Number(profile.credit_limit) || 0),
      credit_days: Math.max(0, Math.round(Number(profile.credit_days) || 0)),
    },
  };
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: SUPPLIER_CREDIT_KEY, value: next });
  return !error;
}

/**
 * Calcula en vivo el saldo pendiente (CxP) agrupado por supplier_id.
 */
export async function loadSupplierCxpBalances(): Promise<Record<string, number>> {
  try {
    const [purchRes, cfgRes] = await Promise.all([
      supabase
        .from('purchases')
        .select('id, supplier_id, total, payment_method, payment_status'),
      supabase
        .from('system_config')
        .select('key, value')
        .in('key', ['cxp_payments_registry', 'cxp_manual_records']),
    ]);

    const cfgRows = cfgRes.data || [];
    const payments: any[] = cfgRows.find((r: any) => r.key === 'cxp_payments_registry')?.value || [];
    const manual: any[] = cfgRows.find((r: any) => r.key === 'cxp_manual_records')?.value || [];

    const allPurchases = [...(purchRes.data || []), ...manual];
    const balances: Record<string, number> = {};

    allPurchases.forEach((p: any) => {
      if (!p.supplier_id || p.payment_status === 'PAGADO') return;
      const pm = String(p.payment_method || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (!pm.includes('credito') && p.payment_status !== 'PENDIENTE') return;

      const total = Number(p.total || 0);
      const paid = payments
        .filter(pay => pay.purchase_id === p.id)
        .reduce((s, pay) => s + (Number(pay.amount) || 0), 0);
      const remaining = Math.max(0, total - paid);
      if (remaining > 0.01) {
        balances[p.supplier_id] = Number(((balances[p.supplier_id] || 0) + remaining).toFixed(2));
      }
    });

    return balances;
  } catch {
    return {};
  }
}

/**
 * Obtiene alertas consolidadas de facturas al crédito vencidas o por vencer (≤ 5 días)
 * tanto de Clientes (CxC) como de Proveedores (CxP) para el BMS del Inicio.
 */
export async function loadBmsCreditDueAlerts(): Promise<{
  clientAlerts: CreditDueAlert[];
  supplierAlerts: CreditDueAlert[];
}> {
  try {
    const [salesRes, purchRes, cfgRes, journalRes] = await Promise.all([
      supabase
        .from('sales')
        .select('id, correlative, customer_name, total, payment_method, type, status, created_at, customers(name, credit_days)')
        .order('created_at', { ascending: false })
        .limit(250),
      supabase
        .from('purchases')
        .select('id, document_number, order_id, supplier_name, total, payment_method, payment_status, credit_days, created_at, suppliers(name, credit_days)')
        .order('created_at', { ascending: false })
        .limit(250),
      supabase
        .from('system_config')
        .select('key, value')
        .in('key', ['cxc_payments_registry', 'cxc_manual_records', 'cxp_payments_registry', 'cxp_manual_records']),
      supabase
        .from('journal')
        .select('id, description, amount, created_at')
        .ilike('description', '%abono%')
        .order('created_at', { ascending: false })
        .limit(400),
    ]);

    const cfgRows = cfgRes.data || [];
    const getCfg = (k: string): any[] => {
      const v = cfgRows.find((r: any) => r.key === k)?.value;
      return Array.isArray(v) ? v : [];
    };

    const cxcPays = getCfg('cxc_payments_registry');
    const cxcManual = getCfg('cxc_manual_records');
    const cxpPays = getCfg('cxp_payments_registry');
    const cxpManual = getCfg('cxp_manual_records');
    const journalAbonos: any[] = Array.isArray(journalRes.data) ? journalRes.data : [];

    const now = new Date();
    const clientAlerts: CreditDueAlert[] = [];
    const supplierAlerts: CreditDueAlert[] = [];
    const CLOSED_SALE_STATUSES = new Set(['CANCELADA', 'ANULADA', 'PAGADA', 'PAGADO', 'LIQUIDADA']);

    // 1. Clientes (CxC) — deduplicando sales + manual y sumando pagos de registry + journal POS
    const allSales: any[] = [...(salesRes.data || [])];
    cxcManual.forEach((m: any) => {
      if (!allSales.some((s: any) => s.id === m.id || (m.correlative && s.correlative === m.correlative))) {
        allSales.push(m);
      }
    });

    allSales.forEach((s: any) => {
      const statusNorm = String(s.status || '').toUpperCase().trim();
      const payStatusNorm = String(s.payment_status || '').toUpperCase().trim();
      if (CLOSED_SALE_STATUSES.has(statusNorm) || CLOSED_SALE_STATUSES.has(payStatusNorm)) return;

      const pm = String(s.payment_method || s.type || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (!pm.includes('credito') && statusNorm !== 'PENDIENTE') return;

      const total = Number(s.total || 0);
      const matchedRegPays = cxcPays.filter(
        (p) =>
          (p.sale_id && p.sale_id === s.id) ||
          (s.correlative && p.correlative && String(p.correlative) === String(s.correlative))
      );
      let paid = matchedRegPays.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

      // Sumar también abonos hechos en Caja POS registrados en public.journal (sin duplicar los del registry)
      if (s.correlative) {
        const corrToken = `[${s.correlative}]`;
        const matchingJournals = journalAbonos.filter(
          (j: any) =>
            j.description &&
            String(j.description).includes(corrToken) &&
            String(j.description).toLowerCase().includes('abono')
        );
        matchingJournals.forEach((j: any) => {
          const jAmt = Number(j.amount) || 0;
          const alreadyInReg = matchedRegPays.some(
            (existing: any) =>
              existing.journal_id === j.id ||
              (Math.abs(Number(existing.amount) - jAmt) < 0.01 &&
                (existing.reference === `JOURNAL-${j.id}` ||
                  (existing.created_at &&
                    j.created_at &&
                    Math.abs(new Date(existing.created_at).getTime() - new Date(j.created_at).getTime()) < 120000)))
          );
          if (!alreadyInReg && jAmt > 0) {
            paid += jAmt;
          }
        });
      }

      const balance = Number((total - paid).toFixed(2));
      if (balance <= 0.01) return;

      const days = Number(s.credit_days || s.customers?.credit_days) || 30;
      const baseDate = s.created_at ? new Date(s.created_at) : new Date();
      const due = new Date(baseDate);
      due.setDate(due.getDate() + days);
      const daysDiff = Math.ceil((due.getTime() - now.getTime()) / (1000 * 3600 * 24));

      if (daysDiff <= 5) {
        clientAlerts.push({
          id: s.id,
          side: 'CLIENTE',
          entityName: s.customers?.name || s.customer_name || 'Cliente',
          docLabel: s.correlative || String(s.id).slice(0, 8),
          balance,
          dueDate: due.toLocaleDateString('es-SV'),
          daysDiff,
          isOverdue: daysDiff < 0,
        });
      }
    });

    // 2. Proveedores (CxP)
    const allPurch: any[] = [...(purchRes.data || [])];
    cxpManual.forEach((m: any) => {
      if (!allPurch.some((p: any) => p.id === m.id)) {
        allPurch.push(m);
      }
    });

    allPurch.forEach((p: any) => {
      const payStatusNorm = String(p.payment_status || '').toUpperCase().trim();
      const statusNorm = String(p.status || '').toUpperCase().trim();
      if (CLOSED_SALE_STATUSES.has(payStatusNorm) || statusNorm === 'CANCELADA' || statusNorm === 'ANULADA') return;

      const pm = String(p.payment_method || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (!pm.includes('credito') && payStatusNorm !== 'PENDIENTE') return;

      const total = Number(p.total || 0);
      const paid = cxpPays
        .filter(
          (pay) =>
            (pay.purchase_id && pay.purchase_id === p.id) ||
            (p.document_number && pay.document_number && String(pay.document_number) === String(p.document_number))
        )
        .reduce((sum, pay) => sum + (Number(pay.amount) || 0), 0);
      const balance = Number((total - paid).toFixed(2));
      if (balance <= 0.01) return;

      const days = Number(p.credit_days || p.suppliers?.credit_days) || 30;
      const baseDate = p.created_at ? new Date(p.created_at) : new Date();
      const due = new Date(baseDate);
      due.setDate(due.getDate() + days);
      const daysDiff = Math.ceil((due.getTime() - now.getTime()) / (1000 * 3600 * 24));

      if (daysDiff <= 5) {
        supplierAlerts.push({
          id: p.id,
          side: 'PROVEEDOR',
          entityName: p.suppliers?.name || p.supplier_name || 'Proveedor',
          docLabel: p.document_number || p.order_id || String(p.id).slice(0, 8),
          balance,
          dueDate: due.toLocaleDateString('es-SV'),
          daysDiff,
          isOverdue: daysDiff < 0,
        });
      }
    });

    clientAlerts.sort((a, b) => a.daysDiff - b.daysDiff);
    supplierAlerts.sort((a, b) => a.daysDiff - b.daysDiff);

    return { clientAlerts, supplierAlerts };
  } catch {
    return { clientAlerts: [], supplierAlerts: [] };
  }
}
