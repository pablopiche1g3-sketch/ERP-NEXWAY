'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { DEMO_INVENTORY, forceSeedDemoData, seedDemoDataIfEmpty } from '@/services/demoDataSeeder';
import { RealDataImporterModal } from '@/components/RealDataImporterModal';
import { 
  Truck,
  Package, 
  Plus, 
  ArrowLeft, 
  Search, 
  Trash2,
  Warehouse,
  History,
  ArrowDownCircle,
  Settings2,
  Loader2,
  Zap,
  Tag,
  FileJson,
  ArrowRightLeft,
  CheckCircle2,
  Link2,
  Info,
  Hash,
  ArrowRight,
  Upload,
  FileSpreadsheet,
  ClipboardList,
  Save,
  MapPin,
  Lock,
  ShieldCheck
} from 'lucide-react';
import { useUser } from '@/supabase/use-user';
import { verifySecurityPin } from '@/lib/credit-authorization';

function BarcodePreview({ sku }: { sku: string }) {
  if (!sku) return null;
  const code = sku.toUpperCase();
  const bars = Array.from(code).flatMap((char) => {
    const val = char.charCodeAt(0);
    return [
      (val % 3) + 1,
      ((val >> 1) % 2) === 0 ? 0 : 1,
      ((val >> 2) % 3) + 1,
      0
    ];
  });

  return (
    <div className="bg-muted/40 p-4 rounded-2xl border shadow-inner flex flex-col items-center gap-2 mt-4 animate-in fade-in slide-in-from-top-2 border-slate-200 dark:border-slate-800">
      <div className="flex h-12 items-end justify-center gap-[1.5px] w-full px-4 bg-white p-2 rounded-lg">
        {bars.map((bar, idx) => (
          bar === 0 ? (
            <div key={idx} className="w-[1.5px] h-full bg-transparent" />
          ) : (
            <div 
              key={idx} 
              className="h-full bg-slate-900" 
              style={{ width: `${bar * 1.5}px` }} 
            />
          )
        ))}
      </div>
      <span className="font-mono text-[10px] font-black tracking-[4px] text-slate-700 dark:text-muted-foreground">{code}</span>
    </div>
  );
}
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useModuleConfig } from '@/supabase/use-module-config';
import { loadLinkableSupplySkus, saveLinkableSupplySkus } from '@/lib/product-fraction-rules';
import { useToast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { useRouter } from 'next/navigation';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { supabase } from '@/supabase/client';
import PricingWizard4Steps from './PricingWizard4Steps';
import { EntityThreadButton } from '@/components/EntityThreadButton';

interface SupplierItem {
  code: string;
  name: string;
  mappedInternalSku?: string;
}

interface InventoryTabProps {
  canViewCostsAndPrices?: boolean;
  canApproveAdjustments?: boolean;
}

export default function InventoryTab({
  canViewCostsAndPrices = true,
  canApproveAdjustments = true,
}: InventoryTabProps = {}) {
  const { isAdmin, user, assignedWarehouseId } = useUser();
  const restrictedWarehouseId = !isAdmin && assignedWarehouseId ? assignedWarehouseId : null;
  const effectiveCanSeeCosts = isAdmin || canViewCostsAndPrices;
  const effectiveCanApproveAdjustments = isAdmin || canApproveAdjustments;
  const isBlindCountMode = !effectiveCanApproveAdjustments;
  const [supervisorPinInput, setSupervisorPinInput] = useState('');
  const [showTomaPinDialog, setShowTomaPinDialog] = useState(false);

  const { config } = useModuleConfig();
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [companySearchTerm, setCompanySearchTerm] = useState('');
  const [selectedWarehouse, setSelectedWarehouse] = useState('Todas');
  const [maestroSubTab, setMaestroSubTab] = useState<'catalogo' | 'empresas'>('catalogo');
  
  const [activeTab, setActiveTab] = useState('existencias');

  const tabsList = useMemo(() => [
    { id: 'existencias', key: 'inventory_existencia' },
    { id: 'catalogo', key: 'inventory_maestro' },
    { id: 'auditoria', key: 'inventory_toma_fisica' },
  ], []);

  const [kardexItems, setKardexItems] = useState<any[]>([]);
  const [loadingKardex, setLoadingKardex] = useState(false);

  useEffect(() => {
    const fetchKardex = async () => {
      if (!searchTerm.trim()) {
        setKardexItems([]);
        return;
      }
      setLoadingKardex(true);
      const { data } = await supabase
        .from('inventario_kardex')
        .select('*')
        .ilike('sku', `%${searchTerm}%`)
        .order('created_at', { ascending: false })
        .limit(100);
      setKardexItems(data || []);
      setLoadingKardex(false);
    };
    
    const delayDebounceFn = setTimeout(() => {
      fetchKardex();
    }, 500);

    return () => clearTimeout(delayDebounceFn);
  }, [searchTerm]);

  useEffect(() => {
    if (!config) return;
    const currentTabObj = tabsList.find(t => t.id === activeTab);
    if (currentTabObj && config[currentTabObj.key] === false) {
      const firstEnabled = tabsList.find(t => config[t.key] !== false);
      if (firstEnabled) {
        setActiveTab(firstEnabled.id);
      }
    }
  }, [config, activeTab, tabsList]);

  // Pricing edit states
  const [pricingUiMode, setPricingUiMode] = useState<'wizard' | 'classic'>('wizard');
  const [selectedPriceProduct, setSelectedPriceProduct] = useState<any | null>(null);
  const [productNameValue, setProductNameValue] = useState<string>('');
  const [priceValue, setPriceValue] = useState<string>('');
  const [selectedPriceCategory, setSelectedPriceCategory] = useState<string>('General');
  const [selectedPriceSupplierSku, setSelectedPriceSupplierSku] = useState<string>('');
  const [savingPrice, setSavingPrice] = useState(false);

  // Advanced Product Edit States
  const [productBrand, setProductBrand] = useState<string>('');
  const [productType, setProductType] = useState<string>('Terminado');
  const [productUnit, setProductUnit] = useState<string>('Unidad');
  const [productLocation, setProductLocation] = useState<string>('');
  const [minStock, setMinStock] = useState<string>('0');
  const [maxStock, setMaxStock] = useState<string>('0');
  const [reorderPoint, setReorderPoint] = useState<string>('0');
  const [productCost, setProductCost] = useState<string>('0');
  const [defaultSupplierId, setDefaultSupplierId] = useState<string>('');
  const [defaultSupplierName, setDefaultSupplierName] = useState<string>('');
  const [isActive, setIsActive] = useState<boolean>(true);
  const [isService, setIsService] = useState<boolean>(false);
  const [isExempt, setIsExempt] = useState<boolean>(false);
  const [isLinkableSupply, setIsLinkableSupply] = useState<boolean>(false);
  const [linkableSupplySkus, setLinkableSupplySkus] = useState<string[]>([]);

  useEffect(() => {
    loadLinkableSupplySkus().then(setLinkableSupplySkus).catch(() => {});
  }, []);
  const [suppliersList, setSuppliersList] = useState<any[]>([]);

  const handleSelectPriceProduct = async (sku: string) => {
    const prod = inventory.find(p => p.sku === sku);
    if (!prod) return;
    setSelectedPriceProduct(prod);
    setProductNameValue(prod.name || '');
    setPriceValue(prod.price?.toString() || '0');
    setSelectedPriceCategory(prod.category || 'General');
    
    setProductBrand(prod.brand || '');
    setProductType(prod.product_type || 'Terminado');
    setProductUnit(prod.unit || 'Unidad');
    setProductLocation(prod.location || '');
    setMinStock(prod.min_stock?.toString() || '0');
    setMaxStock(prod.max_stock?.toString() || '0');
    setReorderPoint(prod.reorder_point?.toString() || '0');
    setProductCost(prod.cost?.toString() || '0');
    setDefaultSupplierId(prod.default_supplier_id || '');
    setDefaultSupplierName(prod.default_supplier_name || '');
    setIsActive(prod.is_active ?? true);
    setIsService(prod.is_service ?? false);
    setIsExempt(prod.is_exempt ?? false);
    setIsLinkableSupply(linkableSupplySkus.includes(prod.sku));

    // Cargar vinculación de proveedor si existe
    const { data: mapping } = await supabase
      .from('supplier_mappings')
      .select('supplier_code')
      .eq('internal_sku', sku)
      .maybeSingle();
    
    setSelectedPriceSupplierSku(mapping?.supplier_code || '');
  };

  const handleSavePrice = async () => {
    if (!selectedPriceProduct) return;
    setSavingPrice(true);
    try {
      const parsedPriceNum = parseFloat(priceValue);
      const safePrice = Number.isFinite(parsedPriceNum) ? parsedPriceNum : 0;
      const parsedCostNum = parseFloat(productCost) || 0;

      // 1. Actualizar campos en public.inventory (con respaldo automático si faltan columnas extendidas)
      const fullPayload: Record<string, any> = {
        name: productNameValue,
        price: safePrice,
        category: selectedPriceCategory,
        brand: productBrand,
        product_type: productType,
        unit: productUnit,
        location: productLocation,
        min_stock: parseFloat(minStock) || 0,
        max_stock: parseFloat(maxStock) || 0,
        reorder_point: parseFloat(reorderPoint) || 0,
        cost: parsedCostNum,
        default_supplier_id: defaultSupplierId || null,
        default_supplier_name: defaultSupplierName || null,
        is_active: isActive,
        is_service: isService,
        is_exempt: isExempt
      };

      let { error: invErr } = await supabase
        .from('inventory')
        .update(fullPayload)
        .eq('sku', selectedPriceProduct.sku);

      if (invErr) {
        // Reintento 1: campos esenciales + unidad y costo
        const retryCore = await supabase
          .from('inventory')
          .update({
            name: productNameValue,
            price: safePrice,
            category: selectedPriceCategory,
            unit: productUnit,
            cost: parsedCostNum,
          })
          .eq('sku', selectedPriceProduct.sku);
        invErr = retryCore.error;
      }

      if (invErr) {
        // Reintento 2: mínimo garantizado (nombre, precio, categoría)
        const retryMinimal = await supabase
          .from('inventory')
          .update({
            name: productNameValue,
            price: safePrice,
            category: selectedPriceCategory,
          })
          .eq('sku', selectedPriceProduct.sku);
        invErr = retryMinimal.error;
      }

      if (invErr) throw invErr;

      // Actualizar estado local inmediatamente para reflejar el nuevo PVP sin esperar recarga
      setInventory((prev: any[]) =>
        prev.map((item) =>
          item.sku === selectedPriceProduct.sku
            ? {
                ...item,
                name: productNameValue,
                price: safePrice,
                category: selectedPriceCategory,
                unit: productUnit,
                cost: parsedCostNum,
                brand: productBrand,
              }
            : item
        )
      );

      // 1.1 Sincronizar costo en product_costs_registry (para BMS y Kardex Valorizado)
      if (parsedCostNum > 0) {
        try {
          const { data: cfg } = await supabase
            .from('system_config')
            .select('value')
            .eq('key', 'product_costs_registry')
            .maybeSingle();
          const reg = cfg?.value && typeof cfg.value === 'object' ? { ...(cfg.value as any) } : {};
          reg[String(selectedPriceProduct.sku).trim().toUpperCase()] = {
            cost: parsedCostNum,
            updated_at: new Date().toISOString(),
            supplier: defaultSupplierName || undefined,
          };
          await supabase
            .from('system_config')
            .upsert({ key: 'product_costs_registry', value: reg }, { onConflict: 'key' });
        } catch {}
      }

      // 2. Registrar/actualizar SKU del proveedor en public.supplier_mappings si no está en blanco
      if (selectedPriceSupplierSku.trim()) {
        try {
          await supabase
            .from('supplier_mappings')
            .upsert({
              supplier_code: selectedPriceSupplierSku.trim().toUpperCase(),
              internal_sku: selectedPriceProduct.sku,
              updated_at: new Date().toISOString()
            }, {
              onConflict: 'supplier_code'
            });
        } catch {}
      }

      // 2.5 Persistir bandera "Vincular como Insumo / Envase" en linkable_supply_skus
      try {
        const nextLinkable = isLinkableSupply
          ? Array.from(new Set([...linkableSupplySkus, selectedPriceProduct.sku]))
          : linkableSupplySkus.filter((s) => s !== selectedPriceProduct.sku);
        await saveLinkableSupplySkus(nextLinkable);
        setLinkableSupplySkus(nextLinkable);
      } catch {}

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('nexway:inventory-updated'));
      }

      toast({ 
        title: "Cambios Guardados", 
        description: `Se actualizó ${selectedPriceProduct.sku} con PVP $${safePrice.toFixed(2)}.` 
      });
      setSelectedPriceProduct(null);
      setPriceValue('');
      setSelectedPriceSupplierSku('');
      setDefaultSupplierId('');
      setDefaultSupplierName('');
      await loadSupabaseData();
    } catch (err: any) {
      console.error(err);
      toast({ 
        variant: "destructive", 
        title: "Error al actualizar", 
        description: err.message || "No se pudieron registrar las modificaciones del producto." 
      });
    } finally {
      setSavingPrice(false);
    }
  };

  // Vinculación States
  const [supplierItems, setSupplierItems] = useState<SupplierItem[]>([]);
  const [mappings, setMappings] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- CARGA MASIVA STATES (NUEVO) ---
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [bulkValidProducts, setBulkValidProducts] = useState<any[]>([]);
  const [bulkInvalidRows, setBulkInvalidRows] = useState<any[]>([]);
  const [bulkProgressPercent, setBulkProgressPercent] = useState(0);
  const [bulkProgressText, setBulkProgressText] = useState('');
  const [isSendingBulk, setIsSendingBulk] = useState(false);
  const bulkFileInputRef = useRef<HTMLInputElement>(null);

  const [productForm, setProductForm] = useState({
    sku: '',
    name: '',
    category: 'General',
    cost: '0',
    margin: '0',
    price: '0'
  });

  // BMS Lógica
  const handleBmsChange = (field: string, value: string) => {
    let newForm = { ...productForm, [field]: value } as any;
    const cost = parseFloat(newForm.cost) || 0;
    
    if (field === 'cost' || field === 'margin') {
      const margin = parseFloat(newForm.margin) || 0;
      newForm.price = (cost * (1 + margin / 100)).toFixed(2);
    } else if (field === 'price') {
      const price = parseFloat(value) || 0;
      if (cost > 0) {
        newForm.margin = (((price / cost) - 1) * 100).toFixed(2);
      }
    }
    setProductForm(newForm);
  };

  // Estado para el Mapeo de Códigos de Empresas
  const [companyForm, setCompanyForm] = useState({
    masterSku: '',
    companyName: '',
    companySku: ''
  });

  // Estado para Vincular Producto a Bodega
  const [linkForm, setLinkForm] = useState({
    warehouseName: '',
    productSku: '',
    initialStock: '0'
  });

  // Estado para filtrar productos de Bodega en la pestaña Bodegas
  const [selectedWhView, setSelectedWhView] = useState('Todas');

  const [quickEntry, setQuickEntry] = useState({
    sku: '',
    quantity: '' as string | number
  });

  const [transitPurchases, setTransitPurchases] = useState<any[]>([]);

  const [warehouseName, setWarehouseName] = useState('');
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null);
  const [branches, setBranches] = useState<any[]>([]);
  const [warehouseBranchId, setWarehouseBranchId] = useState<string>('');

  useEffect(() => {
    const handleBranchChanged = () => {
      if (typeof window !== 'undefined') {
        setActiveBranchId(localStorage.getItem('active_branch_id'));
      }
    };
    handleBranchChanged();
    window.addEventListener('branchChanged', handleBranchChanged);
    return () => window.removeEventListener('branchChanged', handleBranchChanged);
  }, []);

  // Estados para datos cargados desde Supabase
  const [inventory, setInventory] = useState<any[]>([]);

  // ================================================================
  // ESTADOS: TOMA FÍSICA (Hoja de Cálculo Reactiva)
  // ================================================================
  interface TomaFisicaRow {
    id: string;
    sku: string;
    name: string;
    location?: string;
    sistemaStock: number;
    conteoReal: number | string;
    diferencia: number;
  }
  const [tomaFisicaGrid, setTomaFisicaGrid] = useState<TomaFisicaRow[]>([]);
  const [loadingTomaFisica, setLoadingTomaFisica] = useState(false);
  const [tomaFisicaSaving, setTomaFisicaSaving] = useState(false);
  const [tomaFisicaSearch, setTomaFisicaSearch] = useState('');
  const [tomaFisicaWarehouseId, setTomaFisicaWarehouseId] = useState<string>('ALL');
  const [tomaFisicaFechaCorte, setTomaFisicaFechaCorte] = useState(() => {
    return new Date().toISOString().split('T')[0];
  });

  const [catalogSearchTerm, setCatalogSearchTerm] = useState('');

  const filteredSystemInventory = useMemo(() => {
    const s = catalogSearchTerm.toLowerCase().trim();
    if (!s) return [];
    return (inventory || []).filter(item => {
      return (
        item.sku.toLowerCase().includes(s) ||
        item.name.toLowerCase().includes(s)
      );
    });
  }, [inventory, catalogSearchTerm]);

  const handleClearAllInventoryProducts = async () => {
    if (!isAdmin) {
      toast({
        variant: 'destructive',
        title: 'Acceso Restringido',
        description: 'Solo un Administrador con PIN Interno puede vaciar el catálogo maestro.',
      });
      return;
    }
    if (!confirm("⚠️ ADVERTENCIA: ¿Estás absolutamente seguro de eliminar TODOS los códigos del catálogo? Esta acción es irreversible y borrará el inventario completo.")) {
      return;
    }
    const enteredPin = prompt("🔐 Ingrese su PIN Interno de Seguridad (Administrador) para autorizar el borrado total del catálogo:");
    if (!enteredPin || enteredPin.trim().length < 4) {
      toast({ variant: "destructive", title: "Acción Cancelada", description: "Debe ingresar un PIN Interno válido." });
      return;
    }
    const pinCheck = await verifySecurityPin(enteredPin.trim(), user?.email);
    if (!pinCheck.valid) {
      toast({ variant: "destructive", title: "PIN Incorrecto", description: "El PIN Interno no es válido. Catálogo protegido." });
      return;
    }

    try {
      const { error } = await supabase.from('inventory').delete().neq('sku', '');
      if (error) throw error;
      toast({ title: "Catálogo Limpiado", description: `Autorizado por ${pinCheck.authorizedByName}. Se eliminaron los códigos del catálogo.` });
      await loadSupabaseData();
    } catch (err: any) {
      console.error(err);
      toast({ variant: "destructive", title: "Error al limpiar catálogo", description: err.message || "No se pudo limpiar el catálogo." });
    }
  };
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [savedMappings, setSavedMappings] = useState<any[]>([]);
  const [companyMappings, setCompanyMappings] = useState<any[]>([]);
  const [loadingInv, setLoadingInv] = useState(true);
  const [loadingCompMappings, setLoadingCompMappings] = useState(true);
  const [isRealDataModalOpen, setIsRealDataModalOpen] = useState(false);

  // Estados para la pestaña de Vinculación de Proveedor
  const [mappingInternalSku, setMappingInternalSku] = useState('');
  const [mappingSupplierCode, setMappingSupplierCode] = useState('');
  const [isSavingMapping, setIsSavingMapping] = useState(false);

  // Función para cargar los datos reactivamente desde Supabase
  const loadSupabaseData = async () => {
    try {
      setLoadingInv(true);
      setLoadingCompMappings(true);

      // 1. Obtener bodegas
      const { data: whData, error: whErr } = await supabase
        .from('warehouses')
        .select('*')
        .order('name');
      
      if (whErr) throw whErr;
      const whList = whData || [];
      setWarehouses(whList);

      // Obtener sucursales
      const { data: branchesData } = await supabase
        .from('branches')
        .select('*')
        .order('name');
      setBranches(branchesData || []);

      // Obtener proveedores
      const { data: supData } = await supabase
        .from('suppliers')
        .select('*')
        .order('name');
      setSuppliersList(supData || []);

      // Helper function to bypass Supabase 1000-row limit with JWT error handling
      const fetchAllRows = async (table: string, orderByCol?: string) => {
        let allData: any[] = [];
        let start = 0;
        const limit = 1000;
        while (true) {
          let query = supabase.from(table).select('*').range(start, start + limit - 1);
          if (orderByCol) query = query.order(orderByCol);
          
          let { data, error } = await query;
          if (error && error.message?.includes('JWT expired')) {
            await supabase.auth.signOut();
            const retry = await supabase.from(table).select('*').range(start, start + limit - 1);
            data = retry.data;
            error = retry.error;
          }
          if (error) {
            console.warn(`InventoryTab fetchAllRows error on ${table}:`, error.message);
            break;
          }
          if (data && data.length > 0) {
            allData = [...allData, ...data];
          }
          if (!data || data.length < limit) break;
          start += limit;
        }
        return allData;
      };

      // 2. Obtener productos maestro
      let invList = await fetchAllRows('inventory', 'sku');

      // Si no hay acceso a la nube de pruebas o el inventario está vacío, usar datos demo locales
      if (!invList || invList.length === 0) {
        const localInvStr = localStorage.getItem('nexway_inventory');
        if (localInvStr) {
          try { invList = JSON.parse(localInvStr); } catch (e) {}
        }
        if (!invList || invList.length === 0) {
          invList = DEMO_INVENTORY;
          localStorage.setItem('nexway_inventory', JSON.stringify(DEMO_INVENTORY));
        }
      }

      // 3. Obtener existencias por bodega + último costo de compras (para sincronizar Precios y BMS)
      const [stockList, purchCostRes, costCfgRes] = await Promise.all([
        fetchAllRows('inventory_stock'),
        supabase
          .from('purchase_items')
          .select('sku, cost, quantity, subtotal, id')
          .order('id', { ascending: false })
          .limit(3000),
        supabase
          .from('system_config')
          .select('value')
          .eq('key', 'product_costs_registry')
          .maybeSingle(),
      ]);

      const lastPurchaseCostBySku: Record<string, number> = {};
      if (costCfgRes?.data?.value && typeof costCfgRes.data.value === 'object') {
        Object.entries(costCfgRes.data.value as Record<string, any>).forEach(([k, v]) => {
          const c = Number(v?.cost ?? v ?? 0);
          if (c > 0) lastPurchaseCostBySku[k.trim().toUpperCase()] = c;
        });
      }
      (purchCostRes?.data || []).forEach((pi: any) => {
        const key = String(pi.sku || '').trim().toUpperCase();
        if (!key || lastPurchaseCostBySku[key] !== undefined) return;
        const qty = Number(pi.quantity || 0);
        const unitCost = Number(pi.cost || 0) || (qty > 0 ? Number(pi.subtotal || 0) / qty : 0);
        if (unitCost > 0) lastPurchaseCostBySku[key] = Number(unitCost.toFixed(4));
      });

      // Mapear existencias al formato que espera el componente
      const whMap: Record<string, string> = {};
      whList.forEach(w => {
        whMap[w.id] = w.name;
      });

      const mappedInventory = invList.map(item => {
        const itemStocks = stockList.filter(s => s.sku === item.sku);
        const bodegasMap: Record<string, number> = {};
        
        itemStocks.forEach(s => {
          const whName = whMap[s.warehouse_id];
          if (whName) {
            bodegasMap[whName] = parseFloat(s.quantity) || 0;
          }
        });

        // Sumar total consolidado
        const totalQty = Object.values(bodegasMap).reduce((sum, val) => sum + val, 0);
        const skuUpper = String(item.sku || '').trim().toUpperCase();
        const dbCost = parseFloat(item.cost) || 0;
        const latestPurchaseCost = lastPurchaseCostBySku[skuUpper] || 0;
        const resolvedCost = dbCost > 0 ? dbCost : latestPurchaseCost;

        return {
          ...item,
          id: item.sku, // Mantenemos compatibilidad con el resto del código
          sku: item.sku,
          name: item.name,
          category: item.category,
          price: parseFloat(item.price) || 0,
          cost: resolvedCost,
          lastPurchaseCost: latestPurchaseCost,
          quantity: totalQty,
          bodegas: bodegasMap,
          createdAt: item.created_at,
          default_warehouse_id: item.default_warehouse_id
        };
      });

      setInventory(mappedInventory);

      // 4. Obtener vinculaciones de proveedores
      const { data: supMapData, error: supMapErr } = await supabase
        .from('supplier_mappings')
        .select('*');
      
      if (!supMapErr) {
        const mappingsList = supMapData || [];
        setSavedMappings(mappingsList.map(m => ({
          id: m.supplier_code,
          supplierCode: m.supplier_code,
          internalSku: m.internal_sku,
          updatedAt: m.updated_at
        })));
      }

      // 5. Obtener vinculaciones de empresas
      const { data: compMapData, error: compMapErr } = await supabase
        .from('company_mappings')
        .select('*');
      
      if (!compMapErr) {
        setCompanyMappings((compMapData || []).map(m => ({
          id: m.id,
          masterSku: m.master_sku,
          productName: m.product_name,
          companyName: m.company_name,
          companySku: m.company_sku,
          createdAt: m.created_at
        })));
      }

    } catch (err: any) {
      console.error('Error al cargar datos desde Supabase:', err);
      if (!err?.message?.includes('JWT expired')) {
        toast({
          variant: 'destructive',
          title: 'Error de Conexión',
          description: 'No se pudieron cargar los datos desde la nube de Supabase.'
        });
      }
    } finally {
      // 5. Obtener compras en tránsito (BMS)
      const { data: transitData, error: transitErr } = await supabase
        .from('purchases')
        .select('*, purchase_items(*)')
        .eq('status', 'PRE-PAGADO_EN_TRANSITO');
      
      if (!transitErr && transitData) {
        setTransitPurchases(transitData);
      }
      
      setLoadingInv(false);
      setLoadingCompMappings(false);
    }
  };

  const handleLoadDemoData = () => {
    forceSeedDemoData();
    toast({
      title: "¡Datos Demo Cargados! ⚡",
      description: "Se han cargado productos, bodegas, clientes y usuarios de prueba."
    });
    loadSupabaseData();
  };

  // Cargar datos en el montaje
  useEffect(() => {
    seedDemoDataIfEmpty();
    loadSupabaseData();
  }, []);

  // ================================================================
  // FUNCIONES: VINCULACIÓN DE PROVEEDOR (NUEVO)
  // ================================================================
  const handleLinkSupplierSku = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mappingInternalSku || !mappingSupplierCode.trim()) {
      toast({
        variant: "destructive",
        title: "Campos vacíos",
        description: "Debe seleccionar un producto interno e ingresar el código del proveedor."
      });
      return;
    }
    
    setIsSavingMapping(true);
    try {
      const { error } = await supabase
        .from('supplier_mappings')
        .upsert({
          supplier_code: mappingSupplierCode.trim().toUpperCase(),
          internal_sku: mappingInternalSku,
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'supplier_code'
        });

      if (error) throw error;

      toast({
        title: "Vinculación Exitosa 🎉",
        description: `Se vinculó el código "${mappingSupplierCode.toUpperCase()}" con el SKU interno "${mappingInternalSku}".`
      });

      setMappingSupplierCode('');
      setMappingInternalSku('');
      await loadSupabaseData();
    } catch (err: any) {
      console.error(err);
      toast({
        variant: "destructive",
        title: "Error al vincular",
        description: err.message || "No se pudo guardar la vinculación."
      });
    } finally {
      setIsSavingMapping(false);
    }
  };

  const handleDeleteSupplierMapping = async (supplierCode: string) => {
    if (!confirm(`¿Eliminar la vinculación del código de proveedor "${supplierCode}"?`)) return;
    try {
      const { error } = await supabase
        .from('supplier_mappings')
        .delete()
        .eq('supplier_code', supplierCode);

      if (error) throw error;
      toast({ title: "Vinculación eliminada" });
      await loadSupabaseData();
    } catch (err: any) {
      console.error(err);
      toast({ variant: "destructive", title: "Error", description: err.message });
    }
  };

  // ================================================================
  // FUNCIONES: TOMA FÍSICA
  // ================================================================

  // Sincronizar bodega por defecto en Toma Física según usuario asignado o bodegas disponibles
  useEffect(() => {
    if (restrictedWarehouseId) {
      setTomaFisicaWarehouseId(restrictedWarehouseId);
    } else if (tomaFisicaWarehouseId === 'ALL' && warehouses && warehouses.length > 0 && selectedWarehouse !== 'Todas') {
      const match = warehouses.find((w: any) => w.name === selectedWarehouse);
      if (match?.id) setTomaFisicaWarehouseId(match.id);
    }
  }, [restrictedWarehouseId, warehouses, selectedWarehouse]);

  /** Carga el catálogo + stock de la bodega seleccionada (o asignada al usuario) */
  const fetchTomaFisicaItems = async (overrideWhId?: string) => {
    setLoadingTomaFisica(true);
    try {
      const effectiveWhId = restrictedWarehouseId || overrideWhId || tomaFisicaWarehouseId || 'ALL';

      // Traer catálogo maestro (con ubicación en estante si existe)
      const { data: invItems, error: invErr } = await supabase
        .from('inventory')
        .select('sku, name, location')
        .order('sku');
      if (invErr) throw invErr;

      // Traer existencias filtradas por la bodega correspondiente al usuario o seleccionada
      let stockQuery = supabase
        .from('inventory_stock')
        .select('sku, quantity, warehouse_id');
      if (effectiveWhId && effectiveWhId !== 'ALL') {
        stockQuery = stockQuery.eq('warehouse_id', effectiveWhId);
      }
      const { data: stockItems } = await stockQuery;

      const stockMap: Record<string, number> = {};
      const skuSetInWh = new Set<string>();
      (stockItems || []).forEach((s: any) => {
        const qty = parseFloat(s.quantity) || 0;
        stockMap[s.sku] = (stockMap[s.sku] || 0) + qty;
        if (qty > 0) skuSetInWh.add(s.sku);
      });

      const baseItems =
        effectiveWhId && effectiveWhId !== 'ALL' && skuSetInWh.size > 0
          ? (invItems || []).filter((item: any) => skuSetInWh.has(item.sku))
          : invItems || [];

      const rows: TomaFisicaRow[] = baseItems.map((item: any) => {
        const sistemaStock = stockMap[item.sku] ?? 0;
        return {
          id: item.sku,
          sku: item.sku,
          name: item.name,
          location: item.location || '',
          sistemaStock,
          conteoReal: '',
          diferencia: 0,
        };
      });

      setTomaFisicaGrid(rows);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al cargar Toma Física',
        description: err.message || 'No se pudo cargar el catálogo de productos.',
      });
    } finally {
      setLoadingTomaFisica(false);
    }
  };

  /** Actualiza el conteo real de una fila y recalcula la diferencia en tiempo real */
  const handleConteoRealChange = (sku: string, valor: string) => {
    setTomaFisicaGrid(prev =>
      prev.map(row => {
        if (row.sku !== sku) return row;
        const conteoReal = valor === '' ? '' : parseFloat(valor) || 0;
        const diferencia = typeof conteoReal === 'number'
          ? conteoReal - row.sistemaStock
          : 0;
        return { ...row, conteoReal, diferencia };
      })
    );
  };

  /** Guarda la cuadrícula completa en la tabla modulos_personalizados de Supabase */
  const executeSaveTomaFisica = async (approvalMeta?: { status: 'APROBADO' | 'APROBADO_CON_PIN' | 'PENDIENTE_APROBACION'; authorizedBy?: string }) => {
    const rowsConConteo = tomaFisicaGrid.filter(r => r.conteoReal !== '');
    if (rowsConConteo.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin datos',
        description: 'Ingrese al menos un conteo antes de finalizar.',
      });
      return;
    }

    setTomaFisicaSaving(true);
    try {
      const effectiveWhId = restrictedWarehouseId || tomaFisicaWarehouseId || 'ALL';
      const effectiveWhName =
        effectiveWhId === 'ALL'
          ? 'Todas las Bodegas (Consolidado)'
          : warehouses?.find((w: any) => w.id === effectiveWhId)?.name || effectiveWhId;
      const approvalStatus = approvalMeta?.status || (isBlindCountMode ? 'PENDIENTE_APROBACION' : 'APROBADO');
      const payload = {
        nombre_modulo: 'toma_fisica',
        datos: {
          bodega_id: effectiveWhId,
          bodega_nombre: effectiveWhName,
          fecha_corte: tomaFisicaFechaCorte,
          total_items: tomaFisicaGrid.length,
          items_contados: rowsConConteo.length,
          modo_conteo: isBlindCountMode ? 'CONTEO_CIEGO_BODEGA' : 'SUPERVISOR',
          estado_aprobacion: approvalStatus,
          contado_por: user?.email || 'Bodega',
          aprobado_por: approvalMeta?.authorizedBy || (isBlindCountMode ? null : user?.email || 'Supervisor'),
          cuadricula: tomaFisicaGrid.map(r => ({
            sku: r.sku,
            nombre_producto: r.name,
            ubicacion: r.location || '',
            stock_sistema: r.sistemaStock,
            conteo_real: r.conteoReal === '' ? null : Number(r.conteoReal),
            diferencia: r.diferencia,
          })),
        },
        producto_id: null,
      };

      const { error } = await supabase
        .from('modulos_personalizados')
        .insert(payload);

      if (error) throw error;

      setShowTomaPinDialog(false);
      setSupervisorPinInput('');
      toast({
        title: approvalStatus === 'PENDIENTE_APROBACION'
          ? '📋 Conteo Ciego Enviado a Revisión'
          : '✅ Toma Física Aprobada y Guardada',
        description: approvalStatus === 'PENDIENTE_APROBACION'
          ? `${rowsConConteo.length} ítems contados a ciegas. Quedaron pendientes de revisión por Administración.`
          : `${rowsConConteo.length} ítems registrados y autorizados${approvalMeta?.authorizedBy ? ` por ${approvalMeta.authorizedBy}` : ''}.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar',
        description: err.message || 'No se pudo guardar la toma física.',
      });
    } finally {
      setTomaFisicaSaving(false);
    }
  };

  const handleFinalizarConteo = async () => {
    const rowsConConteo = tomaFisicaGrid.filter(r => r.conteoReal !== '');
    if (rowsConConteo.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin datos',
        description: 'Ingrese al menos un conteo antes de finalizar.',
      });
      return;
    }
    if (isBlindCountMode) {
      setSupervisorPinInput('');
      setShowTomaPinDialog(true);
      return;
    }
    await executeSaveTomaFisica({ status: 'APROBADO', authorizedBy: user?.email || 'Supervisor' });
  };

  const handleApproveBlindCountWithPin = async () => {
    const pinCheck = await verifySecurityPin(supervisorPinInput.trim(), user?.email);
    if (!pinCheck.valid || pinCheck.source === 'user_pin') {
      toast({
        variant: 'destructive',
        title: 'PIN de Supervisor Requerido',
        description: 'Ingresa el PIN Interno de un Administrador o Encargado autorizado (o guarda como Pendiente de Revisión).',
      });
      return;
    }
    await executeSaveTomaFisica({
      status: 'APROBADO_CON_PIN',
      authorizedBy: `${pinCheck.authorizedByName} (${pinCheck.authorizedByEmail})`,
    });
  };

  // Cargar toma física cuando se activa la pestaña
  useEffect(() => {
    if (activeTab === 'toma-fisica') {
      fetchTomaFisicaItems();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Filtrado reactivo de filas en la hoja de cálculo
  const tomaFisicaFiltered = useMemo(() => {
    const s = tomaFisicaSearch.toLowerCase().trim();
    if (!s) return tomaFisicaGrid;
    return tomaFisicaGrid.filter(r =>
      r.sku.toLowerCase().includes(s) ||
      r.name.toLowerCase().includes(s)
    );
  }, [tomaFisicaGrid, tomaFisicaSearch]);

  // Estadísticas en tiempo real para el resumen
  const tomaFisicaStats = useMemo(() => {
    const contados = tomaFisicaGrid.filter(r => r.conteoReal !== '').length;
    const sobrantes = tomaFisicaGrid.filter(r => typeof r.conteoReal === 'number' && r.diferencia > 0).length;
    const faltantes = tomaFisicaGrid.filter(r => typeof r.conteoReal === 'number' && r.diferencia < 0).length;
    const exactos = tomaFisicaGrid.filter(r => typeof r.conteoReal === 'number' && r.diferencia === 0).length;
    return { contados, sobrantes, faltantes, exactos };
  }, [tomaFisicaGrid]);

  // Generar SKU Automático según categoría
  const generateAutoSku = () => {
    const prefixMap: Record<string, string> = {
      'General': 'GEN',
      'Ferretería': 'FER',
      'Fontanería': 'FON',
      'Electricidad': 'ELE',
      'Herramientas': 'HER',
      'Mantenimiento': 'MAN',
      'Automotriz': 'AUT',
      'Repuestos de Vehículos': 'REP',
      'Accesorios': 'ACC',
      'Lubricantes': 'LUB'
    };
    const prefix = prefixMap[productForm.category] || 'PROD';
    
    let maxSeq = 0;
    if (inventory) {
      inventory.forEach((item: any) => {
        if (item.sku && item.sku.startsWith(`${prefix}-`)) {
          const part = item.sku.split('-')[1];
          const num = parseInt(part, 10);
          if (!isNaN(num) && num > maxSeq) {
            maxSeq = num;
          }
        }
      });
    }
    
    const nextSeq = String(maxSeq + 1).padStart(4, '0');
    const newSku = `${prefix}-${nextSeq}`;
    
    setProductForm({
      ...productForm,
      sku: newSku
    });
    
    toast({
      title: "SKU Generado",
      description: `Código sugerido: ${newSku} para la categoría ${productForm.category}`
    });
  };

  // --- LÓGICA DE CARGA MASIVA ---
  const handleDownloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const plantillaData = [['SKU', 'Descripción'],['PROD-001', 'Laptop Gamer 15 pulgadas'],['PROD-002', 'Mouse inalámbrico ergonómico']];
    const ws = XLSX.utils.aoa_to_sheet(plantillaData);
    ws['!cols'] = [{wch:18},{wch:40}];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Productos');
    XLSX.writeFile(wb, 'plantilla_nexway_masiva.xlsx');
    toast({ title: "Plantilla descargada", description: "Revisa tu carpeta de descargas." });
  };

  const processBulkFile = async (file: File) => {
    setBulkFile(file);
    setBulkValidProducts([]);
    setBulkInvalidRows([]);
    setBulkProgressPercent(0);
    setBulkProgressText('');
    
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['xlsx', 'xls', 'csv', 'xlsm'].includes(extension || '')) {
      toast({ variant: "destructive", title: "Formato no soportado", description: "Use .xlsx, .xls o .csv" });
      return;
    }

    toast({ title: "Procesando archivo...", description: "Leyendo datos del Excel." });
    
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const XLSX = await import('xlsx');
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array', cellDates: false });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: "" }) as any[][];
        
        if (!rows || rows.length < 2) throw new Error("El archivo debe tener al menos una fila de encabezados y datos.");
        
        const headersRaw = rows[0].map(c => String(c).trim().toLowerCase());
        let skuCol = headersRaw.findIndex(h => h.includes('sku') || h.includes('codigo') || h.includes('código') || h.includes('referencia') || h.includes('ref'));
        let descCol = headersRaw.findIndex(h => h.includes('descripción') || h.includes('descripcion') || h.includes('nombre') || h.includes('detalle'));
        
        if (skuCol === -1) skuCol = 0;
        if (descCol === -1 && headersRaw.length >= 2 && skuCol !== 1) descCol = 1;

        const validTempMap = new Map();
        const invalidTemp: any[] = [];
        
        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.length === 0) continue;
          
          const skuRaw = row[skuCol] !== undefined ? String(row[skuCol]).trim() : '';
          if (skuRaw === "") {
            invalidTemp.push({ row: i+1, reason: "SKU vacío" });
            continue;
          }
          
          let descripcion = "Sin descripción";
          if (descCol !== -1 && row[descCol] !== undefined && row[descCol] !== null) {
            const d = String(row[descCol]).trim();
            if (d !== "") descripcion = d;
          }
          
          validTempMap.set(skuRaw.toUpperCase(), { sku: skuRaw.toUpperCase(), descripcion });
        }
        
        const validTemp = Array.from(validTempMap.values());
        setBulkValidProducts(validTemp);
        setBulkInvalidRows(invalidTemp);
        
        if (invalidTemp.length > 0) {
          toast({ variant: "destructive", title: "Filas omitidas", description: `Se omitieron ${invalidTemp.length} filas por SKU vacío o inválido.`});
        }
        toast({ title: "Carga exitosa", description: `${validTemp.length} productos listos para enviar.` });
        
      } catch (err: any) {
        toast({ variant: "destructive", title: "Error al leer", description: err.message });
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleBulkUploadSubmit = async () => {
    if (bulkValidProducts.length === 0) return;
    setIsSendingBulk(true);
    setBulkProgressPercent(0);
    
    const CHUNK_SIZE = 500;
    const totalChunks = Math.ceil(bulkValidProducts.length / CHUNK_SIZE);
    let successCount = 0;
    let errorCount = 0;
    
    for (let i = 0; i < totalChunks; i++) {
      const chunk = bulkValidProducts.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      const percent = Math.round(((i + 1) / totalChunks) * 100);
      setBulkProgressPercent(percent);
      setBulkProgressText(`Enviando lote ${i+1} de ${totalChunks}...`);
      
      const payload = chunk.map(p => ({
        sku: p.sku.toUpperCase(),
        name: p.descripcion,
        category: 'General',
        price: 0
      }));

      const { error } = await supabase.from('inventory').upsert(payload, { onConflict: 'sku' });
        
      if (error) {
        errorCount += chunk.length;
        console.error("Bulk upload error on chunk", i, error);
      } else {
        successCount += chunk.length;
      }
    }
    
    setIsSendingBulk(false);
    if (errorCount === 0) {
      toast({ title: "Éxito masivo", description: `${successCount} productos guardados en Supabase correctamente.` });
      setBulkValidProducts([]);
      setBulkInvalidRows([]);
      setBulkFile(null);
      if (bulkFileInputRef.current) bulkFileInputRef.current.value = '';
      await loadSupabaseData();
    } else {
      toast({ variant: "destructive", title: "Carga parcial", description: `${successCount} enviados, ${errorCount} con error.` });
    }
  };

  // Crear Producto Maestro
  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.sku || !productForm.name) {
      toast({ variant: "destructive", title: "Campos incompletos", description: "SKU y Nombre son obligatorios." });
      return;
    }

    setLoading(true);
    try {
      const existing = inventory.find(p => p.sku === productForm.sku.toUpperCase());
      if (existing) {
        toast({ variant: "destructive", title: "Error", description: "Este código SKU ya existe en el sistema." });
        setLoading(false);
        return;
      }

      const productPayload: any = {
        sku: productForm.sku.toUpperCase(),
        name: productForm.name,
        category: productForm.category,
        cost: parseFloat((productForm as any).cost) || 0,
        margin: parseFloat((productForm as any).margin) || 0,
        price: parseFloat((productForm as any).price) || 0
      };

      let { error } = await supabase
        .from('inventory')
        .insert(productPayload);

      if (error && (error.message?.includes('margin') || error.message?.includes('cost') || error.code === 'PGRST204')) {
        delete productPayload.margin;
        delete productPayload.cost;
        const retry = await supabase.from('inventory').insert(productPayload);
        error = retry.error;
      }

      if (error) throw error;

      toast({ title: "Código Autorizado", description: "El producto ha sido registrado en el maestro." });
      setProductForm({ sku: '', name: '', category: 'General', cost: '0', margin: '0', price: '0' } as any);
      await loadSupabaseData();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error al crear producto", description: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      const { error } = await supabase
        .from('inventory')
        .delete()
        .eq('sku', id);

      if (error) throw error;
      toast({ title: "Producto Eliminado" });
      await loadSupabaseData();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error al eliminar", description: e.message });
    }
  };

  // Crear Mapeo de Código Interno de Empresa Externa
  const handleCreateCompanyMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyForm.masterSku || !companyForm.companyName || !companyForm.companySku) {
      toast({ variant: "destructive", title: "Campos Incompletos", description: "Todos los campos son requeridos." });
      return;
    }

    setLoading(true);
    try {
      const selectedProduct = inventory?.find((p: any) => p.sku === companyForm.masterSku);
      const { error } = await supabase
        .from('company_mappings')
        .insert({
          master_sku: companyForm.masterSku,
          product_name: selectedProduct ? selectedProduct.name : 'Producto',
          company_name: companyForm.companyName,
          company_sku: companyForm.companySku.toUpperCase()
        });

      if (error) throw error;
      toast({ title: "Código de Empresa Asociado", description: "Se vinculó el código interno con éxito." });
      setCompanyForm({ masterSku: '', companyName: '', companySku: '' });
      await loadSupabaseData();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error", description: err.message || "No se pudo crear la vinculación." });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCompanyMapping = async (id: string) => {
    try {
      const { error } = await supabase
        .from('company_mappings')
        .delete()
        .eq('id', id);
      if (error) throw error;
      toast({ title: "Asociación Removida" });
      await loadSupabaseData();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error al eliminar la asociación", description: e.message });
    }
  };

  // Asignar y vincular un producto a una bodega con stock
  const handleLinkProductToWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkForm.warehouseName || !linkForm.productSku) {
      toast({ variant: "destructive", title: "Datos Incompletos", description: "Seleccione bodega y producto." });
      return;
    }

    setLoading(true);
    try {
      const product = inventory?.find((p: any) => p.sku === linkForm.productSku);
      if (!product) {
        toast({ variant: "destructive", title: "No encontrado", description: "El producto no existe." });
        setLoading(false);
        return;
      }

      const wh = warehouses.find(w => w.name === linkForm.warehouseName);
      if (!wh) {
        toast({ variant: "destructive", title: "No encontrado", description: "La bodega no existe." });
        setLoading(false);
        return;
      }
      if (restrictedWarehouseId && wh.id !== restrictedWarehouseId) {
        toast({
          variant: "destructive",
          title: "Bodega de Solo Consulta 🔒",
          description: "Solo puedes vincular o modificar existencias en tu bodega asignada.",
        });
        setLoading(false);
        return;
      }

      const newStock = parseFloat(linkForm.initialStock) || 0;

      const { error } = await supabase
        .from('inventory_stock')
        .upsert({
          sku: linkForm.productSku.toUpperCase(),
          warehouse_id: wh.id,
          quantity: newStock
        }, {
          onConflict: 'sku,warehouse_id'
        });

      if (error) throw error;

      toast({ 
        title: "Producto Vinculado a Bodega", 
        description: `Se asignó el SKU ${linkForm.productSku} a la bodega '${linkForm.warehouseName}' con stock inicial de ${newStock} un.` 
      });
      setLinkForm({ ...linkForm, productSku: '', initialStock: '0' });
      await loadSupabaseData();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error al vincular", description: e.message || "No se pudo actualizar el inventario." });
    } finally {
      setLoading(false);
    }
  };

  const handleUnlinkProductFromWarehouse = async (productId: string, whName: string) => {
    try {
      const wh = warehouses.find(w => w.name === whName);
      if (!wh) {
        toast({ variant: "destructive", title: "Error", description: "Bodega no encontrada." });
        return;
      }
      if (restrictedWarehouseId && wh.id !== restrictedWarehouseId) {
        toast({
          variant: "destructive",
          title: "Bodega de Solo Consulta 🔒",
          description: "Solo puedes modificar existencias en tu bodega asignada.",
        });
        return;
      }

      const { error } = await supabase
        .from('inventory_stock')
        .delete()
        .eq('sku', productId)
        .eq('warehouse_id', wh.id);

      if (error) throw error;

      toast({ title: "Asociación Removida", description: `Se desvinculó el producto de la bodega ${whName}.` });
      await loadSupabaseData();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error al desvincular", description: e.message });
    }
  };

  const handleQuickStockEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEntry.sku || !quickEntry.quantity) {
      toast({ variant: "destructive", title: "Datos Faltantes", description: "Debe ingresar SKU y Cantidad." });
      return;
    }

    const product = inventory?.find((p: any) => p.sku === quickEntry.sku.toUpperCase());
    if (!product) {
      toast({ variant: "destructive", title: "No Encontrado", description: "El SKU no existe en el maestro." });
      return;
    }

    const addedQty = parseFloat(String(quickEntry.quantity)) || 0;

    try {
      let targetWarehouseId = '';
      let targetWarehouseName = '';
      
      if (restrictedWarehouseId) {
        const myWhObj = warehouses.find(w => w.id === restrictedWarehouseId);
        targetWarehouseId = restrictedWarehouseId;
        targetWarehouseName = myWhObj ? myWhObj.name : 'Tu Bodega Asignada';
      } else if (product.default_warehouse_id) {
        targetWarehouseId = product.default_warehouse_id;
        const whObj = warehouses.find(w => w.id === targetWarehouseId);
        targetWarehouseName = whObj ? whObj.name : 'Desconocida';
        toast({ title: "BMS Enrutamiento", description: `Enrutado auto a: ${targetWarehouseName}` });
      } else if (selectedWarehouse !== 'Todas') {
        const wh = warehouses.find(w => w.name === selectedWarehouse);
        if (!wh) {
          toast({ variant: "destructive", title: "Error", description: "La bodega seleccionada no existe." });
          return;
        }
        targetWarehouseId = wh.id;
        targetWarehouseName = wh.name;
      } else {
        if (warehouses.length === 0) {
          toast({ variant: 'destructive', title: 'Error', description: 'Debe crear al menos una bodega primero.' });
          return;
        }
        targetWarehouseId = warehouses[0].id;
        targetWarehouseName = warehouses[0].name;
      }

      const currentQty = product.bodegas[targetWarehouseName] || 0;
      const newQty = currentQty + addedQty;

      const stockUpdates = [{
        action: 'UPSERT',
        sku: product.sku,
        warehouse_id: targetWarehouseId,
        quantity: newQty
      }];

      const kardexInserts = [{
        sku: product.sku,
        movement_type: 'INGRESO RÁPIDO',
        location: targetWarehouseName,
        document_ref: `INGRESO-MANUAL`,
        qty_in: addedQty,
        qty_out: 0,
        balance: newQty,
        unit_cost: product.price || 0
      }];

      try {
        const { error } = await supabase.rpc('process_inventory_transaction', {
          p_stock_updates: stockUpdates,
          p_kardex_inserts: kardexInserts
        });
        if (error) throw error;
      } catch (rpcFallbackErr) {
        console.warn('RPC process_inventory_transaction fallback execution (Ingreso Rápido):', rpcFallbackErr);
        for (const update of stockUpdates) {
          const { error: stErr } = await supabase.from('inventory_stock').upsert({
            sku: update.sku,
            warehouse_id: update.warehouse_id,
            quantity: update.quantity
          }, { onConflict: 'sku,warehouse_id' });
          if (stErr) throw stErr;
        }
        for (const kItem of kardexInserts) {
          await supabase.from('kardex').insert(kItem);
        }
      }
      
      console.log(`[NEXBOT EVENT] Recibidos ${quickEntry.quantity} de ${product.sku} en ${targetWarehouseName}`);

      toast({ title: "Stock Actualizado", description: `Se agregaron ${quickEntry.quantity} unidades.` });
      setQuickEntry({ sku: '', quantity: '' });
      await loadSupabaseData();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error al actualizar stock", description: err.message });
    }
  };

  const handleReceiveTransit = async (purchaseId: string, items: any[]) => {
    try {
      const { error: updErr } = await supabase
        .from('purchases')
        .update({ status: 'COMPLETADO' })
        .eq('id', purchaseId);
        
      if (updErr) throw updErr;
      
      for (const item of items) {
        const product = inventory?.find((p: any) => p.sku === item.product_sku);
        if (!product) continue;
        
        let targetWhId = product.default_warehouse_id || (warehouses[0]?.id);
        if (!targetWhId) continue;
        
        const { data: currentStock } = await supabase
          .from('inventory_stock')
          .select('quantity')
          .eq('sku', product.sku)
          .eq('warehouse_id', targetWhId)
          .single();
          
        const currentQty = currentStock ? parseFloat(currentStock.quantity) : 0;
        const stockUpdates = [{
          action: 'UPSERT',
          sku: product.sku,
          warehouse_id: targetWhId,
          quantity: currentQty + parseFloat(item.quantity)
        }];

        const kardexInserts = [{
          sku: product.sku,
          movement_type: 'INGRESO RÁPIDO',
          location: warehouses.find(w => w.id === targetWhId)?.name || 'N/A',
          document_ref: `COMPRA-${purchaseId.split('-')[0]}`,
          qty_in: parseFloat(item.quantity),
          qty_out: 0,
          balance: currentQty + parseFloat(item.quantity),
          unit_cost: item.price || product.price || 0
        }];

        try {
          const { error: trRpcErr } = await supabase.rpc('process_inventory_transaction', {
            p_stock_updates: stockUpdates,
            p_kardex_inserts: kardexInserts
          });
          if (trRpcErr) throw trRpcErr;
        } catch (rpcFallbackErr) {
          console.warn('RPC process_inventory_transaction fallback execution (Recepción Tránsito):', rpcFallbackErr);
          for (const update of stockUpdates) {
            const { error: stErr } = await supabase.from('inventory_stock').upsert({
              sku: update.sku,
              warehouse_id: update.warehouse_id,
              quantity: update.quantity
            }, { onConflict: 'sku,warehouse_id' });
            if (stErr) throw stErr;
          }
          for (const kItem of kardexInserts) {
            await supabase.from('kardex').insert(kItem);
          }
        }
          
        console.log(`[NEXBOT EVENT] Compra Pre-pagada Recibida: ${item.quantity} de ${product.sku}`);
      }
      
      toast({ title: "Recepción Completada", description: "La compra en tránsito ha ingresado al inventario." });
      await loadSupabaseData();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error", description: err.message });
    }
  };

  const handleCreateWarehouse = async () => {
    if (!warehouseName) return;
    try {
      const { error } = await supabase
        .from('warehouses')
        .insert({ 
          name: warehouseName,
          branch_id: warehouseBranchId || activeBranchId || null
        });

      if (error) throw error;
      toast({ title: "Bodega Configurada", description: "La bodega ya está disponible." });
      setWarehouseName('');
      setWarehouseBranchId('');
      await loadSupabaseData();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error al crear bodega", description: err.message });
    }
  };

  const handleDeleteWarehouse = async (id: string) => {
    try {
      const { error } = await supabase
        .from('warehouses')
        .delete()
        .eq('id', id);

      if (error) throw error;
      toast({ title: "Bodega Eliminada", description: "Se ha removido la bodega del sistema." });
      await loadSupabaseData();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error al eliminar bodega", description: err.message });
    }
  };

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        let items: SupplierItem[] = [];

        // Lógica DTE SV V3
        if (json.cuerpoDocumento && Array.isArray(json.cuerpoDocumento)) {
          items = json.cuerpoDocumento.map((item: any) => ({
            code: item.codigo || item.sku || 'S/C',
            name: item.descripcion || item.nombre || 'Sin descripción'
          }));
        } 
        else if (Array.isArray(json)) {
          items = json.map((item: any) => ({
            code: item.codigo || item.code || item.sku || 'S/C',
            name: item.descripcion || item.name || 'Sin descripción'
          }));
        } else {
          toast({ variant: "destructive", title: "Formato Inválido", description: "El JSON no tiene una estructura compatible con DTE V3." });
          return;
        }

        setSupplierItems(items);
        
        const initialMappings: Record<string, string> = {};
        items.forEach(item => {
          const existing = savedMappings?.find((m: any) => m.supplierCode === item.code);
          if (existing) {
            initialMappings[item.code] = existing.internalSku;
          }
        });
        setMappings(initialMappings);

        toast({ title: "DTE V3 Cargado", description: `Se encontraron ${items.length} productos del proveedor.` });
      } catch (error) {
        toast({ variant: "destructive", title: "Error al leer archivo" });
      }
    };
    reader.readAsText(file);
  };

  const saveMappings = async () => {
    setLoading(true);
    try {
      for (const [supCode, intSku] of Object.entries(mappings)) {
        const { error } = await supabase
          .from('supplier_mappings')
          .upsert({
            supplier_code: supCode,
            internal_sku: intSku,
            updated_at: new Date().toISOString()
          }, {
            onConflict: 'supplier_code'
          });
        if (error) throw error;
      }
      toast({ title: "Vinculaciones Guardadas", description: "Los códigos han sido asociados correctamente." });
      await loadSupabaseData();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error al guardar vinculaciones", description: e.message });
    } finally {
      setLoading(false);
    }
  };

  // Filtrado de existencias considerando la Bodega Seleccionada:
  // Si es una bodega/sala específica sin búsqueda activa, mostrar SOLO productos con existencia real (> 0) en esa sala.
  // Si el usuario escribe un código o nombre para verificar precio/disponibilidad, incluir coincidencias del catálogo global marcadas.
  const filteredItems = useMemo(() => {
    if (!inventory) return [];
    const q = searchTerm.trim().toLowerCase();

    if (selectedWarehouse === 'Todas') {
      if (!q) return inventory;
      return inventory.filter(item =>
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q)
      );
    } else {
      const inWarehouseWithStock = inventory.filter(
        item => Number(item.bodegas?.[selectedWarehouse] || 0) > 0
      );
      if (!q) return inWarehouseWithStock;

      const localMatches = inWarehouseWithStock.filter(item =>
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q)
      );
      const localIds = new Set(localMatches.map(i => i.id));
      const globalMatches = inventory
        .filter(item =>
          !localIds.has(item.id) &&
          (item.sku.toLowerCase().includes(q) || item.name.toLowerCase().includes(q))
        )
        .slice(0, 40)
        .map(item => ({ ...item, _isGlobalCatalogMatch: true }));

      return [...localMatches, ...globalMatches];
    }
  }, [searchTerm, inventory, selectedWarehouse]);

  // Filtrar Códigos de Empresas Asociados
  const filteredCompanyMappings = useMemo(() => {
    if (!companyMappings || !companySearchTerm.trim()) return [];
    return companyMappings.filter(m => 
      m.masterSku.toLowerCase().includes(companySearchTerm.toLowerCase()) || 
      m.companyName.toLowerCase().includes(companySearchTerm.toLowerCase()) ||
      m.companySku.toLowerCase().includes(companySearchTerm.toLowerCase())
    );
  }, [companySearchTerm, companyMappings]);
  // Filtrar productos vinculados a la Bodega en la sección de consulta de la pestaña Bodegas
  const productsInSelectedWarehouse = useMemo(() => {
    if (!inventory) return [];
    if (selectedWhView === 'Todas') return inventory;
    return inventory.filter(item => item.bodegas && selectedWhView in item.bodegas);
  }, [inventory, selectedWhView]);

  return (
    <div className="bg-transparent">
      <RealDataImporterModal
        isOpen={isRealDataModalOpen}
        onClose={() => setIsRealDataModalOpen(false)}
        onSuccess={() => loadSupabaseData()}
      />

      <div className="w-full max-w-[1920px] mx-auto relative z-10">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card border border-border/70 shadow-sm p-1.5 rounded-2xl">
            <TabsList className="bg-transparent p-0 h-auto w-full sm:w-auto justify-start overflow-x-auto no-scrollbar gap-1">
              {config?.['inventory_existencia'] !== false && (
                <TabsTrigger data-tour-id="tab-existencias" value="existencias" className="rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white whitespace-nowrap">
                  <Package size={14} className="mr-1.5" /> Existencias por Bodega
                </TabsTrigger>
              )}
              {config?.['inventory_maestro'] !== false && (
                <TabsTrigger data-tour-id="tab-catalogo" value="catalogo" className="rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white whitespace-nowrap">
                  <Tag size={14} className="mr-1.5" /> Catálogo Maestro
                </TabsTrigger>
              )}
              {config?.['inventory_toma_fisica'] !== false && (
                <TabsTrigger data-tour-id="tab-auditoria" value="auditoria" className="rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white whitespace-nowrap">
                  <ClipboardList size={14} className="mr-1.5" /> Auditoría de Bodegas
                </TabsTrigger>
              )}
            </TabsList>

            {effectiveCanSeeCosts && (
              <Button
                onClick={() => setIsRealDataModalOpen(true)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-8 px-3.5 rounded-xl shadow-sm flex items-center gap-1.5 shrink-0"
              >
                <Upload size={14} /> Cargar / Importar Datos Reales
              </Button>
            )}
          </div>
 
          {/* TAB EXISTENCIAS CON FILTRO DE STOCK POR BODEGA */}
          <TabsContent value="existencias" className="space-y-4 outline-none">
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
              <div className="lg:col-span-1 space-y-4">
                <Card className="bg-card border-border shadow-sm rounded-2xl h-fit hidden lg:block">
                  <CardHeader>
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <Warehouse size={18} className="text-blue-600" /> Bodega de Consulta
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 pb-4">
                    <div className="px-4 space-y-1">
                      <Button 
                        variant={selectedWarehouse === 'Todas' ? 'default' : 'ghost'} 
                        className="w-full justify-start rounded-xl h-10 text-xs font-bold animate-in fade-in"
                        onClick={() => setSelectedWarehouse('Todas')}
                      >
                        Consolidado (Todas)
                      </Button>
                      {warehouses?.map((wh: any) => {
                        const isAssigned = restrictedWarehouseId && wh.id === restrictedWarehouseId;
                        const isForeign = restrictedWarehouseId && wh.id !== restrictedWarehouseId;
                        return (
                          <Button 
                            key={wh.id}
                            variant={selectedWarehouse === wh.name ? 'default' : 'ghost'} 
                            className="w-full justify-between rounded-xl h-10 text-xs font-bold truncate"
                            onClick={() => setSelectedWarehouse(wh.name)}
                          >
                            <span className="truncate">{isAssigned ? '⭐ ' : ''}{wh.name}</span>
                            {isForeign && (
                              <span className="text-[9px] font-bold opacity-70 ml-1 shrink-0">Consulta</span>
                            )}
                          </Button>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
                <div className="lg:hidden">
                  <Select value={selectedWarehouse} onValueChange={setSelectedWarehouse}>
                    <SelectTrigger className="w-full rounded-xl bg-card border-border shadow-sm h-11 border-none shadow-sm text-xs font-bold">
                      <SelectValue placeholder="Filtrar por bodega" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Todas">Consolidado (Todas)</SelectItem>
                      {warehouses?.map((wh: any) => (
                        <SelectItem key={wh.id} value={wh.name}>{wh.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
 
              <div className="lg:col-span-3 space-y-4">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                  <Input 
                    placeholder={selectedWarehouse === 'Todas' ? "Buscar por SKU, nombre o ubicación en bodega..." : `Buscar existencias en '${selectedWarehouse}'...`} 
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="pl-12 h-12 bg-background border-input border-none shadow-sm rounded-2xl text-xs md:text-sm"
                  />
                </div>
 
                <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-white/10 border-b border-white/10">
                        <TableRow>
                          <TableHead className="text-[10px] font-bold uppercase px-4 md:px-6">SKU</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase">Producto / Ubicación</TableHead>
                          <TableHead className="text-center text-[10px] font-bold uppercase">Stock en Bodega</TableHead>
                          {effectiveCanSeeCosts && (
                            <TableHead className="text-right text-[10px] font-bold uppercase px-4 md:px-6">Precio</TableHead>
                          )}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {loadingInv ? (
                          <TableRow><TableCell colSpan={effectiveCanSeeCosts ? 4 : 3} className="text-center py-12 text-xs">Cargando...</TableCell></TableRow>
                        ) : filteredItems.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={effectiveCanSeeCosts ? 4 : 3} className="text-center py-16 text-slate-400 italic text-xs">
                              {selectedWarehouse === 'Todas' 
                                ? 'No se encontraron productos en el inventario.' 
                                : `No hay productos asignados a la bodega '${selectedWarehouse}' todavía.`}
                            </TableCell>
                          </TableRow>
                        ) : filteredItems?.map((item) => {
                          const stockToShow = selectedWarehouse === 'Todas' 
                            ? item.quantity 
                            : (item.bodegas?.[selectedWarehouse] || 0);
                          const isGlobalMatch = Boolean((item as any)._isGlobalCatalogMatch);
                          return (
                            <TableRow key={item.id} className={`hover:bg-white/10 border-b border-white/5 transition-colors ${isGlobalMatch ? 'bg-amber-500/[0.04]' : ''}`}>
                              <TableCell className="px-4 md:px-6 font-mono font-bold text-slate-600 dark:text-muted-foreground text-[10px] md:text-[11px] whitespace-nowrap">{item.sku}</TableCell>
                              <TableCell className="font-bold text-foreground text-xs min-w-[140px]">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span>{item.name}</span>
                                  {isGlobalMatch && (
                                    <Badge variant="outline" className="text-[9px] font-bold border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                      Catálogo Global · Sin stock aquí
                                    </Badge>
                                  )}
                                </div>
                                {item.location && (
                                  <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 text-[9.5px] font-bold">
                                    <MapPin size={9} /> {item.location}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-center">
                                <div className="inline-flex items-center justify-center gap-1.5">
                                  <Badge className={`font-black text-[9px] h-5 ${stockToShow <= 0 ? 'bg-rose-50 text-rose-600 border-rose-100' : 'bg-emerald-50 text-emerald-600 border-emerald-100'}`} variant="outline">
                                    {stockToShow} un.
                                  </Badge>
                                  <EntityThreadButton
                                    compact
                                    className="h-6 px-1.5 rounded-lg"
                                    input={{
                                      category: 'CONSULTA',
                                      entityType: 'PRODUCTO_SKU',
                                      entityId: String(item.sku),
                                      entityLabel: `${item.name} [${item.sku}]`,
                                      entityRoute: '/logistica?tab=inventario',
                                      targetArea: 'COMPRAS',
                                      summaryPayload: {
                                        sku: item.sku,
                                        qty: stockToShow,
                                        notes: `Bodega filtro: ${selectedWarehouse}`,
                                      },
                                    }}
                                  />
                                </div>
                              </TableCell>
                              {effectiveCanSeeCosts && (
                                <TableCell className="text-right px-4 md:px-6 font-bold text-foreground text-xs whitespace-nowrap">
                                  ${(item.price || 0).toFixed(2)}
                                </TableCell>
                              )}
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="catalogo" className="space-y-4 outline-none">
            <Tabs defaultValue="maestro" className="w-full space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList className="bg-card border border-border/70 shadow-sm rounded-xl p-1 flex w-fit overflow-x-auto">
                  <TabsTrigger value="maestro" onClick={() => setMaestroSubTab('catalogo')} className="rounded-lg text-xs font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white">
                    Listado Maestro
                  </TabsTrigger>
                  {effectiveCanSeeCosts && (
                    <TabsTrigger value="precios" className="rounded-lg text-xs font-bold data-[state=active]:bg-emerald-600 data-[state=active]:text-white">
                      Precios y BMS
                    </TabsTrigger>
                  )}
                  {effectiveCanSeeCosts && (
                    <TabsTrigger value="carga-masiva" className="rounded-lg text-xs font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white">
                      Carga Masiva
                    </TabsTrigger>
                  )}
                  <TabsTrigger value="vinculacion" className="rounded-lg text-xs font-bold data-[state=active]:bg-amber-600 data-[state=active]:text-white">
                    Vincular Proveedores
                  </TabsTrigger>
                </TabsList>

                <div className="flex gap-1 bg-card border border-border/70 shadow-sm p-1 rounded-xl w-fit">
                  <Button 
                    variant={maestroSubTab === 'catalogo' ? 'default' : 'ghost'} 
                    size="sm" 
                    className="rounded-lg text-xs h-7 px-3 font-bold"
                    onClick={() => setMaestroSubTab('catalogo')}
                  >
                    Catálogo General
                  </Button>
                  <Button 
                    variant={maestroSubTab === 'empresas' ? 'default' : 'ghost'} 
                    size="sm" 
                    className="rounded-lg text-xs h-7 px-3 font-bold"
                    onClick={() => setMaestroSubTab('empresas')}
                  >
                    Códigos de Empresas
                  </Button>
                </div>
              </div>
              <TabsContent value="maestro" className="space-y-4 outline-none">

            {maestroSubTab === 'catalogo' ? (
              // CATÁLOGO MAESTRO
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 space-y-6">
                  <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                    <CardHeader className="border-b border-border text-foreground bg-muted/30 p-5">
                      <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <Plus className="text-blue-400" size={18} /> Registro de Códigos Autorizados
                      </CardTitle>
                      <CardDescription className="text-slate-400 text-xs">Añada productos al catálogo maestro del sistema.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-6 space-y-4">
                      <form onSubmit={handleCreateProduct} className="space-y-4">
                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Código Interno (SKU)</Label>
                          <div className="flex gap-2">
                            <div className="relative flex-1">
                              <Hash className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                              <Input 
                                placeholder="EJ: ACC-001" 
                                value={productForm.sku}
                                onChange={e => setProductForm({...productForm, sku: e.target.value.toUpperCase()})}
                                className="pl-9 h-11 bg-background border-input rounded-xl font-bold text-xs"
                              />
                            </div>
                            <Button 
                              type="button"
                              onClick={generateAutoSku}
                              className="h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold px-3 shrink-0 flex items-center gap-1.5"
                            >
                              <Zap size={13} className="text-amber-400 animate-pulse" />
                              Generar
                            </Button>
                          </div>
                          {productForm.sku && (
                            <BarcodePreview sku={productForm.sku} />
                          )}
                        </div>
 
                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Nombre del Producto</Label>
                          <Input 
                            placeholder="Descripción completa..." 
                            value={productForm.name}
                            onChange={e => setProductForm({...productForm, name: e.target.value})}
                            className="h-11 bg-background border-input rounded-xl text-xs"
                          />
                        </div>
 
                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Categoría</Label>
                          <Select 
                            value={productForm.category} 
                            onValueChange={(val) => setProductForm({...productForm, category: val})}
                          >
                            <SelectTrigger className="h-11 bg-background border-input rounded-xl text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="General" className="text-xs">General</SelectItem>
                              <SelectItem value="Ferretería" className="text-xs">Ferretería</SelectItem>
                              <SelectItem value="Fontanería" className="text-xs">Fontanería</SelectItem>
                              <SelectItem value="Electricidad" className="text-xs">Electricidad</SelectItem>
                              <SelectItem value="Herramientas" className="text-xs">Herramientas</SelectItem>
                              <SelectItem value="Mantenimiento" className="text-xs">Mantenimiento</SelectItem>
                              <SelectItem value="Automotriz" className="text-xs">Automotriz</SelectItem>
                              <SelectItem value="Repuestos de Vehículos" className="text-xs">Repuestos de Vehículos</SelectItem>
                              <SelectItem value="Accesorios" className="text-xs">Accesorios</SelectItem>
                              <SelectItem value="Lubricantes" className="text-xs">Lubricantes</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {effectiveCanSeeCosts && (
                          <div className="grid grid-cols-3 gap-2">
                            <div className="space-y-2">
                              <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Costo Base</Label>
                              <Input 
                                type="number" step="0.01"
                                placeholder="0.00" 
                                value={(productForm as any).cost}
                                onChange={e => handleBmsChange('cost', e.target.value)}
                                className="h-11 bg-background border-input rounded-xl text-xs"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-[10px] font-black uppercase text-amber-500 tracking-widest">% Ganancia</Label>
                              <Input 
                                type="number" step="0.01"
                                placeholder="0.00" 
                                value={(productForm as any).margin}
                                onChange={e => handleBmsChange('margin', e.target.value)}
                                className="h-11 bg-background border-input rounded-xl text-xs border-amber-500/30"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-[10px] font-black uppercase text-emerald-400 tracking-widest">Precio Final</Label>
                              <Input 
                                type="number" step="0.01"
                                placeholder="0.00" 
                                value={(productForm as any).price}
                                onChange={e => handleBmsChange('price', e.target.value)}
                                className="h-11 bg-background border-input rounded-xl text-xs border-emerald-500/30 font-bold"
                              />
                            </div>
                          </div>
                        )}
 
                        <Button 
                          type="submit" 
                          className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg text-xs"
                          disabled={loading}
                        >
                          {loading ? <Loader2 className="animate-spin mr-2" /> : <Tag className="mr-2" size={16} />}
                          AUTORIZAR CÓDIGO
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
 
                  <div className="bg-blue-500/15 border border-blue-500/20 text-blue-300 p-5 rounded-2xl space-y-2">
                    <div className="flex items-center gap-2 text-blue-800 dark:text-blue-300 font-bold">
                      <Info size={16} />
                      <span className="text-xs uppercase tracking-tight">Catálogo Único</span>
                    </div>
                    <p className="text-[10px] md:text-xs text-blue-700 dark:text-blue-400 leading-relaxed font-medium">
                      Todos los productos deben ser creados aquí primero. Los módulos de **Ventas**, **Compras** e **Institucional** solo reconocen códigos que ya existen en este Maestro.
                    </p>
                  </div>
                </div>
 
                <div className="lg:col-span-8 space-y-4">
                  <div className="relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <Input 
                      placeholder="Buscar en el catálogo maestro..." 
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className="pl-12 h-12 bg-card border-border shadow-sm border-none shadow-sm rounded-2xl text-xs"
                    />
                  </div>
 
                  <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                    <ScrollArea className="h-[500px]">
                      <Table>
                        <TableHeader className="bg-white/10 border-b border-white/10 sticky top-0 z-10 shadow-sm">
                          <TableRow>
                            <TableHead className="px-6 text-[10px] font-black uppercase">SKU Autorizado</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Descripción</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Categoría</TableHead>
                            <TableHead className="w-10"></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {loadingInv ? (
                            <TableRow><TableCell colSpan={4} className="text-center py-20 text-slate-400"><Loader2 className="animate-spin mx-auto mb-2" /> Sincronizando catálogo...</TableCell></TableRow>
                          ) : filteredItems.length === 0 ? (
                            <TableRow><TableCell colSpan={4} className="text-center py-20 text-slate-400 italic text-xs">No hay productos en el maestro.</TableCell></TableRow>
                          ) : filteredItems.map((item) => (
                            <TableRow key={item.id} className="hover:bg-white/10 border-b border-white/5">
                              <TableCell className="px-6 py-4">
                                <Badge variant="outline" className="font-mono font-black text-[10px] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-muted-foreground">
                                  {item.sku}
                                </Badge>
                              </TableCell>
                              <TableCell className="font-bold text-foreground text-xs">
                                <div>{item.name}</div>
                                {item.location && (
                                  <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold">
                                    <MapPin size={9} /> {item.location}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell><Badge variant="secondary" className="text-[8px] font-bold uppercase">{item.category}</Badge></TableCell>
                              <TableCell className="px-4">
                                {effectiveCanApproveAdjustments && (
                                  <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-300 hover:text-rose-500" onClick={() => handleDeleteProduct(item.id)}>
                                    <Trash2 size={14} />
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </ScrollArea>
                  </Card>
                </div>
              </div>
            ) : (
              // CÓDIGOS INTERNOS DE EMPRESAS
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 space-y-6">
                  <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                    <CardHeader className="border-b border-border text-foreground bg-muted/30 p-5">
                      <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <Link2 className="text-blue-400" size={18} /> Mapeo de Código por Empresa
                      </CardTitle>
                      <CardDescription className="text-slate-400 text-xs">Asocie códigos internos específicos de tus clientes o proveedores a tu SKU maestro.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-6 space-y-4">
                      <form onSubmit={handleCreateCompanyMapping} className="space-y-4">
                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Seleccionar Producto Maestro</Label>
                          <Select 
                            value={companyForm.masterSku} 
                            onValueChange={(val) => setCompanyForm({...companyForm, masterSku: val})}
                          >
                            <SelectTrigger className="h-11 bg-background border-input rounded-xl text-xs font-bold">
                              <SelectValue placeholder="Seleccione SKU..." />
                            </SelectTrigger>
                            <SelectContent>
                              {inventory?.map(p => (
                                <SelectItem key={p.id} value={p.sku} className="text-xs">
                                  {p.sku} - {p.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Nombre de la Empresa Externa</Label>
                          <Input 
                            placeholder="Ej. Cemento del Norte S.A..." 
                            value={companyForm.companyName}
                            onChange={e => setCompanyForm({...companyForm, companyName: e.target.value})}
                            className="h-11 bg-background border-input rounded-xl text-xs font-bold"
                          />
                        </div>

                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Código Interno de esa Empresa</Label>
                          <div className="relative">
                            <Hash className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                            <Input 
                              placeholder="Ej: COD-CEM-409" 
                              value={companyForm.companySku}
                              onChange={e => setCompanyForm({...companyForm, companySku: e.target.value})}
                              className="pl-9 h-11 bg-background border-input rounded-xl text-xs font-mono font-bold"
                            />
                          </div>
                        </div>

                        <Button 
                          type="submit" 
                          className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg text-xs"
                          disabled={loading}
                        >
                          {loading ? <Loader2 className="animate-spin mr-2" /> : <Link2 className="mr-2" size={16} />}
                          VINCULAR CÓDIGO INTERNO
                        </Button>
                      </form>
                    </CardContent>
                  </Card>

                  <div className="bg-slate-900 text-white p-5 rounded-2xl space-y-2">
                    <div className="flex items-center gap-2 text-blue-400 font-bold">
                      <Info size={16} />
                      <span className="text-xs uppercase tracking-tight">Utilidad Comercial</span>
                    </div>
                    <p className="text-[10px] md:text-xs text-slate-300 leading-relaxed font-medium">
                      Esta herramienta facilita que el ERP sea multi-cliente. Si un cliente corporativo maneja un código diferente para tu producto, puedes mapearlo aquí para automatizar cotizaciones y créditos fiscales.
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-8 space-y-4">
                  <div className="relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <Input 
                      placeholder="Buscar por Empresa, SKU Maestro o Código Interno..." 
                      value={companySearchTerm}
                      onChange={e => setCompanySearchTerm(e.target.value)}
                      className="pl-12 h-12 bg-card border-border shadow-sm border-none shadow-sm rounded-2xl text-xs"
                    />
                  </div>

                  <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                    <ScrollArea className="h-[500px]">
                      <Table>
                        <TableHeader className="bg-white/10 border-b border-white/10 sticky top-0 z-10 shadow-sm">
                          <TableRow>
                            <TableHead className="px-6 text-[10px] font-black uppercase">SKU Maestro</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Descripción del Producto</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Empresa Externa</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Código Empresa</TableHead>
                            <TableHead className="w-10"></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {loadingCompMappings ? (
                            <TableRow><TableCell colSpan={5} className="text-center py-20 text-slate-400"><Loader2 className="animate-spin mx-auto mb-2" /> Leyendo vinculaciones...</TableCell></TableRow>
                          ) : filteredCompanyMappings.length === 0 ? (
                            <TableRow><TableCell colSpan={5} className="text-center py-20 text-slate-400 italic text-xs">No hay vinculaciones de empresas registradas.</TableCell></TableRow>
                          ) : filteredCompanyMappings.map((map) => (
                            <TableRow key={map.id} className="hover:bg-white/10 border-b border-white/5">
                              <TableCell className="px-6 py-4 font-mono font-bold text-xs text-slate-600 dark:text-muted-foreground">
                                {map.masterSku}
                              </TableCell>
                              <TableCell className="font-bold text-foreground text-xs">{map.productName}</TableCell>
                              <TableCell className="font-semibold text-xs text-slate-700 dark:text-foreground">{map.companyName}</TableCell>
                              <TableCell>
                                <Badge className="bg-blue-50 text-blue-700 border border-blue-150 font-mono font-black text-[10px]">
                                  {map.companySku}
                                </Badge>
                              </TableCell>
                              <TableCell className="px-4">
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-300 hover:text-rose-500" onClick={() => handleDeleteCompanyMapping(map.id)}>
                                  <Trash2 size={14} />
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}`
                        </TableBody>
                      </Table>
                    </ScrollArea>
                  </Card>
                </div>
              </div>
            )}
          </TabsContent>
              <TabsContent value="precios" className="space-y-4 outline-none">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border rounded-2xl p-3 px-4 shadow-sm">
                  <div>
                    <h3 className="text-sm font-black tracking-tight text-foreground flex items-center gap-2">
                      <Zap size={16} className="text-emerald-500" />
                      Gestión de Precios al Público (PVP)
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Usa el asistente guiado de 4 pasos para fijar precios masivos en segundos o cambia al editor completo para fichas técnicas avanzadas.
                    </p>
                  </div>
                  <div className="inline-flex items-center p-1 rounded-full bg-muted border border-border self-start sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setPricingUiMode('wizard')}
                      className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold transition-all ${
                        pricingUiMode === 'wizard'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      ⚡ Asistente 4 Pasos
                    </button>
                    <button
                      type="button"
                      onClick={() => setPricingUiMode('classic')}
                      className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold transition-all ${
                        pricingUiMode === 'classic'
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      📋 Editor Completo
                    </button>
                  </div>
                </div>

                {pricingUiMode === 'wizard' ? (
                  <PricingWizard4Steps
                    products={inventory}
                    onPricesUpdated={loadSupabaseData}
                  />
                ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              
              {/* Formulario Izquierdo: Editor de Producto */}
              <div className="xl:col-span-7 space-y-6">
                <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                  <CardHeader className="border-b border-border text-foreground bg-muted/30 p-5">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <Tag className="text-emerald-400" size={18} /> Editor de Producto
                    </CardTitle>
                    <CardDescription className="text-slate-450 text-xs">
                      Selecciona un producto de la lista para modificar su nombre, precio, categoría y vinculación con el proveedor.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-6 space-y-4">
                    {selectedPriceProduct ? (
                      <div className="space-y-6">
                        <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/20 text-emerald-300 space-y-2 flex justify-between items-center">
                          <div>
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Editando</span>
                            <p className="text-[10px] font-mono font-bold text-emerald-800 dark:text-emerald-200 mt-1">SKU Interno: {selectedPriceProduct.sku}</p>
                          </div>
                          <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800/60 font-bold uppercase text-[9px]">
                            {productType}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Nombre del Producto</Label>
                            <Input value={productNameValue} onChange={e => setProductNameValue(e.target.value)} className="h-11 bg-background border-input rounded-xl text-xs font-bold" />
                          </div>
                          <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Marca</Label>
                            <Input value={productBrand} onChange={e => setProductBrand(e.target.value)} placeholder="Ej. Sony, Samsung..." className="h-11 bg-background border-input rounded-xl text-xs font-bold" />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Tipo</Label>
                            <Select value={productType} onValueChange={setProductType}>
                              <SelectTrigger className="h-11 bg-background border-input rounded-xl text-xs font-bold"><SelectValue /></SelectTrigger>
                              <SelectContent className="rounded-xl">
                                <SelectItem value="Terminado">Terminado</SelectItem>
                                <SelectItem value="Materia Prima">Materia Prima</SelectItem>
                                <SelectItem value="Servicio">Servicio</SelectItem>
                                <SelectItem value="Insumo">Insumo</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Categoría / Área Contable</Label>
                            <Select value={selectedPriceCategory} onValueChange={setSelectedPriceCategory}>
                              <SelectTrigger className="h-11 bg-background border-input rounded-xl text-xs font-bold"><SelectValue /></SelectTrigger>
                              <SelectContent className="rounded-xl">
                                <SelectItem value="Inventario de Mercadería">Inventario</SelectItem>
                                <SelectItem value="Gastos de Administración">Gtos. Admin</SelectItem>
                                <SelectItem value="Gastos de Venta">Gtos. Venta</SelectItem>
                                <SelectItem value="Propiedad, Planta y Equipo">Propiedad y Equipo</SelectItem>
                                <SelectItem value="General">General</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Unidad de Medida</Label>
                            <Select value={productUnit} onValueChange={setProductUnit}>
                              <SelectTrigger className="h-11 bg-background border-input rounded-xl text-xs font-bold"><SelectValue /></SelectTrigger>
                              <SelectContent className="rounded-xl max-h-64">
                                <SelectItem value="Unidad">Unidad</SelectItem>
                                <SelectItem value="Galon">Galón (1 Gal)</SelectItem>
                                <SelectItem value="1/2 Galón">1/2 Galón (64 oz)</SelectItem>
                                <SelectItem value="1/4 Galón">1/4 Galón (Cuarto · 32 oz)</SelectItem>
                                <SelectItem value="3/8 Galón">3/8 Galón (48 oz)</SelectItem>
                                <SelectItem value="1/8 Galón">1/8 Galón (Octavo · 16 oz)</SelectItem>
                                <SelectItem value="3/16 Galón">3/16 Galón (24 oz)</SelectItem>
                                <SelectItem value="1/16 Galón">1/16 Galón (8 oz)</SelectItem>
                                <SelectItem value="1/32 Galón">1/32 Galón (4 oz)</SelectItem>
                                <SelectItem value="Caneca (5 Gal)">Caneca / Cubeta (5 Gal)</SelectItem>
                                <SelectItem value="Litro">Litro</SelectItem>
                                <SelectItem value="Mililitro">Mililitro (ml)</SelectItem>
                                <SelectItem value="Onza">Onza (oz)</SelectItem>
                                <SelectItem value="Kilogramo">Kilogramo (kg)</SelectItem>
                                <SelectItem value="Libra">Libra (lb)</SelectItem>
                                <SelectItem value="Caja">Caja</SelectItem>
                                <SelectItem value="Metro">Metro</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Costo (Sin Impuesto)</Label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-xs text-muted-foreground">$</span>
                              <Input type="number" placeholder="0.00" value={productCost} onChange={e => setProductCost(e.target.value)} className="pl-7 h-11 bg-background border-input rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300" />
                            </div>
                          </div>
                          <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Precio Venta (PVP)</Label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-xs text-emerald-600 dark:text-emerald-400">$</span>
                              <Input type="number" placeholder="0.00" value={priceValue} onChange={e => setPriceValue(e.target.value)} className="pl-7 h-11 bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-black text-emerald-700 dark:text-emerald-400" />
                            </div>
                          </div>
                        </div>

                        <div className="p-3 rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-foreground">
                              Vincular como Insumo / Envase (Precio BMS)
                            </div>
                            <p className="text-[10.5px] text-muted-foreground">
                              Actívalo si este producto es un bote, tapa o aditivo que se vinculará a otro producto en Fraccionamiento.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={isLinkableSupply}
                            onChange={(e) => setIsLinkableSupply(e.target.checked)}
                            className="h-4 w-4 rounded border-input text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
                          />
                        </div>

                        <div className="border-t border-white/10 border-slate-100 dark:border-zinc-800 pt-4 mt-2">
                          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2"><Warehouse size={14}/> Control de Inventario</h4>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="space-y-2">
                              <Label className="text-[10px] font-black uppercase text-slate-400">Min. Stock</Label>
                              <Input type="number" value={minStock} onChange={e => setMinStock(e.target.value)} className="h-10 bg-background border-input rounded-xl text-xs font-bold" />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-[10px] font-black uppercase text-slate-400">Max. Stock</Label>
                              <Input type="number" value={maxStock} onChange={e => setMaxStock(e.target.value)} className="h-10 bg-background border-input rounded-xl text-xs font-bold" />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-[10px] font-black uppercase text-slate-400">Punto Pedido</Label>
                              <Input type="number" value={reorderPoint} onChange={e => setReorderPoint(e.target.value)} className="h-10 bg-amber-500/15 border border-amber-500/20 text-amber-700 dark:text-amber-400 rounded-xl text-xs font-bold" />
                            </div>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                            <div className="space-y-2">
                              <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Ubicación Física</Label>
                              <Input value={productLocation} onChange={e => setProductLocation(e.target.value)} placeholder="Ej. Estante A, Pasillo 3" className="h-10 bg-background border-input rounded-xl text-xs font-bold" />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Código del Proveedor</Label>
                              <Input value={selectedPriceSupplierSku} onChange={e => setSelectedPriceSupplierSku(e.target.value)} placeholder="Código externo..." className="h-10 bg-background border-input rounded-xl text-xs font-mono font-bold" />
                            </div>
                          </div>

                          <div className="space-y-2 mt-4">
                            <Label className="text-[10px] font-black uppercase text-indigo-500 dark:text-indigo-400 tracking-wider flex items-center gap-1">
                              <Truck size={12} /> Proveedor Habitual (Para Reabastecimiento Automático)
                            </Label>
                            <Select 
                              value={defaultSupplierId || "NONE"} 
                              onValueChange={(val) => {
                                if (val === "NONE") {
                                  setDefaultSupplierId('');
                                  setDefaultSupplierName('');
                                } else {
                                  const found = suppliersList.find(s => s.id === val);
                                  setDefaultSupplierId(val);
                                  setDefaultSupplierName(found?.name || '');
                                }
                              }}
                            >
                              <SelectTrigger className="h-10 bg-background border-input rounded-xl text-xs font-bold">
                                <SelectValue placeholder="Seleccionar proveedor habitual..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="NONE" className="text-xs">-- Sin Proveedor Asignado --</SelectItem>
                                {suppliersList.map(s => (
                                  <SelectItem key={s.id} value={s.id} className="text-xs">
                                    {s.name} {s.tax_id ? `(${s.tax_id})` : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="p-3 rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-foreground">
                              Vincular como Insumo / Envase (Precio BMS)
                            </div>
                            <p className="text-[10.5px] text-muted-foreground">
                              Actívalo si este producto es un bote, tapa o aditivo que se vinculará a otro producto en Fraccionamiento.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={isLinkableSupply}
                            onChange={(e) => setIsLinkableSupply(e.target.checked)}
                            className="h-4 w-4 rounded border-input text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
                          />
                        </div>

                        <div className="border-t border-white/10 border-slate-100 dark:border-zinc-800 pt-4 mt-2">
                          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2"><Tag size={14}/> Propiedades</h4>
                          <div className="flex flex-wrap gap-4">
                            <label className="flex items-center gap-2 cursor-pointer bg-background border-input px-3 py-2 rounded-xl">
                              <input type="checkbox" checked={isActive} onChange={e => setIsActive(e.target.checked)} className="rounded text-emerald-500 focus:ring-emerald-500 bg-slate-200 dark:bg-zinc-800 border-none w-4 h-4" />
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Activo</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer bg-background border-input px-3 py-2 rounded-xl">
                              <input type="checkbox" checked={isService} onChange={e => setIsService(e.target.checked)} className="rounded text-emerald-500 focus:ring-emerald-500 bg-slate-200 dark:bg-zinc-800 border-none w-4 h-4" />
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Servicio</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer bg-background border-input px-3 py-2 rounded-xl">
                              <input type="checkbox" checked={isExempt} onChange={e => setIsExempt(e.target.checked)} className="rounded text-emerald-500 focus:ring-emerald-500 bg-slate-200 dark:bg-zinc-800 border-none w-4 h-4" />
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Exento (Sin IVA)</span>
                            </label>
                          </div>
                        </div>

                        <div className="flex gap-2 pt-4">
                          <Button variant="outline" onClick={() => setSelectedPriceProduct(null)} className="w-1/3 h-11 rounded-xl text-xs font-bold">Cancelar</Button>
                          <Button onClick={handleSavePrice} disabled={savingPrice} className="flex-1 h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs">
                            {savingPrice ? <Loader2 className="animate-spin" size={16} /> : "Guardar Cambios"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-12 text-slate-400 dark:text-muted-foreground italic text-xs">
                        Selecciona un producto del catálogo para gestionar su precio y vinculación.
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Lado Derecho: Catálogo Maestro */}
              <div className="xl:col-span-5 space-y-6">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <Input 
                    placeholder="Buscar por SKU o descripción..." 
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="pl-12 h-12 bg-card border-border shadow-sm border-none shadow-sm rounded-2xl text-xs"
                  />
                </div>

                <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                  <ScrollArea className="h-[500px]">
                    <Table>
                      <TableHeader className="bg-white/10 border-b border-white/10 sticky top-0 z-10 shadow-sm">
                        <TableRow>
                          <TableHead className="px-6 text-[10px] font-black uppercase">SKU</TableHead>
                          <TableHead className="text-[10px] font-black uppercase">Descripción del Producto</TableHead>
                          <TableHead className="text-[10px] font-black uppercase">Área Contable</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase pr-8">Precio Público</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredItems.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center py-20 text-slate-400 italic text-xs">
                              No se encontraron productos.
                            </TableCell>
                          </TableRow>
                        ) : filteredItems.map((item) => (
                          <TableRow 
                            key={item.id} 
                            onClick={() => handleSelectPriceProduct(item.sku)}
                            className="hover:bg-white/10 border-b border-white/5 cursor-pointer transition-colors"
                          >
                            <TableCell className="px-6 py-4 font-mono font-bold text-xs text-slate-600 dark:text-muted-foreground">
                              {item.sku}
                            </TableCell>
                            <TableCell className="font-bold text-foreground text-xs">
                              {item.name}
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="text-[9px] font-bold">
                                {item.category || 'General'}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right pr-8 font-black text-xs text-emerald-600 dark:text-emerald-400">
                              ${(item.price || 0).toFixed(2)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </ScrollArea>
                </Card>
              </div>

            </div>
                )}
          </TabsContent>
              <TabsContent value="carga-masiva" className="space-y-6 outline-none animate-in fade-in duration-300">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                
                {/* Panel Izquierdo: Carga y Progreso */}
                <div className="lg:col-span-5 space-y-6">
                  <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                    <CardHeader className="border-b border-border text-foreground bg-muted/30 p-5">
                      <div className="flex justify-between items-center">
                        <CardTitle className="text-sm font-bold flex items-center gap-2">
                          <Upload className="text-blue-400" size={18} /> Carga Masiva (SKU + Desc)
                        </CardTitle>
                        <Button variant="ghost" size="sm" onClick={handleDownloadTemplate} className="h-7 text-xs bg-slate-800 hover:bg-slate-700 text-white border-0">
                          Descargar Plantilla
                        </Button>
                      </div>
                      <CardDescription className="text-slate-400 text-xs">
                        Sube hasta +3000 códigos rápidamente en formato Excel o CSV.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-6 space-y-4">
                      
                      {/* Zona de Drop / Selección de Archivo */}
                      <div 
                        className="border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center hover:bg-slate-50 dark:hover:bg-muted/10 transition-colors cursor-pointer"
                        onClick={() => bulkFileInputRef.current?.click()}
                      >
                        <input 
                          type="file" 
                          ref={bulkFileInputRef} 
                          className="hidden" 
                          accept=".xlsx,.xls,.csv" 
                          onChange={(e) => {
                            if (e.target.files && e.target.files.length > 0) {
                              processBulkFile(e.target.files[0]);
                            }
                          }}
                        />
                        <FileSpreadsheet className="mx-auto text-blue-500 mb-2" size={32} />
                        <span className="text-xs font-bold text-slate-700 dark:text-foreground block">
                          {bulkFile ? bulkFile.name : "Seleccione su archivo Excel (.xlsx, .xls) o CSV"}
                        </span>
                        <span className="text-[10px] text-slate-400 block mt-1">
                          {bulkFile ? `${(bulkFile.size / 1024).toFixed(1)} KB` : "Arrastre y suelte el archivo aquí"}
                        </span>
                      </div>

                      {bulkValidProducts.length > 0 && (
                        <div className="space-y-4 border-t border-white/10 pt-4 border-slate-100 dark:border-slate-800">
                          <div className="flex justify-between items-center bg-emerald-50 dark:bg-emerald-950/20 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900">
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="text-emerald-500" size={18} />
                              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                {bulkValidProducts.length} Códigos Listos
                              </span>
                            </div>
                          </div>

                          {bulkInvalidRows.length > 0 && (
                            <div className="p-3 bg-rose-50 dark:bg-rose-950/20 rounded-xl border border-rose-100 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-400">
                              <span className="font-bold block mb-1">Se omitieron {bulkInvalidRows.length} filas:</span>
                              <ul className="list-disc pl-4 opacity-80 text-[10px]">
                                {bulkInvalidRows.slice(0, 3).map((inv, idx) => (
                                  <li key={inv.row}>Fila {inv.row}: {inv.reason}</li>
                                ))}
                                {bulkInvalidRows.length > 3 && <li>...y {bulkInvalidRows.length - 3} más.</li>}
                              </ul>
                            </div>
                          )}

                          {isSendingBulk ? (
                            <div className="space-y-2 pt-2 animate-in fade-in">
                              <div className="flex justify-between items-center text-xs font-bold text-slate-700 dark:text-foreground">
                                <span>{bulkProgressText}</span>
                                <span>{bulkProgressPercent}%</span>
                              </div>
                              <div className="w-full bg-card border-border shadow-sm rounded-full h-2 overflow-hidden">
                                <div 
                                  className="bg-blue-600 h-full transition-all duration-150 rounded-full" 
                                  style={{ width: `${bulkProgressPercent}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <Button 
                              onClick={handleBulkUploadSubmit} 
                              className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold mt-2"
                            >
                              <Upload size={16} className="mr-2" />
                              SUBIR {bulkValidProducts.length} PRODUCTOS
                            </Button>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* NUEVO CARD: LIMPIEZA DE CATÁLOGO EXISTENTE (EXCLUSIVO ADMIN CON PIN) */}
                  {isAdmin && (
                    <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                      <CardHeader className="border-b border-border text-foreground bg-muted/30 p-5">
                        <CardTitle className="text-sm font-bold flex items-center gap-2">
                          <Trash2 size={18} className="text-rose-455 dark:text-rose-400" /> Limpieza de Catálogo (Solo Admin · PIN)
                        </CardTitle>
                        <CardDescription className="text-slate-350 text-xs">Administre la base de códigos existente en el sistema.</CardDescription>
                      </CardHeader>
                      <CardContent className="p-6 space-y-4">
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Si cometió un error en la carga de Excel o desea depurar todos los registros del inventario consolidado para iniciar una carga limpia, puede realizarlo desde aquí con su PIN Interno.
                        </p>
                        <Button 
                          type="button" 
                          onClick={handleClearAllInventoryProducts} 
                          className="w-full h-12 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-lg text-xs flex items-center justify-center gap-2 shadow-rose-600/10 active:scale-95 transition-all"
                        >
                          <Lock size={15} />
                          LIMPIAR TODOS LOS CÓDIGOS DEL SISTEMA (PIN)
                        </Button>
                      </CardContent>
                    </Card>
                  )}
                </div>

                {/* Panel Derecho: Previsualización / Catálogo en Sistema */}
                <div className="lg:col-span-7 space-y-4">
                  <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                    <Tabs defaultValue="excel" className="w-full">
                      
                      {/* Header Integrado de Sub-pestañas */}
                      <div className="p-4 bg-white/10 border-b border-white/10 border-b flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                        <TabsList className="bg-muted/80 p-0.5 rounded-xl border flex w-fit">
                          <TabsTrigger value="excel" className="rounded-lg text-[10px] font-bold px-3 py-1 data-[state=active]:bg-blue-600 data-[state=active]:text-white">
                            Por Importar ({bulkValidProducts.length})
                          </TabsTrigger>
                          <TabsTrigger value="sistema" className="rounded-lg text-[10px] font-bold px-3 py-1 data-[state=active]:bg-blue-600 data-[state=active]:text-white">
                            En Sistema ({inventory.length})
                          </TabsTrigger>
                        </TabsList>
                        
                        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                          <TabsContent value="excel" className="m-0 outline-none">
                            {bulkValidProducts.length > 0 && (
                              <Button 
                                type="button" 
                                variant="ghost" 
                                size="sm" 
                                className="h-7 text-[10px] font-bold text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 px-2 rounded-lg"
                                onClick={() => {
                                  setBulkFile(null);
                                  setBulkValidProducts([]);
                                  setBulkInvalidRows([]);
                                  if (bulkFileInputRef.current) bulkFileInputRef.current.value = '';
                                }}
                              >
                                <Trash2 size={12} className="mr-1" /> Limpiar Todo
                              </Button>
                            )}
                          </TabsContent>
                          
                          <TabsContent value="sistema" className="m-0 outline-none">
                            <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-600 dark:text-emerald-400 border-emerald-100 font-bold">
                              Activos en base de datos
                            </Badge>
                          </TabsContent>
                        </div>
                      </div>

                      {/* Sub-tab 1: Vista Previa Excel */}
                      <TabsContent value="excel" className="outline-none m-0">
                        <ScrollArea className="h-[550px]">
                          <Table>
                            <TableHeader className="bg-white/10 border-b border-white/10 sticky top-0 z-10 shadow-sm">
                              <TableRow>
                                <TableHead className="text-[10px] font-black uppercase whitespace-nowrap px-4 py-3">CÓDIGO (SKU)</TableHead>
                                <TableHead className="text-[10px] font-black uppercase whitespace-nowrap px-4 py-3">DESCRIPCIÓN</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {bulkValidProducts.length === 0 ? (
                                <TableRow>
                                  <TableCell colSpan={2} className="text-center py-32 text-slate-400 italic text-xs">
                                    Cargue un archivo CSV o Excel para ver la previsualización aquí.
                                  </TableCell>
                                </TableRow>
                              ) : bulkValidProducts.slice(0, 50).map((row, idx) => (
                                <TableRow key={row.sku} className="hover:bg-white/10 border-b border-white/5">
                                  <TableCell className="text-[11px] font-bold text-slate-700 dark:text-muted-foreground whitespace-nowrap px-4 py-2.5 font-mono">
                                    {row.sku}
                                  </TableCell>
                                  <TableCell className="text-[11px] font-medium text-slate-700 dark:text-muted-foreground px-4 py-2.5">
                                    {row.descripcion}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </ScrollArea>
                      </TabsContent>

                      {/* Sub-tab 2: Catálogo en Sistema (Con búsqueda e individual delete) */}
                      <TabsContent value="sistema" className="outline-none m-0">
                        <div className="p-3 border-b bg-slate-50/30 dark:bg-card/50 flex items-center">
                          <Input 
                            placeholder="Buscar código o descripción en el catálogo..."
                            value={catalogSearchTerm}
                            onChange={(e) => setCatalogSearchTerm(e.target.value)}
                            className="h-9 text-xs rounded-xl border bg-background"
                          />
                        </div>
                        <ScrollArea className="h-[500px]">
                          <Table>
                            <TableHeader className="bg-slate-50/50 dark:bg-muted/30">
                              <TableRow>
                                <TableHead className="w-1/3 px-4 md:px-6 text-[10px] font-bold uppercase">Código / SKU</TableHead>
                                <TableHead className="text-[10px] font-bold uppercase">Descripción / Nombre</TableHead>
                                <TableHead className="w-20 text-[10px] font-bold uppercase text-center">Acción</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {filteredSystemInventory.length === 0 ? (
                                <TableRow>
                                  <TableCell colSpan={3} className="text-center py-24 text-slate-400 italic text-xs">
                                    {catalogSearchTerm ? "No se encontraron coincidencias para la búsqueda." : "No hay códigos registrados en la base de datos."}
                                  </TableCell>
                                </TableRow>
                              ) : filteredSystemInventory.map((item) => (
                                <TableRow key={item.sku} className="hover:bg-white/10 border-b border-white/5">
                                  <TableCell className="px-4 md:px-6 py-3 font-mono font-black text-xs text-slate-700 dark:text-foreground">
                                    {item.sku}
                                  </TableCell>
                                  <TableCell className="text-xs font-bold text-slate-400">
                                    {item.name}
                                  </TableCell>
                                  <TableCell className="text-center py-1.5 px-2">
                                    <Button 
                                      type="button" 
                                      variant="ghost" 
                                      size="icon" 
                                      className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20"
                                      onClick={() => handleDeleteProduct(item.sku)}
                                      title="Eliminar producto permanentemente"
                                    >
                                      <Trash2 size={12} />
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </ScrollArea>
                      </TabsContent>

                    </Tabs>
                  </Card>
                </div>
              </div>
            </TabsContent>
              <TabsContent value="vinculacion" className="space-y-6 outline-none animate-in fade-in duration-300">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                
                {/* Panel Izquierdo: Formulario de Vinculación */}
                <div className="lg:col-span-4 space-y-6">
                  <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                    <CardHeader className="border-b border-border text-foreground bg-muted/30 p-5">
                      <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <Link2 className="text-amber-400 drop-shadow-[0_0_4px_rgba(245,158,11,0.8)]" size={18} /> Vinculación de Catálogo
                      </CardTitle>
                      <CardDescription className="text-slate-400 text-xs">
                        Asocie códigos de proveedor a sus SKU maestros internos.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-6 space-y-4">
                      <form onSubmit={handleLinkSupplierSku} className="space-y-4">
                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Seleccionar Producto Maestro</Label>
                          <Select 
                            value={mappingInternalSku} 
                            onValueChange={setMappingInternalSku}
                          >
                            <SelectTrigger className="h-11 bg-background border-input rounded-xl text-xs font-bold">
                              <SelectValue placeholder="Seleccione SKU..." />
                            </SelectTrigger>
                            <SelectContent>
                              {inventory?.map(p => (
                                <SelectItem key={p.id} value={p.sku} className="text-xs">
                                  {p.sku} - {p.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Código del Proveedor</Label>
                          <div className="relative">
                            <Hash className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                            <Input 
                              placeholder="Ej: PRV-90812-A" 
                              value={mappingSupplierCode}
                              onChange={e => setMappingSupplierCode(e.target.value)}
                              className="pl-9 h-11 bg-background border-input rounded-xl text-xs font-mono font-bold"
                            />
                          </div>
                        </div>

                        <Button 
                          type="submit" 
                          className="w-full h-12 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl shadow-lg text-xs"
                          disabled={isSavingMapping}
                        >
                          {isSavingMapping ? <Loader2 className="animate-spin mr-2" /> : <Link2 className="mr-2" size={16} />}
                          VINCULAR CÓDIGO
                        </Button>
                      </form>
                    </CardContent>
                  </Card>

                  <div className="bg-amber-500/10 border border-amber-500/20 text-amber-300 p-5 rounded-2xl space-y-2">
                    <div className="flex items-center gap-2 text-amber-500 font-bold">
                      <Info size={16} />
                      <span className="text-xs uppercase tracking-tight">Utilidad del Mapeo</span>
                    </div>
                    <p className="text-[10px] md:text-xs text-slate-300 leading-relaxed font-medium">
                      Mapear códigos de proveedores le permite importar DTEs o XMLs de compras y convertirlos instantáneamente a sus SKUs internos, automatizando el ingreso a bodega.
                    </p>
                  </div>
                </div>

                {/* Panel Derecho: Tabla de Códigos Mapeados */}
                <div className="lg:col-span-8 space-y-4">
                  <div className="relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <Input 
                      placeholder="Buscar por SKU Interno, Código Proveedor o Producto..." 
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className="pl-12 h-12 bg-card border-border shadow-sm border-none shadow-sm rounded-2xl text-xs"
                    />
                  </div>

                  <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                    <ScrollArea className="h-[500px]">
                      <Table>
                        <TableHeader className="bg-white/10 border-b border-white/10 sticky top-0 z-10 shadow-sm">
                          <TableRow>
                            <TableHead className="px-6 text-[10px] font-black uppercase">Código Interno</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Nombre Producto</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Código Proveedor</TableHead>
                            <TableHead className="w-10 text-center"></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {loadingInv ? (
                            <TableRow><TableCell colSpan={4} className="text-center py-20 text-slate-400"><Loader2 className="animate-spin mx-auto mb-2" /> Leyendo vinculaciones...</TableCell></TableRow>
                          ) : savedMappings.length === 0 ? (
                            <TableRow><TableCell colSpan={4} className="text-center py-20 text-slate-400 italic text-xs">No hay vinculaciones de proveedores registradas.</TableCell></TableRow>
                          ) : savedMappings
                              .filter(m => {
                                const query = searchTerm.toLowerCase().trim();
                                if (!query) return true;
                                const productName = inventory.find(p => p.sku === m.internalSku)?.name || '';
                                return (
                                  m.internalSku.toLowerCase().includes(query) ||
                                  m.supplierCode.toLowerCase().includes(query) ||
                                  productName.toLowerCase().includes(query)
                                );
                              })
                              .map((map) => {
                                const productName = inventory.find(p => p.sku === map.internalSku)?.name || 'Desconocido';
                                return (
                                  <TableRow key={map.id} className="hover:bg-white/10 border-b border-white/5">
                                    <TableCell className="px-6 py-4 font-mono font-bold text-xs text-slate-400">
                                      {map.internalSku}
                                    </TableCell>
                                    <TableCell className="font-bold text-foreground text-xs">{productName}</TableCell>
                                    <TableCell>
                                      <Badge className="bg-amber-500/10 text-amber-400 border border-amber-500/20 font-mono font-black text-[10px]">
                                        {map.supplierCode}
                                      </Badge>
                                    </TableCell>
                                    <TableCell className="px-4 text-center">
                                      <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-300 hover:text-rose-500" onClick={() => handleDeleteSupplierMapping(map.supplierCode)}>
                                        <Trash2 size={14} />
                                      </Button>
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                        </TableBody>
                      </Table>
                    </ScrollArea>
                  </Card>
                </div>
              </div>
            </TabsContent>
            </Tabs>
          </TabsContent>



          <TabsContent value="auditoria" className="space-y-4 outline-none">
            <Tabs defaultValue="toma-fisica" className="w-full space-y-4">
              <TabsList className="bg-muted border border-border rounded-xl p-1 mb-4 flex w-fit overflow-x-auto">
                <TabsTrigger value="toma-fisica" className="rounded-lg text-xs font-bold data-[state=active]:bg-blue-600 data-[state=active]:text-white">Toma Física</TabsTrigger>
                <TabsTrigger value="config" className="rounded-lg text-xs font-bold data-[state=active]:bg-blue-600 data-[state=active]:text-white">Mapeo de Bodegas</TabsTrigger>
              </TabsList>
              <TabsContent value="toma-fisica" className="space-y-0 outline-none animate-in fade-in duration-300">
              {/* Container estilo hoja de cálculo neón oscuro */}
              <div
                style={{ background: 'linear-gradient(135deg, #0b0d19 0%, #0f1128 60%, #0b0f24 100%)' }}
                className="rounded-2xl border border-slate-800/60 overflow-hidden shadow-2xl shadow-black/60"
              >
                {/* ── Barra de herramientas superior ── */}
                <div
                  style={{ background: 'rgba(15,17,40,0.95)', borderBottom: '1px solid rgba(99,102,241,0.20)' }}
                  className="px-5 py-4 flex flex-wrap items-center gap-3"
                >
                  {/* Título */}
                  <div className="flex items-center gap-2 mr-2">
                    <div style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', boxShadow: '0 0 12px rgba(99,102,241,0.5)' }}
                      className="p-1.5 rounded-lg">
                      <ClipboardList size={15} className="text-white" />
                    </div>
                    <div>
                      <p className="text-[11px] font-black text-white tracking-wide leading-none">TOMA FÍSICA</p>
                      <p className="text-[9px] text-indigo-400/70 font-medium mt-0.5">Hoja de Conteo de Inventario</p>
                    </div>
                  </div>

                  {/* Bodega a auditar (filtrada según usuario) */}
                  <div className="flex items-center gap-2 border border-slate-700/60 rounded-xl px-3 py-1.5 bg-slate-900/60">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Bodega</span>
                    {restrictedWarehouseId ? (
                      <span className="text-[11px] font-black text-emerald-400">
                        {warehouses?.find((w: any) => w.id === restrictedWarehouseId)?.name || 'Mi Bodega Asignada'}
                      </span>
                    ) : (
                      <select
                        value={tomaFisicaWarehouseId}
                        onChange={(e) => {
                          const nextWh = e.target.value;
                          setTomaFisicaWarehouseId(nextWh);
                          void fetchTomaFisicaItems(nextWh);
                        }}
                        className="bg-slate-900 text-[11px] font-bold text-cyan-400 border-none outline-none cursor-pointer"
                      >
                        <option value="ALL">Todas (Consolidado)</option>
                        {(warehouses || []).map((w: any) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Fecha de corte */}
                  <div className="flex items-center gap-2 border border-slate-700/60 rounded-xl px-3 py-1.5 bg-slate-900/60">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Fecha Corte</span>
                    <input
                      type="date"
                      value={tomaFisicaFechaCorte}
                      onChange={e => setTomaFisicaFechaCorte(e.target.value)}
                      className="bg-transparent text-[11px] font-bold text-cyan-400 border-none outline-none cursor-pointer"
                    />
                  </div>

                  {/* Buscador */}
                  <div className="flex-1 min-w-[180px] max-w-xs flex items-center gap-2 border border-slate-700/60 rounded-xl px-3 py-1.5 bg-slate-900/60">
                    <Search size={12} className="text-slate-500 shrink-0" />
                    <input
                      type="text"
                      placeholder="Buscar SKU o producto..."
                      value={tomaFisicaSearch}
                      onChange={e => setTomaFisicaSearch(e.target.value)}
                      className="bg-transparent text-[11px] text-white placeholder:text-slate-600 border-none outline-none w-full"
                    />
                  </div>

                  {/* Botón recargar */}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => fetchTomaFisicaItems()}
                    disabled={loadingTomaFisica}
                    className="h-8 px-3 text-slate-400 hover:text-cyan-400 hover:bg-cyan-400/10 rounded-xl border border-slate-700/50 text-[10px] font-bold gap-1.5 transition-all"
                  >
                    {loadingTomaFisica
                      ? <Loader2 size={12} className="animate-spin" />
                      : <ArrowRight size={12} className="rotate-[-90deg]" />}
                    Recargar
                  </Button>

                  {/* Spacer */}
                  <div className="flex-1" />

                  {/* Contador de ítems */}
                  <div className="text-[10px] font-bold text-slate-500">
                    {tomaFisicaFiltered.length} de {tomaFisicaGrid.length} ítems
                  </div>

                  {/* Botón Finalizar Conteo */}
                  <Button
                    onClick={handleFinalizarConteo}
                    disabled={tomaFisicaSaving || loadingTomaFisica}
                    className="h-9 px-5 font-black text-[11px] rounded-xl gap-2 transition-all active:scale-95"
                    style={{
                      background: tomaFisicaSaving
                        ? 'rgba(99,102,241,0.3)'
                        : 'linear-gradient(135deg,#6366f1,#8b5cf6)',
                      boxShadow: '0 0 20px rgba(99,102,241,0.45)',
                      color: 'white'
                    }}
                  >
                    {tomaFisicaSaving
                      ? <><Loader2 size={13} className="animate-spin" /> Guardando...</>
                      : isBlindCountMode
                        ? <><Lock size={13} /> ENVIAR CONTEO CIEGO</>
                        : <><Save size={13} /> FINALIZAR CONTEO</>
                    }
                  </Button>
                </div>

                {/* ── Banda de estadísticas en tiempo real ── */}
                <div
                  style={{ background: 'rgba(11,13,25,0.8)', borderBottom: '1px solid rgba(30,41,59,0.8)' }}
                  className="px-5 py-2 flex items-center gap-6 overflow-x-auto"
                >
                  {isBlindCountMode && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-black shrink-0">
                      <Lock size={11} /> CONTEO CIEGO ACTIVO (Stock del sistema oculto · Requiere PIN de Supervisor)
                    </span>
                  )}
                  {(isBlindCountMode
                    ? [
                        {
                          label: 'Contados',
                          value: tomaFisicaStats.contados,
                          color: '#6366f1',
                          bg: 'rgba(99,102,241,0.12)',
                          glow: 'rgba(99,102,241,0.35)'
                        },
                        {
                          label: 'Total Catálogo',
                          value: tomaFisicaGrid.length,
                          color: '#38bdf8',
                          bg: 'rgba(56,189,248,0.08)',
                          glow: 'transparent'
                        }
                      ]
                    : [
                        {
                          label: 'Contados',
                          value: tomaFisicaStats.contados,
                          color: '#6366f1',
                          bg: 'rgba(99,102,241,0.12)',
                          glow: 'rgba(99,102,241,0.35)'
                        },
                        {
                          label: 'Sobrantes ▲',
                          value: tomaFisicaStats.sobrantes,
                          color: '#10b981',
                          bg: 'rgba(16,185,129,0.10)',
                          glow: 'rgba(16,185,129,0.30)'
                        },
                        {
                          label: 'Faltantes ▼',
                          value: tomaFisicaStats.faltantes,
                          color: '#f43f5e',
                          bg: 'rgba(244,63,94,0.10)',
                          glow: 'rgba(244,63,94,0.30)'
                        },
                        {
                          label: 'Sin Diferencia ●',
                          value: tomaFisicaStats.exactos,
                          color: '#94a3b8',
                          bg: 'rgba(148,163,184,0.08)',
                          glow: 'transparent'
                        },
                        {
                          label: 'Total Catálogo',
                          value: tomaFisicaGrid.length,
                          color: '#38bdf8',
                          bg: 'rgba(56,189,248,0.08)',
                          glow: 'transparent'
                        }
                      ]
                  ).map(stat => (
                    <div key={stat.label} className="flex items-center gap-2 shrink-0">
                      <div
                        style={{ background: stat.bg, border: `1px solid ${stat.color}30`, boxShadow: `0 0 8px ${stat.glow}` }}
                        className="px-2.5 py-0.5 rounded-lg"
                      >
                        <span style={{ color: stat.color }} className="text-base font-black tabular-nums">
                          {stat.value}
                        </span>
                      </div>
                      <span className="text-[9px] font-bold uppercase tracking-widest text-slate-600">{stat.label}</span>
                    </div>
                  ))}
                </div>

                {/* ── Cabecera de columnas tipo Excel ── */}
                <div
                  style={{
                    gridTemplateColumns: isBlindCountMode
                      ? '48px 120px 1fr 160px'
                      : '48px 120px 1fr 110px 150px 110px',
                    background: 'rgba(15,17,40,0.98)',
                    borderBottom: '1px solid rgba(30,41,59,1)',
                    display: 'grid',
                    gap: 0,
                  }}
                  className="sticky top-0 z-10"
                >
                  {/* Número de fila */}
                  <div className="px-3 py-2.5 text-center border-r border-slate-800/80">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-600">#</span>
                  </div>
                  {/* SKU */}
                  <div className="px-3 py-2.5 border-r border-slate-800/80">
                    <span
                      style={{ color: '#38bdf8', textShadow: '0 0 10px rgba(56,189,248,0.6)' }}
                      className="text-[9px] font-black uppercase tracking-widest"
                    >
                      SKU
                    </span>
                  </div>
                  {/* Descripción */}
                  <div className="px-4 py-2.5 border-r border-slate-800/80">
                    <span
                      style={{ color: '#38bdf8', textShadow: '0 0 10px rgba(56,189,248,0.6)' }}
                      className="text-[9px] font-black uppercase tracking-widest"
                    >
                      Descripción del Producto / Ubicación
                    </span>
                  </div>
                  {/* Sistema (oculto en Conteo Ciego) */}
                  {!isBlindCountMode && (
                    <div className="px-3 py-2.5 text-right border-r border-slate-800/80">
                      <span
                        style={{ color: '#818cf8', textShadow: '0 0 8px rgba(129,140,248,0.5)' }}
                        className="text-[9px] font-black uppercase tracking-widest"
                      >
                        Sistema
                      </span>
                    </div>
                  )}
                  {/* Conteo Real */}
                  <div className={`px-3 py-2.5 text-center ${!isBlindCountMode ? 'border-r border-slate-800/80' : ''}`}>
                    <span
                      style={{ color: '#34d399', textShadow: '0 0 10px rgba(52,211,153,0.6)' }}
                      className="text-[9px] font-black uppercase tracking-widest"
                    >
                      ✏ Conteo Físico
                    </span>
                  </div>
                  {/* Diferencia (oculta en Conteo Ciego) */}
                  {!isBlindCountMode && (
                    <div className="px-3 py-2.5 text-right">
                      <span
                        style={{ color: '#f59e0b', textShadow: '0 0 8px rgba(245,158,11,0.5)' }}
                        className="text-[9px] font-black uppercase tracking-widest"
                      >
                        Δ Diferencia
                      </span>
                    </div>
                  )}
                </div>

                {/* ── Cuerpo de la hoja de cálculo ── */}
                <div className="overflow-y-auto" style={{ maxHeight: '58vh' }}>
                  {loadingTomaFisica ? (
                    <div className="flex flex-col items-center justify-center py-24 gap-4">
                      <Loader2 size={36} className="animate-spin text-indigo-500" style={{ filter: 'drop-shadow(0 0 12px rgba(99,102,241,0.7))' }} />
                      <p className="text-[11px] text-slate-500 font-bold tracking-wider">Cargando catálogo desde Supabase...</p>
                    </div>
                  ) : tomaFisicaFiltered.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 gap-3">
                      <Package size={40} className="text-slate-700" />
                      <p className="text-[12px] text-slate-600 font-bold">
                        {tomaFisicaSearch ? 'Sin resultados para tu búsqueda.' : 'No hay productos en el catálogo.'}
                      </p>
                    </div>
                  ) : (
                    tomaFisicaFiltered.map((row, idx) => {
                      const tieneConteo = row.conteoReal !== '';
                      const difNumerica = tieneConteo ? row.diferencia : null;
                      const esSobrante = difNumerica !== null && difNumerica > 0;
                      const esFaltante = difNumerica !== null && difNumerica < 0;
                      const esExacto   = difNumerica !== null && difNumerica === 0;

                      const colorDif = esSobrante ? '#10b981' : esFaltante ? '#f43f5e' : esExacto ? '#94a3b8' : '#334155';
                      const glowDif  = esSobrante ? 'rgba(16,185,129,0.5)' : esFaltante ? 'rgba(244,63,94,0.5)' : 'transparent';

                      return (
                        <div
                          key={row.sku}
                          className="grid gap-0 border-b transition-colors duration-100 group"
                          style={{
                            gridTemplateColumns: isBlindCountMode
                              ? '48px 120px 1fr 160px'
                              : '48px 120px 1fr 110px 150px 110px',
                            borderColor: 'rgba(30,41,59,0.6)',
                            background: tieneConteo
                              ? `rgba(15,17,40,0.9)`
                              : idx % 2 === 0 ? 'rgba(11,13,25,0.6)' : 'rgba(15,17,40,0.4)'
                          }}
                          onMouseEnter={e => {
                            (e.currentTarget as HTMLDivElement).style.background = 'rgba(99,102,241,0.06)';
                          }}
                          onMouseLeave={e => {
                            (e.currentTarget as HTMLDivElement).style.background = tieneConteo
                              ? 'rgba(15,17,40,0.9)'
                              : idx % 2 === 0 ? 'rgba(11,13,25,0.6)' : 'rgba(15,17,40,0.4)';
                          }}
                        >
                          {/* Número de fila */}
                          <div className="flex items-center justify-center px-2 py-2.5 border-r border-slate-800/40">
                            <span className="text-[9px] font-mono text-slate-700 tabular-nums">
                              {(idx + 1).toString().padStart(3, '0')}
                            </span>
                          </div>

                          {/* SKU */}
                          <div className="flex items-center px-3 py-2.5 border-r border-slate-800/40">
                            <span
                              className="text-[10px] font-mono font-black truncate"
                              style={{ color: '#38bdf8', textShadow: tieneConteo ? '0 0 8px rgba(56,189,248,0.4)' : 'none' }}
                            >
                              {row.sku}
                            </span>
                          </div>

                          {/* Descripción + Ubicación */}
                          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-r border-slate-800/40 min-w-0">
                            <span className="text-[11px] text-slate-300 font-medium truncate group-hover:text-white transition-colors">
                              {row.name}
                            </span>
                            {row.location && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[9px] font-bold shrink-0">
                                <MapPin size={9} /> {row.location}
                              </span>
                            )}
                          </div>

                          {/* Sistema (oculto en Conteo Ciego) */}
                          {!isBlindCountMode && (
                            <div className="flex items-center justify-end px-3 py-2.5 border-r border-slate-800/40">
                              <span className="text-[11px] font-bold tabular-nums text-slate-400">
                                {row.sistemaStock}
                              </span>
                            </div>
                          )}

                          {/* Conteo Real (Editable) */}
                          <div className={`flex items-center justify-center px-2 py-1.5 ${!isBlindCountMode ? 'border-r border-slate-800/40' : ''}`}>
                            <input
                              id={`conteo-${row.sku}`}
                              type="number"
                              min="0"
                              step="1"
                              placeholder="—"
                              value={row.conteoReal}
                              onChange={e => handleConteoRealChange(row.sku, e.target.value)}
                              className="w-full h-7 text-center text-[12px] font-black rounded-lg border outline-none tabular-nums transition-all"
                              style={{
                                background: tieneConteo
                                  ? 'rgba(52,211,153,0.08)'
                                  : 'rgba(30,41,59,0.5)',
                                border: tieneConteo
                                  ? '1px solid rgba(52,211,153,0.35)'
                                  : '1px solid rgba(30,41,59,0.8)',
                                color: tieneConteo ? '#34d399' : '#64748b',
                                boxShadow: tieneConteo ? '0 0 8px rgba(52,211,153,0.2)' : 'none',
                              }}
                              onFocus={e => {
                                (e.target as HTMLInputElement).style.border = '1px solid rgba(52,211,153,0.7)';
                                (e.target as HTMLInputElement).style.boxShadow = '0 0 12px rgba(52,211,153,0.35)';
                              }}
                              onBlur={e => {
                                const hasVal = (e.target as HTMLInputElement).value !== '';
                                (e.target as HTMLInputElement).style.border = hasVal
                                  ? '1px solid rgba(52,211,153,0.35)'
                                  : '1px solid rgba(30,41,59,0.8)';
                                (e.target as HTMLInputElement).style.boxShadow = hasVal ? '0 0 8px rgba(52,211,153,0.2)' : 'none';
                              }}
                            />
                          </div>

                          {/* Diferencia (oculta en Conteo Ciego) */}
                          {!isBlindCountMode && (
                            <div className="flex items-center justify-end px-3 py-2.5">
                              {tieneConteo ? (
                                <span
                                  className="text-[12px] font-black tabular-nums"
                                  style={{
                                    color: colorDif,
                                    textShadow: `0 0 10px ${glowDif}`,
                                  }}
                                >
                                  {esSobrante ? '+' : ''}{row.diferencia}
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold text-slate-800">—</span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Modal de Autorización con PIN de Supervisor para Conteo Ciego */}
                <Dialog open={showTomaPinDialog} onOpenChange={setShowTomaPinDialog}>
                  <DialogContent className="sm:max-w-md rounded-2xl">
                    <DialogHeader>
                      <DialogTitle className="text-sm font-black flex items-center gap-2">
                        <ShieldCheck size={16} className="text-indigo-500" />
                        Confirmar Conteo Físico Ciego ({tomaFisicaStats.contados} ítems)
                      </DialogTitle>
                      <DialogDescription className="text-xs">
                        Tu usuario opera en modo Conteo Ciego. Un Supervisor/Administrador puede aprobarlo ahora con su PIN Interno, o puedes enviarlo como pendiente de revisión.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                      <div className="space-y-1.5">
                        <Label className="text-[11px] font-bold">PIN Interno de Supervisor (opcional para aprobar al instante)</Label>
                        <Input
                          type="password"
                          maxLength={8}
                          value={supervisorPinInput}
                          onChange={(e) => setSupervisorPinInput(e.target.value)}
                          placeholder="••••"
                          className="h-10 text-center font-mono text-base tracking-[6px]"
                        />
                      </div>
                    </div>
                    <DialogFooter className="flex-col sm:flex-row gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={tomaFisicaSaving}
                        onClick={() => executeSaveTomaFisica({ status: 'PENDIENTE_APROBACION' })}
                        className="h-9 rounded-xl text-xs font-bold"
                      >
                        Guardar Pendiente de Revisión
                      </Button>
                      <Button
                        type="button"
                        disabled={tomaFisicaSaving || supervisorPinInput.trim().length < 4}
                        onClick={handleApproveBlindCountWithPin}
                        className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
                      >
                        <Lock size={13} /> Aprobar con PIN
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {/* ── Barra de pie / resumen ── */}
                <div
                  style={{ background: 'rgba(10,12,22,0.95)', borderTop: '1px solid rgba(30,41,59,0.8)' }}
                  className="px-5 py-3 flex flex-wrap items-center gap-4"
                >
                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-600">Leyenda:</span>
                  {[
                    { color: '#34d399', glow: 'rgba(52,211,153,0.5)', label: 'Conteo ingresado' },
                    { color: '#10b981', glow: 'rgba(16,185,129,0.4)', label: 'Sobrante (+)' },
                    { color: '#f43f5e', glow: 'rgba(244,63,94,0.4)',  label: 'Faltante (−)' },
                    { color: '#94a3b8', glow: 'transparent',           label: 'Sin diferencia' },
                  ].map(l => (
                    <div key={l.label} className="flex items-center gap-1.5">
                      <div
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: l.color, boxShadow: `0 0 6px ${l.glow}` }}
                      />
                      <span className="text-[9px] text-slate-600 font-medium">{l.label}</span>
                    </div>
                  ))}
                  <div className="flex-1" />
                  <span className="text-[9px] text-slate-700 font-mono">
                    Fórmula: <span className="text-indigo-500">Δ = Conteo Real − Sistema</span>
                  </span>
                </div>
              </div>
            </TabsContent>
              <TabsContent value="config" className="space-y-6 outline-none">
             <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
               
               {/* Columna Izquierda: Crear Bodega y Vincular Producto */}
               <div className="lg:col-span-4 space-y-6">
                 {/* Tarjeta 1: Acceso Directo al Centro Unificado de Bodegas y Cajas */}
                 <Card className="bg-card border-indigo-500/30 shadow-sm rounded-2xl h-fit">
                   <CardHeader className="p-5">
                     <CardTitle className="text-sm font-bold flex items-center gap-2">
                       <Warehouse size={16} className="text-indigo-500" /> Administración de Bodegas y Cajas
                     </CardTitle>
                     <CardDescription className="text-xs">
                       La creación, edición y vínculo de Sucursales, Bodegas y Cajas POS ahora está centralizada en la pestaña superior <strong>2. Bodegas, Sucursales y Cajas</strong>.
                     </CardDescription>
                   </CardHeader>
                   <CardContent className="p-5 pt-0 space-y-3">
                     <Button
                       type="button"
                       onClick={() => router.push('/logistica?tab=bodegas')}
                       className="w-full bg-indigo-600 hover:bg-indigo-700 font-bold rounded-xl text-xs text-white h-10"
                     >
                       Ir a Bodegas, Sucursales y Cajas →
                     </Button>
                     <div className="pt-1">
                       <Label className="text-[9px] font-black uppercase text-muted-foreground block mb-1.5">
                         Bodegas Activas ({warehouses?.length || 0})
                       </Label>
                       <div className="flex flex-wrap gap-1.5">
                         {warehouses?.map((wh: any) => (
                           <Badge key={wh.id} variant="outline" className="text-[10px]">
                             {wh.name}
                           </Badge>
                         ))}
                       </div>
                     </div>
                   </CardContent>
                 </Card>

                 {/* Tarjeta 2: Vincular Producto a Bodega */}
                 <Card className="bg-card border-border shadow-sm rounded-2xl h-fit">
                   <CardHeader className="p-5">
                     <CardTitle className="text-sm font-bold flex items-center gap-2">
                       <Link2 size={16} className="text-blue-600" /> Vincular Producto a Bodega
                     </CardTitle>
                     <CardDescription className="text-xs">Establezca que un producto de tu catálogo pertenece a una bodega.</CardDescription>
                   </CardHeader>
                   <CardContent className="p-5 pt-0">
                     <form onSubmit={handleLinkProductToWarehouse} className="space-y-4">
                       <div className="space-y-1.5">
                         <Label className="text-[9px] font-bold uppercase text-slate-400">Seleccionar Bodega</Label>
                         <Select 
                           value={linkForm.warehouseName}
                           onValueChange={(val) => setLinkForm({ ...linkForm, warehouseName: val })}
                         >
                           <SelectTrigger className="h-10 bg-background border-input rounded-xl text-xs font-bold">
                             <SelectValue placeholder="Seleccione..." />
                           </SelectTrigger>
                           <SelectContent>
                             {warehouses?.map(w => (
                               <SelectItem key={w.id} value={w.name} className="text-xs">{w.name}</SelectItem>
                             ))}
                           </SelectContent>
                         </Select>
                       </div>

                       <div className="space-y-1.5">
                         <Label className="text-[9px] font-bold uppercase text-slate-400">Seleccionar Producto</Label>
                         <Select 
                           value={linkForm.productSku}
                           onValueChange={(val) => setLinkForm({ ...linkForm, productSku: val })}
                         >
                           <SelectTrigger className="h-10 bg-background border-input rounded-xl text-xs font-bold">
                             <SelectValue placeholder="Seleccione SKU..." />
                           </SelectTrigger>
                           <SelectContent>
                             {inventory?.map(p => (
                               <SelectItem key={p.id} value={p.sku} className="text-xs">{p.sku} - {p.name}</SelectItem>
                             ))}
                           </SelectContent>
                         </Select>
                       </div>

                       <div className="space-y-1.5">
                         <Label className="text-[9px] font-bold uppercase text-slate-400">Stock Inicial en esta Bodega</Label>
                         <Input 
                           type="number"
                           value={linkForm.initialStock}
                           onChange={e => setLinkForm({ ...linkForm, initialStock: e.target.value })}
                           className="bg-background border-input h-10 text-xs font-black text-blue-600 dark:text-blue-400"
                         />
                       </div>

                       <Button 
                         type="submit" 
                         className="w-full h-10 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs"
                         disabled={loading}
                       >
                         {loading ? <Loader2 className="animate-spin mr-2" /> : <CheckCircle2 className="mr-2" size={14} />}
                         ASIGNAR A BODEGA
                       </Button>
                     </form>
                   </CardContent>
                 </Card>
               </div>

               {/* Columna Derecha: Vista de Productos por Bodega */}
               <div className="lg:col-span-8 space-y-4">
                 <Card className="p-4 bg-card border-border shadow-sm border shadow-sm rounded-2xl flex justify-between items-center">
                   <div className="space-y-1">
                     <Label className="text-[9px] font-black uppercase text-slate-400">Ver Productos en Bodega</Label>
                     <Select value={selectedWhView} onValueChange={setSelectedWhView}>
                       <SelectTrigger className="w-52 h-9 text-xs rounded-xl bg-background border-input font-bold">
                         <SelectValue />
                       </SelectTrigger>
                       <SelectContent>
                         <SelectItem value="Todas" className="text-xs">Consolidado (Todas)</SelectItem>
                         {warehouses?.map(w => (
                           <SelectItem key={w.id} value={w.name} className="text-xs">{w.name}</SelectItem>
                         ))}
                       </SelectContent>
                     </Select>
                   </div>
                   <div className="text-right">
                     <span className="text-[10px] font-black uppercase text-slate-400 block">Total Ítems en esta Vista</span>
                     <Badge className="bg-blue-600 text-white font-bold h-6 text-xs">{productsInSelectedWarehouse.length} productos</Badge>
                   </div>
                 </Card>

                 <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                   <ScrollArea className="h-[480px]">
                     <Table>
                       <TableHeader className="bg-white/10 border-b border-white/10 sticky top-0 z-10 shadow-sm">
                         <TableRow>
                           <TableHead className="px-6 text-[10px] font-black uppercase">SKU</TableHead>
                           <TableHead className="text-[10px] font-black uppercase">Descripción del Producto</TableHead>
                           <TableHead className="text-center text-[10px] font-black uppercase">Stock Bodega</TableHead>
                           <TableHead className="w-10"></TableHead>
                         </TableRow>
                       </TableHeader>
                       <TableBody>
                         {productsInSelectedWarehouse.length === 0 ? (
                           <TableRow>
                             <TableCell colSpan={4} className="text-center py-24 text-slate-400 italic text-xs">
                               No hay productos asignados a la bodega '{selectedWhView}'.
                             </TableCell>
                           </TableRow>
                         ) : productsInSelectedWarehouse.map((item) => {
                           const qtyInWh = selectedWhView === 'Todas' ? item.quantity : (item.bodegas?.[selectedWhView] || 0);
                           return (
                             <TableRow key={item.id} className="hover:bg-white/10 border-b border-white/5">
                               <TableCell className="px-6 py-4 font-mono font-bold text-xs text-slate-600 dark:text-muted-foreground">
                                 {item.sku}
                               </TableCell>
                               <TableCell className="font-bold text-foreground text-xs">{item.name}</TableCell>
                               <TableCell className="text-center">
                                 <Badge className={`font-black text-[10px] h-6 ${qtyInWh <= 0 ? 'bg-rose-50 text-rose-600 border-rose-100' : 'bg-emerald-50 text-emerald-600 border-emerald-100'}`} variant="outline">
                                   {qtyInWh} un.
                                 </Badge>
                               </TableCell>
                               <TableCell className="px-4">
                                 {selectedWhView !== 'Todas' && (
                                   <Button 
                                     variant="ghost" 
                                     size="icon" 
                                     className="h-8 w-8 text-slate-300 hover:text-rose-500 rounded-md" 
                                     onClick={() => handleUnlinkProductFromWarehouse(item.id, selectedWhView)}
                                   >
                                     <Trash2 size={13} />
                                   </Button>
                                 )}
                               </TableCell>
                             </TableRow>
                           );
                         })}
                       </TableBody>
                     </Table>
               </ScrollArea>
                 </Card>
               </div>

             </div>
            </TabsContent>
            </Tabs>
          </TabsContent>
         {/* TAB MAESTRO CON INTEGRACIÓN DE CÓDIGOS DE EMPRESAS */}
          

          {/* TAB PRECIOS / PRODUCTO */}
          
 
           {/* TAB ENTRADAS */}
           
 
           {/* TAB BODEGAS CON GESTIÓN, ASOCIACIÓN Y VISTA DE STOCK */}
           

            {/* TAB CARGA MASIVA DE EXCEL/CSV */}
            

            {/* TAB KARDEX DE ALMACEN */}
            

            {/* TAB VINCULAR PROVEEDOR */}
            

            {/* TAB TOMA FISICA - HOJA DE CÁLCULO REACTIVA */}
            
          </Tabs>
        </div>
      </div>
    );
}

