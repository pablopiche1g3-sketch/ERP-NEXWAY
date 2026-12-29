'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Calculator,
  Search,
  Plus,
  Trash2,
  Package,
  FileText,
  Users,
  Send,
  Loader2,
  Hash,
  Printer,
  ShoppingCart,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Calendar,
  Layers,
  Truck
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { useUser } from '@/supabase/use-user';
import { fetchSystemAppUsers } from '@/lib/session-operator';
import {
  buildQuotationDocumentHtml,
  loadPrintBranding,
  printHtmlDocument
} from '@/lib/print-engine';
import {
  evaluateCustomerCreditStatus,
  fetchCustomerCurrentDebt,
  CustomerCreditCheckResult
} from '@/lib/credit-authorization';
import {
  loadProductFractionRules,
  ProductFractionOption,
  ProductFractionRule,
} from '@/lib/product-fraction-rules';
import { useToast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import StandbyCatalogPanel from '@/components/shared/StandbyCatalogPanel';
import {
  loadStandbyCatalog,
  normalizeStandbySku,
  queueStandbyItemsForPurchaseOrder,
  StandbyCatalogItem,
} from '@/lib/standby-catalog';
import {
  DEFAULT_COMMERCIAL_SETTINGS,
  callQuoteActionApi,
  fetchCommercialPromotionsAndSettings,
  type CommercialPromotion,
  type CommercialSettings,
} from '@/lib/quotes-crm-unified';
import { QuotesWorkflowBar, type QuickQuoteFilter } from './QuotesWorkflowBar';
import { CustomerQuickDrawer } from './CustomerQuickDrawer';

interface QuoteItem {
  id: string;
  name: string;
  sku: string;
  price: number;
  quantity: number;
  availableStock?: number | null;
  baseName?: string;
  originalPrice?: number;
  baseUnitPrice?: number;
  fractionText?: string;
  fractionFactor?: number;
  fixedSupplies?: any;
  suppliesCost?: number;
  isStandby?: boolean;
  isSpecialQuoteItem?: boolean;
  standbyCost?: number;
  standbySupplier?: string;
}

interface QuotationsTabProps {
  onQuotationSaved?: () => void;
  onLoadQuoteToCart?: (quote: any) => void;
  initialAddSku?: string | null;
  onConsumedInitialAddSku?: () => void;
}

export default function QuotationsTab({
  onQuotationSaved,
  onLoadQuoteToCart,
  initialAddSku,
  onConsumedInitialAddSku,
}: QuotationsTabProps = {}) {
  const router = useRouter();
  const { toast } = useToast();
  const { user } = useUser();
  const [quoteSubTab, setQuoteSubTab] = useState<'cotizador' | 'gestion' | 'catalogo'>('cotizador');
  const [savedQuotesSearch, setSavedQuotesSearch] = useState('');
  const [standbyCatalog, setStandbyCatalog] = useState<StandbyCatalogItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [quoteItems, setQuoteItems] = useState<QuoteItem[]>([]);
  const [savedQuotes, setSavedQuotes] = useState<any[]>([]);
  const [loadingSavedQuotes, setLoadingSavedQuotes] = useState(false);

  // Estado unificado de Cotizaciones Rápidas <-> CRM
  const [quickFilter, setQuickFilter] = useState<QuickQuoteFilter>('listas_caja');
  const [commercialPromos, setCommercialPromos] = useState<CommercialPromotion[]>([]);
  const [commercialSettings, setCommercialSettings] = useState<CommercialSettings>(DEFAULT_COMMERCIAL_SETTINGS);
  const [selectedPromoId, setSelectedPromoId] = useState<string | null>(null);
  const [isFactoryQuoteMode, setIsFactoryQuoteMode] = useState(false);
  const [activePromoDiscountPct, setActivePromoDiscountPct] = useState<number>(0);
  const [editingVersionQuote, setEditingVersionQuote] = useState<any | null>(null);
  const [sellerPinInput, setSellerPinInput] = useState('');
  const [rowSendTarget, setRowSendTarget] = useState<any | null>(null);
  const [rowLostTarget, setRowLostTarget] = useState<any | null>(null);

  // Vendedor / Asesor + Forma de Pago (mismo patrón que Facturación)
  const [appUsersList, setAppUsersList] = useState<Array<{ id: string; email: string; full_name: string }>>([]);
  const [selectedSellerEmail, setSelectedSellerEmail] = useState<string>('');
  const [quotePaymentMethod, setQuotePaymentMethod] = useState<string>('Efectivo');
  const [productFractionRules, setProductFractionRules] = useState<Record<string, ProductFractionRule>>({});

  useEffect(() => {
    loadProductFractionRules()
      .then((rules) => setProductFractionRules(rules || {}))
      .catch(() => {});
    loadStandbyCatalog().then(setStandbyCatalog).catch(() => {});
    fetchCommercialPromotionsAndSettings()
      .then((res) => {
        setCommercialPromos(res.promotions || []);
        setCommercialSettings(res.settings || DEFAULT_COMMERCIAL_SETTINGS);
      })
      .catch(() => {});
    const onStandbyUpdated = () => {
      loadStandbyCatalog().then(setStandbyCatalog).catch(() => {});
    };
    window.addEventListener('nexway:standby-catalog-updated', onStandbyUpdated);
    return () => window.removeEventListener('nexway:standby-catalog-updated', onStandbyUpdated);
  }, []);
  const [quoteCreditDays, setQuoteCreditDays] = useState<string>('30');
  const [quoteSellerMeta, setQuoteSellerMeta] = useState<
    Record<string, { sellerEmail?: string; sellerName?: string; paymentMethod?: string; creditDays?: number; taxMode?: 'con-iva' | 'sin-iva' }>
  >({});

  // Cliente Receptor (mismo patrón que Facturación)
  const [customers, setCustomers] = useState<any[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedQuoteCustomer, setSelectedQuoteCustomer] = useState<any | null>(null);
  const [quoteClientPricesMap, setQuoteClientPricesMap] = useState<Record<string, number>>({});
  const [quotePriceListName, setQuotePriceListName] = useState<string | null>(null);

  // Cargar lista de precios especiales del cliente seleccionado (vinculado a Directorio y Facturación)
  useEffect(() => {
    let active = true;
    const loadSpecialPrices = async () => {
      const listId = selectedQuoteCustomer?.price_list_id;
      if (!listId) {
        if (active) {
          setQuoteClientPricesMap({});
          setQuotePriceListName(null);
        }
        return;
      }
      try {
        const [{ data: itemsData }, { data: listRow }] = await Promise.all([
          supabase.from('price_list_items').select('sku, price').eq('price_list_id', listId),
          supabase.from('price_lists').select('name').eq('id', listId).maybeSingle(),
        ]);
        if (!active) return;
        const map: Record<string, number> = {};
        (itemsData || []).forEach((it: any) => {
          const k = String(it.sku || '').trim().toUpperCase();
          if (k) map[k] = parseFloat(it.price) || 0;
        });
        setQuoteClientPricesMap(map);
        setQuotePriceListName(listRow?.name || 'Lista Especial');
        if (Object.keys(map).length > 0) {
          setQuoteItems((prev) =>
            prev.map((item) => {
              const sp = map[String(item.sku || '').trim().toUpperCase()];
              if (sp === undefined) return item;
              const factor = Number(item.fractionFactor || 1);
              const supplies = Number(item.suppliesCost || 0);
              const effectivePrice = Number((sp * factor + supplies).toFixed(4));
              return { ...item, baseUnitPrice: sp, originalPrice: effectivePrice, price: effectivePrice };
            })
          );
        }
      } catch (err) {
        console.warn('Error cargando precios especiales en cotización:', err);
      }
    };
    void loadSpecialPrices();
    return () => {
      active = false;
    };
  }, [selectedQuoteCustomer?.id, selectedQuoteCustomer?.price_list_id]);
  const [quoteCustomerDebt, setQuoteCustomerDebt] = useState<{ outstandingDebt: number; pendingInvoicesCount: number }>({
    outstandingDebt: 0,
    pendingInvoicesCount: 0,
  });
  const [customerName, setCustomerName] = useState('');
  const [customerNit, setCustomerNit] = useState('');
  const [customerNrc, setCustomerNrc] = useState('');

  const [taxMode, setTaxMode] = useState<'con-iva' | 'sin-iva'>('con-iva');
  const [showCustomProductForm, setShowCustomProductForm] = useState(false);

  const [printConfig, setPrintConfig] = useState<any>({
    companyName: 'ERP NEXWAY',
    slogan: 'Soluciones de Inventario y Facturación',
    address: 'Avenida Manuel Enrique Araujo, San Salvador, El Salvador',
    phone: '+503 2250-8800 | soporte@nexway-erp.com',
    email: 'soporte@nexway-erp.com',
    nit: '0614-150622-102-1',
    nrc: '288301-4',
    logoUrl: '',
    logoPosition: 'left',
    termsConditions: `1. Los precios indicados en este documento están expresados en USD y {iva_detail}.\n2. Esta cotización/pre-factura representa un presupuesto informativo y no reserva existencias físicas en bodega.\n3. Los pagos pueden ser procesados mediante transferencia bancaria o efectivo en nuestras sucursales.\n4. Tiempo de entrega: Inmediato según stock, o coordinado con su respectivo gestor de cuenta.`,
    extraNotes: '',
    showSignatureFields: true,
    showLogo: false,
    accentColor: '#4f46e5',
    fontSize: 'medium'
  });

  // Catálogo maestro para buscador instantáneo
  const [inventory, setInventory] = useState<any[]>([]);
  const [loadingInv, setLoadingInv] = useState(false);

  // Producto especial / sin existencia
  const [customName, setCustomName] = useState('');
  const [customSku, setCustomSku] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState('1');

  const [quoteSeq, setQuoteSeq] = useState(() => Math.floor(100000 + Math.random() * 900000));
  const quoteNumber = `PRE-${quoteSeq}`;
  const [isSaving, setIsSaving] = useState(false);
  const [checkingQuoteId, setCheckingQuoteId] = useState<string | null>(null);
  const [quoteBlockNotice, setQuoteBlockNotice] = useState<string | null>(null);

  const fetchSavedQuotes = async () => {
    setLoadingSavedQuotes(true);
    try {
      const [{ data, error }, { data: sellerMetaRow }] = await Promise.all([
        supabase
          .from('quotations')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(150),
        supabase
          .from('system_config')
          .select('value')
          .eq('key', 'quotations_seller_metadata')
          .maybeSingle()
      ]);

      let localMeta: Record<string, { sellerEmail?: string; sellerName?: string; paymentMethod?: string; creditDays?: number }> = {};
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem('nexway_quotations_seller_meta');
          if (raw) localMeta = JSON.parse(raw);
        } catch {}
      }
      const remoteMeta =
        sellerMetaRow?.value && typeof sellerMetaRow.value === 'object' ? sellerMetaRow.value : {};
      setQuoteSellerMeta({ ...localMeta, ...remoteMeta });

      if (!error && data) {
        setSavedQuotes(data);
      }
    } catch (err) {
      console.error('Error fetching saved quotations:', err);
    } finally {
      setLoadingSavedQuotes(false);
    }
  };

  useEffect(() => {
    fetchSystemAppUsers().then((users) => {
      setAppUsersList(users);
      if (users.length > 0) {
        const loggedUser = users.find((u) => u.email?.toLowerCase() === user?.email?.toLowerCase());
        if (loggedUser) {
          setSelectedSellerEmail(loggedUser.email);
        } else {
          setSelectedSellerEmail(users[0].email);
        }
      }
    });
  }, [user]);

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const [printRes, custMetaRes, allCustomers] = await Promise.all([
          supabase.from('system_config').select('*').eq('key', 'print_config').maybeSingle(),
          supabase.from('system_config').select('value').eq('key', 'customers_extended_metadata').maybeSingle(),
          fetchAllSupabaseRows<any>('customers', '*', { orderBy: 'name', ascending: true }),
        ]);
        if (printRes.data?.value) {
          const val = printRes.data.value;
          const qCfg = val.quotations || {};
          setPrintConfig((prev: any) => ({
            ...prev,
            ...qCfg,
            logoUrl: qCfg.logoUrl || val.brandLogoUrl || prev.logoUrl,
            showLogo: Boolean(qCfg.logoUrl || val.brandLogoUrl) ? (qCfg.showLogo ?? true) : prev.showLogo,
            accentColor: qCfg.accentColor || val.brandAccentColor || prev.accentColor,
          }));
        }
        const extMetaMap: Record<string, any> =
          custMetaRes.data?.value && typeof custMetaRes.data.value === 'object' ? custMetaRes.data.value : {};
        const mergedCustomers = (allCustomers || []).map((c: any) => {
          const meta = extMetaMap[c.id] || {};
          return {
            ...c,
            price_list_id: c.price_list_id ?? meta.price_list_id ?? null,
            is_authorized_credit: c.is_authorized_credit ?? meta.is_authorized_credit ?? false,
            credit_limit: c.credit_limit ?? meta.credit_limit ?? 0,
            credit_days: c.credit_days ?? meta.credit_days ?? 0,
            is_gran_contribuyente: c.is_gran_contribuyente ?? meta.is_gran_contribuyente ?? false,
            phone: c.phone || meta.phone || meta.contact_phone || '',
            address: c.address || meta.address || '',
          };
        });
        setCustomers(mergedCustomers);
      } catch (err) {
        console.error('Error loading quotation defaults:', err);
      }
    };
    fetchInitialData();
    fetchSavedQuotes();
  }, []);

  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return customers.slice(0, 30);
    const q = customerSearch.toLowerCase();
    return customers.filter(c =>
      (c.name || '').toLowerCase().includes(q) ||
      (c.nit || '').toLowerCase().includes(q)
    ).slice(0, 30);
  }, [customers, customerSearch]);

  const handleSearchInventory = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchTerm.trim()) {
      setInventory([]);
      return;
    }
    try {
      setLoadingInv(true);
      const { data, error } = await supabase
        .from('inventory')
        .select('*')
        .or(`sku.ilike.%${searchTerm}%,name.ilike.%${searchTerm}%`)
        .limit(50);
      if (error) throw error;

      const skus = (data || []).map((p: any) => p.sku).filter(Boolean);
      const stockBySku: Record<string, number> = {};
      if (skus.length > 0) {
        const { data: stockRows } = await supabase
          .from('inventory_stock')
          .select('sku, quantity')
          .in('sku', skus);
        (stockRows || []).forEach((st: any) => {
          stockBySku[st.sku] = (stockBySku[st.sku] || 0) + (Number(st.quantity) || 0);
        });
      }

      const invSkuSet = new Set((data || []).map((p: any) => normalizeStandbySku(p.sku)));
      const qUp = searchTerm.trim().toUpperCase();
      const standbyMatches = standbyCatalog
        .filter(
          (st) =>
            !invSkuSet.has(normalizeStandbySku(st.sku)) &&
            (st.sku.toUpperCase().includes(qUp) ||
              st.name.toUpperCase().includes(qUp) ||
              st.supplierName.toUpperCase().includes(qUp))
        )
        .slice(0, 20)
        .map((st) => ({
          id: st.sku,
          sku: st.sku,
          name: st.name,
          category: st.category || 'Catálogo Bajo Pedido',
          price: Number(st.suggestedPrice || 0),
          stock: 0,
          isStandby: st.status === 'EN_ESPERA',
          standbyCost: Number(st.cost || 0),
          standbySupplier: st.supplierName,
        }));

      setInventory([
        ...(data || []).map((p: any) => ({
          id: p.sku,
          sku: p.sku,
          name: p.name,
          category: p.category,
          price: parseFloat(p.price) || 0,
          stock: Number((stockBySku[p.sku] ?? 0).toFixed(2)),
          isStandby: false,
        })),
        ...standbyMatches,
      ]);
    } catch (e) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo realizar la búsqueda de productos.' });
    } finally {
      setLoadingInv(false);
    }
  };

  const addToQuote = (product: any) => {
    const skuKey = String(product.sku || '').trim().toUpperCase();
    const specialPrice = quoteClientPricesMap[skuKey];
    const resolvedPrice = specialPrice !== undefined ? specialPrice : (product.price || 0);
    setQuoteItems(prev => {
      const existing = prev.find(item => item.id === product.id);
      if (existing) {
        return prev.map(item =>
          item.id === product.id ? { ...item, quantity: Number(item.quantity || 0) + 1 } : item
        );
      }
      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          sku: product.sku,
          price: resolvedPrice,
          quantity: 1,
          availableStock: product.isStandby ? null : (typeof product.stock === 'number' ? product.stock : null),
          isStandby: Boolean(product.isStandby),
          standbyCost: typeof product.standbyCost === 'number' ? product.standbyCost : undefined,
          standbySupplier: product.standbySupplier,
        }
      ];
    });
    setSearchTerm('');
    setInventory([]);
    toast({
      title: specialPrice !== undefined ? 'Agregado con Precio Especial ✓' : product.isStandby ? 'Agregado (Bajo Pedido)' : 'Agregado',
      description: specialPrice !== undefined
        ? `${product.name} aplicado con tarifa de "${quotePriceListName || 'Lista Especial'}" ($${resolvedPrice.toFixed(2)}).`
        : product.isStandby
        ? `${product.name} añadido a cotización sin activar rotación de inventario.`
        : `${product.name} añadido a la pre-factura.`,
    });
  };

  // Autocompletar producto en cotización cuando se llega desde Dashboard (/billing?tab=cotizacion&addSku=SKU)
  useEffect(() => {
    const cleanSku = String(initialAddSku || '').trim();
    if (!cleanSku) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase
          .from('inventory')
          .select('*')
          .ilike('sku', cleanSku)
          .limit(1);
        const prod = data?.[0];
        if (!cancelled && prod) {
          const { data: stockRows } = await supabase
            .from('inventory_stock')
            .select('quantity')
            .eq('sku', prod.sku);
          const totalStock = (stockRows || []).reduce((acc: number, r: any) => acc + (Number(r.quantity) || 0), 0);
          addToQuote({
            id: prod.sku,
            sku: prod.sku,
            name: prod.name,
            category: prod.category,
            price: parseFloat(prod.price) || 0,
            stock: Number(totalStock.toFixed(2)),
            isStandby: false,
          });
        }
      } catch (err) {
        console.warn('No se pudo cargar producto por URL en Cotizaciones:', err);
      } finally {
        if (!cancelled) onConsumedInitialAddSku?.();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialAddSku]);

  const handleAddStandbyItemsToQuote = (items: StandbyCatalogItem[]) => {
    if (!items.length) return;
    setQuoteItems((prev) => {
      const next = [...prev];
      for (const st of items) {
        const normSku = normalizeStandbySku(st.sku);
        const existingIdx = next.findIndex((i) => normalizeStandbySku(i.sku) === normSku);
        if (existingIdx >= 0) {
          next[existingIdx] = { ...next[existingIdx], quantity: Number(next[existingIdx].quantity || 0) + 1 };
        } else {
          next.push({
            id: normSku,
            sku: normSku,
            name: st.name,
            price: Number(st.suggestedPrice || 0),
            quantity: 1,
            availableStock: null,
            isStandby: st.status === 'EN_ESPERA',
            standbyCost: Number(st.cost || 0),
            standbySupplier: st.supplierName,
          });
        }
      }
      return next;
    });
    setQuoteSubTab('cotizador');
    toast({
      title: `${items.length} producto(s) Bajo Pedido añadidos`,
      description: 'Se agregaron a la cotización sin afectar rotación de inventario.',
    });
  };

  const standbyQuoteItems = useMemo(() => {
    const standbyBySku = new Map<string, StandbyCatalogItem>();
    standbyCatalog.forEach((s) => standbyBySku.set(normalizeStandbySku(s.sku), s));
    return quoteItems.filter((it) => it.isStandby || standbyBySku.get(normalizeStandbySku(it.sku))?.status === 'EN_ESPERA');
  }, [quoteItems, standbyCatalog]);

  const handleSendStandbyItemsToPurchaseOrder = () => {
    if (standbyQuoteItems.length === 0) return;
    const standbyBySku = new Map<string, StandbyCatalogItem>();
    standbyCatalog.forEach((s) => standbyBySku.set(normalizeStandbySku(s.sku), s));
    const firstSup =
      standbyQuoteItems[0].standbySupplier ||
      standbyBySku.get(normalizeStandbySku(standbyQuoteItems[0].sku))?.supplierName;

    queueStandbyItemsForPurchaseOrder({
      supplierName: firstSup,
      sourceQuoteNumber: quoteNumber,
      items: standbyQuoteItems.map((it) => {
        const ref = standbyBySku.get(normalizeStandbySku(it.sku));
        return {
          sku: normalizeStandbySku(it.sku),
          name: it.name,
          quantity: Math.max(1, Number(it.quantity) || 1),
          cost: Number(it.standbyCost ?? ref?.cost ?? Number((it.price * 0.7).toFixed(2))),
          suggestedPrice: it.price,
        };
      }),
      createdAt: new Date().toISOString(),
    });
    toast({
      title: 'Enviando a Orden de Compra...',
      description: 'Al emitir la orden, estos productos pasarán automáticamente a Rotación de Inventario.',
    });
    router.push('/compras?tab=ordenes');
  };

  const addFractionToQuote = (product: any, frac: ProductFractionOption) => {
    const basePrice = Number(product.price || 0);
    const suppliesExtra = Number(frac.suppliesTotalCost || 0);
    const computedPrice =
      typeof frac.customSalePrice === 'number' && frac.customSalePrice > 0
        ? frac.customSalePrice
        : Number((basePrice * frac.factor + suppliesExtra).toFixed(2));
    const fracId = `${product.id}__frac__${frac.fractionText}`;
    const fracName = `${product.name} (${frac.label || frac.fractionText})`;

    setQuoteItems((prev) => {
      const existing = prev.find((i) => i.id === fracId);
      if (existing) {
        return prev.map((i) => (i.id === fracId ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [
        ...prev,
        {
          id: fracId,
          name: fracName,
          baseName: product.name,
          sku: product.sku,
          price: computedPrice,
          originalPrice: basePrice,
          baseUnitPrice: basePrice,
          quantity: 1,
          availableStock: typeof product.stock === 'number' ? product.stock : null,
          fractionText: frac.fractionText,
          fractionFactor: frac.factor,
          fixedSupplies: frac.fixedSupplies,
          suppliesCost: suppliesExtra,
        },
      ];
    });
    setSearchTerm('');
    setInventory([]);
    toast({
      title: `Fracción ${frac.fractionText} agregada`,
      description: `${fracName} — $${computedPrice.toFixed(2)}`,
    });
  };

  const removeFromQuote = (id: string) => {
    setQuoteItems(prev => prev.filter(item => item.id !== id));
  };

  const updateQuantity = (id: string, qty: number) => {
    if (qty < 1) return;
    setQuoteItems(prev => prev.map(item => (item.id === id ? { ...item, quantity: qty } : item)));
  };

  const updatePrice = (id: string, price: number) => {
    if (price < 0) return;
    setQuoteItems(prev => prev.map(item => (item.id === id ? { ...item, price } : item)));
  };

  const addCustomProduct = () => {
    if (!customName.trim()) {
      toast({ variant: 'destructive', title: 'Nombre Requerido', description: 'El nombre del producto es obligatorio.' });
      return;
    }
    const priceNum = parseFloat(customPrice) || 0;
    const qtyNum = parseInt(customQty) || 1;
    const skuString = customSku.trim() || `TEMP-${Date.now().toString().slice(-4)}`;

    const newItem: QuoteItem = {
      id: `custom-${Date.now()}`,
      name: customName.trim(),
      sku: skuString,
      price: priceNum,
      quantity: qtyNum,
      availableStock: null,
      isSpecialQuoteItem: true,
    };

    setQuoteItems(prev => [...prev, newItem]);
    toast({
      title: 'Producto especial agregado (Solo Cotización)',
      description: `"${customName}" se añadió únicamente para cotizar. No podrá enviarse a facturación hasta crear el producto con existencia en Inventario.`,
    });
    setCustomName('');
    setCustomSku('');
    setCustomPrice('');
    setCustomQty('1');
  };

  const isQuoteItemNonFacturable = (it: any): boolean => {
    if (!it) return false;
    const idStr = String(it.id || '');
    const skuStr = String(it.sku || '').toUpperCase().trim();
    return Boolean(
      it.isSpecialQuoteItem ||
      it.isStandby ||
      idStr.startsWith('custom-') ||
      skuStr.startsWith('TEMP-')
    );
  };

  const handleTryLoadQuoteToBilling = async (q: any, refCode: string, sellerInfo: any) => {
    if (!onLoadQuoteToCart) return;
    const itemsArr: any[] = Array.isArray(q.items) ? q.items : [];
    setQuoteBlockNotice(null);

    // 1. Verificar productos marcados como Especiales / Bajo Pedido (solo cotización)
    const specialItems = itemsArr.filter(isQuoteItemNonFacturable);
    if (specialItems.length > 0) {
      const names = specialItems.map((i) => `${i.name || i.sku}`).slice(0, 3).join(', ');
      const msg = `No se puede facturar ${refCode}: contiene ${specialItems.length} producto(s) especial(es) sin existencia real (${names}). Solo es válido para cotización hasta crear e ingresar el producto en Inventario/Compras.`;
      setQuoteBlockNotice(msg);
      toast({
        variant: 'destructive',
        title: 'Bloqueado: Producto sin existencia en inventario',
        description: msg,
      });
      return;
    }

    // 2. Verificar existencia real en Supabase `inventory_stock` para cada SKU
    setCheckingQuoteId(String(q.id));
    try {
      const skus = Array.from(
        new Set(
          itemsArr
            .map((it) => String(it.sku || '').replace(/-\d+\/\d+$/, '').trim())
            .filter(Boolean)
        )
      );
      if (skus.length > 0) {
        const [{ data: invRows }, { data: catRows }] = await Promise.all([
          supabase.from('inventory_stock').select('sku, quantity').in('sku', skus),
          supabase.from('inventory').select('sku, name, is_service').in('sku', skus),
        ]);

        const catMap = new Map<string, { isService: boolean; name: string }>();
        (catRows || []).forEach((c: any) => {
          const k = String(c.sku || '').trim().toUpperCase();
          catMap.set(k, { isService: Boolean(c.is_service), name: c.name || k });
        });

        const stockMap = new Map<string, { qty: number; isService: boolean; name: string }>();
        (invRows || []).forEach((r: any) => {
          const k = String(r.sku || '').trim().toUpperCase();
          const prev = stockMap.get(k);
          const meta = catMap.get(k);
          stockMap.set(k, {
            qty: (prev?.qty || 0) + (Number(r.quantity) || 0),
            isService: Boolean(meta?.isService),
            name: meta?.name || prev?.name || k,
          });
        });
        catMap.forEach((meta, k) => {
          if (!stockMap.has(k)) stockMap.set(k, { qty: 0, isService: meta.isService, name: meta.name });
        });

        const missingOrZero: string[] = [];
        for (const it of itemsArr) {
          const baseSku = String(it.sku || '').replace(/-\d+\/\d+$/, '').trim().toUpperCase();
          const found = stockMap.get(baseSku);
          const needed = Number(it.quantity || 1) * Number(it.fractionFactor || 1);
          if (!found) {
            missingOrZero.push(`${it.name || baseSku} (no existe en catálogo)`);
          } else if (!found.isService && found.qty < needed) {
            missingOrZero.push(`${it.name || baseSku} (existencia: ${found.qty})`);
          }
        }

        if (missingOrZero.length > 0) {
          const msg = `No se puede facturar ${refCode}: no hay producto en existencia para ${missingOrZero.slice(0, 3).join(', ')}. Ingresa primero existencia en Compras/Inventario para evitar facturar sin stock o duplicar productos.`;
          setQuoteBlockNotice(msg);
          toast({
            variant: 'destructive',
            title: 'Cotización bloqueada por falta de existencia',
            description: msg,
          });
          return;
        }
      }

      onLoadQuoteToCart({
        ...q,
        quote_number: refCode,
        sellerEmail: sellerInfo?.sellerEmail || '',
        sellerName: sellerInfo?.sellerName || '',
        paymentMethod: sellerInfo?.paymentMethod || 'Efectivo',
        creditDays: sellerInfo?.creditDays || 30,
        isPreFacturaSale: false,
      });
    } finally {
      setCheckingQuoteId(null);
    }
  };

  const total = quoteItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const subtotal = taxMode === 'con-iva' ? total / 1.13 : total;
  const iva = taxMode === 'con-iva' ? total - subtotal : 0;

  // Evaluar deuda/límite de crédito en tiempo real cuando eligen Crédito en Cotización
  useEffect(() => {
    if (quotePaymentMethod !== 'Credito') return;
    const matched =
      selectedQuoteCustomer ||
      customers.find(
        (c) =>
          customerName.trim() &&
          (c.name || '').trim().toLowerCase() === customerName.trim().toLowerCase()
      ) ||
      null;
    if (!matched) {
      setQuoteCustomerDebt({ outstandingDebt: 0, pendingInvoicesCount: 0 });
      return;
    }
    fetchCustomerCurrentDebt(matched.id, matched.name).then(setQuoteCustomerDebt);
  }, [quotePaymentMethod, selectedQuoteCustomer, customerName, customers]);

  const quoteCreditStatus: CustomerCreditCheckResult | null = useMemo(() => {
    if (quotePaymentMethod !== 'Credito') return null;
    const matched =
      selectedQuoteCustomer ||
      customers.find(
        (c) =>
          customerName.trim() &&
          (c.name || '').trim().toLowerCase() === customerName.trim().toLowerCase()
      ) ||
      null;
    return evaluateCustomerCreditStatus({
      customer: matched,
      outstandingDebt: quoteCustomerDebt.outstandingDebt,
      pendingInvoicesCount: quoteCustomerDebt.pendingInvoicesCount,
      saleAmount: total,
    });
  }, [quotePaymentMethod, selectedQuoteCustomer, customerName, customers, quoteCustomerDebt, total]);

  const handlePrintCurrentQuote = async () => {
    if (quoteItems.length === 0) {
      toast({ variant: 'destructive', title: 'Cotización Vacía', description: 'Agregue al menos un producto para imprimir.' });
      return;
    }
    try {
      const matchedSeller = appUsersList.find((u) => u.email === selectedSellerEmail);
      const branding = await loadPrintBranding('quotations');
      const html = buildQuotationDocumentHtml({
        branding,
        quoteNumber,
        customerName: customerName.trim() || 'Cliente Consumidor Final',
        customerNit: customerNit.trim() || undefined,
        customerNrc: customerNrc.trim() || undefined,
        sellerName: matchedSeller?.full_name || selectedSellerEmail || undefined,
        paymentMethod: quotePaymentMethod,
        creditDays: quotePaymentMethod === 'Credito' ? (parseInt(quoteCreditDays) || 30) : undefined,
        taxMode,
        subtotal,
        iva,
        total,
        items: quoteItems
      });
      printHtmlDocument(html, `Cotizacion ${quoteNumber}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message || 'No se pudo generar la impresión.' });
    }
  };

  const handlePrintSavedQuote = async (q: any) => {
    try {
      const refCode = q.quote_number || `PRE-${String(q.id).slice(0, 6).toUpperCase()}`;
      const itemsArr = Array.isArray(q.items) ? q.items : [];
      const sellerInfo = quoteSellerMeta[q.id];
      const qTotal = Number(q.total || 0);
      const qSubtotal = Number(q.subtotal ?? (qTotal / 1.13));
      const qIva = Number(q.iva ?? (qTotal - qSubtotal));
      const matchedCustomer = customers.find(
        c => (c.name || '').toLowerCase() === (q.customer_name || '').toLowerCase()
      );
      const branding = await loadPrintBranding('quotations');
      const html = buildQuotationDocumentHtml({
        branding,
        quoteNumber: refCode,
        customerName: q.customer_name || 'Cliente Consumidor Final',
        customerNit: matchedCustomer?.nit || undefined,
        customerNrc: matchedCustomer?.nrc || undefined,
        sellerName: sellerInfo?.sellerName || undefined,
        paymentMethod: sellerInfo?.paymentMethod || q.payment_method || 'Efectivo',
        creditDays: sellerInfo?.creditDays || q.credit_days,
        taxMode: (q.tax_mode || sellerInfo?.taxMode || 'con-iva') as 'con-iva' | 'sin-iva',
        subtotal: qSubtotal,
        iva: qIva,
        total: qTotal,
        items: itemsArr.map((it: any) => ({
          sku: it.sku || '',
          name: it.name || 'Producto',
          quantity: Number(it.quantity || 1),
          price: Number(it.price || 0),
        })),
      });
      printHtmlDocument(html, `Pre-Factura ${refCode}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message || 'No se pudo imprimir la pre-factura.' });
    }
  };

  const handleSavePreInvoice = async (shouldPrint: boolean, mode: 'CAJA' | 'COTIZAR' = 'CAJA') => {
    if (quoteItems.length === 0) {
      toast({ variant: 'destructive', title: 'Pre-Factura Vacía', description: 'Debe agregar al menos un producto.' });
      return;
    }

    try {
      setIsSaving(true);
      const matchedSeller = appUsersList.find((u) => u.email === selectedSellerEmail);
      const targetEstado = editingVersionQuote
        ? 'NEGOCIACION'
        : mode === 'CAJA'
        ? 'LISTA_PARA_CAJA'
        : 'BORRADOR';
      let inserted: any = null;

      // 1. Intentar guardado transaccional con validación de margen, PIN y versionado en servidor
      try {
        const apiPayload: Record<string, any> = {
          action: editingVersionQuote ? 'NEW_VERSION' : 'SAVE',
          quoteId: editingVersionQuote?.id || null,
          quote_number: editingVersionQuote?.quote_number || quoteNumber,
          customer_id: selectedQuoteCustomer?.id || null,
          customer_name: customerName.trim() || 'Cliente Consumidor Final',
          vendedor_id: matchedSeller?.id || selectedSellerEmail || user?.id || null,
          vendedor_nombre: matchedSeller?.full_name || selectedSellerEmail || user?.email || 'Mostrador',
          items: quoteItems,
          subtotal: Number(subtotal.toFixed(2)),
          iva: Number(iva.toFixed(2)),
          total: Number(total.toFixed(2)),
          estado_comercial: targetEstado,
          promo_id: selectedPromoId,
          is_factory_quote: isFactoryQuoteMode,
          descuento_total_pct: activePromoDiscountPct,
          payment_method: quotePaymentMethod || 'Efectivo',
          credit_days: quotePaymentMethod === 'Credito' ? (parseInt(quoteCreditDays) || 30) : null,
          sellerPin: sellerPinInput.trim() || undefined,
        };

        try {
          const apiRes = await callQuoteActionApi(apiPayload);
          inserted = apiRes?.quotation || null;
        } catch (apiErr: any) {
          if (apiErr?.requiresSupervisorPin) {
            const supPin =
              typeof window !== 'undefined'
                ? window.prompt(`${apiErr.message}\n\nIngresa el PIN de Encargado / Gerencia para autorizar:`)
                : '';
            if (!supPin || supPin.trim().length < 4) {
              toast({
                variant: 'destructive',
                title: 'Autorización de margen requerida',
                description: apiErr.message,
              });
              setIsSaving(false);
              return;
            }
            const retryRes = await callQuoteActionApi({
              ...apiPayload,
              supervisorPin: supPin.trim(),
              overrideReason: 'Autorización de margen/descuento en cotización mostrador',
            });
            inserted = retryRes?.quotation || null;
          } else {
            throw apiErr;
          }
        }
      } catch (apiFallbackErr: any) {
        // Nunca evadir validaciones de servidor (PIN, margen, descuentos, auth, rate limit)
        const errStatus = Number(apiFallbackErr?.status || 0);
        const errMsg = String(apiFallbackErr?.message || '');
        const isSchemaMissingError =
          (errStatus >= 500 || errStatus === 0) &&
          (errMsg.includes('column') || errMsg.includes('schema cache') || errMsg.includes('does not exist'));
        if (!isSchemaMissingError) {
          throw apiFallbackErr;
        }
        const { data: legacyRow, error: legacyErr } = await supabase
          .from('quotations')
          .insert({
            customer_name: customerName.trim() || 'Cliente Consumidor Final',
            items: quoteItems,
            subtotal: Number(subtotal.toFixed(2)),
            iva: Number(iva.toFixed(2)),
            total: Number(total.toFixed(2)),
            status: 'PENDIENTE',
          })
          .select('*')
          .single();
        if (legacyErr) throw legacyErr;
        inserted = legacyRow;
      }

      if (editingVersionQuote) {
        setEditingVersionQuote(null);
      }
      setSellerPinInput('');

      // Guardar vendedor/asesor y condición/forma de pago asignados a la pre-factura (para atribución en Caja y alertas de Crédito)
      if (inserted?.id) {
        const matchedSeller = appUsersList.find((u) => u.email === selectedSellerEmail);
        const sellerEntry = {
          sellerEmail: selectedSellerEmail || '',
          sellerName: matchedSeller?.full_name || selectedSellerEmail || '',
          paymentMethod: quotePaymentMethod || 'Efectivo',
          creditDays: quotePaymentMethod === 'Credito' ? (parseInt(quoteCreditDays) || 30) : undefined,
          taxMode,
        };
        const nextMeta = { ...quoteSellerMeta, [inserted.id]: sellerEntry };
        setQuoteSellerMeta(nextMeta);
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('nexway_quotations_seller_meta', JSON.stringify(nextMeta));
          } catch {}
        }
        try {
          await supabase.from('system_config').upsert(
            {
              key: 'quotations_seller_metadata',
              value: nextMeta
            },
            { onConflict: 'key' }
          );
        } catch {}
      }

      const refCode = inserted?.quote_number || (inserted?.id ? `PRE-${String(inserted.id).slice(0, 6).toUpperCase()}` : quoteNumber);
      const printItemsSnapshot = [...quoteItems];
      const printCustomerName = customerName.trim() || 'Cliente Consumidor Final';
      const printCustomerNit = customerNit.trim() || undefined;
      const printCustomerNrc = customerNrc.trim() || undefined;
      const printSubtotal = subtotal;
      const printIva = iva;
      const printTotal = total;

      if (shouldPrint) {
        toast({ title: `Pre-Factura ${refCode} Guardada`, description: 'Disponible en Caja (Facturación). Generando documento de imprenta...' });
        const matchedSeller = appUsersList.find((u) => u.email === selectedSellerEmail);
        const branding = await loadPrintBranding('quotations');
        const html = buildQuotationDocumentHtml({
          branding,
          quoteNumber: refCode,
          customerName: printCustomerName,
          customerNit: printCustomerNit,
          customerNrc: printCustomerNrc,
          sellerName: matchedSeller?.full_name || selectedSellerEmail || undefined,
          paymentMethod: quotePaymentMethod,
          creditDays: quotePaymentMethod === 'Credito' ? (parseInt(quoteCreditDays) || 30) : undefined,
          taxMode,
          subtotal: printSubtotal,
          iva: printIva,
          total: printTotal,
          items: printItemsSnapshot
        });
        printHtmlDocument(html, `Cotizacion ${refCode}`);
      } else {
        toast({
          title:
            mode === 'CAJA' && !editingVersionQuote
              ? `Pre-Factura ${refCode} Enviada a Caja 📋`
              : `Cotización ${refCode} Guardada (${targetEstado})`,
          description:
            mode === 'CAJA' && !editingVersionQuote
              ? 'Ya aparece en Facturación → botón "Cargar Cotización". El inventario no fue alterado.'
              : 'Disponible en "Mis cotizaciones abiertas" para enviar por WhatsApp/Correo o pasar a Caja cuando confirme el cliente.'
        });
      }

      // Rotar folio y limpiar formulario siempre tras guardar (evita duplicados al volver a pulsar Guardar e Imprimir)
      setQuoteItems([]);
      setCustomerName('');
      setCustomerNit('');
      setCustomerNrc('');
      setSelectedQuoteCustomer(null);
      setSelectedPromoId(null);
      setIsFactoryQuoteMode(false);
      setActivePromoDiscountPct(0);
      setQuoteSeq(Math.floor(100000 + Math.random() * 900000));

      await fetchSavedQuotes();
      onQuotationSaved?.();
    } catch (err: any) {
      console.error('Error al guardar pre-factura:', err);
      toast({
        variant: 'destructive',
        title: 'Error al Guardar Pre-Factura',
        description: err?.message || 'No se pudo guardar en la base de datos.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSavedQuote = async (id: string) => {
    const target = savedQuotes.find((q) => q.id === id);
    const st = String(target?.estado_comercial || target?.status || '').toUpperCase();
    if (st === 'FACTURADA' || st === 'CONVERTIDA') {
      toast({
        variant: 'destructive',
        title: 'Cotización ya facturada',
        description: 'No se puede eliminar una cotización que ya fue convertida en factura.',
      });
      return;
    }
    const label = target?.quote_number || `PRE-${String(id).slice(0, 6).toUpperCase()}`;
    if (typeof window !== 'undefined' && !window.confirm(`¿Eliminar la cotización ${label}? Esta acción no se puede deshacer.`)) {
      return;
    }
    try {
      const { error } = await supabase.from('quotations').delete().eq('id', id);
      if (error) throw error;
      setSavedQuotes(prev => prev.filter(q => q.id !== id));
      onQuotationSaved?.();
      toast({ title: 'Pre-Factura Eliminada', description: 'Se removió de la cola pendiente de caja.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo eliminar.' });
    }
  };

  const standbyEnEsperaCount = useMemo(
    () => standbyCatalog.filter((c) => c.status === 'EN_ESPERA').length,
    [standbyCatalog]
  );

  const quoteCounts = useMemo(() => {
    let listasCaja = 0;
    let seguimiento = 0;
    let historial = 0;
    (savedQuotes || []).forEach((q: any) => {
      const estado = String(
        q.estado_comercial || (q.status === 'PENDIENTE' ? 'LISTA_PARA_CAJA' : q.status || 'BORRADOR')
      ).toUpperCase();
      if (estado === 'FACTURADA' || estado === 'PERDIDA' || estado === 'VENCIDA') {
        historial++;
      } else if (estado === 'LISTA_PARA_CAJA' || estado === 'PENDIENTE') {
        listasCaja++;
      } else {
        seguimiento++;
      }
    });
    return { listasCaja, seguimiento, historial, openTotal: listasCaja + seguimiento };
  }, [savedQuotes]);

  const filteredSavedQuotes = useMemo(() => {
    const query = savedQuotesSearch.trim().toLowerCase();
    return (savedQuotes || []).filter((q) => {
      const estado = String(
        q.estado_comercial || (q.status === 'PENDIENTE' ? 'LISTA_PARA_CAJA' : q.status || 'BORRADOR')
      ).toUpperCase();
      const matchesTab =
        quickFilter === 'historial'
          ? estado === 'FACTURADA' || estado === 'PERDIDA' || estado === 'VENCIDA'
          : quickFilter === 'listas_caja'
          ? estado === 'LISTA_PARA_CAJA' || estado === 'PENDIENTE'
          : estado !== 'FACTURADA' && estado !== 'PERDIDA' && estado !== 'VENCIDA' && estado !== 'LISTA_PARA_CAJA' && estado !== 'PENDIENTE';
      if (!matchesTab) return false;
      if (!query) return true;
      const refCode = String(q.quote_number || `PRE-${String(q.id).slice(0, 6)}`).toLowerCase();
      const cust = String(q.customer_name || '').toLowerCase();
      return refCode.includes(query) || cust.includes(query);
    });
  }, [savedQuotes, quickFilter, savedQuotesSearch]);

  const handleSelectPromoOrFactory = (promo: CommercialPromotion | null, factoryMode: boolean) => {
    setSelectedPromoId(promo?.id || null);
    setIsFactoryQuoteMode(factoryMode);
    const pct = factoryMode
      ? Number(commercialSettings.factory_discount_pct || 12)
      : Number(promo?.descuento_max_pct || 0);
    setActivePromoDiscountPct(pct);
    if (quoteItems.length > 0) {
      setQuoteItems((prev) =>
        prev.map((it) => {
          const factor = Number(it.fractionFactor || 1);
          const supplies = Number(it.suppliesCost || 0);
          const computedBase = it.baseUnitPrice
            ? Number((Number(it.baseUnitPrice) * factor + supplies).toFixed(4))
            : Number(it.price || 0);
          const base = Number(it.originalPrice || computedBase || it.price || 0);
          const nextPrice = pct > 0 ? Number((base * (1 - pct / 100)).toFixed(4)) : base;
          return { ...it, originalPrice: base, price: nextPrice };
        })
      );
      toast({
        title: pct > 0 ? `Descuento aplicado (-${pct}%)` : 'Precios base restaurados',
        description: factoryMode
          ? `Modo Cotización Especial de Fábrica (-${pct}%).`
          : promo
          ? `Promoción "${promo.nombre}" aplicada a los ítems.`
          : 'Se removió el descuento promocional.',
      });
    }
  };

  const handleStartNewVersion = (q: any) => {
    setEditingVersionQuote(q);
    setCustomerName(q.customer_name || '');
    setQuoteItems(Array.isArray(q.items) ? q.items : []);
    setQuoteSubTab('cotizador');
    toast({
      title: `Editando nueva versión v${Number(q.version_num || 1) + 1}`,
      description: `La versión anterior de ${q.quote_number || String(q.id).slice(0, 6)} se conserva intacta en historial.`,
    });
  };

  return (
    <>
      {/* VISTA EN PANTALLA — SUPERFICIE ÚNICA UNIFICADA (MISMO LENGUAJE VISUAL QUE FACTURACIÓN POS) */}
      <div className="print:hidden animate-in fade-in duration-300">
        <div className="exec-glass-shell rounded-3xl overflow-visible">

          {/* FRANJA 1: MODO COTIZADOR / CATÁLOGO STANDBY + FOLIO + ACCIONES RÁPIDAS */}
          <div className="px-5 py-3 border-b border-slate-200/70 dark:border-white/10 bg-white/45 dark:bg-slate-900/35 flex flex-wrap items-center justify-between gap-2.5 rounded-t-3xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center p-1 rounded-full bg-white/75 dark:bg-slate-900/60 border border-slate-200/80 dark:border-white/10 shadow-sm">
                <button
                  type="button"
                  onClick={() => setQuoteSubTab('cotizador')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                    quoteSubTab === 'cotizador'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <FileText size={13} /> Nueva Cotización
                </button>
                <button
                  type="button"
                  onClick={() => setQuoteSubTab('gestion')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                    quoteSubTab === 'gestion'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <ShoppingCart size={13} /> Seguimiento y Caja
                  {quoteCounts.openTotal > 0 && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                        quoteSubTab === 'gestion'
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {quoteCounts.openTotal}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setQuoteSubTab('catalogo')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                    quoteSubTab === 'catalogo'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Layers size={13} /> Catálogo Bajo Pedido
                  {standbyEnEsperaCount > 0 && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                        quoteSubTab === 'catalogo'
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {standbyEnEsperaCount}
                    </span>
                  )}
                </button>
              </div>

              {quoteSubTab === 'cotizador' && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-bold px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/25">
                    {quoteNumber}
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1 text-muted-foreground font-medium">
                    <Calendar size={12} />
                    {new Date().toLocaleDateString('es-SV', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                  <span className="hidden md:inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                    <ShieldCheck size={12} /> Sin alterar inventario
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-muted text-muted-foreground font-mono font-semibold">
                    {quoteItems.length} {quoteItems.length === 1 ? 'ítem' : 'ítems'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {quoteSubTab === 'cotizador' ? (
                <>
                  <Button
                    type="button"
                    variant={showCustomProductForm ? 'secondary' : 'outline'}
                    size="sm"
                    onClick={() => setShowCustomProductForm(prev => !prev)}
                    className="h-8 text-xs font-semibold rounded-lg gap-1.5"
                  >
                    <Calculator size={13} className="text-primary" />
                    Producto Especial
                    {showCustomProductForm ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </Button>
                  {(quoteItems.length > 0 || customerName.trim() !== '') && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setQuoteItems([]);
                        setSelectedQuoteCustomer(null);
                        setCustomerName('');
                        setCustomerNit('');
                        setCustomerNrc('');
                        setQuoteSeq(Math.floor(100000 + Math.random() * 900000));
                      }}
                      className="h-8 text-xs font-semibold text-muted-foreground hover:text-rose-500 rounded-lg"
                    >
                      Limpiar
                    </Button>
                  )}
                </>
              ) : quoteSubTab === 'gestion' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={fetchSavedQuotes}
                  disabled={loadingSavedQuotes}
                  className="h-8 text-xs font-semibold rounded-lg gap-1.5"
                >
                  <RefreshCw size={12} className={loadingSavedQuotes ? 'animate-spin' : ''} />
                  Actualizar
                </Button>
              ) : (
                <span className="text-[11px] text-muted-foreground font-medium">
                  Cotizar productos En Espera no activa rotación hasta que se pidan en Compras.
                </span>
              )}
            </div>
          </div>

          {quoteSubTab === 'catalogo' ? (
            <div className="p-4">
              <StandbyCatalogPanel
                mode="quotations"
                onSelectForQuotation={handleAddStandbyItemsToQuote}
              />
            </div>
          ) : quoteSubTab === 'gestion' ? (
            <div className="p-4 space-y-3">
              {/* SUBPESTAÑA 2: SEGUIMIENTO Y CAJA (VENTANA DEDICADA A COTIZACIONES GUARDADAS) */}
              <QuotesWorkflowBar
                mode="filters"
                quotations={savedQuotes}
                customers={customers}
                currentUserId={user?.id || ''}
                currentUserEmail={user?.email || ''}
                promotions={commercialPromos}
                settings={commercialSettings}
                activeFilter={quickFilter}
                onFilterChange={setQuickFilter}
                selectedPromoId={selectedPromoId}
                isFactoryQuote={isFactoryQuoteMode}
                onSelectPromo={handleSelectPromoOrFactory}
                onRefreshQuotes={fetchSavedQuotes}
                onCreateNewVersion={handleStartNewVersion}
                externalSendTarget={rowSendTarget}
                externalLostTarget={rowLostTarget}
                onClearExternalSend={() => setRowSendTarget(null)}
                onClearExternalLost={() => setRowLostTarget(null)}
                toast={toast}
              />

              <div className="rounded-2xl border border-border bg-card/70 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-muted/20">
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {quickFilter === 'listas_caja'
                        ? `Pre-Facturas Listas para Cobrar en Caja (${filteredSavedQuotes.length})`
                        : quickFilter === 'seguimiento'
                        ? `Cotizaciones en Seguimiento con Clientes (${filteredSavedQuotes.length})`
                        : `Historial de Cotizaciones Cerradas (${filteredSavedQuotes.length})`}
                    </h3>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={savedQuotesSearch}
                      onChange={(e) => setSavedQuotesSearch(e.target.value)}
                      placeholder="Buscar cliente o folio PRE-..."
                      className="h-8 pl-8 text-xs rounded-lg bg-background"
                    />
                  </div>
                </div>

                {quoteBlockNotice && (
                  <div className="mx-4 mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-start justify-between gap-2">
                    <div>
                      <p className="font-black">Facturación bloqueada — No hay producto en existencia</p>
                      <p className="text-[11px] mt-0.5">{quoteBlockNotice}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setQuoteBlockNotice(null)}
                      className="text-[11px] font-bold hover:underline shrink-0"
                    >
                      Cerrar
                    </button>
                  </div>
                )}

                {filteredSavedQuotes.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-muted-foreground space-y-2">
                    <p>
                      {savedQuotesSearch.trim()
                        ? `No se encontraron cotizaciones para "${savedQuotesSearch}".`
                        : quickFilter === 'listas_caja'
                        ? 'No hay pre-facturas pendientes enviadas a caja.'
                        : quickFilter === 'seguimiento'
                        ? 'No tienes cotizaciones abiertas en seguimiento.'
                        : 'No hay cotizaciones cerradas o perdidas en el historial.'}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setQuoteSubTab('cotizador')}
                      className="h-8 text-xs font-bold rounded-lg gap-1.5"
                    >
                      <Plus size={13} /> Crear Nueva Cotización
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y divide-border/60">
                    {filteredSavedQuotes.map((q) => {
                      const refCode = q.quote_number || `PRE-${String(q.id).slice(0, 6).toUpperCase()}`;
                      const itemsArr = Array.isArray(q.items) ? q.items : [];
                      const rawMeta = quoteSellerMeta[q.id];
                      const sellerInfo = {
                        sellerEmail: rawMeta?.sellerEmail || '',
                        sellerName: rawMeta?.sellerName || q.vendedor_nombre || '',
                        paymentMethod: rawMeta?.paymentMethod || q.payment_method || 'Efectivo',
                        creditDays: rawMeta?.creditDays || q.credit_days || 30,
                      };
                      const estado = String(
                        q.estado_comercial || (q.status === 'PENDIENTE' ? 'LISTA_PARA_CAJA' : q.status || 'BORRADOR')
                      ).toUpperCase();
                      const isClosed = estado === 'FACTURADA' || estado === 'PERDIDA' || estado === 'VENCIDA';
                      const isExpired = Boolean(
                        !isClosed && q.fecha_vigencia && new Date(q.fecha_vigencia).getTime() < Date.now()
                      );
                      return (
                        <div
                          key={q.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-bold text-[11px] px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                                {refCode}
                              </span>
                              {Number(q.version_num || 1) > 1 && (
                                <Badge variant="outline" className="text-[9px] font-mono font-black">
                                  v{q.version_num}
                                </Badge>
                              )}
                              <Badge
                                variant="outline"
                                className={`text-[9px] font-black uppercase ${
                                  estado === 'FACTURADA'
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                                    : estado === 'PERDIDA'
                                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40'
                                    : estado === 'LISTA_PARA_CAJA'
                                    ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40'
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                                }`}
                              >
                                {estado.replace(/_/g, ' ')}
                              </Badge>
                              <span className="font-bold text-xs text-foreground">
                                {q.customer_name || 'Cliente Consumidor Final'}
                              </span>
                              {sellerInfo?.sellerName && (
                                <Badge variant="outline" className="text-[9px] font-semibold gap-1">
                                  <UserCheck size={10} /> {sellerInfo.sellerName}
                                </Badge>
                              )}
                              {sellerInfo?.paymentMethod && (
                                <Badge
                                  variant="outline"
                                  className={`text-[9px] font-bold uppercase ${
                                    sellerInfo.paymentMethod === 'Credito'
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                                      : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                  }`}
                                >
                                  {sellerInfo.paymentMethod === 'Credito'
                                    ? `CRÉDITO (${sellerInfo.creditDays || 30}d)`
                                    : sellerInfo.paymentMethod}
                                </Badge>
                              )}
                              {(q.is_factory_quote || Number(q.descuento_total_pct || 0) > 0) && (
                                <Badge variant="outline" className="text-[9px] font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30">
                                  {q.is_factory_quote ? 'Fábrica' : 'Promo'} -{Number(q.descuento_total_pct || 12)}%
                                </Badge>
                              )}
                              {isExpired && (
                                <Badge className="text-[9px] bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/40">
                                  VENCIDA
                                </Badge>
                              )}
                              {q.override_approved_by && (
                                <Badge variant="outline" className="text-[9px] font-bold gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                                  <ShieldCheck size={9} /> PIN: {q.override_approved_by}
                                </Badge>
                              )}
                              <span className="text-[10px] text-muted-foreground font-medium">
                                {itemsArr.length} {itemsArr.length === 1 ? 'producto' : 'productos'}
                              </span>
                            </div>
                            <p className="text-[10px] text-muted-foreground">
                              {new Date(q.created_at).toLocaleString()}
                              {q.fecha_vigencia ? ` · Vigencia: ${String(q.fecha_vigencia).slice(0, 10)}` : ''}
                              {q.motivo_perdida ? ` · Motivo: ${q.motivo_perdida}` : ''}
                              {itemsArr.length > 0 ? ` · ${itemsArr.slice(0, 2).map((i: any) => `${i.quantity}x ${i.name}`).join(', ')}${itemsArr.length > 2 ? '...' : ''}` : ''}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 shrink-0">
                            <span className="font-mono font-black text-sm text-foreground mr-1.5">
                              ${Number(q.total || 0).toFixed(2)}
                            </span>
                            {!isClosed && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setRowSendTarget(q)}
                                  className="h-8 px-2 text-[11px] font-bold rounded-lg gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                                  title="Enviar o recordar por WhatsApp / Correo"
                                >
                                  <Send size={11} /> Enviar
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleStartNewVersion(q)}
                                  className="h-8 px-2 text-[11px] font-bold rounded-lg"
                                  title="Crear nueva versión (contraoferta)"
                                >
                                  v{Number(q.version_num || 1) + 1}
                                </Button>
                                {quickFilter === 'seguimiento' && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={async () => {
                                      try {
                                        await callQuoteActionApi({ action: 'READY_FOR_POS', quoteId: q.id });
                                        toast({ title: `${refCode} enviada a Caja POS ✓` });
                                        await fetchSavedQuotes();
                                        onQuotationSaved?.();
                                      } catch (err: any) {
                                        toast({ variant: 'destructive', title: 'Error al pasar a caja', description: err?.message });
                                      }
                                    }}
                                    className="h-8 px-2 text-[11px] font-bold rounded-lg gap-1 border-indigo-500/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10"
                                    title="Confirmar y enviar a la cola de Caja POS"
                                  >
                                    <ShoppingCart size={11} /> Pasar a Caja
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setRowLostTarget(q)}
                                  className="h-8 px-2 text-[11px] font-bold rounded-lg text-rose-600 hover:bg-rose-500/10"
                                  title="Marcar cotización como perdida"
                                >
                                  Perdida
                                </Button>
                              </>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handlePrintSavedQuote(q)}
                              className="h-8 px-2.5 text-xs font-semibold rounded-lg gap-1"
                              title="Imprimir cotización / pre-factura"
                            >
                              <Printer size={13} />
                            </Button>
                            {!isClosed && onLoadQuoteToCart && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={checkingQuoteId === String(q.id)}
                                onClick={() => handleTryLoadQuoteToBilling(q, refCode, sellerInfo)}
                                className={`h-8 text-xs font-bold rounded-lg gap-1.5 px-3 ${
                                  itemsArr.some(isQuoteItemNonFacturable)
                                    ? 'bg-rose-600/15 text-rose-600 dark:text-rose-400 hover:bg-rose-600/25 border border-rose-500/40'
                                    : ''
                                }`}
                                title={
                                  itemsArr.some(isQuoteItemNonFacturable)
                                    ? 'Contiene productos especiales sin existencia (solo cotización)'
                                    : 'Validar existencia y cargar en Caja POS'
                                }
                              >
                                {checkingQuoteId === String(q.id) ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <ShoppingCart size={13} />
                                )}
                                {itemsArr.some(isQuoteItemNonFacturable) ? 'Solo Cotización' : 'Cobrar en Caja'}
                              </Button>
                            )}
                            {!isClosed && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDeleteSavedQuote(q.id)}
                                className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-500 rounded-lg"
                                title="Eliminar pre-factura"
                              >
                                <Trash2 size={14} />
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* FRANJA COMPACTA DE PROMOCIONES Y VIGENCIA (SIN SUBPESTAÑAS DE SEGUIMIENTO ARRIBA DEL FORMULARIO) */}
              <div className="px-4 py-2.5 border-b border-border bg-muted/10">
                <QuotesWorkflowBar
                  mode="promos"
                  quotations={savedQuotes}
                  customers={customers}
                  currentUserId={user?.id || ''}
                  currentUserEmail={user?.email || ''}
                  promotions={commercialPromos}
                  settings={commercialSettings}
                  activeFilter={quickFilter}
                  onFilterChange={setQuickFilter}
                  selectedPromoId={selectedPromoId}
                  isFactoryQuote={isFactoryQuoteMode}
                  onSelectPromo={handleSelectPromoOrFactory}
                  onRefreshQuotes={fetchSavedQuotes}
                  onCreateNewVersion={handleStartNewVersion}
                  toast={toast}
                />
                {editingVersionQuote && (
                  <div className="mt-2 px-3 py-1.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs flex items-center justify-between">
                    <span className="font-bold text-indigo-700 dark:text-indigo-300">
                      Editando contraoferta v{Number(editingVersionQuote.version_num || 1) + 1} de {editingVersionQuote.quote_number || String(editingVersionQuote.id).slice(0, 6)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingVersionQuote(null)}
                      className="text-[11px] font-bold text-rose-600 hover:underline"
                    >
                      Cancelar versión
                    </button>
                  </div>
                )}
              </div>

              {/* FRANJA 2: CLIENTE, NIT/NRC Y ASESOR EN LÍNEA (SIN TARJETAS SEPARADAS) */}
              <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/10 bg-transparent space-y-2.5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                  {/* Cliente Receptor con búsqueda escrita instantánea */}
                  <div className="md:col-span-5 space-y-1">
                    <div className="flex items-center justify-between">
                      <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Cliente / Solicitante
                      </Label>
                      {selectedQuoteCustomer && (
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          ✓ Registrado
                        </span>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <div className="relative flex-1">
                        {(() => {
                          const normalizeDisplayName = (raw?: string | null) => {
                            const s = String(raw || '').trim();
                            return /cliente\s*(de\s*)?mostrador/i.test(s) ? 'Cliente Consumidor Final' : s;
                          };
                          const qCust = customerName.trim().toLowerCase();
                          const liveMatches =
                            qCust.length >= 1 && !selectedQuoteCustomer
                              ? (customers || [])
                                  .filter((c: any) => {
                                    const display = normalizeDisplayName(c.name).toLowerCase();
                                    return (
                                      display.includes(qCust) ||
                                      String(c.name || '').toLowerCase().includes(qCust) ||
                                      String(c.nit || '').toLowerCase().includes(qCust) ||
                                      String(c.nrc || '').toLowerCase().includes(qCust)
                                    );
                                  })
                                  .slice(0, 6)
                              : [];

                          const selectQuoteCustomer = (c: any) => {
                            const cleanName = normalizeDisplayName(c.name);
                            setSelectedQuoteCustomer({ ...c, name: cleanName });
                            setCustomerName(cleanName);
                            setCustomerNit(c.nit || '');
                            setCustomerNrc(c.nrc || '');
                          };

                          return (
                            <>
                              <Input
                                placeholder="Escribe nombre, NIT o NRC y presiona Enter..."
                                value={customerName}
                                onChange={e => {
                                  setCustomerName(e.target.value);
                                  if (selectedQuoteCustomer && e.target.value !== selectedQuoteCustomer.name) {
                                    setSelectedQuoteCustomer(null);
                                  }
                                }}
                                onKeyDown={e => {
                                  if (e.key === 'Enter' && liveMatches.length > 0) {
                                    e.preventDefault();
                                    selectQuoteCustomer(liveMatches[0]);
                                  }
                                }}
                                className="h-9 w-full bg-background border-border rounded-lg text-xs font-semibold text-foreground placeholder:text-muted-foreground/70"
                              />
                              {liveMatches.length > 0 && (
                                <div className="absolute left-0 right-0 top-10 z-50 rounded-xl border border-primary/30 bg-popover shadow-xl overflow-hidden divide-y divide-border/60">
                                  {liveMatches.map((c: any, idx: number) => {
                                    const displayName = normalizeDisplayName(c.name);
                                    return (
                                      <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => selectQuoteCustomer(c)}
                                        className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-primary/10 transition-colors ${
                                          idx === 0 ? 'bg-primary/5' : ''
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-foreground truncate">{displayName}</div>
                                          <div className="text-[10px] text-muted-foreground truncate">
                                            {[c.nrc ? `NRC: ${c.nrc}` : '', c.nit ? `NIT: ${c.nit}` : '', c.email || '']
                                              .filter(Boolean)
                                              .join(' · ') || 'Cliente Consumidor Final'}
                                          </div>
                                        </div>
                                        {idx === 0 && (
                                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-primary text-primary-foreground shrink-0">
                                            Enter ↵
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                      <CustomerQuickDrawer
                        customer={selectedQuoteCustomer}
                        customerId={selectedQuoteCustomer?.id || null}
                        customerName={selectedQuoteCustomer?.name || customerName || ''}
                        compact
                        onAddToCart={(it) => {
                          const sp = quoteClientPricesMap[String(it.sku || '').trim().toUpperCase()];
                          const unitPrice = sp !== undefined ? sp : it.price;
                          setQuoteItems((prev) => {
                            const existing = prev.find((x) => x.sku === it.sku);
                            if (existing) {
                              return prev.map((x) =>
                                x.sku === it.sku ? { ...x, quantity: x.quantity + 1 } : x
                              );
                            }
                            return [
                              ...prev,
                              {
                                id: it.sku,
                                sku: it.sku,
                                name: it.name,
                                price: unitPrice,
                                quantity: 1,
                              },
                            ];
                          });
                        }}
                      />
                      {quotePriceListName && (
                        <Badge className="h-8 px-2 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 text-[10px] font-black shrink-0">
                          🏷️ {quotePriceListName}
                        </Badge>
                      )}
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 px-2.5 shrink-0 rounded-lg gap-1.5 text-xs font-semibold"
                            title="Seleccionar cliente del directorio"
                          >
                            <Users size={14} className="text-primary" />
                            <span className="hidden sm:inline">Directorio</span>
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent
                          className="w-96 p-0 rounded-xl overflow-hidden bg-popover border-border shadow-xl"
                          align="end"
                        >
                          <div className="p-2.5 border-b border-border">
                            <Input
                              placeholder="Buscar por nombre, NIT o NRC..."
                              value={customerSearch}
                              onChange={e => setCustomerSearch(e.target.value)}
                              className="h-8 text-xs bg-muted/50 border-border rounded-lg"
                            />
                          </div>
                          <ScrollArea className="h-60">
                            {filteredCustomers.length === 0 ? (
                              <div className="p-4 text-center text-xs text-muted-foreground">Sin coincidencias</div>
                            ) : (
                              filteredCustomers.map(c => {
                                const cleanName = /cliente\s*(de\s*)?mostrador/i.test(String(c.name || ''))
                                  ? 'Cliente Consumidor Final'
                                  : (c.name || '');
                                return (
                                  <div
                                    key={c.id}
                                    onClick={() => {
                                      setSelectedQuoteCustomer({ ...c, name: cleanName });
                                      setCustomerName(cleanName);
                                      setCustomerNit(c.nit || '');
                                      setCustomerNrc(c.nrc || '');
                                    }}
                                    className="px-3 py-2.5 hover:bg-muted/60 cursor-pointer border-b border-border/60 transition-colors"
                                  >
                                    <p className="text-xs font-bold text-foreground">{cleanName}</p>
                                    <p className="text-[10px] text-muted-foreground mt-0.5">
                                      {[c.nit ? `NIT: ${c.nit}` : '', c.nrc ? `NRC: ${c.nrc}` : '', c.email || ''].filter(Boolean).join(' · ') || 'Cliente Consumidor Final'}
                                    </p>
                                  </div>
                                );
                              })
                            )}
                          </ScrollArea>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>

                  {/* NIT / DUI */}
                  <div className="md:col-span-2 space-y-1">
                    <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      NIT / DUI
                    </Label>
                    <Input
                      placeholder="Opcional"
                      value={customerNit}
                      onChange={e => setCustomerNit(e.target.value)}
                      className="h-9 bg-background border-border rounded-lg text-xs font-mono"
                    />
                  </div>

                  {/* NRC */}
                  <div className="md:col-span-2 space-y-1">
                    <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      NRC
                    </Label>
                    <Input
                      placeholder="Opcional"
                      value={customerNrc}
                      onChange={e => setCustomerNrc(e.target.value)}
                      className="h-9 bg-background border-border rounded-lg text-xs font-mono"
                    />
                  </div>

                  {/* Vendedor / Asesor */}
                  <div className="md:col-span-3 space-y-1">
                    <Label className="text-[10px] font-bold uppercase tracking-wider text-primary flex items-center gap-1">
                      <UserCheck size={11} /> Asesor Comercial
                    </Label>
                    <Select value={selectedSellerEmail} onValueChange={setSelectedSellerEmail}>
                      <SelectTrigger className="h-9 rounded-lg bg-background border-border text-xs font-semibold">
                        <SelectValue placeholder="Seleccionar Vendedor" />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        {appUsersList.map((u) => (
                          <SelectItem key={u.id} value={u.email} className="text-xs">
                            {u.full_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* SEMÁFORO DE LÍMITE DE CRÉDITO EN LÍNEA */}
                {quoteCreditStatus && (
                  <div
                    className={`px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                      quoteCreditStatus.statusLevel === 'ok'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                        : quoteCreditStatus.statusLevel === 'warning'
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-black uppercase text-[11px]">
                        {quoteCreditStatus.statusLevel === 'ok'
                          ? '✓ Crédito Disponible'
                          : quoteCreditStatus.isExceeded
                          ? `⚠ Límite Excedido (+$${quoteCreditStatus.exceededAmount.toFixed(2)})`
                          : '⚠ Requiere Autorización en Caja'}
                      </span>
                      <span className="text-[11px] opacity-90">{quoteCreditStatus.message}</span>
                    </div>
                    {quoteCreditStatus.needsManagerOverride && (
                      <Badge className="bg-amber-600 text-white border-0 text-[10px] font-bold shrink-0">
                        PIN Requerido en Caja
                      </Badge>
                    )}
                  </div>
                )}
              </div>

              {/* FRANJA OPCIONAL: PRODUCTO ESPECIAL / SIN EXISTENCIA (INTEGRADA) */}
              {showCustomProductForm && (
                <div className="px-4 py-3 border-b border-border bg-primary/[0.04] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-4 space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Nombre Producto Especial</Label>
                    <Input
                      placeholder="Ej. Pedido especial o servicio..."
                      value={customName}
                      onChange={e => setCustomName(e.target.value)}
                      className="h-9 bg-background border-border rounded-lg text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">SKU (Opcional)</Label>
                    <Input
                      placeholder="TEMP-001"
                      value={customSku}
                      onChange={e => setCustomSku(e.target.value)}
                      className="h-9 bg-background border-border rounded-lg text-xs font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Cantidad</Label>
                    <Input
                      type="number"
                      min={1}
                      value={customQty}
                      onChange={e => setCustomQty(e.target.value)}
                      className="h-9 bg-background border-border rounded-lg text-xs font-bold text-center"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Precio ($)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={customPrice}
                      onChange={e => setCustomPrice(e.target.value)}
                      className="h-9 bg-background border-border rounded-lg text-xs font-mono font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Button
                      type="button"
                      onClick={addCustomProduct}
                      className="w-full h-9 rounded-lg text-xs font-bold gap-1"
                    >
                      <Plus size={14} /> Agregar
                    </Button>
                  </div>
                </div>
              )}

              {/* CUERPO UNIFICADO EN 2 COLUMNAS CON DIVISOR FINO (SIN TARJETAS SUELTAS) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-border">

                {/* COLUMNA PRINCIPAL IZQUIERDA (8/12): BUSCADOR ESCRITO/SKU + TABLA VIVA ÚNICA */}
                <div className="xl:col-span-8 flex flex-col min-w-0">
                  {/* Buscador Escrito / Código / SKU directo sobre la tabla */}
                  <div className="p-3 border-b border-border bg-muted/10">
                    <form onSubmit={handleSearchInventory} className="flex gap-2 relative">
                      <div className="relative flex-1">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
                        <Input
                          placeholder="Buscar por código, SKU o nombre (incluye Bajo Pedido) y presiona Enter..."
                          value={searchTerm}
                          onChange={e => {
                            setSearchTerm(e.target.value);
                            if (!e.target.value) setInventory([]);
                          }}
                          className="pl-10 h-11 bg-background border-border rounded-xl text-sm font-medium focus-visible:ring-primary"
                        />

                        {/* Dropdown instantáneo de resultados con stock y fracciones */}
                        {inventory.length > 0 && searchTerm.trim() !== '' && (
                          <div className="absolute left-0 right-0 mt-1.5 bg-popover border border-border shadow-2xl z-50 max-h-80 overflow-y-auto rounded-xl divide-y divide-border/60">
                            {inventory.map(p => {
                              const fracRule = productFractionRules[p.sku];
                              const enabledFracs =
                                fracRule && fracRule.enabledForSale !== false && Array.isArray(fracRule.enabledFractions)
                                  ? fracRule.enabledFractions
                                  : [];
                              return (
                                <div
                                  key={p.id}
                                  onClick={() => addToQuote(p)}
                                  className="px-3.5 py-2.5 hover:bg-muted/60 space-y-1.5 cursor-pointer transition-colors"
                                >
                                  <div className="flex justify-between items-center gap-3">
                                    <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                                      <span className="text-xs font-bold text-foreground truncate">{p.name}</span>
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-[10px] text-muted-foreground font-mono">
                                          {p.sku} {p.category ? `· ${p.category}` : ''}
                                        </span>
                                        {p.isStandby ? (
                                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                            Bajo Pedido · Sin Rotación ({p.standbySupplier || 'Catálogo'})
                                          </span>
                                        ) : p.stock > 0 ? (
                                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                                            Stock: {p.stock}
                                          </span>
                                        ) : (
                                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                                            Sin stock (0)
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="text-xs font-bold text-primary font-mono">
                                        ${p.price.toFixed(2)}
                                      </span>
                                      <span className="h-6 w-6 rounded-md bg-primary/10 text-primary flex items-center justify-center">
                                        <Plus size={13} />
                                      </span>
                                    </div>
                                  </div>
                                  {enabledFracs.length > 0 && (
                                    <div
                                      className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/50"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <span className="text-[9px] font-bold uppercase text-primary mr-1">
                                        Fracciones:
                                      </span>
                                      {enabledFracs.map((frac) => {
                                        const fracPrice =
                                          typeof frac.customSalePrice === 'number' && frac.customSalePrice > 0
                                            ? frac.customSalePrice
                                            : Number((Number(p.price || 0) * frac.factor + Number(frac.suppliesTotalCost || 0)).toFixed(2));
                                        return (
                                          <button
                                            key={frac.fractionText}
                                            type="button"
                                            onClick={() => addFractionToQuote(p, frac)}
                                            className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary border border-primary/25 transition-colors"
                                          >
                                            {frac.fractionText} · ${fracPrice.toFixed(2)}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <Button
                        type="submit"
                        disabled={loadingInv}
                        variant="secondary"
                        className="h-11 px-4 rounded-xl font-bold text-xs gap-1.5 shrink-0"
                      >
                        {loadingInv ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
                        Buscar
                      </Button>
                    </form>
                  </div>

                  {/* Tabla Viva Única de Detalle de Cotización */}
                  <div className="flex-1 overflow-x-auto min-h-[340px]">
                    <Table>
                      <TableHeader className="bg-muted/20 border-b border-border">
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="text-[10px] uppercase font-bold text-muted-foreground w-10 text-center">#</TableHead>
                          <TableHead className="text-[10px] uppercase font-bold text-muted-foreground w-28">Código</TableHead>
                          <TableHead className="text-[10px] uppercase font-bold text-muted-foreground">Descripción</TableHead>
                          <TableHead className="text-[10px] uppercase font-bold text-muted-foreground w-28 text-center">Cantidad</TableHead>
                          <TableHead className="text-[10px] uppercase font-bold text-muted-foreground text-right w-28">Precio Unit.</TableHead>
                          <TableHead className="text-[10px] uppercase font-bold text-muted-foreground text-right w-24">Subtotal</TableHead>
                          <TableHead className="w-10"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {quoteItems.length === 0 ? (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={7} className="text-center py-16 text-xs text-muted-foreground">
                              <Package className="mx-auto mb-2.5 opacity-30" size={28} />
                              <p className="font-semibold text-foreground/70">Cotización lista para llenar</p>
                              <p className="text-[11px] mt-0.5">
                                Escribe un código, SKU o nombre arriba y presiona Enter para agregar productos.
                              </p>
                            </TableCell>
                          </TableRow>
                        ) : (
                          quoteItems.map((item, idx) => (
                            <TableRow key={item.id} className="border-b border-border/60 hover:bg-muted/30">
                              <TableCell className="text-center font-mono text-[11px] text-muted-foreground py-2">
                                {idx + 1}
                              </TableCell>
                              <TableCell className="font-mono text-[11px] text-muted-foreground py-2">
                                {item.sku}
                              </TableCell>
                              <TableCell className="py-2">
                                <div className="font-semibold text-xs text-foreground leading-snug">{item.name}</div>
                                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                  {item.fractionText && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-primary/10 text-primary border border-primary/25">
                                      Fracc: {item.fractionText}
                                    </span>
                                  )}
                                  {item.isStandby ? (
                                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                      Bajo Pedido
                                    </span>
                                  ) : item.availableStock === null || item.availableStock === undefined ? (
                                    <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-muted text-muted-foreground">
                                      Especial
                                    </span>
                                  ) : item.availableStock <= 0 ? (
                                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400">
                                      Sin stock (0)
                                    </span>
                                  ) : item.availableStock < item.quantity * (item.fractionFactor || 1) ? (
                                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                                      Stock: {item.availableStock}
                                    </span>
                                  ) : (
                                    <span className="text-[9px] font-semibold text-emerald-600 dark:text-emerald-400">
                                      ✓ Stock: {item.availableStock}
                                    </span>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="text-center py-2">
                                <div className="inline-flex items-center rounded-lg border border-border bg-background overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                    className="w-6 h-7 text-xs font-bold hover:bg-muted transition-colors"
                                  >
                                    −
                                  </button>
                                  <input
                                    type="number"
                                    value={item.quantity}
                                    onFocus={e => e.target.select()}
                                    onChange={e => updateQuantity(item.id, parseInt(e.target.value) || 1)}
                                    className="w-10 h-7 text-center text-xs font-bold bg-transparent focus:outline-none font-mono"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                    className="w-6 h-7 text-xs font-bold hover:bg-muted transition-colors"
                                  >
                                    +
                                  </button>
                                </div>
                              </TableCell>
                              <TableCell className="text-right py-2">
                                <div className="inline-flex items-center gap-1">
                                  <span className="text-[10px] text-muted-foreground">$</span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={item.price}
                                    onFocus={e => e.target.select()}
                                    onChange={e => updatePrice(item.id, parseFloat(e.target.value) || 0)}
                                    className="w-20 h-7 px-2 text-right font-mono font-bold text-xs bg-background border border-border rounded-lg focus:outline-none focus:border-primary"
                                  />
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-mono font-bold text-xs text-foreground py-2">
                                ${(item.price * item.quantity).toFixed(2)}
                              </TableCell>
                              <TableCell className="text-center py-2">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => removeFromQuote(item.id)}
                                  className="h-7 w-7 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 rounded-lg"
                                >
                                  <Trash2 size={13} />
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {/* COLUMNA DERECHA INTEGRADA (4/12): RESUMEN FISCAL, CONDICIÓN DE PAGO Y ACCIONES */}
                <div className="xl:col-span-4 bg-muted/[0.12] p-4 flex flex-col justify-between gap-5">
                  <div className="space-y-4">
                    {/* Régimen de IVA */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Cálculo IVA
                      </span>
                      <div className="inline-flex p-0.5 rounded-lg bg-muted/80 border border-border">
                        <button
                          type="button"
                          onClick={() => setTaxMode('con-iva')}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all ${
                            taxMode === 'con-iva'
                              ? 'bg-primary text-primary-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Con IVA (13%)
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaxMode('sin-iva')}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all ${
                            taxMode === 'sin-iva'
                              ? 'bg-primary text-primary-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Sin IVA
                        </button>
                      </div>
                    </div>

                    {/* Desglose Fiscal Limpio */}
                    <div className="space-y-2 pt-2 border-t border-border">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Subtotal Gravado</span>
                        <span className="font-mono font-semibold text-foreground">${subtotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>IVA (13%)</span>
                        <span className="font-mono font-semibold text-foreground">${iva.toFixed(2)}</span>
                      </div>
                      <div className="pt-2.5 mt-1 border-t border-border flex items-baseline justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                          Total Cotizado
                        </span>
                        <span className="text-3xl font-black font-mono tracking-tight text-foreground">
                          <span className="text-lg text-muted-foreground mr-0.5">$</span>
                          {total.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {/* Forma de Pago en botones rápidos de 1 clic */}
                    <div className="space-y-2 pt-3 border-t border-border">
                      <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Condición / Forma de Pago
                      </Label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { value: 'Efectivo', label: 'Efectivo' },
                          { value: 'Tarjeta', label: 'Tarjeta' },
                          { value: 'Transferencia', label: 'Transf.' },
                          { value: 'Cheque', label: 'Cheque' },
                          { value: 'Credito', label: 'Crédito' },
                        ].map((pm) => {
                          const active = quotePaymentMethod === pm.value;
                          return (
                            <button
                              key={pm.value}
                              type="button"
                              onClick={() => setQuotePaymentMethod(pm.value)}
                              className={`h-8 rounded-lg text-[11px] font-bold border transition-all ${
                                active
                                  ? pm.value === 'Credito'
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/50 shadow-sm'
                                    : 'bg-primary text-primary-foreground border-primary shadow-sm'
                                  : 'bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/60'
                              }`}
                            >
                              {pm.label}
                            </button>
                          );
                        })}
                        {quotePaymentMethod === 'Credito' && (
                          <div className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-1.5 h-8">
                            <input
                              type="number"
                              min={1}
                              value={quoteCreditDays}
                              onChange={e => setQuoteCreditDays(e.target.value)}
                              className="w-full bg-transparent text-center text-[11px] font-mono font-bold text-amber-700 dark:text-amber-300 focus:outline-none"
                              title="Plazo en días"
                            />
                            <span className="text-[9px] font-bold text-amber-700/80 dark:text-amber-300/80 shrink-0">d</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Acciones Principales */}
                  <div className="space-y-2 pt-3 border-t border-border">
                    <Button
                      type="button"
                      onClick={() => handleSavePreInvoice(false, 'CAJA')}
                      disabled={quoteItems.length === 0 || isSaving}
                      className="w-full h-11 rounded-xl text-xs font-black tracking-wide gap-2 shadow-sm"
                    >
                      {isSaving ? <Loader2 className="animate-spin" size={16} /> : <Send size={15} />}
                      {isSaving ? 'GUARDANDO PRE-FACTURA...' : 'GUARDAR Y ENVIAR A CAJA'}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleSavePreInvoice(false, 'COTIZAR')}
                      disabled={quoteItems.length === 0 || isSaving}
                      className="w-full h-9 rounded-xl text-xs font-bold gap-1.5 border-indigo-500/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10"
                    >
                      <FileText size={13} /> Solo Guardar Cotización (No enviar a Caja aún)
                    </Button>

                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleSavePreInvoice(true, 'CAJA')}
                        disabled={quoteItems.length === 0 || isSaving}
                        className="h-9 rounded-xl text-xs font-bold gap-1.5"
                      >
                        <Printer size={13} /> Guardar e Imprimir
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={handlePrintCurrentQuote}
                        disabled={quoteItems.length === 0}
                        className="h-9 rounded-xl text-xs font-bold gap-1.5"
                      >
                        <Printer size={13} /> Solo Imprimir
                      </Button>
                    </div>

                    {standbyQuoteItems.length > 0 && (
                      <button
                        type="button"
                        onClick={handleSendStandbyItemsToPurchaseOrder}
                        className="w-full rounded-xl py-2.5 px-3 text-[11px] font-bold text-amber-800 dark:text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 transition-colors flex items-center justify-center gap-2"
                      >
                        <Truck size={14} /> Pedir {standbyQuoteItems.length} ítem(s) Bajo Pedido en OC
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* PIE COMPACTO DE ACCESO RÁPIDO A SEGUIMIENTO Y CAJA (SIN MEZCLAR LA LISTA CON EL FORMULARIO) */}
              {(quoteCounts.openTotal > 0 || quoteCounts.historial > 0) && (
                <div className="px-4 py-2.5 border-t border-border bg-muted/20 rounded-b-3xl flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    <FileText size={13} className="text-primary" />
                    <span>
                      <strong className="text-foreground">{quoteCounts.listasCaja}</strong> lista(s) para caja
                      {quoteCounts.seguimiento > 0 ? (
                        <> · <strong className="text-foreground">{quoteCounts.seguimiento}</strong> en seguimiento</>
                      ) : null}
                      {quoteCounts.historial > 0 ? (
                        <> · <strong className="text-foreground">{quoteCounts.historial}</strong> en historial</>
                      ) : null}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQuickFilter(quoteCounts.listasCaja > 0 ? 'listas_caja' : quoteCounts.seguimiento > 0 ? 'seguimiento' : 'historial');
                      setQuoteSubTab('gestion');
                    }}
                    className="h-7 text-[11px] font-bold rounded-lg gap-1"
                  >
                    Ver en Seguimiento y Caja →
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* PLANTILLA DE IMPRESIÓN CORPORATIVA PROFESIONAL (VISIBLE SOLO AL IMPRIMIR) */}
      <div
        className={`hidden print:block w-full max-w-4xl mx-auto p-8 bg-white text-black font-sans leading-relaxed ${
          printConfig.fontSize === 'small' ? 'text-[10px]' : printConfig.fontSize === 'large' ? 'text-sm' : 'text-xs'
        }`}
      >
        <div
          className={`flex ${
            printConfig.logoPosition === 'center'
              ? 'flex-col items-center text-center'
              : printConfig.logoPosition === 'right'
              ? 'flex-row-reverse justify-between items-start'
              : 'justify-between items-start'
          } border-b-2 pb-5 mb-6`}
          style={{ borderBottomColor: printConfig.accentColor || '#1e293b' }}
        >
          {printConfig.showLogo && printConfig.logoUrl && (
            <div className="mb-4">
              <img src={printConfig.logoUrl} alt="Logo" className="max-h-16 max-w-[200px] object-contain" />
            </div>
          )}
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-900">{printConfig.companyName}</h1>
            {printConfig.slogan && (
              <p className="text-[9px] uppercase font-bold tracking-widest text-slate-500 mt-0.5">{printConfig.slogan}</p>
            )}
            <div className="text-[10px] text-slate-600 mt-3 space-y-0.5">
              {printConfig.address && <p>{printConfig.address}</p>}
              {printConfig.phone && <p>Teléfono: {printConfig.phone}</p>}
              {printConfig.email && <p>Correo: {printConfig.email}</p>}
              <p>
                {printConfig.nit ? `NIT: ${printConfig.nit} ` : ''}
                {printConfig.nrc ? `| NRC: ${printConfig.nrc}` : ''}
              </p>
            </div>
          </div>
          <div className={printConfig.logoPosition === 'center' ? 'text-center mt-4' : 'text-right'}>
            <div
              className="text-white px-4 py-2 rounded-lg inline-block"
              style={{ backgroundColor: printConfig.accentColor || '#0f172a' }}
            >
              <p className="text-[8px] uppercase font-bold tracking-widest opacity-80">PRE-FACTURA / COTIZACIÓN</p>
              <p className="text-lg font-mono font-bold">{quoteNumber}</p>
            </div>
            <div className="text-[10px] text-slate-600 mt-3 space-y-0.5">
              <p>
                <span className="font-bold text-slate-800">Fecha de Emisión:</span>{' '}
                {new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
              <p>
                <span className="font-bold text-slate-800">Validez:</span> 15 Días Calendario
              </p>
            </div>
          </div>
        </div>

        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mb-6 grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <p className="text-[9px] uppercase font-black text-slate-400 tracking-wider">Cliente / Solicitante</p>
            <p className="text-sm font-bold text-slate-900">{customerName || 'Consumidor Final / Cliente General'}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <p className="text-[9px] uppercase font-black text-slate-400 tracking-wider">NIT / DUI</p>
              <p className="text-xs font-mono font-semibold text-slate-800">{customerNit || 'N/A'}</p>
            </div>
            <div className="space-y-1">
              <p className="text-[9px] uppercase font-black text-slate-400 tracking-wider">NRC</p>
              <p className="text-xs font-mono font-semibold text-slate-800">{customerNrc || 'N/A'}</p>
            </div>
          </div>
        </div>

        <table className="w-full border-collapse mb-8 text-xs">
          <thead>
            <tr className="text-left text-white" style={{ backgroundColor: printConfig.accentColor || '#0f172a' }}>
              <th className="py-2.5 px-3 font-bold w-[60px] text-center rounded-l-lg">CANT.</th>
              <th className="py-2.5 px-3 font-bold w-[120px]">CÓDIGO / SKU</th>
              <th className="py-2.5 px-3 font-bold">DESCRIPCIÓN DEL PRODUCTO</th>
              <th className="py-2.5 px-3 font-bold text-right w-[100px]">P. UNITARIO</th>
              <th className="py-2.5 px-3 font-bold text-right w-[120px] rounded-r-lg">SUBTOTAL</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {quoteItems.map((item, idx) => (
              <tr key={item.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                <td className="py-3 px-3 text-center font-bold text-slate-900">{item.quantity}</td>
                <td className="py-3 px-3 font-mono text-slate-600">{item.sku}</td>
                <td className="py-3 px-3">
                  <span className="font-bold text-slate-900 block">{item.name}</span>
                </td>
                <td className="py-3 px-3 text-right font-semibold text-slate-800">${item.price.toFixed(2)}</td>
                <td className="py-3 px-3 text-right font-bold text-slate-900">${(item.price * item.quantity).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-between items-start gap-8 mt-6">
          <div className="text-[10px] text-slate-500 max-w-md space-y-1.5 whitespace-pre-line">
            <p className="font-bold text-slate-700 uppercase tracking-wider mb-1">Términos y Condiciones Generales</p>
            {printConfig.termsConditions
              ? printConfig.termsConditions.replace(/{iva_detail}/g, taxMode === 'con-iva' ? 'ya incluyen IVA (13%)' : 'no incluyen IVA')
              : '1. Los precios indicados están expresados en USD.\n2. Este documento no descuenta inventario físico.'}
            {printConfig.extraNotes && <p className="mt-2 text-slate-400 italic font-medium">{printConfig.extraNotes}</p>}
          </div>
          <div className="w-[280px] bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
            <div className="flex justify-between text-xs text-slate-600">
              <span>Subtotal Gravado:</span>
              <span className="font-semibold text-slate-800">${subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-600">
              <span>IVA (13%):</span>
              <span className="font-semibold text-slate-800">${iva.toFixed(2)}</span>
            </div>
            <div
              className="flex justify-between text-sm font-black pt-2 border-t"
              style={{ borderTopColor: printConfig.accentColor || '#e2e8f0' }}
            >
              <span>TOTAL NETO (USD):</span>
              <span className="text-base font-black" style={{ color: printConfig.accentColor || '#0f172a' }}>
                ${total.toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        {printConfig.showSignatureFields && (
          <div className="grid grid-cols-2 gap-12 mt-20 pt-10 border-t border-slate-100 text-center text-xs">
            <div className="space-y-1.5">
              <div className="w-48 border-b border-slate-400 mx-auto h-8"></div>
              <p className="font-bold text-slate-700">Firma Autorizada y Sello</p>
              <p className="text-[9px] text-slate-400 uppercase tracking-wide">Asesor Comercial</p>
            </div>
            <div className="space-y-1.5">
              <div className="w-48 border-b border-slate-400 mx-auto h-8"></div>
              <p className="font-bold text-slate-700">Aceptado por el Cliente</p>
              <p className="text-[9px] text-slate-400 uppercase tracking-wide">Nombre, Firma y Sello del Solicitante</p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
