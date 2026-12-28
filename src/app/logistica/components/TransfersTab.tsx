'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { 
  ArrowLeftRight, 
  Search, 
  Plus, 
  Trash2, 
  Warehouse, 
  Truck, 
  History, 
  Package, 
  CheckCircle2, 
  Loader2,
  MapPin,
  ArrowRight,
  ClipboardList,
  User,
  ShieldCheck,
  AlertTriangle,
  FileText,
  Boxes,
  RefreshCw,
  Send,
  Eye,
  Check,
  Zap,
  ShoppingCart,
  DollarSign,
  TrendingDown,
  Printer,
  ChevronRight,
  Building2,
  Filter,
  XCircle,
  Minus,
  ClipboardCheck,
  Barcode
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/supabase/use-user';
import { fetchSystemAppUsers } from '@/lib/session-operator';
import { EntityThreadButton } from '@/components/EntityThreadButton';
import {
  buildTransferGuideDocumentHtml,
  loadPrintBranding,
  printHtmlDocument,
} from '@/lib/print-engine';
import { buildDteV2Document } from '@/lib/dte/schemas-v2';
import { logAuditEvent } from '@/lib/audit-trail';
import { useBms, logNexbotEvent } from '@/contexts/BmsContext';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import { loadStandbyExcludedSkuSet } from '@/lib/standby-catalog';

const RECENT_DRIVERS_STORAGE_KEY = 'nexway_recent_transfer_drivers';
const PRESET_DRIVERS = [
  'Personal Interno (Mostrador)',
  'Motociclista / Mensajero',
  'Camión Propio',
];

export interface TransferCircuitItem {
  id: string;
  sku: string;
  name: string;
  quantity: number;
  requestedQty?: number;
  cost?: number;
  picked?: boolean;
  receivedQty?: number;
}

export interface TransferCircuitRecord {
  id: string;
  correlativo: string;
  origen_id: string;
  origen_nombre: string;
  destino_id: string;
  destino_nombre: string;
  pending_shortages?: Array<{ sku: string; name: string; quantity: number; cost?: number }>;
  tipo: 'INTERNO' | 'INTERTIENDA' | 'SOLICITUD_TIENDA';
  estado: 'PENDIENTE' | 'SOLICITADO' | 'EN_PICKING' | 'DESPACHADO' | 'RECIBIDO' | 'CANCELADO';
  solicitado_por: string;
  despachado_por?: string;
  recibido_por?: string;
  cancelado_por?: string;
  transportista?: string;
  vehiculo_placa?: string;
  observaciones?: string;
  items: TransferCircuitItem[];
  created_at: string;
  despachado_at?: string;
  recibido_at?: string;
  cancelado_at?: string;
}

export interface ReplenishmentSuggestion {
  sku: string;
  producto_nombre: string;
  sucursal_id: string;
  sucursal_nombre: string;
  stock_actual: number;
  stock_reservado: number;
  stock_minimo: number;
  punto_reorden: number;
  stock_maximo: number;
  cantidad_sugerida: number;
  costo_unitario: number;
  total_estimado: number;
  proveedor_nombre: string;
  bestSourceWarehouseId?: string;
  bestSourceWarehouseName?: string;
  sourceAvailableStock: number;
}

export default function TransfersTab() {
  const { toast } = useToast();
  const { user, isAdmin, assignedWarehouseId } = useUser();
  const restrictedWarehouseId = !isAdmin && assignedWarehouseId ? assignedWarehouseId : null;
  const { auditSystem } = useBms();
  const { singleStoreMode, isModuleAllowed } = useTenantPlan();
  const showOptionalFiscalDte04 = !singleStoreMode && isModuleAllowed('billing');

  const [activeTab, setActiveTab] = useState<'solicitud' | 'despacho' | 'recepcion' | 'reabastecimiento' | 'historial'>('solicitud');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const step = (new URLSearchParams(window.location.search).get('step') || '').toLowerCase().trim();
    if (step === 'solicitud' || step === 'despacho' || step === 'recepcion' || step === 'reabastecimiento' || step === 'historial') {
      setActiveTab(step);
    }
  }, []);
  const [loading, setLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  // Datos Generales
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [standbyExcludedSkus, setStandbyExcludedSkus] = useState<Set<string>>(new Set());
  const [stockMap, setStockMap] = useState<Record<string, number>>({}); // sku::warehouse_id -> qty
  const [hasWarehouseStockRows, setHasWarehouseStockRows] = useState<boolean>(false);
  const [transfers, setTransfers] = useState<TransferCircuitRecord[]>([]);
  const [operatorName, setOperatorName] = useState<string>('');

  // Formulario de Solicitud de Traslado
  const [sourceWarehouseId, setSourceWarehouseId] = useState<string>('');
  const [destinationWarehouseId, setDestinationWarehouseId] = useState<string>('');
  const [transferType, setTransferType] = useState<'INTERNO' | 'INTERTIENDA'>('INTERNO');
  const [productSearch, setProductSearch] = useState<string>('');
  const [onlyInStock, setOnlyInStock] = useState<boolean>(true);
  const [onlyLowDestStock, setOnlyLowDestStock] = useState<boolean>(false);
  const [cart, setCart] = useState<TransferCircuitItem[]>([]);
  const [notes, setNotes] = useState<string>('');
  const [isExpressMode, setIsExpressMode] = useState<boolean>(false);

  // Transportistas recientes
  const [recentDrivers, setRecentDrivers] = useState<string[]>([]);

  // Modal de Recepción Verificada (control de faltantes)
  const [receivingTransfer, setReceivingTransfer] = useState<TransferCircuitRecord | null>(null);
  const [receptionQuantities, setReceptionQuantities] = useState<Record<string, number>>({});
  const [receptionNotes, setReceptionNotes] = useState<string>('');

  // Filtro de sucursal destino en Reabastecer
  const [restockDestFilter, setRestockDestFilter] = useState<string>('ALL');
  const [printingGuideId, setPrintingGuideId] = useState<string | null>(null);

  // Modal de Picking / Despacho Guiado (Con Autoguardado Persistente)
  const [selectedTransferForDispatch, setSelectedTransferForDispatch] = useState<TransferCircuitRecord | null>(null);
  const [dispatchDriver, setDispatchDriver] = useState<string>('');
  const [dispatchPlaca, setDispatchPlaca] = useState<string>('');
  const [dispatchResponsible, setDispatchResponsible] = useState<string>('');
  const [pickingChecklist, setPickingChecklist] = useState<Record<string, boolean>>({});
  const [pickingQuantities, setPickingQuantities] = useState<Record<string, number>>({});
  const [pickingDrafts, setPickingDrafts] = useState<Record<string, {
    checklist: Record<string, boolean>;
    pickedQty: Record<string, number>;
    driver: string;
    placa: string;
    updatedAt: string;
  }>>({});

  const loadPickingDrafts = async () => {
    let localMap: Record<string, any> = {};
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('nexway_dispatch_picking_drafts');
        if (raw) localMap = JSON.parse(raw);
      } catch {}
    }
    try {
      const { data } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'dispatch_picking_drafts')
        .maybeSingle();
      if (data?.value && typeof data.value === 'object') {
        const merged = { ...localMap, ...(data.value as Record<string, any>) };
        setPickingDrafts(merged);
        if (typeof window !== 'undefined') {
          localStorage.setItem('nexway_dispatch_picking_drafts', JSON.stringify(merged));
        }
        return;
      }
    } catch {}
    setPickingDrafts(localMap);
  };

  const persistPickingDraft = (
    transferId: string,
    checklist: Record<string, boolean>,
    pickedQty: Record<string, number>,
    driver: string,
    placa: string
  ) => {
    const nextDrafts = {
      ...pickingDrafts,
      [transferId]: {
        checklist,
        pickedQty,
        driver,
        placa,
        updatedAt: new Date().toISOString()
      }
    };
    setPickingDrafts(nextDrafts);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('nexway_dispatch_picking_drafts', JSON.stringify(nextDrafts));
      } catch {}
    }
    supabase
      .from('system_config')
      .upsert({
        key: 'dispatch_picking_drafts',
        value: nextDrafts}, { onConflict: 'key' })
      .then(() => {}, () => {});
  };

  const clearPickingDraft = (transferId: string) => {
    const nextDrafts = { ...pickingDrafts };
    delete nextDrafts[transferId];
    setPickingDrafts(nextDrafts);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('nexway_dispatch_picking_drafts', JSON.stringify(nextDrafts));
      } catch {}
    }
    supabase
      .from('system_config')
      .upsert({
        key: 'dispatch_picking_drafts',
        value: nextDrafts}, { onConflict: 'key' })
      .then(() => {}, () => {});
  };

  // Modal de Detalle / Guía de Remisión
  const [viewingTransfer, setViewingTransfer] = useState<TransferCircuitRecord | null>(null);

  // Filtros de Historial
  const [historyFilterState, setHistoryFilterState] = useState<string>('ALL');
  const [historySearchTerm, setHistorySearchTerm] = useState<string>('');

  useEffect(() => {
    loadData();
    resolveActiveOperator();
    loadPickingDrafts();
    loadStandbyExcludedSkuSet().then(setStandbyExcludedSkus).catch(() => {});
    const onGlobalRefresh = () => {
      void loadData();
      void loadPickingDrafts();
    };
    window.addEventListener('nexway:global-refresh', onGlobalRefresh);
    window.addEventListener('nexway:inventory-updated', onGlobalRefresh);
    if (typeof window !== 'undefined') {
      try {
        const rawDrivers = localStorage.getItem(RECENT_DRIVERS_STORAGE_KEY);
        if (rawDrivers) {
          const parsed = JSON.parse(rawDrivers);
          if (Array.isArray(parsed)) {
            setRecentDrivers(parsed.filter((d) => typeof d === 'string' && d.trim()).slice(0, 6));
          }
        }
      } catch {}
    }
    return () => {
      window.removeEventListener('nexway:global-refresh', onGlobalRefresh);
      window.removeEventListener('nexway:inventory-updated', onGlobalRefresh);
    };
  }, []);

  const rememberDriver = (driverName: string) => {
    const clean = driverName.trim();
    if (!clean || PRESET_DRIVERS.includes(clean)) return;
    const next = [clean, ...recentDrivers.filter((d) => d.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    setRecentDrivers(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(RECENT_DRIVERS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
    }
  };

  const fetchAllTableRows = async (table: string, selectCols: string, orderCol?: string): Promise<any[]> => {
    const allRows: any[] = [];
    const pageSize = 1000;
    let from = 0;
    while (true) {
      let query = supabase.from(table).select(selectCols).range(from, from + pageSize - 1);
      if (orderCol) {
        query = query.order(orderCol, { ascending: true });
      }
      const { data, error } = await query;
      if (error || !data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }
    return allRows;
  };

  const resolveActiveOperator = async () => {
    try {
      const stored = typeof window !== 'undefined' ? localStorage.getItem('nexway_session_operator') : null;
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.full_name || parsed?.name || parsed?.email) {
          setOperatorName(parsed.full_name || parsed.name || parsed.email);
          return;
        }
      }
      const appUsers = await fetchSystemAppUsers();
      if (user?.email) {
        const matched = appUsers.find(u => u.email?.toLowerCase() === user.email?.toLowerCase());
        if (matched?.full_name) {
          setOperatorName(matched.full_name);
          return;
        }
        setOperatorName(user.email);
      }
    } catch (e) {
      if (user?.email) setOperatorName(user.email);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      // 1. Cargar Bodegas
      let whList: any[] = [];
      try {
        const { data: whs } = await supabase.from('warehouses').select('*').order('name');
        if (whs && whs.length > 0) whList = whs;
      } catch (e) {}

      if (whList.length === 0) {
        whList = [
          { id: 'wh-central', name: 'Bodega Central (Matriz)', branch_id: 'b-matriz' },
          { id: 'wh-tienda-1', name: 'Sucursal Escalón (Tienda)', branch_id: 'b-esca' },
          { id: 'wh-tienda-2', name: 'Sucursal Santa Tecla', branch_id: 'b-tecla' }
        ];
      }
      setWarehouses(whList);
      if (whList.length >= 2) {
        if (!sourceWarehouseId) setSourceWarehouseId(whList[0].id);
        if (!destinationWarehouseId) setDestinationWarehouseId(whList[1].id);
      }

      // 2. Cargar Inventario completo (paginado para catálogos > 1000 SKUs)
      let invList: any[] = [];
      try {
        invList = await fetchAllTableRows('inventory', '*', 'name');
      } catch (e) {}

      if (invList.length === 0 && typeof window !== 'undefined') {
        const local = localStorage.getItem('nexway_inventory');
        if (local) invList = JSON.parse(local);
      }
      setProducts(invList);

      // 3. Cargar Stock por Bodega completo (paginado)
      const stockKeyMap: Record<string, number> = {};
      let loadedStockCount = 0;
      try {
        const stockData = await fetchAllTableRows('inventory_stock', 'sku, warehouse_id, quantity');
        if (stockData && stockData.length > 0) {
          loadedStockCount = stockData.length;
          stockData.forEach(s => {
            stockKeyMap[`${s.sku}::${s.warehouse_id}`] = parseFloat(s.quantity) || 0;
          });
        }
      } catch (e) {}
      setStockMap(stockKeyMap);
      setHasWarehouseStockRows(loadedStockCount > 0);

      // 4. Cargar Traslados de Circuito
      try {
        const { data: trData } = await supabase
          .from('traslados_circuito')
          .select('*')
          .order('created_at', { ascending: false });

        if (trData && trData.length > 0) {
          setTransfers(trData);
        } else if (typeof window !== 'undefined') {
          const localTr = localStorage.getItem('nexway_circuit_transfers');
          if (localTr) setTransfers(JSON.parse(localTr));
        }
      } catch (e) {
        if (typeof window !== 'undefined') {
          const localTr = localStorage.getItem('nexway_circuit_transfers');
          if (localTr) setTransfers(JSON.parse(localTr));
        }
      }

    } catch (err: any) {
      console.error('Error cargando datos de traslados:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onTransfersUpdated = () => {
      void loadData();
    };
    window.addEventListener('nexway:transfers-updated', onTransfersUpdated);
    return () => window.removeEventListener('nexway:transfers-updated', onTransfersUpdated);
  }, []);

  const getStockInWarehouse = (sku: string, whId: string): number => {
    if (!sku || !whId) return 0;
    const key = `${sku}::${whId}`;
    if (stockMap[key] !== undefined) return stockMap[key];
    // Si inventory_stock está activo en BD, la ausencia de fila significa 0 real en esa bodega
    if (hasWarehouseStockRows) return 0;
    // Fallback offline/demo únicamente para la bodega principal
    if (warehouses.length > 0 && whId !== warehouses[0].id) return 0;
    const prod = products.find(p => p.sku === sku);
    return prod ? Number(prod.quantity ?? prod.stock ?? 0) : 0;
  };

  // Validar carrito cuando cambia la bodega origen
  const syncCartWithNewOrigin = (newOriginId: string) => {
    if (cart.length === 0) return;
    let adjustedCount = 0;
    let removedCount = 0;
    const nextCart: TransferCircuitItem[] = [];

    for (const item of cart) {
      const avail = getStockInWarehouse(item.sku, newOriginId);
      if (avail <= 0) {
        removedCount++;
      } else if (item.quantity > avail) {
        adjustedCount++;
        nextCart.push({ ...item, quantity: avail });
      } else {
        nextCart.push(item);
      }
    }

    if (removedCount > 0 || adjustedCount > 0) {
      setCart(nextCart);
      toast({
        title: 'Carrito ajustado al stock del nuevo origen',
        description: `${removedCount > 0 ? `${removedCount} producto(s) retirado(s) sin stock. ` : ''}${adjustedCount > 0 ? `${adjustedCount} cantidad(es) ajustada(s) al máximo disponible.` : ''}`,
      });
    }
  };

  const handleChangeSourceWarehouse = (newSourceId: string) => {
    const prevSource = sourceWarehouseId;
    setSourceWarehouseId(newSourceId);
    if (newSourceId === destinationWarehouseId) {
      const fallbackDest =
        (prevSource && prevSource !== newSourceId ? prevSource : '') ||
        warehouses.find((w) => w.id !== newSourceId)?.id ||
        '';
      setDestinationWarehouseId(fallbackDest);
    }
    syncCartWithNewOrigin(newSourceId);
  };

  const handleSwapWarehouses = () => {
    if (!sourceWarehouseId || !destinationWarehouseId) return;
    const nextSource = destinationWarehouseId;
    const nextDest = sourceWarehouseId;
    setSourceWarehouseId(nextSource);
    setDestinationWarehouseId(nextDest);
    syncCartWithNewOrigin(nextSource);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const term = productSearch.trim().toLowerCase();
    if (!term) return;
    e.preventDefault();

    const exactSku = products.find((p) => String(p.sku || '').toLowerCase() === term);
    const target = exactSku || (filteredProducts.length === 1 ? filteredProducts[0] : null);
    if (target) {
      handleAddToCart(target);
      setProductSearch('');
    }
  };

  // Agregar ítem al carrito de solicitud
  const handleAddToCart = (product: any) => {
    const existing = cart.find(i => i.sku === product.sku);
    const available = getStockInWarehouse(product.sku, sourceWarehouseId);

    if (available <= 0) {
      toast({
        variant: 'destructive',
        title: 'Sin Stock en Origen',
        description: `No hay existencias de ${product.name} en la bodega origen.`
      });
      return;
    }

    if (existing) {
      if (existing.quantity + 1 > available) {
        toast({
          variant: 'destructive',
          title: 'Límite de Stock',
          description: `Solo hay ${available} unidades disponibles en la bodega origen.`
        });
        return;
      }
      setCart(cart.map(i => i.sku === product.sku ? { ...i, quantity: i.quantity + 1 } : i));
    } else {
      setCart([...cart, {
        id: `item-${Date.now()}-${product.sku}`,
        sku: product.sku,
        name: product.name || product.description || product.sku,
        quantity: 1,
        cost: product.cost || 0
      }]);
    }
  };

  const handleUpdateCartQuantity = (sku: string, newQty: number) => {
    const available = getStockInWarehouse(sku, sourceWarehouseId);
    if (newQty <= 0) {
      setCart(cart.filter(i => i.sku !== sku));
      return;
    }
    if (newQty > available) {
      toast({
        variant: 'destructive',
        title: 'Exceso de Cantidad',
        description: `La cantidad solicitada supera el stock disponible (${available}).`
      });
      return;
    }
    setCart(cart.map(i => i.sku === sku ? { ...i, quantity: newQty } : i));
  };

  // Crear Solicitud de Traslado o Ejecutar Traslado Exprés
  const handleCreateTransferRequest = async () => {
    if (cart.length === 0) {
      toast({ variant: 'destructive', title: 'Carrito Vacío', description: 'Agrega al menos un producto a transferir.' });
      return;
    }
    if (sourceWarehouseId === destinationWarehouseId) {
      toast({ variant: 'destructive', title: 'Bodegas Inválidas', description: 'La bodega de origen y destino no pueden ser iguales.' });
      return;
    }
    if (
      restrictedWarehouseId &&
      sourceWarehouseId !== restrictedWarehouseId &&
      destinationWarehouseId !== restrictedWarehouseId
    ) {
      const myWhName = warehouses.find((w) => w.id === restrictedWarehouseId)?.name || 'tu bodega asignada';
      toast({
        variant: 'destructive',
        title: 'Bodega Restringida 🔒',
        description: `Solo puedes solicitar traslados que salgan o lleguen a ${myWhName}.`,
      });
      return;
    }
    if (restrictedWarehouseId && isExpressMode && sourceWarehouseId !== restrictedWarehouseId) {
      toast({
        variant: 'destructive',
        title: 'Modo Exprés restringido 🔒',
        description: 'El traslado exprés solo está permitido cuando sale desde tu propia bodega asignada. Desactiva Exprés para solicitar a otra bodega.',
      });
      return;
    }

    setIsProcessing(true);
    const correlativo = `${isExpressMode ? 'EXP' : 'TRA'}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const sourceWh = warehouses.find(w => w.id === sourceWarehouseId);
    const destWh = warehouses.find(w => w.id === destinationWarehouseId);

    const newTransfer: TransferCircuitRecord = {
      id: `TR-${Date.now()}`,
      correlativo,
      origen_id: sourceWarehouseId,
      origen_nombre: sourceWh?.name || 'Bodega Origen',
      destino_id: destinationWarehouseId,
      destino_nombre: destWh?.name || 'Bodega Destino',
      tipo: transferType,
      estado: isExpressMode ? 'RECIBIDO' : 'SOLICITADO',
      solicitado_por: operatorName || user?.email || 'Operador',
      despachado_por: isExpressMode ? (operatorName || user?.email || 'Operador Express') : undefined,
      recibido_por: isExpressMode ? (operatorName || user?.email || 'Operador Express') : undefined,
      transportista: isExpressMode ? 'Entrega Directa / Mostrador' : undefined,
      observaciones: notes ? `${notes} ${isExpressMode ? '[MODO EXPRÉS 1 CLIC]' : ''}` : (isExpressMode ? '[MODO EXPRÉS 1 CLIC]' : ''),
      items: cart,
      created_at: new Date().toISOString(),
      despachado_at: isExpressMode ? new Date().toISOString() : undefined,
      recibido_at: isExpressMode ? new Date().toISOString() : undefined
    };

    try {
      if (isExpressMode) {
        // Ejecución Inmediata de Stock y Kardex (1 Clic)
        for (const it of cart) {
          const currentSrcStock = getStockInWarehouse(it.sku, sourceWarehouseId);
          const newSrcStock = Math.max(0, currentSrcStock - it.quantity);

          const currentDestStock = getStockInWarehouse(it.sku, destinationWarehouseId);
          const newDestStock = currentDestStock + it.quantity;

          try {
            // Descuento en Origen
            await supabase.from('inventory_stock').upsert({
              sku: it.sku,
              warehouse_id: sourceWarehouseId,
              quantity: newSrcStock
            }, { onConflict: 'sku,warehouse_id' });

            await supabase.from('kardex').insert({
              sku: it.sku,
              movement_type: 'TRASLADO_EXPRES_SALIDA',
              location: sourceWh?.name || 'Origen',
              document_ref: correlativo,
              qty_in: 0,
              qty_out: it.quantity,
              balance: newSrcStock,
              unit_cost: it.cost || 0
            });

            // Acreditación en Destino
            await supabase.from('inventory_stock').upsert({
              sku: it.sku,
              warehouse_id: destinationWarehouseId,
              quantity: newDestStock
            }, { onConflict: 'sku,warehouse_id' });

            await supabase.from('kardex').insert({
              sku: it.sku,
              movement_type: 'TRASLADO_EXPRES_ENTRADA',
              location: destWh?.name || 'Destino',
              document_ref: correlativo,
              qty_in: it.quantity,
              qty_out: 0,
              balance: newDestStock,
              unit_cost: it.cost || 0
            });
          } catch (e) {
            console.warn('Error sincronizando stock/kardex exprés:', e);
          }
        }
      }

      // Guardar en Supabase
      try {
        await supabase.from('traslados_circuito').insert({
          id: newTransfer.id,
          correlativo: newTransfer.correlativo,
          origen_id: newTransfer.origen_id,
          origen_nombre: newTransfer.origen_nombre,
          destino_id: newTransfer.destino_id,
          destino_nombre: newTransfer.destino_nombre,
          tipo: newTransfer.tipo,
          estado: newTransfer.estado,
          solicitado_por: newTransfer.solicitado_por,
          despachado_por: newTransfer.despachado_por,
          recibido_por: newTransfer.recibido_por,
          transportista: newTransfer.transportista,
          observaciones: newTransfer.observaciones,
          total_items: cart.reduce((sum, i) => sum + i.quantity, 0),
          items: newTransfer.items,
          created_at: newTransfer.created_at,
          despachado_at: newTransfer.despachado_at,
          recibido_at: newTransfer.recibido_at
        });
      } catch (dbErr) {
        console.warn('Fallback local para traslados:', dbErr);
      }

      // Guardar en memoria y localStorage
      const updated = [newTransfer, ...transfers];
      setTransfers(updated);
      if (typeof window !== 'undefined') {
        localStorage.setItem('nexway_circuit_transfers', JSON.stringify(updated));
      }

      if (isExpressMode) {
        toast({
          title: '⚡ Traslado Exprés Ejecutado en 1 Clic',
          description: `Se transfirieron ${cart.reduce((s, i) => s + i.quantity, 0)} unidad(es) de ${sourceWh?.name} hacia ${destWh?.name} con Kardex actualizado.`
        });
        setCart([]);
        setNotes('');
        setIsExpressMode(false);
        await loadData();
        setActiveTab('historial');
      } else {
        toast({
          title: 'Solicitud Creada con Éxito',
          description: `Se generó la solicitud [${correlativo}] pendiente de picking en bodega.`
        });
        setCart([]);
        setNotes('');
        setActiveTab('despacho'); // Pasar a mesa de despacho
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al procesar traslado', description: err.message });
    } finally {
      setIsProcessing(false);
    }
  };

  // Abrir ventana grande de Picking / Despacho restaurando el avance guardado
  const handleOpenDispatchModal = (transfer: TransferCircuitRecord) => {
    if (restrictedWarehouseId && transfer.origen_id !== restrictedWarehouseId) {
      const myWhName = warehouses.find((w) => w.id === restrictedWarehouseId)?.name || 'tu bodega asignada';
      toast({
        variant: 'destructive',
        title: 'Solo Consulta (Otra Bodega) 🔒',
        description: `Este traslado sale desde "${transfer.origen_nombre}". Solo puedes despachar traslados que salgan de ${myWhName}.`,
      });
      return;
    }
    setSelectedTransferForDispatch(transfer);
    const saved = pickingDrafts[transfer.id];

    const checklist: Record<string, boolean> = {};
    const pickedQty: Record<string, number> = {};
    transfer.items.forEach(i => {
      checklist[i.sku] = saved?.checklist?.[i.sku] ?? false;
      pickedQty[i.sku] = saved?.pickedQty?.[i.sku] !== undefined
        ? saved.pickedQty[i.sku]
        : (checklist[i.sku] ? i.quantity : 0);
    });

    setPickingChecklist(checklist);
    setPickingQuantities(pickedQty);
    setDispatchDriver(saved?.driver ?? transfer.transportista ?? '');
    setDispatchPlaca(saved?.placa ?? transfer.vehiculo_placa ?? '');
    setDispatchResponsible(operatorName || user?.email || '');
  };

  const handleTogglePickingItem = (sku: string, requestedQty: number) => {
    if (!selectedTransferForDispatch) return;
    const nextChecked = !pickingChecklist[sku];
    const nextChecklist = { ...pickingChecklist, [sku]: nextChecked };
    const nextQty = {
      ...pickingQuantities,
      [sku]: nextChecked ? (pickingQuantities[sku] > 0 ? pickingQuantities[sku] : requestedQty) : 0
    };
    setPickingChecklist(nextChecklist);
    setPickingQuantities(nextQty);
    persistPickingDraft(selectedTransferForDispatch.id, nextChecklist, nextQty, dispatchDriver, dispatchPlaca);
  };

  const handleUpdatePickedQty = (sku: string, newVal: number, requestedQty: number) => {
    if (!selectedTransferForDispatch) return;
    const clamped = Math.max(0, Math.min(requestedQty, newVal));
    const nextQty = { ...pickingQuantities, [sku]: clamped };
    const nextChecklist = { ...pickingChecklist, [sku]: clamped >= requestedQty };
    setPickingQuantities(nextQty);
    setPickingChecklist(nextChecklist);
    persistPickingDraft(selectedTransferForDispatch.id, nextChecklist, nextQty, dispatchDriver, dispatchPlaca);
  };

  const handleMarkAllPicked = () => {
    if (!selectedTransferForDispatch) return;
    const nextChecklist: Record<string, boolean> = {};
    const nextQty: Record<string, number> = {};
    selectedTransferForDispatch.items.forEach(i => {
      nextChecklist[i.sku] = true;
      nextQty[i.sku] = i.quantity;
    });
    setPickingChecklist(nextChecklist);
    setPickingQuantities(nextQty);
    persistPickingDraft(selectedTransferForDispatch.id, nextChecklist, nextQty, dispatchDriver, dispatchPlaca);
  };

  // Confirmar Despacho Físico (Bodeguero — soporta despacho completo o parcial real)
  const handleConfirmDispatch = async () => {
    if (!selectedTransferForDispatch) return;
    if (!dispatchDriver.trim()) {
      toast({
        variant: 'destructive',
        title: 'Transportista requerido',
        description: 'Selecciona un chip rápido o escribe quién transporta el traslado.'
      });
      return;
    }

    const dispatchedItems: TransferCircuitItem[] = [];
    const pendingShortages: Array<{ sku: string; name: string; quantity: number; cost?: number }> = [];
    let hasPartial = false;

    for (const it of selectedTransferForDispatch.items) {
      const origReq = Number(it.requestedQty ?? it.quantity ?? 0);
      const pickedVal = Number(pickingQuantities[it.sku] ?? (pickingChecklist[it.sku] ? it.quantity : 0));
      if (pickedVal < origReq) {
        hasPartial = true;
        const missingQty = Math.max(0, origReq - pickedVal);
        if (missingQty > 0) {
          pendingShortages.push({
            sku: it.sku,
            name: it.name,
            quantity: missingQty,
            cost: it.cost || 0,
          });
        }
      }
      if (pickedVal > 0) {
        dispatchedItems.push({
          ...it,
          requestedQty: origReq,
          quantity: pickedVal,
          picked: true,
        });
      }
    }

    if (dispatchedItems.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin unidades marcadas',
        description: 'Marca al menos 1 producto sacado de bodega antes de autorizar la salida.'
      });
      return;
    }

    if (hasPartial) {
      const proceedPartial = typeof window !== 'undefined'
        ? window.confirm(
            `Esta salida es PARCIAL (se despachan ${dispatchedItems.reduce((s, i) => s + i.quantity, 0)} de ${selectedTransferForDispatch.items.reduce((s, i) => s + i.quantity, 0)} unidades solicitadas). ¿Deseas autorizar el despacho con las cantidades reales marcadas?`
          )
        : true;
      if (!proceedPartial) return;
    }

    setIsProcessing(true);
    try {
      rememberDriver(dispatchDriver);

      // 1. Descontar stock REAL despachado en origen (inventory_stock y Kardex)
      for (const it of dispatchedItems) {
        const currentWhStock = getStockInWarehouse(it.sku, selectedTransferForDispatch.origen_id);
        const newWhStock = Math.max(0, currentWhStock - it.quantity);

        try {
          await supabase.from('inventory_stock').upsert({
            sku: it.sku,
            warehouse_id: selectedTransferForDispatch.origen_id,
            quantity: newWhStock
          }, { onConflict: 'sku,warehouse_id' });

          await supabase.from('kardex').insert({
            sku: it.sku,
            movement_type: 'TRASLADO_SALIDA',
            location: selectedTransferForDispatch.origen_nombre,
            document_ref: selectedTransferForDispatch.correlativo,
            qty_in: 0,
            qty_out: it.quantity,
            balance: newWhStock,
            unit_cost: it.cost || 0
          });
        } catch (e) {}
      }

      const partialNote = hasPartial
        ? `[DESPACHO PARCIAL: ${dispatchedItems.reduce((s, i) => s + i.quantity, 0)}/${selectedTransferForDispatch.items.reduce((s, i) => s + i.quantity, 0)} uds]`
        : '';
      const nextObservaciones = [selectedTransferForDispatch.observaciones, partialNote]
        .filter(Boolean)
        .join(' ')
        .trim();

      // 2. Actualizar estado del traslado (conservando faltantes no despachados para seguimiento)
      const updatedTransfer: TransferCircuitRecord = {
        ...selectedTransferForDispatch,
        estado: 'DESPACHADO',
        despachado_por: dispatchResponsible.trim() || operatorName || user?.email || 'Bodeguero',
        transportista: dispatchDriver.trim(),
        vehiculo_placa: dispatchPlaca.trim(),
        observaciones: nextObservaciones,
        items: dispatchedItems,
        pending_shortages: pendingShortages.length > 0 ? pendingShortages : undefined,
        despachado_at: new Date().toISOString()
      };

      try {
        const { error: updErr } = await supabase
          .from('traslados_circuito')
          .update({
            estado: 'DESPACHADO',
            despachado_por: updatedTransfer.despachado_por,
            transportista: updatedTransfer.transportista,
            vehiculo_placa: updatedTransfer.vehiculo_placa,
            observaciones: updatedTransfer.observaciones,
            items: updatedTransfer.items,
            total_items: dispatchedItems.reduce((sum, i) => sum + i.quantity, 0),
            despachado_at: updatedTransfer.despachado_at,
            updated_at: new Date().toISOString()
          })
          .eq('id', selectedTransferForDispatch.id);

        if (updErr) {
          await supabase
            .from('traslados_circuito')
            .update({
              estado: 'DESPACHADO',
              despachado_por: updatedTransfer.despachado_por,
              transportista: updatedTransfer.transportista,
              vehiculo_placa: updatedTransfer.vehiculo_placa,
              despachado_at: updatedTransfer.despachado_at,
            })
            .eq('id', selectedTransferForDispatch.id);
        }
      } catch (e) {}

      clearPickingDraft(selectedTransferForDispatch.id);
      const updated = transfers.map(t => t.id === selectedTransferForDispatch.id ? updatedTransfer : t);
      setTransfers(updated);
      if (typeof window !== 'undefined') {
        localStorage.setItem('nexway_circuit_transfers', JSON.stringify(updated));
      }

      if (hasPartial) {
        logAuditEvent({
          module: 'LOGISTICA',
          action: 'TRASLADO_DESPACHO_PARCIAL',
          entity: updatedTransfer.correlativo,
          summary: `Despacho parcial ${updatedTransfer.correlativo} (${updatedTransfer.origen_nombre} → ${updatedTransfer.destino_nombre}): ${partialNote}`,
          userEmail: user?.email || operatorName || 'bodeguero',
          severity: 'WARNING',
        }).catch(() => {});
      }

      toast({
        title: hasPartial ? 'Despacho Parcial Autorizado' : 'Despacho Autorizado',
        description: `El traslado [${selectedTransferForDispatch.correlativo}] ahora está EN TRÁNSITO hacia ${selectedTransferForDispatch.destino_nombre}.`
      });

      setSelectedTransferForDispatch(null);
      loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al despachar', description: err.message });
    } finally {
      setIsProcessing(false);
    }
  };

  // Cancelar solicitud pendiente (antes de descontar stock)
  const handleCancelTransfer = async (transfer: TransferCircuitRecord) => {
    if (transfer.estado !== 'SOLICITADO' && transfer.estado !== 'PENDIENTE' && transfer.estado !== 'EN_PICKING') return;
    const confirmed = typeof window !== 'undefined'
      ? window.confirm(`¿Cancelar la solicitud ${transfer.correlativo} (${transfer.origen_nombre} → ${transfer.destino_nombre})? No afectará el inventario.`)
      : true;
    if (!confirmed) return;

    setIsProcessing(true);
    try {
      const nowIso = new Date().toISOString();
      const canceler = operatorName || user?.email || 'Operador';
      const nextObs = [transfer.observaciones, `[CANCELADO por ${canceler}]`].filter(Boolean).join(' ').trim();
      const cancelledTransfer: TransferCircuitRecord = {
        ...transfer,
        estado: 'CANCELADO',
        cancelado_por: canceler,
        cancelado_at: nowIso,
        observaciones: nextObs,
      };

      try {
        await supabase
          .from('traslados_circuito')
          .update({
            estado: 'CANCELADO',
            observaciones: nextObs,
            updated_at: nowIso,
          })
          .eq('id', transfer.id);
      } catch {}

      clearPickingDraft(transfer.id);
      const updated = transfers.map((t) => (t.id === transfer.id ? cancelledTransfer : t));
      setTransfers(updated);
      if (typeof window !== 'undefined') {
        localStorage.setItem('nexway_circuit_transfers', JSON.stringify(updated));
      }

      logAuditEvent({
        module: 'LOGISTICA',
        action: 'TRASLADO_CANCELADO',
        entity: transfer.correlativo,
        summary: `Solicitud de traslado ${transfer.correlativo} cancelada antes del despacho por ${canceler}.`,
        userEmail: user?.email || canceler,
        severity: 'INFO',
      }).catch(() => {});

      toast({
        title: 'Solicitud Cancelada',
        description: `La solicitud [${transfer.correlativo}] fue anulada sin mover existencias.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al cancelar', description: err.message });
    } finally {
      setIsProcessing(false);
    }
  };

  // Abrir modal de recepción verificada para reportar cantidades reales / faltantes
  const handleOpenReceptionModal = (transfer: TransferCircuitRecord) => {
    if (restrictedWarehouseId && transfer.destino_id !== restrictedWarehouseId) {
      const myWhName = warehouses.find((w) => w.id === restrictedWarehouseId)?.name || 'tu bodega asignada';
      toast({
        variant: 'destructive',
        title: 'Solo Consulta (Otro Destino) 🔒',
        description: `Esta carga va dirigida a "${transfer.destino_nombre}". Solo puedes recibir cargas dirigidas a ${myWhName}.`,
      });
      return;
    }
    setReceivingTransfer(transfer);
    const initialQty: Record<string, number> = {};
    transfer.items.forEach((it) => {
      initialQty[it.sku] = it.quantity;
    });
    setReceptionQuantities(initialQty);
    setReceptionNotes('');
  };

  // Confirmar Recepción en Destino (rápida 100% o verificada con faltantes)
  const handleConfirmReception = async (
    transfer: TransferCircuitRecord,
    customQuantities?: Record<string, number>,
    customNotes?: string
  ) => {
    if (restrictedWarehouseId && transfer.destino_id !== restrictedWarehouseId) {
      const myWhName = warehouses.find((w) => w.id === restrictedWarehouseId)?.name || 'tu bodega asignada';
      toast({
        variant: 'destructive',
        title: 'Solo Consulta (Otro Destino) 🔒',
        description: `Esta carga va dirigida a "${transfer.destino_nombre}". Solo puedes recibir cargas dirigidas a ${myWhName}.`,
      });
      return;
    }
    setIsProcessing(true);
    try {
      const receivedItems: TransferCircuitItem[] = transfer.items.map((it) => {
        const recQty = customQuantities
          ? Math.max(0, Math.min(it.quantity, Number(customQuantities[it.sku] ?? it.quantity)))
          : it.quantity;
        return {
          ...it,
          receivedQty: recQty,
        };
      });

      const shortageLines = receivedItems.filter((it) => (it.receivedQty ?? it.quantity) < it.quantity);
      const totalSent = receivedItems.reduce((s, i) => s + i.quantity, 0);
      const totalReceived = receivedItems.reduce((s, i) => s + (i.receivedQty ?? i.quantity), 0);

      // 1. Cargar stock REAL recibido en destino (inventory_stock y Kardex)
      for (const it of receivedItems) {
        const qtyToCredit = it.receivedQty ?? it.quantity;
        if (qtyToCredit <= 0) continue;

        const currentDestStock = getStockInWarehouse(it.sku, transfer.destino_id);
        const newDestStock = currentDestStock + qtyToCredit;

        try {
          await supabase.from('inventory_stock').upsert({
            sku: it.sku,
            warehouse_id: transfer.destino_id,
            quantity: newDestStock
          }, { onConflict: 'sku,warehouse_id' });

          await supabase.from('kardex').insert({
            sku: it.sku,
            movement_type: 'TRASLADO_ENTRADA',
            location: transfer.destino_nombre,
            document_ref: transfer.correlativo,
            qty_in: qtyToCredit,
            qty_out: 0,
            balance: newDestStock,
            unit_cost: it.cost || 0
          });
        } catch (e) {}
      }

      const shortageSummary = shortageLines.length > 0
        ? `[FALTANTE EN RECEPCIÓN: ${totalReceived}/${totalSent} uds — ${shortageLines
            .map((l) => `${l.sku}: ${l.receivedQty}/${l.quantity}`)
            .join(', ')}]`
        : '';
      const combinedObs = [
        transfer.observaciones,
        shortageSummary,
        customNotes?.trim() ? `Nota recepción: ${customNotes.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' | ')
        .trim();

      // 2. Actualizar estado a RECIBIDO
      const updatedTransfer: TransferCircuitRecord = {
        ...transfer,
        estado: 'RECIBIDO',
        recibido_por: operatorName || user?.email || 'Encargado de Tienda',
        recibido_at: new Date().toISOString(),
        observaciones: combinedObs,
        items: receivedItems,
      };

      try {
        const { error: recErr } = await supabase
          .from('traslados_circuito')
          .update({
            estado: 'RECIBIDO',
            recibido_por: updatedTransfer.recibido_por,
            recibido_at: updatedTransfer.recibido_at,
            observaciones: updatedTransfer.observaciones,
            items: updatedTransfer.items,
            updated_at: new Date().toISOString()
          })
          .eq('id', transfer.id);

        if (recErr) {
          await supabase
            .from('traslados_circuito')
            .update({
              estado: 'RECIBIDO',
              recibido_por: updatedTransfer.recibido_por,
              recibido_at: updatedTransfer.recibido_at,
            })
            .eq('id', transfer.id);
        }
      } catch (e) {}

      const updated = transfers.map(t => t.id === transfer.id ? updatedTransfer : t);
      setTransfers(updated);
      if (typeof window !== 'undefined') {
        localStorage.setItem('nexway_circuit_transfers', JSON.stringify(updated));
      }

      if (shortageLines.length > 0) {
        logAuditEvent({
          module: 'LOGISTICA',
          action: 'TRASLADO_FALTANTE_RECEPCION',
          entity: transfer.correlativo,
          summary: `Recepción con faltante en ${transfer.destino_nombre} (${totalReceived}/${totalSent} uds). ${shortageSummary}`,
          userEmail: user?.email || updatedTransfer.recibido_por || 'receptor',
          severity: 'WARNING',
          metadata: { shortageLines: shortageLines.map((s) => ({ sku: s.sku, sent: s.quantity, received: s.receivedQty })) },
        }).catch(() => {});
      }

      toast({
        title: shortageLines.length > 0 ? 'Recepción Registrada con Faltante' : 'Mercancía Recibida e Ingresada',
        description:
          shortageLines.length > 0
            ? `Se ingresaron ${totalReceived} de ${totalSent} uds a ${transfer.destino_nombre} y se dejó alerta en auditoría.`
            : `Se ingresaron ${totalReceived} unidades al stock de ${transfer.destino_nombre}.`
      });

      setReceivingTransfer(null);
      loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al recibir', description: err.message });
    } finally {
      setIsProcessing(false);
    }
  };

  // Imprimir Guía de Remisión oficial con logo/marca de la empresa (o plantilla personalizada del Diseñador)
  const handlePrintTransferGuide = async (transfer: TransferCircuitRecord) => {
    setPrintingGuideId(transfer.id);
    try {
      const branding = await loadPrintBranding('remission_note');
      const html = buildTransferGuideDocumentHtml({
        branding,
        correlativo: transfer.correlativo,
        estado: transfer.estado,
        tipo: transfer.tipo,
        origenNombre: transfer.origen_nombre,
        destinoNombre: transfer.destino_nombre,
        solicitadoPor: transfer.solicitado_por,
        despachadoPor: transfer.despachado_por,
        recibidoPor: transfer.recibido_por,
        transportista: transfer.transportista,
        vehiculoPlaca: transfer.vehiculo_placa,
        observaciones: transfer.observaciones,
        createdAt: transfer.created_at,
        despachadoAt: transfer.despachado_at,
        recibidoAt: transfer.recibido_at,
        items: transfer.items,
      });
      printHtmlDocument(html, `Guía de Remisión ${transfer.correlativo}`);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al generar Guía de Remisión',
        description: err?.message || 'No se pudo abrir la vista de impresión.',
      });
    } finally {
      setPrintingGuideId(null);
    }
  };

  // Emitir Nota de Remisión Electrónica Fiscal (DTE-04) ante Hacienda e imprimir PDF oficial
  const handleEmitFiscalRemissionDte04 = async (transfer: TransferCircuitRecord) => {
    setPrintingGuideId(transfer.id);
    try {
      const { data: compRes } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'company_profile')
        .maybeSingle();
      const comp = (compRes?.value || {}) as any;

      const dteJson = buildDteV2Document({
        tipoDte: '04',
        correlative: transfer.correlativo,
        ambiente: '00',
        tenant: {
          companyName: comp.razonSocial || comp.company_name || 'EMPRESA EMISORA',
          commercialName: comp.nombreComercial || comp.commercial_name || 'ERP NEXWAY',
          nit: comp.nit || '',
          nrc: comp.nrc || '',
          codActividad: comp.codActividad || comp.cod_actividad || '46630',
          descActividad: comp.actividadEconomica || comp.giro || 'Comercio general',
          address: comp.address || 'San Salvador, El Salvador',
          phone: comp.phone || '22000000',
          email: comp.email || 'facturacion@empresa.sv',
          codEstableMH: 'M001',
          codPuntoVentaMH: 'P001',
        },
        bienTitulo: '05',
        receiver: {
          name: transfer.destino_nombre || 'Bodega Destino',
          address: transfer.destino_nombre || 'Sucursal Destino',
        },
        items: (transfer.items || []).map((it) => {
          const prod = products.find((p) => p.sku === it.sku);
          return {
            sku: it.sku,
            name: it.name,
            quantity: Number(it.quantity) || 1,
            unitPrice: Number(prod?.cost || prod?.price || 1),
          };
        }),
        observaciones: `Traslado ${transfer.correlativo}: ${transfer.origen_nombre} → ${transfer.destino_nombre}. Motorista: ${transfer.transportista || 'Interno'} ${transfer.vehiculo_placa || ''}`.trim(),
      });

      const txRes = await fetch('/api/hacienda/transmit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dteJson }),
      });
      const txData = await txRes.json().catch(() => ({}));

      const branding = await loadPrintBranding('remission_note');
      const html = buildTransferGuideDocumentHtml({
        branding,
        correlativo: transfer.correlativo,
        estado: transfer.estado,
        tipo: transfer.tipo,
        origenNombre: transfer.origen_nombre,
        destinoNombre: transfer.destino_nombre,
        solicitadoPor: transfer.solicitado_por,
        despachadoPor: transfer.despachado_por,
        recibidoPor: transfer.recibido_por,
        transportista: transfer.transportista,
        vehiculoPlaca: transfer.vehiculo_placa,
        observaciones: transfer.observaciones,
        isFiscalDte04: true,
        numeroControl: dteJson.identificacion.numeroControl,
        codigoGeneracion: dteJson.identificacion.codigoGeneracion,
        selloRecibido: txData?.selloRecibido || undefined,
        createdAt: transfer.created_at,
        despachadoAt: transfer.despachado_at,
        recibidoAt: transfer.recibido_at,
        items: transfer.items,
      });
      printHtmlDocument(html, `DTE-04 Nota Remisión ${dteJson.identificacion.numeroControl}`);
      toast({
        title: 'Nota de Remisión Electrónica (DTE-04) generada ✓',
        description: txData?.selloRecibido
          ? `Sello MH: ${txData.selloRecibido}`
          : `Control: ${dteJson.identificacion.numeroControl}`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error generando DTE-04',
        description: err?.message || 'No se pudo emitir la Nota de Remisión Electrónica.',
      });
    } finally {
      setPrintingGuideId(null);
    }
  };

  // Cálculo de Reabastecimiento Automático (Punto de Reorden + Detección de Bodega con Stock)
  const replenishmentSuggestions: ReplenishmentSuggestion[] = useMemo(() => {
    const list: ReplenishmentSuggestion[] = [];

    products.forEach(p => {
      if (standbyExcludedSkus.has(String(p?.sku || '').trim().toUpperCase())) return;
      warehouses.forEach(w => {
        const stockActual = getStockInWarehouse(p.sku, w.id);
        const minStock = Number(p.min_stock || 5);
        const reorderPoint = Number(p.reorder_point || minStock * 2 || 10);
        const maxStock = Number(p.max_stock || reorderPoint * 3 || 30);

        if (stockActual <= reorderPoint) {
          const qtySugerida = Math.max(1, maxStock - stockActual);
          const costUni = Number(p.cost || 0);

          // Buscar la otra bodega con mayor stock disponible para trasladar
          let bestWh: any = null;
          let bestStock = 0;
          warehouses.forEach(other => {
            if (other.id === w.id) return;
            const avail = getStockInWarehouse(p.sku, other.id);
            if (avail > bestStock) {
              bestStock = avail;
              bestWh = other;
            }
          });

          list.push({
            sku: p.sku,
            producto_nombre: p.name || p.sku,
            sucursal_id: w.id,
            sucursal_nombre: w.name,
            stock_actual: stockActual,
            stock_reservado: 0,
            stock_minimo: minStock,
            punto_reorden: reorderPoint,
            stock_maximo: maxStock,
            cantidad_sugerida: qtySugerida,
            costo_unitario: costUni,
            total_estimado: qtySugerida * costUni,
            proveedor_nombre: p.brand || p.category || 'PROVEEDOR PRINCIPAL',
            bestSourceWarehouseId: bestWh?.id,
            bestSourceWarehouseName: bestWh?.name,
            sourceAvailableStock: bestStock,
          });
        }
      });
    });

    // Priorizar arriba los que SÍ se pueden trasladar internamente hoy mismo
    return list.sort((a, b) => {
      if (a.sourceAvailableStock > 0 && b.sourceAvailableStock <= 0) return -1;
      if (b.sourceAvailableStock > 0 && a.sourceAvailableStock <= 0) return 1;
      return a.stock_actual - b.stock_actual;
    });
  }, [products, warehouses, stockMap, hasWarehouseStockRows, standbyExcludedSkus]);

  const filteredReplenishmentSuggestions = useMemo(() => {
    if (restockDestFilter === 'ALL') return replenishmentSuggestions;
    return replenishmentSuggestions.filter((s) => s.sucursal_id === restockDestFilter);
  }, [replenishmentSuggestions, restockDestFilter]);

  const handleLoadSuggestionToTransfer = (sug: ReplenishmentSuggestion) => {
    if (!sug.bestSourceWarehouseId || sug.sourceAvailableStock <= 0) {
      toast({
        variant: 'destructive',
        title: 'Sin stock en otras bodegas',
        description: `Ninguna bodega tiene existencias de ${sug.producto_nombre}. Genera una Orden de Compra en el módulo Compras.`,
      });
      return;
    }

    const qtyToTransfer = Math.min(sug.cantidad_sugerida, sug.sourceAvailableStock);
    const sameRoute = sourceWarehouseId === sug.bestSourceWarehouseId && destinationWarehouseId === sug.sucursal_id;

    setSourceWarehouseId(sug.bestSourceWarehouseId);
    setDestinationWarehouseId(sug.sucursal_id);

    const baseCart = sameRoute ? [...cart] : [];
    const existingIdx = baseCart.findIndex((i) => i.sku === sug.sku);
    if (existingIdx >= 0) {
      const mergedQty = Math.min(sug.sourceAvailableStock, baseCart[existingIdx].quantity + qtyToTransfer);
      baseCart[existingIdx] = { ...baseCart[existingIdx], quantity: mergedQty };
    } else {
      baseCart.push({
        id: `item-${Date.now()}-${sug.sku}`,
        sku: sug.sku,
        name: sug.producto_nombre,
        quantity: qtyToTransfer,
        cost: sug.costo_unitario,
      });
    }

    setCart(baseCart);
    if (!notes.trim()) {
      setNotes(`Reabastecimiento automático para ${sug.sucursal_nombre}`);
    }
    setActiveTab('solicitud');
    toast({
      title: 'Cargado a Solicitud de Traslado',
      description: `${qtyToTransfer}x ${sug.producto_nombre} (${sug.bestSourceWarehouseName} → ${sug.sucursal_nombre}).`,
    });
  };

  const handleLoadBulkSuggestionsToTransfer = () => {
    const transferable = filteredReplenishmentSuggestions.filter(
      (s) => s.bestSourceWarehouseId && s.sourceAvailableStock > 0
    );
    if (transferable.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nada trasladable internamente',
        description: 'Los productos filtrados no tienen stock disponible en otra bodega para trasladar.',
      });
      return;
    }

    // Tomar el destino y origen más frecuentes entre los filtrados
    const targetDestId = restockDestFilter !== 'ALL' ? restockDestFilter : transferable[0].sucursal_id;
    const forDest = transferable.filter((s) => s.sucursal_id === targetDestId);
    const targetSourceId = forDest[0].bestSourceWarehouseId!;
    const matchingRoute = forDest.filter((s) => s.bestSourceWarehouseId === targetSourceId);

    const newCart: TransferCircuitItem[] = matchingRoute.slice(0, 50).map((s, idx) => ({
      id: `bulk-${Date.now()}-${idx}-${s.sku}`,
      sku: s.sku,
      name: s.producto_nombre,
      quantity: Math.min(s.cantidad_sugerida, s.sourceAvailableStock),
      cost: s.costo_unitario,
    }));

    setSourceWarehouseId(targetSourceId);
    setDestinationWarehouseId(targetDestId);
    setCart(newCart);
    setNotes(`Reabastecimiento masivo sugerido para ${matchingRoute[0].sucursal_nombre}`);
    setActiveTab('solicitud');
    toast({
      title: `${newCart.length} producto(s) cargados al carrito`,
      description: `Ruta: ${matchingRoute[0].bestSourceWarehouseName} → ${matchingRoute[0].sucursal_nombre}. Revisa cantidades y envía la solicitud.`,
    });
  };

  // Enviar sugerencias de reabastecimiento directo al BMS para seguimiento de pedidos
  const handleSendSuggestionsToBms = async (itemsToSend: ReplenishmentSuggestion[]) => {
    if (!itemsToSend || itemsToSend.length === 0) return;
    setIsProcessing(true);
    try {
      const { data: existingCfg } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'bms_restock_requests')
        .maybeSingle();

      const prevList: any[] = Array.isArray(existingCfg?.value)
        ? existingCfg.value.filter((r: any) => r && r.status !== 'completed')
        : [];
      const existingIdxMap = new Map<string, number>();
      prevList.forEach((r: any, idx: number) => {
        existingIdxMap.set(`${r.sku}::${r.sucursal_id}`, idx);
      });
      const nowIso = new Date().toISOString();

      let added = 0;
      itemsToSend.slice(0, 50).forEach((s) => {
        const k = `${s.sku}::${s.sucursal_id}`;
        const foundIdx = existingIdxMap.get(k);
        if (foundIdx === undefined) {
          prevList.unshift({
            id: `BMS-RES-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sku: s.sku,
            producto_nombre: s.producto_nombre,
            sucursal_id: s.sucursal_id,
            sucursal_nombre: s.sucursal_nombre,
            stock_actual: s.stock_actual,
            cantidad_sugerida: s.cantidad_sugerida,
            total_estimado: s.total_estimado,
            proveedor_nombre: s.proveedor_nombre,
            status: 'pending',
            created_at: nowIso,
            requested_by: operatorName || user?.email || 'Logística',
          });
          existingIdxMap.set(k, 0);
          added++;
        } else {
          prevList[foundIdx] = {
            ...prevList[foundIdx],
            stock_actual: s.stock_actual,
            cantidad_sugerida: s.cantidad_sugerida,
            total_estimado: s.total_estimado,
            created_at: nowIso,
          };
          added++;
        }
      });

      await supabase
        .from('system_config')
        .upsert({ key: 'bms_restock_requests', value: prevList.slice(0, 150) }, { onConflict: 'key' });

      await logNexbotEvent(
        'logistica',
        'bms_restock_request',
        { count: added, items: itemsToSend.slice(0, 10).map((s) => ({ sku: s.sku, qty: s.cantidad_sugerida, wh: s.sucursal_nombre })) },
        `Se enviaron ${added || itemsToSend.length} producto(s) desde Traslados (Reabastecer) al BMS para gestión de pedidos.`
      );

      await auditSystem();
      toast({
        title: 'Enviado al BMS correctamente',
        description:
          added > 0
            ? `Se agregaron ${added} producto(s) a la Agenda BMS para seguimiento de compra/pedido.`
            : 'Esos productos ya estaban registrados en la agenda pendiente del BMS.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error enviando al BMS',
        description: err?.message || 'No se pudo sincronizar con el BMS.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // Filtrado de productos para la solicitud (con filtro de stock en origen y stock bajo en destino)
  const filteredProducts = useMemo(() => {
    const search = productSearch.trim().toLowerCase();
    return products
      .filter(p => {
        const matchesText =
          !search ||
          String(p.sku || '').toLowerCase().includes(search) ||
          (p.name && String(p.name).toLowerCase().includes(search)) ||
          (p.category && String(p.category).toLowerCase().includes(search));
        if (!matchesText) return false;

        if (onlyInStock && getStockInWarehouse(p.sku, sourceWarehouseId) <= 0) {
          return false;
        }
        if (onlyLowDestStock && destinationWarehouseId) {
          const destQty = getStockInWarehouse(p.sku, destinationWarehouseId);
          const minStock = Number(p.min_stock || 5);
          const reorder = Number(p.reorder_point || minStock * 2 || 10);
          if (destQty > reorder) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const stockA = getStockInWarehouse(a.sku, sourceWarehouseId);
        const stockB = getStockInWarehouse(b.sku, sourceWarehouseId);
        if (stockA > 0 && stockB <= 0) return -1;
        if (stockB > 0 && stockA <= 0) return 1;
        return String(a.name || a.sku).localeCompare(String(b.name || b.sku));
      });
  }, [products, productSearch, onlyInStock, onlyLowDestStock, sourceWarehouseId, destinationWarehouseId, stockMap, hasWarehouseStockRows]);

  // Detectar productos que no se enviaron completos o tuvieron faltante en recepción
  const getMissingItemsFromTransfer = (tr: TransferCircuitRecord): Array<{ sku: string; name: string; quantity: number; cost?: number }> => {
    const missingMap = new Map<string, { sku: string; name: string; quantity: number; cost?: number }>();
    const addMissing = (sku: string, name: string, qty: number, cost?: number) => {
      const cleanQty = Math.max(0, Math.round(qty * 100) / 100);
      if (cleanQty <= 0) return;
      const prev = missingMap.get(sku);
      if (prev) {
        prev.quantity = Math.max(prev.quantity, cleanQty);
      } else {
        missingMap.set(sku, { sku, name, quantity: cleanQty, cost: cost || 0 });
      }
    };

    // 1. Faltantes explícitos de despacho parcial (incluyendo ítems con 0 despachado)
    (tr.pending_shortages || []).forEach((s) => {
      addMissing(s.sku, s.name, Number(s.quantity || 0), s.cost);
    });

    // 2. Diferencias por línea (despacho parcial requestedQty > quantity o recepción recibida < quantity)
    (tr.items || []).forEach((it) => {
      const req = Number(it.requestedQty ?? it.quantity ?? 0);
      const sent = Number(it.quantity ?? 0);
      const rec = it.receivedQty !== undefined ? Number(it.receivedQty) : sent;
      const dispatchShortage = Math.max(0, req - sent);
      const receptionShortage = Math.max(0, sent - rec);
      const totalMissing = dispatchShortage + receptionShortage;
      if (totalMissing > 0) {
        addMissing(it.sku, it.name, totalMissing, it.cost);
      }
    });

    return Array.from(missingMap.values());
  };

  // Cargar faltantes de un traslado anterior al siguiente traslado (Paso 1. Solicitud)
  const handleCarryOverShortageToNextTransfer = (tr: TransferCircuitRecord) => {
    const missing = getMissingItemsFromTransfer(tr);
    const itemsToCarry =
      missing.length > 0
        ? missing
        : tr.items.map((it) => ({ sku: it.sku, name: it.name, quantity: Math.max(1, it.quantity), cost: it.cost || 0 }));

    if (itemsToCarry.length === 0) return;

    if (tr.origen_id) setSourceWarehouseId(tr.origen_id);
    if (tr.destino_id) setDestinationWarehouseId(tr.destino_id);

    setCart((prev) => {
      const next = [...prev];
      itemsToCarry.forEach((m) => {
        const idx = next.findIndex((c) => c.sku === m.sku);
        if (idx >= 0) {
          next[idx] = { ...next[idx], quantity: next[idx].quantity + m.quantity };
        } else {
          next.push({
            id: `item-followup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sku: m.sku,
            name: m.name,
            quantity: m.quantity,
            cost: m.cost || 0,
          });
        }
      });
      return next;
    });

    const followNote = `Seguimiento de faltante de ${tr.correlativo}`;
    setNotes((prev) => (prev && !prev.includes(tr.correlativo) ? `${prev} | ${followNote}` : followNote));
    setActiveTab('solicitud');
    toast({
      title: `Faltantes de ${tr.correlativo} cargados a Solicitud`,
      description: `${itemsToCarry.length} SKU(s) agregados en ruta ${tr.origen_nombre} → ${tr.destino_nombre}. Revisa y envía el siguiente traslado.`,
    });
  };

  // Filtrado de historial
  const filteredHistory = useMemo(() => {
    return transfers.filter(t => {
      const matchState =
        historyFilterState === 'ALL' ||
        t.estado === historyFilterState ||
        (historyFilterState === 'SOLICITADO' && t.estado === 'PENDIENTE');
      const search = historySearchTerm.toLowerCase();
      const matchSearch = !search ||
        t.correlativo.toLowerCase().includes(search) ||
        t.origen_nombre.toLowerCase().includes(search) ||
        t.destino_nombre.toLowerCase().includes(search) ||
        t.solicitado_por.toLowerCase().includes(search) ||
        t.items.some(i => i.name.toLowerCase().includes(search) || i.sku.toLowerCase().includes(search));
      return matchState && matchSearch;
    });
  }, [transfers, historyFilterState, historySearchTerm]);

  // Solicitudes pendientes de despacho (incluye SOLICITADO, EN_PICKING y solicitudes POS legadas en PENDIENTE)
  const pendingDispatchTransfers = useMemo(() => {
    return transfers.filter(t => t.estado === 'SOLICITADO' || t.estado === 'PENDIENTE' || t.estado === 'EN_PICKING');
  }, [transfers]);

  // Traslados en tránsito pendientes de recepción
  const inTransitTransfers = useMemo(() => {
    return transfers.filter(t => t.estado === 'DESPACHADO');
  }, [transfers]);

  const completedTransfersCount = useMemo(() => {
    return transfers.filter(t => t.estado === 'RECIBIDO').length;
  }, [transfers]);

  const isWarehouseRole = String(user?.role || '').toLowerCase() === 'bodeguero';

  const getProductLocation = (sku: string) => {
    const prod = products.find(
      (pr) => String(pr?.sku || '').trim().toUpperCase() === String(sku || '').trim().toUpperCase()
    );
    return String(prod?.location || '').trim();
  };

  return (
    <div className="space-y-5">
      
      {/* Encabezado Principal + Barra de Estado del Circuito */}
      <div className="bg-card border border-border/70 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-black tracking-tight text-foreground flex items-center gap-2">
              <ArrowLeftRight className="h-5 w-5 text-indigo-500 shrink-0" />
              Circuito Integrado de Traslados & Despacho
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Flujo completo: 1. Solicitud → 2. Picking & Despacho → 3. Recepción en Destino → 4. Reabastecimiento → 5. Historial.
            </p>
          </div>

          <Button 
            variant="outline" 
            size="sm" 
            onClick={loadData} 
            disabled={loading}
            className="h-9 px-3.5 text-xs font-bold gap-1.5 rounded-xl shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar Datos
          </Button>
        </div>

        {/* 4 Tarjetas KPI Clicables del Circuito */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('despacho')}
            className={`text-left p-3.5 rounded-xl border transition-all ${
              activeTab === 'despacho'
                ? 'bg-amber-500/10 border-amber-500/60 ring-1 ring-amber-500/40'
                : 'bg-muted/25 border-border/60 hover:border-amber-500/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Por Despachar
              </span>
              <Truck className="h-4 w-4 text-amber-500" />
            </div>
            <p className="text-2xl font-black text-foreground mt-1">{pendingDispatchTransfers.length}</p>
            <p className="text-[11px] text-muted-foreground">Solicitudes en mesa de picking</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('recepcion')}
            className={`text-left p-3.5 rounded-xl border transition-all ${
              activeTab === 'recepcion'
                ? 'bg-indigo-500/10 border-indigo-500/60 ring-1 ring-indigo-500/40'
                : 'bg-muted/25 border-border/60 hover:border-indigo-500/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                En Tránsito
              </span>
              <Package className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="text-2xl font-black text-foreground mt-1">{inTransitTransfers.length}</p>
            <p className="text-[11px] text-muted-foreground">Cargas en camino por recibir</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reabastecimiento')}
            className={`text-left p-3.5 rounded-xl border transition-all ${
              activeTab === 'reabastecimiento'
                ? 'bg-rose-500/10 border-rose-500/60 ring-1 ring-rose-500/40'
                : 'bg-muted/25 border-border/60 hover:border-rose-500/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                En Reorden
              </span>
              <Zap className="h-4 w-4 text-rose-500" />
            </div>
            <p className="text-2xl font-black text-foreground mt-1">{replenishmentSuggestions.length}</p>
            <p className="text-[11px] text-muted-foreground">Sugerencias de reabastecimiento</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('historial')}
            className={`text-left p-3.5 rounded-xl border transition-all ${
              activeTab === 'historial'
                ? 'bg-emerald-500/10 border-emerald-500/60 ring-1 ring-emerald-500/40'
                : 'bg-muted/25 border-border/60 hover:border-emerald-500/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Recibidos
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-foreground mt-1">{completedTransfersCount}</p>
            <p className="text-[11px] text-muted-foreground">Traslados completados en historial</p>
          </button>
        </div>

        {/* Navegación de 5 Pasos a Ancho Completo */}
        <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)} className="w-full">
          <TabsList className="bg-muted/50 border border-border p-1.5 h-auto rounded-2xl flex flex-wrap w-full justify-start gap-1.5">
            <TabsTrigger value="solicitud" className="rounded-xl px-4 py-2 text-xs font-bold gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <ClipboardList className="h-3.5 w-3.5" /> 1. Solicitud
            </TabsTrigger>
            <TabsTrigger value="despacho" className="rounded-xl px-4 py-2 text-xs font-bold gap-1.5 relative data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <Truck className="h-3.5 w-3.5" /> 2. Despacho / Picking
              {pendingDispatchTransfers.length > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black">
                  {pendingDispatchTransfers.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="recepcion" className="rounded-xl px-4 py-2 text-xs font-bold gap-1.5 relative data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <Package className="h-3.5 w-3.5" /> 3. Recepción
              {inTransitTransfers.length > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black">
                  {inTransitTransfers.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="reabastecimiento" className="rounded-xl px-4 py-2 text-xs font-bold gap-1.5 relative data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <Zap className="h-3.5 w-3.5 text-amber-400" /> 4. Reabastecer
              {replenishmentSuggestions.length > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                  {replenishmentSuggestions.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="historial" className="rounded-xl px-4 py-2 text-xs font-bold gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <History className="h-3.5 w-3.5" /> 5. Historial ({transfers.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* 1. SUBPESTAÑA: SOLICITUD DE TRASLADO */}
      {activeTab === 'solicitud' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          
          {/* Panel Izquierdo: Catálogo y Buscador */}
          <div className="xl:col-span-7 space-y-4">
            <Card className="border-border/70 shadow-sm rounded-2xl overflow-hidden">
              <CardHeader className="p-5 pb-3.5 border-b border-border/50 bg-muted/15">
                <CardTitle className="text-sm font-black flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <Boxes className="h-4 w-4 text-primary" /> Catálogo Disponible ({filteredProducts.length})
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[11px] font-mono px-2 py-0.5">
                      Origen: {warehouses.find((w) => w.id === sourceWarehouseId)?.name || 'N/A'}
                    </Badge>
                    {destinationWarehouseId && (
                      <Badge variant="secondary" className="text-[11px] font-mono px-2 py-0.5">
                        Destino: {warehouses.find((w) => w.id === destinationWarehouseId)?.name || 'N/A'}
                      </Badge>
                    )}
                  </div>
                </CardTitle>
                <CardDescription className="text-xs">
                  Escanea un código o escribe SKU + <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px]">Enter</kbd> para agregar rápido, o toca (+).
                </CardDescription>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input 
                      value={productSearch}
                      onChange={e => setProductSearch(e.target.value.toUpperCase())}
                      onKeyDown={handleSearchKeyDown}
                      placeholder="Buscar por SKU, nombre o escanear código + Enter..."
                      className="h-10 pl-9 pr-9 text-xs font-semibold uppercase rounded-xl"
                    />
                    <Barcode className="h-4 w-4 absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setOnlyInStock((v) => !v)}
                      className={`px-3 h-10 rounded-xl text-xs font-bold border transition-all ${
                        onlyInStock
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      Solo con stock
                    </button>
                    <button
                      type="button"
                      onClick={() => setOnlyLowDestStock((v) => !v)}
                      className={`px-3 h-10 rounded-xl text-xs font-bold border transition-all ${
                        onlyLowDestStock
                          ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      Bajo en destino
                    </button>
                  </div>
                </div>

                <div
                  className="max-h-[540px] overflow-y-auto space-y-2.5 pr-1 touch-pan-y"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                >
                  {filteredProducts.length === 0 ? (
                    <div className="py-12 text-center text-xs text-muted-foreground border border-dashed border-border/60 rounded-xl">
                      No hay productos que coincidan con el filtro actual en esta bodega origen.
                    </div>
                  ) : (
                    filteredProducts.slice(0, 80).map(p => {
                      const stockInOrigin = getStockInWarehouse(p.sku, sourceWarehouseId);
                      const stockInDest = destinationWarehouseId ? getStockInWarehouse(p.sku, destinationWarehouseId) : 0;
                      const isOutOfStock = stockInOrigin <= 0;
                      const inCartQty = cart.find((c) => c.sku === p.sku)?.quantity || 0;
                      const isDestLow = stockInDest <= Number(p.min_stock || 5);
                      const loc = String(p?.location || '').trim();

                      return (
                        <div 
                          key={p.sku}
                          className={`p-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                            isOutOfStock 
                              ? 'bg-muted/20 border-border/40 opacity-60' 
                              : inCartQty > 0
                              ? 'bg-primary/[0.05] border-primary/50 shadow-sm'
                              : 'bg-card border-border/60 hover:border-primary/40 hover:bg-muted/20'
                          }`}
                        >
                          <div className="flex-1 min-w-0 pr-2 space-y-1.5">
                            <div className="text-xs sm:text-sm font-bold text-foreground flex flex-wrap items-center gap-1.5">
                              <span className="truncate">{p.name}</span>
                              <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                                {p.sku}
                              </Badge>
                              {loc && (
                                <Badge variant="secondary" className="text-[10px] bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-0 px-1.5">
                                  📍 {loc}
                                </Badge>
                              )}
                              {inCartQty > 0 && (
                                <Badge className="text-[10px] bg-primary text-primary-foreground px-2 py-0.5">
                                  En carrito: {inCartQty}
                                </Badge>
                              )}
                            </div>
                            <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
                              <span>
                                Stock Origen:{' '}
                                <strong className={stockInOrigin > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                                  {stockInOrigin} uds
                                </strong>
                              </span>
                              {destinationWarehouseId && (
                                <span>
                                  Stock Destino:{' '}
                                  <strong className={isDestLow ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'}>
                                    {stockInDest} uds {isDestLow ? '(Bajo)' : ''}
                                  </strong>
                                </span>
                              )}
                              {!isWarehouseRole && (
                                <span>Costo u.: <strong>${Number(p.cost || 0).toFixed(2)}</strong></span>
                              )}
                            </div>
                          </div>

                          <Button 
                            size="sm" 
                            variant={isOutOfStock ? 'outline' : 'default'}
                            disabled={isOutOfStock}
                            onClick={() => handleAddToCart(p)}
                            className="h-9 text-xs font-bold px-3.5 gap-1.5 shrink-0 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground"
                          >
                            <Plus className="h-3.5 w-3.5" /> Agregar
                          </Button>
                        </div>
                      );
                    })
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Panel Derecho: Configuración de Bodegas y Carrito */}
          <div className="xl:col-span-5 space-y-4 xl:sticky xl:top-4">
            <Card className="border-border/70 shadow-md rounded-2xl overflow-hidden">
              <CardHeader className="p-5 pb-3.5 border-b border-border/50 bg-muted/20">
                <CardTitle className="text-sm font-black flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-primary" /> Resumen del Traslado
                  </span>
                  <Badge variant="secondary" className="text-[11px] font-bold px-2.5 py-0.5">
                    {cart.reduce((sum, i) => sum + i.quantity, 0)} uds · {cart.length} SKUs
                  </Badge>
                </CardTitle>
                {!isWarehouseRole && cart.length > 0 && (
                  <CardDescription className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Valor estimado de mercadería: ${cart.reduce((s, i) => s + i.quantity * Number(i.cost || 0), 0).toFixed(2)}
                  </CardDescription>
                )}
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                
                {/* Selector de Bodega Origen y Destino con botón Intercambiar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2 p-3 rounded-lg bg-muted/20 border border-border/60">
                  <div className="space-y-1 flex-1 min-w-0">
                    <Label className="text-[10px] text-muted-foreground uppercase font-bold flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-rose-500"></span> Desde (Origen)
                    </Label>
                    <Select value={sourceWarehouseId} onValueChange={handleChangeSourceWarehouse}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {warehouses.map(w => (
                          <SelectItem key={w.id} value={w.id} className="text-xs">
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={handleSwapWarehouses}
                    disabled={warehouses.length < 2}
                    title="Intercambiar Origen y Destino"
                    className="h-9 w-9 shrink-0 self-center sm:self-end rounded-lg"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </Button>

                  <div className="space-y-1 flex-1 min-w-0">
                    <Label className="text-[10px] text-muted-foreground uppercase font-bold flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Hacia (Destino)
                    </Label>
                    <Select value={destinationWarehouseId} onValueChange={setDestinationWarehouseId}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {warehouses.filter(w => w.id !== sourceWarehouseId).map(w => (
                          <SelectItem key={w.id} value={w.id} className="text-xs">
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Carrito de Productos con controles táctiles - / + */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                      Productos Seleccionados:
                    </div>
                    {cart.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCart([])}
                        className="text-[10px] font-bold text-rose-500 hover:underline"
                      >
                        Vaciar lista
                      </button>
                    )}
                  </div>

                  {cart.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border/60 rounded-lg">
                      Agrega productos desde el catálogo para solicitar el traslado.
                    </div>
                  ) : (
                    <div className="max-h-[340px] overflow-y-auto space-y-2.5 pr-1">
                      {cart.map(item => {
                        const avail = getStockInWarehouse(item.sku, sourceWarehouseId);
                        return (
                          <div key={item.sku} className="p-2.5 rounded-lg bg-card border border-border/60 flex items-center justify-between gap-2 text-xs">
                            <div className="flex-1 min-w-0 pr-1">
                              <div className="font-semibold text-foreground truncate">{item.name}</div>
                              <div className="text-[10px] text-muted-foreground font-mono flex items-center gap-2">
                                <span>[{item.sku}]</span>
                                <span className="text-emerald-600 dark:text-emerald-400">máx {avail}</span>
                              </div>
                            </div>
                            
                            <div className="flex items-center gap-1 shrink-0">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => handleUpdateCartQuantity(item.sku, item.quantity - 1)}
                                className="h-8 w-8 rounded-lg"
                              >
                                <Minus className="h-3 w-3" />
                              </Button>
                              <Input 
                                type="number"
                                min="1"
                                max={avail}
                                value={item.quantity}
                                onChange={e => handleUpdateCartQuantity(item.sku, parseInt(e.target.value) || 0)}
                                className="h-8 w-14 text-xs text-center font-bold px-1"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                disabled={item.quantity >= avail}
                                onClick={() => handleUpdateCartQuantity(item.sku, item.quantity + 1)}
                                className="h-8 w-8 rounded-lg"
                              >
                                <Plus className="h-3 w-3" />
                              </Button>
                              <button 
                                type="button"
                                onClick={() => handleUpdateCartQuantity(item.sku, 0)}
                                className="p-1.5 text-rose-500 hover:text-rose-700"
                                title="Eliminar"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Observaciones / Motivo de Traslado</Label>
                  <Input 
                    value={notes} 
                    onChange={e => setNotes(e.target.value)} 
                    placeholder="Ej: Reabastecimiento urgente de fin de semana..." 
                    className="h-9 text-xs" 
                  />
                </div>

                {/* Switch de Modo Traslado Exprés / Directo (1 Clic) */}
                <div className={`p-3 rounded-lg border transition-all ${
                  isExpressMode 
                    ? 'bg-amber-500/10 border-amber-500/50 shadow-sm' 
                    : 'bg-muted/30 border-border/60 hover:border-border'
                }`}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <Zap className={`h-3.5 w-3.5 ${isExpressMode ? 'text-amber-500 fill-amber-500 animate-pulse' : 'text-muted-foreground'}`} />
                        Modo Traslado Exprés (1 Clic)
                        {isExpressMode && (
                          <Badge className="bg-amber-500 hover:bg-amber-600 text-[9px] px-1.5 py-0 h-4 text-white">
                            Directo
                          </Badge>
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground leading-tight">
                        Para 1 unidad o traspasos inmediatos: descuenta y carga stock en 1 solo paso sin mesa de picking.
                      </p>
                    </div>
                    <Switch 
                      checked={isExpressMode} 
                      onCheckedChange={setIsExpressMode}
                    />
                  </div>
                </div>

                <Button
                  onClick={handleCreateTransferRequest}
                  disabled={cart.length === 0 || isProcessing}
                  className={`w-full h-10 text-xs font-bold shadow-md gap-1.5 transition-all ${
                    isExpressMode 
                      ? 'bg-amber-600 hover:bg-amber-700 text-white' 
                      : 'bg-primary hover:bg-primary/90 text-primary-foreground'
                  }`}
                >
                  {isProcessing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : isExpressMode ? (
                    <Zap className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  {isExpressMode 
                    ? '⚡ Ejecutar Traslado Exprés Inmediato' 
                    : 'Enviar Solicitud a Mesa de Despacho'
                  }
                </Button>

              </CardContent>
            </Card>
          </div>

        </div>
      )}

      {/* 2. SUBPESTAÑA: MESA DE DESPACHO & PICKING GUIADO (BODEGUERO) */}
      {activeTab === 'despacho' && (
        <div className="space-y-4">
          <div className="bg-card p-4 rounded-2xl border border-border/70 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Truck className="h-4 w-4" />
              </div>
              <div>
                <span className="text-sm font-black text-foreground block">
                  Mesa de Preparación y Despacho Físico
                </span>
                <span className="text-xs text-muted-foreground">
                  Haz clic en cualquier tarjeta para abrir el checklist de picking con autoguardado y registrar chofer/placa.
                </span>
              </div>
            </div>
            <Badge variant="outline" className="text-xs font-black px-3 py-1 text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30">
              {pendingDispatchTransfers.length} Solicitud(es) Pendiente(s)
            </Badge>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {pendingDispatchTransfers.length === 0 ? (
              <div className="col-span-full py-16 text-center text-xs text-muted-foreground border border-dashed border-border/60 rounded-2xl bg-card/50">
                No hay traslados pendientes de despacho en este momento.
              </div>
            ) : (
              pendingDispatchTransfers.map(t => {
                const draft = pickingDrafts[t.id];
                const checkedCount = draft
                  ? t.items.filter(it => draft.checklist?.[it.sku]).length
                  : 0;
                const progressPct = t.items.length > 0 ? Math.round((checkedCount / t.items.length) * 100) : 0;
                const totalUnits = t.items.reduce((s, i) => s + Number(i.quantity || 0), 0);
                const estValue = t.items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.cost || 0), 0);

                return (
                  <Card
                    key={t.id}
                    onClick={() => handleOpenDispatchModal(t)}
                    className={`border-border/70 rounded-2xl shadow-sm hover:border-amber-500/70 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between overflow-hidden ${
                      checkedCount > 0 ? 'ring-1 ring-amber-500/50 bg-amber-500/[0.03]' : 'bg-card'
                    }`}
                  >
                    <CardHeader className="p-5 pb-3.5 border-b border-border/50 bg-muted/15 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-black text-primary">{t.correlativo}</span>
                          <Badge variant="secondary" className="text-[10px] font-bold">
                            {t.tipo === 'INTERTIENDA' ? 'Intertienda' : 'Interno'}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <EntityThreadButton
                            input={{
                              category: 'BODEGA',
                              entityType: 'TRASLADO',
                              entityId: t.id,
                              entityLabel: `${t.correlativo} (${t.origen_nombre} → ${t.destino_nombre})`,
                              entityRoute: '/logistica?tab=traslados&step=despacho',
                              targetArea: 'BODEGA',
                              warehouseId: t.origen_id,
                              summaryPayload: {
                                sku: t.items[0]?.sku,
                                qty: totalUnits,
                                notes: t.observaciones || undefined,
                              },
                            }}
                            label="Hilo"
                            className="h-7 px-2 text-[10px]"
                          />
                          {checkedCount > 0 ? (
                            <Badge className="text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-black px-2.5">
                              EN PICKING ({checkedCount}/{t.items.length})
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] font-black text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30 px-2.5">
                              {t.estado}
                            </Badge>
                          )}
                        </div>
                      </div>

                      {/* Bloque visual de Ruta Origen -> Destino */}
                      <div className="p-3 rounded-xl bg-background border border-border/70 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-black">
                          <span className="text-foreground">{t.origen_nombre}</span>
                          <ArrowRight className="h-4 w-4 text-amber-500 shrink-0" />
                          <span className="text-emerald-600 dark:text-emerald-400">{t.destino_nombre}</span>
                        </div>
                        <Badge variant="secondary" className="font-mono text-[11px] font-black">
                          {totalUnits} uds · {t.items.length} SKUs
                        </Badge>
                      </div>

                      {/* Metadata completa */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-muted-foreground">
                        <div className="flex items-center gap-1.5 truncate">
                          <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate"><strong>Solicitó:</strong> {t.solicitado_por}</span>
                        </div>
                        <div className="flex items-center gap-1.5 truncate">
                          <History className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">
                            {new Date(t.created_at).toLocaleDateString()} {new Date(t.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        {!isWarehouseRole && (
                          <div className="flex items-center gap-1.5 truncate">
                            <DollarSign className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            <span>Valor est.: <strong>${estValue.toFixed(2)}</strong></span>
                          </div>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="p-5 space-y-4">
                      {t.observaciones && (
                        <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                          <FileText className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                          <span><strong>Motivo / Nota:</strong> {t.observaciones}</span>
                        </div>
                      )}

                      {checkedCount > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs font-bold text-amber-600 dark:text-amber-400">
                            <span>Avance físico guardado en picking</span>
                            <span>{checkedCount}/{t.items.length} ({progressPct}%)</span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 transition-all duration-300"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {/* Tabla interna amplia de productos */}
                      <div className="rounded-xl border border-border/60 overflow-hidden bg-muted/20">
                        <div className="px-3 py-2 bg-muted/40 border-b border-border/50 flex items-center justify-between text-[10px] font-black uppercase text-muted-foreground">
                          <span>Detalle de Productos a Alistarse</span>
                          <span>Cantidad</span>
                        </div>
                        <div className="max-h-48 overflow-y-auto divide-y divide-border/40">
                          {t.items.map(it => {
                            const isDone = !!draft?.checklist?.[it.sku];
                            const loc = getProductLocation(it.sku);
                            return (
                              <div key={it.sku} className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${isDone ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold' : 'text-foreground'}`}>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold">{isDone ? '✓ ' : ''}{it.name}</p>
                                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground font-mono mt-0.5">
                                    <span>SKU: {it.sku}</span>
                                    {loc && <span className="text-indigo-600 dark:text-indigo-400 font-sans font-bold">📍 {loc}</span>}
                                  </div>
                                </div>
                                <Badge variant="outline" className="font-mono font-black text-xs shrink-0 px-2.5">
                                  {it.quantity} uds
                                </Badge>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenDispatchModal(t);
                          }}
                          className="flex-1 h-10 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white gap-1.5 rounded-xl shadow-sm"
                        >
                          <ClipboardList className="h-4 w-4" />
                          {checkedCount > 0 ? `Continuar Picking (${checkedCount}/${t.items.length})` : 'Abrir Mesa de Picking & Despachar'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePrintTransferGuide(t);
                          }}
                          disabled={printingGuideId === t.id}
                          title="Imprimir Lista / Guía de Picking"
                          className="h-10 px-3 text-xs font-bold rounded-xl gap-1.5"
                        >
                          {printingGuideId === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
                          Guía
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={isProcessing}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCancelTransfer(t);
                          }}
                          title="Cancelar solicitud (sin mover inventario)"
                          className="h-10 w-10 rounded-xl text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 border-rose-500/30 shrink-0"
                        >
                          <XCircle className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 3. SUBPESTAÑA: RECEPCIÓN EN DESTINO */}
      {activeTab === 'recepcion' && (
        <div className="space-y-4">
          <div className="bg-card p-4 rounded-2xl border border-border/70 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <Package className="h-4 w-4" />
              </div>
              <div>
                <span className="text-sm font-black text-foreground block">
                  Cargas en Tránsito Pendientes de Recepción Física
                </span>
                <span className="text-xs text-muted-foreground">
                  Verifica las unidades recibidas e imprime el Comprobante de Traslado Interno (la Nota de Remisión DTE-04 es opcional y solo aplica cuando la mercadería circula por carretera hacia otra sucursal).
                </span>
              </div>
            </div>
            <Badge variant="outline" className="text-xs font-black px-3 py-1 text-primary bg-primary/10 border-primary/30">
              {inTransitTransfers.length} Carga(s) En Tránsito
            </Badge>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {inTransitTransfers.length === 0 ? (
              <div className="col-span-full py-16 text-center text-xs text-muted-foreground border border-dashed border-border/60 rounded-2xl bg-card/50">
                No hay traslados en camino hacia ninguna sucursal.
              </div>
            ) : (
              inTransitTransfers.map(t => {
                const totalUnits = t.items.reduce((s, i) => s + Number(i.quantity || 0), 0);
                return (
                  <Card key={t.id} className="border-primary/35 bg-card rounded-2xl shadow-sm flex flex-col justify-between overflow-hidden">
                    <CardHeader className="p-5 pb-3.5 border-b border-border/50 bg-indigo-500/[0.04] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-black text-primary">{t.correlativo}</span>
                          <Badge className="text-[10px] font-black bg-indigo-600 text-white px-2.5">
                            EN TRÁNSITO
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <EntityThreadButton
                            input={{
                              category: 'BODEGA',
                              entityType: 'TRASLADO',
                              entityId: t.id,
                              entityLabel: `${t.correlativo} (${t.origen_nombre} → ${t.destino_nombre})`,
                              entityRoute: '/logistica?tab=traslados&step=recepcion',
                              targetArea: 'BODEGA',
                              warehouseId: t.origen_id,
                              summaryPayload: {
                                sku: t.items[0]?.sku,
                                qty: totalUnits,
                              },
                            }}
                            label="Hilo"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handlePrintTransferGuide(t)}
                            disabled={printingGuideId === t.id}
                            className="h-8 px-2.5 text-[11px] font-bold rounded-xl gap-1"
                            title="Imprimir Comprobante de Traslado Interno"
                          >
                            {printingGuideId === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
                            Comprobante
                          </Button>
                          {showOptionalFiscalDte04 && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleEmitFiscalRemissionDte04(t)}
                              disabled={printingGuideId === t.id}
                              className="h-8 px-2.5 text-[11px] font-bold rounded-xl gap-1 border-indigo-400/50 text-indigo-700 dark:text-indigo-300"
                              title="Opcional (solo si sale a carretera hacia otra sucursal): Emitir Nota de Remisión Fiscal (DTE-04)"
                            >
                              <FileText className="h-3.5 w-3.5" /> DTE-04 (Opcional)
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Bloque Ruta Origen -> Destino */}
                      <div className="p-3 rounded-xl bg-background border border-border/70 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-black">
                          <span>{t.origen_nombre}</span>
                          <ArrowRight className="h-4 w-4 text-indigo-500 shrink-0" />
                          <span className="text-emerald-600 dark:text-emerald-400">{t.destino_nombre}</span>
                        </div>
                        <Badge variant="secondary" className="font-mono text-[11px] font-black">
                          {totalUnits} uds · {t.items.length} SKUs
                        </Badge>
                      </div>

                      {/* Metadata de Despacho y Transporte */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-muted-foreground">
                        <div className="truncate">
                          <strong>Despachó:</strong> {t.despachado_por || 'Bodega'}
                        </div>
                        <div className="truncate">
                          <strong>Chofer:</strong> {t.transportista || 'Interno'} {t.vehiculo_placa ? `(${t.vehiculo_placa})` : ''}
                        </div>
                        <div className="truncate">
                          <strong>Salida:</strong> {t.despachado_at ? `${new Date(t.despachado_at).toLocaleDateString()} ${new Date(t.despachado_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : new Date(t.created_at).toLocaleDateString()}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="p-5 space-y-4">
                      {t.observaciones && (
                        <div className="p-2.5 rounded-xl bg-muted/40 border border-border text-xs text-foreground flex items-start gap-2">
                          <FileText className="h-3.5 w-3.5 shrink-0 mt-0.5 text-indigo-500" />
                          <span><strong>Observaciones:</strong> {t.observaciones}</span>
                        </div>
                      )}

                      <div className="rounded-xl border border-border/60 overflow-hidden bg-muted/20">
                        <div className="px-3 py-2 bg-muted/40 border-b border-border/50 flex items-center justify-between text-[10px] font-black uppercase text-muted-foreground">
                          <span>Mercancía Enviada</span>
                          <span>Cantidad</span>
                        </div>
                        <div className="max-h-48 overflow-y-auto divide-y divide-border/40">
                          {t.items.map(it => (
                            <div key={it.sku} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-foreground truncate">{it.name}</p>
                                <span className="text-[10px] text-muted-foreground font-mono">SKU: {it.sku}</span>
                              </div>
                              <Badge variant="outline" className="font-mono font-black text-xs shrink-0 px-2.5">
                                {it.quantity} uds
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <Button
                          onClick={() => handleConfirmReception(t)}
                          disabled={isProcessing}
                          className="w-full h-10 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 shadow-sm rounded-xl"
                        >
                          <CheckCircle2 className="h-4 w-4" /> Todo Conforme (Cargar Stock)
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleOpenReceptionModal(t)}
                          disabled={isProcessing}
                          className="w-full h-10 text-xs font-bold gap-1.5 rounded-xl border-amber-500/40 hover:bg-amber-500/10"
                        >
                          <ClipboardCheck className="h-4 w-4 text-amber-500" /> Conteo / Reportar Faltante
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 4. SUBPESTAÑA: REABASTECIMIENTO AUTOMÁTICO INTELIGENTE */}
      {activeTab === 'reabastecimiento' && (
        <div className="space-y-4">
          <div className="bg-card p-4 rounded-xl border border-border/60 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-foreground flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" />
                Reabastecimiento Inteligente por Punto de Reorden
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Detecta productos en stock bajo y los carga en 1 clic a una <strong>Solicitud de Traslado</strong> desde la bodega que sí tiene existencias.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <Select value={restockDestFilter} onValueChange={setRestockDestFilter}>
                <SelectTrigger className="h-8 text-xs w-48">
                  <SelectValue placeholder="Filtrar destino..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL" className="text-xs">Todas las sucursales</SelectItem>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id} className="text-xs">{w.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                size="sm"
                onClick={handleLoadBulkSuggestionsToTransfer}
                disabled={filteredReplenishmentSuggestions.filter((s) => s.sourceAvailableStock > 0).length === 0}
                className="h-8 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5"
              >
                <Zap className="h-3.5 w-3.5" /> Cargar Disponibles a Solicitud
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isProcessing || filteredReplenishmentSuggestions.length === 0}
                onClick={() => handleSendSuggestionsToBms(filteredReplenishmentSuggestions)}
                className="h-8 text-xs font-bold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 gap-1.5"
              >
                <Send className="h-3.5 w-3.5" /> Enviar al BMS ({filteredReplenishmentSuggestions.length})
              </Button>

              <Badge variant="outline" className="text-xs bg-rose-500/10 text-rose-500 border-rose-500/30">
                {filteredReplenishmentSuggestions.length} en Reorden
              </Badge>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-card border border-border/70 shadow-sm">
              <span className="text-[10px] font-black uppercase text-muted-foreground">Trasladables Internamente Hoy</span>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                {filteredReplenishmentSuggestions.filter((s) => s.sourceAvailableStock > 0).length}
              </p>
              <p className="text-[11px] text-muted-foreground">Tienen stock disponible en otra bodega</p>
            </div>
            <div className="p-3.5 rounded-xl bg-card border border-border/70 shadow-sm">
              <span className="text-[10px] font-black uppercase text-muted-foreground">Requieren Compra a Proveedor</span>
              <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">
                {filteredReplenishmentSuggestions.filter((s) => s.sourceAvailableStock <= 0).length}
              </p>
              <p className="text-[11px] text-muted-foreground">Sin existencia en otras sucursales</p>
            </div>
            <div className="p-3.5 rounded-xl bg-card border border-border/70 shadow-sm">
              <span className="text-[10px] font-black uppercase text-muted-foreground">Unidades Sugeridas Totales</span>
              <p className="text-xl font-black text-foreground mt-0.5">
                {filteredReplenishmentSuggestions.reduce((s, x) => s + x.cantidad_sugerida, 0)} uds
              </p>
              <p className="text-[11px] text-muted-foreground">
                {!isWarehouseRole
                  ? `Valor est. $${filteredReplenishmentSuggestions.reduce((s, x) => s + x.total_estimado, 0).toFixed(2)}`
                  : 'Según punto de reorden configurado'}
              </p>
            </div>
          </div>

          <Card className="border-border/70 shadow-sm rounded-2xl overflow-hidden">
            <div className="overflow-x-auto touch-pan-x" style={{ WebkitOverflowScrolling: 'touch' }}>
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 text-[11px]">
                    <TableHead>Producto / SKU</TableHead>
                    <TableHead>Sucursal Destino</TableHead>
                    <TableHead className="text-center">Stock Actual</TableHead>
                    <TableHead className="text-center">Reorden / Máx</TableHead>
                    <TableHead className="text-center font-bold text-amber-600 dark:text-amber-400">Sugerido</TableHead>
                    <TableHead>Origen c/ Stock</TableHead>
                    <TableHead className="text-right">Acción</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredReplenishmentSuggestions.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-xs text-emerald-500">
                        <div className="flex flex-col items-center gap-2">
                          <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                          <span className="font-semibold">¡Todos los niveles de inventario están saludables!</span>
                          <span className="text-muted-foreground text-[11px]">Ningún producto se encuentra por debajo del punto de reorden.</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredReplenishmentSuggestions.slice(0, 100).map((sug, idx) => {
                      const canTransferInternally = sug.sourceAvailableStock > 0 && !!sug.bestSourceWarehouseId;
                      return (
                        <TableRow key={`${sug.sku}-${sug.sucursal_id}-${idx}`} className="text-xs hover:bg-muted/30">
                          <TableCell>
                            <div className="font-semibold text-foreground">{sug.producto_nombre}</div>
                            <div className="text-[10px] text-muted-foreground font-mono">[{sug.sku}]</div>
                          </TableCell>
                          <TableCell className="font-medium">{sug.sucursal_nombre}</TableCell>
                          <TableCell className="text-center font-bold text-rose-500">{sug.stock_actual} uds</TableCell>
                          <TableCell className="text-center text-muted-foreground font-mono">
                            {sug.punto_reorden} / {sug.stock_maximo}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant="secondary" className="text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10">
                              +{sug.cantidad_sugerida} uds
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {canTransferInternally ? (
                              <div className="text-[11px]">
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  {sug.bestSourceWarehouseName}
                                </span>
                                <span className="text-muted-foreground ml-1 font-mono">
                                  ({sug.sourceAvailableStock} disp.)
                                </span>
                              </div>
                            ) : (
                              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                Sin stock interno (Comprar)
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button 
                                size="sm"
                                variant={canTransferInternally ? 'default' : 'outline'}
                                onClick={() => handleLoadSuggestionToTransfer(sug)}
                                className={`h-7 text-xs px-2.5 gap-1 ${
                                  canTransferInternally
                                    ? 'bg-primary hover:bg-primary/90 text-primary-foreground'
                                    : 'text-muted-foreground'
                                }`}
                              >
                                {canTransferInternally ? (
                                  <>
                                    <ArrowLeftRight className="h-3 w-3" /> A Solicitud
                                  </>
                                ) : (
                                  <>
                                    <ShoppingCart className="h-3 w-3" /> Comprar
                                  </>
                                )}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isProcessing}
                                onClick={() => handleSendSuggestionsToBms([sug])}
                                title="Enviar sugerencia a la Agenda BMS para hacer el pedido"
                                className="h-7 text-[11px] px-2 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                              >
                                + BMS
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </div>
      )}

      {/* 5. SUBPESTAÑA: HISTORIAL & TRAZABILIDAD */}
      {activeTab === 'historial' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card p-4 rounded-2xl border border-border/70 shadow-sm">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input 
                value={historySearchTerm}
                onChange={e => setHistorySearchTerm(e.target.value.toUpperCase())}
                placeholder="Buscar por guía, sucursal, chofer, responsable o SKU..."
                className="h-9 pl-9 text-xs font-semibold uppercase rounded-xl"
              />
            </div>

            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Select value={historyFilterState} onValueChange={setHistoryFilterState}>
                <SelectTrigger className="h-9 text-xs font-bold w-48 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL" className="text-xs">Todos los estados ({transfers.length})</SelectItem>
                  <SelectItem value="SOLICITADO" className="text-xs">Solicitados</SelectItem>
                  <SelectItem value="DESPACHADO" className="text-xs">En Tránsito</SelectItem>
                  <SelectItem value="RECIBIDO" className="text-xs">Recibidos</SelectItem>
                  <SelectItem value="CANCELADO" className="text-xs">Cancelados</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <Card className="border-border/70 shadow-sm rounded-2xl overflow-hidden">
            <div className="overflow-x-auto touch-pan-x" style={{ WebkitOverflowScrolling: 'touch' }}>
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 text-[11px] uppercase">
                    <TableHead className="px-4 font-black">N° Guía / Fecha</TableHead>
                    <TableHead className="font-black">Ruta (Origen → Destino)</TableHead>
                    <TableHead className="font-black">Estado</TableHead>
                    <TableHead className="font-black">Mercadería</TableHead>
                    <TableHead className="font-black">Responsables / Chofer</TableHead>
                    <TableHead className="text-right px-4 font-black">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredHistory.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-12 text-xs text-muted-foreground">
                        No se encontraron traslados en el historial.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredHistory.map(tr => {
                      const missingItems = getMissingItemsFromTransfer(tr);
                      const hasShortage = String(tr.observaciones || '').includes('FALTANTE') || missingItems.length > 0;
                      const isPartial = String(tr.observaciones || '').includes('PARCIAL') || missingItems.length > 0;
                      return (
                        <TableRow key={tr.id} className="text-xs hover:bg-muted/30">
                          <TableCell className="px-4 py-3 align-top">
                            <div className="font-mono font-black text-primary">{tr.correlativo}</div>
                            <div className="text-[10px] text-muted-foreground mt-0.5">
                              {new Date(tr.created_at).toLocaleDateString()} · {new Date(tr.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          </TableCell>
                          <TableCell className="py-3 align-top">
                            <div className="font-bold text-foreground">
                              {tr.origen_nombre} → <span className="text-emerald-600 dark:text-emerald-400">{tr.destino_nombre}</span>
                            </div>
                            {tr.observaciones && (
                              <p className="text-[10px] text-muted-foreground line-clamp-1 mt-0.5 max-w-xs">
                                {tr.observaciones}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="py-3 align-top">
                            <div className="flex flex-col gap-1 items-start">
                              <Badge 
                                variant="outline"
                                className={`text-[10px] font-black ${
                                  tr.estado === 'RECIBIDO' 
                                    ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10' 
                                    : tr.estado === 'DESPACHADO' 
                                    ? 'text-primary border-primary/30 bg-primary/10' 
                                    : tr.estado === 'CANCELADO'
                                    ? 'text-rose-500 border-rose-500/30 bg-rose-500/10'
                                    : 'text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10'
                                }`}
                              >
                                {tr.estado}
                              </Badge>
                              {hasShortage && (
                                <Badge className="bg-rose-600 text-white text-[9px] px-1.5 h-4">FALTANTE</Badge>
                              )}
                              {isPartial && (
                                <Badge className="bg-amber-500 text-slate-950 text-[9px] px-1.5 h-4">PARCIAL</Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="py-3 align-top">
                            <div className="font-bold text-foreground">
                              {tr.items.reduce((s, i) => s + i.quantity, 0)} uds
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {tr.items.length} SKU(s)
                            </div>
                          </TableCell>
                          <TableCell className="py-3 align-top text-[11px] text-muted-foreground space-y-0.5">
                            <div><strong>Sol:</strong> {tr.solicitado_por}</div>
                            {tr.transportista && (
                              <div><strong>Chofer:</strong> {tr.transportista}{tr.vehiculo_placa ? ` (${tr.vehiculo_placa})` : ''}</div>
                            )}
                            {tr.recibido_por && (
                              <div className="text-emerald-600 dark:text-emerald-400"><strong>Recibió:</strong> {tr.recibido_por}</div>
                            )}
                          </TableCell>
                          <TableCell className="px-4 py-3 align-top text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {(hasShortage || isPartial) && tr.estado !== 'CANCELADO' && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleCarryOverShortageToNextTransfer(tr)}
                                  className="h-8 text-[11px] font-black px-2.5 gap-1 rounded-xl border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                                  title="Agregar los productos faltantes al siguiente traslado para seguimiento"
                                >
                                  <Plus className="h-3.5 w-3.5" /> Reenviar Faltante{missingItems.length > 0 ? ` (${missingItems.length})` : ''}
                                </Button>
                              )}
                              <Button 
                                variant="outline" 
                                size="sm"
                                onClick={() => setViewingTransfer(tr)}
                                className="h-8 text-xs font-bold px-2.5 gap-1 rounded-xl"
                              >
                                <Eye className="h-3.5 w-3.5" /> Detalle
                              </Button>
                              <Button
                                variant="outline"
                                size="icon"
                                onClick={() => handlePrintTransferGuide(tr)}
                                disabled={printingGuideId === tr.id}
                                title="Imprimir Comprobante de Traslado Interno"
                                className="h-8 w-8 rounded-xl"
                              >
                                {printingGuideId === tr.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Printer className="h-3.5 w-3.5" />
                                )}
                              </Button>
                              {showOptionalFiscalDte04 && (
                                <Button
                                  variant="outline"
                                  size="icon"
                                  onClick={() => handleEmitFiscalRemissionDte04(tr)}
                                  disabled={printingGuideId === tr.id}
                                  title="Opcional (solo carretera / otra sucursal): Emitir Nota de Remisión Fiscal (DTE-04)"
                                  className="h-8 w-8 rounded-xl text-indigo-600 dark:text-indigo-400 border-indigo-400/40"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              <EntityThreadButton
                                compact
                                input={{
                                  category: 'BODEGA',
                                  entityType: 'TRASLADO',
                                  entityId: tr.id,
                                  entityLabel: `${tr.correlativo} (${tr.origen_nombre} → ${tr.destino_nombre})`,
                                  entityRoute: '/logistica?tab=traslados&step=historial',
                                  targetArea: 'BODEGA',
                                  warehouseId: tr.origen_id,
                                }}
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </div>
      )}

      {/* VENTANA GRANDE: MESA DE PICKING FÍSICO CON AUTOGUARDADO PERSISTENTE */}
      <Dialog open={!!selectedTransferForDispatch} onOpenChange={(open) => !open && setSelectedTransferForDispatch(null)}>
        <DialogContent className="max-w-5xl w-[95vw] max-h-[90vh] overflow-hidden flex flex-col bg-card border-border text-foreground p-0 rounded-2xl shadow-2xl">
          <DialogHeader className="p-5 bg-slate-900 text-white border-b border-white/10 shrink-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2">
                  <Truck className="h-5 w-5 text-amber-400" />
                  Mesa de Picking Físico y Despacho — {selectedTransferForDispatch?.correlativo}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-300 mt-1">
                  Marca el check físico a medida que sacas cada producto de bodega. Todo tu avance se guarda automáticamente si sales de esta ventana.
                </DialogDescription>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold">
                  ✓ Autoguardado Activo
                </Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleMarkAllPicked}
                  className="h-8 text-xs font-bold border-white/20 bg-white/5 hover:bg-white/15 text-white rounded-xl"
                >
                  <Check className="h-3.5 w-3.5 mr-1" /> Marcar Todos Listos
                </Button>
              </div>
            </div>
          </DialogHeader>

          {selectedTransferForDispatch && (() => {
            const totalItems = selectedTransferForDispatch.items.length;
            const checkedItemsCount = selectedTransferForDispatch.items.filter(it => !!pickingChecklist[it.sku]).length;
            const progressPct = totalItems > 0 ? Math.round((checkedItemsCount / totalItems) * 100) : 0;

            return (
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* Resumen de Ruta y Barra de Progreso */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-2xl bg-muted/40 border border-border">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground block">Ruta de Traslado</span>
                    <div className="text-sm font-black text-foreground flex items-center gap-1.5 mt-0.5">
                      <span>{selectedTransferForDispatch.origen_nombre}</span>
                      <ArrowRight className="h-4 w-4 text-amber-500" />
                      <span className="text-emerald-600 dark:text-emerald-400">{selectedTransferForDispatch.destino_nombre}</span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">Solicitante: {selectedTransferForDispatch.solicitado_por}</span>
                  </div>

                  <div className="md:col-span-2 flex flex-col justify-center space-y-2">
                    <div className="flex items-center justify-between text-xs font-black">
                      <span className="text-foreground">
                        Avance de Preparación Física: {checkedItemsCount} de {totalItems} productos sacados
                      </span>
                      <span className={progressPct === 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                        {progressPct}%
                      </span>
                    </div>
                    <div className="h-3 w-full rounded-full bg-muted border border-border overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${progressPct === 100 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Tabla Grande de Picking Físico */}
                <div className="border border-border rounded-2xl overflow-hidden bg-background">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/60 border-b border-border text-[10px] uppercase font-black text-muted-foreground">
                      <tr>
                        <th className="py-3 px-4 text-center w-16">Check</th>
                        <th className="py-3 px-4 text-left">SKU</th>
                        <th className="py-3 px-4 text-left">Producto a Sacar de Bodega</th>
                        <th className="py-3 px-4 text-center">Stock Origen</th>
                        <th className="py-3 px-4 text-center">Solicitado</th>
                        <th className="py-3 px-4 text-center w-44">Sacado Físicamente</th>
                        <th className="py-3 px-4 text-center">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {selectedTransferForDispatch.items.map(it => {
                        const isChecked = !!pickingChecklist[it.sku];
                        const pickedVal = pickingQuantities[it.sku] ?? (isChecked ? it.quantity : 0);
                        const stockAvail = getStockInWarehouse(it.sku, selectedTransferForDispatch.origen_id);

                        return (
                          <tr
                            key={it.sku}
                            onClick={() => handleTogglePickingItem(it.sku, it.quantity)}
                            className={`cursor-pointer transition-colors ${
                              isChecked
                                ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                                : 'hover:bg-muted/40'
                            }`}
                          >
                            <td className="py-3.5 px-4 text-center">
                              <div
                                className={`w-7 h-7 mx-auto rounded-lg flex items-center justify-center border-2 transition-all ${
                                  isChecked
                                    ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                                    : 'border-muted-foreground/40 bg-background'
                                }`}
                              >
                                {isChecked && <Check className="h-4 w-4 stroke-[3]" />}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono font-bold text-xs text-muted-foreground">
                              {it.sku}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className={`text-sm font-bold ${isChecked ? 'text-emerald-700 dark:text-emerald-300' : 'text-foreground'}`}>
                                {it.name}
                              </div>
                              {(() => {
                                const prodInfo = products.find(
                                  (pr) => String(pr?.sku || '').trim().toUpperCase() === String(it.sku || '').trim().toUpperCase()
                                );
                                const loc = String(prodInfo?.location || '').trim();
                                return loc ? (
                                  <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[10px] font-black">
                                    <MapPin className="h-3 w-3" /> Ubicación: {loc}
                                  </span>
                                ) : null;
                              })()}
                            </td>
                            <td className="py-3.5 px-4 text-center font-mono text-xs text-muted-foreground">
                              {stockAvail} uds
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <Badge variant="outline" className="font-mono font-black text-xs px-2.5 py-0.5">
                                {it.quantity} uds
                              </Badge>
                            </td>
                            <td className="py-3.5 px-4" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7 rounded-lg"
                                  onClick={() => handleUpdatePickedQty(it.sku, pickedVal - 1, it.quantity)}
                                >
                                  -
                                </Button>
                                <Input
                                  type="number"
                                  min={0}
                                  max={it.quantity}
                                  value={pickedVal}
                                  onChange={(e) => handleUpdatePickedQty(it.sku, parseFloat(e.target.value) || 0, it.quantity)}
                                  className="w-16 h-7 text-center text-xs font-mono font-black rounded-lg"
                                />
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7 rounded-lg"
                                  onClick={() => handleUpdatePickedQty(it.sku, pickedVal + 1, it.quantity)}
                                >
                                  +
                                </Button>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {isChecked ? (
                                <Badge className="bg-emerald-600 text-white text-[10px] font-black">
                                  SACADO ✓
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-amber-600 dark:text-amber-400 border-amber-500/40 text-[10px] font-bold">
                                  PENDIENTE
                                </Badge>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Datos del Transportista (con chips rápidos + autoguardado) */}
                <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                      Selección Rápida de Transportista (1 clic)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[...PRESET_DRIVERS, ...recentDrivers].map((driverOption) => {
                        const active = dispatchDriver.trim().toLowerCase() === driverOption.toLowerCase();
                        return (
                          <button
                            key={driverOption}
                            type="button"
                            onClick={() => {
                              setDispatchDriver(driverOption);
                              persistPickingDraft(
                                selectedTransferForDispatch.id,
                                pickingChecklist,
                                pickingQuantities,
                                driverOption,
                                dispatchPlaca
                              );
                            }}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                              active
                                ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                                : 'bg-background text-muted-foreground border-border hover:text-foreground hover:border-primary/40'
                            }`}
                          >
                            {driverOption}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-foreground">Bodeguero que Despacha</Label>
                      <Input
                        value={dispatchResponsible}
                        onChange={e => setDispatchResponsible(e.target.value)}
                        placeholder={operatorName || user?.email || 'Nombre o correo del bodeguero'}
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-foreground">Nombre del Chofer / Transportista *</Label>
                      <Input
                        value={dispatchDriver}
                        onChange={e => {
                          setDispatchDriver(e.target.value);
                          persistPickingDraft(selectedTransferForDispatch.id, pickingChecklist, pickingQuantities, e.target.value, dispatchPlaca);
                        }}
                        placeholder="Ej: Carlos Ramos o elige un chip arriba"
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-foreground">Placa del Vehículo / Camión (Opcional)</Label>
                      <Input
                        value={dispatchPlaca}
                        onChange={e => {
                          setDispatchPlaca(e.target.value);
                          persistPickingDraft(selectedTransferForDispatch.id, pickingChecklist, pickingQuantities, dispatchDriver, e.target.value);
                        }}
                        placeholder="Ej: C-124982"
                        className="h-9 text-xs rounded-xl font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Barra de Acciones del Pie */}
                {(() => {
                  const totalPickedUnits = selectedTransferForDispatch.items.reduce(
                    (sum, it) => sum + Number(pickingQuantities[it.sku] ?? (pickingChecklist[it.sku] ? it.quantity : 0)),
                    0
                  );
                  const totalRequestedUnits = selectedTransferForDispatch.items.reduce(
                    (sum, it) => sum + it.quantity,
                    0
                  );
                  const isPartialDispatch = totalPickedUnits > 0 && totalPickedUnits < totalRequestedUnits;

                  return (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-border">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          persistPickingDraft(selectedTransferForDispatch.id, pickingChecklist, pickingQuantities, dispatchDriver, dispatchPlaca);
                          setSelectedTransferForDispatch(null);
                          toast({
                            title: 'Avance de Picking Guardado',
                            description: `Se guardó el progreso (${checkedItemsCount}/${totalItems} productos marcados). Puedes continuar cuando desees.`
                          });
                        }}
                        className="w-full sm:w-auto h-10 text-xs font-bold rounded-xl"
                      >
                        Guardar Avance y Salir ({checkedItemsCount}/{totalItems})
                      </Button>

                      <Button
                        onClick={handleConfirmDispatch}
                        disabled={isProcessing || !dispatchDriver.trim() || totalPickedUnits <= 0}
                        className={`w-full sm:w-auto h-10 px-6 text-xs font-black text-white gap-2 rounded-xl shadow-md ${
                          isPartialDispatch
                            ? 'bg-amber-600 hover:bg-amber-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                        {isPartialDispatch
                          ? `Autorizar Despacho Parcial (${totalPickedUnits}/${totalRequestedUnits} uds)`
                          : `Autorizar Salida & Generar Guía (${checkedItemsCount}/${totalItems})`}
                      </Button>
                    </div>
                  );
                })()}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* MODAL: VERIFICACIÓN DE RECEPCIÓN Y CONTROL DE FALTANTES */}
      <Dialog open={!!receivingTransfer} onOpenChange={(open) => !open && setReceivingTransfer(null)}>
        <DialogContent className="max-w-2xl w-[95vw] max-h-[88vh] overflow-hidden flex flex-col bg-card border-border text-foreground rounded-2xl">
          <DialogHeader className="border-b border-border pb-3 shrink-0">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-emerald-600" />
              Verificar Conteo Físico — {receivingTransfer?.correlativo}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Ajusta la cantidad realmente recibida si algún producto llegó incompleto o dañado. Solo se cargará a inventario lo recibido físicamente.
            </DialogDescription>
          </DialogHeader>

          {receivingTransfer && (() => {
            const totalSent = receivingTransfer.items.reduce((s, i) => s + i.quantity, 0);
            const totalRec = receivingTransfer.items.reduce(
              (s, i) => s + Number(receptionQuantities[i.sku] ?? i.quantity),
              0
            );
            const hasDiff = totalRec < totalSent;

            return (
              <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-muted/40 border border-border text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground block">Origen</span>
                    <span className="font-bold">{receivingTransfer.origen_nombre}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground block">Destino</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">{receivingTransfer.destino_nombre}</span>
                  </div>
                </div>

                <div className="border border-border rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 border-b border-border text-[10px] uppercase font-bold text-muted-foreground">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Producto / SKU</th>
                        <th className="py-2.5 px-3 text-center">Enviado</th>
                        <th className="py-2.5 px-3 text-center">Recibido Físico</th>
                        <th className="py-2.5 px-3 text-center">Dif.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {receivingTransfer.items.map((it) => {
                        const recVal = Number(receptionQuantities[it.sku] ?? it.quantity);
                        const diff = recVal - it.quantity;
                        return (
                          <tr key={it.sku} className={diff < 0 ? 'bg-rose-500/[0.05]' : ''}>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-foreground">{it.name}</div>
                              <div className="text-[10px] font-mono text-muted-foreground">{it.sku}</div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold">{it.quantity}</td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center justify-center gap-1">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7 rounded-lg"
                                  onClick={() =>
                                    setReceptionQuantities((prev) => ({
                                      ...prev,
                                      [it.sku]: Math.max(0, recVal - 1),
                                    }))
                                  }
                                >
                                  <Minus className="h-3 w-3" />
                                </Button>
                                <Input
                                  type="number"
                                  min={0}
                                  max={it.quantity}
                                  value={recVal}
                                  onChange={(e) =>
                                    setReceptionQuantities((prev) => ({
                                      ...prev,
                                      [it.sku]: Math.max(0, Math.min(it.quantity, parseInt(e.target.value) || 0)),
                                    }))
                                  }
                                  className="h-7 w-14 text-center font-mono font-bold text-xs px-1"
                                />
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7 rounded-lg"
                                  onClick={() =>
                                    setReceptionQuantities((prev) => ({
                                      ...prev,
                                      [it.sku]: Math.min(it.quantity, recVal + 1),
                                    }))
                                  }
                                >
                                  <Plus className="h-3 w-3" />
                                </Button>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold">
                              {diff === 0 ? (
                                <span className="text-emerald-600 dark:text-emerald-400">OK</span>
                              ) : (
                                <span className="text-rose-600 dark:text-rose-400">{diff}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {hasDiff && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Estás reportando un <strong>faltante de {totalSent - totalRec} unidad(es)</strong>. Se cargarán exactamente <strong>{totalRec} uds</strong> al inventario destino y se registrará la alerta en Auditoría de Gerencia.
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Observaciones de Recepción (Opcional)</Label>
                  <Textarea
                    value={receptionNotes}
                    onChange={(e) => setReceptionNotes(e.target.value)}
                    placeholder="Ej: 1 galón llegó abollado o faltó 1 unidad en caja..."
                    className="min-h-[68px] text-xs rounded-xl"
                  />
                </div>

                <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setReceivingTransfer(null)}
                    className="h-9 text-xs rounded-xl"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => handleConfirmReception(receivingTransfer, receptionQuantities, receptionNotes)}
                    className={`h-9 px-5 text-xs font-bold text-white rounded-xl gap-1.5 ${
                      hasDiff ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {isProcessing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    {hasDiff
                      ? `Confirmar Ingreso Parcial (${totalRec}/${totalSent} uds)`
                      : `Confirmar Ingreso Completo (${totalRec} uds)`}
                  </Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* MODAL: DETALLE DE TRASLADO / GUÍA DE REMISIÓN (Compatible Modo Claro y Noche) */}
      <Dialog open={!!viewingTransfer} onOpenChange={(open) => !open && setViewingTransfer(null)}>
        <DialogContent className="max-w-2xl w-[95vw] bg-card border-border text-foreground rounded-2xl">
          <DialogHeader className="border-b border-border pb-3">
            <DialogTitle className="text-sm sm:text-base font-black flex flex-wrap items-center justify-between gap-2 pr-6">
              <span className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                Comprobante de Traslado Interno & Trazabilidad [{viewingTransfer?.correlativo}]
              </span>
              <Badge variant="outline" className="text-[10px] font-bold">
                {viewingTransfer?.estado}
              </Badge>
            </DialogTitle>
          </DialogHeader>

          {viewingTransfer && (
            <div className="space-y-4 py-2 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-muted/40 border border-border">
                <div>
                  <span className="text-muted-foreground text-[10px] font-bold uppercase">ORIGEN</span>
                  <div className="font-bold text-foreground mt-0.5">{viewingTransfer.origen_nombre}</div>
                </div>
                <div>
                  <span className="text-muted-foreground text-[10px] font-bold uppercase">DESTINO</span>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{viewingTransfer.destino_nombre}</div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Detalle de Mercancía:</div>
                <div className="border border-border rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 text-[10px]">
                        <TableHead>SKU</TableHead>
                        <TableHead>Descripción</TableHead>
                        <TableHead className="text-right">Enviado</TableHead>
                        {viewingTransfer.items.some((i) => typeof i.receivedQty === 'number') && (
                          <TableHead className="text-right">Recibido</TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {viewingTransfer.items.map(it => {
                        const hasRec = typeof it.receivedQty === 'number';
                        const hasShortage = hasRec && it.receivedQty! < it.quantity;
                        return (
                          <TableRow key={it.sku} className="text-xs">
                            <TableCell className="font-mono text-[10px] text-muted-foreground">{it.sku}</TableCell>
                            <TableCell className="font-medium">
                              {it.name}
                              {typeof it.requestedQty === 'number' && it.requestedQty !== it.quantity && (
                                <span className="ml-1.5 text-[10px] text-amber-600 dark:text-amber-400">
                                  (Solicitado: {it.requestedQty})
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right font-mono font-bold">{it.quantity}</TableCell>
                            {viewingTransfer.items.some((i) => typeof i.receivedQty === 'number') && (
                              <TableCell className={`text-right font-mono font-bold ${hasShortage ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                {hasRec ? it.receivedQty : '—'}
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-muted/30 border border-border text-[11px] space-y-1 text-muted-foreground">
                <div><strong className="text-foreground">Solicitado por:</strong> {viewingTransfer.solicitado_por}</div>
                {viewingTransfer.despachado_por && (
                  <div>
                    <strong className="text-foreground">Despachado por:</strong> {viewingTransfer.despachado_por} (Chofer: {viewingTransfer.transportista || 'N/A'}{viewingTransfer.vehiculo_placa ? ` · Placa: ${viewingTransfer.vehiculo_placa}` : ''})
                  </div>
                )}
                {viewingTransfer.recibido_por && (
                  <div><strong className="text-foreground">Recibido por:</strong> {viewingTransfer.recibido_por}</div>
                )}
                {viewingTransfer.observaciones && (
                  <div className="pt-1 border-t border-border/60"><strong className="text-foreground">Observaciones:</strong> {viewingTransfer.observaciones}</div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setViewingTransfer(null)}
                  className="h-9 text-xs rounded-xl"
                >
                  Cerrar
                </Button>
                {showOptionalFiscalDte04 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleEmitFiscalRemissionDte04(viewingTransfer)}
                    disabled={printingGuideId === viewingTransfer.id}
                    className="h-9 px-3.5 text-xs font-bold border-indigo-500/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 rounded-xl gap-1.5"
                    title="Opcional: solo si la mercadería sale a carretera hacia otra sucursal"
                  >
                    {printingGuideId === viewingTransfer.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    DTE-04 (Opcional Carretera)
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={() => handlePrintTransferGuide(viewingTransfer)}
                  disabled={printingGuideId === viewingTransfer.id}
                  className="h-9 px-4 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl gap-1.5"
                >
                  {printingGuideId === viewingTransfer.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Printer className="h-3.5 w-3.5" />
                  )}
                  Imprimir Comprobante Interno
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

    </div>
  );
}
