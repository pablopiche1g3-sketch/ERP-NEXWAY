'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Bike,
  Boxes,
  Calculator,
  CheckCircle2,
  ClipboardList,
  ClipboardPlus,
  FileText,
  Inbox,
  MapPin,
  Package,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  Truck,
  Wallet,
} from 'lucide-react';
import { supabase } from '@/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { type ResolvedRoleWorkspace } from '@/lib/role-dashboard-config';
import { useInbox } from '@/contexts/InboxContext';
import { useBms } from '@/contexts/BmsContext';
import { OperationalRemindersPanel } from '@/components/OperationalRemindersPanel';
import { loadRequisitionItems } from '@/lib/procurement-flow';

export interface RoleLiveMetrics {
  quotesReady: number;
  creditsDue: number;
  todayCashTotal: number;
  todayInvoicesCount: number;
  pendingPicking: number;
  inTransit: number;
  criticalStock: number;
  motoUrgent: number;
  motoPending: number;
  crmVisits: number;
  pendingOrders: number;
  restockSuggestions: number;
}

const INITIAL_METRICS: RoleLiveMetrics = {
  quotesReady: 0,
  creditsDue: 0,
  todayCashTotal: 0,
  todayInvoicesCount: 0,
  pendingPicking: 0,
  inTransit: 0,
  criticalStock: 0,
  motoUrgent: 0,
  motoPending: 0,
  crmVisits: 0,
  pendingOrders: 0,
  restockSuggestions: 0,
};

interface PendingTransferCard {
  id: string;
  correlativo: string;
  origen: string;
  destino: string;
  estado: string;
  solicitadoPor: string;
  itemsCount: number;
  totalUnits: number;
  observaciones?: string;
}

interface PendingOrderCard {
  id: string;
  code: string;
  supplier: string;
  destination: string;
  itemsCount: number;
  status: string;
}

interface RestockSuggestionCard {
  id: string;
  sku: string;
  name: string;
  warehouse: string;
  supplier?: string;
  suggestedQty: number;
  urgency?: 'NORMAL' | 'URGENTE';
  isNewProduct?: boolean;
  requestedBy: string;
  note?: string;
}

interface OverdueCreditEntry {
  id: string;
  correlative: string;
  customerName: string;
  balance: number;
  daysOverdue: number;
  isOverdue: boolean;
}

interface AlertPill {
  id: string;
  label: string;
  path?: string;
  onClick?: () => void;
  tone: 'amber' | 'rose' | 'emerald' | 'sky' | 'indigo' | 'orange' | 'cyan' | 'red';
  icon: React.ReactNode;
}

const PILL_STYLES: Record<AlertPill['tone'], string> = {
  amber:
    'bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border-amber-500/35',
  rose:
    'bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border-rose-500/35',
  red:
    'bg-red-600 hover:bg-red-700 text-white border-red-500 shadow-sm shadow-red-600/30',
  emerald:
    'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  sky:
    'bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 border-sky-500/35',
  indigo:
    'bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border-indigo-500/35',
  orange:
    'bg-orange-500/15 hover:bg-orange-500/25 text-orange-700 dark:text-orange-300 border-orange-500/35',
  cyan:
    'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-700 dark:text-cyan-300 border-cyan-500/35',
};

interface RoleOperationalAssistantProps {
  workspace: ResolvedRoleWorkspace;
  inventoryList: any[];
  stockMap: Record<string, Record<string, number>>;
  refreshNonce?: number;
  onOpenRestockModal?: () => void;
  onMetricsChange?: (metrics: RoleLiveMetrics) => void;
}

export function RoleOperationalAssistant({
  workspace,
  inventoryList,
  stockMap,
  refreshNonce = 0,
  onOpenRestockModal,
  onMetricsChange,
}: RoleOperationalAssistantProps) {
  const router = useRouter();
  const { openInbox, warehousePendingCount, approvalsPendingCount, queriesPendingCount } = useInbox();
  const { stats: bmsStats, auditSystem } = useBms();
  const [metrics, setMetrics] = useState<RoleLiveMetrics>(INITIAL_METRICS);
  const [pendingTransfersList, setPendingTransfersList] = useState<PendingTransferCard[]>([]);
  const [pendingOrdersList, setPendingOrdersList] = useState<PendingOrderCard[]>([]);
  const [restockSuggestionsList, setRestockSuggestionsList] = useState<RestockSuggestionCard[]>([]);
  const [overdueCreditsList, setOverdueCreditsList] = useState<OverdueCreditEntry[]>([]);
  const [overdueCreditsTotal, setOverdueCreditsTotal] = useState<number>(0);
  const [openCreditsTotal, setOpenCreditsTotal] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [isZeroStockModalOpen, setIsZeroStockModalOpen] = useState(false);
  const [showRemindersSection, setShowRemindersSection] = useState(true);
  const [remindersCount, setRemindersCount] = useState(0);

  // Fuente única de verdad desde BMS (sin duplicar cálculo de inventario)
  const outOfStockList = useMemo(
    () => bmsStats.outOfStockProductsList || [],
    [bmsStats.outOfStockProductsList]
  );
  const criticalStockCount = bmsStats.zeroStockProductsCount || (bmsStats.criticalProductsList || []).length;

  const activeModuleSet = useMemo(() => {
    const set = new Set<string>();
    workspace.primaryActions.forEach((a) => set.add(a.moduleId));
    workspace.extraActions.forEach((a) => set.add(a.moduleId));
    return set;
  }, [workspace]);

  const canSuggestRestock =
    workspace.roleKey === 'bodeguero' ||
    workspace.roleKey === 'sub_encargado' ||
    workspace.roleKey === 'pedidos' ||
    activeModuleSet.has('logistica');

  const loadLiveMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const next: RoleLiveMetrics = {
        ...INITIAL_METRICS,
        criticalStock: criticalStockCount,
      };

      let transfersFeed: PendingTransferCard[] = [];
      let ordersFeed: PendingOrderCard[] = [];
      let restockFeed: RestockSuggestionCard[] = [];
      let creditsFeed: OverdueCreditEntry[] = [];
      let overdueSum = 0;
      let openSum = 0;

      const roleKey = workspace.roleKey;
      const tasks: Promise<void>[] = [];

      // 1. Datos de Caja / Ventas / Cotizaciones / Créditos Vencidos
      if (
        roleKey === 'cajero' ||
        roleKey === 'vendedor' ||
        activeModuleSet.has('billing') ||
        activeModuleSet.has('finanzas')
      ) {
        tasks.push(
          (async () => {
            const todayIso = new Date().toISOString().slice(0, 10);
            const nowMs = Date.now();
            const [quotesRes, salesRes] = await Promise.all([
              supabase
                .from('quotations')
                .select('id, status')
                .in('status', ['PENDIENTE', 'APROBADA', 'ACTIVA', 'BORRADOR'])
                .limit(200),
              supabase
                .from('sales')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(300),
            ]);

            if (!quotesRes.error && Array.isArray(quotesRes.data)) {
              next.quotesReady = quotesRes.data.length;
            }

            if (!salesRes.error && Array.isArray(salesRes.data)) {
              let todaySum = 0;
              let todayCount = 0;
              let creditsOpen = 0;
              salesRes.data.forEach((s: any) => {
                if (s.status === 'CANCELADA' || s.status === 'ANULADA') return;
                const created = String(s.created_at || '').slice(0, 10);
                if (created === todayIso) {
                  todaySum += Number(s.total || 0);
                  todayCount++;
                }
                const pm = String(s.payment_method || '').toUpperCase();
                const ps = String(s.payment_status || '').toUpperCase();
                if ((pm.includes('CRED') || pm === 'CRÉDITO') && ps !== 'PAGADO' && ps !== 'PAGADA') {
                  const totalVal = Number(s.total || 0);
                  const paidVal = Number(s.amount_paid ?? s.paid_amount ?? 0);
                  const balance = Math.max(0, Number((totalVal - paidVal).toFixed(2)));
                  if (balance <= 0.009) return;
                  creditsOpen++;
                  openSum += balance;

                  const creditDays = Math.max(1, Number(s.credit_days || s.payment_terms_days || 30));
                  const createdMs = s.created_at ? new Date(s.created_at).getTime() : nowMs;
                  const dueMs = s.due_date
                    ? new Date(s.due_date).getTime()
                    : createdMs + creditDays * 24 * 60 * 60 * 1000;
                  const daysOverdue = Math.floor((nowMs - dueMs) / (24 * 60 * 60 * 1000));
                  const isOverdue = daysOverdue > 0;
                  if (isOverdue) {
                    overdueSum += balance;
                  }
                  creditsFeed.push({
                    id: String(s.id),
                    correlative: String(s.correlative || s.invoice_number || s.id.slice(0, 8)),
                    customerName: String(s.customer_name || 'Cliente Crédito'),
                    balance,
                    daysOverdue,
                    isOverdue,
                  });
                }
              });
              creditsFeed.sort((a, b) => b.daysOverdue - a.daysOverdue || b.balance - a.balance);
              next.todayCashTotal = Number(todaySum.toFixed(2));
              next.todayInvoicesCount = todayCount;
              next.creditsDue = creditsOpen;
            }
          })()
        );
      }

      // 2. Datos de Traslados / Solicitudes de Tiendas / Picking
      if (
        roleKey === 'bodeguero' ||
        roleKey === 'motociclista' ||
        roleKey === 'sub_encargado' ||
        activeModuleSet.has('logistica')
      ) {
        tasks.push(
          (async () => {
            const { data, error } = await supabase
              .from('traslados_circuito')
              .select('id, correlativo, origen_nombre, destino_nombre, estado, solicitado_por, items, total_items, observaciones, created_at')
              .in('estado', ['SOLICITADO', 'EN_PICKING', 'DESPACHADO'])
              .order('created_at', { ascending: false })
              .limit(100);

            let rows: any[] = !error && Array.isArray(data) ? data : [];
            if (rows.length === 0 && typeof window !== 'undefined') {
              try {
                const raw = localStorage.getItem('nexway_circuit_transfers');
                const parsed = raw ? JSON.parse(raw) : [];
                if (Array.isArray(parsed)) {
                  rows = parsed.filter((t: any) =>
                    ['SOLICITADO', 'EN_PICKING', 'DESPACHADO'].includes(String(t?.estado || '').toUpperCase())
                  );
                }
              } catch {}
            }

            const pickingRows = rows.filter(
              (t: any) => t.estado === 'SOLICITADO' || t.estado === 'EN_PICKING'
            );
            next.pendingPicking = pickingRows.length;
            next.inTransit = rows.filter((t: any) => t.estado === 'DESPACHADO').length;

            transfersFeed = pickingRows.slice(0, 6).map((t: any) => {
              const itemsArr = Array.isArray(t.items) ? t.items : [];
              const totalUnits =
                Number(t.total_items || 0) ||
                itemsArr.reduce((s: number, it: any) => s + Number(it?.quantity || it?.cantidad || 0), 0);
              return {
                id: String(t.id),
                correlativo: String(t.correlativo || 'TRA-PEND'),
                origen: String(t.origen_nombre || 'Bodega Origen'),
                destino: String(t.destino_nombre || 'Tienda Destino'),
                estado: String(t.estado || 'SOLICITADO'),
                solicitadoPor: String(t.solicitado_por || 'Tienda'),
                itemsCount: itemsArr.length,
                totalUnits,
                observaciones: t.observaciones || undefined,
              };
            });
          })()
        );
      }

      // 3. Hoja de Pedido del Bodeguero (`purchase_requisition_items`) + Órdenes de Compra
      if (
        roleKey === 'bodeguero' ||
        roleKey === 'sub_encargado' ||
        roleKey === 'pedidos' ||
        activeModuleSet.has('compras') ||
        activeModuleSet.has('logistica')
      ) {
        tasks.push(
          (async () => {
            const [poRes, bodegaSheetItems] = await Promise.all([
              supabase
                .from('purchase_orders')
                .select('*')
                .in('status', ['PENDIENTE', 'ENVIADA', 'APROBADA'])
                .order('created_at', { ascending: false })
                .limit(50),
              loadRequisitionItems('BODEGA').catch(() => []),
            ]);

            if (!poRes.error && Array.isArray(poRes.data)) {
              next.pendingOrders = poRes.data.length;
              ordersFeed = poRes.data.slice(0, 5).map((po: any) => ({
                id: String(po.id),
                code: String(po.code || po.po_number || po.order_number || `OC-${String(po.id || '').slice(0, 6).toUpperCase()}`),
                supplier: String(po.supplier_name || 'Proveedor'),
                destination: String(po.destination_warehouse || 'Bodega Central'),
                itemsCount: Array.isArray(po.items) ? po.items.length : 0,
                status: String(po.status || 'PENDIENTE'),
              }));
            }

            const activeBodegaLines = (bodegaSheetItems || []).filter((r) => r.status === 'PENDIENTE');
            next.restockSuggestions = activeBodegaLines.length;
            restockFeed = activeBodegaLines.slice(0, 8).map((r) => ({
              id: String(r.id),
              sku: String(r.product_sku || ''),
              name: String(r.product_name || r.product_sku || 'Producto'),
              warehouse: String(r.supplier_name || 'Sin proveedor'),
              supplier: String(r.supplier_name || 'Sin proveedor'),
              suggestedQty: Number(r.requested_qty || 1),
              urgency: r.priority === 'URGENTE' ? 'URGENTE' : 'NORMAL',
              isNewProduct: String(r.product_sku || '').startsWith('NUEVO-'),
              requestedBy: String(r.requested_by || 'Bodeguero'),
              note: r.note || undefined,
            }));
          })()
        );
      }

      // 4. Datos de Rutas de Motociclistas
      if (roleKey === 'motociclista') {
        tasks.push(
          (async () => {
            const { data } = await supabase
              .from('system_config')
              .select('value')
              .eq('key', 'erp_moto_routes_state')
              .maybeSingle();
            const stops = Array.isArray((data?.value as any)?.stops) ? (data?.value as any).stops : [];
            next.motoPending = stops.filter((s: any) => !s.delivered).length;
            next.motoUrgent = stops.filter((s: any) => !s.delivered && s.urgent).length;
          })()
        );
      }

      // 5. Datos de Visitas CRM
      if (roleKey === 'vendedor') {
        tasks.push(
          (async () => {
            const { data } = await supabase
              .from('system_config')
              .select('value')
              .eq('key', 'crm_seller_route_stops')
              .maybeSingle();
            const stops = Array.isArray(data?.value) ? data.value : [];
            next.crmVisits = stops.filter((s: any) => s.type !== 'BRANCH' && !s.visited).length;
          })()
        );
      }

      await Promise.all(tasks);
      setMetrics(next);
      setPendingTransfersList(transfersFeed);
      setPendingOrdersList(ordersFeed);
      setRestockSuggestionsList(restockFeed);
      setOverdueCreditsList(creditsFeed);
      setOverdueCreditsTotal(Number(overdueSum.toFixed(2)));
      setOpenCreditsTotal(Number(openSum.toFixed(2)));
      onMetricsChange?.(next);
    } catch (err) {
      console.error('Error cargando Asistente Operativo por puesto:', err);
    } finally {
      setLoading(false);
    }
  }, [workspace.roleKey, criticalStockCount, activeModuleSet, onMetricsChange]);

  useEffect(() => {
    loadLiveMetrics();
  }, [loadLiveMetrics, refreshNonce]);

  const pills = useMemo<AlertPill[]>(() => {
    const list: AlertPill[] = [];
    const r = workspace.roleKey;

    if (r === 'cajero') {
      list.push(
        {
          id: 'quotes',
          label: `${metrics.quotesReady} Cotización(es) lista(s) para facturar`,
          path: '/billing?tab=cotizacion',
          tone: 'orange',
          icon: <FileText size={13} />,
        },
        {
          id: 'credits',
          label: `${metrics.creditsDue} Crédito(s) con abono pendiente`,
          path: '/billing?tab=creditos',
          tone: metrics.creditsDue > 0 ? 'rose' : 'emerald',
          icon: <Wallet size={13} />,
        },
        {
          id: 'today_sales',
          label: `Facturado hoy: $${metrics.todayCashTotal.toFixed(2)} (${metrics.todayInvoicesCount} doc.)`,
          path: '/billing?tab=arqueo',
          tone: 'emerald',
          icon: <Calculator size={13} />,
        }
      );
    } else if (r === 'bodeguero') {
      list.push(
        {
          id: 'picking',
          label: `${metrics.pendingPicking} Solicitud(es) de Tienda por Preparar`,
          path: '/logistica?tab=traslados&step=despacho',
          tone: 'amber',
          icon: <Truck size={13} />,
        },
        {
          id: 'transit',
          label: `${metrics.inTransit} Carga(s) en Tránsito por Recibir`,
          path: '/logistica?tab=traslados&step=recepcion',
          tone: 'indigo',
          icon: <Package size={13} />,
        },
        {
          id: 'critical',
          label: `${metrics.criticalStock} Producto(s) por Reponer`,
          onClick: () => setIsZeroStockModalOpen(true),
          tone: metrics.criticalStock > 0 ? 'rose' : 'emerald',
          icon: <Boxes size={13} />,
        },
        {
          id: 'restock_reqs',
          label: `${metrics.restockSuggestions} Producto(s) en Hoja de Pedido`,
          onClick: onOpenRestockModal,
          tone: 'cyan',
          icon: <ClipboardList size={13} />,
        }
      );
    } else if (r === 'motociclista') {
      if (metrics.motoUrgent > 0) {
        list.push({
          id: 'moto_urgent',
          label: `🚨 ${metrics.motoUrgent} Entrega(s) URGENTE(S) hoy`,
          path: '/crm?tab=mapa&subtab=motociclistas',
          tone: 'red',
          icon: <AlertTriangle size={13} />,
        });
      }
      list.push(
        {
          id: 'moto_pending',
          label: `${metrics.motoPending} Cliente(s) pendiente(s) en tu recorrido`,
          path: '/crm?tab=mapa&subtab=motociclistas',
          tone: 'amber',
          icon: <Bike size={13} />,
        },
        {
          id: 'moto_transit',
          label: `${metrics.inTransit} Traslado(s) en tránsito entre tiendas`,
          path: '/logistica?tab=traslados&step=recepcion',
          tone: 'indigo',
          icon: <Truck size={13} />,
        }
      );
    } else if (r === 'vendedor') {
      list.push(
        {
          id: 'vend_quotes',
          label: `${metrics.quotesReady} Cotización(es) activa(s) por cerrar`,
          path: '/billing?tab=cotizacion',
          tone: 'orange',
          icon: <FileText size={13} />,
        },
        {
          id: 'vend_visits',
          label: `${metrics.crmVisits} Visita(s) pendiente(s) en mapa de ruta`,
          path: '/crm?tab=mapa&subtab=vendedores',
          tone: 'indigo',
          icon: <MapPin size={13} />,
        },
        {
          id: 'vend_crm',
          label: `Revisar oportunidades y stock prioritario`,
          path: '/crm',
          tone: 'amber',
          icon: <Sparkles size={13} />,
        }
      );
    } else if (r === 'contador') {
      list.push(
        {
          id: 'cont_audit',
          label: `Revisar Auditoría IVA y Libro Diario`,
          path: '/accounting',
          tone: 'sky',
          icon: <CheckCircle2 size={13} />,
        },
        {
          id: 'cont_cxc',
          label: `${metrics.creditsDue} Crédito(s) activos en cartera`,
          path: '/finanzas',
          tone: 'amber',
          icon: <Wallet size={13} />,
        }
      );
    } else {
      if (activeModuleSet.has('logistica')) {
        list.push(
          {
            id: 'gen_picking',
            label: `${metrics.pendingPicking} Traslado(s) por despachar`,
            path: '/logistica?tab=traslados&step=despacho',
            tone: 'amber',
            icon: <Truck size={13} />,
          },
          {
            id: 'gen_transit',
            label: `${metrics.inTransit} Carga(s) en tránsito`,
            path: '/logistica?tab=traslados&step=recepcion',
            tone: 'indigo',
            icon: <Package size={13} />,
          }
        );
      }
      if (activeModuleSet.has('compras')) {
        list.push({
          id: 'gen_orders',
          label: `${metrics.pendingOrders + metrics.restockSuggestions} Solicitud(es) de pedido activas`,
          path: '/compras?tab=ordenes',
          tone: 'emerald',
          icon: <ClipboardList size={13} />,
        });
      }
      if (activeModuleSet.has('billing')) {
        list.push({
          id: 'gen_quotes',
          label: `${metrics.quotesReady} Cotización(es) activa(s)`,
          path: '/billing?tab=cotizacion',
          tone: 'orange',
          icon: <ShoppingCart size={13} />,
        });
      }
    }

    // Sumar alerta si tiene Compras como función extra
    const hasExtraCompras = workspace.extraActions.some((a) => a.moduleId === 'compras');
    if (
      hasExtraCompras &&
      metrics.pendingOrders > 0 &&
      !list.some((p) => p.id.includes('orders') || p.id === 'restock_reqs')
    ) {
      list.push({
        id: 'extra_orders',
        label: `${metrics.pendingOrders} Pedido(s) de compra activos`,
        path: '/compras?tab=ordenes',
        tone: 'cyan',
        icon: <ClipboardList size={13} />,
      });
    }

    // Píldora directa de Productos Sin Existencias (0) desde BMS para todos los roles operativos relevantes
    const canSeeZeroStock =
      r === 'bodeguero' ||
      r === 'cajero' ||
      r === 'vendedor' ||
      r === 'sub_encargado' ||
      r === 'pedidos' ||
      activeModuleSet.has('logistica') ||
      activeModuleSet.has('billing') ||
      activeModuleSet.has('compras');

    if (canSeeZeroStock && outOfStockList.length > 0) {
      list.unshift({
        id: 'bms_zero_stock',
        label: `Sin Existencias (0): ${outOfStockList.length} prod.`,
        onClick: () => setIsZeroStockModalOpen(true),
        tone: 'red',
        icon: <AlertCircle size={13} />,
      });
    }

    // Píldora de Recordatorios y Entregas Pendientes
    list.push({
      id: 'reminders_toggle',
      label: `Recordatorios (${remindersCount})`,
      onClick: () => setShowRemindersSection((v) => !v),
      tone: remindersCount > 0 ? 'indigo' : 'sky',
      icon: <Bell size={13} />,
    });

    // Alertas en tiempo real de Mi Buzón (Tiendas <-> Bodega y Aprobaciones)
    if (warehousePendingCount > 0) {
      list.unshift({
        id: 'inbox_bodega',
        label: `${warehousePendingCount} Aviso(s) de Tienda en Mi Buzón`,
        onClick: () => openInbox('BODEGA'),
        tone: 'red',
        icon: <Inbox size={13} />,
      });
    }
    if (approvalsPendingCount > 0) {
      list.unshift({
        id: 'inbox_aprobaciones',
        label: `${approvalsPendingCount} Aprobación(es) con PIN en Mi Buzón`,
        onClick: () => openInbox('APROBACION'),
        tone: 'amber',
        icon: <Inbox size={13} />,
      });
    }
    if (queriesPendingCount > 0) {
      list.push({
        id: 'inbox_consultas',
        label: `${queriesPendingCount} Consulta(s) interna(s) abiertas`,
        onClick: () => openInbox('CONSULTA'),
        tone: 'sky',
        icon: <Inbox size={13} />,
      });
    }

    return list;
  }, [
    workspace,
    metrics,
    activeModuleSet,
    onOpenRestockModal,
    warehousePendingCount,
    approvalsPendingCount,
    queriesPendingCount,
    openInbox,
    outOfStockList.length,
    remindersCount,
  ]);

  const showRequestsBoard =
    canSuggestRestock &&
    (pendingTransfersList.length > 0 || pendingOrdersList.length > 0 || restockSuggestionsList.length > 0);

  return (
    <div className="mb-6 rounded-2xl bg-card border border-border shadow-sm p-4 md:p-5 relative z-10 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-primary/15 text-primary border border-primary/25 flex items-center justify-center shrink-0">
            <Sparkles size={15} />
          </div>
          <div>
            <h2 className="text-[11px] font-black uppercase tracking-wider text-foreground">
              {workspace.assistantTitle}
            </h2>
            <p className="text-[11px] text-muted-foreground leading-none mt-0.5">
              Resumen en tiempo real de tus pendientes de hoy — toca cualquier aviso para atenderlo.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canSuggestRestock && onOpenRestockModal && (
            <Button
              type="button"
              size="sm"
              onClick={onOpenRestockModal}
              className="h-8 px-3 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm gap-1.5"
            >
              <ClipboardPlus size={14} />
              Pedir Producto (Hoja de Pedido)
            </Button>
          )}
          <button
            type="button"
            onClick={() => {
              loadLiveMetrics();
              auditSystem();
            }}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground px-2.5 h-8 rounded-xl border border-border/70 bg-muted/30 transition-colors"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            Actualizar
          </button>
        </div>
      </div>

      {/* Píldoras de alertas rápidas */}
      <div className="flex flex-wrap items-center gap-2">
        {pills.map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => {
              if (pill.onClick) {
                pill.onClick();
              } else if (pill.path) {
                router.push(pill.path);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.98] ${PILL_STYLES[pill.tone]}`}
          >
            {pill.icon}
            <span>{pill.label}</span>
          </button>
        ))}
      </div>

      {/* Tarjeta Destacada y Muy Visible de Créditos Vencidos / Cartera Pendiente */}
      {overdueCreditsList.length > 0 && (
        (() => {
          const onlyOverdue = overdueCreditsList.filter((c) => c.isOverdue);
          const hasOverdue = onlyOverdue.length > 0;
          const targetRoute = activeModuleSet.has('finanzas')
            ? '/finanzas?tab=creditos'
            : '/billing?tab=creditos';
          return (
            <div
              className={`rounded-2xl border-2 p-4 md:p-5 space-y-3 transition-all ${
                hasOverdue
                  ? 'border-rose-500/60 bg-gradient-to-br from-rose-600/15 via-rose-500/[0.06] to-card shadow-md shadow-rose-500/10'
                  : 'border-amber-500/50 bg-gradient-to-br from-amber-500/15 via-amber-500/[0.05] to-card'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                      hasOverdue
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    <Wallet size={22} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-black uppercase tracking-tight text-foreground">
                        {hasOverdue ? '🚨 Créditos Vencidos en Mora' : 'Créditos Pendientes de Cobro'}
                      </h3>
                      <Badge
                        className={`text-xs font-black px-2.5 py-0.5 ${
                          hasOverdue ? 'bg-rose-600 text-white' : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {hasOverdue
                          ? `${onlyOverdue.length} vencido(s) · ${overdueCreditsList.length} total`
                          : `${overdueCreditsList.length} factura(s) al crédito`}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 mt-1">
                      {hasOverdue && (
                        <span className="text-lg sm:text-xl font-black font-mono text-rose-600 dark:text-rose-400">
                          ${overdueCreditsTotal.toFixed(2)}{' '}
                          <span className="text-[11px] font-sans font-bold uppercase text-rose-600/80 dark:text-rose-300">
                            vencido
                          </span>
                        </span>
                      )}
                      <span className="text-xs sm:text-sm font-bold text-muted-foreground font-mono">
                        Cartera abierta total: <strong className="text-foreground">${openCreditsTotal.toFixed(2)}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => router.push(targetRoute)}
                  className={`h-10 px-4 rounded-xl text-xs font-black gap-1.5 shrink-0 ${
                    hasOverdue
                      ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-md'
                      : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                  }`}
                >
                  <span>Ir a Cobrar / Ver Mora</span>
                  <ArrowRight size={14} />
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                {(hasOverdue ? onlyOverdue : overdueCreditsList).slice(0, 3).map((cr) => (
                  <button
                    key={cr.id}
                    type="button"
                    onClick={() => router.push(targetRoute)}
                    className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all hover:scale-[1.01] ${
                      cr.isOverdue
                        ? 'bg-rose-500/10 border-rose-500/35 hover:border-rose-500'
                        : 'bg-background/80 border-border hover:border-amber-500/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-foreground truncate">{cr.customerName}</div>
                      <div className="text-[10.5px] font-mono text-muted-foreground truncate">
                        {cr.correlative} ·{' '}
                        <span className={cr.isOverdue ? 'text-rose-600 dark:text-rose-400 font-black' : ''}>
                          {cr.isOverdue ? `${cr.daysOverdue} día(s) de atraso` : 'Vigente'}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-black font-mono text-rose-600 dark:text-rose-400 shrink-0">
                      ${cr.balance.toFixed(2)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })()
      )}

      {/* Bandeja Viva de Solicitudes de Pedido y Traslados en la Pantalla Principal */}
      {showRequestsBoard && (
        <div className="pt-3 border-t border-border/70 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
              <ClipboardList size={13} className="text-amber-500" />
              Solicitudes de Pedido y Traslado Activas Hoy
            </span>
            <span className="text-[10px] font-semibold text-muted-foreground">
              Visible en tiempo real para bodega y compras
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Solicitudes de Tiendas / Picking */}
            {pendingTransfersList.map((tr) => (
              <div
                key={tr.id}
                onClick={() => router.push('/logistica?tab=traslados&step=despacho')}
                className="p-3.5 rounded-xl bg-amber-500/[0.06] border border-amber-500/35 hover:border-amber-500/70 transition-all cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className="bg-amber-500 text-slate-950 text-[9px] font-black px-1.5 h-4">
                      SOLICITUD DE TIENDA
                    </Badge>
                    <span className="font-mono text-xs font-black text-foreground">{tr.correlativo}</span>
                  </div>
                  <p className="text-xs font-bold text-foreground flex items-center gap-1 truncate">
                    <span>{tr.origen}</span>
                    <ArrowRight size={12} className="text-amber-500 shrink-0" />
                    <span className="text-emerald-600 dark:text-emerald-400 truncate">{tr.destino}</span>
                  </p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    <strong>{tr.totalUnits} uds</strong> ({tr.itemsCount} SKUs) · Solicitó: {tr.solicitadoPor}
                    {tr.observaciones ? ` · "${tr.observaciones}"` : ''}
                  </p>
                </div>
                <span className="text-[11px] font-black text-amber-600 dark:text-amber-400 shrink-0">
                  Preparar ➔
                </span>
              </div>
            ))}

            {/* Órdenes de Compra Pendientes (sin costos para bodeguero) */}
            {pendingOrdersList.map((po) => (
              <div
                key={po.id}
                onClick={() => {
                  if (activeModuleSet.has('compras')) {
                    router.push('/compras?tab=ordenes');
                  } else {
                    router.push('/logistica?tab=inventario');
                  }
                }}
                className="p-3.5 rounded-xl bg-indigo-500/[0.06] border border-indigo-500/35 hover:border-indigo-500/70 transition-all cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className="bg-indigo-600 text-white text-[9px] font-black px-1.5 h-4">
                      SOLICITUD DE PEDIDO (OC)
                    </Badge>
                    <span className="font-mono text-xs font-black text-foreground">{po.code}</span>
                  </div>
                  <p className="text-xs font-bold text-foreground truncate">
                    Proveedor: {po.supplier}
                  </p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    Destino: <strong>{po.destination}</strong> · {po.itemsCount} línea(s) · Estado: {po.status}
                  </p>
                </div>
                <Badge variant="outline" className="text-[10px] font-bold shrink-0">
                  {po.status}
                </Badge>
              </div>
            ))}

            {/* Hoja de Pedido del Bodeguero (en vivo hacia Abastecimiento) */}
            {restockSuggestionsList.map((req) => (
              <div
                key={req.id}
                onClick={() => onOpenRestockModal?.()}
                className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                  req.urgency === 'URGENTE'
                    ? 'bg-rose-500/10 border-rose-500/45 hover:border-rose-500'
                    : 'bg-teal-500/[0.06] border-teal-500/35 hover:border-teal-500/70'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {req.urgency === 'URGENTE' ? (
                      <Badge className="bg-rose-600 text-white text-[9px] font-black px-1.5 h-4">
                        🚨 PEDIDO URGENTE
                      </Badge>
                    ) : req.isNewProduct ? (
                      <Badge className="bg-indigo-600 text-white text-[9px] font-black px-1.5 h-4">
                        PRODUCTO NUEVO
                      </Badge>
                    ) : (
                      <Badge className="bg-teal-600 text-white text-[9px] font-black px-1.5 h-4">
                        HOJA DE PEDIDO BODEGA
                      </Badge>
                    )}
                    <span className="font-mono text-[10px] text-muted-foreground">[{req.sku}]</span>
                  </div>
                  <p className="text-xs font-bold text-foreground truncate">{req.name}</p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    Proveedor: <strong>{req.supplier || req.warehouse}</strong> · Pedir:{' '}
                    <strong>+{req.suggestedQty} uds</strong> · Por: {req.requestedBy}
                  </p>
                </div>
                <span className="text-[10px] font-black text-teal-600 dark:text-teal-400 shrink-0">
                  Ver Hoja ➔
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Área Unificada de Recordatorios y Entregas Pendientes */}
      {showRemindersSection && (
        <OperationalRemindersPanel
          compact
          onPendingCountChange={setRemindersCount}
        />
      )}

      {/* Modal de Productos Sin Existencias (0) sin exponer costos */}
      <Dialog open={isZeroStockModalOpen} onOpenChange={setIsZeroStockModalOpen}>
        <DialogContent className="sm:max-w-2xl rounded-2xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-sm font-black flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <AlertCircle size={17} />
              Productos Sin Existencias (0) Detectados por BMS ({outOfStockList.length})
            </DialogTitle>
            <DialogDescription className="text-xs">
              Productos agotados a nivel global o en alguna bodega/sala de venta. Toca una acción para solicitar traslado o sugerir pedido.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
            <span className="text-[11px] text-muted-foreground">
              Total SKUs críticos: <strong>{criticalStockCount}</strong> · Sin existencias (0): <strong className="text-rose-600 dark:text-rose-400">{outOfStockList.length}</strong>
            </span>
            <div className="flex items-center gap-2">
              {canSuggestRestock && onOpenRestockModal && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setIsZeroStockModalOpen(false);
                    onOpenRestockModal();
                  }}
                  className="h-7 px-2.5 text-[11px] font-black bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg"
                >
                  + Sugerir Pedido
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setIsZeroStockModalOpen(false);
                  router.push('/logistica?tab=traslados');
                }}
                className="h-7 px-2.5 text-[11px] font-bold rounded-lg"
              >
                Ir a Traslados
              </Button>
            </div>
          </div>

          <div className="overflow-y-auto space-y-2 pr-1 flex-1">
            {outOfStockList.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No hay productos en 0 existencias en este momento.
              </div>
            ) : (
              outOfStockList.map((item) => (
                <div
                  key={item.sku}
                  className="p-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.04] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge className="bg-rose-600 text-white border-0 text-[9px] font-black h-4 px-1.5">
                        {item.isOutOfStockGlobal ? 'AGOTADO (0)' : '0 EN BODEGA'}
                      </Badge>
                      <span className="font-mono text-[11px] font-bold text-muted-foreground">[{item.sku}]</span>
                      <span className="text-xs font-black text-foreground truncate">{item.name}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      {item.outOfStockWarehouses && item.outOfStockWarehouses.length > 0 && (
                        <span className="text-rose-600 dark:text-rose-400 font-bold">
                          Sin stock en: {item.outOfStockWarehouses.join(', ')}
                        </span>
                      )}
                      {item.availableInWarehouses && item.availableInWarehouses.length > 0 && (
                        <Badge variant="outline" className="text-[9px] h-4 px-1.5 border-emerald-500/40 text-emerald-600 dark:text-emerald-400">
                          Disponible en {item.availableInWarehouses[0].name} ({item.availableInWarehouses[0].qty} uds)
                        </Badge>
                      )}
                      {item.activeOrderCode && (
                        <Badge variant="outline" className="text-[9px] h-4 px-1.5 border-amber-500/40 text-amber-600 dark:text-amber-300">
                          OC en camino: {item.activeOrderCode}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.availableInWarehouses && item.availableInWarehouses.length > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setIsZeroStockModalOpen(false);
                          router.push('/logistica?tab=traslados');
                        }}
                        className="h-7 px-2.5 text-[10px] font-bold rounded-lg border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                      >
                        Pedir Traslado
                      </Button>
                    ) : canSuggestRestock && onOpenRestockModal ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setIsZeroStockModalOpen(false);
                          onOpenRestockModal();
                        }}
                        className="h-7 px-2.5 text-[10px] font-bold rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950"
                      >
                        Sugerir Pedido
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
