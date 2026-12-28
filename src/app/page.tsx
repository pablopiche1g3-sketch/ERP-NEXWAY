'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { 
  ShoppingCart, 
  Truck, 
  BarChart3, 
  Building2, 
  CalendarClock, 
  Clock,
  FileText, 
  ArrowLeftRight, 
  ClipboardList, 
  Users, 
  Package, 
  Building, 
  ShieldCheck,
  Search,
  ChevronRight,
  Sparkles,
  Info,
  SlidersHorizontal,
  Bell,
  ArrowUpRight,
  TrendingUp,
  Activity,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  AlertCircle,
  X,
  Layers,
  ExternalLink,
  Warehouse as WarehouseIcon,
  Tag,
  Command,
  BrainCircuit,
  Bot,
  Wallet,
  Calculator,
  Scissors,
  MapPin,
  Bike,
  Factory,
  PackageCheck,
  Plus
} from 'lucide-react';
import Link from 'next/link';
import { useUser, hasPermission, isAdminRole } from '@/supabase/compat';
import { supabase } from '@/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ModeToggle } from '@/components/mode-toggle';
import { useUiStyle } from '@/components/theme-provider';
import { useToast } from '@/hooks/use-toast';
import { useRouter } from 'next/navigation';
import { AsistenteGuiaERP } from '@/components/AsistenteGuiaERP';
import { BMS_SNOOZE_EVENT, isBmsTaskSnoozed, readBmsSnoozedMap } from '@/components/AgendaWidget';
import { RoleOperationalAssistant, type RoleLiveMetrics } from '@/components/RoleOperationalAssistant';
import { WarehouseRestockModal } from '@/components/WarehouseRestockModal';
import { PwaInstallButton } from '@/components/PwaInstallButton';
import { useBms, isBmsTaskVisibleForRole } from '@/contexts/BmsContext';
import { loadProductFractionRules, type ProductFractionRule } from '@/lib/product-fraction-rules';
import { checkDteInvalidationDeadline } from '@/lib/hacienda-tax-2026';
import { useInbox } from '@/contexts/InboxContext';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import {
  resolveUserWorkspace,
  type RoleActionIconName,
  type WorkspaceAccent,
} from '@/lib/role-dashboard-config';

interface ModuleConfig {
  id: string;
  title: string;
  description: string;
  path: string;
  iconBg: string;
  glowClass: string;
  icon: React.ReactNode;
}

export default function Home() {
  const router = useRouter();
  const { toast } = useToast();
  const { user, role, isAdmin, permissions, assignedWarehouseId } = useUser();
  const restrictedWarehouseId = !isAdmin && assignedWarehouseId ? assignedWarehouseId : null;
  const { isModuleAllowed, isTabVisible } = useTenantPlan();
  const { uiStyle } = useUiStyle();
  const isEnterprise = uiStyle === 'empresarial' || uiStyle === 'coral';
  const { tasks: bmsTasks, operatingDateLabel, isOperatingDateAdvanced } = useBms();
  const { openEntityThread } = useInbox();
  const [bmsSnoozedMap, setBmsSnoozedMap] = useState<Record<string, { date: string; signature: string }>>({});
  useEffect(() => {
    setBmsSnoozedMap(readBmsSnoozedMap());
    const sync = () => setBmsSnoozedMap(readBmsSnoozedMap());
    window.addEventListener(BMS_SNOOZE_EVENT, sync);
    return () => window.removeEventListener(BMS_SNOOZE_EVENT, sync);
  }, []);
  const bmsPendingCount = useMemo(
    () =>
      (bmsTasks || []).filter(
        (t) =>
          t.status === 'pending' &&
          isBmsTaskVisibleForRole(t, role, isAdmin) &&
          !isBmsTaskSnoozed(t, bmsSnoozedMap)
      ).length,
    [bmsTasks, bmsSnoozedMap, role, isAdmin]
  );

  // Estados para Buscador Rápido de Existencias
  const [stockQuery, setStockQuery] = useState('');
  const [isStockSearchOpen, setIsStockSearchOpen] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [inventoryList, setInventoryList] = useState<any[]>([]);
  const [stockMap, setStockMap] = useState<Record<string, Record<string, number>>>({});
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loadingStock, setLoadingStock] = useState(false);
  const [selectedProductStock, setSelectedProductStock] = useState<any | null>(null);
  const [priceListsMap, setPriceListsMap] = useState<Record<string, Array<{ listName: string; price: number }>>>({});
  const [fractionRulesMap, setFractionRulesMap] = useState<Record<string, ProductFractionRule>>({});
  const [expiringDteCount, setExpiringDteCount] = useState<number>(0);

  const visibleWarehouses = useMemo(
    () =>
      restrictedWarehouseId
        ? warehouses.filter((w) => w.id === restrictedWarehouseId)
        : warehouses,
    [warehouses, restrictedWarehouseId]
  );

  useEffect(() => {
    const fetchStockData = async () => {
      setLoadingStock(true);
      try {
        const [invRes, stockRes, whRes, plRes, pliRes, frRules] = await Promise.all([
          supabase.from('inventory').select('*').order('name'),
          supabase.from('inventory_stock').select('*'),
          supabase.from('warehouses').select('*').order('name'),
          supabase.from('price_lists').select('id, name').then((r) => (r.error ? { data: [] } : r)),
          supabase.from('price_list_items').select('price_list_id, sku, price').then((r) => (r.error ? { data: [] } : r)),
          loadProductFractionRules().catch(() => ({} as Record<string, ProductFractionRule>)),
        ]);

        setInventoryList(invRes.data || []);
        setWarehouses(whRes.data || []);
        setFractionRulesMap(frRules || {});

        const plNameById: Record<string, string> = {};
        (plRes.data || []).forEach((pl: any) => {
          if (pl?.id) plNameById[pl.id] = pl.name || 'Lista';
        });
        const pMap: Record<string, Array<{ listName: string; price: number }>> = {};
        (pliRes.data || []).forEach((it: any) => {
          const skuKey = String(it?.sku || '').trim().toUpperCase();
          const pr = Number(it?.price || 0);
          if (!skuKey || pr <= 0) return;
          if (!pMap[skuKey]) pMap[skuKey] = [];
          pMap[skuKey].push({ listName: plNameById[it.price_list_id] || 'Especial', price: pr });
        });
        setPriceListsMap(pMap);

        const map: Record<string, Record<string, number>> = {};
        (stockRes.data || []).forEach((row: any) => {
          if (!map[row.sku]) map[row.sku] = {};
          map[row.sku][row.warehouse_id] = parseFloat(row.quantity) || 0;
        });
        setStockMap(map);

        // Consulta ligera para marcador de facturas próximas a vencer plazo de anulación MH (<= 3 días)
        try {
          const sinceIso = new Date(Date.now() - 45 * 86400000).toISOString();
          const { data: recentSales } = await supabase
            .from('sales')
            .select('id, doc_type, status, created_at')
            .gte('created_at', sinceIso)
            .neq('status', 'CANCELADA')
            .limit(120);
          const countExpiring = (recentSales || []).filter((s: any) => {
            const tipoDte = String(s.doc_type || '').toUpperCase().includes('CCF') ? '03' : '01';
            const chk = checkDteInvalidationDeadline(tipoDte, s.created_at || new Date().toISOString());
            return chk.allowed && chk.remainingDays <= 3;
          }).length;
          setExpiringDteCount(countExpiring);
        } catch {
          setExpiringDteCount(0);
        }
      } catch (err) {
        console.error('Error cargando existencias para búsqueda rápida:', err);
      } finally {
        setLoadingStock(false);
      }
    };

    fetchStockData();
  }, []);

  // Productos filtrados para la búsqueda rápida
  const filteredStockResults = useMemo(() => {
    if (!stockQuery.trim()) return [];
    const q = stockQuery.toLowerCase().trim();
    return inventoryList.filter(p => 
      (p.name && p.name.toLowerCase().includes(q)) ||
      (p.sku && p.sku.toLowerCase().includes(q)) ||
      (p.category && p.category.toLowerCase().includes(q)) ||
      (p.barcode && p.barcode.toLowerCase().includes(q))
    ).slice(0, 8); // Top 8 resultados rápidos
  }, [stockQuery, inventoryList]);

  // Total de stock para un producto (restringido a la bodega asignada si aplica)
  const getProductTotalStock = (sku: string) => {
    const whStocks = stockMap[sku] || {};
    if (restrictedWarehouseId) {
      return Number(whStocks[restrictedWarehouseId] || 0);
    }
    return Object.values(whStocks).reduce((a, b) => a + b, 0);
  };

  const [homeStockSearch, setHomeStockSearch] = useState('');
  const [homeStockWhFilter, setHomeStockWhFilter] = useState<string>('ALL');
  const [homeStockStatusFilter, setHomeStockStatusFilter] = useState<'ALL' | 'LOW' | 'OK'>('ALL');

  useEffect(() => {
    if (restrictedWarehouseId) {
      setHomeStockWhFilter(restrictedWarehouseId);
    } else if (assignedWarehouseId) {
      setHomeStockWhFilter(assignedWarehouseId);
    }
  }, [restrictedWarehouseId, assignedWarehouseId]);

  // Listado filtrado para el Monitor de Existencias por Bodega en Pantalla Principal (Bodeguero / Logística)
  const warehouseHomeStockRows = useMemo(() => {
    const q = homeStockSearch.trim().toLowerCase();
    const effectiveWhFilter = restrictedWarehouseId || homeStockWhFilter;
    return inventoryList
      .map((p) => {
        const byWh = stockMap[p.sku] || {};
        const selectedQty =
          effectiveWhFilter === 'ALL'
            ? Object.values(byWh).reduce((a, b) => a + b, 0)
            : Number(byWh[effectiveWhFilter] || 0);
        const minStock = Number(p.min_stock || 5);
        return {
          ...p,
          byWh,
          selectedQty,
          minStock,
          isOut: selectedQty <= 0,
          isLow: selectedQty > 0 && selectedQty <= minStock,
        };
      })
      .filter((row) => {
        if (q) {
          const hay = `${row.name || ''} ${row.sku || ''} ${row.barcode || ''} ${row.location || ''} ${row.category || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (homeStockStatusFilter === 'LOW') return row.isOut || row.isLow;
        if (homeStockStatusFilter === 'OK') return !row.isOut && !row.isLow;
        return true;
      })
      .sort((a, b) => a.selectedQty - b.selectedQty);
  }, [inventoryList, stockMap, homeStockSearch, homeStockWhFilter, homeStockStatusFilter, restrictedWarehouseId]);

  const modulesList: ModuleConfig[] = [
    { 
      id: 'billing', 
      title: 'Facturación', 
      description: 'Generar DTE y facturas', 
      path: '/billing', 
      iconBg: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 shadow-[0_0_16px_-3px_rgba(56,189,248,0.45)]',
      glowClass: 'hover:border-sky-500/50 hover:bg-sky-50/50 dark:hover:bg-sky-900/10',
      icon: <ShoppingCart size={22} className="drop-shadow-[0_0_6px_rgba(56,189,248,0.75)]" /> 
    },
    { 
      id: 'purchases', 
      title: 'Registro de Compra', 
      description: 'Entrada de mercadería', 
      path: '/compras', 
      iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 shadow-[0_0_16px_-3px_rgba(52,211,153,0.45)]',
      glowClass: 'hover:border-emerald-500/50 hover:bg-emerald-50/50 dark:hover:bg-emerald-900/10',
      icon: <Truck size={22} className="drop-shadow-[0_0_6px_rgba(52,211,153,0.75)]" /> 
    },
    { 
      id: 'quotations', 
      title: 'Cotización', 
      description: 'Presupuestos para clientes', 
      path: '/billing?tab=cotizaciones', 
      iconBg: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30 shadow-[0_0_16px_-3px_rgba(251,146,60,0.45)]',
      glowClass: 'hover:border-orange-500/50 hover:bg-orange-50/50 dark:hover:bg-orange-900/10',
      icon: <FileText size={22} className="drop-shadow-[0_0_6px_rgba(251,146,60,0.75)]" /> 
    },
    { 
      id: 'orders', 
      title: 'Orden de Compra', 
      description: 'Gestión de pedidos', 
      path: '/compras?tab=ordenes', 
      iconBg: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30 shadow-[0_0_16px_-3px_rgba(192,132,252,0.45)]',
      glowClass: 'hover:border-purple-500/50 hover:bg-purple-50/50 dark:hover:bg-purple-900/10',
      icon: <ClipboardList size={22} className="drop-shadow-[0_0_6px_rgba(192,132,252,0.75)]" />
    },
    { 
      id: 'customers', 
      title: 'Registro de Cliente', 
      description: 'Contribuyentes y CF', 
      path: '/directorio?tab=clientes', 
      iconBg: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 shadow-[0_0_16px_-3px_rgba(129,140,248,0.45)]',
      glowClass: 'hover:border-indigo-500/50 hover:bg-indigo-50/50 dark:hover:bg-indigo-900/10',
      icon: <Users size={22} className="drop-shadow-[0_0_6px_rgba(129,140,248,0.75)]" /> 
    },
    { 
      id: 'documents', 
      title: 'Bóveda Documental', 
      description: 'Visor DTE JSON y archivos', 
      path: '/management?tab=documental', 
      iconBg: 'bg-pink-500/15 text-pink-600 dark:text-pink-400 border border-pink-500/30 shadow-[0_0_16px_-3px_rgba(244,114,182,0.45)]',
      glowClass: 'hover:border-pink-500/50 hover:bg-pink-50/50 dark:hover:bg-pink-900/10',
      icon: <FileText size={22} className="drop-shadow-[0_0_6px_rgba(244,114,182,0.75)]" /> 
    },
    { 
      id: 'inventory', 
      title: 'Inventario', 
      description: 'Control de existencias', 
      path: '/logistica?tab=inventario', 
      iconBg: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 shadow-[0_0_16px_-3px_rgba(251,113,133,0.45)]',
      glowClass: 'hover:border-rose-500/50 hover:bg-rose-50/50 dark:hover:bg-rose-900/10',
      icon: <Package size={22} className="drop-shadow-[0_0_6px_rgba(251,113,133,0.75)]" /> 
    },
    { 
      id: 'accounting', 
      title: 'Contabilidad', 
      description: 'Libros y finanzas', 
      path: '/accounting', 
      iconBg: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 shadow-[0_0_16px_-3px_rgba(96,165,250,0.45)]',
      glowClass: 'hover:border-blue-500/50 hover:bg-blue-50/50 dark:hover:bg-blue-900/10',
      icon: <BarChart3 size={22} className="drop-shadow-[0_0_6px_rgba(96,165,250,0.75)]" /> 
    },
    { 
      id: 'suppliers', 
      title: 'Proveedores', 
      description: 'Catálogo de compras', 
      path: '/directorio?tab=proveedores', 
      iconBg: 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border border-teal-500/30 shadow-[0_0_16px_-3px_rgba(45,212,191,0.45)]',
      glowClass: 'hover:border-teal-500/50 hover:bg-teal-50/50 dark:hover:bg-teal-900/10',
      icon: <Building2 size={22} className="drop-shadow-[0_0_6px_rgba(45,212,191,0.75)]" />
    },
    { 
      id: 'quedan', 
      title: 'Gestión de Quedan', 
      description: 'Cuentas por pagar', 
      path: '/finanzas?tab=quedan', 
      iconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shadow-[0_0_16px_-3px_rgba(251,191,36,0.45)]',
      glowClass: 'hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-amber-900/10',
      icon: <CalendarClock size={22} className="drop-shadow-[0_0_6px_rgba(251,191,36,0.75)]" /> 
    },
    { 
      id: 'transfers', 
      title: 'Traslados', 
      description: 'Movimiento entre bodegas', 
      path: '/logistica?tab=traslados', 
      iconBg: 'bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400 border border-fuchsia-500/30 shadow-[0_0_16px_-3px_rgba(232,121,249,0.45)]',
      glowClass: 'hover:border-fuchsia-500/50 hover:bg-fuchsia-50/50 dark:hover:bg-fuchsia-900/10',
      icon: <ArrowLeftRight size={22} className="drop-shadow-[0_0_6px_rgba(232,121,249,0.75)]" /> 
    },
    { 
      id: 'crm', 
      title: 'CRM Comercial', 
      description: 'Gestión de clientes y embudo', 
      path: '/crm', 
      iconBg: 'bg-amber-500/15 text-amber-500 dark:text-amber-400 border border-amber-500/35 shadow-[0_0_18px_-3px_rgba(245,158,11,0.55)]',
      glowClass: 'hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-amber-900/10',
      icon: <Sparkles size={22} className="drop-shadow-[0_0_7px_rgba(245,158,11,0.85)]" /> 
    },
    { 
      id: 'institutional', 
      title: 'Institucional', 
      description: 'Información general', 
      path: '/institutional', 
      iconBg: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 shadow-[0_0_16px_-3px_rgba(34,211,238,0.45)]',
      glowClass: 'hover:border-cyan-500/50 hover:bg-cyan-50/50 dark:hover:bg-cyan-900/10',
      icon: <Building size={22} className="drop-shadow-[0_0_6px_rgba(34,211,238,0.75)]" /> 
    },
    { 
      id: 'management', 
      title: 'Gerencia', 
      description: 'Panel de control', 
      path: '/management', 
      iconBg: 'bg-violet-500/15 text-violet-600 dark:text-violet-400 border border-violet-500/30 shadow-[0_0_16px_-3px_rgba(167,139,250,0.45)]',
      glowClass: 'hover:border-violet-500/50 hover:bg-violet-50/50 dark:hover:bg-violet-900/10',
      icon: <ShieldCheck size={22} className="drop-shadow-[0_0_6px_rgba(167,139,250,0.75)]" /> 
    }
  ];

  const userRole = role ? role.toLowerCase().trim() : 'pedidos';
  const isUserAdmin = isAdmin || isAdminRole(role);
  const [roleMetrics, setRoleMetrics] = useState<RoleLiveMetrics | null>(null);
  const [isRestockModalOpen, setIsRestockModalOpen] = useState(false);
  const [restockInitialProduct, setRestockInitialProduct] = useState<any | null>(null);
  const [restockRefreshNonce, setRestockRefreshNonce] = useState(0);

  const workspace = useMemo(
    () =>
      resolveUserWorkspace({
        role,
        isAdmin,
        permissions,
        isModuleAllowed,
      }),
    [role, isAdmin, permissions, isModuleAllowed]
  );

  const canBillFromStock = workspace.canQuickBillFromSearch && isTabVisible('facturacion');
  const canQuoteFromStock = workspace.canQuickQuoteFromSearch && isTabVisible('cotizacion');

  const displayName = useMemo(() => {
    const metaName =
      (user?.user_metadata?.full_name as string) ||
      (user?.user_metadata?.name as string) ||
      '';
    if (metaName.trim()) return metaName.trim().split(' ')[0];
    const emailLocal = (user?.email || '').split('@')[0] || 'Usuario';
    return emailLocal.charAt(0).toUpperCase() + emailLocal.slice(1);
  }, [user]);

  const renderRoleActionIcon = (name: RoleActionIconName) => {
    switch (name) {
      case 'shopping-cart': return <ShoppingCart size={22} />;
      case 'file-text': return <FileText size={22} />;
      case 'wallet': return <Wallet size={22} />;
      case 'calculator': return <Calculator size={22} />;
      case 'truck': return <Truck size={22} />;
      case 'package-check': return <PackageCheck size={22} />;
      case 'scissors': return <Scissors size={22} />;
      case 'boxes': return <Boxes size={22} />;
      case 'sparkles': return <Sparkles size={22} />;
      case 'map-pin': return <MapPin size={22} />;
      case 'bike': return <Bike size={22} />;
      case 'users': return <Users size={22} />;
      case 'clipboard-list': return <ClipboardList size={22} />;
      case 'bar-chart': return <BarChart3 size={22} />;
      case 'building': return <Building size={22} />;
      case 'calendar-clock': return <CalendarClock size={22} />;
      case 'arrow-left-right': return <ArrowLeftRight size={22} />;
      case 'factory': return <Factory size={22} />;
      default: return <ShieldCheck size={22} />;
    }
  };

  const getAccentClasses = (accent: WorkspaceAccent) => {
    switch (accent) {
      case 'sky':
        return {
          icon: 'bg-sky-500/15 text-sky-500 dark:text-sky-400 border-sky-500/35 shadow-[0_0_16px_-3px_rgba(56,189,248,0.45)]',
          hover: 'hover:border-sky-500/50 hover:bg-sky-50/40 dark:hover:bg-sky-900/10',
          badge: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30',
        };
      case 'emerald':
        return {
          icon: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/35 shadow-[0_0_16px_-3px_rgba(52,211,153,0.45)]',
          hover: 'hover:border-emerald-500/50 hover:bg-emerald-50/40 dark:hover:bg-emerald-900/10',
          badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        };
      case 'amber':
        return {
          icon: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35 shadow-[0_0_16px_-3px_rgba(251,191,36,0.45)]',
          hover: 'hover:border-amber-500/50 hover:bg-amber-50/40 dark:hover:bg-amber-900/10',
          badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        };
      case 'orange':
        return {
          icon: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/35 shadow-[0_0_16px_-3px_rgba(251,146,60,0.45)]',
          hover: 'hover:border-orange-500/50 hover:bg-orange-50/40 dark:hover:bg-orange-900/10',
          badge: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
        };
      case 'violet':
        return {
          icon: 'bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/35 shadow-[0_0_16px_-3px_rgba(167,139,250,0.45)]',
          hover: 'hover:border-violet-500/50 hover:bg-violet-50/40 dark:hover:bg-violet-900/10',
          badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
        };
      case 'rose':
        return {
          icon: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35 shadow-[0_0_16px_-3px_rgba(251,113,133,0.45)]',
          hover: 'hover:border-rose-500/50 hover:bg-rose-50/40 dark:hover:bg-rose-900/10',
          badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        };
      case 'red':
        return {
          icon: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/40 shadow-[0_0_16px_-3px_rgba(239,68,68,0.5)]',
          hover: 'hover:border-red-500/60 hover:bg-red-50/40 dark:hover:bg-red-900/10',
          badge: 'bg-red-600 text-white border-red-500',
        };
      case 'cyan':
        return {
          icon: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/35 shadow-[0_0_16px_-3px_rgba(34,211,238,0.45)]',
          hover: 'hover:border-cyan-500/50 hover:bg-cyan-50/40 dark:hover:bg-cyan-900/10',
          badge: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
        };
      default:
        return {
          icon: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/35 shadow-[0_0_16px_-3px_rgba(129,140,248,0.45)]',
          hover: 'hover:border-indigo-500/50 hover:bg-indigo-50/40 dark:hover:bg-indigo-900/10',
          badge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
        };
    }
  };

  const hasAccess = (moduleId: string) => {
    if (!isModuleAllowed(moduleId)) return false;
    if (isUserAdmin) return true;
    return hasPermission(role, moduleId, permissions);
  };

  const filteredModules = modulesList.filter(module => hasAccess(module.id));

  const handleModuleClick = (moduleId: string, path: string, title: string) => {
    if (!hasAccess(moduleId)) {
      toast({
        variant: "destructive",
        title: "Acceso Restringido 🔒",
        description: `Tu rol actual no tiene autorización para acceder al módulo de "${title}".`
      });
      return;
    }
    router.push(path);
  };

  return (
    <div className="min-h-screen exec-page-backdrop p-4 md:p-8 lg:p-10 font-body select-none transition-colors duration-300 relative overflow-hidden">

      
      {/* Header Dashboard Adaptativo por Rol */}
      <header className="flex flex-col gap-5 mb-7 relative z-10">
        <div className="flex flex-col md:flex-row justify-between items-start gap-4">
          <div className="space-y-1">
            {workspace.mode === 'role_workspace' ? (
              <>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl md:text-2xl font-black text-foreground font-headline">
                    Hola, {displayName} · <span className="text-primary">Puesto: {workspace.roleLabel}</span>
                  </h1>
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${getAccentClasses(workspace.statusTone).badge}`}
                  >
                    {workspace.statusBadge}
                  </Badge>
                </div>
                <p className="text-muted-foreground text-xs md:text-sm">
                  {workspace.workspaceTitle}
                </p>
              </>
            ) : (
              <>
                <h1 className="text-2xl md:text-3xl font-black text-foreground font-headline tracking-tight">
                  ¡Bienvenido de vuelta,{' '}
                  <span className="exec-editorial-name font-semibold">{displayName}</span>! 👋
                </h1>
                <p className="text-muted-foreground text-xs md:text-sm mt-0.5 flex flex-wrap items-center gap-2">
                  <span>Centro de operaciones NexWay</span>
                  {operatingDateLabel && (
                    <Badge
                      variant="outline"
                      className={
                        isOperatingDateAdvanced
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold capitalize'
                          : 'border-border bg-muted/50 text-muted-foreground text-[10px] font-semibold capitalize'
                      }
                      title={
                        isOperatingDateAdvanced
                          ? 'El día anterior fue cerrado; la jornada operativa ya avanzó al siguiente día.'
                          : 'Fecha operativa actual del sistema'
                      }
                    >
                      📅 {operatingDateLabel}
                      {isOperatingDateAdvanced ? ' · Siguiente jornada activa' : ''}
                    </Badge>
                  )}
                </p>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.dispatchEvent(new CustomEvent('nexway:open-commands'))}
              title="Abrir paleta de comandos rápidos (Ctrl + K)"
              className="h-9 px-3 bg-card/80 border-border text-foreground hover:bg-accent font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
            >
              <Command size={14} className={isEnterprise ? "text-primary" : "text-indigo-500"} />
              <span className="hidden md:inline">Comandos</span>
              <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] rounded bg-muted border border-border font-mono text-muted-foreground">
                Ctrl+K
              </kbd>
            </Button>

            {workspace.mode === 'executive' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.dispatchEvent(new CustomEvent('nexway:open-bms'))}
                title="Abrir BMS Agenda"
                className="h-9 px-3 bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
              >
                <CheckCircle2 size={15} className="text-emerald-500" />
                <span>BMS Agenda</span>
                {bmsPendingCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 text-[10px] font-black rounded-full bg-rose-500 text-white leading-none">
                    {bmsPendingCount}
                  </span>
                )}
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              onClick={() => window.dispatchEvent(new CustomEvent('nexway:open-nexbot'))}
              title="Abrir asistente NexBot"
              className={`h-9 px-3.5 font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5 ${
                isEnterprise
                  ? 'bg-primary hover:bg-primary/90 text-primary-foreground'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
            >
              <Bot size={15} />
              <span>NexBot</span>
            </Button>

            <PwaInstallButton />
            <ModeToggle />
            {/* Perfil del Usuario Activo (Solo Iniciales en Móvil) */}
            <div className="hidden sm:flex items-center gap-2.5 bg-card border border-border p-1.5 pr-3.5 rounded-xl shadow-sm">
              <div className="w-7 h-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-black text-xs uppercase">
                {(user?.email?.slice(0, 2) || 'AD').toUpperCase()}
              </div>
              <div className="flex flex-col text-left">
                <span className="text-[10px] font-black text-foreground leading-tight">
                  {user?.email?.split('@')[0] || 'Administrador'}
                </span>
                <span className="text-[8px] font-black text-muted-foreground uppercase tracking-widest leading-none mt-0.5">
                  {userRole ? userRole.replace(/_/g, ' ') : 'Administrador'}
                </span>
              </div>
            </div>
            <div className="sm:hidden w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-black text-sm uppercase shadow-sm" title={user?.email || 'Usuario'}>
              {(user?.email?.slice(0, 2) || 'AD').toUpperCase()}
            </div>
          </div>
        </div>

        {/* Controles de barra inferior: BUSCADOR RÁPIDO DE EXISTENCIAS */}
        <div className="relative w-full z-30">
          <div className="flex items-center gap-3 w-full">
            {/* Buscador de Stock con Autocompletado */}
            <div className="relative flex-1">
              <Search className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 ${
                isEnterprise ? 'text-primary' : 'text-indigo-500 dark:text-indigo-400'
              }`} />
              <Input 
                type="text" 
                placeholder={`🔍 ${workspace.searchPlaceholder}`}
                value={stockQuery}
                onChange={(e) => setStockQuery(e.target.value.toUpperCase())}
                onFocus={() => setIsSearchFocused(true)}
                className={`h-12 pl-10 pr-10 bg-card text-xs font-bold rounded-2xl transition-all w-full border-border shadow-md uppercase ${
                  isEnterprise ? 'focus-visible:ring-primary' : 'focus-visible:ring-indigo-500'
                }`}
              />
              {stockQuery && (
                <button 
                  onClick={() => setStockQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Botón Lupa / Catálogo Completo */}
            <Button 
              onClick={() => setIsStockSearchOpen(true)}
              className={`h-12 px-5 text-xs font-black rounded-2xl transition-all flex items-center gap-2 shrink-0 ${
                isEnterprise
                  ? 'bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-600/20'
              }`}
            >
              <Boxes size={16} />
              <span className="hidden sm:inline">Consultar Existencias</span>
            </Button>
          </div>

          {/* DROPDOWN FLOTANTE DE RESULTADOS RÁPIDOS */}
          {isSearchFocused && stockQuery.trim().length > 0 && (
            <div 
              className="absolute top-full left-0 right-0 mt-2 bg-card/95 backdrop-blur-md border border-border rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-2 p-2 max-h-96 overflow-y-auto"
            >
              <div className="flex justify-between items-center px-3 py-1.5 border-b border-border/50 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                <span>Resultados de Stock ({filteredStockResults.length})</span>
                <span className="text-indigo-500 cursor-pointer hover:underline" onClick={() => setIsStockSearchOpen(true)}>
                  Abrir vista completa ➔
                </span>
              </div>

              {filteredStockResults.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground italic">
                  No se encontraron productos con "{stockQuery}"
                </div>
              ) : (
                <div className="divide-y divide-border/30">
                  {filteredStockResults.map((p) => {
                    const total = getProductTotalStock(p.sku);
                    const isAvailable = total > 5;
                    const isLow = total > 0 && total <= 5;
                    const isOut = total <= 0;

                    return (
                      <div 
                        key={p.sku} 
                        onClick={() => setSelectedProductStock(p)}
                        className="p-3 hover:bg-muted/50 rounded-xl cursor-pointer transition-colors flex items-center justify-between gap-3 group"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-foreground group-hover:text-indigo-500 transition-colors truncate">
                              {p.name}
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                              {p.sku}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground mt-1">
                            {!workspace.hidePricesInQuickSearch ? (
                              <>
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono font-black text-[11px]">
                                  PVP: ${parseFloat(p.price || 0).toFixed(2)}
                                </span>
                                <span className="text-[10px] font-mono text-muted-foreground">
                                  (Sin IVA: ${(parseFloat(p.price || 0) / 1.13).toFixed(2)})
                                </span>
                                {(priceListsMap[String(p.sku || '').trim().toUpperCase()] || []).slice(0, 2).map((pl, idx) => (
                                  <span
                                    key={`${p.sku}-pl-${idx}`}
                                    className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-semibold font-mono"
                                  >
                                    {pl.listName}: ${pl.price.toFixed(2)}
                                  </span>
                                ))}
                                {(fractionRulesMap[String(p.sku || '').trim().toUpperCase()]?.enabledFractions || [])
                                  .filter((f: any) => Number(f.customPrice ?? f.salePrice ?? f.price ?? 0) > 0)
                                  .slice(0, 2)
                                  .map((f: any, fIdx: number) => (
                                    <span
                                      key={`${p.sku}-fr-${f.fractionText || fIdx}`}
                                      className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold font-mono"
                                    >
                                      {f.label || f.fractionText}: ${Number(f.customPrice ?? f.salePrice ?? f.price ?? 0).toFixed(2)}
                                    </span>
                                  ))}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigator.clipboard?.writeText(`${p.name} (${p.sku}) — $${parseFloat(p.price || 0).toFixed(2)}`);
                                    toast({ title: 'Precio copiado', description: `${p.name}: $${parseFloat(p.price || 0).toFixed(2)}` });
                                  }}
                                  className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                                >
                                  Copiar precio
                                </button>
                              </>
                            ) : (
                              <span>Ubicación: <strong className="text-indigo-500 font-semibold">{p.location || 'Sin pasillo'}</strong></span>
                            )}
                            {p.category && <span>• {p.category}</span>}
                          </div>
                        </div>

                        {/* Badges de Existencia */}
                        <div className="text-right shrink-0 flex items-center gap-3">
                          <div className="flex flex-col items-end">
                            <span className="text-sm font-black font-mono text-foreground">{total} unds</span>
                            <Badge className={`border-0 text-[8px] font-black uppercase px-1.5 py-0.2 ${
                              isAvailable ? 'bg-emerald-500/20 text-emerald-500' : isLow ? 'bg-amber-500/20 text-amber-500' : 'bg-rose-500/20 text-rose-500'
                            }`}>
                              {isAvailable ? 'Disponible' : isLow ? 'Stock Bajo' : 'Agotado'}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-1">
                            {canBillFromStock && (
                              <Button 
                                size="sm" 
                                variant="ghost" 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  router.push(`/billing?addSku=${encodeURIComponent(p.sku)}`);
                                }}
                                className="h-8 w-8 p-0 rounded-lg text-indigo-500 hover:bg-indigo-500/10"
                                title="Facturar en POS"
                              >
                                <ShoppingCart size={15} />
                              </Button>
                            )}
                            {canQuoteFromStock && (
                              <Button 
                                size="sm" 
                                variant="ghost" 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  router.push(`/billing?tab=cotizacion&addSku=${encodeURIComponent(p.sku)}`);
                                }}
                                className="h-8 w-8 p-0 rounded-lg text-orange-500 hover:bg-orange-500/10"
                                title="Agregar a Cotización"
                              >
                                <FileText size={15} />
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {expiringDteCount > 0 && (
        <button
          type="button"
          onClick={() => router.push('/billing?tab=historial')}
          className="w-full mb-4 px-4 py-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/15 transition-colors flex items-center justify-between gap-3 text-left"
        >
          <span className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
            <Clock size={14} className="shrink-0" />
            <span>
              <strong>{expiringDteCount}</strong> documento(s) DTE próximos a vencer su plazo legal de anulación MH (≤ 3 días).
            </span>
          </span>
          <span className="text-[11px] font-black text-amber-700 dark:text-amber-200 whitespace-nowrap flex items-center gap-1">
            Revisar Historial <ChevronRight size={13} />
          </span>
        </button>
      )}

      {workspace.mode === 'executive' ? (
        <>
          {/* Asistente de Puesta en Marcha y Control (Vista Ejecutiva Admin / Gerencia) */}
          <AsistenteGuiaERP />

          {/* Contenedor central: Módulos principales armonizado con estilo cristal */}
          <Card className="exec-glass-shell rounded-3xl mb-8 overflow-hidden relative z-10 border-0 shadow-sm">
            <div className="p-6 border-b border-slate-200/70 dark:border-slate-700/50 flex items-center justify-between flex-wrap gap-4">
              <div>
                <h2 className="text-sm font-bold text-foreground uppercase tracking-wider font-headline">Módulos principales</h2>
                <p className="text-[11px] text-muted-foreground leading-normal mt-0.5">Accede rápidamente a las funciones más utilizadas.</p>
              </div>
              <Button 
                variant="outline" 
                onClick={() => router.push('/management')}
                className="h-9 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 bg-white/80 dark:bg-slate-900/70"
              >
                <ShieldCheck size={14} /> Ajustar Módulos
              </Button>
            </div>
            <CardContent className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {modulesList.filter((m) => isModuleAllowed(m.id)).map((m) => {
                  const hasModuleAccess = hasAccess(m.id);
                  return (
                    <div 
                      key={m.id}
                      onClick={() => handleModuleClick(m.id, m.path, m.title)}
                      className={`exec-glass-card p-5 rounded-2xl flex items-center justify-between gap-4 cursor-pointer group transition-all duration-200 hover:-translate-y-1 hover:shadow-lg relative overflow-hidden ${
                        isEnterprise
                          ? 'hover:border-primary/40'
                          : m.glowClass
                      }`}
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className={`w-12 h-12 shrink-0 rounded-xl flex items-center justify-center transition-all duration-200 group-hover:scale-105 ${m.iconBg}`}>
                          {m.icon}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xs font-black text-foreground group-hover:text-primary transition-colors leading-snug flex items-center gap-1.5">
                            {m.title}
                            {!hasModuleAccess && (
                              <Badge variant="outline" className="text-[7px] px-1 h-3.5 border-amber-500/20 text-amber-500 bg-amber-500/5">
                                Cerrado
                              </Badge>
                            )}
                          </h3>
                          <p className="text-[10px] text-muted-foreground truncate leading-normal mt-0.5">{m.description}</p>
                        </div>
                      </div>
                      <ChevronRight size={14} className="text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all duration-300 shrink-0" />
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <>
          {/* Asistente Operativo Inteligente adaptado al Puesto */}
          <RoleOperationalAssistant
            workspace={workspace}
            inventoryList={inventoryList}
            stockMap={stockMap}
            refreshNonce={restockRefreshNonce}
            onOpenRestockModal={() => {
              setRestockInitialProduct(null);
              setIsRestockModalOpen(true);
            }}
            onMetricsChange={setRoleMetrics}
          />

          {/* Estación de Trabajo del Puesto (Solo funciones activas, cero módulos cerrados) */}
          <Card className="bg-card rounded-2xl mb-8 overflow-hidden relative z-10 border-border shadow-sm">
            <div className="p-5 md:p-6 border-b border-border flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-xs md:text-sm font-black text-foreground uppercase tracking-wider font-headline">
                  Tus Funciones del Puesto
                </h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Accesos directos a las operaciones asignadas a tu cargo de <strong>{workspace.roleLabel}</strong>.
                </p>
              </div>
              <Badge variant="secondary" className="text-[10px] font-bold px-2.5 py-1 rounded-full">
                {workspace.primaryActions.length + workspace.extraActions.length} función(es) habilitada(s)
              </Badge>
            </div>

            <CardContent className="p-5 md:p-6 space-y-6">
              {workspace.primaryActions.length === 0 && workspace.extraActions.length === 0 ? (
                <div className="py-12 text-center space-y-2 border border-dashed border-border rounded-2xl">
                  <ShieldCheck className="mx-auto h-8 w-8 text-muted-foreground/50" />
                  <p className="text-sm font-bold text-foreground">Aún no tienes funciones operativas asignadas</p>
                  <p className="text-xs text-muted-foreground">
                    Solicita al administrador que active tus permisos en Gerencia → Control de Usuarios.
                  </p>
                </div>
              ) : (
                <>
                  {workspace.primaryActions.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
                      {workspace.primaryActions.map((act) => {
                        const styles = getAccentClasses(act.accent);
                        const liveCount =
                          act.liveBadgeKey && roleMetrics ? roleMetrics[act.liveBadgeKey] : 0;

                        return (
                          <button
                            key={act.id}
                            type="button"
                            onClick={() => router.push(act.path)}
                            className={`text-left bg-card border border-border shadow-sm p-5 rounded-2xl flex items-center justify-between gap-4 cursor-pointer group transition-all duration-200 ${
                              isEnterprise ? 'hover:border-primary/40 hover:bg-accent/40' : styles.hover
                            }`}
                          >
                            <div className="flex items-start gap-4 min-w-0">
                              <div
                                className={`w-12 h-12 shrink-0 rounded-xl border flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${styles.icon}`}
                              >
                                {renderRoleActionIcon(act.icon)}
                              </div>
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm font-black text-foreground group-hover:text-primary transition-colors leading-snug">
                                    {act.title}
                                  </h3>
                                  {liveCount > 0 && (
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${styles.badge}`}
                                    >
                                      {liveCount} {act.liveBadgeSuffix || 'activos'}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground leading-relaxed">
                                  {act.description}
                                </p>
                              </div>
                            </div>
                            <ChevronRight
                              size={16}
                              className="text-muted-foreground group-hover:text-primary group-hover:translate-x-1 transition-all shrink-0"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Funciones adicionales habilitadas dinámicamente desde Control de Usuarios */}
                  {workspace.extraActions.length > 0 && (
                    <div className="pt-4 border-t border-border/70 space-y-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                        <Plus size={13} className="text-primary" />
                        <span>Funciones adicionales asignadas</span>
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        {workspace.extraActions.map((extra) => {
                          const styles = getAccentClasses(extra.accent);
                          return (
                            <button
                              key={extra.id}
                              type="button"
                              onClick={() => router.push(extra.path)}
                              className="inline-flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-muted/35 hover:bg-muted/70 border border-border hover:border-primary/40 transition-all text-left group"
                            >
                              <span
                                className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 [&>svg]:w-4 [&>svg]:h-4 ${styles.icon}`}
                              >
                                {renderRoleActionIcon(extra.icon)}
                              </span>
                              <div>
                                <p className="text-xs font-bold text-foreground group-hover:text-primary leading-tight">
                                  {extra.title}
                                </p>
                                <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">
                                  {extra.description}
                                </p>
                              </div>
                              <ChevronRight size={13} className="text-muted-foreground group-hover:text-primary ml-1" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Monitor Directo de Existencias de Productos por Bodega (sin precios/costos para Bodeguero) */}
          {(workspace.roleKey === 'bodeguero' ||
            workspace.roleKey === 'motociclista' ||
            workspace.roleKey === 'sub_encargado' ||
            workspace.primaryActions.some((a) => a.moduleId === 'logistica') ||
            workspace.extraActions.some((a) => a.moduleId === 'logistica')) && (
            <Card className="bg-card rounded-2xl mb-8 overflow-hidden relative z-10 border-border shadow-sm">
              <div className="p-5 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-500 border border-rose-500/30 flex items-center justify-center shrink-0">
                    <Boxes size={18} />
                  </div>
                  <div>
                    <h2 className="text-xs md:text-sm font-black text-foreground uppercase tracking-wider font-headline">
                      Existencias de Productos por Bodega
                    </h2>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Consulta el stock real por almacén y ubicación física. Toca <strong>Pedir Producto</strong> para agregar directo a la Hoja de Pedido del proveedor.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={homeStockSearch}
                      onChange={(e) => setHomeStockSearch(e.target.value.toUpperCase())}
                      placeholder="Buscar SKU, producto o pasillo..."
                      className="h-9 pl-8 text-xs font-bold uppercase rounded-xl"
                    />
                  </div>

                  {restrictedWarehouseId ? (
                    <span className="h-9 px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1.5">
                      <WarehouseIcon size={13} />
                      {visibleWarehouses[0]?.name || 'Mi Bodega Asignada'}
                    </span>
                  ) : (
                    <select
                      value={homeStockWhFilter}
                      onChange={(e) => setHomeStockWhFilter(e.target.value)}
                      className="h-9 px-3 rounded-xl border border-border bg-background text-xs font-bold text-foreground"
                    >
                      <option value="ALL">Todas las bodegas ({warehouses.length})</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex items-center bg-muted/50 p-1 rounded-xl border border-border">
                    <button
                      type="button"
                      onClick={() => setHomeStockStatusFilter('ALL')}
                      className={`px-2.5 h-7 rounded-lg text-[11px] font-bold transition-all ${
                        homeStockStatusFilter === 'ALL'
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setHomeStockStatusFilter('LOW')}
                      className={`px-2.5 h-7 rounded-lg text-[11px] font-bold transition-all ${
                        homeStockStatusFilter === 'LOW'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Bajos / Agotados
                    </button>
                    <button
                      type="button"
                      onClick={() => setHomeStockStatusFilter('OK')}
                      className={`px-2.5 h-7 rounded-lg text-[11px] font-bold transition-all ${
                        homeStockStatusFilter === 'OK'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Disponibles
                    </button>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 sticky top-0 border-b border-border text-[10px] font-black uppercase text-muted-foreground z-10">
                    <tr>
                      <th className="px-4 py-3">Producto / SKU</th>
                      <th className="px-4 py-3">Ubicación</th>
                      <th className="px-4 py-3">Desglose por Bodega</th>
                      <th className="px-4 py-3 text-center">Existencia</th>
                      <th className="px-4 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {loadingStock ? (
                      <tr>
                        <td colSpan={5} className="text-center py-10 text-xs text-muted-foreground">
                          Cargando existencias en tiempo real...
                        </td>
                      </tr>
                    ) : warehouseHomeStockRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-10 text-xs text-muted-foreground italic">
                          No hay productos que coincidan con el filtro actual.
                        </td>
                      </tr>
                    ) : (
                      warehouseHomeStockRows.slice(0, 40).map((row) => (
                        <tr
                          key={row.sku}
                          onClick={() => setSelectedProductStock(row)}
                          className="hover:bg-muted/35 cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-3 align-top">
                            <p className="font-bold text-foreground leading-snug">{row.name}</p>
                            <span className="font-mono text-[10px] text-muted-foreground">{row.sku}</span>
                          </td>
                          <td className="px-4 py-3 align-top">
                            {row.location ? (
                              <Badge variant="secondary" className="text-[10px] bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-0 font-bold">
                                📍 {row.location}
                              </Badge>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="flex flex-wrap gap-1">
                              {visibleWarehouses.map((w) => {
                                const qWh = Number(row.byWh[w.id] || 0);
                                const isMyWh = assignedWarehouseId && w.id === assignedWarehouseId;
                                return (
                                  <span
                                    key={w.id}
                                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                                      isMyWh
                                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/50'
                                        : qWh <= 0
                                        ? 'bg-rose-500/10 text-rose-500 border-rose-500/25'
                                        : 'bg-muted/40 text-foreground border-border'
                                    }`}
                                  >
                                    {isMyWh ? '⭐ ' : ''}{w.name}: {qWh}
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top text-center">
                            <div className="font-mono font-black text-sm text-foreground">{row.selectedQty} uds</div>
                            <Badge
                              className={`mt-0.5 border-0 text-[9px] font-black uppercase px-2 py-0.2 ${
                                row.isOut
                                  ? 'bg-rose-500/20 text-rose-500'
                                  : row.isLow
                                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                                  : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {row.isOut ? 'Agotado' : row.isLow ? 'Stock Bajo' : 'Disponible'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 align-top text-right" onClick={(e) => e.stopPropagation()}>
                            <Button
                              type="button"
                              size="sm"
                              variant={row.isOut || row.isLow ? 'default' : 'outline'}
                              onClick={() => {
                                setRestockInitialProduct(row);
                                setIsRestockModalOpen(true);
                              }}
                              className={`h-8 text-[11px] font-bold rounded-xl ${
                                row.isOut || row.isLow
                                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                                  : ''
                              }`}
                            >
                              Pedir Producto
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {warehouseHomeStockRows.length > 40 && (
                <div className="px-4 py-2.5 border-t border-border bg-muted/20 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Mostrando 40 de {warehouseHomeStockRows.length} productos (usa el buscador para filtrar).</span>
                  <button
                    type="button"
                    onClick={() => setIsStockSearchOpen(true)}
                    className="font-bold text-primary hover:underline"
                  >
                    Ver catálogo completo ➔
                  </button>
                </div>
              )}
            </Card>
          )}
        </>
      )}

      {/* ─── MODAL 1: CONSULTA RÁPIDA DE EXISTENCIAS (LUPA DE STOCK) ─── */}
      <Dialog open={isStockSearchOpen} onOpenChange={setIsStockSearchOpen}>
        <DialogContent className="max-w-3xl rounded-3xl p-6 bg-card border shadow-2xl space-y-4 max-h-[88vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-lg font-black flex items-center gap-2">
              <Boxes className="text-indigo-500" size={22} /> Consulta Rápida de Existencias
            </DialogTitle>
            <DialogDescription className="text-xs">
              Verifica el stock físico y ubicación en tiempo real de todos los productos del inventario.
            </DialogDescription>
          </DialogHeader>

          {/* Buscador dentro del Modal */}
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo-500 w-4 h-4" />
            <Input 
              type="text" 
              placeholder="Buscar por Nombre, SKU, Categoría o Código de Barras..." 
              value={stockQuery}
              onChange={(e) => setStockQuery(e.target.value)}
              autoFocus
              className="h-11 pl-10 pr-4 rounded-xl text-xs font-bold bg-muted/40 border-border"
            />
          </div>

          {/* Tabla de Resultados de Existencias */}
          <div className="flex-1 overflow-y-auto border rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/60 sticky top-0 border-b text-[10px] font-black uppercase text-muted-foreground">
                <tr>
                  <th className="p-3">Producto / SKU</th>
                  <th className="p-3 text-center">Categoría</th>
                  {!workspace.hidePricesInQuickSearch ? (
                    <th className="p-3 text-right">Precio Venta</th>
                  ) : (
                    <th className="p-3 text-center">Ubicación</th>
                  )}
                  <th className="p-3 text-center">Stock Total</th>
                  <th className="p-3 text-center">Estado</th>
                  <th className="p-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {(stockQuery.trim() ? filteredStockResults : inventoryList.slice(0, 20)).map((prod) => {
                  const total = getProductTotalStock(prod.sku);
                  const isAvailable = total > 5;
                  const isLow = total > 0 && total <= 5;

                  return (
                    <tr 
                      key={prod.sku} 
                      onClick={() => setSelectedProductStock(prod)}
                      className="hover:bg-muted/40 cursor-pointer transition-colors"
                    >
                      <td className="p-3">
                        <strong className="text-foreground block">{prod.name}</strong>
                        <span className="text-[10px] text-muted-foreground font-mono">{prod.sku}</span>
                      </td>
                      <td className="p-3 text-center">
                        <span className="text-[11px] text-muted-foreground">{prod.category || 'General'}</span>
                      </td>
                      {!workspace.hidePricesInQuickSearch ? (
                        <td className="p-3 text-right font-mono font-bold text-foreground">
                          ${parseFloat(prod.price || 0).toFixed(2)}
                        </td>
                      ) : (
                        <td className="p-3 text-center text-[11px] font-bold text-indigo-500">
                          {prod.location || 'Sin pasillo'}
                        </td>
                      )}
                      <td className="p-3 text-center font-mono font-black text-sm text-foreground">
                        {total} unds
                      </td>
                      <td className="p-3 text-center">
                        <Badge className={`border-0 text-[9px] font-black uppercase px-2 py-0.5 ${
                          isAvailable ? 'bg-emerald-500/20 text-emerald-500' : isLow ? 'bg-amber-500/20 text-amber-500' : 'bg-rose-500/20 text-rose-500'
                        }`}>
                          {isAvailable ? 'Disponible' : isLow ? 'Stock Bajo' : 'Agotado'}
                        </Badge>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                          {canBillFromStock && (
                            <Button 
                              size="sm" 
                              variant="outline" 
                              onClick={() => {
                                setIsStockSearchOpen(false);
                                router.push(`/billing?addSku=${encodeURIComponent(prod.sku)}`);
                              }}
                              className="h-8 text-[11px] font-bold rounded-xl text-indigo-600 dark:text-indigo-400"
                            >
                              <ShoppingCart size={13} className="mr-1" /> Facturar
                            </Button>
                          )}
                          {canQuoteFromStock && (
                            <Button 
                              size="sm" 
                              variant="outline" 
                              onClick={() => {
                                setIsStockSearchOpen(false);
                                router.push(`/billing?tab=cotizacion&addSku=${encodeURIComponent(prod.sku)}`);
                              }}
                              className="h-8 text-[11px] font-bold rounded-xl text-orange-600 dark:text-orange-400 border-orange-500/30 hover:bg-orange-500/10"
                            >
                              <FileText size={13} className="mr-1" /> Cotizar
                            </Button>
                          )}
                          {!canBillFromStock && !canQuoteFromStock && (
                            <Button 
                              size="sm" 
                              variant="outline" 
                              onClick={() => setSelectedProductStock(prod)}
                              className="h-8 text-[11px] font-bold rounded-xl"
                            >
                              Ver Bodegas
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── MODAL 2: DESGLOSE DE EXISTENCIAS POR BODEGA ──────────────── */}
      <Dialog open={!!selectedProductStock} onOpenChange={(open) => !open && setSelectedProductStock(null)}>
        <DialogContent className="max-w-md rounded-3xl p-6 bg-card border shadow-2xl space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <WarehouseIcon className="text-indigo-500" size={20} /> Desglose de Existencias por Bodega
            </DialogTitle>
            <DialogDescription className="text-xs">
              Ubicación física del producto en cada almacén de la empresa.
            </DialogDescription>
          </DialogHeader>

          {selectedProductStock && (
            <div className="space-y-4">
              {/* Resumen del Producto */}
              <div className="p-4 bg-muted/40 rounded-2xl border space-y-2 text-xs">
                <div>
                  <h4 className="font-black text-sm text-foreground">{selectedProductStock.name}</h4>
                  <span className="text-[10px] font-mono text-muted-foreground">SKU: {selectedProductStock.sku}</span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t text-[11px]">
                  {!workspace.hidePricesInQuickSearch ? (
                    <span>Precio de Venta: <strong className="font-mono text-foreground font-bold">${parseFloat(selectedProductStock.price || 0).toFixed(2)}</strong></span>
                  ) : (
                    <span>Ubicación física: <strong className="text-indigo-500 font-bold">{selectedProductStock.location || 'Sin pasillo'}</strong></span>
                  )}
                  <span>{restrictedWarehouseId ? 'Mi Bodega:' : 'Stock Global:'} <strong className="font-mono text-indigo-600 dark:text-indigo-400 font-black text-sm">{getProductTotalStock(selectedProductStock.sku)} unds</strong></span>
                </div>
              </div>

              {/* Lista de Bodegas */}
              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-muted-foreground">
                  {restrictedWarehouseId ? 'Existencia en tu Bodega Asignada' : 'Existencias por Bodega / Sucursal'}
                </Label>
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {visibleWarehouses.map((wh) => {
                    const qty = (stockMap[selectedProductStock.sku] || {})[wh.id] || 0;
                    return (
                      <div key={wh.id} className="flex justify-between items-center p-2.5 bg-card border rounded-xl text-xs">
                        <div className="flex items-center gap-2">
                          <WarehouseIcon size={14} className="text-muted-foreground" />
                          <span className="font-bold text-foreground">{wh.name}</span>
                        </div>
                        <span className={`font-mono font-black ${qty > 0 ? 'text-foreground' : 'text-rose-500'}`}>
                          {qty} unds
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t">
                {canBillFromStock && (
                  <Button 
                    onClick={() => {
                      const sku = selectedProductStock.sku;
                      setSelectedProductStock(null);
                      setIsStockSearchOpen(false);
                      router.push(`/billing?addSku=${encodeURIComponent(sku)}`);
                    }}
                    className="flex-1 min-w-[140px] h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black"
                  >
                    <ShoppingCart size={14} className="mr-1.5" /> Facturar en POS
                  </Button>
                )}
                {canQuoteFromStock && (
                  <Button 
                    onClick={() => {
                      const sku = selectedProductStock.sku;
                      setSelectedProductStock(null);
                      setIsStockSearchOpen(false);
                      router.push(`/billing?tab=cotizacion&addSku=${encodeURIComponent(sku)}`);
                    }}
                    className="flex-1 min-w-[140px] h-10 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black"
                  >
                    <FileText size={14} className="mr-1.5" /> Cotizar Producto
                  </Button>
                )}
                {!canBillFromStock && !canQuoteFromStock && (
                  <Button
                    type="button"
                    onClick={() => {
                      const prod = selectedProductStock;
                      setSelectedProductStock(null);
                      setIsStockSearchOpen(false);
                      setRestockInitialProduct(prod);
                      setIsRestockModalOpen(true);
                    }}
                    className="flex-1 h-10 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black"
                  >
                    <AlertTriangle size={14} className="mr-1.5" /> Reportar Stock Bajo / Pedir
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const prod = selectedProductStock;
                    setSelectedProductStock(null);
                    setIsStockSearchOpen(false);
                    openEntityThread({
                      category: 'BODEGA',
                      entityType: 'PRODUCTO_SKU',
                      entityId: prod.sku,
                      entityLabel: `${prod.name} [${prod.sku}]`,
                      entityRoute: '/logistica?tab=inventario',
                      targetArea: 'BODEGA',
                      summaryPayload: {
                        sku: prod.sku,
                        notes: `Stock global actual: ${getProductTotalStock(prod.sku)} unds`,
                      },
                    });
                  }}
                  className="h-10 rounded-xl border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-black px-3.5"
                >
                  <Truck size={14} className="mr-1.5" /> Consultar a Bodega
                </Button>
                <Button 
                  variant="outline" 
                  onClick={() => {
                    setSelectedProductStock(null);
                    setIsStockSearchOpen(false);
                    router.push('/logistica?tab=inventario');
                  }}
                  className="h-10 rounded-xl text-xs font-bold"
                >
                  Ver en Logística
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── MODAL 3: SUGERIR PEDIDO / REPORTAR STOCK BAJO (BODEGUERO) ─── */}
      <WarehouseRestockModal
        open={isRestockModalOpen}
        onOpenChange={(open) => {
          setIsRestockModalOpen(open);
          if (!open) setRestockInitialProduct(null);
        }}
        inventoryList={inventoryList}
        stockMap={stockMap}
        warehouses={warehouses}
        lockedWarehouseId={isUserAdmin ? null : assignedWarehouseId}
        operatorLabel={displayName || user?.email || 'Bodeguero'}
        initialProduct={restockInitialProduct}
        onSaved={() => setRestockRefreshNonce((n) => n + 1)}
        toast={toast}
      />

    </div>
  );
}