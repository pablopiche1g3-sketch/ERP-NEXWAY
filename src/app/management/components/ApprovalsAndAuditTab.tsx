'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  History,
  Landmark,
  Loader2,
  Receipt,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { supabase } from '@/supabase/client';
import { useUser } from '@/supabase/compat';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  loadAuditTrail,
  logAuditEvent,
  type AuditModule,
  type ErpAuditEvent,
} from '@/lib/audit-trail';
import {
  CREDIT_OVERRIDE_AUDIT_KEY,
  type CreditOverrideAuditEntry,
} from '@/lib/credit-authorization';
import {
  loadPendingCreditNoteAlerts,
  type PendingCreditNoteAlert,
} from '@/lib/credit-note-alerts';
import {
  loadBankRemittances,
  mapRemittanceByClosingDate,
} from '@/lib/cash-remittances';
import ExecutiveRemittanceReportTab from './ExecutiveRemittanceReportTab';
import ApprovalMatrixPanel from './ApprovalMatrixPanel';

interface PaymentAuthEntry {
  authorized: boolean;
  authorizedAt: string;
  authorizedBy: string;
  notes?: string;
}

export default function ApprovalsAndAuditTab() {
  const router = useRouter();
  const { user } = useUser();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [subView, setSubView] = useState<'approvals' | 'remittances' | 'matrix' | 'audit'>('approvals');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [remittanceAlertCount, setRemittanceAlertCount] = useState(0);

  // Bandeja de Aprobaciones
  const [pendingTransfers, setPendingTransfers] = useState<any[]>([]);
  const [pendingCxp, setPendingCxp] = useState<any[]>([]);
  const [cxpAuthMap, setCxpAuthMap] = useState<Record<string, PaymentAuthEntry>>({});
  const [pendingNcAlerts, setPendingNcAlerts] = useState<PendingCreditNoteAlert[]>([]);
  const [creditOverrides, setCreditOverrides] = useState<CreditOverrideAuditEntry[]>([]);

  // Bitácora Unificada
  const [auditEvents, setAuditEvents] = useState<ErpAuditEvent[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditModuleFilter, setAuditModuleFilter] = useState<string>('ALL');
  const [auditBranchFilter, setAuditBranchFilter] = useState<string>('ALL');
  const [auditWarehouseFilter, setAuditWarehouseFilter] = useState<string>('ALL');
  const [auditUserFilter, setAuditUserFilter] = useState<string>('ALL');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [
        transfersRes,
        purchasesRes,
        cfgRes,
        closingsRes,
        voidSalesRes,
        customTrail,
        ncAlerts,
        bankRemittancesList,
      ] = await Promise.all([
        supabase
          .from('transfers')
          .select('*')
          .eq('status', 'PETICION')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('purchases')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(120),
        supabase
          .from('system_config')
          .select('key, value')
          .in('key', ['cxp_payment_authorizations', CREDIT_OVERRIDE_AUDIT_KEY]),
        supabase
          .from('daily_closings')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('sales')
          .select('*')
          .or('status.eq.CANCELADA,status.ilike.%ANUL%')
          .order('created_at', { ascending: false })
          .limit(60),
        loadAuditTrail(),
        loadPendingCreditNoteAlerts().catch(() => [] as PendingCreditNoteAlert[]),
        loadBankRemittances().catch(() => []),
      ]);

      const cfgRows = cfgRes.data || [];
      const authMapRaw = cfgRows.find((r: any) => r.key === 'cxp_payment_authorizations')?.value;
      const authMapObj: Record<string, PaymentAuthEntry> =
        authMapRaw && typeof authMapRaw === 'object' ? authMapRaw : {};

      const creditLogRaw = cfgRows.find((r: any) => r.key === CREDIT_OVERRIDE_AUDIT_KEY)?.value;
      const creditList: CreditOverrideAuditEntry[] = Array.isArray(creditLogRaw) ? creditLogRaw : [];

      setPendingTransfers(transfersRes.data || []);
      setCxpAuthMap(authMapObj);
      setCreditOverrides(creditList);
      setPendingNcAlerts((ncAlerts || []).filter((a) => a.status === 'PENDIENTE'));

      // Calcular indicador ejecutivo de días sin remesa + lotes pendientes de visto bueno
      const remList = Array.isArray(bankRemittancesList) ? bankRemittancesList : [];
      const remMap = mapRemittanceByClosingDate(remList);
      const pendingRemDays = (closingsRes.data || []).filter((c: any) => c?.date && !remMap[String(c.date).slice(0, 10)]).length;
      const pendingRemReviews = remList.filter((r: any) => r.reviewStatus === 'PENDIENTE_REVISION').length;
      setRemittanceAlertCount(pendingRemDays + pendingRemReviews);

      // Compras CxP pendientes que aún no han sido autorizadas para pago
      const openCxp = (purchasesRes.data || []).filter((p: any) => {
        const st = String(p.status || '').toUpperCase();
        const isPending = st === 'PENDIENTE' || st === 'CREDITO' || st === 'PARCIAL';
        return isPending && !authMapObj[p.id]?.authorized;
      });
      setPendingCxp(openCxp);

      // Consolidar Bitácora ("Quién cambió qué"): eventos explícitos + cierres + anulaciones + créditos
      const synthesized: ErpAuditEvent[] = [...customTrail];

      for (const c of closingsRes.data || []) {
        const diff = Number(c.difference || 0);
        synthesized.push({
          id: `CLOSING-${c.id || c.date}`,
          timestamp: c.created_at || `${c.date}T23:59:00.000Z`,
          module: 'FACTURACION',
          action: 'CIERRE_DIARIO_CAJA',
          entity: `Caja ${c.date}`,
          summary: `Cierre diario · Fondo $${Number(c.cash_float || 0).toFixed(2)} · Físico $${Number(c.physical_cash_found || 0).toFixed(2)} · Dif: ${diff >= 0 ? '+' : '-'}$${Math.abs(diff).toFixed(2)}`,
          userEmail: c.closed_by || 'Cajero',
          severity: Math.abs(diff) > 1 ? 'WARNING' : 'INFO',
          branchName: c.station_name || c.branch_name || null,
          warehouseName: c.warehouse_name || null,
        });
      }

      for (const s of voidSalesRes.data || []) {
        synthesized.push({
          id: `VOID-${s.id}`,
          timestamp: s.created_at || new Date().toISOString(),
          module: 'FACTURACION',
          action: 'VENTA_ANULADA',
          entity: s.correlative || String(s.id).slice(0, 8),
          summary: `Documento anulado de ${s.customer_name || 'Cliente'} por $${Number(s.total || 0).toFixed(2)}`,
          userEmail: s.user_email || s.seller_email || 'Operador POS',
          severity: 'CRITICAL',
          branchName: s.station_name || s.branch_id || null,
        });
      }

      for (const co of creditList.slice(0, 40)) {
        synthesized.push({
          id: `CRED-${co.id}`,
          timestamp: co.authorizedAt || new Date().toISOString(),
          module: 'FINANZAS',
          action: 'AUTORIZACION_SOBRELIMITE',
          entity: co.customerName,
          summary: `Crédito autorizado sobre límite (+$${Number(co.exceededAmount || 0).toFixed(2)}) · Venta $${Number(co.newSaleAmount || 0).toFixed(2)} · Motivo: ${co.reason}`,
          userEmail: co.authorizedByEmail || co.authorizedByName || 'Gerencia',
          severity: 'WARNING',
        });
      }

      // Deduplicar y ordenar por fecha descendente
      const uniq = new Map<string, ErpAuditEvent>();
      for (const ev of synthesized) {
        if (!uniq.has(ev.id)) uniq.set(ev.id, ev);
      }
      setAuditEvents(
        Array.from(uniq.values()).sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        )
      );
    } catch (err: any) {
      console.error('Error cargando Aprobaciones y Auditoría:', err);
      toast({
        variant: 'destructive',
        title: 'Error de carga',
        description: err?.message || 'No se pudo cargar la bandeja de control.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleAuthorizeCxpPayment = async (purchase: any) => {
    setBusyId(`cxp-${purchase.id}`);
    try {
      const actor = user?.email || 'Gerencia';
      const nextMap: Record<string, PaymentAuthEntry> = {
        ...cxpAuthMap,
        [purchase.id]: {
          authorized: true,
          authorizedAt: new Date().toISOString(),
          authorizedBy: actor,
          notes: 'Autorizado en 1 clic desde Bandeja de Gerencia',
        },
      };
      const { error } = await supabase
        .from('system_config')
        .upsert({ key: 'cxp_payment_authorizations', value: nextMap }, { onConflict: 'key' });
      if (error) throw error;

      await logAuditEvent({
        module: 'FINANZAS',
        action: 'AUTORIZAR_PAGO_CXP',
        entity: purchase.supplier_name || purchase.invoice_number || purchase.id,
        summary: `Autorizó pago CxP a ${purchase.supplier_name || 'Proveedor'} (Doc: ${purchase.invoice_number || 'S/N'}) por $${Number(purchase.total || 0).toFixed(2)}.`,
        userEmail: actor,
        severity: 'INFO',
      });

      toast({
        title: 'Pago CxP Autorizado ✓',
        description: `${purchase.supplier_name || 'Proveedor'} quedó listo para tesorería en Finanzas.`,
      });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo autorizar.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleTransferDecision = async (transfer: any, decision: 'ENVIADO' | 'RECHAZADO') => {
    setBusyId(`tr-${transfer.id}`);
    try {
      const actor = user?.email || 'Gerencia';
      const { error } = await supabase
        .from('transfers')
        .update({ status: decision })
        .eq('id', transfer.id);
      if (error) throw error;

      await logAuditEvent({
        module: 'LOGISTICA',
        action: decision === 'ENVIADO' ? 'APROBAR_TRASLADO' : 'RECHAZAR_TRASLADO',
        entity: transfer.product_name || transfer.sku || String(transfer.id).slice(0, 8),
        summary: `${decision === 'ENVIADO' ? 'Aprobó despacho' : 'Rechazó solicitud'} de traslado (${transfer.quantity || 1} uds · ${transfer.sku || ''}).`,
        userEmail: actor,
        severity: decision === 'RECHAZADO' ? 'WARNING' : 'INFO',
      });

      toast({
        title: decision === 'ENVIADO' ? 'Traslado Aprobado ✓' : 'Traslado Rechazado',
        description: `La solicitud #${String(transfer.id).slice(0, 8)} fue actualizada a ${decision}.`,
      });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo actualizar el traslado.' });
    } finally {
      setBusyId(null);
    }
  };

  const totalPendingApprovals =
    pendingCxp.length + pendingTransfers.length + pendingNcAlerts.length;

  const auditBranches = useMemo(
    () =>
      Array.from(
        new Set(
          auditEvents
            .map((e) => String(e.branchName || e.metadata?.branchName || '').trim())
            .filter(Boolean)
        )
      ).sort(),
    [auditEvents]
  );

  const auditWarehouses = useMemo(
    () =>
      Array.from(
        new Set(
          auditEvents
            .map((e) => String(e.warehouseName || e.metadata?.warehouseName || '').trim())
            .filter(Boolean)
        )
      ).sort(),
    [auditEvents]
  );

  const auditUsers = useMemo(
    () =>
      Array.from(
        new Set(auditEvents.map((e) => String(e.userEmail || '').trim()).filter(Boolean))
      ).sort(),
    [auditEvents]
  );

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditEvents.filter((ev) => {
      if (auditModuleFilter !== 'ALL' && ev.module !== auditModuleFilter) return false;
      const bName = String(ev.branchName || ev.metadata?.branchName || '').trim();
      const wName = String(ev.warehouseName || ev.metadata?.warehouseName || '').trim();
      if (auditBranchFilter !== 'ALL' && bName !== auditBranchFilter) return false;
      if (auditWarehouseFilter !== 'ALL' && wName !== auditWarehouseFilter) return false;
      if (auditUserFilter !== 'ALL' && String(ev.userEmail || '').trim() !== auditUserFilter) return false;
      if (!q) return true;
      return (
        ev.summary.toLowerCase().includes(q) ||
        ev.entity.toLowerCase().includes(q) ||
        ev.action.toLowerCase().includes(q) ||
        ev.userEmail.toLowerCase().includes(q) ||
        bName.toLowerCase().includes(q) ||
        wName.toLowerCase().includes(q)
      );
    });
  }, [auditEvents, auditSearch, auditModuleFilter, auditBranchFilter, auditWarehouseFilter, auditUserFilter]);

  const handleExportAuditExcel = () => {
    try {
      const rows = filteredAudit.map((ev) => ({
        Fecha: new Date(ev.timestamp).toLocaleString('es-SV'),
        Módulo: ev.module,
        Sucursal_Sala: ev.branchName || ev.metadata?.branchName || '',
        Bodega: ev.warehouseName || ev.metadata?.warehouseName || '',
        Acción: ev.action,
        Entidad: ev.entity,
        Descripción: ev.summary,
        Usuario: ev.userEmail,
        Nivel: ev.severity,
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Nota: 'Sin eventos' }]),
        'Bitacora_Auditoria'
      );
      const stamp = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `Bitacora_Auditoria_ERP_${stamp}.xlsx`);
      toast({ title: 'Excel Exportado ✓', description: `Se descargó Bitacora_Auditoria_ERP_${stamp}.xlsx.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo exportar.' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabecera */}
      <div className="p-4 rounded-2xl bg-card border border-border/70 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base md:text-lg font-black text-foreground flex items-center gap-2">
            <ShieldCheck size={18} className="text-indigo-500" />
            Bandeja de Aprobaciones & Bitácora de Auditoría
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Aprueba pagos CxP y traslados en 1 clic desde móvil o PC, y revisa exactamente quién cambió qué en todo el ERP.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="bg-muted/60 border border-border p-1 rounded-full flex gap-1">
            <button
              type="button"
              onClick={() => setSubView('approvals')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all flex items-center gap-1.5 ${
                subView === 'approvals'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <ClipboardCheck size={13} /> Aprobaciones ({totalPendingApprovals})
            </button>
            <button
              type="button"
              onClick={() => setSubView('remittances')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all flex items-center gap-1.5 ${
                subView === 'remittances'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Landmark size={13} /> Corte y Remesas
              {remittanceAlertCount > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                    subView === 'remittances'
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {remittanceAlertCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubView('matrix')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all flex items-center gap-1.5 ${
                subView === 'matrix'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <ShieldCheck size={13} /> Matriz de Autorizaciones
            </button>
            <button
              type="button"
              onClick={() => setSubView('audit')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all flex items-center gap-1.5 ${
                subView === 'audit'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <History size={13} /> Bitácora ({auditEvents.length})
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={loadAll}
            disabled={loading}
            className="h-9 w-9 rounded-xl"
            title="Refrescar bandeja"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex items-center justify-center">
          <Loader2 className="animate-spin text-indigo-500" size={30} />
        </div>
      ) : subView === 'remittances' ? (
        <ExecutiveRemittanceReportTab onPendingCountChange={setRemittanceAlertCount} />
      ) : subView === 'matrix' ? (
        <ApprovalMatrixPanel />
      ) : subView === 'approvals' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 1. Pagos CxP por Autorizar */}
          <Card className="rounded-2xl border-border/70 shadow-sm">
            <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-black flex items-center gap-2">
                  <Receipt size={16} className="text-indigo-500" />
                  Pagos a Proveedores por Autorizar ({pendingCxp.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Compras a crédito pendientes de visto bueno gerencial para tesorería.
                </CardDescription>
              </div>
              <Button size="sm" variant="ghost" onClick={() => router.push('/finanzas')} className="h-7 text-[11px]">
                Finanzas <ArrowUpRight size={12} className="ml-1" />
              </Button>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-2.5 max-h-80 overflow-y-auto">
              {pendingCxp.length === 0 ? (
                <p className="py-10 text-center text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                  ✓ Todos los pagos CxP pendientes están autorizados.
                </p>
              ) : (
                pendingCxp.slice(0, 12).map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-xl bg-muted/30 border border-border/60 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-black truncate">{p.supplier_name || 'Proveedor'}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">
                        Doc: {p.invoice_number || 'S/N'} · {p.created_at ? new Date(p.created_at).toLocaleDateString('es-SV') : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs font-black text-foreground">
                        ${Number(p.total || 0).toFixed(2)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyId === `cxp-${p.id}`}
                        onClick={() => handleAuthorizeCxpPayment(p)}
                        className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold gap-1"
                      >
                        {busyId === `cxp-${p.id}` ? <Loader2 size={11} className="animate-spin" /> : <CheckCircle2 size={12} />}
                        Autorizar
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* 2. Traslados entre Bodegas en PETICION */}
          <Card className="rounded-2xl border-border/70 shadow-sm">
            <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-black flex items-center gap-2">
                  <ArrowLeftRight size={16} className="text-sky-500" />
                  Solicitudes de Traslado Pendientes ({pendingTransfers.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Pedidos internos de mercadería entre sucursales/bodegas.
                </CardDescription>
              </div>
              <Button size="sm" variant="ghost" onClick={() => router.push('/logistica')} className="h-7 text-[11px]">
                Logística <ArrowUpRight size={12} className="ml-1" />
              </Button>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-2.5 max-h-80 overflow-y-auto">
              {pendingTransfers.length === 0 ? (
                <p className="py-10 text-center text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                  ✓ Sin solicitudes de traslado pendientes.
                </p>
              ) : (
                pendingTransfers.map((tr) => (
                  <div
                    key={tr.id}
                    className="p-3 rounded-xl bg-muted/30 border border-border/60 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-black truncate">{tr.product_name || tr.sku || 'Traslado'}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">
                        Cant: {tr.quantity || 1} uds · {tr.notes || 'Solicitud desde POS/Bodega'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyId === `tr-${tr.id}`}
                        onClick={() => handleTransferDecision(tr, 'ENVIADO')}
                        className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold gap-1"
                      >
                        <CheckCircle2 size={12} /> Aprobar
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        disabled={busyId === `tr-${tr.id}`}
                        onClick={() => handleTransferDecision(tr, 'RECHAZADO')}
                        className="h-7 w-7 rounded-lg text-rose-500 border-rose-500/30 hover:bg-rose-500/10"
                        title="Rechazar traslado"
                      >
                        <XCircle size={13} />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* 3. Notas de Crédito / Devoluciones Pendientes */}
          <Card className="rounded-2xl border-amber-500/30 shadow-sm">
            <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-black flex items-center gap-2">
                  <ShieldAlert size={16} className="text-amber-500" />
                  Notas de Crédito Pendientes ({pendingNcAlerts.length})
                </CardTitle>
                <CardDescription className="text-xs">Devoluciones vigiladas por BMS pendientes de cierre.</CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={() => router.push('/compras')} className="h-7 text-[11px] rounded-lg">
                Ir a Compras <ArrowUpRight size={12} className="ml-1" />
              </Button>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-2 max-h-64 overflow-y-auto">
              {pendingNcAlerts.length === 0 ? (
                <p className="py-8 text-center text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                  ✓ Sin Notas de Crédito pendientes.
                </p>
              ) : (
                pendingNcAlerts.map((a) => (
                  <div key={a.id} className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex justify-between items-center text-xs gap-2">
                    <div className="min-w-0">
                      <p className="font-bold truncate">{a.entityName}</p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {a.invoiceRef ? `Doc: ${a.invoiceRef} · ` : ''}{a.itemsSummary}
                      </p>
                    </div>
                    <span className="font-mono font-black text-amber-600 dark:text-amber-300 shrink-0">
                      ${Number(a.estimatedAmount || 0).toFixed(2)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* 4. Últimas Autorizaciones de Crédito sobre Límite */}
          <Card className="rounded-2xl border-border/70 shadow-sm">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-black flex items-center gap-2">
                <AlertTriangle size={16} className="text-rose-500" />
                Autorizaciones de Crédito Sobre Límite ({creditOverrides.length})
              </CardTitle>
              <CardDescription className="text-xs">Registro inmutable de excepciones autorizadas con PIN en POS.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-2 max-h-64 overflow-y-auto">
              {creditOverrides.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  No se han registrado excepciones de límite de crédito.
                </p>
              ) : (
                creditOverrides.slice(0, 10).map((co) => (
                  <div key={co.id} className="p-2.5 rounded-xl bg-muted/30 border border-border/60 text-xs flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <p className="font-black truncate">{co.customerName}</p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        Autorizó: <strong>{co.authorizedByName || co.authorizedByEmail}</strong> · {co.reason}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <Badge className="bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-mono text-[10px]">
                        +${Number(co.exceededAmount || 0).toFixed(2)}
                      </Badge>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        /* ══════════ BITÁCORA DE AUDITORÍA ("QUIÉN CAMBIÓ QUÉ") ══════════ */
        <Card className="rounded-2xl border-border/70 shadow-sm overflow-hidden">
          <CardHeader className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-black">Bitácora Consolidada de Auditoría</CardTitle>
              <CardDescription className="text-xs">
                Cierres de caja, anulaciones, autorizaciones de crédito/pagos, traslados y envíos de estados de cuenta.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Buscar usuario, acción, entidad..."
                  className="h-8 pl-8 w-52 text-xs rounded-xl"
                />
              </div>
              <Select value={auditModuleFilter} onValueChange={setAuditModuleFilter}>
                <SelectTrigger className="h-8 w-36 text-xs font-bold rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos módulos</SelectItem>
                  {(['FACTURACION', 'FINANZAS', 'COMPRAS', 'LOGISTICA', 'INVENTARIO', 'GERENCIA', 'CRM', 'CONTABILIDAD'] as AuditModule[]).map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={auditBranchFilter} onValueChange={setAuditBranchFilter}>
                <SelectTrigger className="h-8 w-36 text-xs font-bold rounded-xl">
                  <SelectValue placeholder="Sucursal / Sala" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todas salas</SelectItem>
                  {auditBranches.map((b) => (
                    <SelectItem key={b} value={b}>{b}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={auditWarehouseFilter} onValueChange={setAuditWarehouseFilter}>
                <SelectTrigger className="h-8 w-36 text-xs font-bold rounded-xl">
                  <SelectValue placeholder="Bodega" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todas bodegas</SelectItem>
                  {auditWarehouses.map((w) => (
                    <SelectItem key={w} value={w}>{w}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={auditUserFilter} onValueChange={setAuditUserFilter}>
                <SelectTrigger className="h-8 w-40 text-xs font-bold rounded-xl">
                  <SelectValue placeholder="Usuario" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos usuarios</SelectItem>
                  {auditUsers.map((u) => (
                    <SelectItem key={u} value={u}>{u}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleExportAuditExcel}
                className="h-8 text-xs font-bold rounded-xl gap-1.5 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
              >
                <FileSpreadsheet size={13} /> Excel
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto max-h-[760px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-[10px] font-black uppercase">Fecha / Hora</TableHead>
                  <TableHead className="text-[10px] font-black uppercase">Módulo</TableHead>
                  <TableHead className="text-[10px] font-black uppercase">Acción</TableHead>
                  <TableHead className="text-[10px] font-black uppercase">Entidad</TableHead>
                  <TableHead className="text-[10px] font-black uppercase">Detalle y Justificación</TableHead>
                  <TableHead className="text-[10px] font-black uppercase">Usuario / Autorizó</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAudit.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-xs text-muted-foreground">
                      No hay eventos que coincidan con el filtro.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredAudit.slice(0, 400).map((ev) => (
                    <TableRow key={ev.id} className={ev.severity === 'CRITICAL' ? 'bg-rose-500/[0.03]' : ''}>
                      <TableCell className="font-mono text-[11px] whitespace-nowrap align-top">
                        {new Date(ev.timestamp).toLocaleString('es-SV')}
                      </TableCell>
                      <TableCell className="align-top">
                        <Badge variant="outline" className="text-[9.5px] font-black">
                          {ev.module}
                        </Badge>
                        {(ev.branchName || ev.warehouseName || ev.metadata?.warehouseName) && (
                          <div className="text-[9.5px] text-muted-foreground mt-1 leading-tight">
                            {[ev.branchName, ev.warehouseName || ev.metadata?.warehouseName]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-[10.5px] font-bold align-top whitespace-nowrap">
                        <span
                          className={
                            ev.severity === 'CRITICAL'
                              ? 'text-rose-500'
                              : ev.severity === 'WARNING'
                              ? 'text-amber-500'
                              : 'text-indigo-500'
                          }
                        >
                          {ev.action}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs font-bold max-w-[180px] align-top break-words">{ev.entity}</TableCell>
                      <TableCell className="text-xs text-foreground/90 min-w-[300px] max-w-[520px] align-top whitespace-normal leading-relaxed">
                        <div>{ev.summary}</div>
                        {ev.metadata?.reason && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 font-semibold">
                            Motivo: {String(ev.metadata.reason)}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-[11px] font-mono align-top">
                        <div>{ev.userEmail}</div>
                        {ev.metadata?.authorizedBy && (
                          <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5">
                            PIN: {String(ev.metadata.authorizedBy)}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
