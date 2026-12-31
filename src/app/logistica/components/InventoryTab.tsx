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
  ShieldCheck,
  FolderKanban,
  Pencil,
  AlertTriangle,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { cacheOfflineCatalog, getOfflineCatalog } from '@/lib/offline-pos';
import { scoreSmartMatch } from '@/lib/smart-search';
import { useUser } from '@/supabase/use-user';
import { verifySecurityPin } from '@/lib/credit-authorization';
import {
  DEFAULT_INVENTORY_CATEGORIES,
  deleteInventoryCategory,
  loadInventoryCategories,
  renameInventoryCategory,
  saveInventoryCategories,
} from '@/lib/physical-count';
import DailyPhysicalCountPanel from './DailyPhysicalCountPanel';
import { CodeMappingUnifiedPanel } from './CodeMappingUnifiedPanel';
import { CatalogAndCategoriesPanel } from './CatalogAndCategoriesPanel';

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
import { useTenantPlan } from '@/contexts/TenantPlanContext';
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
  const { isSubTabVisible } = useTenantPlan();
  const showExistenciasSubTab = config?.['inventory_existencia'] !== false && isSubTabVisible('logistica_existencias');
  const showCatalogoSubTab = config?.['inventory_maestro'] !== false && isSubTabVisible('logistica_catalogo');
  const showTomaFisicaSubTab = config?.['inventory_toma_fisica'] !== false && isSubTabVisible('logistica_toma_fisica');
  const showVinculacionSubTab = isSubTabVisible('logistica_vinculacion_codigos');
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAllInventory, setShowAllInventory] = useState(false);
  const [companySearchTerm, setCompanySearchTerm] = useState('');
  const [selectedWarehouse, setSelectedWarehouse] = useState('Todas');
  const [maestroSubTab, setMaestroSubTab] = useState<'catalogo' | 'empresas'>('catalogo');
  const [catalogInnerTab, setCatalogInnerTab] = useState<string>('maestro');
  const [dynamicCategories, setDynamicCategories] = useState<string[]>(DEFAULT_INVENTORY_CATEGORIES);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('ALL');
  const [stockStatusFilter, setStockStatusFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW' | 'OUT'>('ALL');
  const [showCategoriesModal, setShowCategoriesModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryOld, setEditingCategoryOld] = useState<string | null>(null);
  const [editingCategoryNew, setEditingCategoryNew] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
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
      await supabase.from('inventory_stock').delete().neq('sku', '');
      const { error } = await supabase.from('inventory').delete().neq('sku', '');
      if (error) throw error;
      try { localStorage.removeItem('nexway_inventory'); } catch {}
      toast({ title: "Catálogo Limpiado", description: `Autorizado por ${pinCheck.authorizedByName}. Se eliminaron los códigos del catálogo.` });
      await loadSupabaseData();
      window.dispatchEvent(new Event('nexway:inventory-updated'));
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
  const [offlineSnapshotTime, setOfflineSnapshotTime] = useState<string | null>(null);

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

      // 2. Obtener productos maestro desde Supabase (sin inyectar productos demo fantasma en bases nuevas)
      let invList = await fetchAllRows('inventory', 'sku');

      if ((!invList || invList.length === 0) && typeof window !== 'undefined') {
        try {
          const localInvStr = localStorage.getItem('nexway_inventory');
          if (localInvStr) {
            const parsed = JSON.parse(localInvStr);
            const demoSkus = new Set(DEMO_INVENTORY.map((d: any) => String(d.sku || '').trim().toUpperCase()));
            const isOnlyDemo =
              Array.isArray(parsed) &&
              parsed.length > 0 &&
              parsed.every((p: any) => demoSkus.has(String(p?.sku || '').trim().toUpperCase()));
            if (isOnlyDemo) {
              localStorage.removeItem('nexway_inventory');
            }
          }
        } catch {
          // ignore localStorage errors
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

      // Guardar copia local completa (existencias, bodegas y ubicaciones/pasillos) para modo contingencia/offline
      try {
        const sMap: Record<string, number> = {};
        mappedInventory.forEach((p: any) => {
          sMap[p.sku] = Number(p.quantity || 0);
        });
        cacheOfflineCatalog(mappedInventory, sMap, whList);
        setOfflineSnapshotTime(null);
      } catch {}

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
      const offlineCat = getOfflineCatalog();
      if (offlineCat.products.length > 0) {
        setInventory(offlineCat.products);
        if (offlineCat.warehouses.length > 0) {
          setWarehouses(prev => (prev.length > 0 ? prev : offlineCat.warehouses));
        }
        const snapTime = offlineCat.timestamp
          ? new Date(offlineCat.timestamp).toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })
          : 'Reciente';
        setOfflineSnapshotTime(snapTime);
        toast({
          title: 'Modo Sin Conexión · Copia Local Activa ⚡',
          description: `Mostrando ${offlineCat.products.length} productos y ubicaciones desde el respaldo local (${snapTime}).`
        });
      } else if (!err?.message?.includes('JWT expired')) {
        toast({
          variant: 'destructive',
          title: 'Error de Conexión',
          description: 'No se pudieron cargar los datos desde la nube de Supabase.'
        });
      }
    } finally {
      // 5. Obtener compras en tránsito (BMS) solo si hay red
      try {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          const { data: transitData, error: transitErr } = await supabase
            .from('purchases')
            .select('*, purchase_items(*)')
            .eq('status', 'PRE-PAGADO_EN_TRANSITO');

          if (!transitErr && transitData) {
            setTransitPurchases(transitData);
          }
        }
      } catch {}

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

  // Cargar datos en el montaje y refrescar si el POS sincronizó o descontó stock en modo offline
  useEffect(() => {
    loadSupabaseData();
    const handleInventoryUpdated = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        loadSupabaseData();
      }
    };
    const handleOfflineStockUpdated = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const offlineCat = getOfflineCatalog();
        if (offlineCat.products.length > 0) {
          setInventory(offlineCat.products);
        }
      }
    };
    window.addEventListener('nexway:inventory-updated', handleInventoryUpdated);
    window.addEventListener('nexway:offline-stock-updated', handleOfflineStockUpdated);
    window.addEventListener('online', handleInventoryUpdated);
    return () => {
      window.removeEventListener('nexway:inventory-updated', handleInventoryUpdated);
      window.removeEventListener('nexway:offline-stock-updated', handleOfflineStockUpdated);
      window.removeEventListener('online', handleInventoryUpdated);
    };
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

  // Sincronizar bodega por defecto en Toma Física y Existencias según usuario asignado o bodegas disponibles
  useEffect(() => {
    if (restrictedWarehouseId) {
      setTomaFisicaWarehouseId(restrictedWarehouseId);
      const assignedObj = (warehouses || []).find((w: any) => w.id === restrictedWarehouseId);
      if (assignedObj?.name) {
        setSelectedWarehouse(assignedObj.name);
        setSelectedWhView(assignedObj.name);
      }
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

  // --- LÓGICA DE CARGA MASIVA BLINDADA (CSV STREAMING + EXCEL + JSON) ---
  const bulkCancelRef = useRef<boolean>(false);
  const [bulkDuplicateCount, setBulkDuplicateCount] = useState<number>(0);
  const [bulkFailedRows, setBulkFailedRows] = useState<Array<{ sku: string; reason: string }>>([]);
  const [bulkHasStockCol, setBulkHasStockCol] = useState<boolean>(false);
  const [bulkStockWarehouseId, setBulkStockWarehouseId] = useState<string>('');
  const [bulkStockMode, setBulkStockMode] = useState<'REPLACE' | 'ADD'>('REPLACE');

  useEffect(() => {
    if (restrictedWarehouseId) {
      setBulkStockWarehouseId(restrictedWarehouseId);
    } else if (!bulkStockWarehouseId && warehouses.length > 0) {
      setBulkStockWarehouseId(warehouses[0].id);
    }
  }, [warehouses, restrictedWarehouseId, bulkStockWarehouseId]);

  const handleDownloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const plantillaData = [
      ['SKU', 'Descripción', 'Categoría', 'Costo', 'Precio', 'Existencias'],
      ['PROD-001', 'Producto ejemplo 1', 'General', 5.5, 9.95, 25],
      ['PROD-002', 'Producto ejemplo 2', 'Ferretería', 12.0, 19.5, 10],
    ];
    const ws = XLSX.utils.aoa_to_sheet(plantillaData);
    ws['!cols'] = [{ wch: 18 }, { wch: 40 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Productos');
    XLSX.writeFile(wb, 'plantilla_nexway_masiva.xlsx');
    toast({ title: 'Plantilla Excel descargada ✓', description: 'Revisa tu carpeta de descargas.' });
  };

  const handleDownloadCsvTemplate = () => {
    const csvContent =
      '\uFEFFSKU,DESCRIPCION,CATEGORIA,COSTO,PRECIO,EXISTENCIAS\n' +
      'PROD-001,Producto ejemplo 1,General,5.50,9.95,25\n' +
      'PROD-002,Producto ejemplo 2,Ferretería,12.00,19.50,10\n';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla_nexway_masiva_utf8.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    toast({ title: 'Plantilla CSV UTF-8 descargada ✓', description: 'Incluye columna EXISTENCIAS para cargar stock inicial.' });
  };

  const parseCsvLine = (line: string, delimiter: string): string[] => {
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  };

  const processBulkFile = async (file: File) => {
    setBulkFile(file);
    setBulkValidProducts([]);
    setBulkInvalidRows([]);
    setBulkFailedRows([]);
    setBulkDuplicateCount(0);
    setBulkHasStockCol(false);
    setBulkProgressPercent(0);
    setBulkProgressText('');

    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['xlsx', 'xls', 'csv', 'xlsm', 'json', 'ndjson', 'txt'].includes(extension)) {
      toast({
        variant: 'destructive',
        title: 'Formato no soportado',
        description: 'Usa .csv (recomendado para +10,000 filas), .xlsx, .xls o .json.',
      });
      return;
    }

    if (['xlsx', 'xls', 'xlsm'].includes(extension) && file.size > 15 * 1024 * 1024) {
      toast({
        title: 'Archivo Excel muy pesado (>15 MB)',
        description: 'Consejo: en Excel guárdalo como "CSV UTF-8 (.csv)" para evitar que el navegador se trabe.',
      });
    }

    try {
      const validTempMap = new Map<
        string,
        { sku: string; descripcion: string; category?: string; cost?: number; price?: number; stock?: number }
      >();
      const invalidTemp: any[] = [];
      let duplicatesFound = 0;
      let detectedStockCol = false;

      const pushRowObj = (
        rowNum: number,
        skuRaw: string,
        descRaw: string,
        catRaw?: string,
        costRaw?: any,
        priceRaw?: any,
        stockRaw?: any
      ) => {
        const cleanSku = String(skuRaw || '').trim().toUpperCase();
        if (!cleanSku) {
          if (invalidTemp.length < 200) invalidTemp.push({ row: rowNum, reason: 'SKU vacío' });
          return;
        }
        if (validTempMap.has(cleanSku)) duplicatesFound += 1;
        const cleanDesc = String(descRaw || '').trim() || 'Sin descripción';
        const cleanCat = String(catRaw || '').trim() || 'General';
        const parsedCost = parseFloat(String(costRaw ?? '').replace(/[^0-9.-]/g, ''));
        const parsedPrice = parseFloat(String(priceRaw ?? '').replace(/[^0-9.-]/g, ''));
        const hasStockVal = stockRaw !== undefined && stockRaw !== null && String(stockRaw).trim() !== '';
        const parsedStock = hasStockVal ? parseFloat(String(stockRaw).replace(/[^0-9.-]/g, '')) : NaN;
        validTempMap.set(cleanSku, {
          sku: cleanSku,
          descripcion: cleanDesc,
          category: cleanCat,
          cost: !Number.isNaN(parsedCost) && parsedCost >= 0 ? parsedCost : 0,
          price: !Number.isNaN(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
          stock: hasStockVal ? (!Number.isNaN(parsedStock) && parsedStock >= 0 ? parsedStock : 0) : undefined,
        });
      };

      // MODO 1: STREAMING LÍNEA POR LÍNEA PARA CSV / TXT (aguanta 100k–1M sin trabar RAM)
      if (extension === 'csv' || extension === 'txt') {
        setBulkProgressText('Leyendo CSV en modo streaming ultraligero...');
        const reader = file.stream().getReader();
        const decoder = new TextDecoder('utf-8');
        let leftover = '';
        let lineNo = 0;
        let delimiter = ',';
        let skuCol = 0;
        let descCol = 1;
        let catCol = -1;
        let costCol = -1;
        let priceCol = -1;
        let stockCol = -1;

        const handleLine = (rawLine: string) => {
          const line = rawLine.replace(/^\uFEFF/, '').trim();
          if (!line) return;
          lineNo += 1;
          if (lineNo === 1) {
            const semiCount = (line.match(/;/g) || []).length;
            const commaCount = (line.match(/,/g) || []).length;
            delimiter = semiCount > commaCount ? ';' : ',';
            const headers = parseCsvLine(line, delimiter).map((h) => h.toLowerCase());
            const sIdx = headers.findIndex((h) => h.includes('sku') || h.includes('codigo') || h.includes('código') || h.includes('ref'));
            const dIdx = headers.findIndex((h) => h.includes('descrip') || h.includes('nombre') || h.includes('detalle'));
            const cIdx = headers.findIndex((h) => h.includes('categ'));
            const coIdx = headers.findIndex((h) => h.includes('costo') || h.includes('cost'));
            const pIdx = headers.findIndex((h) => h.includes('precio') || h.includes('price') || h.includes('pvp'));
            const stIdx = headers.findIndex((h) => h.includes('existenc') || h.includes('stock') || h.includes('cantid') || h === 'qty');
            skuCol = sIdx !== -1 ? sIdx : 0;
            descCol = dIdx !== -1 ? dIdx : headers.length >= 2 && skuCol !== 1 ? 1 : -1;
            catCol = cIdx;
            costCol = coIdx;
            priceCol = pIdx;
            stockCol = stIdx;
            if (stIdx !== -1) detectedStockCol = true;
            return;
          }
          const cols = parseCsvLine(line, delimiter);
          pushRowObj(
            lineNo,
            cols[skuCol] || '',
            descCol !== -1 ? cols[descCol] || '' : '',
            catCol !== -1 ? cols[catCol] : undefined,
            costCol !== -1 ? cols[costCol] : undefined,
            priceCol !== -1 ? cols[priceCol] : undefined,
            stockCol !== -1 ? cols[stockCol] : undefined
          );
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          leftover += decoder.decode(value, { stream: true });
          const parts = leftover.split(/\r?\n/);
          leftover = parts.pop() || '';
          for (const part of parts) {
            handleLine(part);
          }
          if (lineNo % 5000 === 0 && lineNo > 0) {
            setBulkProgressText(`Leídas ${lineNo.toLocaleString()} líneas...`);
          }
        }
        if (leftover.trim()) handleLine(leftover);
      }
      // MODO 2: JSON / NDJSON (migraciones desde otro ERP)
      else if (extension === 'json' || extension === 'ndjson') {
        setBulkProgressText('Leyendo archivo JSON...');
        const text = await file.text();
        let arr: any[] = [];
        const trimmed = text.trim();
        if (trimmed.startsWith('[')) {
          const parsed = JSON.parse(trimmed);
          arr = Array.isArray(parsed) ? parsed : [];
        } else {
          arr = trimmed
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .map((l) => JSON.parse(l));
        }
        arr.forEach((obj, idx) => {
          const rawSt =
            obj?.existencias ??
            obj?.EXISTENCIAS ??
            obj?.existencia ??
            obj?.EXISTENCIA ??
            obj?.stock ??
            obj?.STOCK ??
            obj?.quantity ??
            obj?.cantidad ??
            obj?.CANTIDAD ??
            obj?.qty;
          if (rawSt !== undefined && rawSt !== null && String(rawSt).trim() !== '') {
            detectedStockCol = true;
          }
          pushRowObj(
            idx + 1,
            obj?.sku ?? obj?.SKU ?? obj?.codigo ?? obj?.CODIGO ?? '',
            obj?.name ?? obj?.nombre ?? obj?.descripcion ?? obj?.DESCRIPCION ?? '',
            obj?.category ?? obj?.categoria ?? obj?.CATEGORIA,
            obj?.cost ?? obj?.costo ?? obj?.COSTO,
            obj?.price ?? obj?.precio ?? obj?.PRECIO,
            rawSt
          );
        });
      }
      // MODO 3: EXCEL (.xlsx / .xls)
      else {
        setBulkProgressText('Leyendo libro Excel...');
        const XLSX = await import('xlsx');
        const buf = await file.arrayBuffer();
        const workbook = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: false });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' }) as any[][];
        if (!rows || rows.length < 2) {
          throw new Error('El archivo debe tener al menos una fila de encabezados y datos.');
        }
        const headersRaw = rows[0].map((c) => String(c).trim().toLowerCase());
        let skuCol = headersRaw.findIndex((h) => h.includes('sku') || h.includes('codigo') || h.includes('código') || h.includes('ref'));
        let descCol = headersRaw.findIndex((h) => h.includes('descrip') || h.includes('nombre') || h.includes('detalle'));
        const catCol = headersRaw.findIndex((h) => h.includes('categ'));
        const costCol = headersRaw.findIndex((h) => h.includes('costo') || h.includes('cost'));
        const priceCol = headersRaw.findIndex((h) => h.includes('precio') || h.includes('price') || h.includes('pvp'));
        const stockCol = headersRaw.findIndex((h) => h.includes('existenc') || h.includes('stock') || h.includes('cantid') || h === 'qty');
        if (skuCol === -1) skuCol = 0;
        if (descCol === -1 && headersRaw.length >= 2 && skuCol !== 1) descCol = 1;
        if (stockCol !== -1) detectedStockCol = true;

        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.length === 0) continue;
          pushRowObj(
            i + 1,
            row[skuCol] ?? '',
            descCol !== -1 ? row[descCol] ?? '' : '',
            catCol !== -1 ? row[catCol] : undefined,
            costCol !== -1 ? row[costCol] : undefined,
            priceCol !== -1 ? row[priceCol] : undefined,
            stockCol !== -1 ? row[stockCol] : undefined
          );
        }
      }

      const validTemp = Array.from(validTempMap.values());
      setBulkValidProducts(validTemp);
      setBulkInvalidRows(invalidTemp);
      setBulkDuplicateCount(duplicatesFound);
      setBulkHasStockCol(detectedStockCol);
      setBulkProgressText('');

      if (invalidTemp.length > 0) {
        toast({
          variant: 'destructive',
          title: 'Filas omitidas',
          description: `Se omitieron ${invalidTemp.length} filas por SKU vacío.`,
        });
      }
      toast({
        title: `Archivo listo (${validTemp.length.toLocaleString()} SKUs únicos) ✓`,
        description:
          duplicatesFound > 0
            ? `Se consolidaron automáticamente ${duplicatesFound.toLocaleString()} SKU(s) repetidos para evitar errores.`
            : 'Listo para enviar en lotes seguros de 500.',
      });
    } catch (err: any) {
      setBulkProgressText('');
      toast({ variant: 'destructive', title: 'Error al leer archivo', description: err?.message || 'Verifica el formato.' });
    }
  };

  const handleBulkUploadSubmit = async () => {
    if (bulkValidProducts.length === 0) return;
    bulkCancelRef.current = false;
    setIsSendingBulk(true);
    setBulkProgressPercent(0);
    setBulkFailedRows([]);

    const CHUNK_SIZE = 500;
    const totalChunks = Math.ceil(bulkValidProducts.length / CHUNK_SIZE);
    const targetWarehouseId = restrictedWarehouseId || bulkStockWarehouseId || warehouses[0]?.id || '';
    const shouldUploadStock = bulkHasStockCol && Boolean(targetWarehouseId);
    const targetWarehouseName = warehouses.find((w) => w.id === targetWarehouseId)?.name || 'Bodega';
    let successCount = 0;
    let stockUpdatedCount = 0;
    const failedList: Array<{ sku: string; reason: string }> = [];
    let cancelled = false;

    for (let i = 0; i < totalChunks; i++) {
      if (bulkCancelRef.current) {
        cancelled = true;
        break;
      }
      const chunk = bulkValidProducts.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      const percent = Math.round(((i + 1) / totalChunks) * 100);
      setBulkProgressPercent(percent);
      setBulkProgressText(`Enviando lote ${i + 1} de ${totalChunks} (${Math.min((i + 1) * CHUNK_SIZE, bulkValidProducts.length).toLocaleString()} / ${bulkValidProducts.length.toLocaleString()})...`);

      const fullPayload = chunk.map((p: any) => ({
        sku: p.sku.toUpperCase(),
        name: p.descripcion,
        category: p.category || 'General',
        cost: Number(p.cost || 0),
        price: Number(p.price || 0),
      }));

      let chunkOk = false;
      let lastErrMsg = '';
      for (let attempt = 1; attempt <= 3; attempt++) {
        let { error } = await supabase.from('inventory').upsert(fullPayload, { onConflict: 'sku' });
        if (error && (error.code === 'PGRST204' || /column|schema cache/i.test(error.message || ''))) {
          const minimalPayload = chunk.map((p: any) => ({
            sku: p.sku.toUpperCase(),
            name: p.descripcion,
            category: p.category || 'General',
            price: Number(p.price || 0),
          }));
          const retryMin = await supabase.from('inventory').upsert(minimalPayload, { onConflict: 'sku' });
          error = retryMin.error;
        }
        if (!error) {
          chunkOk = true;
          break;
        }
        lastErrMsg = error.message || 'Error de red/BD';
        if (attempt < 3) {
          setBulkProgressText(`Reintentando lote ${i + 1} (intento ${attempt + 1}/3)...`);
          await new Promise((r) => setTimeout(r, 700 * attempt));
        }
      }

      if (chunkOk) {
        successCount += chunk.length;

        if (shouldUploadStock) {
          const rowsWithStock = chunk.filter((p: any) => p.stock !== undefined);
          if (rowsWithStock.length > 0) {
            const existingQtyMap: Record<string, number> = {};
            if (bulkStockMode === 'ADD') {
              const skusInChunk = rowsWithStock.map((p: any) => p.sku.toUpperCase());
              const { data: currentStockRows } = await supabase
                .from('inventory_stock')
                .select('sku, quantity')
                .eq('warehouse_id', targetWarehouseId)
                .in('sku', skusInChunk);
              (currentStockRows || []).forEach((r: any) => {
                existingQtyMap[String(r.sku).toUpperCase()] = Number(r.quantity || 0);
              });
            }

            const stockPayload = rowsWithStock.map((p: any) => {
              const cleanSku = p.sku.toUpperCase();
              const incomingQty = Math.max(0, Number(p.stock || 0));
              const finalQty =
                bulkStockMode === 'ADD'
                  ? Number(((existingQtyMap[cleanSku] || 0) + incomingQty).toFixed(4))
                  : incomingQty;
              return {
                sku: cleanSku,
                warehouse_id: targetWarehouseId,
                quantity: finalQty,
              };
            });

            let stockOk = false;
            let stockErrMsg = '';
            for (let attempt = 1; attempt <= 3; attempt++) {
              const { error: stockErr } = await supabase
                .from('inventory_stock')
                .upsert(stockPayload, { onConflict: 'sku,warehouse_id' });
              if (!stockErr) {
                stockOk = true;
                break;
              }
              stockErrMsg = stockErr.message || 'Error al guardar existencias';
              if (attempt < 3) {
                setBulkProgressText(`Reintentando existencias lote ${i + 1} (intento ${attempt + 1}/3)...`);
                await new Promise((r) => setTimeout(r, 700 * attempt));
              }
            }

            if (stockOk) {
              stockUpdatedCount += stockPayload.length;
            } else {
              rowsWithStock.forEach((p: any) =>
                failedList.push({ sku: p.sku, reason: `Stock: ${stockErrMsg}` })
              );
            }
          }
        }
      } else {
        chunk.forEach((p: any) => failedList.push({ sku: p.sku, reason: lastErrMsg }));
      }
    }

    setIsSendingBulk(false);
    setBulkFailedRows(failedList);
    if (cancelled) {
      toast({
        title: 'Carga cancelada por el usuario',
        description: `Se alcanzaron a guardar ${successCount.toLocaleString()} productos antes de detener.`,
      });
      await loadSupabaseData();
    } else if (failedList.length === 0) {
      toast({
        title: 'Carga masiva completada ✓',
        description:
          stockUpdatedCount > 0
            ? `${successCount.toLocaleString()} productos y ${stockUpdatedCount.toLocaleString()} existencias guardadas en "${targetWarehouseName}".`
            : `${successCount.toLocaleString()} productos guardados en Supabase correctamente.`,
      });
      setBulkValidProducts([]);
      setBulkInvalidRows([]);
      setBulkDuplicateCount(0);
      setBulkHasStockCol(false);
      setBulkFile(null);
      if (bulkFileInputRef.current) bulkFileInputRef.current.value = '';
      await loadSupabaseData();
    } else {
      toast({
        variant: 'destructive',
        title: 'Carga parcial con errores',
        description: `${successCount.toLocaleString()} guardados, ${failedList.length.toLocaleString()} con error. Puedes descargar el reporte de errores.`,
      });
    }
  };

  const handleDownloadBulkErrorsExcel = async () => {
    if (bulkFailedRows.length === 0) return;
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(bulkFailedRows.map((r) => ({ SKU: r.sku, Motivo_Error: r.reason })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Errores_Carga');
    XLSX.writeFile(wb, `Errores_Carga_Masiva_${new Date().toISOString().slice(0, 10)}.xlsx`);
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

  const handleDeleteProduct = async (skuOrId: string) => {
    const cleanKey = String(skuOrId || '').trim();
    if (!cleanKey) return;

    const target = (inventory || []).find(
      (p: any) => String(p.sku || '') === cleanKey || String(p.id || '') === cleanKey
    );
    const targetSku = String(target?.sku || cleanKey).trim();
    const targetId = target?.id ? String(target.id).trim() : null;
    const targetName = target?.name ? `"${target.name}" (${targetSku})` : targetSku;

    if (typeof window !== 'undefined' && !window.confirm(`¿Eliminar permanentemente el producto ${targetName}?`)) {
      return;
    }

    try {
      // 1. Limpiar existencias y mapeos asociados (no bloqueante si no existen filas)
      if (targetSku) {
        await supabase.from('inventory_stock').delete().eq('sku', targetSku);
        await supabase.from('supplier_mappings').delete().eq('internal_sku', targetSku);
        await supabase.from('company_mappings').delete().eq('master_sku', targetSku);
      }

      // 2. Eliminar de la tabla maestro `inventory` intentando por `sku` y respaldo por `id`
      let deletedCount = 0;
      if (targetSku) {
        const { data: delBySku, error: errSku } = await supabase
          .from('inventory')
          .delete()
          .eq('sku', targetSku)
          .select('sku');
        if (errSku) throw errSku;
        deletedCount += Array.isArray(delBySku) ? delBySku.length : 0;
      }

      if (deletedCount === 0 && targetId && targetId !== targetSku) {
        const { data: delById, error: errId } = await supabase
          .from('inventory')
          .delete()
          .eq('id', targetId)
          .select('sku');
        if (errId) throw errId;
        deletedCount += Array.isArray(delById) ? delById.length : 0;
      }

      // 3. Limpiar también cualquier copia en caché local si existía
      if (typeof window !== 'undefined') {
        try {
          const localStr = localStorage.getItem('nexway_inventory');
          if (localStr) {
            const parsed = JSON.parse(localStr);
            if (Array.isArray(parsed)) {
              const filtered = parsed.filter(
                (p: any) => String(p?.sku || '') !== targetSku && String(p?.id || '') !== cleanKey
              );
              if (filtered.length === 0) {
                localStorage.removeItem('nexway_inventory');
              } else {
                localStorage.setItem('nexway_inventory', JSON.stringify(filtered));
              }
            }
          }
        } catch {
          // ignore
        }
      }

      setInventory((prev) =>
        prev.filter((p: any) => String(p.sku || '') !== targetSku && String(p.id || '') !== cleanKey)
      );
      toast({
        title: "Producto Eliminado",
        description: `${targetName} fue eliminado del catálogo.`,
      });
      await loadSupabaseData();
      window.dispatchEvent(new Event('nexway:inventory-updated'));
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Error al eliminar",
        description: e?.message || "No se pudo eliminar el producto.",
      });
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

  // Sincronizar categorías dinámicas con el inventario actual
  useEffect(() => {
    const usedCats = (inventory || [])
      .map((i: any) => String(i?.category || '').trim())
      .filter(Boolean);
    loadInventoryCategories(usedCats)
      .then((cats) => setDynamicCategories(cats))
      .catch(() => {});
  }, [inventory]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) return;
    if (dynamicCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      toast({ variant: 'destructive', title: 'Categoría duplicada', description: `"${clean}" ya existe.` });
      return;
    }
    setSavingCategory(true);
    try {
      const updated = await saveInventoryCategories([...dynamicCategories, clean]);
      setDynamicCategories(updated);
      setNewCategoryName('');
      toast({ title: 'Categoría creada ✓', description: `"${clean}" ya está disponible en Inventario y Catálogo.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo crear la categoría.' });
    } finally {
      setSavingCategory(false);
    }
  };

  const handleRenameCategorySave = async () => {
    if (!editingCategoryOld || !editingCategoryNew.trim()) return;
    setSavingCategory(true);
    try {
      const updated = await renameInventoryCategory(editingCategoryOld, editingCategoryNew.trim(), dynamicCategories);
      setDynamicCategories(updated);
      if (selectedCategoryFilter === editingCategoryOld) setSelectedCategoryFilter(editingCategoryNew.trim());
      setEditingCategoryOld(null);
      setEditingCategoryNew('');
      await loadSupabaseData();
      toast({ title: 'Categoría renombrada ✓', description: 'Los productos asociados fueron actualizados.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo renombrar.' });
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (catName: string) => {
    if (catName === 'General') return;
    if (!window.confirm(`¿Eliminar la categoría "${catName}"? Los productos asignados pasarán a "General".`)) return;
    setSavingCategory(true);
    try {
      const updated = await deleteInventoryCategory(catName, dynamicCategories);
      setDynamicCategories(updated);
      if (selectedCategoryFilter === catName) setSelectedCategoryFilter('ALL');
      await loadSupabaseData();
      toast({ title: 'Categoría eliminada', description: `Productos movidos a General.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo eliminar.' });
    } finally {
      setSavingCategory(false);
    }
  };

  // KPIs de inventario para la bodega seleccionada
  const inventoryKpis = useMemo(() => {
    const list = inventory || [];
    let total = 0;
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    const categoryCounts: Record<string, number> = {};

    list.forEach((item: any) => {
      const cat = String(item.category || 'General');
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
      const qty =
        selectedWarehouse === 'Todas'
          ? Number(item.quantity || 0)
          : Number(item.bodegas?.[selectedWarehouse] || 0);
      if (selectedWarehouse !== 'Todas' && qty <= 0) {
        outOfStock++;
        return;
      }
      total++;
      if (qty <= 0) outOfStock++;
      else if (qty <= 5) {
        inStock++;
        lowStock++;
      } else {
        inStock++;
      }
    });

    return {
      total: selectedWarehouse === 'Todas' ? list.length : total,
      inStock,
      lowStock,
      outOfStock,
      categoryCounts,
    };
  }, [inventory, selectedWarehouse]);

  // Filtrado inteligente por coincidencia (bajo demanda: si no se escribe ni filtra, no despliega tabla automática)
  const isInventorySearchActive =
    searchTerm.trim().length > 0 ||
    selectedCategoryFilter !== 'ALL' ||
    stockStatusFilter !== 'ALL' ||
    showAllInventory;

  const filteredItems = useMemo(() => {
    if (!inventory) return [];
    if (!isInventorySearchActive) return [];
    const q = searchTerm.trim();

    const matchesCategoryAndStatus = (item: any, qty: number, allowZeroWhenGlobal = false) => {
      const cat = String(item.category || 'General');
      if (selectedCategoryFilter !== 'ALL' && cat !== selectedCategoryFilter) return false;
      if (allowZeroWhenGlobal) return true;
      if (stockStatusFilter === 'IN_STOCK' && qty <= 0) return false;
      if (stockStatusFilter === 'LOW' && (qty <= 0 || qty > 5)) return false;
      if (stockStatusFilter === 'OUT' && qty > 0) return false;
      return true;
    };

    const getMatchScore = (item: any) => {
      if (!q) return 1;
      return scoreSmartMatch(q, item.sku, item.name, [item.category, item.location, item.brand]);
    };

    const sortByRelevance = (arr: any[]) => {
      if (!q) return arr;
      return [...arr].sort((a, b) => getMatchScore(b) - getMatchScore(a));
    };

    if (selectedWarehouse === 'Todas') {
      const matched = inventory.filter(
        (item) => getMatchScore(item) > 0 && matchesCategoryAndStatus(item, Number(item.quantity || 0))
      );
      return sortByRelevance(matched);
    } else {
      const inWarehouseWithStock = inventory.filter(
        (item) => Number(item.bodegas?.[selectedWarehouse] || 0) > 0
      );

      if (stockStatusFilter === 'OUT') {
        const outMatched = inventory.filter(
          (item) =>
            Number(item.bodegas?.[selectedWarehouse] || 0) <= 0 &&
            getMatchScore(item) > 0 &&
            matchesCategoryAndStatus(item, 0)
        );
        return sortByRelevance(outMatched);
      }

      const localMatches = sortByRelevance(
        inWarehouseWithStock.filter(
          (item) =>
            getMatchScore(item) > 0 &&
            matchesCategoryAndStatus(item, Number(item.bodegas?.[selectedWarehouse] || 0))
        )
      );

      if (!q) return localMatches;

      const localIds = new Set(localMatches.map((i) => i.id));
      const globalMatches = sortByRelevance(
        inventory.filter(
          (item) =>
            !localIds.has(item.id) &&
            getMatchScore(item) > 0 &&
            matchesCategoryAndStatus(item, 0, true)
        )
      )
        .slice(0, 40)
        .map((item) => ({ ...item, _isGlobalCatalogMatch: true }));

      return [...localMatches, ...globalMatches];
    }
  }, [searchTerm, inventory, selectedWarehouse, selectedCategoryFilter, stockStatusFilter, isInventorySearchActive]);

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

      {/* MODAL GESTOR DE CATEGORÍAS DINÁMICAS */}
      <Dialog open={showCategoriesModal} onOpenChange={setShowCategoriesModal}>
        <DialogContent className="sm:max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-black flex items-center gap-2">
              <FolderKanban size={16} className="text-primary" />
              Gestor de Categorías de Inventario ({dynamicCategories.length})
            </DialogTitle>
            <DialogDescription className="text-xs">
              Crea, renombra o elimina categorías de tu negocio. Al renombrar, todos los productos vinculados se actualizan automáticamente.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddCategory} className="flex gap-2">
            <Input
              placeholder="Nueva categoría (ej. Pinturas Automotrices, Epóxicos...)"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              className="h-9 text-xs rounded-xl flex-1"
            />
            <Button type="submit" size="sm" disabled={savingCategory || !newCategoryName.trim()} className="h-9 rounded-xl text-xs font-bold gap-1 px-3.5">
              {savingCategory ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              Agregar
            </Button>
          </form>

          <ScrollArea className="max-h-72 pr-2">
            <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
              {dynamicCategories.map((cat) => {
                const isEditing = editingCategoryOld === cat;
                const count = inventoryKpis.categoryCounts[cat] || 0;
                return (
                  <div key={cat} className="px-3 py-2 flex items-center justify-between gap-2 bg-card hover:bg-muted/25">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5 flex-1">
                        <Input
                          value={editingCategoryNew}
                          onChange={(e) => setEditingCategoryNew(e.target.value)}
                          className="h-8 text-xs rounded-lg flex-1"
                          autoFocus
                        />
                        <Button type="button" size="sm" disabled={savingCategory} onClick={handleRenameCategorySave} className="h-8 rounded-lg text-xs font-bold">
                          Guardar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingCategoryOld(null);
                            setEditingCategoryNew('');
                          }}
                          className="h-8 rounded-lg text-xs"
                        >
                          Cancelar
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <Tag size={12} className="text-primary shrink-0" />
                          <span className="text-xs font-bold text-foreground truncate">{cat}</span>
                          <Badge variant="secondary" className="text-[10px] font-mono">
                            {count} prod.
                          </Badge>
                        </div>
                        {cat !== 'General' ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => {
                                setEditingCategoryOld(cat);
                                setEditingCategoryNew(cat);
                              }}
                              className="h-7 w-7 text-muted-foreground hover:text-primary rounded-lg"
                              title="Renombrar categoría"
                            >
                              <Pencil size={12} />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={savingCategory}
                              onClick={() => handleDeleteCategory(cat)}
                              className="h-7 w-7 text-muted-foreground hover:text-rose-500 rounded-lg"
                              title="Eliminar categoría"
                            >
                              <Trash2 size={12} />
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground font-semibold">Predeterminada</span>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>

      <div className="w-full max-w-[1920px] mx-auto relative z-10">
        {offlineSnapshotTime && (
          <div className="mb-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-xs text-amber-200">
              <WifiOff size={15} className="text-amber-400 shrink-0" />
              <span>
                <strong className="text-amber-300">Modo Sin Conexión (Contingencia):</strong> Mostrando copia local de existencias, bodegas y pasillos (último snapshot: <span className="font-mono font-bold">{offlineSnapshotTime}</span>). Las ventas en POS descuentan esta existencia en tiempo real y el Kárdex se sincronizará al volver la red.
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => loadSupabaseData()}
              className="h-7 px-2.5 text-[11px] font-bold rounded-xl border-amber-500/40 text-amber-300 hover:bg-amber-500/20 gap-1.5"
            >
              <RefreshCw size={12} /> Reintentar conexión
            </Button>
          </div>
        )}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card border border-border/70 shadow-sm p-1.5 rounded-2xl">
            <TabsList className="bg-transparent p-0 h-auto w-full sm:w-auto justify-start overflow-x-auto no-scrollbar gap-1">
              {showExistenciasSubTab && (
                <TabsTrigger data-tour-id="tab-existencias" value="existencias" className="rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white whitespace-nowrap">
                  <Package size={14} className="mr-1.5" /> Existencias y Categorías
                </TabsTrigger>
              )}
              {showCatalogoSubTab && (
                <TabsTrigger data-tour-id="tab-catalogo" value="catalogo" className="rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white whitespace-nowrap">
                  <Tag size={14} className="mr-1.5" /> Catálogo Maestro
                </TabsTrigger>
              )}
              {showTomaFisicaSubTab && (
                <TabsTrigger data-tour-id="tab-auditoria" value="auditoria" className="rounded-xl px-4 py-2 text-xs font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white whitespace-nowrap">
                  <ClipboardList size={14} className="mr-1.5" /> Toma Física Diaria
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
 
          {/* TAB EXISTENCIAS MODERNO CON KPIs, BODEGA, CATEGORÍAS Y FILTROS RÁPIDOS */}
          <TabsContent value="existencias" className="space-y-4 outline-none">
            {/* 4 KPIs ejecutivos interactivos */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => setStockStatusFilter('ALL')}
                className={`text-left p-3.5 rounded-2xl border transition-all ${
                  stockStatusFilter === 'ALL'
                    ? 'bg-primary/[0.08] border-primary/40 shadow-sm'
                    : 'bg-card border-border/70 hover:bg-muted/30'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span>{selectedWarehouse === 'Todas' ? 'Total Catálogo' : 'SKUs en Bodega'}</span>
                  <Package size={14} className="text-primary" />
                </div>
                <div className="text-2xl font-black font-mono mt-1 text-foreground">{inventoryKpis.total}</div>
                <p className="text-[10.5px] text-muted-foreground mt-0.5">
                  {dynamicCategories.length} categorías activas
                </p>
              </button>

              <button
                type="button"
                onClick={() => setStockStatusFilter('IN_STOCK')}
                className={`text-left p-3.5 rounded-2xl border transition-all ${
                  stockStatusFilter === 'IN_STOCK'
                    ? 'bg-emerald-500/10 border-emerald-500/40 shadow-sm'
                    : 'bg-card border-border/70 hover:bg-muted/30'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
                  <span>Con Existencia</span>
                  <CheckCircle2 size={14} />
                </div>
                <div className="text-2xl font-black font-mono mt-1 text-foreground">{inventoryKpis.inStock}</div>
                <p className="text-[10.5px] text-muted-foreground mt-0.5">Disponibles para venta/despacho</p>
              </button>

              <button
                type="button"
                onClick={() => setStockStatusFilter('LOW')}
                className={`text-left p-3.5 rounded-2xl border transition-all ${
                  stockStatusFilter === 'LOW'
                    ? 'bg-amber-500/10 border-amber-500/40 shadow-sm'
                    : 'bg-card border-border/70 hover:bg-muted/30'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center justify-between">
                  <span>Stock Bajo (1–5)</span>
                  <AlertTriangle size={14} />
                </div>
                <div className="text-2xl font-black font-mono mt-1 text-foreground">{inventoryKpis.lowStock}</div>
                <p className="text-[10.5px] text-muted-foreground mt-0.5">Revisar reposición</p>
              </button>

              <button
                type="button"
                onClick={() => setStockStatusFilter('OUT')}
                className={`text-left p-3.5 rounded-2xl border transition-all ${
                  stockStatusFilter === 'OUT'
                    ? 'bg-rose-500/10 border-rose-500/40 shadow-sm'
                    : 'bg-card border-border/70 hover:bg-muted/30'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center justify-between">
                  <span>Sin Existencia (0)</span>
                  <Package size={14} />
                </div>
                <div className="text-2xl font-black font-mono mt-1 text-foreground">{inventoryKpis.outOfStock}</div>
                <p className="text-[10.5px] text-muted-foreground mt-0.5">Sin stock en esta vista</p>
              </button>
            </div>

            {/* Superficie única unificada: Barra de Herramientas + Tabla de Existencias */}
            <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
              <div className="p-3.5 border-b border-border bg-muted/20 space-y-2.5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  {/* Buscador principal */}
                  <div className="md:col-span-5 relative flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
                      <Input
                        placeholder={
                          selectedWarehouse === 'Todas'
                            ? 'Escribe nombre (ej. aceite) o código SKU...'
                            : `Escribe nombre o código en "${selectedWarehouse}"...`
                        }
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-10 h-10 bg-background border-border rounded-xl text-xs font-medium"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={showAllInventory ? 'secondary' : 'outline'}
                      onClick={() => setShowAllInventory((v) => !v)}
                      className="h-10 px-2.5 rounded-xl text-[11px] font-bold shrink-0"
                      title={showAllInventory ? 'Volver a modo solo búsqueda' : 'Mostrar listado completo'}
                    >
                      {showAllInventory ? 'Solo buscar' : 'Ver todos'}
                    </Button>
                  </div>

                  {/* Selector de Bodega visible */}
                  <div className="md:col-span-3">
                    <Select
                      value={selectedWarehouse}
                      onValueChange={(val) => {
                        if (restrictedWarehouseId) return;
                        setSelectedWarehouse(val);
                      }}
                      disabled={Boolean(restrictedWarehouseId)}
                    >
                      <SelectTrigger className="h-10 rounded-xl bg-background border-border text-xs font-bold">
                        <div className="flex items-center gap-1.5 truncate">
                          <Warehouse size={14} className="text-primary shrink-0" />
                          <SelectValue placeholder="Bodega" />
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        {!restrictedWarehouseId && (
                          <SelectItem value="Todas" className="text-xs font-semibold">
                            Todas las Bodegas (Consolidado)
                          </SelectItem>
                        )}
                        {(restrictedWarehouseId
                          ? (warehouses || []).filter((w: any) => w.id === restrictedWarehouseId)
                          : warehouses || []
                        ).map((wh: any) => {
                          const isAssigned = restrictedWarehouseId && wh.id === restrictedWarehouseId;
                          return (
                            <SelectItem key={wh.id} value={wh.name} className="text-xs">
                              {isAssigned ? '⭐ ' : ''}
                              {wh.name}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Selector de Categoría visible */}
                  <div className="md:col-span-2">
                    <Select value={selectedCategoryFilter} onValueChange={setSelectedCategoryFilter}>
                      <SelectTrigger className="h-10 rounded-xl bg-background border-border text-xs font-bold">
                        <div className="flex items-center gap-1.5 truncate">
                          <Tag size={13} className="text-primary shrink-0" />
                          <SelectValue placeholder="Categoría" />
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL" className="text-xs font-semibold">
                          Todas Categorías
                        </SelectItem>
                        {dynamicCategories.map((cat) => (
                          <SelectItem key={cat} value={cat} className="text-xs">
                            {cat} ({inventoryKpis.categoryCounts[cat] || 0})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Acciones directas siempre a la vista */}
                  <div className="md:col-span-2 flex items-center justify-end gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowCategoriesModal(true)}
                      className="h-10 px-3 rounded-xl text-xs font-bold gap-1.5 flex-1 md:flex-initial"
                      title="Crear, renombrar o eliminar categorías de productos"
                    >
                      <FolderKanban size={14} className="text-primary" />
                      Categorías
                    </Button>
                    {config?.['inventory_toma_fisica'] !== false && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setActiveTab('auditoria')}
                        className="h-10 px-3 rounded-xl text-xs font-bold gap-1.5 shrink-0"
                        title="Ir a Toma Física / Conteo Diario"
                      >
                        <ClipboardList size={14} />
                        Conteo
                      </Button>
                    )}
                  </div>
                </div>

                {/* Chips rápidos de categorías más usadas */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryFilter('ALL')}
                    className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap border transition-colors ${
                      selectedCategoryFilter === 'ALL'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    Todas ({inventory.length})
                  </button>
                  {dynamicCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategoryFilter(cat)}
                      className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                        selectedCategoryFilter === cat
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {cat}
                      {inventoryKpis.categoryCounts[cat] ? ` (${inventoryKpis.categoryCounts[cat]})` : ''}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tabla de existencias limpia */}
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/25 border-b border-border">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="text-[10px] font-bold uppercase pl-4 pr-2 w-12 text-center">#</TableHead>
                      <TableHead className="text-[10px] font-bold uppercase px-3 w-32">SKU</TableHead>
                      <TableHead className="text-[10px] font-bold uppercase">Producto / Categoría / Ubicación</TableHead>
                      <TableHead className="text-center text-[10px] font-bold uppercase w-36">Stock en Bodega</TableHead>
                      {effectiveCanSeeCosts && (
                        <TableHead className="text-right text-[10px] font-bold uppercase w-28">Precio PVP</TableHead>
                      )}
                      <TableHead className="text-right text-[10px] font-bold uppercase px-4 w-32">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loadingInv ? (
                      <TableRow>
                        <TableCell colSpan={effectiveCanSeeCosts ? 6 : 5} className="text-center py-12 text-xs text-muted-foreground">
                          <Loader2 size={22} className="animate-spin mx-auto mb-2 text-primary" />
                          Cargando inventario...
                        </TableCell>
                      </TableRow>
                    ) : !isInventorySearchActive ? (
                      <TableRow>
                        <TableCell colSpan={effectiveCanSeeCosts ? 6 : 5} className="text-center py-12 px-4">
                          <div className="max-w-md mx-auto space-y-2.5">
                            <Search size={26} className="mx-auto text-indigo-500/60" />
                            <p className="text-xs font-black text-foreground">
                              Escribe el nombre o código del producto que buscas
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Ejemplo: <strong>&ldquo;aceite&rdquo;</strong> o el <strong>código SKU</strong>. Solo aparecerán las coincidencias exactas sin saturar la pantalla.
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setShowAllInventory(true)}
                              className="h-8 rounded-xl text-[11px] font-bold mt-1"
                            >
                              Ver todos ({inventory?.length || 0} productos)
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : filteredItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={effectiveCanSeeCosts ? 6 : 5} className="text-center py-14 text-muted-foreground text-xs">
                          <Package size={28} className="mx-auto mb-2 opacity-30" />
                          {selectedWarehouse === 'Todas'
                            ? 'No se encontraron productos con los filtros aplicados.'
                            : `No hay productos que coincidan en la bodega "${selectedWarehouse}".`}
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredItems.map((item, rowIdx) => {
                        const stockToShow =
                          selectedWarehouse === 'Todas'
                            ? item.quantity
                            : item.bodegas?.[selectedWarehouse] || 0;
                        const isGlobalMatch = Boolean((item as any)._isGlobalCatalogMatch);
                        return (
                          <TableRow
                            key={item.id}
                            className={`border-b border-border/60 hover:bg-muted/30 transition-colors ${
                              isGlobalMatch ? 'bg-amber-500/[0.04]' : ''
                            }`}
                          >
                            <TableCell className="pl-4 pr-2 text-center font-mono text-[10.5px] font-semibold text-muted-foreground/75 whitespace-nowrap">
                              {rowIdx + 1}
                            </TableCell>
                            <TableCell className="px-3 font-mono font-bold text-muted-foreground text-[11px] whitespace-nowrap">
                              {item.sku}
                            </TableCell>
                            <TableCell className="py-2.5 min-w-[180px]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-foreground text-xs">{item.name}</span>
                                {isGlobalMatch && (
                                  <Badge
                                    variant="outline"
                                    className="text-[9px] font-bold border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                  >
                                    Catálogo Global · Sin stock aquí
                                  </Badge>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span className="text-[9.5px] font-semibold px-1.5 py-0.2 rounded bg-muted text-muted-foreground">
                                  {item.category || 'General'}
                                </span>
                                {item.location && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 text-[9.5px] font-bold">
                                    <MapPin size={9} /> {item.location}
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge
                                variant="outline"
                                className={`font-mono font-black text-[10.5px] px-2.5 py-0.5 ${
                                  stockToShow <= 0
                                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                                    : stockToShow <= 5
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                                    : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {stockToShow} un.
                              </Badge>
                            </TableCell>
                            {effectiveCanSeeCosts && (
                              <TableCell className="text-right font-mono font-bold text-foreground text-xs whitespace-nowrap">
                                ${(item.price || 0).toFixed(2)}
                              </TableCell>
                            )}
                            <TableCell className="text-right px-4">
                              <div className="inline-flex items-center gap-1">
                                {effectiveCanSeeCosts && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      handleSelectPriceProduct(item);
                                      setActiveTab('catalogo');
                                      setCatalogInnerTab('precios');
                                    }}
                                    className="h-7 px-2 rounded-lg text-[11px] font-bold text-muted-foreground hover:text-primary gap-1"
                                    title="Editar precio, categoría y ficha del producto"
                                  >
                                    <Pencil size={11} /> Editar
                                  </Button>
                                )}
                                {(effectiveCanApproveAdjustments || isAdmin) && (
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    onClick={() => handleDeleteProduct(item.sku || item.id)}
                                    className="h-7 w-7 rounded-lg text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10"
                                    title="Eliminar producto del catálogo"
                                  >
                                    <Trash2 size={12} />
                                  </Button>
                                )}
                                <EntityThreadButton
                                  compact
                                  className="h-7 px-1.5 rounded-lg"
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
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="catalogo" className="space-y-4 outline-none">
            <Tabs value={catalogInnerTab} onValueChange={setCatalogInnerTab} className="w-full space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList className="bg-card border border-border/70 shadow-sm rounded-xl p-1 flex flex-wrap h-auto w-fit gap-1">
                  <TabsTrigger
                    value="maestro"
                    className="rounded-lg text-xs font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white"
                  >
                    Catálogo y Categorías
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
                  {showVinculacionSubTab && (
                    <TabsTrigger value="vinculacion" className="rounded-lg text-xs font-bold data-[state=active]:bg-amber-600 data-[state=active]:text-white">
                      Vinculación de Códigos ({savedMappings.length + companyMappings.length})
                    </TabsTrigger>
                  )}
                </TabsList>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCategoriesModal(true)}
                  className="h-9 px-3 rounded-xl text-xs font-bold gap-1.5"
                >
                  <FolderKanban size={14} className="text-primary" />
                  Gestionar Categorías ({dynamicCategories.length})
                </Button>
              </div>
              <TabsContent value="maestro" className="space-y-4 outline-none">
                <CatalogAndCategoriesPanel
                  inventory={inventory}
                  dynamicCategories={dynamicCategories}
                  suppliers={suppliersList}
                  loading={loadingInv}
                  canSeeCosts={effectiveCanSeeCosts}
                  canDelete={effectiveCanApproveAdjustments}
                  onOpenCategoriesModal={() => setShowCategoriesModal(true)}
                  onRefresh={loadSupabaseData}
                  onDeleteProduct={handleDeleteProduct}
                />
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
                            <div className="flex items-center justify-between">
                              <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Categoría</Label>
                              <button
                                type="button"
                                onClick={() => setShowCategoriesModal(true)}
                                className="text-[10px] font-bold text-primary hover:underline"
                              >
                                + Gestionar
                              </button>
                            </div>
                            <Select value={selectedPriceCategory} onValueChange={setSelectedPriceCategory}>
                              <SelectTrigger className="h-11 bg-background border-input rounded-xl text-xs font-bold"><SelectValue /></SelectTrigger>
                              <SelectContent className="rounded-xl max-h-64">
                                {Array.from(
                                  new Set([
                                    ...dynamicCategories,
                                    selectedPriceCategory,
                                    'Inventario de Mercadería',
                                  ].filter(Boolean))
                                ).map((cat) => (
                                  <SelectItem key={cat} value={cat} className="text-xs">
                                    {cat}
                                  </SelectItem>
                                ))}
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
                      <div className="flex flex-wrap justify-between items-center gap-2">
                        <CardTitle className="text-sm font-bold flex items-center gap-2">
                          <Upload className="text-blue-500" size={18} /> Carga Masiva Blindada (CSV / Excel / JSON)
                        </CardTitle>
                        <div className="flex items-center gap-1.5">
                          <Button variant="outline" size="sm" onClick={handleDownloadCsvTemplate} className="h-7 text-[11px] font-bold border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                            Plantilla CSV
                          </Button>
                          <Button variant="outline" size="sm" onClick={handleDownloadTemplate} className="h-7 text-[11px] font-bold">
                            Plantilla Excel
                          </Button>
                        </div>
                      </div>
                      <CardDescription className="text-muted-foreground text-xs mt-1">
                        Soporta desde 100 hasta +100,000 códigos con streaming CSV, deduplicación automática y reintento por lotes de 500.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-5 space-y-4">
                      {/* Guía Visual Rápida en 3 Pasos */}
                      <div className="grid grid-cols-1 gap-2 rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] p-3 text-[11px]">
                        <div className="font-black text-indigo-700 dark:text-indigo-300 uppercase tracking-wide text-[10px]">
                          Guía rápida en 3 pasos antes de subir
                        </div>
                        <div className="flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">1</span>
                          <span className="text-muted-foreground">
                            Descarga la plantilla (<strong className="text-foreground">SKU, Descripción, Categoría, Costo, Precio, Existencias</strong>) y llena tus productos.
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">2</span>
                          <span className="text-muted-foreground">
                            ¿Tienes <strong className="text-foreground">+10,000 códigos</strong>? En Excel haz clic en <strong className="text-emerald-700 dark:text-emerald-400">Archivo → Guardar como → CSV UTF-8 (.csv)</strong> para subir hasta 5× más rápido sin trabar tu equipo.
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">3</span>
                          <span className="text-muted-foreground">
                            Selecciona tu archivo <strong className="text-foreground">.csv, .xlsx o .json</strong> abajo; el sistema elimina repetidos y reintenta automáticamente si falla la red.
                          </span>
                        </div>
                      </div>
                      
                      {/* Zona de Drop / Selección de Archivo */}
                      <div 
                        className="border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-5 text-center hover:bg-slate-50 dark:hover:bg-muted/10 transition-colors cursor-pointer"
                        onClick={() => bulkFileInputRef.current?.click()}
                      >
                        <input 
                          type="file" 
                          ref={bulkFileInputRef} 
                          className="hidden" 
                          accept=".csv,.xlsx,.xls,.json,.ndjson,.txt" 
                          onChange={(e) => {
                            if (e.target.files && e.target.files.length > 0) {
                              processBulkFile(e.target.files[0]);
                            }
                          }}
                        />
                        <FileSpreadsheet className="mx-auto text-blue-500 mb-2" size={30} />
                        <span className="text-xs font-bold text-slate-700 dark:text-foreground block">
                          {bulkFile ? bulkFile.name : "Seleccione archivo CSV UTF-8 (recomendado), Excel (.xlsx) o JSON"}
                        </span>
                        <span className="text-[10px] text-muted-foreground block mt-1">
                          {bulkFile ? `${(bulkFile.size / 1024).toFixed(1)} KB` : "Haz clic para seleccionar archivo"}
                        </span>
                      </div>

                      {bulkValidProducts.length > 0 && (
                        <div className="space-y-3 border-t border-border pt-3">
                          <div className="flex flex-wrap justify-between items-center gap-2 bg-emerald-50 dark:bg-emerald-950/20 p-3 rounded-xl border border-emerald-200 dark:border-emerald-900">
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="text-emerald-500" size={18} />
                              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                {bulkValidProducts.length.toLocaleString()} Códigos Únicos Listos
                              </span>
                            </div>
                            {bulkDuplicateCount > 0 && (
                              <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300">
                                {bulkDuplicateCount.toLocaleString()} repetidos consolidados
                              </Badge>
                            )}
                          </div>

                          {bulkHasStockCol && (
                            <div className="rounded-xl border border-blue-500/30 bg-blue-500/[0.06] p-3 space-y-2.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                                  <Warehouse size={14} /> Columna EXISTENCIAS detectada
                                </span>
                                <Badge variant="outline" className="text-[10px] border-blue-500/40 text-blue-700 dark:text-blue-300">
                                  {bulkValidProducts.filter((p: any) => Number(p.stock || 0) > 0).length.toLocaleString()} con stock &gt; 0
                                </Badge>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Bodega de Destino</Label>
                                  <select
                                    value={restrictedWarehouseId || bulkStockWarehouseId}
                                    disabled={Boolean(restrictedWarehouseId)}
                                    onChange={(e) => setBulkStockWarehouseId(e.target.value)}
                                    className="w-full h-8 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                                  >
                                    {warehouses.length === 0 && <option value="">Sin bodegas registradas</option>}
                                    {warehouses.map((w) => (
                                      <option key={w.id} value={w.id}>
                                        {w.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Modo de Existencias</Label>
                                  <div className="grid grid-cols-2 gap-1 mt-1">
                                    <button
                                      type="button"
                                      onClick={() => setBulkStockMode('REPLACE')}
                                      className={`h-8 rounded-lg text-[10.5px] font-bold border transition-colors ${
                                        bulkStockMode === 'REPLACE'
                                          ? 'bg-blue-600 text-white border-blue-600'
                                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                                      }`}
                                    >
                                      Reemplazar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setBulkStockMode('ADD')}
                                      className={`h-8 rounded-lg text-[10.5px] font-bold border transition-colors ${
                                        bulkStockMode === 'ADD'
                                          ? 'bg-blue-600 text-white border-blue-600'
                                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                                      }`}
                                    >
                                      Sumar stock
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {bulkInvalidRows.length > 0 && (
                            <div className="p-3 bg-rose-50 dark:bg-rose-950/20 rounded-xl border border-rose-100 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-400">
                              <span className="font-bold block mb-1">Se omitieron {bulkInvalidRows.length} filas:</span>
                              <ul className="list-disc pl-4 opacity-80 text-[10px]">
                                {bulkInvalidRows.slice(0, 3).map((inv) => (
                                  <li key={inv.row}>Fila {inv.row}: {inv.reason}</li>
                                ))}
                                {bulkInvalidRows.length > 3 && <li>...y {bulkInvalidRows.length - 3} más.</li>}
                              </ul>
                            </div>
                          )}

                          {bulkFailedRows.length > 0 && !isSendingBulk && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={handleDownloadBulkErrorsExcel}
                              className="w-full h-9 rounded-xl border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-bold"
                            >
                              Descargar Reporte de {bulkFailedRows.length} Error(es) (.xlsx)
                            </Button>
                          )}

                          {isSendingBulk ? (
                            <div className="space-y-2 pt-1 animate-in fade-in">
                              <div className="flex justify-between items-center text-xs font-bold text-foreground">
                                <span className="truncate">{bulkProgressText}</span>
                                <span>{bulkProgressPercent}%</span>
                              </div>
                              <div className="w-full bg-muted rounded-full h-2.5 overflow-hidden">
                                <div 
                                  className="bg-blue-600 h-full transition-all duration-150 rounded-full" 
                                  style={{ width: `${bulkProgressPercent}%` }}
                                />
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  bulkCancelRef.current = true;
                                }}
                                className="w-full h-8 rounded-xl border-rose-500/40 text-rose-600 text-xs font-bold"
                              >
                                Detener / Cancelar Carga
                              </Button>
                            </div>
                          ) : (
                            <Button 
                              onClick={handleBulkUploadSubmit} 
                              className="w-full h-11 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black mt-1"
                            >
                              <Upload size={15} className="mr-2" />
                              SUBIR {bulkValidProducts.length.toLocaleString()} PRODUCTOS EN LOTES DE 500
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
                                  setBulkHasStockCol(false);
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
                                <TableHead className="text-[10px] font-black uppercase whitespace-nowrap px-3 py-3 text-right">PRECIO</TableHead>
                                {bulkHasStockCol && (
                                  <TableHead className="text-[10px] font-black uppercase whitespace-nowrap px-3 py-3 text-right">EXIST.</TableHead>
                                )}
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {bulkValidProducts.length === 0 ? (
                                <TableRow>
                                  <TableCell colSpan={bulkHasStockCol ? 4 : 3} className="text-center py-32 text-slate-400 italic text-xs">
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
                                  <TableCell className="text-[11px] font-mono font-bold text-right px-3 py-2.5 whitespace-nowrap">
                                    ${Number(row.price || 0).toFixed(2)}
                                  </TableCell>
                                  {bulkHasStockCol && (
                                    <TableCell className="text-[11px] font-mono font-black text-right px-3 py-2.5 whitespace-nowrap text-blue-600 dark:text-blue-400">
                                      {row.stock !== undefined ? Number(row.stock).toLocaleString() : '—'}
                                    </TableCell>
                                  )}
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
                <CodeMappingUnifiedPanel
                  inventory={inventory}
                  suppliers={suppliersList}
                  savedMappings={savedMappings}
                  companyMappings={companyMappings}
                  loading={loadingInv || loadingCompMappings}
                  onRefresh={loadSupabaseData}
                />
              </TabsContent>
            </Tabs>
          </TabsContent>



          <TabsContent value="auditoria" className="space-y-4 outline-none">
            <Tabs defaultValue="toma-fisica" className="w-full space-y-4">
              <TabsList className="bg-muted border border-border rounded-xl p-1 mb-4 flex w-fit overflow-x-auto">
                <TabsTrigger value="toma-fisica" className="rounded-lg text-xs font-bold data-[state=active]:bg-blue-600 data-[state=active]:text-white">Toma Física</TabsTrigger>
                <TabsTrigger value="config" className="rounded-lg text-xs font-bold data-[state=active]:bg-blue-600 data-[state=active]:text-white">Mapeo de Bodegas</TabsTrigger>
              </TabsList>
              <TabsContent value="toma-fisica" className="space-y-4 outline-none animate-in fade-in duration-300">
                <DailyPhysicalCountPanel
                  warehouses={warehouses || []}
                  restrictedWarehouseId={restrictedWarehouseId}
                  defaultWarehouseName={selectedWarehouse}
                  categories={dynamicCategories}
                  isBlindCountMode={isBlindCountMode}
                  userEmail={user?.email}
                  onStockAdjusted={() => loadSupabaseData()}
                />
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
                     <Select
                       value={selectedWhView}
                       onValueChange={(val) => {
                         if (restrictedWarehouseId) return;
                         setSelectedWhView(val);
                       }}
                       disabled={Boolean(restrictedWarehouseId)}
                     >
                       <SelectTrigger className="w-52 h-9 text-xs rounded-xl bg-background border-input font-bold">
                         <SelectValue />
                       </SelectTrigger>
                       <SelectContent>
                         {!restrictedWarehouseId && (
                           <SelectItem value="Todas" className="text-xs">Consolidado (Todas)</SelectItem>
                         )}
                         {(restrictedWarehouseId
                           ? (warehouses || []).filter((w: any) => w.id === restrictedWarehouseId)
                           : warehouses || []
                         ).map(w => (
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

