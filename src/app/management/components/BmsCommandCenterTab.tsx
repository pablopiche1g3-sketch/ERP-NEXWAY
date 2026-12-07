'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowLeftRight,
  ArrowUpRight,
  AlertCircle,
  CheckCircle2,
  DollarSign,
  Layers,
  Loader2,
  PackageSearch,
  RefreshCw,
  Send,
  ShoppingCart,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useBms } from '@/contexts/BmsContext';
import { loadBmsCreditDueAlerts, type CreditDueAlert } from '@/lib/supplier-credit';
import { loadPendingCreditNoteAlerts, type PendingCreditNoteAlert } from '@/lib/credit-note-alerts';
import { useToast } from '@/hooks/use-toast';

export default function BmsCommandCenterTab() {
  const router = useRouter();
  const { toast } = useToast();
  const { stats, loading, auditSystem } = useBms();

  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string>('');
  const [creditAlerts, setCreditAlerts] = useState<{
    clientAlerts: CreditDueAlert[];
    supplierAlerts: CreditDueAlert[];
  }>({ clientAlerts: [], supplierAlerts: [] });
  const [ncAlerts, setNcAlerts] = useState<PendingCreditNoteAlert[]>([]);

  const loadCrossModuleAlerts = useCallback(async () => {
    const [credits, ncs] = await Promise.all([
      loadBmsCreditDueAlerts().catch(() => ({ clientAlerts: [], supplierAlerts: [] })),
      loadPendingCreditNoteAlerts().catch(() => []),
    ]);
    setCreditAlerts(credits);
    setNcAlerts(ncs.filter((a) => a.status === 'PENDIENTE'));
    setLastSyncAt(new Date().toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  }, []);

  useEffect(() => {
    loadCrossModuleAlerts();
    const onSync = () => {
      loadCrossModuleAlerts();
    };
    window.addEventListener('nexway:bms-sync', onSync);
    window.addEventListener('nexway:bms-refresh', onSync);
    return () => {
      window.removeEventListener('nexway:bms-sync', onSync);
      window.removeEventListener('nexway:bms-refresh', onSync);
    };
  }, [loadCrossModuleAlerts]);

  const handleGlobalSync = async () => {
    setSyncing(true);
    try {
      await Promise.all([auditSystem(), loadCrossModuleAlerts()]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('nexway:bms-refresh'));
      }
      toast({
        title: 'BMS Sincronizado Globalmente ✓',
        description: 'Se auditaron Inventario, Compras, Traslados, Finanzas (CXC/CXP) y Facturación en tiempo real.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const restockRequests = stats.bmsRestockRequestsList || [];
  const criticalItems = stats.criticalProductsList || [];
  const activeTransfers = stats.activeTransfersList || [];
  const pendingOrders = stats.pendingOrdersDetails || [];
  const totalPorPedir = criticalItems.length + restockRequests.length;
  const totalCreditsAlerts = creditAlerts.clientAlerts.length + creditAlerts.supplierAlerts.length;

  return (
    <div className="space-y-6">
      {/* Cabecera Ejecutiva del Centro de Comando BMS */}
      <Card className="border-indigo-500/30 bg-card rounded-2xl shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-900 text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base font-black flex items-center gap-2">
              <Activity className="text-indigo-400" size={20} />
              Centro de Comando y Coordinación BMS
            </CardTitle>
            <CardDescription className="text-xs text-slate-300 mt-1">
              Torre de control unificada: coordina Inventario, Traslados entre Tiendas, Compras, Créditos CXC/CXP y Facturación en un solo panel.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {lastSyncAt && (
              <Badge variant="outline" className="border-white/20 text-slate-200 text-[10px] font-mono">
                Última sync: {lastSyncAt}
              </Badge>
            )}
            <Button
              type="button"
              size="sm"
              disabled={syncing || loading}
              onClick={handleGlobalSync}
              className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl gap-1.5"
            >
              {syncing || loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              Sincronizar Todos los Módulos
            </Button>
          </div>
        </CardHeader>

        {/* 5 KPIs Transversales en Vivo */}
        <CardContent className="p-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-xl border border-rose-500/25 bg-rose-500/[0.04]">
              <div className="flex items-center justify-between text-[10px] font-black uppercase text-rose-600 dark:text-rose-400">
                <span>Por Pedir / Reabastecer</span>
                <ShoppingCart size={13} />
              </div>
              <div className="text-2xl font-black font-mono text-foreground mt-1">{totalPorPedir}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">
                {restockRequests.length} de tiendas · {criticalItems.length} críticos
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.04]">
              <div className="flex items-center justify-between text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">
                <span>Órdenes Pendientes</span>
                <Layers size={13} />
              </div>
              <div className="text-2xl font-black font-mono text-foreground mt-1">{stats.pendingOrdersCount}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">
                En espera de autorización
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-sky-500/25 bg-sky-500/[0.04]">
              <div className="flex items-center justify-between text-[10px] font-black uppercase text-sky-600 dark:text-sky-400">
                <span>Traslados Activos</span>
                <ArrowLeftRight size={13} />
              </div>
              <div className="text-2xl font-black font-mono text-foreground mt-1">{activeTransfers.length}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">
                {stats.pendingTransfersCount} solic. · {stats.inTransitTransfersCount} en ruta
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-purple-500/25 bg-purple-500/[0.04]">
              <div className="flex items-center justify-between text-[10px] font-black uppercase text-purple-600 dark:text-purple-400">
                <span>Alertas Créditos</span>
                <DollarSign size={13} />
              </div>
              <div className="text-2xl font-black font-mono text-foreground mt-1">{totalCreditsAlerts}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">
                {creditAlerts.clientAlerts.length} CXC · {creditAlerts.supplierAlerts.length} CXP
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04]">
              <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">
                <span>Ventas del Día</span>
                <TrendingUp size={13} />
              </div>
              <div className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                ${(stats.todaySalesTotal || 0).toFixed(2)}
              </div>
              <div className="text-[10px] text-muted-foreground mt-0.5">
                {stats.todaySalesCount || 0} DTE · {stats.hasClosingToday ? 'Corte OK' : 'Turno abierto'}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Paneles de Coordinación Inter-Módulo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Abastecimiento y Solicitudes de Reabastecer */}
        <Card className="border-border rounded-2xl shadow-sm">
          <CardHeader className="pb-3 border-b border-border flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-black flex items-center gap-2">
                <PackageSearch size={16} className="text-rose-500" />
                Abastecimiento y Reabastecimiento por Tienda
              </CardTitle>
              <CardDescription className="text-[11px]">
                Consolida pedidos enviados desde Traslados y SKUs en punto de reorden (excluye fabricación interna).
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => router.push('/compras?tab=ordenes')} className="h-8 text-xs font-bold rounded-xl gap-1">
              Ir a Órdenes <ArrowUpRight size={12} />
            </Button>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5 max-h-80 overflow-y-auto">
            {restockRequests.length === 0 && criticalItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground flex flex-col items-center gap-1.5">
                <CheckCircle2 size={22} className="text-emerald-500" />
                Sin pendientes de abastecimiento en este momento.
              </div>
            ) : (
              <>
                {restockRequests.slice(0, 6).map((r: any) => (
                  <div key={r.id || r.sku} className="p-2.5 rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-foreground truncate">
                        <Badge className="bg-indigo-600 text-white text-[9px] mr-1.5 h-4 px-1.5">Tienda</Badge>
                        [{r.sku}] {r.producto_nombre}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        Sucursal: <strong>{r.sucursal_nombre}</strong> · Sugerido: <strong className="text-emerald-600">+{r.cantidad_sugerida} uds</strong>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-xs shrink-0">${Number(r.total_estimado || 0).toFixed(2)}</span>
                  </div>
                ))}
                {criticalItems.slice(0, 6).map((c) => (
                  <div key={c.sku} className="p-2.5 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-foreground truncate">[{c.sku}] {c.name}</div>
                      <div className="text-[10px] text-muted-foreground">
                        Stock actual: <strong className="text-rose-500">{c.currentStock}</strong> · Pedir: <strong>+{c.suggestedOrderQty} uds</strong>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-xs shrink-0">${c.estimatedTotal.toFixed(2)}</span>
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>

        {/* 2. Traslados entre Tiendas */}
        <Card className="border-border rounded-2xl shadow-sm">
          <CardHeader className="pb-3 border-b border-border flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-black flex items-center gap-2">
                <ArrowLeftRight size={16} className="text-sky-500" />
                Circuito de Traslados entre Sucursales
              </CardTitle>
              <CardDescription className="text-[11px]">
                Solicitudes abiertas, en picking y despachos en tránsito entre bodegas.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => router.push('/logistica?tab=traslados')} className="h-8 text-xs font-bold rounded-xl gap-1">
              Ir a Traslados <ArrowUpRight size={12} />
            </Button>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5 max-h-80 overflow-y-auto">
            {activeTransfers.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground flex flex-col items-center gap-1.5">
                <CheckCircle2 size={22} className="text-emerald-500" />
                No hay traslados pendientes ni mercadería en ruta.
              </div>
            ) : (
              activeTransfers.map((tr) => (
                <div key={tr.id} className="p-2.5 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-foreground">
                      <Badge className={`text-[9px] h-4 px-1.5 border-0 ${tr.estado === 'DESPACHADO' ? 'bg-emerald-600 text-white' : 'bg-sky-600 text-white'}`}>
                        {tr.estado}
                      </Badge>
                      <span className="font-mono text-indigo-600 dark:text-indigo-400">{tr.correlativo}</span>
                    </div>
                    <div className="text-[11px] font-semibold mt-0.5 truncate">
                      {tr.origen} ➔ {tr.destino}
                    </div>
                    <div className="text-[10px] text-muted-foreground truncate">{tr.itemsSummary}</div>
                  </div>
                  <Badge variant="outline" className="font-mono text-[10px] shrink-0">{tr.itemsCount} uds</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* 3. Créditos CXC y CXP sincronizados */}
        <Card className="border-border rounded-2xl shadow-sm">
          <CardHeader className="pb-3 border-b border-border flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-black flex items-center gap-2">
                <DollarSign size={16} className="text-purple-500" />
                Control de Créditos CXC / CXP (En Vivo)
              </CardTitle>
              <CardDescription className="text-[11px]">
                Facturas al crédito vencidas o próximas a vencer de clientes y proveedores.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => router.push('/finanzas')} className="h-8 text-xs font-bold rounded-xl gap-1">
              Ir a Finanzas <ArrowUpRight size={12} />
            </Button>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5 max-h-80 overflow-y-auto">
            {totalCreditsAlerts === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground flex flex-col items-center gap-1.5">
                <CheckCircle2 size={22} className="text-emerald-500" />
                Cartera de clientes y proveedores sin alertas de vencimiento.
              </div>
            ) : (
              [...creditAlerts.clientAlerts, ...creditAlerts.supplierAlerts].slice(0, 8).map((al) => (
                <div key={al.id} className="p-2.5 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Badge className={`text-[9px] h-4 px-1.5 border-0 ${al.side === 'CLIENTE' ? 'bg-indigo-600 text-white' : 'bg-amber-600 text-white'}`}>
                        {al.side === 'CLIENTE' ? 'CXC Cliente' : 'CXP Proveedor'}
                      </Badge>
                      <strong className="truncate">{al.entityName}</strong>
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">
                      {al.docLabel} · Vence: {al.dueDate} ({al.daysDiff < 0 ? `Vencido ${Math.abs(al.daysDiff)}d` : `En ${al.daysDiff}d`})
                    </div>
                  </div>
                  <span className="font-mono font-black text-rose-600 dark:text-rose-400 shrink-0">
                    ${Number(al.balance || 0).toFixed(2)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* 4. Órdenes por Autorizar y Notas de Crédito Pendientes */}
        <Card className="border-border rounded-2xl shadow-sm">
          <CardHeader className="pb-3 border-b border-border flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-black flex items-center gap-2">
                <AlertCircle size={16} className="text-amber-500" />
                Órdenes por Autorizar y Notas de Crédito
              </CardTitle>
              <CardDescription className="text-[11px]">
                Seguimiento de pedidos abiertos a proveedores y devoluciones pendientes de NC.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => router.push('/compras')} className="h-8 text-xs font-bold rounded-xl gap-1">
              Ir a Compras <ArrowUpRight size={12} />
            </Button>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5 max-h-80 overflow-y-auto">
            {pendingOrders.length === 0 && ncAlerts.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground flex flex-col items-center gap-1.5">
                <CheckCircle2 size={22} className="text-emerald-500" />
                Sin órdenes pendientes ni devoluciones esperando Nota de Crédito.
              </div>
            ) : (
              <>
                {pendingOrders.map((po) => (
                  <div key={po.id} className="p-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.04] flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-foreground truncate">📄 {po.code} — {po.supplierName}</div>
                      <div className="text-[10px] text-muted-foreground">{po.itemsCount} ítems · Destino: {po.destinationWarehouse}</div>
                    </div>
                    <span className="font-mono font-bold shrink-0">${po.total.toFixed(2)}</span>
                  </div>
                ))}
                {ncAlerts.map((nc) => (
                  <div key={nc.id} className="p-2.5 rounded-xl border border-rose-500/25 bg-rose-500/[0.04] flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-foreground truncate">🔔 Esperando NC — {nc.entityName}</div>
                      <div className="text-[10px] text-muted-foreground truncate">{nc.itemsSummary}</div>
                    </div>
                    {nc.estimatedAmount ? (
                      <span className="font-mono font-bold shrink-0">${Number(nc.estimatedAmount).toFixed(2)}</span>
                    ) : null}
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
