'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Bike,
  Boxes,
  Calculator,
  CheckCircle2,
  ClipboardList,
  FileText,
  MapPin,
  Package,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  Truck,
  Wallet,
} from 'lucide-react';
import { supabase } from '@/supabase/client';
import { type ResolvedRoleWorkspace } from '@/lib/role-dashboard-config';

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
};

interface AlertPill {
  id: string;
  label: string;
  path: string;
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
  onMetricsChange?: (metrics: RoleLiveMetrics) => void;
}

export function RoleOperationalAssistant({
  workspace,
  inventoryList,
  stockMap,
  onMetricsChange,
}: RoleOperationalAssistantProps) {
  const router = useRouter();
  const [metrics, setMetrics] = useState<RoleLiveMetrics>(INITIAL_METRICS);
  const [loading, setLoading] = useState(false);

  // Stock crítico calculado desde inventario cargado (sin mostrar costos ni precios)
  const criticalStockCount = useMemo(() => {
    let count = 0;
    inventoryList.forEach((p) => {
      const whStocks = stockMap[p.sku] || {};
      const total = Object.values(whStocks).reduce((a, b) => a + b, 0);
      const minStock = Number(p.min_stock || 5);
      if (total <= minStock) count++;
    });
    return count;
  }, [inventoryList, stockMap]);

  const activeModuleSet = useMemo(() => {
    const set = new Set<string>();
    workspace.primaryActions.forEach((a) => set.add(a.moduleId));
    workspace.extraActions.forEach((a) => set.add(a.moduleId));
    return set;
  }, [workspace]);

  const loadLiveMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const next: RoleLiveMetrics = {
        ...INITIAL_METRICS,
        criticalStock: criticalStockCount,
      };

      const roleKey = workspace.roleKey;
      const tasks: Promise<void>[] = [];

      // 1. Datos de Caja / Ventas / Cotizaciones (Cajero, Vendedor, Sub-Encargado o si tiene billing)
      if (roleKey === 'cajero' || roleKey === 'vendedor' || activeModuleSet.has('billing')) {
        tasks.push(
          (async () => {
            const todayIso = new Date().toISOString().slice(0, 10);
            const [quotesRes, salesRes] = await Promise.all([
              supabase
                .from('quotations')
                .select('id, status')
                .in('status', ['PENDIENTE', 'APROBADA', 'ACTIVA', 'BORRADOR'])
                .limit(200),
              supabase
                .from('sales')
                .select('id, total, payment_method, payment_status, status, created_at')
                .order('created_at', { ascending: false })
                .limit(250),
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
                  creditsOpen++;
                }
              });
              next.todayCashTotal = Number(todaySum.toFixed(2));
              next.todayInvoicesCount = todayCount;
              next.creditsDue = creditsOpen;
            }
          })()
        );
      }

      // 2. Datos de Traslados / Picking / En Tránsito (Bodeguero, Motociclista, Sub-Encargado o si tiene logistica)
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
              .select('id, estado')
              .in('estado', ['SOLICITADO', 'EN_PICKING', 'DESPACHADO'])
              .limit(200);

            if (!error && Array.isArray(data)) {
              next.pendingPicking = data.filter(
                (t: any) => t.estado === 'SOLICITADO' || t.estado === 'EN_PICKING'
              ).length;
              next.inTransit = data.filter((t: any) => t.estado === 'DESPACHADO').length;
            } else if (typeof window !== 'undefined') {
              try {
                const raw = localStorage.getItem('nexway_circuit_transfers');
                const parsed = raw ? JSON.parse(raw) : [];
                if (Array.isArray(parsed)) {
                  next.pendingPicking = parsed.filter(
                    (t: any) => t.estado === 'SOLICITADO' || t.estado === 'EN_PICKING'
                  ).length;
                  next.inTransit = parsed.filter((t: any) => t.estado === 'DESPACHADO').length;
                }
              } catch {}
            }
          })()
        );
      }

      // 3. Datos de Rutas de Motociclistas (Motociclista)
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

      // 4. Datos de Visitas CRM (Vendedor)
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

      // 5. Órdenes de Compra Pendientes (Pedidos o si tiene compras asignado)
      if (roleKey === 'pedidos' || activeModuleSet.has('compras')) {
        tasks.push(
          (async () => {
            const { data, error } = await supabase
              .from('purchase_orders')
              .select('id, status')
              .in('status', ['PENDIENTE', 'ENVIADA', 'APROBADA'])
              .limit(150);
            if (!error && Array.isArray(data)) {
              next.pendingOrders = data.length;
            }
          })()
        );
      }

      await Promise.all(tasks);
      setMetrics(next);
      onMetricsChange?.(next);
    } catch (err) {
      console.error('Error cargando Asistente Operativo por puesto:', err);
    } finally {
      setLoading(false);
    }
  }, [workspace.roleKey, criticalStockCount, activeModuleSet, onMetricsChange]);

  useEffect(() => {
    loadLiveMetrics();
  }, [loadLiveMetrics]);

  // Construir las píldoras exactas para el puesto actual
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
          label: `${metrics.pendingPicking} Traslado(s) por preparar (Picking)`,
          path: '/logistica?tab=traslados&step=despacho',
          tone: 'amber',
          icon: <Truck size={13} />,
        },
        {
          id: 'transit',
          label: `${metrics.inTransit} Carga(s) en tránsito por recibir`,
          path: '/logistica?tab=traslados&step=recepcion',
          tone: 'indigo',
          icon: <Package size={13} />,
        },
        {
          id: 'critical',
          label: `${metrics.criticalStock} Producto(s) en stock crítico`,
          path: '/logistica?tab=inventario',
          tone: metrics.criticalStock > 0 ? 'rose' : 'emerald',
          icon: <Boxes size={13} />,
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
      // sub_encargado / encargado / pedidos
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
          label: `${metrics.pendingOrders} Orden(es) de compra en seguimiento`,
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

    // Si tiene funciones EXTRA de Compras o Logística asignadas que no eran de su rol base, sumar alerta útil
    const hasExtraCompras = workspace.extraActions.some((a) => a.moduleId === 'compras');
    if (hasExtraCompras && metrics.pendingOrders > 0 && !list.some((p) => p.id.includes('orders'))) {
      list.push({
        id: 'extra_orders',
        label: `${metrics.pendingOrders} Pedido(s) de compra activos`,
        path: '/compras?tab=ordenes',
        tone: 'cyan',
        icon: <ClipboardList size={13} />,
      });
    }

    const hasExtraLogistica = workspace.extraActions.some((a) => a.moduleId === 'logistica');
    if (
      hasExtraLogistica &&
      (metrics.pendingPicking > 0 || metrics.inTransit > 0) &&
      !list.some((p) => p.id.includes('picking') || p.id.includes('transit'))
    ) {
      list.push({
        id: 'extra_transfers',
        label: `${metrics.pendingPicking + metrics.inTransit} Traslado(s) en movimiento`,
        path: '/logistica?tab=traslados',
        tone: 'cyan',
        icon: <Truck size={13} />,
      });
    }

    return list;
  }, [workspace, metrics, activeModuleSet]);

  return (
    <div className="mb-6 rounded-2xl bg-card border border-border shadow-sm p-4 md:p-5 relative z-10 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-primary/15 text-primary border border-primary/25 flex items-center justify-center">
            <Sparkles size={14} />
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

        <button
          type="button"
          onClick={loadLiveMetrics}
          disabled={loading}
          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground px-2.5 py-1 rounded-lg border border-border/70 bg-muted/30 transition-colors"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          Actualizar
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {pills.map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => router.push(pill.path)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.98] ${PILL_STYLES[pill.tone]}`}
          >
            {pill.icon}
            <span>{pill.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
