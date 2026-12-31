
'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { 
  ChevronDown,
  Search, 
  Plus, 
  Trash2, 
  ArrowLeft, 
  ArrowLeftRight, 
  ShoppingCart,
  History,
  Calculator,
  Receipt,
  Wallet,
  Landmark,
  CreditCard as CardIcon,
  Users,
  AlertTriangle,
  Loader2,
  CheckCircle2,
  Printer,
  Mail,
  PlusCircle,
  Coins,
  DollarSign,
  TrendingDown,
  TrendingUp,
  ArrowDownCircle,
  FileText,
  Ban,
  RotateCcw,
  AlertCircle,
  SlidersHorizontal,
  Filter,
  Package,
  Calendar,
  Store,
  Warehouse,
  Clock,
  Save,
  Sparkles,
  Eye,
  Lock,
  KeyRound,
  UserCheck,
  BookOpen,
  X,
  ShieldCheck,
  Layers,
  Split,
  Copy,
  RefreshCw,
  Wifi,
  WifiOff,
  CloudOff,
  FileSpreadsheet,
  Banknote,
  MessageCircle,
  UserCog,
  UserPlus,
  Download,
  ClipboardCheck,
  Send,
  Bike
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  buildCoOccurrenceIndex,
  getCrossSellSuggestions,
  type CoOccurrenceIndex
} from '@/lib/pos-cross-sell';
import {
  openWhatsappStatement,
  sendEmailAccountStatement
} from '@/lib/statement-delivery';
import { logAuditEvent } from '@/lib/audit-trail';
import {
  checkDteInvalidationDeadline,
  registerDteReturnEvent,
} from '@/lib/hacienda-tax-2026';
import {
  fetchSystemAppUsers,
  getSafeOperatorLabel,
  isPlatformOwnerHiddenEmail,
  resolveCatalogItemNames,
  sanitizeVisibleEmail,
} from '@/lib/session-operator';
import {
  callQuoteActionApi,
  fetchCommercialPromotionsAndSettings,
  verifyRolePinClient,
  type CommercialPromotion,
} from '@/lib/quotes-crm-unified';
import {
  loadProductFractionRules,
  ProductFractionRule,
  MEASURE_UNITS_CATALOG,
  computeSuppliesCost,
} from '@/lib/product-fraction-rules';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';
import { resolveMatchingCreditNoteAlerts } from '@/lib/credit-note-alerts';
import { loadProductCombos, type ProductCombo } from '@/lib/product-combos';
import {
  loadCrmPromotions,
  evaluateCartPromotions,
  type CrmPromotion,
  type MatchedPromotion,
} from '@/lib/crm-promotions';
import {
  validateContribuyenteMH,
  calculateIvaRetention1Percent
} from '@/lib/hacienda-sv-catalogs';
import {
  buildAccountStatementHtml,
  buildCashClosingDocumentHtml,
  buildCreditNoteDocumentHtml,
  buildInvoiceDocumentHtml,
  buildMultiClientReceivablesReportHtml,
  buildQuotationDocumentHtml,
  buildSalesByTaxTypeReportHtml,
  getCachedDefaultPrinterSettings,
  loadDefaultPrinterSettings,
  loadPrintBranding,
  printHtmlDocument,
  type CashDeliveryEntry,
  type TaxTypeDocumentRow
} from '@/lib/print-engine';
import { buildDteV2Document } from '@/lib/dte/schemas-v2';
import { loadInventoryCategories } from '@/lib/physical-count';
import DailyPhysicalCountPanel from '@/app/logistica/components/DailyPhysicalCountPanel';
import {
  cacheOfflineCatalog,
  getOfflineCatalog,
  deductOfflineCatalogStock,
  getOfflineSalesQueue,
  enqueueOfflineSale,
  syncOfflineSalesQueue,
  allocateOfflineStationCorrelative,
  OfflineSaleRecord
} from '@/lib/offline-pos';
import { smartFilterAndSort } from '@/lib/smart-search';
import {
  DRIVER_STATUS_META,
  enqueueInvoiceToMotoRoute,
  loadMotoRoutesState,
  type MotoPriorityLevel,
  type MotoUnit,
} from '@/lib/moto-dispatch';
import { CashierMotoSyncModal } from '@/components/CashierMotoSyncModal';
import { receiveTransferInStore } from '@/lib/transfer-reception';
import { FocoVentaKPI } from '@/components/FocoVentaKPI';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { useUser } from '@/supabase/compat';
import { canViewAllBranches, isSupervisorOrAdmin } from '@/supabase/use-user';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { useToast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ModeToggle } from '@/components/mode-toggle';
import { ModuleManualButton } from '@/components/ModuleManualButton';
import { sendDocumentEmailClient } from '@/lib/mail/client-mail';
import { CustomerHistoryDialog } from './components/CustomerHistoryDialog';
import { CustomerQuickDrawer } from './components/CustomerQuickDrawer';
import { SalesDaysSummaryModal } from './components/SalesDaysSummaryModal';
import QuickCustomerEditDialog from './components/QuickCustomerEditDialog';
import { DteEmailSimulationModal, type DteEmailSalePayload } from '@/components/DteEmailSimulationModal';
import {
  appendDteTransmission,
  buildOfficialDteJson,
  loadDteTransmissions,
  loadHaciendaSandboxConfig,
  transmitDteViaSandbox,
} from '@/lib/hacienda-sandbox';
import {
  CONTINGENCY_CHANGED_EVENT,
  MH_CONTINGENCY_TYPES,
  MH_INVALIDATION_TYPES,
  addDteToActiveContingencySession,
  buildOfficialInvalidationEventJson,
  closeContingencySessionLocal,
  getActiveContingencySessionLocal,
  openContingencySession,
  transmitInvalidationEventToMh,
  type DteContingencySession,
  type MhContingencyCode,
  type MhInvalidationType,
} from '@/lib/dte/events-v2';
import {
  CreditOverrideAuthorization,
  evaluateCustomerCreditStatus,
  loadManagerCreditPin,
  logCreditOverrideAudit,
  saveManagerCreditPin,
  verifySecurityPin,
} from '@/lib/credit-authorization';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { useStation } from './components/use-station';
import { useTabs } from '@/hooks/use-tabs';
import { useModuleConfig } from '@/supabase/use-module-config';
import { useBms, logNexbotEvent } from '@/contexts/BmsContext';
import { useInbox } from '@/contexts/InboxContext';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import type { CartItem, PaymentMethod } from './components/types';
import QuotationsTab from './components/QuotationsTab';
import ProcurementRequisitionSheet from '@/components/ProcurementRequisitionSheet';

function getLocalYmd(d: Date): string {
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const y = valid.getFullYear();
  const m = String(valid.getMonth() + 1).padStart(2, '0');
  const day = String(valid.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function BillingPage() {
  const { user, role, isAdmin, permissions, branchId: userAssignedBranchId, assignedWarehouseId } = useUser();
  const router = useRouter();
  const { toast } = useToast();
  const isUserAdmin = isSupervisorOrAdmin(role) || isAdmin;
  const restrictedWarehouseId = !isUserAdmin && assignedWarehouseId ? assignedWarehouseId : null;
  const canSeeAllBranches = canViewAllBranches(role, permissions);
  const [invalidatingSale, setInvalidatingSale] = useState<any | null>(null);
  const [invalidationReason, setInvalidationReason] = useState('');
  const [invalidationPin, setInvalidationPin] = useState('');
  const [invalidationType, setInvalidationType] = useState<MhInvalidationType>(2);
  const [invalidationReplacementUuid, setInvalidationReplacementUuid] = useState('');
  const [invalidationRestoreStock, setInvalidationRestoreStock] = useState(true);
  const [invalidationNotifyCustomer, setInvalidationNotifyCustomer] = useState(true);
  const [invalidationNotifyEmail, setInvalidationNotifyEmail] = useState('');
  const [isInvalidatingSubmitting, setIsInvalidatingSubmitting] = useState(false);

  // Modo Contingencia MH (CAT-005, Modelo Diferido tipoModelo=2, tipoOperacion=2)
  const [activeContingency, setActiveContingency] = useState<DteContingencySession | null>(null);
  const [isContingencyDialogOpen, setIsContingencyDialogOpen] = useState(false);
  const [contingencyCause, setContingencyCause] = useState<MhContingencyCode>(3);
  const [contingencyReason, setContingencyReason] = useState('Falla en el suministro de servicio de Internet del emisor');
  const [paymentCorrectionReason, setPaymentCorrectionReason] = useState('');
  const [paymentCorrectionPin, setPaymentCorrectionPin] = useState('');
  const [ticketPrintCopies, setTicketPrintCopies] = useState<number>(() => {
    try {
      return Math.max(1, Math.min(5, Number(getCachedDefaultPrinterSettings().ticketCopies || 1)));
    } catch {
      return 1;
    }
  });
  const [isSalesRequisitionOpen, setIsSalesRequisitionOpen] = useState(false);
  const { config } = useModuleConfig();
  const { isModuleAllowed, isTabVisible, isSubTabVisible } = useTenantPlan();
  const { processChange, triggerArqueoAlert } = useBms();
  const { openEntityThread, submitNewThread } = useInbox();

  const station = useStation(user?.email);
  const { activeStation, activeWarehouse, availableStations, establishedStationId, clearEstablishedStation, establishStation } = station;

  // Filtrar estaciones disponibles por bodega/sucursal asignada para usuarios no administradores
  const filteredAvailableStations = useMemo(() => {
    if (isUserAdmin || canSeeAllBranches) return availableStations;
    if (restrictedWarehouseId) {
      const byWh = availableStations.filter((st: any) => st.warehouse_id === restrictedWarehouseId);
      if (byWh.length > 0) return byWh;
    }
    return availableStations;
  }, [availableStations, isUserAdmin, canSeeAllBranches, restrictedWarehouseId]);

  const handleAssignStation = async (stationId: string) => {
    await station.assignStation(stationId);
    setSearchTerm('');
    setInventory([]);
    setCart([]);
    setSelectedQuoteId(null);
  };

  const handleClearEstablishedStation = clearEstablishedStation;
  const handleEstablishStation = establishStation;

  const billingTabs = useMemo(() => {
    const tabs = [
      { id: 'facturacion', key: 'billing_facturacion' },
      { id: 'historial', key: 'billing_historial' },
      { id: 'ajustes_devoluciones', key: 'billing_ajustes' },
      { id: 'arqueo', key: 'billing_arqueo' },
      { id: 'creditos', key: 'billing_creditos' },
      { id: 'cotizacion', key: 'billing_cotizacion' },
    ];
    return tabs;
  }, [isUserAdmin]);

  const { activeTab, setActiveTab } = useTabs(config, billingTabs, 'facturacion');

  const [pendingUrlAddSku, setPendingUrlAddSku] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawTab = (params.get('tab') || '').toLowerCase().trim();
    const rawAddSku = (params.get('addSku') || '').trim();
    if (rawAddSku) {
      setPendingUrlAddSku(rawAddSku);
    }
    if (!rawTab) return;
    const normalized =
      rawTab === 'cotizaciones'
        ? 'cotizacion'
        : rawTab === 'cxc'
        ? 'creditos'
        : rawTab === 'corte'
        ? 'arqueo'
        : rawTab;
    if (billingTabs.some((t) => t.id === normalized)) {
      setActiveTab(normalized);
    }
  }, [billingTabs, setActiveTab]);

  const [searchTerm, setSearchTerm] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [isCustomerPopoverOpen, setIsCustomerPopoverOpen] = useState(false);
  const [isQuickCustomerModalOpen, setIsQuickCustomerModalOpen] = useState(false);
  const [quickCustomerMode, setQuickCustomerMode] = useState<'edit' | 'new'>('edit');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [productFractionRules, setProductFractionRules] = useState<Record<string, ProductFractionRule>>({});

  useEffect(() => {
    loadProductFractionRules().then(rules => setProductFractionRules(rules));
  }, []);
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Customer & Payment States
  const [docType, setDocType] = useState<'CF' | 'CCF'>('CF');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Efectivo');
  const [splitAmounts, setSplitAmounts] = useState<{
    cash: string;
    card: string;
    transfer: string;
    credit: string;
    cheque: string;
  }>({
    cash: '',
    card: '',
    transfer: '',
    credit: '',
    cheque: ''
  });
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [bankAccounts, setBankAccounts] = useState<Array<{ id: string; bank_name: string; account_number?: string; account_type?: string }>>([]);
  const [selectedTransferBankId, setSelectedTransferBankId] = useState<string>('');
  const [transferReference, setTransferReference] = useState<string>('');
  const [cardLast4, setCardLast4] = useState<string>('');
  const [cardBrand, setCardBrand] = useState<string>('Visa');
  const [salesPaymentMeta, setSalesPaymentMeta] = useState<Record<string, any>>({});
  const [lastClosingDateStr, setLastClosingDateStr] = useState<string | null>(null);
  const [clientPricesMap, setClientPricesMap] = useState<Record<string, number>>({});
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null);

  // Vendedor / Colaborador para Metas y Comisiones
  const [appUsersList, setAppUsersList] = useState<any[]>([]);
  const [selectedSellerEmail, setSelectedSellerEmail] = useState<string>('');

  useEffect(() => {
    fetchSystemAppUsers().then(users => {
      setAppUsersList(users);
      if (users.length > 0) {
        const loggedUser = users.find(u => u.email?.toLowerCase() === user?.email?.toLowerCase());
        if (loggedUser) {
          setSelectedSellerEmail(loggedUser.email);
        } else {
          setSelectedSellerEmail(users[0].email);
        }
      }
    });
  }, [user]);

  // --- PERSISTENCIA Y DESCUENTOS (fuente única: localStorage con guardia de hidratación) ---
  const [selectedQuoteId, setSelectedQuoteId] = useState<string | null>(null);
  const draftHydratedRef = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedCart = localStorage.getItem('billing_draft_cart');
        const savedCustomer = localStorage.getItem('billing_draft_customer');
        const savedQuoteId = localStorage.getItem('billing_draft_quote_id');
        const savedPrefs = localStorage.getItem('billing_draft_prefs');
        if (savedCart) {
          const parsedCart = JSON.parse(savedCart);
          if (Array.isArray(parsedCart)) setCart(parsedCart);
        }
        if (savedCustomer) {
          const c = JSON.parse(savedCustomer);
          if (c.name) setCustomerName(c.name);
          if (c.email) setCustomerEmail(c.email);
          if (c.selected) setSelectedCustomer(c.selected);
        }
        if (savedQuoteId && savedQuoteId.trim()) {
          setSelectedQuoteId(savedQuoteId.trim());
        }
        if (savedPrefs) {
          const p = JSON.parse(savedPrefs);
          if (p.docType) setDocType(p.docType);
          if (p.paymentMethod) setPaymentMethod(p.paymentMethod);
        }
      } catch (e) {
        console.error('Error loading draft', e);
      } finally {
        draftHydratedRef.current = true;
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && draftHydratedRef.current) {
      localStorage.setItem('billing_draft_cart', JSON.stringify(cart));
      localStorage.setItem('billing_draft_customer', JSON.stringify({
        name: customerName,
        email: customerEmail,
        selected: selectedCustomer
      }));
      localStorage.setItem('billing_draft_prefs', JSON.stringify({
        docType,
        paymentMethod,
      }));
      if (selectedQuoteId) {
        localStorage.setItem('billing_draft_quote_id', selectedQuoteId);
      } else {
        localStorage.removeItem('billing_draft_quote_id');
      }
    }
  }, [cart, customerName, customerEmail, selectedCustomer, selectedQuoteId, docType, paymentMethod]);

  useEffect(() => {
    // Si el cliente tiene Lista de Precios Especial, prevalece su tarifa especial (no acumular descuento VIP/perfil encima)
    if (selectedCustomer?.price_list_id) return;
    setCart(prev => prev.map(item => {
      // Respetar precios exactos ya negociados/cotizados en una Pre-Factura cargada o promociones activas
      if ((item as any).fromQuotation || (item as any).promoApplied || (item as any).isComboBlock) return item;
      let discount = 0;
      const profile = selectedCustomer?.benefit_profile?.toLowerCase() || '';
      if (profile.includes('constructor')) discount = 0.15;
      else if (profile.includes('distribuidor')) discount = 0.20;
      else if (profile.includes('vip')) discount = 0.10;
      
      const base = Number((item as any).originalPrice ?? item.price) || 0;
      const discountedBase = Number((base * (1 - discount)).toFixed(4));
      const fracFactor = Number((item as any).fractionFactor || 1);
      const suppliesCost = Number((item as any).suppliesCost || 0);
      const nextPrice =
        fracFactor !== 1
          ? Number(((discountedBase * fracFactor) + suppliesCost).toFixed(2))
          : Number(discountedBase.toFixed(2));
      return {
        ...item,
        originalPrice: base,
        baseUnitPrice: discountedBase,
        price: nextPrice,
      };
    }));
  }, [selectedCustomer]);
  // --------------------------------

  // --- QUOTATIONS & PENDING DRAFTS ---
  const [showQuotationsDialog, setShowQuotationsDialog] = useState(false);
  const [showPendingDraftsDialog, setShowPendingDraftsDialog] = useState(false);
  const [quotationsList, setQuotationsList] = useState<any[]>([]);
  const [pendingDraftsList, setPendingDraftsList] = useState<any[]>([]);
  const [loadingQuotes, setLoadingQuotes] = useState(false);
  const [selectedPendingSaleId, setSelectedPendingSaleId] = useState<string | null>(null);

  const [quoteSearchTerm, setQuoteSearchTerm] = useState('');

  const fetchQuotations = async () => {
    setLoadingQuotes(true);
    try {
      const [{ data: quotesData, error }, { data: sellerMetaRow }] = await Promise.all([
        supabase
          .from('quotations')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(120),
        supabase
          .from('system_config')
          .select('value')
          .eq('key', 'quotations_seller_metadata')
          .maybeSingle()
      ]);
      if (error) throw error;

      let localSellerMeta: Record<string, { sellerEmail?: string; sellerName?: string; paymentMethod?: string; creditDays?: number }> = {};
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem('nexway_quotations_seller_meta');
          if (raw) localSellerMeta = JSON.parse(raw);
        } catch {}
      }
      const remoteSellerMeta: Record<string, { sellerEmail?: string; sellerName?: string; paymentMethod?: string; creditDays?: number }> =
        sellerMetaRow?.value && typeof sellerMetaRow.value === 'object' ? sellerMetaRow.value : {};
      const combinedSellerMeta = { ...localSellerMeta, ...remoteSellerMeta };

      // Cola exclusiva de Caja POS: solo LISTA_PARA_CAJA (o registros legados PENDIENTE sin estado_comercial).
      // EN_ESPERA pertenece exclusivamente a Borradores/Pendientes; excluye siempre facturadas/cerradas.
      const closedStates = new Set(['FACTURADA', 'CONVERTIDA', 'CANCELADA', 'PERDIDA', 'VENCIDA', 'COMPLETADA', 'EN_ESPERA']);
      const normalizedQuotes = (quotesData || [])
        .filter((q: any) => {
          const estadoCom = String(q.estado_comercial || '').toUpperCase().trim();
          const st = String(q.status || '').toUpperCase().trim();
          if (closedStates.has(st) || closedStates.has(estadoCom)) {
            return false;
          }
          if (estadoCom) {
            return estadoCom === 'LISTA_PARA_CAJA';
          }
          return st === 'PENDIENTE';
        })
        .map((q: any) => ({
          ...q,
          quote_number: q.quote_number || `PRE-${String(q.id).slice(0, 6).toUpperCase()}`,
          sellerEmail: combinedSellerMeta[q.id]?.sellerEmail || '',
          sellerName: combinedSellerMeta[q.id]?.sellerName || q.vendedor_nombre || '',
          paymentMethod: combinedSellerMeta[q.id]?.paymentMethod || q.payment_method || 'Efectivo',
          creditDays: combinedSellerMeta[q.id]?.creditDays || q.credit_days || 30,
          isPreFacturaSale: false
        }));

      // También incluir cualquier pre-factura legacy que hubiera quedado en sales (PENDIENTE_COBRO) aislada por sucursal
      const enforcedBranchId = !canSeeAllBranches && userAssignedBranchId ? userAssignedBranchId : activeBranchId;
      let legacyPreFacturas: any[] = [];
      try {
        let preSalesQ = supabase
          .from('sales')
          .select('*')
          .eq('status', 'PENDIENTE_COBRO')
          .order('created_at', { ascending: false });
        if (!canSeeAllBranches && enforcedBranchId) {
          preSalesQ = preSalesQ.eq('branch_id', enforcedBranchId);
        }
        const { data: preSales } = await preSalesQ;
        if (preSales && preSales.length > 0) {
          const saleIds = preSales.map((s: any) => s.id);
          const { data: dbItems } = await supabase
            .from('sales_items')
            .select('*')
            .in('sale_id', saleIds);
          const catalogLookup = await resolveCatalogItemNames(
            dbItems || [],
            masterCatalog.length > 0 ? masterCatalog : inventory
          );
          const itemsBySale: Record<string, any[]> = {};
          (dbItems || []).forEach((it: any) => {
            if (!itemsBySale[it.sale_id]) itemsBySale[it.sale_id] = [];
            const skuKey = String(it.sku || '').trim().toUpperCase();
            itemsBySale[it.sale_id].push({
              id: it.id,
              sku: it.sku,
              name: catalogLookup.get(skuKey) || it.product_name || it.name || it.sku,
              price: Number(it.price) || 0,
              quantity: Number(it.quantity) || 0
            });
          });
          legacyPreFacturas = preSales.map((pf: any) => {
            const matchedCust = pf.customer_id ? customers.find((c: any) => c.id === pf.customer_id) : null;
            return {
              id: pf.id,
              quote_number: pf.correlative || `PRE-${String(pf.id).slice(0, 6).toUpperCase()}`,
              customer_name: pf.customer_name || matchedCust?.name || 'Consumidor Final',
              total: Number(pf.total) || 0,
              status: 'PENDIENTE',
              created_at: pf.created_at,
              items: itemsBySale[pf.id] || [],
              isPreFacturaSale: true
            };
          });
        }
      } catch {}

      setQuotationsList([...normalizedQuotes, ...legacyPreFacturas]);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudieron cargar las cotizaciones / pre-facturas' });
    } finally {
      setLoadingQuotes(false);
    }
  };

  useEffect(() => {
    fetchQuotations();
  }, []);

  const fetchPendingDrafts = async () => {
    setLoadingQuotes(true);
    let remoteDrafts: any[] = [];
    try {
      // 1. Cargar Pre-Facturas pendientes desde public.sales (aislado por sucursal si aplica)
      const enforcedBranchId = !canSeeAllBranches && userAssignedBranchId ? userAssignedBranchId : activeBranchId;
      let preFacturasQ = supabase
        .from('sales')
        .select('*')
        .eq('status', 'PENDIENTE_COBRO')
        .order('created_at', { ascending: false });
      if (!canSeeAllBranches && enforcedBranchId) {
        preFacturasQ = preFacturasQ.eq('branch_id', enforcedBranchId);
      }
      const { data: preFacturas, error: preErr } = await preFacturasQ;

      if (!preErr && preFacturas) {
        const saleIds = preFacturas.map(s => s.id);
        let itemsBySale: Record<string, any[]> = {};
        if (saleIds.length > 0) {
          const { data: dbItems } = await supabase
            .from('sales_items')
            .select('*')
            .in('sale_id', saleIds);
          const catalogLookup = await resolveCatalogItemNames(
            dbItems || [],
            masterCatalog.length > 0 ? masterCatalog : inventory
          );
          (dbItems || []).forEach(it => {
            if (!itemsBySale[it.sale_id]) itemsBySale[it.sale_id] = [];
            const skuKey = String(it.sku || '').trim().toUpperCase();
            itemsBySale[it.sale_id].push({
              id: it.id,
              sku: it.sku,
              name: catalogLookup.get(skuKey) || it.product_name || it.name || it.sku,
              price: Number(it.price) || 0,
              quantity: Number(it.quantity) || 0
            });
          });
        }

        remoteDrafts = preFacturas.map(pf => {
          const matchedCust = pf.customer_id ? customers.find((c: any) => c.id === pf.customer_id) : null;
          return {
            id: pf.id,
            quote_number: pf.correlative,
            customer_name: pf.customer_name || matchedCust?.name || 'Consumidor Final',
            total: Number(pf.total) || 0,
            created_at: pf.created_at,
            seller_email: pf.seller_email,
            station_name: pf.station_name,
            items: itemsBySale[pf.id] || [],
            isPreFactura: true
          };
        });
      }
    } catch (e) {
      console.error('Error fetching remote prefacturas:', e);
    }

    let localDrafts: any[] = [];
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('nexway_draft_sales_list');
      if (stored) {
        try {
          localDrafts = JSON.parse(stored);
        } catch (err) {
          console.error(err);
        }
      }
    }

    const combined = [...remoteDrafts, ...localDrafts];
    const seen = new Set<string>();
    const cleanList = combined.filter(item => {
      const num = item.quote_number || item.id;
      if (seen.has(num)) return false;
      seen.add(num);
      return true;
    });

    setPendingDraftsList(cleanList);
    setLoadingQuotes(false);
  };

  const normalizeIncomingCartItems = (rawItems: any[]) => {
    return (rawItems || []).map((it: any) => {
      let resolvedSku = String(it.sku || it.id || 'ITEM').trim();
      let resolvedFracText: string | undefined = it.fractionText;
      let resolvedFracFactor: number | undefined =
        typeof it.fractionFactor === 'number' && it.fractionFactor > 0 ? it.fractionFactor : undefined;
      let resolvedSupplies = it.fixedSupplies;
      let resolvedSuppliesCost = Number(it.suppliesCost || 0);

      // Retrocompatibilidad: si una Pre-Factura previa guardó sku="PADRE-1/4" o id="...__frac__1/4" sin fractionFactor
      if (!resolvedFracFactor) {
        const idStr = String(it.id || '');
        let candidateFrac = '';
        if (idStr.includes('__frac__')) {
          candidateFrac = idStr.split('__frac__')[1] || '';
        } else {
          const suffixMatch = resolvedSku.match(/-(\d+\/\d+)$/);
          if (suffixMatch) candidateFrac = suffixMatch[1];
        }

        if (candidateFrac) {
          const parts = candidateFrac.split('/');
          if (parts.length === 2 && Number(parts[1]) > 0) {
            const calcFactor = Number(parts[0]) / Number(parts[1]);
            if (calcFactor > 0) {
              resolvedFracText = candidateFrac;
              resolvedFracFactor = calcFactor;
              if (resolvedSku.endsWith(`-${candidateFrac}`)) {
                resolvedSku = resolvedSku.slice(0, -(candidateFrac.length + 1));
              }
              const ruleForParent = productFractionRules?.[resolvedSku];
              const optMatch = ruleForParent?.enabledFractions?.find(
                (f: any) => f.fractionText === candidateFrac
              );
              if (optMatch && !resolvedSupplies) {
                resolvedSupplies = optMatch.fixedSupplies;
                resolvedSuppliesCost = Number(optMatch.suppliesTotalCost || 0);
              }
            }
          }
        }
      }

      const parentProd = inventory.find((p: any) => p.sku === resolvedSku);
      const fallbackBasePrice = Number(it.originalPrice ?? parentProd?.price ?? it.price ?? 0);

      return {
        id: it.id || resolvedSku || `item-${Date.now()}`,
        sku: resolvedSku,
        name: it.name || parentProd?.name || resolvedSku || 'Producto',
        baseName: it.baseName || parentProd?.name || it.name,
        price: Number(it.price) || 0,
        originalPrice: fallbackBasePrice,
        baseUnitPrice: Number(it.baseUnitPrice ?? fallbackBasePrice),
        quantity: Number(it.quantity) || 1,
        ...(resolvedFracText ? { fractionText: resolvedFracText } : {}),
        ...(resolvedFracFactor ? { fractionFactor: resolvedFracFactor } : {}),
        ...(resolvedSupplies ? { fixedSupplies: resolvedSupplies } : {}),
        ...(resolvedSuppliesCost > 0 ? { suppliesCost: resolvedSuppliesCost } : {}),
        ...(it.isSpecialQuoteItem || String(it.id || '').startsWith('custom-') || resolvedSku.toUpperCase().startsWith('TEMP-')
          ? { isSpecialQuoteItem: true }
          : {}),
        ...(it.isStandby ? { isStandby: true } : {}),
      } as any;
    });
  };

  const loadQuotationToCart = async (quote: any) => {
    const normalizedItems = normalizeIncomingCartItems(quote.items || []);

    // Bloqueo estricto: productos especiales / sin existencia real son SOLO para cotización
    const specialBlocked = normalizedItems.filter(
      (it: any) =>
        it.isSpecialQuoteItem ||
        it.isStandby ||
        String(it.id || '').startsWith('custom-') ||
        String(it.sku || '').toUpperCase().startsWith('TEMP-')
    );
    if (specialBlocked.length > 0) {
      toast({
        variant: 'destructive',
        title: 'No se puede facturar: Producto especial sin existencia',
        description: `Esta cotización incluye ${specialBlocked.length} producto(s) especial(es) solo para cotización (${specialBlocked.map((x: any) => x.name || x.sku).slice(0, 3).join(', ')}). Primero debe crearse e ingresarse existencia en Inventario/Compras.`,
      });
      return false;
    }

    // Verificar vigencia de la cotización antes de facturar en Caja POS
    let finalItemsForCart = normalizedItems;
    if (quote.fecha_vigencia && new Date(quote.fecha_vigencia).getTime() < Date.now()) {
      const keepExpired =
        typeof window !== 'undefined' &&
        window.confirm(
          `Esta cotización venció el ${String(quote.fecha_vigencia).slice(0, 10)}.\n\n• Aceptar: Ingresar PIN de Encargado/Gerencia para respetar precios vencidos.\n• Cancelar: Actualizar automáticamente a precios vigentes actuales.`
        );
      if (keepExpired) {
        const pin = typeof window !== 'undefined' ? window.prompt('Ingresa PIN de Encargado / Gerencia para respetar cotización vencida:') : '';
        if (!pin || pin.trim().length < 4) {
          toast({ variant: 'destructive', title: 'Autorización cancelada', description: 'Se requiere PIN de Encargado para facturar una cotización vencida.' });
          return false;
        }
        const check = await verifyRolePinClient({ pin, requireSupervisorOnly: true });
        if (!check.valid) {
          toast({ variant: 'destructive', title: 'PIN de Encargado inválido', description: check.error || 'No se autorizó respetar los precios vencidos.' });
          return false;
        }
        toast({ title: 'Vigencia vencida autorizada ✓', description: `Aprobado por ${check.authorizedByName}` });
      } else {
        const activeCat = masterCatalog.length > 0 ? masterCatalog : inventory;
        const priceBySku = new Map<string, number>();
        activeCat.forEach((p: any) => {
          if (p?.sku) priceBySku.set(String(p.sku).trim().toUpperCase(), Number(p.price || 0));
        });
        finalItemsForCart = normalizedItems.map((it: any) => {
          const livePrice = priceBySku.get(String(it.sku || '').trim().toUpperCase());
          return livePrice && livePrice > 0 ? { ...it, price: livePrice, originalPrice: livePrice } : it;
        });
        toast({ title: 'Precios actualizados a tarifa vigente', description: 'La cotización vencida fue recalculada con los precios actuales del catálogo.' });
      }
    }

    // Verificar en Supabase que todos los SKUs no-servicio existan con stock disponible
    try {
      const skus = Array.from(new Set(finalItemsForCart.map((i: any) => String(i.sku || '').trim()).filter(Boolean)));
      if (skus.length > 0) {
        const [{ data: invRows }, { data: catRows }] = await Promise.all([
          supabase.from('inventory_stock').select('sku, quantity').in('sku', skus),
          supabase.from('inventory').select('sku, is_service').in('sku', skus),
        ]);
        const serviceSet = new Set<string>(
          (catRows || []).filter((c: any) => Boolean(c.is_service)).map((c: any) => String(c.sku || '').trim().toUpperCase())
        );
        const bySku = new Map<string, { qty: number; isService: boolean }>();
        (invRows || []).forEach((r: any) => {
          const k = String(r.sku || '').trim().toUpperCase();
          const prev = bySku.get(k);
          bySku.set(k, {
            qty: (prev?.qty || 0) + (Number(r.quantity) || 0),
            isService: serviceSet.has(k),
          });
        });
        serviceSet.forEach((k) => {
          if (!bySku.has(k)) bySku.set(k, { qty: 0, isService: true });
        });
        const noStockItems = finalItemsForCart.filter((it: any) => {
          const st = bySku.get(String(it.sku || '').trim().toUpperCase());
          const needed = Number(it.quantity || 1) * Number(it.fractionFactor || 1);
          return !st || (!st.isService && st.qty < needed);
        });
        if (noStockItems.length > 0) {
          toast({
            variant: 'destructive',
            title: 'Bloqueado: No hay existencia del producto',
            description: `No se puede mandar a facturación porque no hay existencia suficiente para: ${noStockItems.map((x: any) => x.name || x.sku).slice(0, 3).join(', ')}.`,
          });
          return false;
        }
      }
    } catch {}

    setCart(finalItemsForCart.map((it: any) => ({ ...it, fromQuotation: true })));
    const qCustName = (quote.customer_name || '').trim();
    setCustomerName(qCustName);
    setCreditOverrideAuth(null);
    const matchedCust =
      (quote.customer_id && customers?.find((c: any) => c.id === quote.customer_id)) ||
      (qCustName && customers?.find((c: any) => (c.name || '').trim().toLowerCase() === qCustName.toLowerCase())) ||
      null;
    if (matchedCust) {
      setSelectedCustomer(matchedCust);
      setCustomerEmail(matchedCust.email || '');
    } else {
      setSelectedCustomer(null);
      setCustomerEmail('');
    }
    if (quote.sellerEmail) {
      setSelectedSellerEmail(quote.sellerEmail);
    } else if (quote.vendedor_nombre && appUsersList?.length > 0) {
      const matchedSeller = appUsersList.find(
        (u: any) => String(u.full_name || '').trim().toLowerCase() === String(quote.vendedor_nombre).trim().toLowerCase()
      );
      if (matchedSeller?.email) setSelectedSellerEmail(matchedSeller.email);
    }
    const validMethods = ['Efectivo', 'Tarjeta', 'Transferencia', 'Cheque', 'Credito', 'Mixto'];
    const rawMethod = quote.paymentMethod || quote.payment_method;
    const qMethod = validMethods.includes(rawMethod) ? rawMethod : 'Efectivo';
    setPaymentMethod(qMethod as any);
    if (quote.creditDays || quote.credit_days) {
      setPosCreditDays(String(quote.creditDays || quote.credit_days));
    }
    if (quote.isPreFacturaSale) {
      setSelectedPendingSaleId(quote.id);
      setSelectedQuoteId(null);
    } else {
      setSelectedQuoteId(quote.id);
      setSelectedPendingSaleId(null);
    }
    setShowQuotationsDialog(false);
    toast({
      title: qMethod === 'Credito' ? '⚠️ Pre-Factura AL CRÉDITO Cargada' : 'Pre-Factura Cargada en Caja 📋',
      description:
        qMethod === 'Credito'
          ? `${quote.quote_number || 'Cotización'} configurada a CRÉDITO (${quote.creditDays || 30} días). Recuerde solicitar firma al imprimir.`
          : `Se cargó ${quote.quote_number || 'la cotización'} (${qMethod}) lista para facturar.`
    });
    return true;
  };

  const deleteQuotationFromModal = async (quote: any, e: React.MouseEvent) => {
    e.stopPropagation();
    const st = String(quote.estado_comercial || quote.status || '').toUpperCase();
    if (st === 'FACTURADA' || st === 'CONVERTIDA') {
      toast({ variant: 'destructive', title: 'Cotización ya facturada', description: 'No se puede eliminar una cotización que ya fue facturada.' });
      return;
    }
    if (typeof window !== 'undefined' && !window.confirm(`¿Eliminar ${quote.quote_number || 'esta pre-factura'}?`)) {
      return;
    }
    try {
      if (quote.isPreFacturaSale) {
        await supabase.from('sales').update({ status: 'CANCELADA' }).eq('id', quote.id);
      } else {
        await supabase.from('quotations').delete().eq('id', quote.id);
      }
      setQuotationsList(prev => prev.filter(q => q.id !== quote.id));
      toast({ title: 'Pre-Factura Eliminada', description: `Se removió ${quote.quote_number}.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo eliminar.' });
    }
  };

  const loadDraftToCart = (draft: any) => {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(draft.id || ''));
    setCart(normalizeIncomingCartItems(draft.items || []));
    setCreditOverrideAuth(null);
    setPaymentMethod('Efectivo');
    const rawName = String(draft.customer_name || '').trim();
    if (rawName && rawName !== 'Borrador Guardado' && rawName !== 'Cliente Consumidor Final') {
      setCustomerName(rawName);
      const matched =
        (draft.customer_id && customers?.find((c: any) => c.id === draft.customer_id)) ||
        customers?.find((c: any) => (c.name || '').trim().toLowerCase() === rawName.toLowerCase()) ||
        null;
      setSelectedCustomer(matched);
      setCustomerEmail(matched?.email || '');
    } else {
      setCustomerName('');
      setSelectedCustomer(null);
      setCustomerEmail('');
    }
    if (draft.isPreFactura) {
      setSelectedPendingSaleId(draft.id);
      setSelectedQuoteId(null);
    } else {
      setSelectedPendingSaleId(null);
      setSelectedQuoteId(isUuid ? draft.id : null);
    }
    setShowPendingDraftsDialog(false);
    setShowQuotationsDialog(false);
    toast({
      title: draft.isPreFactura ? 'Pre-Factura Cargada 📋' : 'Factura Restaurada 🛒',
      description: `Se cargó el vale ${draft.quote_number} en el carrito para su cobro.`
    });
  };

  const deleteDraft = async (draft: any) => {
    if (typeof window !== 'undefined') {
      const existing = localStorage.getItem('nexway_draft_sales_list');
      if (existing) {
        const list = JSON.parse(existing).filter((d: any) => d.quote_number !== draft.quote_number && d.id !== draft.id);
        localStorage.setItem('nexway_draft_sales_list', JSON.stringify(list));
      }
    }
    try {
      if (draft.isPreFactura) {
        await supabase.from('sales').update({ status: 'CANCELADA' }).eq('id', draft.id);
      } else {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(draft.id || ''));
        if (isUuid) {
          await supabase.from('quotations').delete().eq('id', draft.id);
        } else if (draft.quote_number) {
          await supabase.from('quotations').delete().eq('quote_number', draft.quote_number);
        }
      }
    } catch (e) {
      console.error(e);
    }

    setPendingDraftsList(prev => prev.filter(d => d.quote_number !== draft.quote_number && d.id !== draft.id));
    toast({ title: 'Borrador Eliminado', description: `Se removió ${draft.quote_number}.` });
  };
  // -------------------------
  // Adjustment States (Notas Crédito/Débito)
  const [adjustmentType, setAdjustmentType] = useState<'CREDITO' | 'DEBITO'>('CREDITO');
  const [adjustmentForm, setAdjustmentForm] = useState({
    refDoc: '',
    customerId: null as string | null,
    customerName: '',
    reason: '',
    items: [] as any[],
    total: 0
  });
  
  const [invoiceSearchTerm, setInvoiceSearchTerm] = useState('');
  const [invoiceSearchResults, setInvoiceSearchResults] = useState<any[]>([]);
  const [selectedSaleInfo, setSelectedSaleInfo] = useState<any | null>(null);

  // Historial, JSON, Correo y Anulación de Notas de Crédito/Débito (DTE-05 / DTE-06)
  const [adjustmentNotesHistory, setAdjustmentNotesHistory] = useState<any[]>([]);
  const [adjustmentDteMetaMap, setAdjustmentDteMetaMap] = useState<Record<string, any>>({});
  const [adjustmentHistoryFilter, setAdjustmentHistoryFilter] = useState<'ALL' | 'CREDITO' | 'DEBITO'>('ALL');
  const [adjustmentHistorySearch, setAdjustmentHistorySearch] = useState('');
  const [loadingAdjustmentsHistory, setLoadingAdjustmentsHistory] = useState(false);
  const [emailingAdjustmentNote, setEmailingAdjustmentNote] = useState<any | null>(null);
  const [adjustmentEmailTo, setAdjustmentEmailTo] = useState('');
  const [adjustmentEmailCustomNote, setAdjustmentEmailCustomNote] = useState('');
  const [sendingAdjustmentEmail, setSendingAdjustmentEmail] = useState(false);
  const [annullingAdjustmentNote, setAnnullingAdjustmentNote] = useState<any | null>(null);
  const [annulAdjustmentReason, setAnnulAdjustmentReason] = useState('');
  const [annulAdjustmentPin, setAnnulAdjustmentPin] = useState('');
  const [annullingAdjustmentLoading, setAnnullingAdjustmentLoading] = useState(false);

  // Conteo rutinario en POS (reutiliza DailyPhysicalCountPanel / physical-count.ts)
  const [isRoutineCountOpen, setIsRoutineCountOpen] = useState(false);
  const [routineCountCategories, setRoutineCountCategories] = useState<string[]>(['General']);

  // Filtro de estado en Créditos y Abonos
  const [creditStatusFilter, setCreditStatusFilter] = useState<'ALL' | 'OVERDUE' | 'CURRENT'>('ALL');

  // --- ESC KEYBOARD LISTENER SYSTEM-WIDE ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInvoiceSearchResults([]);
        setInvoiceSearchTerm('');
        setSearchTerm('');
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSearchInvoices = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const term = e.target.value;
    setInvoiceSearchTerm(term);
    const norm = (s: any) =>
      String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    const activeSales = (salesAll || []).filter(
      (s: any) => !String(s.status || '').toUpperCase().includes('CANCEL') && !String(s.status || '').toUpperCase().includes('ANUL')
    );

    const toLegacyShape = (s: any) => ({
      id: s.id,
      correlative: s.correlative,
      doc_type: s.docType || s.doc_type || 'CF',
      customer_id: s.customerId ?? s.customer_id ?? null,
      customer_name: s.customer || s.customer_name || 'Consumidor Final',
      total: Number(s.total || 0),
      status: s.status || 'PAGADA',
      created_at: s.timestamp || s.created_at,
      payment_method: s.paymentMethod || s.payment_method || 'Efectivo',
    });

    if (term.trim().length === 0) {
      const localRecent = activeSales.slice(0, 12).map(toLegacyShape);
      if (localRecent.length > 0) {
        setInvoiceSearchResults(localRecent);
      }
      try {
        const { data } = await supabase
          .from('sales')
          .select('*')
          .neq('status', 'CANCELADA')
          .order('created_at', { ascending: false })
          .limit(12);
        if (data && data.length > 0) setInvoiceSearchResults(data);
      } catch (err) {
        console.error(err);
      }
      return;
    }

    const q = norm(term);
    const localMatches = activeSales
      .filter((s: any) => {
        const custObj = (customers || []).find(
          (c: any) => c.id === s.customerId || norm(c.name) === norm(s.customer)
        );
        return (
          norm(s.correlative).includes(q) ||
          norm(s.customer).includes(q) ||
          norm(custObj?.nit).includes(q) ||
          norm(custObj?.nrc).includes(q) ||
          String(Number(s.total || 0).toFixed(2)).includes(q)
        );
      })
      .slice(0, 15)
      .map(toLegacyShape);

    if (localMatches.length > 0) {
      setInvoiceSearchResults(localMatches);
    }

    try {
      const { data, error } = await supabase
        .from('sales')
        .select('*')
        .neq('status', 'CANCELADA')
        .or(`customer_name.ilike.%${term.trim()}%,correlative.ilike.%${term.trim()}%`)
        .order('created_at', { ascending: false })
        .limit(12);

      if (!error && data) {
        const mergedMap = new Map<string, any>();
        localMatches.forEach((m) => mergedMap.set(String(m.id), m));
        data.forEach((d) => mergedMap.set(String(d.id), d));
        setInvoiceSearchResults(Array.from(mergedMap.values()).slice(0, 15));
      }
    } catch (err) {
      console.error('Error buscando facturas:', err);
    }
  };

  const ADJUSTMENT_DTE_META_KEY = 'adjustment_dte_metadata';

  const loadAdjustmentsHistory = async () => {
    setLoadingAdjustmentsHistory(true);
    try {
      const [ncRes, ndRes, metaRes] = await Promise.all([
        supabase.from('credit_notes').select('*').order('created_at', { ascending: false }).limit(120),
        supabase.from('debit_notes').select('*').order('created_at', { ascending: false }).limit(120),
        supabase.from('system_config').select('value').eq('key', ADJUSTMENT_DTE_META_KEY).maybeSingle(),
      ]);
      const metaMap =
        metaRes.data?.value && typeof metaRes.data.value === 'object' ? (metaRes.data.value as Record<string, any>) : {};
      setAdjustmentDteMetaMap(metaMap);

      const normalizeNote = (row: any, noteType: 'CREDITO' | 'DEBITO') => {
        const meta = metaMap[row.id] || {};
        const fallbackCode = `${noteType === 'CREDITO' ? 'NC' : 'ND'}-${String(row.id || '').split('-')[0].toUpperCase()}`;
        return {
          ...row,
          noteType,
          docCode: meta.docCode || fallbackCode,
          codGeneracion: meta.codGeneracion || '',
          numeroControl: meta.numeroControl || '',
          selloRecepcion: meta.selloRecepcion || '',
          ambiente: meta.ambiente || '00',
          dteJson: meta.dteJson || null,
          emailSent: Boolean(meta.emailSent),
          emailSentAt: meta.emailSentAt || null,
          emailSentTo: meta.emailSentTo || null,
          annulledAt: meta.annulledAt || null,
          annulledReason: meta.annulledReason || null,
          annulledBy: meta.annulledBy || null,
        };
      };

      const combined = [
        ...(ncRes.data || []).map((r: any) => normalizeNote(r, 'CREDITO')),
        ...(ndRes.data || []).map((r: any) => normalizeNote(r, 'DEBITO')),
      ].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

      setAdjustmentNotesHistory(combined);
    } catch (err) {
      console.warn('No se pudo cargar historial NC/ND:', err);
    } finally {
      setLoadingAdjustmentsHistory(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'ajustes_devoluciones') {
      loadAdjustmentsHistory();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const buildAdjustmentDtePayload = (note: any, branding: any) => {
    if (note.dteJson && typeof note.dteJson === 'object' && note.dteJson.identificacion?.codigoGeneracion) {
      return note.dteJson;
    }
    const custObj = (customers || []).find(
      (c: any) => String(c.name || '').trim().toLowerCase() === String(note.customer_name || '').trim().toLowerCase()
    );
    const itemsArr = Array.isArray(note.items) ? note.items : [];
    return buildDteV2Document({
      tipoDte: note.noteType === 'DEBITO' ? '06' : '05',
      correlative: note.docCode,
      ambiente: (note.ambiente === '01' ? '01' : '00') as '00' | '01',
      tenant: {
        nit: branding?.nit || '',
        nrc: branding?.nrc || '',
        companyName: branding?.razonSocial || branding?.companyName || 'ERP-NEXWAY',
        commercialName: branding?.companyName || 'ERP-NEXWAY',
        address: branding?.address || 'El Salvador',
        phone: branding?.phone || '',
        email: branding?.email || '',
      },
      items: itemsArr.map((it: any) => ({
        sku: it.sku || 'ITEM',
        name: it.name || 'Producto / Concepto',
        quantity: Number(it.quantity || 1),
        unitPrice: Number(it.price || 0),
      })),
      receiver: {
        name: note.customer_name || 'Consumidor Final',
        nit: custObj?.nit || null,
        nrc: custObj?.nrc || null,
        address: custObj?.address || null,
        phone: custObj?.phone || null,
        email: custObj?.email || null,
      },
      relatedDocs: note.ref_doc
        ? [
            {
              tipoDocumento: '03',
              tipoGeneracion: 1,
              numeroDocumento: String(note.ref_doc),
              fechaEmision: String(note.created_at || new Date().toISOString()).slice(0, 10),
            },
          ]
        : undefined,
      observaciones: note.reason || '',
    });
  };

  const handlePrintAdjustmentNote = async (note: any, paperOverride: 'letter' | '80mm' = 'letter') => {
    try {
      const [ncBranding] = await Promise.all([loadPrintBranding('credit_notes')]);
      const dteJson = buildAdjustmentDtePayload(note, ncBranding);
      const custObj = (customers || []).find(
        (c: any) => String(c.name || '').trim().toLowerCase() === String(note.customer_name || '').trim().toLowerCase()
      );
      const total = Number(note.total || 0);
      const netAdj = Number((total / 1.13).toFixed(2));
      const ivaAdj = Number((total - netAdj).toFixed(2));
      const codGen = note.codGeneracion || dteJson?.identificacion?.codigoGeneracion || '';
      const numControl = note.numeroControl || dteJson?.identificacion?.numeroControl || '';
      const selloRec = note.selloRecepcion || dteJson?.selloRecepcionMH || '';
      const itemsArr = Array.isArray(note.items) ? note.items : [];
      const html = buildCreditNoteDocumentHtml({
        branding: ncBranding,
        docCode: note.docCode,
        noteType: note.noteType,
        refDoc: note.ref_doc || 'S/R',
        reason: note.reason || 'Ajuste fiscal',
        customerName: note.customer_name || 'Consumidor Final',
        customerNit: custObj?.nit,
        customerNrc: custObj?.nrc,
        customerAddress: custObj?.address,
        customerPhone: custObj?.phone,
        customerEmail: custObj?.email || note.emailSentTo || undefined,
        codGeneracion: codGen,
        numeroControl: numControl,
        selloRecepcion: selloRec,
        ambiente: note.ambiente === '01' ? '01' : '00',
        status: note.status,
        dateStr: note.created_at ? new Date(note.created_at).toLocaleString('es-SV') : undefined,
        items: itemsArr.map((it: any) => ({
          sku: it.sku,
          name: it.name,
          quantity: Number(it.quantity) || 1,
          price: Number(it.price) || 0,
        })),
        subtotal: netAdj,
        iva: ivaAdj,
        total,
        paperSize: paperOverride,
      });
      printHtmlDocument(html, `${note.noteType === 'DEBITO' ? 'Nota_Debito' : 'Nota_Credito'}_${note.docCode}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message || 'No se pudo generar el documento.' });
    }
  };

  const handleDownloadAdjustmentJson = async (note: any) => {
    try {
      const ncBranding = await loadPrintBranding('credit_notes');
      const dteJson = buildAdjustmentDtePayload(note, ncBranding);
      const codGen = note.codGeneracion || dteJson?.identificacion?.codigoGeneracion || note.docCode;
      const payload = {
        ...dteJson,
        selloRecepcionMH: note.selloRecepcion || dteJson?.selloRecepcionMH || undefined,
        estadoInterno: note.status || 'EMITIDA',
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${note.docCode}_${codGen}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast({ title: 'JSON descargado', description: `Archivo ${note.docCode}_${codGen}.json generado.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error descargando JSON', description: err?.message || 'Intente nuevamente.' });
    }
  };

  const handleOpenAdjustmentEmail = (note: any) => {
    const custObj = (customers || []).find(
      (c: any) => String(c.name || '').trim().toLowerCase() === String(note.customer_name || '').trim().toLowerCase()
    );
    setEmailingAdjustmentNote(note);
    setAdjustmentEmailTo(note.emailSentTo || custObj?.email || '');
    setAdjustmentEmailCustomNote('');
  };

  const handleConfirmSendAdjustmentEmail = async () => {
    if (!emailingAdjustmentNote) return;
    const toEmail = adjustmentEmailTo.trim();
    if (!toEmail || !toEmail.includes('@')) {
      toast({ variant: 'destructive', title: 'Correo inválido', description: 'Ingresa un correo electrónico válido.' });
      return;
    }
    setSendingAdjustmentEmail(true);
    try {
      const ncBranding = await loadPrintBranding('credit_notes');
      const dteJson = buildAdjustmentDtePayload(emailingAdjustmentNote, ncBranding);
      const custObj = (customers || []).find(
        (c: any) =>
          String(c.name || '').trim().toLowerCase() ===
          String(emailingAdjustmentNote.customer_name || '').trim().toLowerCase()
      );
      const total = Number(emailingAdjustmentNote.total || 0);
      const netAdj = Number((total / 1.13).toFixed(2));
      const ivaAdj = Number((total - netAdj).toFixed(2));
      const codGen = emailingAdjustmentNote.codGeneracion || dteJson?.identificacion?.codigoGeneracion || '';
      const numControl = emailingAdjustmentNote.numeroControl || dteJson?.identificacion?.numeroControl || '';
      const selloRec = emailingAdjustmentNote.selloRecepcion || dteJson?.selloRecepcionMH || '';
      const isDeb = emailingAdjustmentNote.noteType === 'DEBITO';

      const mailRes = await sendDocumentEmailClient({
        to: toEmail,
        docCategory: 'DTE_VENTA',
        docType: isDeb ? 'ND' : 'NC',
        docTypeLabel: isDeb ? 'Nota de Débito Electrónica (DTE-06)' : 'Nota de Crédito Electrónica (DTE-05)',
        correlative: emailingAdjustmentNote.docCode,
        numeroControl: numControl,
        codigoGeneracion: codGen,
        selloRecepcion: selloRec,
        fechaEmision: emailingAdjustmentNote.created_at
          ? new Date(emailingAdjustmentNote.created_at).toLocaleString('es-SV')
          : new Date().toLocaleString('es-SV'),
        customerName: emailingAdjustmentNote.customer_name || 'Consumidor Final',
        customerNit: custObj?.nit,
        customerNrc: custObj?.nrc,
        customerAddress: custObj?.address,
        paymentMethod: `Doc. Relacionado: ${emailingAdjustmentNote.ref_doc || 'S/R'}`,
        customNote: adjustmentEmailCustomNote.trim() || `Motivo: ${emailingAdjustmentNote.reason || ''}`,
        items: (Array.isArray(emailingAdjustmentNote.items) ? emailingAdjustmentNote.items : []).map((it: any) => ({
          sku: it.sku,
          name: it.name,
          quantity: Number(it.quantity) || 1,
          price: Number(it.price) || 0,
        })),
        subtotal: netAdj,
        iva: ivaAdj,
        total,
        officialDteJson: dteJson,
      });

      if (!mailRes.ok) {
        throw new Error(mailRes.error || 'No se pudo enviar el correo.');
      }

      const nextMeta = {
        ...adjustmentDteMetaMap,
        [emailingAdjustmentNote.id]: {
          ...(adjustmentDteMetaMap[emailingAdjustmentNote.id] || {}),
          docCode: emailingAdjustmentNote.docCode,
          noteType: emailingAdjustmentNote.noteType,
          codGeneracion: codGen,
          numeroControl: numControl,
          selloRecepcion: selloRec,
          dteJson,
          emailSent: true,
          emailSentAt: new Date().toISOString(),
          emailSentTo: toEmail,
        },
      };
      setAdjustmentDteMetaMap(nextMeta);
      const { error: metaUpsertErr } = await supabase
        .from('system_config')
        .upsert({ key: ADJUSTMENT_DTE_META_KEY, value: nextMeta }, { onConflict: 'key' });
      if (metaUpsertErr) {
        console.warn('No se pudo guardar metadata de correo de nota:', metaUpsertErr.message);
      }
      await loadAdjustmentsHistory();

      toast({
        title: `Correo enviado (${emailingAdjustmentNote.docCode})`,
        description: `Se envió PDF y JSON DTE a ${toEmail}.`,
      });
      setEmailingAdjustmentNote(null);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error enviando correo', description: err?.message || 'Revisa configuración de correo.' });
    } finally {
      setSendingAdjustmentEmail(false);
    }
  };

  const handleConfirmAnnulAdjustment = async () => {
    if (!annullingAdjustmentNote) return;
    const cleanReason = annulAdjustmentReason.trim();
    if (cleanReason.length < 5) {
      toast({ variant: 'destructive', title: 'Motivo requerido', description: 'Describe el motivo de anulación (mín. 5 caracteres).' });
      return;
    }
    setAnnullingAdjustmentLoading(true);
    try {
      let authorizedBy = user?.email || 'Admin';
      if (!isUserAdmin) {
        const pinCheck = await verifySecurityPin(annulAdjustmentPin.trim(), undefined, { requireSupervisorOnly: true });
        if (!pinCheck.valid) {
          toast({ variant: 'destructive', title: 'PIN de Encargado requerido', description: pinCheck.error || 'Se requiere PIN de encargado/admin para anular notas fiscales.' });
          setAnnullingAdjustmentLoading(false);
          return;
        }
        authorizedBy = pinCheck.authorizedByName || authorizedBy;
      }

      const noteTotal = Number(annullingAdjustmentNote.total || 0);
      const noteNet = Number((noteTotal / 1.13).toFixed(2));
      const noteIva = Number((noteTotal - noteNet).toFixed(2));
      const existingNoteMeta = adjustmentDteMetaMap[annullingAdjustmentNote.id] || {};
      const isCreditOriginNote = Boolean(existingNoteMeta.isCreditOrigin);
      const counterAccCode = isCreditOriginNote ? '1103' : '1101';
      const counterAccName = isCreditOriginNote ? 'Cuentas por Cobrar Clientes' : 'Efectivo y Equivalentes de Efectivo';

      // 1. Reversión Contable PRIMERO (valida período contable cerrado antes de anular la nota)
      if (noteTotal > 0) {
        const revLines =
          annullingAdjustmentNote.noteType === 'CREDITO'
            ? [
                { account_code: counterAccCode, account_name: counterAccName, debit: noteTotal, credit: 0 },
                { account_code: '4101', account_name: 'Ventas de Mercadería Gravadas', debit: 0, credit: noteNet },
                { account_code: '2102', account_name: 'IVA Débito Fiscal (13%)', debit: 0, credit: noteIva },
              ]
            : [
                { account_code: '4101', account_name: 'Ventas de Mercadería Gravadas', debit: noteNet, credit: 0 },
                { account_code: '2102', account_name: 'IVA Débito Fiscal (13%)', debit: noteIva, credit: 0 },
                { account_code: '1103', account_name: 'Cuentas por Cobrar Clientes', debit: 0, credit: noteTotal },
              ];
        const jRev = await postDoubleEntryJournal({
          description: `Reversión por Anulación de ${annullingAdjustmentNote.noteType === 'DEBITO' ? 'ND' : 'NC'} [${annullingAdjustmentNote.docCode}] · Motivo: ${cleanReason}`,
          amount: noteTotal,
          type: 'Avanzado',
          branchId: activeBranchId || null,
          lines: revLines,
        });
        if (!jRev.success) {
          toast({
            variant: 'destructive',
            title: 'Anulación bloqueada por Contabilidad',
            description: jRev.error?.message || 'No se pudo generar el contra-asiento contable (período cerrado o descuadre).',
          });
          setAnnullingAdjustmentLoading(false);
          return;
        }
      }

      const tableName = annullingAdjustmentNote.noteType === 'DEBITO' ? 'debit_notes' : 'credit_notes';
      const { error: updErr } = await supabase
        .from(tableName)
        .update({ status: 'ANULADA' })
        .eq('id', annullingAdjustmentNote.id);
      if (updErr) throw updErr;

      // 2. Revertir stock y Kárdex solo si la nota original afectó stock físico (usando bodega original y costo real)
      const shouldRevertStock = existingNoteMeta.affectsStock !== false;
      const targetWh =
        (existingNoteMeta.warehouseId ? warehouses.find((w) => w.id === existingNoteMeta.warehouseId) : null) ||
        activeWarehouse ||
        warehouses[0] ||
        null;
      const itemsArr = Array.isArray(annullingAdjustmentNote.items) ? annullingAdjustmentNote.items : [];
      if (shouldRevertStock && targetWh && itemsArr.length > 0) {
        for (const item of itemsArr) {
          if (!item.sku) continue;
          const catMatch = (masterCatalog || []).find(
            (p: any) => String(p.sku || '').trim().toUpperCase() === String(item.sku || '').trim().toUpperCase()
          );
          if (catMatch?.is_service) continue;
          const { data: stRecord } = await supabase
            .from('inventory_stock')
            .select('quantity')
            .eq('sku', item.sku)
            .eq('warehouse_id', targetWh.id)
            .maybeSingle();
          const currentQty = stRecord ? parseFloat(stRecord.quantity) || 0 : 0;
          const qtyDelta = Number(item.quantity || 0);
          // Anular NC => restar lo que se reintegró (sin permitir stock negativo); Anular ND => devolver lo que se descontó
          const nextQty =
            annullingAdjustmentNote.noteType === 'CREDITO'
              ? Math.max(0, Number((currentQty - qtyDelta).toFixed(4)))
              : Number((currentQty + qtyDelta).toFixed(4));
          await supabase.from('inventory_stock').upsert(
            { sku: item.sku, warehouse_id: targetWh.id, quantity: nextQty },
            { onConflict: 'sku,warehouse_id' }
          );
          await supabase.from('kardex').insert({
            sku: item.sku,
            movement_type: 'AJUSTE',
            location: targetWh.name,
            document_ref: `ANUL-${annullingAdjustmentNote.docCode}`,
            qty_in: annullingAdjustmentNote.noteType === 'DEBITO' ? qtyDelta : 0,
            qty_out: annullingAdjustmentNote.noteType === 'CREDITO' ? qtyDelta : 0,
            balance: nextQty,
            unit_cost: Number(catMatch?.cost || item.cost || 0),
          });
        }
      }

      // Revertir movimiento CXC si aplica
      try {
        if (annullingAdjustmentNote.noteType === 'CREDITO') {
          const { data: cxcCfg } = await supabase.from('system_config').select('value').eq('key', 'cxc_payments_registry').maybeSingle();
          const currPays: any[] = Array.isArray(cxcCfg?.value) ? cxcCfg.value : [];
          const filtered = currPays.filter((p: any) => p.reference !== annullingAdjustmentNote.docCode && p.id !== `${annullingAdjustmentNote.docCode}-CXC`);
          if (filtered.length !== currPays.length) {
            await supabase.from('system_config').upsert({ key: 'cxc_payments_registry', value: filtered }, { onConflict: 'key' });
          }
        } else {
          const { data: manCfg } = await supabase.from('system_config').select('value').eq('key', 'cxc_manual_records').maybeSingle();
          const currMan: any[] = Array.isArray(manCfg?.value) ? manCfg.value : [];
          const filtered = currMan.filter((r: any) => r.correlative !== annullingAdjustmentNote.docCode && r.id !== `ND-${annullingAdjustmentNote.id}`);
          if (filtered.length !== currMan.length) {
            await supabase.from('system_config').upsert({ key: 'cxc_manual_records', value: filtered }, { onConflict: 'key' });
          }
        }
      } catch (cxcErr) {
        console.warn('No se pudo revertir CXC al anular nota:', cxcErr);
      }

      const nextMeta = {
        ...adjustmentDteMetaMap,
        [annullingAdjustmentNote.id]: {
          ...(adjustmentDteMetaMap[annullingAdjustmentNote.id] || {}),
          docCode: annullingAdjustmentNote.docCode,
          noteType: annullingAdjustmentNote.noteType,
          annulledAt: new Date().toISOString(),
          annulledReason: cleanReason,
          annulledBy: authorizedBy,
        },
      };
      setAdjustmentDteMetaMap(nextMeta);
      await supabase.from('system_config').upsert({ key: ADJUSTMENT_DTE_META_KEY, value: nextMeta }, { onConflict: 'key' });

      await logAuditEvent({
        module: 'FACTURACION',
        action: 'ANULACION_NOTA_FISCAL',
        entity: annullingAdjustmentNote.docCode,
        summary: `Anulación de ${annullingAdjustmentNote.noteType === 'DEBITO' ? 'ND' : 'NC'} ${annullingAdjustmentNote.docCode} ($${Number(annullingAdjustmentNote.total || 0).toFixed(2)}) · Motivo: ${cleanReason}`,
        userEmail: user?.email || 'Operador',
        severity: 'WARNING',
        metadata: { authorizedBy, refDoc: annullingAdjustmentNote.ref_doc, reason: cleanReason },
      });

      toast({ title: `Nota ${annullingAdjustmentNote.docCode} anulada`, description: 'Se revirtió inventario/CXC y se dejó registro en Bitácora.' });
      setAnnullingAdjustmentNote(null);
      setAnnulAdjustmentReason('');
      setAnnulAdjustmentPin('');
      await Promise.all([loadAdjustmentsHistory(), loadBillingData()]);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al anular nota', description: err?.message || 'No se pudo completar la anulación.' });
    } finally {
      setAnnullingAdjustmentLoading(false);
    }
  };

  const handleSelectInvoice = async (sale: any) => {
    try {
      const { data: dbItems } = await supabase
        .from('sales_items')
        .select('*')
        .eq('sale_id', sale.id);

      const itemsList = dbItems || [];
      const skus = Array.from(new Set(itemsList.map(i => i.sku).filter(Boolean)));
      let inventoryMap: Record<string, string> = {};

      if (skus.length > 0) {
        const { data: products } = await supabase
          .from('inventory')
          .select('sku, name')
          .in('sku', skus);

        if (products) {
          products.forEach(p => {
            inventoryMap[p.sku] = p.name;
          });
        }
      }

      const loadedItems = itemsList.map((item: any, idx: number) => ({
        id: item.id || `item-${idx}`,
        sku: item.sku,
        name: inventoryMap[item.sku] || item.product_name || item.sku || 'Producto',
        price: Number(item.price) || 0,
        quantity: Number(item.quantity) || 1,
        originalQuantity: Number(item.quantity) || 1
      }));

      setSelectedSaleInfo({
        id: sale.id,
        correlative: sale.correlative,
        customerName: sale.customer_name || 'Consumidor Final',
        docType: sale.doc_type || 'CF',
        total: Number(sale.total) || 0,
        createdAt: sale.created_at,
        items: loadedItems
      });

      setAdjustmentForm({
        refDoc: sale.correlative || sale.id.substring(0, 8),
        customerId: sale.customer_id || null,
        customerName: sale.customer_name || 'Cliente Consumidor Final',
        reason: adjustmentForm.reason || (adjustmentType === 'CREDITO' ? 'Devoluciones de mercancías (Cliente retorna producto)' : 'Intereses por mora (Cargos financieros por atraso)'),
        items: loadedItems,
        total: Number(sale.total) || 0
      });

      setInvoiceSearchTerm('');
      setInvoiceSearchResults([]);

      toast({
        title: "Factura DTE cargada",
        description: `Se cargó ${sale.correlative || 'comprobante'} con ${loadedItems.length} producto(s).`
      });
    } catch (err) {
      console.error('Error al cargar factura:', err);
    }
  };

  // Arqueo States (Flujo simplificado en 4 pasos: 1. Fondo Base, 2. Tarjetas/Otros, 3. Entrega Efectivo, 4. Validar y Cerrar)
  const [creditSearchTerm, setCreditSearchTerm] = useState('');
  const [productCombos, setProductCombos] = useState<ProductCombo[]>([]);
  const [crmPromotions, setCrmPromotions] = useState<CrmPromotion[]>([]);
  const [commercialPromos, setCommercialPromos] = useState<CommercialPromotion[]>([]);
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);
  const [appliedPromoIds, setAppliedPromoIds] = useState<string[]>([]);
  const [isComboModalOpen, setIsComboModalOpen] = useState(false);
  const [selectedComboId, setSelectedComboId] = useState<string>('');
  const [comboCheckedSkus, setComboCheckedSkus] = useState<Record<string, boolean>>({});
  const [comboAddMode, setComboAddMode] = useState<'block' | 'split'>('block');
  const [showCreditDetails, setShowCreditDetails] = useState(false);

  // Solicitud rápida unificada de traslado a Bodega (crea Traslado + alerta Mi Buzón en tiempo real)
  const [isQuickTransferOpen, setIsQuickTransferOpen] = useState(false);
  const [qtOriginWh, setQtOriginWh] = useState('');
  const [qtDestWh, setQtDestWh] = useState('');
  const [qtSku, setQtSku] = useState('');
  const [qtSkuSearch, setQtSkuSearch] = useState('');
  const [qtCatalog, setQtCatalog] = useState<Array<{ sku: string; name: string; cost: number; originStock: number }>>([]);
  const [qtLoadingCatalog, setQtLoadingCatalog] = useState(false);
  const [qtSelectedProd, setQtSelectedProd] = useState<{ sku: string; name: string; cost: number; originStock: number } | null>(null);
  const [qtQty, setQtQty] = useState('1');
  const [qtNotes, setQtNotes] = useState('');
  const [qtPriority, setQtPriority] = useState<'URGENTE' | 'NORMAL'>('URGENTE');
  const [sendingQuickTransfer, setSendingQuickTransfer] = useState(false);
  const [pendingIncomingTransfers, setPendingIncomingTransfers] = useState<any[]>([]);
  const [loadingIncomingTransfers, setLoadingIncomingTransfers] = useState(false);
  const [receivingQuickTransferId, setReceivingQuickTransferId] = useState<string | null>(null);
  const [quoteStockByWhMap, setQuoteStockByWhMap] = useState<Record<string, Record<string, number>>>({});
  const [requestingQuoteTransferId, setRequestingQuoteTransferId] = useState<string | null>(null);

  const loadPendingIncomingTransfers = async (destWhOverride?: string) => {
    const targetDestId = destWhOverride || activeWarehouse?.id || qtDestWh;
    if (!targetDestId) {
      setPendingIncomingTransfers([]);
      return;
    }
    setLoadingIncomingTransfers(true);
    try {
      const { data } = await supabase
        .from('traslados_circuito')
        .select('*')
        .eq('destino_id', targetDestId)
        .in('estado', ['PENDIENTE', 'SOLICITADO', 'EN_PICKING', 'DESPACHADO'])
        .order('created_at', { ascending: false })
        .limit(12);
      setPendingIncomingTransfers(data || []);
    } catch {
      setPendingIncomingTransfers([]);
    } finally {
      setLoadingIncomingTransfers(false);
    }
  };

  useEffect(() => {
    if (!isQuickTransferOpen) return;
    void loadPendingIncomingTransfers(qtDestWh || activeWarehouse?.id);
  }, [isQuickTransferOpen, qtDestWh, activeWarehouse?.id]);

  // Cargar existencias por bodega para detectar faltantes en Sala de Venta dentro de Pre-Facturas Pendientes
  const loadQuoteWarehousesStock = async (quotes: any[]) => {
    const skus = Array.from(
      new Set(
        (quotes || [])
          .flatMap((q: any) => (Array.isArray(q.items) ? q.items : []))
          .map((it: any) => String(it?.sku || '').trim())
          .filter(Boolean)
      )
    );
    if (skus.length === 0) {
      setQuoteStockByWhMap({});
      return;
    }
    try {
      const { data } = await supabase
        .from('inventory_stock')
        .select('sku, warehouse_id, quantity')
        .in('sku', skus);
      const map: Record<string, Record<string, number>> = {};
      (data || []).forEach((row: any) => {
        const skuKey = String(row.sku || '').trim().toUpperCase();
        if (!skuKey || !row.warehouse_id) return;
        if (!map[skuKey]) map[skuKey] = {};
        map[skuKey][row.warehouse_id] = parseFloat(row.quantity) || 0;
      });
      setQuoteStockByWhMap(map);
    } catch {
      setQuoteStockByWhMap({});
    }
  };

  useEffect(() => {
    if (!showQuotationsDialog) return;
    void loadQuoteWarehousesStock(quotationsList);
  }, [showQuotationsDialog, quotationsList]);

  // Refrescar inventario del POS en vivo al recepcionar un traslado desde Mi Buzón o Pedir a Bodega
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onTransfersUpdated = () => {
      void loadBillingData();
      if (isQuickTransferOpen) void loadPendingIncomingTransfers(qtDestWh || activeWarehouse?.id);
      if (showQuotationsDialog) void loadQuoteWarehousesStock(quotationsList);
    };
    window.addEventListener('nexway:transfers-updated', onTransfersUpdated);
    return () => window.removeEventListener('nexway:transfers-updated', onTransfersUpdated);
  }, [isQuickTransferOpen, showQuotationsDialog, qtDestWh, activeWarehouse?.id, quotationsList]);

  const handleReceiveQuickTransferInPos = async (transferId: string) => {
    setReceivingQuickTransferId(transferId);
    try {
      const res = await receiveTransferInStore({
        transferId,
        receivedByEmail: user?.email || null,
        receivedByLabel: getSafeOperatorLabel(user?.email, 'Caja POS'),
        restrictedWarehouseId: !isUserAdmin ? assignedWarehouseId : null,
      });
      if (res.ok) {
        toast({
          title: `Mercadería recepcionada (${res.correlative || 'Traslado'})`,
          description: `Se ingresaron ${res.totalUnits || 0} uds a ${res.destinationName || 'Sala de Venta'}. Ya puedes facturar.`,
        });
        await loadPendingIncomingTransfers(qtDestWh || activeWarehouse?.id);
        await loadBillingData();
      } else {
        toast({
          variant: res.alreadyReceived ? 'default' : 'destructive',
          title: res.alreadyReceived ? 'Ya estaba recepcionado' : 'No se pudo recepcionar',
          description: res.error || 'Verifica el traslado en Logística.',
        });
        await loadPendingIncomingTransfers(qtDestWh || activeWarehouse?.id);
      }
    } finally {
      setReceivingQuickTransferId(null);
    }
  };

  const getQuoteMissingInActiveWarehouse = (quote: any) => {
    if (!activeWarehouse?.id) return [];
    const itemsArr = Array.isArray(quote?.items) ? quote.items : [];
    const missing: Array<{
      sku: string;
      name: string;
      needed: number;
      inActive: number;
      missingQty: number;
      cost: number;
      bestOriginWhId: string | null;
      bestOriginWhName: string | null;
      bestOriginQty: number;
    }> = [];

    for (const it of itemsArr) {
      const sku = String(it?.sku || '').trim();
      if (!sku) continue;
      if (it?.isService || it?.is_service || it?.isSpecialQuoteItem || it?.isStandby) continue;
      const skuKey = sku.toUpperCase();
      const needed = Number(it.quantity || 1) * Number(it.fractionFactor || 1);
      const whStocks = quoteStockByWhMap[skuKey] || {};
      const inActive = Number(whStocks[activeWarehouse.id] || 0);
      if (inActive >= needed) continue;

      let bestOriginWhId: string | null = null;
      let bestOriginWhName: string | null = null;
      let bestOriginQty = 0;
      for (const wh of warehouses) {
        if (wh.id === activeWarehouse.id) continue;
        const avail = Number(whStocks[wh.id] || 0);
        if (avail > bestOriginQty) {
          bestOriginQty = avail;
          bestOriginWhId = wh.id;
          bestOriginWhName = wh.name;
        }
      }
      const catMatch = (masterCatalog || []).find((p: any) => String(p.sku || '').trim().toUpperCase() === skuKey);
      missing.push({
        sku,
        name: it.name || catMatch?.name || sku,
        needed,
        inActive,
        missingQty: Number(Math.max(1, Math.ceil(needed - inActive)).toFixed(2)),
        cost: Number(catMatch?.cost || it.cost || 0),
        bestOriginWhId,
        bestOriginWhName,
        bestOriginQty,
      });
    }
    return missing;
  };

  const handleRequestQuoteMissingToWarehouse = async (quote: any) => {
    if (!activeWarehouse?.id) {
      toast({
        variant: 'destructive',
        title: 'Sin Sala de Venta asignada',
        description: 'Selecciona primero tu caja / sala de venta activa.',
      });
      return;
    }
    const missingItems = getQuoteMissingInActiveWarehouse(quote);
    if (missingItems.length === 0) {
      toast({ title: 'Stock completo', description: 'Todos los productos de esta pre-factura ya tienen existencia en tu sala de venta.' });
      return;
    }
    const fallbackOrigin = warehouses.find((w) => w.id !== activeWarehouse.id) || null;
    if (!fallbackOrigin) {
      toast({
        variant: 'destructive',
        title: 'No hay otra bodega disponible',
        description: 'Crea o habilita una bodega origen para poder solicitar traslados.',
      });
      return;
    }

    setRequestingQuoteTransferId(quote.id);
    try {
      // Agrupar faltantes por bodega origen que tiene existencia
      const byOrigin = new Map<string, { originId: string; originName: string; items: typeof missingItems }>();
      for (const m of missingItems) {
        const oid = m.bestOriginWhId || fallbackOrigin.id;
        const oname = m.bestOriginWhName || fallbackOrigin.name;
        const existing = byOrigin.get(oid);
        if (existing) existing.items.push(m);
        else byOrigin.set(oid, { originId: oid, originName: oname, items: [m] });
      }

      const createdCodes: string[] = [];
      for (const group of Array.from(byOrigin.values())) {
        const transferCode = `TR-POS-${Date.now().toString().slice(-5)}${createdCodes.length > 0 ? createdCodes.length : ''}`;
        const transferId = `TR-POS-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        const totalUnits = group.items.reduce((acc, it) => acc + it.missingQty, 0);
        const summaryNames = group.items.slice(0, 3).map((it) => `${it.missingQty}x ${it.name}`).join(', ');
        const noteText = `Faltante en ${activeWarehouse.name} para Pre-Factura ${quote.quote_number || ''} (${quote.customer_name || 'Cliente'})`;

        const { error } = await supabase.from('traslados_circuito').insert({
          id: transferId,
          correlativo: transferCode,
          origen_id: group.originId,
          origen_nombre: group.originName,
          destino_id: activeWarehouse.id,
          destino_nombre: activeWarehouse.name,
          tipo: 'INTERNO',
          estado: 'SOLICITADO',
          solicitado_por: user?.email || 'Caja POS',
          observaciones: noteText,
          total_items: totalUnits,
          items: group.items.map((it, idx) => ({
            id: `item-${Date.now()}-${idx}`,
            sku: it.sku,
            name: it.name,
            quantity: it.missingQty,
            requestedQty: it.missingQty,
            cost: it.cost,
          })),
          created_at: new Date().toISOString(),
        });
        if (error) throw error;
        createdCodes.push(transferCode);

        try {
          await submitNewThread({
            category: 'BODEGA',
            priority: 'URGENTE',
            entityType: 'TRASLADO',
            entityId: transferId,
            entityLabel: `${transferCode} (${group.originName} → ${activeWarehouse.name})`,
            entityRoute: '/logistica?tab=traslados&step=despacho',
            targetArea: 'BODEGA',
            warehouseId: group.originId,
            subject: `Traslado ${transferCode} · ${quote.quote_number || 'Pre-Factura'} (${group.items.length} prod.)`,
            initialMessage: `Solicitud desde Pre-Factura ${quote.quote_number || ''} hacia ${activeWarehouse.name}: ${summaryNames}${group.items.length > 3 ? '...' : ''}.`,
            summaryPayload: {
              qty: totalUnits,
              customer: quote.customer_name || 'Cliente',
              notes: `${group.originName} → ${activeWarehouse.name} · ${summaryNames}`,
            },
          });
        } catch {}
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('nexway:transfers-updated'));
        window.dispatchEvent(new Event('nexway:bms-sync'));
      }
      toast({
        title: `🚚 Pedido enviado a Bodega (${createdCodes.join(', ')})`,
        description: `Se solicitaron ${missingItems.length} producto(s) faltantes hacia ${activeWarehouse.name}. Cuando lleguen, podrás recepcionarlos desde Mi Buzón o Pedir a Bodega.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error solicitando a Bodega',
        description: err?.message || 'No se pudo generar la solicitud de traslado.',
      });
    } finally {
      setRequestingQuoteTransferId(null);
    }
  };

  // Carga independiente del catálogo para el modal "Pedir a Bodega" (no depende del buscador principal del POS)
  useEffect(() => {
    if (!isQuickTransferOpen) return;
    let active = true;
    const timer = setTimeout(async () => {
      setQtLoadingCatalog(true);
      try {
        const cleanTerm = qtSkuSearch.trim();
        let rows: any[] = [];
        if (cleanTerm) {
          const { data: invRows, error } = await supabase
            .from('inventory')
            .select('sku, name, cost')
            .order('name')
            .or(`sku.ilike.%${cleanTerm}%,name.ilike.%${cleanTerm}%`)
            .limit(200);
          if (error) throw error;
          rows = invRows || [];
        } else {
          rows = await fetchAllSupabaseRows<any>('inventory', 'sku, name, cost', {
            orderBy: 'name',
          });
        }

        const stockMap: Record<string, number> = {};
        if (rows.length > 0 && qtOriginWh) {
          const stRows = await fetchAllSupabaseRows<any>('inventory_stock', 'sku, quantity', {
            eq: { warehouse_id: qtOriginWh },
          });
          (stRows || []).forEach((s: any) => {
            stockMap[s.sku] = Number(s.quantity || 0);
          });
        }

        if (!active) return;
        const mapped = rows.map((r: any) => ({
          sku: String(r.sku || ''),
          name: String(r.name || r.sku || ''),
          cost: Number(r.cost || 0),
          originStock: stockMap[r.sku] ?? 0,
        }));
        setQtCatalog(mapped);
        if (qtSku) {
          const hit = mapped.find((m) => m.sku === qtSku);
          if (hit) setQtSelectedProd(hit);
        }
      } catch {
        if (!active) return;
        const offlineCat = getOfflineCatalog();
        const originName = (offlineCat.warehouses || []).find((w: any) => w.id === qtOriginWh)?.name;
        const q = qtSkuSearch.trim().toLowerCase();
        const fallback = (offlineCat.products || [])
          .filter((p: any) => {
            if (!q) return true;
            return (
              String(p.sku || '').toLowerCase().includes(q) ||
              String(p.name || '').toLowerCase().includes(q)
            );
          })
          .slice(0, 60)
          .map((p: any) => ({
            sku: String(p.sku || ''),
            name: String(p.name || p.sku || ''),
            cost: Number(p.cost || 0),
            originStock: originName ? Number(p.bodegas?.[originName] ?? 0) : Number(p.quantity || 0),
          }));
        setQtCatalog(fallback);
      } finally {
        if (active) setQtLoadingCatalog(false);
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isQuickTransferOpen, qtOriginWh, qtSkuSearch]);

  const handleSubmitQuickTransfer = async () => {
    const qtyNum = parseFloat(qtQty) || 0;
    if (!qtOriginWh || !qtDestWh || qtOriginWh === qtDestWh || !qtSku || qtyNum <= 0) {
      toast({
        variant: 'destructive',
        title: 'Datos incompletos',
        description: 'Elige bodega origen y destino distintas (ej. Bodega → Sala de Venta), producto y cantidad.',
      });
      return;
    }
    setSendingQuickTransfer(true);
    try {
      // Verificar disponibilidad real en bodega origen antes de emitir la solicitud
      const { data: originStockRow } = await supabase
        .from('inventory_stock')
        .select('quantity')
        .eq('warehouse_id', qtOriginWh)
        .eq('sku', qtSku)
        .maybeSingle();
      const availOrigin = Number(originStockRow?.quantity ?? qtSelectedProd?.originStock ?? 0);
      if (availOrigin < qtyNum) {
        toast({
          variant: 'destructive',
          title: 'Existencia insuficiente en bodega origen',
          description: `Solicitaste ${qtyNum} und. de [${qtSku}], pero la bodega origen solo dispone de ${availOrigin} und.`,
        });
        setSendingQuickTransfer(false);
        return;
      }

      const prodObj =
        qtSelectedProd ||
        qtCatalog.find((p) => p.sku === qtSku) ||
        inventory.find((p) => p.sku === qtSku);
      const originWhObj = warehouses.find(w => w.id === qtOriginWh);
      const destWhObj = warehouses.find(w => w.id === qtDestWh);
      const originName = originWhObj?.name || 'Bodega Origen';
      const destName = destWhObj?.name || 'Sala de Venta';
      const transferCode = `TR-POS-${Date.now().toString().slice(-5)}`;
      const cleanNote = qtNotes.trim() || 'Solicitud urgente desde Facturación POS (Sala de Venta)';

      // 1. Crear Solicitud de Traslado real en Logística -> Traslados -> 2. Despacho (public.traslados_circuito)
      const transferId = `TR-POS-${Date.now()}`;
      const { error } = await supabase
        .from('traslados_circuito')
        .insert({
          id: transferId,
          correlativo: transferCode,
          origen_id: qtOriginWh,
          origen_nombre: originName,
          destino_id: qtDestWh,
          destino_nombre: destName,
          tipo: 'INTERNO',
          estado: 'SOLICITADO',
          solicitado_por: user?.email || 'Caja POS',
          observaciones: cleanNote,
          total_items: qtyNum,
          items: [
            {
              id: `item-${Date.now()}`,
              sku: qtSku,
              name: prodObj?.name || qtSku,
              quantity: qtyNum,
              requestedQty: qtyNum,
              cost: Number(prodObj?.cost || 0),
            },
          ],
          created_at: new Date().toISOString(),
        });
      if (error) throw error;

      // 2. Disparar aviso automático en tiempo real en Mi Buzón -> Pedidos/Bodega (timbre + SLA + link a Despacho)
      try {
        await submitNewThread({
          category: 'BODEGA',
          priority: qtPriority,
          entityType: 'TRASLADO',
          entityId: transferId,
          entityLabel: `${transferCode} (${originName} → ${destName})`,
          entityRoute: '/logistica?tab=traslados&step=despacho',
          targetArea: 'BODEGA',
          warehouseId: qtOriginWh,
          subject: `Traslado ${transferCode} · ${qtyNum}x ${prodObj?.name || qtSku}`,
          initialMessage: `Solicitud desde Caja POS hacia ${destName}: ${qtyNum} und. de ${prodObj?.name || qtSku} [${qtSku}]. ${cleanNote}`,
          summaryPayload: {
            sku: qtSku,
            qty: qtyNum,
            notes: `${originName} → ${destName} · ${cleanNote}`,
          },
        });
      } catch {
        // No bloquear si el hilo de Mi Buzón falla; el traslado ya quedó registrado
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('nexway:bms-sync'));
      }

      toast({
        title: `🚚 Solicitud Enviada a Bodega (${transferCode})`,
        description: `Se creó el traslado ${originName} → ${destName} y se notificó en vivo al bodeguero en Mi Buzón.`,
      });
      setIsQuickTransferOpen(false);
      setQtSku('');
      setQtSelectedProd(null);
      setQtSkuSearch('');
      setQtQty('1');
      setQtNotes('');
      setQtPriority('URGENTE');
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo enviar la solicitud de traslado.' });
    } finally {
      setSendingQuickTransfer(false);
    }
  };

  useEffect(() => {
    loadProductCombos()
      .then(list => setProductCombos(list.filter(c => c.active)))
      .catch(() => {});
    loadCrmPromotions()
      .then(list => setCrmPromotions(list.filter(p => p.active)))
      .catch(() => {});
    fetchCommercialPromotionsAndSettings()
      .then(res => setCommercialPromos((res.promotions || []).filter(p => {
        if (!p.activa) return false;
        if (!p.fecha_fin) return true;
        const raw = String(p.fecha_fin).trim();
        const endTs = raw.length <= 10 ? new Date(`${raw}T23:59:59-06:00`).getTime() : new Date(raw).getTime();
        return Number.isNaN(endTs) ? true : endTs >= Date.now();
      })))
      .catch(() => {});
  }, []);

  const matchedPromotions = useMemo(() => {
    const cartSum = cart.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 0), 0);
    return evaluateCartPromotions(cart, cartSum, crmPromotions);
  }, [cart, crmPromotions]);

  useEffect(() => {
    if (cart.length === 0 && appliedPromoIds.length > 0) {
      setAppliedPromoIds([]);
    }
  }, [cart.length, appliedPromoIds.length]);

  const handleApplyPromotionToCart = (match: MatchedPromotion) => {
    const promo = match.promotion;
    if (appliedPromoIds.includes(promo.id)) {
      toast({ title: 'Promoción ya aplicada', description: `"${promo.title}" ya fue aplicada a esta venta.` });
      return;
    }

    if (promo.benefitType === 'PERCENT_DISCOUNT' && promo.discountPercent) {
      const factor = Math.max(0, 1 - Number(promo.discountPercent) / 100);
      setCart(prev =>
        prev.map(it =>
          match.matchedItemIds.includes(it.id)
            ? {
                ...it,
                price: Number((it.price * factor).toFixed(2)),
                name: it.name.includes('[PROMO') ? it.name : `${it.name} [PROMO -${promo.discountPercent}%]`,
              }
            : it
        )
      );
    } else if (promo.benefitType === 'FIXED_DISCOUNT' && match.estimatedSavings > 0) {
      const targetItems = cart.filter(it => match.matchedItemIds.includes(it.id));
      const baseSum = targetItems.reduce((s, it) => s + it.price * it.quantity, 0);
      if (baseSum > 0) {
        const discountRatio = Math.min(0.99, match.estimatedSavings / baseSum);
        setCart(prev =>
          prev.map(it =>
            match.matchedItemIds.includes(it.id)
              ? {
                  ...it,
                  price: Number((it.price * (1 - discountRatio)).toFixed(2)),
                  name: it.name.includes('[PROMO') ? it.name : `${it.name} [PROMO]`,
                }
              : it
          )
        );
      }
    } else {
      // Regalo / Bonificación ($0.00)
      setCart(prev => [
        ...prev,
        {
          id: `promo_gift_${Date.now()}`,
          sku: 'PROMO-BONIF',
          name: `🎁 Bonificación: ${promo.giftDescription || promo.title}`,
          price: 0,
          quantity: 1,
        },
      ]);
    }

    setAppliedPromoIds(prev => [...prev, promo.id]);
    setIsPromoModalOpen(false);
    toast({
      title: `🏷️ Promoción Aplicada: ${promo.title}`,
      description:
        match.estimatedSavings > 0
          ? `Ahorro aplicado de $${match.estimatedSavings.toFixed(2)} en el carrito.`
          : 'Se agregó el beneficio / bonificación al carrito.',
    });
  };

  const selectedComboObj = useMemo(
    () => productCombos.find(c => c.id === selectedComboId) || productCombos[0] || null,
    [productCombos, selectedComboId]
  );

  useEffect(() => {
    if (selectedComboObj) {
      const initial: Record<string, boolean> = {};
      selectedComboObj.items.forEach(it => {
        initial[it.sku] = true;
      });
      setComboCheckedSkus(initial);
    }
  }, [selectedComboObj?.id]);

  const handleAddSelectedComboToCart = () => {
    if (!selectedComboObj) return;
    const chosen = selectedComboObj.items.filter(it => comboCheckedSkus[it.sku] !== false);
    if (chosen.length === 0) {
      toast({ variant: 'destructive', title: 'Selecciona al menos 1 ítem', description: 'Marca los productos del combo que vas a facturar.' });
      return;
    }
    const nowId = Date.now();
    const allSelected = chosen.length === selectedComboObj.items.length;

    if (comboAddMode === 'block') {
      const sumChosen = chosen.reduce((s, it) => s + Number(it.quantity || 1) * Number(it.unitPrice || 0), 0);
      const blockPrice =
        allSelected && Number(selectedComboObj.comboPrice || 0) > 0
          ? Number(selectedComboObj.comboPrice)
          : sumChosen;
      const comboCode = (selectedComboObj.code || `COMBO-${String(selectedComboObj.id).slice(0, 6)}`).toUpperCase();
      const singleBlockItem: any = {
        id: `combo_block_${nowId}_${comboCode}`,
        sku: comboCode,
        name: selectedComboObj.name,
        baseName: selectedComboObj.name,
        price: Number(blockPrice.toFixed(2)),
        quantity: 1,
        isComboBlock: true,
        comboComponents: chosen.map((it) => ({
          sku: it.sku,
          name: it.name,
          quantity: Number(it.quantity || 1),
          unitPrice: Number(it.unitPrice || 0),
          fractionText: it.fractionText,
          fractionFactor: it.fractionFactor,
          fixedSupplies: it.fixedSupplies,
          suppliesCost: it.suppliesCost,
        })),
      };
      setCart(prev => [...prev, singleBlockItem]);
      setIsComboModalOpen(false);
      toast({
        title: `Combo "${selectedComboObj.name}" agregado como 1 bloque ✓`,
        description: `Se facturará como 1 línea única y descontará sus ${chosen.length} componente(s) del inventario.`,
      });
      return;
    }

    const sumChosenDesglosado = chosen.reduce((s, it) => s + Number(it.quantity || 1) * Number(it.unitPrice || 0), 0);
    const comboPriceRatio =
      allSelected && Number(selectedComboObj.comboPrice || 0) > 0 && sumChosenDesglosado > 0
        ? Number(selectedComboObj.comboPrice) / sumChosenDesglosado
        : 1;

    const newCartItems = chosen.map((it, idx) => {
      const baseUnit = Number(it.unitPrice || 0);
      const effectiveUnit = Number((baseUnit * comboPriceRatio).toFixed(4));
      return {
        id: it.fractionText
          ? `combo_${nowId}_${idx}_${it.sku}__frac__${it.fractionText}`
          : `combo_${nowId}_${idx}_${it.sku}`,
        sku: it.sku,
        name: `${it.name} [${selectedComboObj.code}]`,
        baseName: it.baseName || it.name,
        price: effectiveUnit,
        originalPrice: baseUnit,
        promoApplied: comboPriceRatio < 0.9999,
        quantity: Number(it.quantity || 1),
        ...(it.fractionText ? { fractionText: it.fractionText } : {}),
        ...(it.fractionFactor ? { fractionFactor: it.fractionFactor } : {}),
        ...(it.fixedSupplies ? { fixedSupplies: it.fixedSupplies } : {}),
        ...(it.suppliesCost ? { suppliesCost: it.suppliesCost } : {}),
      };
    });
    setCart(prev => [...prev, ...newCartItems]);
    setIsComboModalOpen(false);
    toast({
      title: `Combo "${selectedComboObj.name}" agregado ✓`,
      description: `Se desglosaron ${chosen.length} de ${selectedComboObj.items.length} ítems en el carrito.`,
    });
  };
  const [pastClosings, setPastClosings] = useState<any[]>([]);
  const [closingSearchDate, setClosingSearchDate] = useState('');
  const [arqueoSubTab, setArqueoSubTab] = useState<'corte' | 'historial'>('corte');
  const [loadingPastClosings, setLoadingPastClosings] = useState(false);
  const [historyDisplayLimit, setHistoryDisplayLimit] = useState<number>(25);

  const loadPastClosings = async () => {
    setLoadingPastClosings(true);
    try {
      const { data, error } = await supabase
        .from('daily_closings')
        .select('*')
        .order('date', { ascending: false })
        .limit(120);
      if (error) {
        const fallback = await supabase
          .from('daily_closings')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(120);
        const list = fallback.data || [];
        setPastClosings(list);
        setPastDailyClosings(list);
      } else {
        const list = data || [];
        setPastClosings(list);
        setPastDailyClosings(list);
      }
    } catch {
      setPastClosings([]);
    } finally {
      setLoadingPastClosings(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'arqueo') {
      loadPastClosings();
    }
  }, [activeTab]);

  const handlePrintPastClosing = async (closing: any) => {
    try {
      const branding = await loadPrintBranding('billing');
      const salesCash = Number(closing.system_cash_sales || 0);
      const salesCard = Number(closing.system_card_sales || 0);
      const salesTransfer = Number(closing.system_transfer_sales || 0);
      const salesCredit = Number(closing.system_credit_sales || 0);
      const salesCheck = Number(closing.system_check_sales || 0);
      const totalSalesVal = salesCash + salesCard + salesTransfer + salesCredit + salesCheck;
      const savedMeta = closing.denominations?._meta || {};
      const savedDeliveries: CashDeliveryEntry[] = Array.isArray(savedMeta.cash_deliveries)
        ? savedMeta.cash_deliveries.map((d: any) => ({
            concept: String(d.concept || 'ENTREGA DE EFECTIVO'),
            document: String(d.recipient || 'EFECTIVO A GERENCIA'),
            bankOrExpense: Number(d.amount || 0),
            income: 0,
            distribution: Number(d.amount || 0),
            date: closing.date || '',
          }))
        : [];
      const html = buildCashClosingDocumentHtml({
        branding,
        stationName: closing.station_name || activeStation?.name || 'Caja Principal',
        dateStr: closing.date || new Date().toLocaleDateString('es-SV'),
        dateFrom: closing.date || undefined,
        dateTo: closing.date || undefined,
        outgoingCashier: closing.closed_by || 'Cajero',
        incomingCashier: savedMeta.incoming_cashier || undefined,
        salesCash,
        salesCard,
        salesTransfer,
        salesCredit,
        salesCheck,
        totalSales: totalSalesVal,
        baseFloat: Number(closing.cash_float ?? closing.initial_float ?? 0),
        physicalCash: Number(savedMeta.delivery_cash_counted ?? closing.physical_cash_found ?? 0),
        expensesTotal: Number(closing.expenses ?? closing.expenses_total ?? 0),
        difference: Number(closing.difference ?? closing.cash_difference ?? 0),
        denominations: closing.denominations || undefined,
        baseFloatDenominations: savedMeta.base_float_denominations || undefined,
        deliveriesAndVouchers: savedDeliveries.length > 0 ? savedDeliveries : undefined,
        notes: savedMeta.closing_note || closing.notes || '',
      });
      printHtmlDocument(html, `Cierre_Caja_${closing.date || 'reporte'}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message || 'No se pudo generar el reporte.' });
    }
  };

  const [coOccurrenceIndex, setCoOccurrenceIndex] = useState<CoOccurrenceIndex>({});

  useEffect(() => {
    supabase
      .from('sales_items')
      .select('sale_id, sku')
      .limit(1500)
      .then(({ data }) => {
        if (data && data.length > 0) {
          setCoOccurrenceIndex(buildCoOccurrenceIndex(data));
        }
      });
  }, []);

  const buildBillingCustomerStatementInput = (customerFilterName: string, mode: 'GLOBAL' | 'DESGLOSADO') => {
    const allCreditSales = (salesAll || []).filter((s) => {
      const st = String(s.status || '').toUpperCase();
      if (st === 'CANCELADA' || st === 'ANULADA' || st === 'PENDIENTE_COBRO') return false;
      const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const hasMixedCredit = pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0;
      if (!pm.includes('credito') && !hasMixedCredit) return false;
      return String(s.customer || '').toLowerCase() === customerFilterName.toLowerCase();
    });
    const onlyAbonos = (journalPayments || []).filter((j) => {
      const d = String(j.description || '').toUpperCase();
      return !d.includes('CIERRE DIARIO DE CAJA') && !d.includes('ARQUEO');
    });
    const matchedCustomer = (customers || []).find(
      (c) => String(c?.name || '').trim().toLowerCase() === customerFilterName.trim().toLowerCase()
    );
    const defaultCreditDays = Number(matchedCustomer?.credit_days || 30);

    const invoices = allCreditSales.map((s) => {
      const matchingPays = onlyAbonos.filter((j) =>
        String(j.description || '').includes(`[${s.correlative}]`)
      );
      const paid = matchingPays.reduce((sum, j) => sum + (parseFloat(j.amount) || 0), 0);
      const total = Number(s.total || 0);
      const balance = Math.max(0, Number((total - paid).toFixed(2)));
      const saleDate = s.timestamp ? new Date(s.timestamp) : new Date();
      const dueDate = new Date(saleDate);
      dueDate.setDate(dueDate.getDate() + defaultCreditDays);
      return {
        correlative: s.correlative || s.id?.slice(0, 8) || 'S/N',
        docType: s.docType || 'Comprobante',
        customerName: s.customer || customerFilterName,
        dateStr: saleDate.toLocaleDateString('es-SV'),
        isoDate: saleDate.toISOString().slice(0, 10),
        dueDateStr: dueDate.toLocaleDateString('es-SV'),
        dueIsoDate: dueDate.toISOString().slice(0, 10),
        total,
        paid,
        balance,
        status: balance <= 0.01 ? 'PAGADO' : dueDate < new Date() ? 'VENCIDO' : 'PENDIENTE',
        payments: matchingPays.map((p) => ({
          dateStr: p.created_at ? new Date(p.created_at).toLocaleDateString('es-SV') : '—',
          isoDate: p.created_at ? String(p.created_at).slice(0, 10) : undefined,
          method: 'Abono en Caja',
          reference: p.id ? String(p.id).slice(-5) : undefined,
          amount: parseFloat(p.amount) || 0,
          notes: p.description,
        })),
      };
    });

    return {
      mode,
      customerName: customerFilterName,
      customerEmail: matchedCustomer?.email || '',
      customerPhone: matchedCustomer?.phone || '',
      customerNit: matchedCustomer?.nit || undefined,
      customerNrc: matchedCustomer?.nrc || undefined,
      customerAddress: matchedCustomer?.address || matchedCustomer?.direccion || undefined,
      creditDays: defaultCreditDays,
      invoices,
      senderEmail: user?.email || undefined,
    };
  };

  const handleSendBillingStatementWhatsapp = async (customerFilterName: string) => {
    const payload = buildBillingCustomerStatementInput(customerFilterName, 'GLOBAL');
    const res = await openWhatsappStatement(payload);
    if (!res.opened) {
      toast({
        title: res.copied ? 'Estado de Cuenta copiado ✓' : 'Sin teléfono registrado',
        description: res.copied
          ? `${customerFilterName} no tiene teléfono guardado. El resumen se copió al portapapeles para pegar en WhatsApp.`
          : `Agrega el teléfono de ${customerFilterName} en Directorio → Clientes.`,
      });
    }
  };

  const handleSendBillingStatementEmail = async (customerFilterName: string) => {
    const payload = buildBillingCustomerStatementInput(customerFilterName, 'GLOBAL');
    const targetEmail =
      payload.customerEmail ||
      (typeof window !== 'undefined'
        ? window.prompt(`Ingresa el correo electrónico de ${customerFilterName} para enviar su Estado de Cuenta:`) || ''
        : '');
    if (!targetEmail.trim() || !targetEmail.includes('@')) return;
    const res = await sendEmailAccountStatement({
      ...payload,
      toEmail: targetEmail.trim(),
    });
    toast({
      title: res.via === 'gmail' ? 'Estado de Cuenta Enviado ✓' : 'Correo Preparado ✓',
      description:
        res.via === 'gmail'
          ? `Se envió el Estado de Cuenta de ${customerFilterName} a ${targetEmail.trim()} por Gmail.`
          : `Se abrió tu correo local con el resumen de ${customerFilterName}.`,
    });
  };

  const handlePrintCreditStatement = async (
    mode: 'GLOBAL' | 'DESGLOSADO',
    customerFilterName?: string
  ) => {
    try {
      const branding = await loadPrintBranding('billing');
      const allCreditSales = (salesAll || []).filter(s => {
        const st = String(s.status || '').toUpperCase();
        if (st === 'CANCELADA' || st === 'ANULADA' || st === 'PENDIENTE_COBRO') return false;
        const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const hasMixedCredit = pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0;
        if (!pm.includes('credito') && !hasMixedCredit) return false;
        if (customerFilterName) {
          return String(s.customer || '').toLowerCase() === customerFilterName.toLowerCase();
        }
        if (creditSearchTerm.trim()) {
          const q = creditSearchTerm.trim().toLowerCase();
          return (
            String(s.customer || '').toLowerCase().includes(q) ||
            String(s.correlative || '').toLowerCase().includes(q)
          );
        }
        return true;
      });

      const onlyAbonos = (journalPayments || []).filter(j => {
        const d = String(j.description || '').toUpperCase();
        return !d.includes('CIERRE DIARIO DE CAJA') && !d.includes('ARQUEO');
      });

      const resolvedCustomerName =
        customerFilterName ||
        (allCreditSales.length > 0 &&
        new Set(allCreditSales.map((s) => String(s.customer || '').trim().toLowerCase())).size === 1
          ? String(allCreditSales[0].customer || '')
          : creditSearchTerm.trim()
          ? `Filtro: ${creditSearchTerm.trim()}`
          : 'Cartera General de Clientes');

      const matchedCustomer = (customers || []).find(
        (c) => String(c?.name || '').trim().toLowerCase() === resolvedCustomerName.trim().toLowerCase()
      );
      const defaultCreditDays = Number(matchedCustomer?.credit_days || 30);

      const invoices = allCreditSales.map(s => {
        const matchingPays = onlyAbonos.filter(j =>
          String(j.description || '').includes(`[${s.correlative}]`)
        );
        const paid = matchingPays.reduce((sum, j) => sum + (parseFloat(j.amount) || 0), 0);
        const total = Number(s.total || 0);
        const balance = Math.max(0, Number((total - paid).toFixed(2)));
        const saleDate = s.timestamp ? new Date(s.timestamp) : new Date();
        const saleCust = (customers || []).find(
          (c) => String(c?.name || '').trim().toLowerCase() === String(s.customer || '').trim().toLowerCase()
        );
        const daysTerm = Number(saleCust?.credit_days || defaultCreditDays || 30);
        const dueDate = new Date(saleDate);
        dueDate.setDate(dueDate.getDate() + daysTerm);

        return {
          correlative: s.correlative || s.id?.slice(0, 8) || 'S/N',
          docType: s.docType || 'Comprobante',
          customerName: s.customer || 'Cliente',
          dateStr: saleDate.toLocaleDateString('es-SV'),
          isoDate: saleDate.toISOString().slice(0, 10),
          dueDateStr: dueDate.toLocaleDateString('es-SV'),
          dueIsoDate: dueDate.toISOString().slice(0, 10),
          total,
          paid,
          balance,
          status: balance <= 0.01 ? 'PAGADO' : dueDate < new Date() ? 'VENCIDO' : 'PENDIENTE',
          payments: matchingPays.map(p => {
            const desc = String(p.description || '');
            const methodLabel = desc.toLowerCase().includes('transfer')
              ? 'Transferencia'
              : desc.toLowerCase().includes('tarjeta')
              ? 'Tarjeta'
              : desc.toLowerCase().includes('cheque')
              ? 'Cheque'
              : 'Efectivo';
            return {
              dateStr: p.created_at ? new Date(p.created_at).toLocaleDateString('es-SV') : '—',
              isoDate: p.created_at ? String(p.created_at).slice(0, 10) : undefined,
              method: methodLabel,
              reference: p.id ? String(p.id).slice(-5) : undefined,
              amount: parseFloat(p.amount) || 0,
              notes: p.description,
            };
          }),
        };
      });

      const uniqueCustomersCount = new Set(
        allCreditSales.map((s) => String(s.customer || 'Cliente').trim().toLowerCase())
      ).size;

      if (mode === 'GLOBAL' && !customerFilterName && uniqueCustomersCount > 1) {
        const groupsMap = new Map<string, any>();
        invoices.forEach((inv) => {
          if (inv.balance <= 0.009) return;
          const key = String(inv.customerName || 'Cliente').trim().toLowerCase();
          const dueMs = new Date(`${inv.dueIsoDate}T12:00:00`).getTime();
          const daysOverdue = Math.floor((Date.now() - dueMs) / (1000 * 60 * 60 * 24));
          const isOverdue = daysOverdue > 0;
          const saleCust = (customers || []).find(
            (c) => String(c?.name || '').trim().toLowerCase() === key
          );
          if (!groupsMap.has(key)) {
            groupsMap.set(key, {
              clientName: inv.customerName || 'Cliente',
              nit: saleCust?.nit || undefined,
              nrc: saleCust?.nrc || undefined,
              phone: saleCust?.phone || undefined,
              creditLimit: Number(saleCust?.credit_limit || 0) || undefined,
              creditDays: Number(saleCust?.credit_days || defaultCreditDays || 30),
              totalBilled: 0,
              totalPaid: 0,
              totalPending: 0,
              oldestIsoDate: inv.isoDate,
              invoices: [],
            });
          }
          const grp = groupsMap.get(key);
          grp.totalBilled += inv.total;
          grp.totalPaid += inv.paid;
          grp.totalPending += inv.balance;
          if (!grp.oldestIsoDate || inv.isoDate < grp.oldestIsoDate) {
            grp.oldestIsoDate = inv.isoDate;
          }
          grp.invoices.push({
            correlative: inv.correlative,
            docType: inv.docType,
            dateStr: inv.dateStr,
            isoDate: inv.isoDate,
            dueDateStr: inv.dueDateStr,
            dueIsoDate: inv.dueIsoDate,
            total: inv.total,
            paid: inv.paid,
            balance: inv.balance,
            isOverdue,
            daysOverdue: Math.max(0, daysOverdue),
          });
        });

        const htmlMulti = buildMultiClientReceivablesReportHtml({
          branding,
          title: 'CARTERA DE CLIENTES PENDIENTE (POS / CXC)',
          subtitle: creditSearchTerm.trim()
            ? `Filtrado por: "${creditSearchTerm.trim()}" · Agrupado por cliente (más antigua → más nueva)`
            : 'Agrupado por cliente · Ordenado de la deuda más antigua a la más nueva',
          groups: Array.from(groupsMap.values()),
        });
        printHtmlDocument(htmlMulti, `Cartera_Clientes_CXC_${new Date().toISOString().slice(0, 10)}`);
        return;
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const html = buildAccountStatementHtml({
        branding,
        mode,
        customerName: resolvedCustomerName,
        customerCode: matchedCustomer?.nrc || matchedCustomer?.code || undefined,
        customerNit: matchedCustomer?.nit || undefined,
        customerNrc: matchedCustomer?.nrc || undefined,
        customerPhone: matchedCustomer?.phone || undefined,
        customerAddress: matchedCustomer?.address || matchedCustomer?.direccion || undefined,
        creditDays: defaultCreditDays,
        dateFrom: `${todayIso.slice(0, 4)}-01-01`,
        dateTo: todayIso,
        invoices,
      });
      printHtmlDocument(html, `Estado_Cuenta_${mode}_${resolvedCustomerName}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al generar PDF', description: err?.message || 'No se pudo generar el estado de cuenta.' });
    }
  };
  const [cashierVistoBueno, setCashierVistoBueno] = useState(false);
  const [baseFloatDenominations, setBaseFloatDenominations] = useState<Record<string, number>>({
    '100.00': 0, '50.00': 0, '20.00': 0, '10.00': 0, '5.00': 0, '1.00': 0,
    '0.25': 0, '0.10': 0, '0.05': 0, '0.01': 0
  });
  const [baseFloatDirectAmount, setBaseFloatDirectAmount] = useState<string>('');
  const [showBaseDenoms, setShowBaseDenoms] = useState(false);
  const [deliveryCashDirectAmount, setDeliveryCashDirectAmount] = useState<string>('');
  const [showDeliveryDenoms, setShowDeliveryDenoms] = useState(false);
  const [showExpensesBox, setShowExpensesBox] = useState(false);
  const [closingDifferenceNote, setClosingDifferenceNote] = useState<string>('');
  const [cashDenominations, setCashDenominations] = useState<Record<string, number>>({
    '100.00': 0, '50.00': 0, '20.00': 0, '10.00': 0, '5.00': 0, '1.00': 0,
    '0.25': 0, '0.10': 0, '0.05': 0, '0.01': 0
  });

  const adjustDenomination = (den: string, amount: number) => {
    setDeliveryCashDirectAmount('');
    setCashDenominations(prev => ({
      ...prev,
      [den]: Math.max(0, (prev[den] || 0) + amount)
    }));
  };

  const adjustBaseDenomination = (den: string, amount: number) => {
    setBaseFloatDirectAmount('');
    setBaseFloatDenominations(prev => ({
      ...prev,
      [den]: Math.max(0, (prev[den] || 0) + amount)
    }));
  };

  // Physical counts for other payment methods
  const [expenses, setExpenses] = useState<{description: string, amount: number}[]>([]);
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');

  // Entregas parciales de efectivo / remesas (para Cuadre de Caja oficial)
  const [cashDeliveries, setCashDeliveries] = useState<{ concept: string; recipient: string; amount: number }[]>([]);
  const [showDeliveriesBox, setShowDeliveriesBox] = useState<boolean>(false);
  const [deliveryConcept, setDeliveryConcept] = useState<string>('1ª ENTREGA');
  const [deliveryRecipient, setDeliveryRecipient] = useState<string>('');
  const [deliveryAmount, setDeliveryAmount] = useState<string>('');

  // Únicamente usuarios Administrativos / Gerencia / Encargados para recibir entregas de efectivo
  const managerialRecipients = useMemo(() => {
    return (appUsersList || []).filter((u: any) => {
      const r = String(u.role || '').toLowerCase().trim();
      return (
        r === 'admin' ||
        r === 'administrador' ||
        r === 'gerencia' ||
        r === 'gerente' ||
        r === 'encargado' ||
        r === 'supervisor' ||
        r === 'finanzas' ||
        r === 'contador' ||
        r.includes('admin') ||
        r.includes('geren') ||
        r.includes('encarg') ||
        r.includes('superv')
      );
    });
  }, [appUsersList]);

  // Rango de fechas para Listado de Facturas por Tipo de Impuesto (fecha LOCAL, no UTC)
  const getLocalTodayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const [taxReportFrom, setTaxReportFrom] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [taxReportTo, setTaxReportTo] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });

  const [physicalCard, setPhysicalCard] = useState<number>(0);
  const [physicalTransfer, setPhysicalTransfer] = useState<number>(0);
  const [physicalCredit, setPhysicalCredit] = useState<number>(0);
  const [physicalCheck, setPhysicalCheck] = useState<number>(0);
  const [reportedSalesAmount, setReportedSalesAmount] = useState<number | ''>('');
  const [lastClosingTimestamp, setLastClosingTimestamp] = useState<string | null>(null);

  // Filtros de Historial y Consulta de Arqueos Pasados
  const [historialFilter, setHistorialFilter] = useState<'active_shift' | 'all' | 'custom'>('active_shift');
  const [historialCustomDate, setHistorialCustomDate] = useState<string>('');
  const [pastDailyClosings, setPastDailyClosings] = useState<any[]>([]);
  const [selectedPastClosure, setSelectedPastClosure] = useState<any | null>(null);

  // Relevo de Cajeros (Entrega y Recepción de Turno)
  const [outgoingCashierEmail, setOutgoingCashierEmail] = useState<string>('');
  const [incomingCashierEmail, setIncomingCashierEmail] = useState<string>('SIN_RELEVO');

  // Persistencia de borrador de conteo de arqueo
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedArqueo = localStorage.getItem('nexway_saved_arqueo_draft');
        if (savedArqueo) {
          const parsed = JSON.parse(savedArqueo);
          if (parsed.cashDenominations) setCashDenominations(parsed.cashDenominations);
          if (parsed.baseFloatDenominations) setBaseFloatDenominations(parsed.baseFloatDenominations);
          if (parsed.baseFloatDirectAmount !== undefined) setBaseFloatDirectAmount(parsed.baseFloatDirectAmount);
          if (parsed.deliveryCashDirectAmount !== undefined) setDeliveryCashDirectAmount(parsed.deliveryCashDirectAmount);
          if (Array.isArray(parsed.cashDeliveries)) setCashDeliveries(parsed.cashDeliveries);
          if (parsed.closingDifferenceNote !== undefined) setClosingDifferenceNote(parsed.closingDifferenceNote);
          if (parsed.expenses) setExpenses(parsed.expenses);
          if (parsed.physicalCard !== undefined) setPhysicalCard(parsed.physicalCard);
          if (parsed.physicalTransfer !== undefined) setPhysicalTransfer(parsed.physicalTransfer);
          if (parsed.physicalCredit !== undefined) setPhysicalCredit(parsed.physicalCredit);
          if (parsed.physicalCheck !== undefined) setPhysicalCheck(parsed.physicalCheck);
          if (parsed.cashierVistoBueno !== undefined) setCashierVistoBueno(parsed.cashierVistoBueno);
          if (parsed.reportedSalesAmount !== undefined) setReportedSalesAmount(parsed.reportedSalesAmount);
        }
      } catch (e) {
        console.error('Error reading nexway_saved_arqueo_draft:', e);
      }
    }
  }, []);

  const handleSaveArqueoDraft = async () => {
    const floatAmount = cashConfig?.cashFloat || 100.00;
    const arqueoDraft = {
      cashFloat: floatAmount,
      totalPhysicalCash,
      netPhysicalCash,
      reportedSalesAmount,
      cashDenominations,
      baseFloatDenominations,
      baseFloatDirectAmount,
      deliveryCashDirectAmount,
      cashDeliveries,
      closingDifferenceNote,
      expenses,
      physicalCard,
      physicalTransfer,
      physicalCredit,
      physicalCheck,
      cashierVistoBueno,
      savedBy: user?.email || selectedSellerEmail || 'Cajero POS',
      stationName: activeStation?.name || 'Caja Principal',
      savedAt: new Date().toISOString()
    };

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('nexway_saved_arqueo_draft', JSON.stringify(arqueoDraft));
      } catch (e) {
        console.error('Error saving local arqueo draft:', e);
      }
    }

    try {
      await supabase
        .from('system_config')
        .upsert({
          key: 'active_cash_draft',
          value: arqueoDraft
        }, { onConflict: 'key' });

      toast({
        title: "Conteo y Fondo Sincronizados ☁️",
        description: "El conteo y fondo base de caja se enviaron a Supabase para consulta remota en Gerencia."
      });
    } catch (e: any) {
      toast({
        title: "Conteo Guardado Localmente 💾",
        description: "Se guardó el avance en este equipo."
      });
    }
  };

  const handleResetArqueo = () => {
    setCashDenominations({
      '100.00': 0, '50.00': 0, '20.00': 0, '10.00': 0, '5.00': 0, '1.00': 0,
      '0.25': 0, '0.10': 0, '0.05': 0, '0.01': 0
    });
    setBaseFloatDenominations({
      '100.00': 0, '50.00': 0, '20.00': 0, '10.00': 0, '5.00': 0, '1.00': 0,
      '0.25': 0, '0.10': 0, '0.05': 0, '0.01': 0
    });
    setBaseFloatDirectAmount('');
    setDeliveryCashDirectAmount('');
    setCashDeliveries([]);
    setClosingDifferenceNote('');
    setExpenses([]);
    setPhysicalCard(0);
    setPhysicalTransfer(0);
    setPhysicalCredit(0);
    setPhysicalCheck(0);
    setReportedSalesAmount('');
    setCashierVistoBueno(false);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('nexway_saved_arqueo_draft');
    }
    toast({ title: "Arqueo Reiniciado", description: "Los valores de conteo han sido restaurados a cero." });
  };


  // Checkout Modal States
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [sendToMotoRoute, setSendToMotoRoute] = useState(false);
  const [motoRoutePriority, setMotoRoutePriority] = useState<MotoPriorityLevel>('NORMAL');
  const [motoRouteUnitId, setMotoRouteUnitId] = useState<string>('');
  const [availableMotoUnits, setAvailableMotoUnits] = useState<MotoUnit[]>([]);
  const [isMotoSyncOpen, setIsMotoSyncOpen] = useState(false);
  const [motoLiveBadgeCount, setMotoLiveBadgeCount] = useState(0);

  useEffect(() => {
    if (!isCheckoutOpen) return;
    loadMotoRoutesState()
      .then((st) => {
        setAvailableMotoUnits(st.units || []);
        if (!motoRouteUnitId && st.units?.length > 0) {
          setMotoRouteUnitId(st.units[0].id);
        }
      })
      .catch(() => {});
  }, [isCheckoutOpen]);
  const [paymentReference, setPaymentReference] = useState('');
  const [posCreditDays, setPosCreditDays] = useState<string>('30');
  const [creditOverrideAuth, setCreditOverrideAuth] = useState<CreditOverrideAuthorization | null>(null);
  const [isCreditAuthModalOpen, setIsCreditAuthModalOpen] = useState(false);
  const [authManagerEmail, setAuthManagerEmail] = useState('');
  const [authManagerPin, setAuthManagerPin] = useState('');
  const [authReason, setAuthReason] = useState('');
  const [authorizingCredit, setAuthorizingCredit] = useState(false);
  const [showChangePin, setShowChangePin] = useState(false);
  const [newManagerPinInput, setNewManagerPinInput] = useState('');
  const [cashReceived, setCashReceived] = useState<string>('');
  const [completedSaleData, setCompletedSaleData] = useState<{
    correlative: string;
    docType: string;
    total: number;
    cashReceived: number;
    change: number;
    paymentMethod?: string;
    creditDays?: number;
    creditAmount?: number;
    creditAuthorizedBy?: string;
    creditAuthReason?: string;
    customerName: string;
    customerEmail?: string;
    customerNit?: string;
    customerNrc?: string;
    customerGiro?: string;
    customerAddress?: string;
    customerPhone?: string;
    items: any[];
    dteEstado?: 'PROCESADO' | 'RECHAZADO' | 'ERROR';
    selloRecibido?: string | null;
    codigoGeneracion?: string | null;
    numeroControl?: string | null;
    fecEmi?: string | null;
    horEmi?: string | null;
    ambiente?: '00' | '01';
    dteJson?: any | null;
    dteObservaciones?: string[];
    isContingency?: boolean;
    contingencyReason?: string;
  } | null>(null);

  // Estado para Simulación de Envío de Correo DTE
  const [isEmailSimOpen, setIsEmailSimOpen] = useState(false);
  const [emailSimSaleData, setEmailSimSaleData] = useState<DteEmailSalePayload | null>(null);

  // Estados para datos cargados desde Supabase
  const [cashConfig, setCashConfig] = useState<any>({ cashFloat: 100 });
  const [inventory, setInventory] = useState<any[]>([]);
  const [masterCatalog, setMasterCatalog] = useState<any[]>([]);

  useEffect(() => {
    if (isRoutineCountOpen) {
      const catList = Array.from(
        new Set((masterCatalog || []).map((p: any) => String(p.category || '').trim()).filter(Boolean))
      );
      loadInventoryCategories(catList)
        .then((cats) => setRoutineCountCategories(cats))
        .catch(() => setRoutineCountCategories(['General', ...catList]));
    }
  }, [isRoutineCountOpen, masterCatalog]);
  const [pendingIncomingQty, setPendingIncomingQty] = useState<Record<string, number>>({});

  // Hidratación instantánea (<5ms) del catálogo local en memoria para facturación rápida sin trabones
  useEffect(() => {
    const snap = getOfflineCatalog();
    if (snap.products && snap.products.length > 0) {
      setMasterCatalog(snap.products);
    }
  }, []);

  const crossSellSuggestions = useMemo(() => {
    if (cart.length === 0 || inventory.length === 0) return [];
    return getCrossSellSuggestions({
      cartSkus: cart.map((i) => i.sku).filter(Boolean),
      coOccurrence: coOccurrenceIndex,
      inventory,
      getAvailableStock: (sku: string) => {
        const found = inventory.find((p) => p.sku === sku);
        return Number(found?.stock || 0);
      },
      limit: 3,
    });
  }, [cart, coOccurrenceIndex, inventory]);

  // Estados para Resiliencia, Modo Offline y Visor Instantáneo de Existencias Offline
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflineSaleRecord[]>([]);
  const [isSyncingOffline, setIsSyncingOffline] = useState<boolean>(false);
  const [isOfflineStockViewerOpen, setIsOfflineStockViewerOpen] = useState<boolean>(false);
  const [offlineStockSearch, setOfflineStockSearch] = useState<string>('');
  const [offlineStockSnapshot, setOfflineStockSnapshot] = useState<{
    products: any[];
    warehouses: any[];
    timestamp: number | null;
  }>({ products: [], warehouses: [], timestamp: null });

  const openOfflineStockViewer = () => {
    const snap = getOfflineCatalog();
    setOfflineStockSnapshot({
      products: snap.products || [],
      warehouses: snap.warehouses || warehouses || [],
      timestamp: snap.timestamp,
    });
    setOfflineStockSearch('');
    setIsOfflineStockViewerOpen(true);
  };

  useEffect(() => {
    // 1. Detectar conectividad inicial y limpiar sesiones de contingencia automáticas vacías si ya hay señal
    if (typeof window !== 'undefined') {
      const onlineNow = navigator.onLine;
      setIsOnline(onlineNow);
      setOfflineQueue(getOfflineSalesQueue());

      const currentSess = getActiveContingencySessionLocal();
      if (onlineNow && currentSess && currentSess.tipoContingencia === 3 && (currentSess.dtes || []).length === 0) {
        closeContingencySessionLocal(currentSess.id).catch(() => {});
        setActiveContingency(null);
      } else {
        setActiveContingency(currentSess);
      }

      const syncContingency = () => setActiveContingency(getActiveContingencySessionLocal());

      const handleOnline = () => {
        setIsOnline(true);
        const sess = getActiveContingencySessionLocal();
        // Si la contingencia se abrió automáticamente por falta de red y NO se emitieron DTEs, cerrarla de inmediato
        if (sess && sess.tipoContingencia === 3 && (sess.dtes || []).length === 0) {
          closeContingencySessionLocal(sess.id).catch(() => {});
          setActiveContingency(null);
          toast({
            title: "Conexión Restablecida 🌐",
            description: "La red volvió a estar activa. El POS regresó automáticamente a modo En Línea.",
          });
        } else {
          toast({
            title: "Conexión Restablecida 🌐",
            description:
              sess && (sess.dtes || []).length > 0
                ? `Ya estás en línea. Tienes ${sess.dtes.length} DTE(s) emitidos en contingencia pendientes de transmitir en Contabilidad.`
                : "La red está activa. Sincronizando ventas pendientes...",
          });
        }
        triggerOfflineSync();
      };

      const handleOffline = () => {
        setIsOnline(false);
        // Abrir automáticamente sesión de contingencia MH (causa 3: sin internet) si no hay una activa
        if (!getActiveContingencySessionLocal()) {
          openContingencySession({
            tipoContingencia: 3,
            motivoContingencia: 'Falla en el suministro de servicio de Internet del emisor',
            nombreResponsable: user?.email || 'Operador POS',
          })
            .then(setActiveContingency)
            .catch(() => {});
        }
        toast({
          variant: "destructive",
          title: "Modo Contingencia MH Activado ⚠️",
          description: "Sin conexión a internet. Puedes facturar en Modelo Diferido y consultar existencias locales en 'Existencias (Offline)'.",
        });
      };

      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      window.addEventListener(CONTINGENCY_CHANGED_EVENT, syncContingency);

      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener(CONTINGENCY_CHANGED_EVENT, syncContingency);
      };
    }
  }, []);

  const triggerOfflineSync = async () => {
    if (isSyncingOffline) return;
    setIsSyncingOffline(true);
    try {
      const result = await syncOfflineSalesQueue();
      setOfflineQueue(getOfflineSalesQueue());
      if (result.synced > 0) {
        toast({
          title: "Sincronización Exitosa ✅",
          description: `Se sincronizaron ${result.synced} venta(s) guardadas en contingencia.`
        });
        await loadBillingData();
      }
      if (result.errors.length > 0) {
        toast({
          variant: "destructive",
          title: "Ventas pendientes de sync",
          description: `Quedan ${result.remaining} venta(s) por sincronizar.`
        });
      }
    } catch (e: any) {
      console.warn('Error durante sincronización offline:', e);
    } finally {
      setIsSyncingOffline(false);
    }
  };

  useEffect(() => {
    if (activeWarehouse) {
      loadBillingData();
    }
  }, [activeWarehouse]);

  const [salesAll, setSalesAll] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [journalPayments, setJournalPayments] = useState<any[]>([]);

  // Estados para nuevo abono (Soporte multi-factura profesional)
  const [selectedSaleForAbono, setSelectedSaleForAbono] = useState<any | null>(null);
  const [abonoCustomerFilter, setAbonoCustomerFilter] = useState<string>('');
  const [abonoAllocations, setAbonoAllocations] = useState<Record<string, string>>({});
  const [abonoAmount, setAbonoAmount] = useState<string>('');
  const [abonoPaymentMethod, setAbonoPaymentMethod] = useState<string>('Efectivo');
  const [abonoBankId, setAbonoBankId] = useState<string>('');
  const [abonoCardLast4, setAbonoCardLast4] = useState<string>('');
  const [abonoNotes, setAbonoNotes] = useState<string>('');
  const [isRegisteringAbono, setIsRegisteringAbono] = useState<boolean>(false);

  // Estados para ver detalle e imprimir PDF de venta (Historial)
  const [selectedSaleDetails, setSelectedSaleDetails] = useState<any | null>(null);
  const [isDetailsDialogOpen, setIsDetailsDialogOpen] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Estados para corrección de método de pago
  const [editingPaymentSale, setEditingPaymentSale] = useState<any | null>(null);
  const [isPaymentCorrectionOpen, setIsPaymentCorrectionOpen] = useState(false);
  const [newPaymentMethod, setNewPaymentMethod] = useState<string>('');

  // Shift Lock States
  const [isShiftOpen, setIsShiftOpen] = useState(false);
  const [shiftPassword, setShiftPassword] = useState('');
  const [shiftError, setShiftError] = useState('');

  // Close Shift States
  const [isCloseShiftOpen, setIsCloseShiftOpen] = useState(false);
  const [reportedCash, setReportedCash] = useState('');
  const [isDayClosingConfirmOpen, setIsDayClosingConfirmOpen] = useState(false);

  // Inicializar cajero saliente al abrir diálogo de cierre
  useEffect(() => {
    if (isDayClosingConfirmOpen) {
      if (user?.email && !isPlatformOwnerHiddenEmail(user.email)) {
        setOutgoingCashierEmail(user.email);
      } else if (appUsersList.length > 0) {
        setOutgoingCashierEmail(appUsersList[0].email);
      }
    }
  }, [isDayClosingConfirmOpen, user, appUsersList]);

  const handleOpenShift = async () => {
    setShiftError('');
    if (!shiftPassword || shiftPassword.trim().length < 4) {
      setShiftError('Ingresa tu PIN de seguridad (mínimo 4 caracteres).');
      return;
    }

    const pinRes = await verifySecurityPin(shiftPassword, user?.email || undefined);
    if (!pinRes.valid) {
      setShiftError(pinRes.error || 'PIN de seguridad inválido.');
      return;
    }

    const openedIso = new Date().toISOString();
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('pos_shift_opened_at', openedIso);
    }
    setIsShiftOpen(true);
    setShiftPassword('');
    toast({
      title: 'Turno Abierto 🔐',
      description: `Jornada iniciada por ${pinRes.authorizedByName || user?.email || 'Operador'}.`,
    });
  };

  const handleCloseShift = async () => {
    if (!reportedCash || isNaN(Number(reportedCash))) return;
    
    try {
      const expected = (cashConfig?.cashFloat || 0) + systemCashSales - totalExpenses; // Calculado de ventas - gastos
      const reported = parseFloat(reportedCash);
      const diff = reported - expected;
      const status = diff === 0 ? 'CERRADO' : 'DESCUADRE';

      const { data: { user } } = await supabase.auth.getUser();
      const realOpenedAt =
        (typeof window !== 'undefined' && sessionStorage.getItem('pos_shift_opened_at')) ||
        new Date().toISOString();

      await supabase.from('cierre_turnos_log').insert({
        user_id: user?.id,
        opened_at: realOpenedAt,
        closed_at: new Date().toISOString(),
        expected_cash: expected,
        reported_cash: reported,
        difference: diff,
        status: status
      });
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('pos_shift_opened_at');
      }

      toast({ 
        title: 'Turno Cerrado', 
        description: `Se reportó $${reported.toFixed(2)}. Diferencia: $${diff.toFixed(2)}`,
        variant: diff !== 0 ? 'destructive' : 'default'
      });
      
      setIsCloseShiftOpen(false);
      setIsShiftOpen(false);
      setReportedCash('');
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: 'Error al cerrar turno', description: err.message });
    }
  };

  const handleCorrectPaymentMethod = async () => {
    if (!editingPaymentSale || !newPaymentMethod || editingPaymentSale.paymentMethod === newPaymentMethod) return;

    const cleanReason = paymentCorrectionReason.trim();
    if (cleanReason.length < 8) {
      toast({
        variant: 'destructive',
        title: 'Justificación obligatoria',
        description: 'Escribe el motivo del cambio de método de pago (mínimo 8 caracteres) para la bitácora.',
      });
      return;
    }

    let authorizedBy = user?.email || 'Supervisor';
    if (!isUserAdmin) {
      const pinCheck = await verifySecurityPin(paymentCorrectionPin.trim(), undefined, { requireSupervisorOnly: true });
      if (!pinCheck.valid) {
        toast({
          variant: 'destructive',
          title: 'PIN de Encargado / Admin requerido',
          description: pinCheck.error || 'Un cajero no puede corregir métodos de pago sin autorización del encargado.',
        });
        return;
      }
      authorizedBy = pinCheck.authorizedByName || pinCheck.authorizedByEmail || 'Encargado / Admin (PIN)';
    }

    try {
      const accForMethod = (m: string) => {
        const lower = String(m || '').toLowerCase();
        if (lower.includes('cred')) return { code: '1103', name: 'Cuentas por Cobrar Clientes' };
        if (lower.includes('tarj') || lower.includes('transf')) return { code: '1102', name: 'Bancos e Instituciones Financieras' };
        return { code: '1101', name: 'Efectivo y Equivalentes de Efectivo' };
      };
      const nextAcc = accForMethod(newPaymentMethod);
      const adjAmt = Number(editingPaymentSale.total || 0);

      // 1. Reclasificación contable PRIMERO (si período contable está cerrado, aborta antes de mutar la venta)
      if (adjAmt > 0) {
        const reclassLines: any[] = [
          { account_code: nextAcc.code, account_name: nextAcc.name, debit: adjAmt, credit: 0 },
        ];
        if (editingPaymentSale.paymentMethod === 'Mixto' && editingPaymentSale.paymentDetails) {
          const pd = editingPaymentSale.paymentDetails;
          const mCash = Number(pd.cash || 0) + Number(pd.cheque || 0);
          const mBank = Number(pd.card || 0) + Number(pd.transfer || 0);
          const mCred = Number(pd.credit || 0);
          if (mCash > 0) reclassLines.push({ account_code: '1101', account_name: 'Efectivo y Equivalentes de Efectivo', debit: 0, credit: mCash });
          if (mBank > 0) reclassLines.push({ account_code: '1102', account_name: 'Bancos e Instituciones Financieras', debit: 0, credit: mBank });
          if (mCred > 0) reclassLines.push({ account_code: '1103', account_name: 'Cuentas por Cobrar Clientes', debit: 0, credit: mCred });
        } else {
          const prevAcc = accForMethod(editingPaymentSale.paymentMethod);
          reclassLines.push({ account_code: prevAcc.code, account_name: prevAcc.name, debit: 0, credit: adjAmt });
        }

        const jReclass = await postDoubleEntryJournal({
          description: `Reclasificación Método de Pago [${editingPaymentSale.correlative}] (${editingPaymentSale.paymentMethod} → ${newPaymentMethod}) · Motivo: ${cleanReason}`,
          type: 'Avanzado',
          amount: adjAmt,
          branchId: activeBranchId || null,
          lines: reclassLines,
        });
        if (!jReclass.success) {
          toast({
            variant: 'destructive',
            title: 'Cambio bloqueado por Contabilidad',
            description: jReclass.error?.message || 'El período contable está cerrado o la reclasificación no cuadra.',
          });
          return;
        }
      }

      // 2. Actualizar payment_method y sincronizar status (PENDIENTE para Crédito, ACTIVA para Contado)
      const nextStatus = newPaymentMethod === 'Credito' ? 'PENDIENTE' : 'ACTIVA';
      const { error: saleErr } = await supabase
        .from('sales')
        .update({ payment_method: newPaymentMethod, status: nextStatus })
        .eq('id', editingPaymentSale.id);
      
      if (saleErr) throw saleErr;

      await supabase.from('audit_logs').insert({
        user_id: user?.id,
        action: 'CORRECTION_PAYMENT_METHOD',
        entity_id: editingPaymentSale.id,
        old_value: { payment_method: editingPaymentSale.paymentMethod, status: editingPaymentSale.status },
        new_value: { payment_method: newPaymentMethod, status: nextStatus, reason: cleanReason, authorized_by: authorizedBy }
      });

      await logAuditEvent({
        module: 'FACTURACION',
        action: 'CORRECCION_METODO_PAGO',
        entity: editingPaymentSale.correlative || editingPaymentSale.id,
        summary: `Cambio de método de pago de ${editingPaymentSale.paymentMethod} a ${newPaymentMethod} ($${Number(editingPaymentSale.total || 0).toFixed(2)})`,
        userEmail: user?.email || 'Cajero',
        severity: 'WARNING',
        metadata: {
          reason: cleanReason,
          authorizedBy,
          previousMethod: editingPaymentSale.paymentMethod,
          newMethod: newPaymentMethod,
          total: editingPaymentSale.total,
        },
      });

      await logNexbotEvent(
        'billing', 
        'CORRECCION_PAGO', 
        { correlative: editingPaymentSale.correlative, old: editingPaymentSale.paymentMethod, new: newPaymentMethod, amount: editingPaymentSale.total, reason: cleanReason, authorizedBy }, 
        `Cambio de pago en ${editingPaymentSale.correlative} (${editingPaymentSale.paymentMethod} -> ${newPaymentMethod}). Motivo: ${cleanReason}. Autorizó: ${authorizedBy}.`
      );

      toast({ title: "Método de Pago Actualizado", description: "Cambio autorizado y registrado en la Bitácora de Gerencia." });
      await loadBillingData();
      setIsPaymentCorrectionOpen(false);
      setEditingPaymentSale(null);
      setPaymentCorrectionReason('');
      setPaymentCorrectionPin('');
    } catch (err: any) {
      console.error(err);
      toast({ variant: "destructive", title: "Error", description: err.message || "No se pudo actualizar el método de pago." });
    }
  };

  const handleInvalidateSale = async (sale: any) => {
    if (sale.status === 'CANCELADA') return;
    setInvalidatingSale(sale);
    setInvalidationReason('');
    setInvalidationPin('');
    setInvalidationType(2);
    setInvalidationReplacementUuid('');
    setInvalidationRestoreStock(true);
    const matchedCust = (customers || []).find(
      (c: any) =>
        (sale.customer_id && c.id === sale.customer_id) ||
        (c.name && sale.customer && String(c.name).trim().toLowerCase() === String(sale.customer).trim().toLowerCase())
    );
    const foundEmail = String(sale.customerEmail || sale.customer_email || matchedCust?.email || '').trim();
    const validEmail = foundEmail.includes('@') && !foundEmail.endsWith('.local') ? foundEmail : '';
    setInvalidationNotifyEmail(validEmail);
    setInvalidationNotifyCustomer(Boolean(validEmail));
  };

  const confirmInvalidateSaleWithAudit = async () => {
    if (!invalidatingSale) return;
    const cleanReason = invalidationReason.trim();
    if (cleanReason.length < 8) {
      toast({
        variant: 'destructive',
        title: 'Motivo obligatorio',
        description: 'Debes escribir una justificación clara (mínimo 8 caracteres) para invalidar este documento.',
      });
      return;
    }

    setIsInvalidatingSubmitting(true);
    try {
      let authorizedBy = user?.email || 'Encargado / Admin';
      if (!isUserAdmin) {
        const pinCheck = await verifySecurityPin(invalidationPin.trim(), undefined, { requireSupervisorOnly: true });
        if (!pinCheck.valid) {
          toast({
            variant: 'destructive',
            title: 'Permiso de Encargado requerido',
            description: pinCheck.error || 'Los cajeros no pueden invalidar documentos sin PIN de autorización de Encargado o Administrador.',
          });
          setIsInvalidatingSubmitting(false);
          return;
        }
        authorizedBy = pinCheck.authorizedByName || pinCheck.authorizedByEmail || 'Encargado / Admin (PIN)';
      }

      const tipoDte = String(invalidatingSale.docType || '').toUpperCase().includes('CCF') ? '03' : '01';
      const deadlineCheck = checkDteInvalidationDeadline(
        tipoDte,
        invalidatingSale.timestamp || invalidatingSale.created_at || new Date().toISOString()
      );
      if (!deadlineCheck.allowed) {
        toast({
          variant: 'destructive',
          title: 'Plazo legal MH vencido',
          description: `${deadlineCheck.ruleLabel} (límite: ${deadlineCheck.deadlineDate}). Emite una Nota de Crédito (DTE-05) en Ajustes y Devoluciones.`,
        });
        setIsInvalidatingSubmitting(false);
        return;
      }

      const saleTotal = Number(invalidatingSale.total || 0);
      const saleRete1 = Number(invalidatingSale.paymentDetails?.ivaRetention1 || 0);
      const grossSaleTotal = Number((invalidatingSale.paymentDetails?.grossTotal || (saleTotal + saleRete1)).toFixed(2));
      const saleNet = Number((grossSaleTotal / 1.13).toFixed(2));
      const saleIva = Number((grossSaleTotal - saleNet).toFixed(2));

      // 1. Reversión Contable PRIMERO (si el período contable está cerrado, aborta antes de cancelar la venta)
      let accountingReversed = false;
      const revLines: any[] = [
        { account_code: '4101', account_name: 'Ventas de Mercadería Gravadas', debit: saleNet, credit: 0 },
        { account_code: '2102', account_name: 'IVA Débito Fiscal (13%)', debit: saleIva, credit: 0 },
      ];
      if (saleRete1 > 0) {
        revLines.push({
          account_code: '1106',
          account_name: 'IVA Retenido 1% por Cobrar (Gran Contribuyente)',
          debit: 0,
          credit: saleRete1,
        });
      }
      if (invalidatingSale.paymentMethod === 'Mixto' && invalidatingSale.paymentDetails) {
        const pd = invalidatingSale.paymentDetails;
        const mCash = Number(pd.cash || 0) + Number(pd.cheque || 0);
        const mBank = Number(pd.card || 0) + Number(pd.transfer || 0);
        const mCred = Number(pd.credit || 0);
        if (mCash > 0) revLines.push({ account_code: '1101', account_name: 'Efectivo y Equivalentes de Efectivo', debit: 0, credit: mCash });
        if (mBank > 0) revLines.push({ account_code: '1102', account_name: 'Bancos e Instituciones Financieras', debit: 0, credit: mBank });
        if (mCred > 0) revLines.push({ account_code: '1103', account_name: 'Cuentas por Cobrar Clientes', debit: 0, credit: mCred });
      } else {
        const pmLower = String(invalidatingSale.paymentMethod || '').toLowerCase();
        const creditAccountCode = pmLower.includes('cred')
          ? '1103'
          : pmLower.includes('tarj') || pmLower.includes('trans')
          ? '1102'
          : '1101';
        const creditAccountName =
          creditAccountCode === '1103'
            ? 'Cuentas por Cobrar Clientes'
            : creditAccountCode === '1102'
            ? 'Bancos e Instituciones Financieras'
            : 'Efectivo y Equivalentes de Efectivo';
        revLines.push({ account_code: creditAccountCode, account_name: creditAccountName, debit: 0, credit: saleTotal });
      }

      // Cargar ítems una vez para revertir COGS + stock con costo real
      const { data: sItems } = await supabase
        .from('sales_items')
        .select('sku, quantity, price')
        .eq('sale_id', invalidatingSale.id);

      const catCostMap = new Map<string, { cost: number; isService: boolean }>();
      (masterCatalog || []).forEach((p: any) => {
        if (p?.sku) {
          catCostMap.set(String(p.sku).trim().toUpperCase(), {
            cost: Number(p.cost || 0),
            isService: Boolean(p.is_service),
          });
        }
      });

      let revCogs = 0;
      if (invalidationRestoreStock && Array.isArray(sItems)) {
        for (const it of sItems) {
          const info = catCostMap.get(String(it.sku || '').trim().toUpperCase());
          if (info && !info.isService && info.cost > 0) {
            revCogs += info.cost * Number(it.quantity || 0);
          }
        }
        revCogs = Number(revCogs.toFixed(2));
        if (revCogs > 0) {
          revLines.push({ account_code: '1105', account_name: 'Inventarios de Mercadería', debit: revCogs, credit: 0 });
          revLines.push({ account_code: '5101', account_name: 'Costo de Mercadería Vendida', debit: 0, credit: revCogs });
        }
      }

      const revRes = await postDoubleEntryJournal({
        description: `Reversión por Invalidación DTE [${invalidatingSale.correlative}] · ${invalidatingSale.customer || 'Consumidor Final'} (${cleanReason})`,
        amount: grossSaleTotal,
        type: 'Avanzado',
        branchId: activeBranchId || null,
        lines: revLines,
      });

      if (!revRes.success) {
        toast({
          variant: 'destructive',
          title: 'Invalidación bloqueada por Contabilidad',
          description: revRes.error?.message || 'No se pudo generar la contrapartida contable (período cerrado o descuadre). La factura NO fue modificada.',
        });
        setIsInvalidatingSubmitting(false);
        return;
      }
      accountingReversed = true;

      // 2. Marcar venta como CANCELADA en Supabase
      const { error } = await supabase
        .from('sales')
        .update({ status: 'CANCELADA' })
        .eq('id', invalidatingSale.id);

      if (error) throw error;

      // 3. Buscar transmisión DTE original y perfil de empresa para armar Evento Oficial MH v2
      const [allTxs, compCfgRes, mhCfg] = await Promise.all([
        loadDteTransmissions().catch(() => []),
        supabase.from('system_config').select('value').eq('key', 'company_profile').maybeSingle(),
        loadHaciendaSandboxConfig().catch(() => ({ ambiente: '00' as const })),
      ]);

      const matchedTx = allTxs.find(
        (t) =>
          (t.saleId && t.saleId === invalidatingSale.id) ||
          (t.correlative && t.correlative === invalidatingSale.correlative)
      );

      // 4. Reingreso de Mercadería a Bodega Activa + Kárdex con costo real (omitiendo servicios)
      let stockRestored = false;
      if (invalidationRestoreStock && warehouses.length > 0) {
        try {
          const targetWh = activeWarehouse || warehouses[0];
          if (Array.isArray(sItems) && sItems.length > 0 && targetWh?.id) {
            for (const it of sItems) {
              const qty = Number(it.quantity || 0);
              const skuUp = String(it.sku || '').trim().toUpperCase();
              const info = catCostMap.get(skuUp);
              if (!it.sku || qty <= 0 || skuUp === 'PROMO-BONIF' || info?.isService) continue;
              const { data: stRow } = await supabase
                .from('inventory_stock')
                .select('quantity')
                .eq('sku', it.sku)
                .eq('warehouse_id', targetWh.id)
                .maybeSingle();
              const nextQty = Number(((parseFloat(stRow?.quantity) || 0) + qty).toFixed(4));
              await supabase
                .from('inventory_stock')
                .upsert(
                  { sku: it.sku, warehouse_id: targetWh.id, quantity: nextQty },
                  { onConflict: 'sku,warehouse_id' }
                );
              await supabase.from('kardex').insert({
                sku: it.sku,
                movement_type: 'INVALIDACION_DTE',
                location: targetWh.name || 'Bodega',
                document_ref: `INV-${invalidatingSale.correlative}`,
                qty_in: qty,
                qty_out: 0,
                balance: nextQty,
                unit_cost: Number(info?.cost || 0),
              });
            }
            stockRestored = true;
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new Event('nexway:inventory-updated'));
            }
          }
        } catch (stErr) {
          console.warn('No se pudo reingresar stock por invalidación:', stErr);
        }
      }

      // 5. Construir y Transmitir Evento Oficial de Invalidación v2 a MH (/fesv/anulardte)
      const invEventJson = buildOfficialInvalidationEventJson({
        ambiente: mhCfg.ambiente === '01' ? '01' : '00',
        company: compCfgRes?.data?.value || null,
        originalDte: {
          tipoDte,
          codigoGeneracion:
            matchedTx?.codigoGeneracion ||
            invalidatingSale.codigo_generacion ||
            `00000000-0000-4000-A000-${String(invalidatingSale.id || '').replace(/[^A-Fa-f0-9]/g, '').padStart(12, '0').slice(-12)}`.toUpperCase(),
          selloRecibido: matchedTx?.selloRecibido || null,
          numeroControl:
            matchedTx?.numeroControl ||
            `DTE-${tipoDte}-M001P001-${String(invalidatingSale.correlative || '000001').replace(/\D/g, '').padStart(15, '0').slice(-15)}`,
          fecEmi: String(invalidatingSale.timestamp || invalidatingSale.created_at || new Date().toISOString()).slice(0, 10),
          montoIva: saleIva,
          codigoGeneracionR: invalidationReplacementUuid.trim() || null,
          customerName: invalidatingSale.customer || 'Consumidor Final',
          customerDocType: tipoDte === '03' ? '36' : '13',
          customerDocNum: invalidatingSale.nit || invalidatingSale.nrc || '000000000',
          customerEmail: invalidatingSale.customerEmail || 'cliente@correo.sv',
        },
        motivo: {
          tipoAnulacion: invalidationType,
          motivoAnulacion: cleanReason,
          nombreResponsable: authorizedBy,
          tipDocResponsable: '13',
          numDocResponsable: '000000000',
          nombreSolicita: invalidatingSale.customer || 'Cliente',
          tipDocSolicita: tipoDte === '03' ? '36' : '13',
          numDocSolicita: invalidatingSale.nit || '000000000',
        },
      });

      const mhInvRes = await transmitInvalidationEventToMh({
        eventJson: invEventJson,
        originalCorrelative: invalidatingSale.correlative || String(invalidatingSale.id).slice(0, 8),
        total: saleTotal,
        accountingReversed,
        stockRestored,
        authorizedBy,
        createdBy: user?.email || 'Cajero',
      });

      await logAuditEvent({
        module: 'FACTURACION',
        action: 'VENTA_INVALIDADA',
        entity: invalidatingSale.correlative || String(invalidatingSale.id).slice(0, 8),
        summary: `Invalidación MH (Tipo ${invalidationType}) de ${invalidatingSale.docType || 'DTE'} ${invalidatingSale.correlative} · Sello MH: ${mhInvRes.record.selloRecibido || 'PEND'} · Contab: ${accountingReversed ? 'Reversada' : 'Manual'} · Stock: ${stockRestored ? 'Reingresado' : 'Sin cambio'}`,
        userEmail: user?.email || 'Cajero',
        severity: 'CRITICAL',
        metadata: {
          reason: cleanReason,
          tipoAnulacion: invalidationType,
          replacementUuid: invalidationReplacementUuid.trim() || null,
          selloInvalidacionMH: mhInvRes.record.selloRecibido,
          accountingReversed,
          stockRestored,
          authorizedBy,
          customer: invalidatingSale.customer,
          total: invalidatingSale.total,
          paymentMethod: invalidatingSale.paymentMethod,
        },
      });

      let mailNotice = '';
      const targetEmail = invalidationNotifyEmail.trim();
      if (invalidationNotifyCustomer && targetEmail.includes('@')) {
        try {
          const typeLabel =
            MH_INVALIDATION_TYPES.find((o) => o.code === invalidationType)?.label ||
            `Tipo ${invalidationType}`;
          const saleItemsForMail = Array.isArray(invalidatingSale.items)
            ? invalidatingSale.items.map((it: any) => ({
                sku: it.sku || '',
                name: it.name || it.description || it.sku || 'Producto',
                quantity: Number(it.quantity || it.qty || 1),
                price: Number(it.price || 0),
              }))
            : [];
          const mailRes = await sendDocumentEmailClient({
            to: targetEmail,
            docCategory: 'DTE_VENTA',
            docType: 'INVALIDACION',
            docTypeLabel: 'Evento de Invalidación de DTE (MH v2.0)',
            correlative: invalidatingSale.correlative || String(invalidatingSale.id).slice(0, 8),
            numeroControl: invEventJson?.documento?.numeroControl || undefined,
            codigoGeneracion: invEventJson?.documento?.codigoGeneracion || undefined,
            selloRecepcion: mhInvRes.record.selloRecibido || undefined,
            customerName: invalidatingSale.customer || 'Consumidor Final',
            customerNit: invalidatingSale.nit || undefined,
            customerNrc: invalidatingSale.nrc || undefined,
            total: saleTotal,
            invalidationReason: `${typeLabel} — ${cleanReason}`,
            customNote: `${typeLabel}: ${cleanReason}`,
            items: saleItemsForMail,
            officialDteJson: {
              ...invEventJson,
              selloRecepcionMH: mhInvRes.record.selloRecibido || undefined,
            },
          });
          if (mailRes.ok && !mailRes.skipped) {
            mailNotice = ` · Aviso enviado a ${targetEmail}`;
          }
        } catch (mailErr) {
          console.warn('Advertencia enviando correo de invalidación DTE:', mailErr);
        }
      }

      toast({
        title: mhInvRes.ok ? 'DTE Invalidado ante MH ✓' : 'Venta Cancelada (Revisar Evento MH)',
        description: `${mhInvRes.message}${accountingReversed ? ' · Partida contable reversada' : ''}${stockRestored ? ' · Stock reingresado' : ''}${mailNotice}.`,
      });
      setInvalidatingSale(null);
      setInvalidationReason('');
      setInvalidationPin('');
      setInvalidationReplacementUuid('');
      setInvalidationNotifyEmail('');
      await loadBillingData();
    } catch (err: any) {
      console.error('Error al invalidar:', err);
      toast({
        variant: 'destructive',
        title: 'Error al invalidar',
        description: err.message || 'No se pudo invalidar la venta.',
      });
    } finally {
      setIsInvalidatingSubmitting(false);
    }
  };

  const handleFetchSaleDetails = async (sale: any) => {
    setLoadingDetails(true);
    setIsDetailsDialogOpen(true);
    try {
      const { data: itemsData, error } = await supabase
        .from('sales_items')
        .select('*')
        .eq('sale_id', sale.id);

      if (error) throw error;

      const items = itemsData || [];
      const catalogLookup = await resolveCatalogItemNames(
        items,
        masterCatalog.length > 0 ? masterCatalog : inventory
      );

      const mappedItems = items.map((item: any, idx: number) => {
        const skuKey = String(item.sku || '').trim().toUpperCase();
        const resolvedName =
          catalogLookup.get(skuKey) ||
          item.product_name ||
          item.description ||
          (item.name && item.name !== 'Producto General' ? item.name : '') ||
          item.sku ||
          'Ítem sin descripción';
        return {
          ...item,
          id: item.id || item.sku || `item-${idx}`,
          name: resolvedName
        };
      });

      const matchedCust =
        (sale.customerId ? customers?.find((c: any) => c.id === sale.customerId) : null) ||
        customers?.find((c: any) => c.name?.toLowerCase() === (sale.customer || sale.customerName || '').toLowerCase());

      setSelectedSaleDetails({
        ...sale,
        customer:
          (sale.customer && sale.customer !== 'Consumidor Final' ? sale.customer : '') ||
          matchedCust?.name ||
          sale.customer ||
          'Consumidor Final',
        customerEmail: sanitizeVisibleEmail(sale.customerEmail || matchedCust?.email),
        customerNit: matchedCust?.nit || sale.customerNit || sale.nit,
        customerNrc: matchedCust?.nrc || sale.customerNrc || sale.nrc,
        customerGiro: matchedCust?.giro || sale.customerGiro,
        customerAddress: matchedCust?.address || sale.customerAddress,
        customerPhone: matchedCust?.phone || sale.customerPhone,
        total: parseFloat(sale.total) || 0,
        items: mappedItems
      });
    } catch (err: any) {
      console.error(err);
      toast({ 
        variant: "destructive", 
        title: "Error al cargar detalles", 
        description: err.message || "No se pudo obtener el detalle de los productos vendidos." 
      });
      setIsDetailsDialogOpen(false);
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleOpenEmailSimulatorForSale = async (sale: any) => {
    if (!sale) return;
    try {
      const activeCatalog = masterCatalog.length > 0 ? masterCatalog : inventory;
      let saleItems = Array.isArray(sale.items) ? sale.items : [];
      if (saleItems.length === 0 && sale.id) {
        try {
          const { data: itemsData } = await supabase
            .from('sales_items')
            .select('*')
            .eq('sale_id', sale.id);
          const rawItems = itemsData || [];
          const catalogLookup = await resolveCatalogItemNames(rawItems, activeCatalog).catch(() => new Map<string, string>());
          saleItems = rawItems.map((item: any) => {
            const skuKey = String(item.sku || '').trim().toUpperCase();
            const resolvedName =
              catalogLookup.get(skuKey) ||
              item.product_name ||
              item.description ||
              (item.name && item.name !== 'Producto Facturado' && item.name !== 'Producto General' ? item.name : '') ||
              item.sku ||
              'Ítem facturado';
            return {
              sku: item.sku || 'ITEM',
              name: resolvedName,
              quantity: Number(item.quantity) || 1,
              price: parseFloat(item.price) || 0
            };
          });
        } catch (itemsErr) {
          console.warn('No se pudieron cargar líneas de sales_items para correo DTE:', itemsErr);
          saleItems = [];
        }
      } else if (saleItems.length > 0) {
        const catalogLookup = await resolveCatalogItemNames(saleItems, activeCatalog).catch(() => new Map<string, string>());
        saleItems = saleItems.map((item: any) => {
          const skuKey = String(item.sku || '').trim().toUpperCase();
          return {
            ...item,
            name:
              catalogLookup.get(skuKey) ||
              item.product_name ||
              item.description ||
              (item.name && item.name !== 'Producto Facturado' && item.name !== 'Producto General' ? item.name : '') ||
              item.sku ||
              'Ítem facturado',
          };
        });
      }
      if (saleItems.length === 0) {
        saleItems = [{ sku: sale.correlative || 'DOC', name: `Detalle de ${sale.docType === 'CCF' ? 'Crédito Fiscal' : 'Factura'} ${sale.correlative || ''}`.trim(), quantity: 1, price: parseFloat(sale.total) || 0 }];
      }

      const matchedCustomer =
        (sale.customerId ? customers?.find((c: any) => c.id === sale.customerId) : null) ||
        customers?.find((c: any) => c.name?.toLowerCase() === (sale.customer || sale.customerName || '').toLowerCase());

      setEmailSimSaleData({
        correlative: sale.correlative || 'DTE-01-0001',
        docType: sale.docType || 'CF',
        customerName:
          (sale.customer && sale.customer !== 'Consumidor Final' ? sale.customer : '') ||
          matchedCustomer?.name ||
          sale.customerName ||
          'Consumidor Final',
        customerEmail: sanitizeVisibleEmail(sale.customerEmail || matchedCustomer?.email),
        customerNit: matchedCustomer?.nit || sale.nit,
        customerNrc: matchedCustomer?.nrc || sale.nrc,
        total: parseFloat(sale.total) || 0,
        paymentMethod: sale.paymentMethod || 'Efectivo',
        timestamp: sale.timestamp || new Date().toISOString(),
        items: saleItems
      });
      setIsEmailSimOpen(true);
    } catch (e: any) {
      console.error('Error preparando correo DTE:', e);
      toast({
        variant: 'destructive',
        title: 'No se pudo abrir el envío DTE',
        description: e?.message || 'Ocurrió un error preparando el documento para correo.',
      });
    }
  };

  const handleDuplicateSale = async (sale: any) => {
    try {
      setLoadingDetails(true);
      const { data: itemsData, error } = await supabase
        .from('sales_items')
        .select('*')
        .eq('sale_id', sale.id);

      if (error) throw error;
      if (!itemsData || itemsData.length === 0) {
        toast({ variant: 'destructive', title: 'Sin ítems', description: 'Esta venta no contiene productos detallados.' });
        return;
      }

      const catalogLookup = await resolveCatalogItemNames(
        itemsData,
        masterCatalog.length > 0 ? masterCatalog : inventory
      );
      const newCart = itemsData.map((it: any, idx: number) => {
        const skuKey = String(it.sku || '').trim().toUpperCase();
        return {
          id: it.id || it.sku || `dup-${Date.now()}-${idx}`,
          sku: it.sku || 'S/N',
          name: catalogLookup.get(skuKey) || it.product_name || it.name || it.sku || 'Producto',
          price: parseFloat(it.price) || 0,
          quantity: parseFloat(it.quantity) || 1,
          taxType: it.taxType || 'gravado'
        };
      });

      setCart(newCart);
      setActiveTab('facturacion');
      toast({
        title: "Venta Duplicada en Carrito 📋",
        description: `Se cargaron ${newCart.length} productos listos para una nueva emisión.`
      });
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: 'Error al duplicar venta', description: err.message });
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleCorrectAndReissueSale = async (sale: any) => {
    try {
      setLoadingDetails(true);
      const { data: itemsData, error } = await supabase
        .from('sales_items')
        .select('*')
        .eq('sale_id', sale.id);

      if (error) throw error;
      if (!itemsData || itemsData.length === 0) {
        toast({ variant: 'destructive', title: 'Sin ítems', description: 'Esta venta no contiene productos detallados.' });
        return;
      }

      const catalogLookup = await resolveCatalogItemNames(
        itemsData,
        masterCatalog.length > 0 ? masterCatalog : inventory
      );
      const newCart = itemsData.map((it: any, idx: number) => {
        const skuKey = String(it.sku || '').trim().toUpperCase();
        return {
          id: it.id || it.sku || `reissue-${Date.now()}-${idx}`,
          sku: it.sku || 'S/N',
          name: catalogLookup.get(skuKey) || it.product_name || it.name || it.sku || 'Producto',
          price: parseFloat(it.price) || 0,
          quantity: parseFloat(it.quantity) || 1,
          taxType: it.taxType || 'gravado'
        };
      });

      setCart(newCart);
      if (sale.docType) setDocType(sale.docType);
      setActiveTab('facturacion');
      toast({
        title: "Modo Corrección / Re-emisión ⚡",
        description: `Productos del DTE ${sale.docNumber || (sale.id && sale.id.slice(0, 8))} cargados. Ajuste los datos y emita el nuevo comprobante.`
      });
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: 'Error al re-emitir venta', description: err.message });
    } finally {
      setLoadingDetails(false);
    }
  };


  // Función para cargar todos los datos requeridos en paralelo (rápida inicialización POS)
  const loadBillingData = async () => {
    try {
      setLoadingData(true);

      let whQuery = supabase.from('warehouses').select('*');
      if (activeBranchId) {
        whQuery = whQuery.eq('branch_id', activeBranchId);
      }

      let salesQuery = supabase.from('sales').select('*');
      const enforcedBranchId = !canSeeAllBranches && userAssignedBranchId ? userAssignedBranchId : activeBranchId;
      if (enforcedBranchId) {
        if (!canSeeAllBranches) {
          // Aislamiento estricto por sucursal: usuarios no encargados/admin nunca ven ventas de otra sucursal ni sin sucursal
          salesQuery = salesQuery.eq('branch_id', enforcedBranchId);
        } else {
          salesQuery = salesQuery.or(`branch_id.eq.${enforcedBranchId},branch_id.is.null`);
        }
      }

      const [
        custRes,
        custMetaRes,
        whRes,
        salesRes,
        pendingCreditSalesRes,
        closingsRes,
        journalRes,
        cxcRegRes,
        cashConfRes,
        initInvRes,
        banksRes,
        payMetaRes
      ] = await Promise.all([
        fetchAllSupabaseRows<any>('customers', '*', { orderBy: 'name' }).then((data) => ({ data })),
        supabase.from('system_config').select('value').eq('key', 'customers_extended_metadata').maybeSingle(),
        whQuery.order('name'),
        salesQuery.order('created_at', { ascending: false }).limit(1500),
        (enforcedBranchId
          ? (!canSeeAllBranches
              ? supabase.from('sales').select('*').eq('status', 'PENDIENTE').eq('branch_id', enforcedBranchId)
              : supabase.from('sales').select('*').eq('status', 'PENDIENTE').or(`branch_id.eq.${enforcedBranchId},branch_id.is.null`))
          : supabase.from('sales').select('*').eq('status', 'PENDIENTE')
        ).order('created_at', { ascending: false }).limit(1000),
        supabase.from('daily_closings').select('*').order('date', { ascending: false }).limit(120),
        supabase
          .from('journal')
          .select('*')
          .or('type.eq.Ingreso,description.ilike.%Abono a Crédito%,description.ilike.%Abono a Credito%')
          .order('created_at', { ascending: false })
          .limit(1000),
        supabase.from('system_config').select('value').eq('key', 'cxc_payments_registry').maybeSingle(),
        supabase.from('system_config').select('value').eq('key', 'cash_config').maybeSingle(),
        fetchAllSupabaseRows<any>('inventory', '*', { orderBy: 'sku' }).then((data) => ({ data })),
        supabase.from('system_config').select('value').eq('key', 'bank_accounts_registry').maybeSingle(),
        supabase.from('system_config').select('value').eq('key', 'sales_payment_metadata').maybeSingle()
      ]);

      // Cargar bancos designados (Finanzas / Gerencia)
      let resolvedBanks: Array<{ id: string; bank_name: string; account_number?: string; account_type?: string }> = [];
      if (Array.isArray(banksRes?.data?.value) && banksRes.data.value.length > 0) {
        resolvedBanks = banksRes.data.value;
      } else if (typeof window !== 'undefined') {
        try {
          const localBanks = localStorage.getItem('nexway_bank_accounts');
          if (localBanks) resolvedBanks = JSON.parse(localBanks);
        } catch {}
      }
      if (resolvedBanks.length === 0) {
        resolvedBanks = [
          { id: 'acc_agricola', bank_name: 'Banco Agrícola', account_number: 'Cuenta Principal', account_type: 'Corriente' },
          { id: 'acc_cuscatlan', bank_name: 'Banco Cuscatlán', account_number: 'Cuenta Operativa', account_type: 'Corriente' },
          { id: 'acc_bac', bank_name: 'BAC Credomatic', account_number: 'Cuenta Transferencias', account_type: 'Corriente' },
          { id: 'acc_davivienda', bank_name: 'Davivienda', account_number: 'Cuenta Transferencias', account_type: 'Corriente' },
        ];
      }
      setBankAccounts(resolvedBanks);
      setSelectedTransferBankId(prev => prev || resolvedBanks[0]?.id || '');

      // Cargar metadatos espejo de pagos (últimos 4 dígitos tarjeta / banco transferencia)
      let localPayMeta: Record<string, any> = {};
      if (typeof window !== 'undefined') {
        try {
          const rawPm = localStorage.getItem('nexway_sales_payment_metadata');
          if (rawPm) localPayMeta = JSON.parse(rawPm);
        } catch {}
      }
      const remotePayMeta: Record<string, any> =
        payMetaRes?.data?.value && typeof payMetaRes.data.value === 'object' ? payMetaRes.data.value : {};
      const combinedPayMeta = { ...localPayMeta, ...remotePayMeta };
      setSalesPaymentMeta(combinedPayMeta);

      // Sincronizar configuración de impresora predeterminada desde Gerencia
      loadDefaultPrinterSettings().catch(() => {});

      let localCustMeta: Record<string, any> = {};
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem('nexway_customers_extended_meta');
          if (raw) localCustMeta = JSON.parse(raw);
        } catch {
          // ignore
        }
      }
      const remoteCustMeta: Record<string, any> =
        custMetaRes.data?.value && typeof custMetaRes.data.value === 'object' ? custMetaRes.data.value : {};
      const combinedCustMeta = { ...localCustMeta, ...remoteCustMeta };

      const enrichedCustomers = (custRes.data || []).map((c: any) => ({
        ...c,
        ...(combinedCustMeta[c.id] || {})
      }));
      setCustomers(enrichedCustomers);

      const whData = whRes.data || [];
      setWarehouses(whData);

      const salesMapById = new Map<string, any>();
      [...(salesRes.data || []), ...(pendingCreditSalesRes.data || [])].forEach((s: any) => {
        if (s?.id && !salesMapById.has(s.id)) salesMapById.set(s.id, s);
      });
      const salesData = Array.from(salesMapById.values()).sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      );
      if (salesData.length > 0 && typeof window !== 'undefined') {
        try {
          const hasPayDetailsCol = Object.prototype.hasOwnProperty.call(salesData[0], 'payment_details');
          window.sessionStorage.setItem('nexway_sales_has_payment_details_v1', hasPayDetailsCol ? '1' : '0');
        } catch {}
      }
      const customerById = new Map<string, any>();
      enrichedCustomers.forEach((c: any) => {
        if (c?.id) customerById.set(c.id, c);
      });
      const mappedSalesAll = salesData.map(s => {
        const matchedCust = s.customer_id ? customerById.get(s.customer_id) : null;
        return {
          id: s.id,
          correlative: s.correlative,
          docType: s.doc_type,
          customerId: s.customer_id,
          branchId: s.branch_id || null,
          total: parseFloat(s.total) || 0,
          status: s.status,
          timestamp: s.created_at,
          paymentMethod: s.payment_method || 'Efectivo',
          paymentDetails: s.payment_details || combinedPayMeta[s.correlative] || null,
          customer: s.customer_name || matchedCust?.name || 'Consumidor Final',
          nit: s.customer_nit || matchedCust?.nit || '',
          nrc: s.customer_nrc || matchedCust?.nrc || '',
          customerEmail: s.customer_email || matchedCust?.email || '',
          codigoGeneracion: s.codigo_generacion || null,
        };
      });
      setSalesAll(mappedSalesAll);

      const allClosings = closingsRes.data || [];
      const branchFilteredClosings = enforcedBranchId
        ? allClosings.filter((c: any) => {
            const cBranch = c.branch_id || c.details?.branch_id || null;
            return !cBranch || cBranch === enforcedBranchId;
          })
        : allClosings;
      setPastDailyClosings(branchFilteredClosings);
      if (branchFilteredClosings.length > 0) {
        setLastClosingTimestamp(branchFilteredClosings[0].created_at || branchFilteredClosings[0].date);
        setLastClosingDateStr(branchFilteredClosings[0].date || null);
      } else {
        setLastClosingTimestamp(null);
        setLastClosingDateStr(null);
      }

      // Unificar abonos de `journal` (Ingreso + Avanzado) + `cxc_payments_registry` (Finanzas y Notas de Crédito) sin duplicados
      const saleCorrelativeById = new Map<string, string>();
      mappedSalesAll.forEach((s) => {
        if (s.id && s.correlative) saleCorrelativeById.set(s.id, s.correlative);
      });
      const journalRows: any[] = journalRes.data || [];
      const seenPayKeys = new Set<string>();
      const unifiedPayments: any[] = [];
      for (const j of journalRows) {
        const d = String(j.description || '');
        const matchCorr = d.match(/\[([^\]]+)\]/);
        const corr = matchCorr ? matchCorr[1] : '';
        const amt = Number(parseFloat(j.amount) || 0).toFixed(2);
        const dayKey = String(j.created_at || '').slice(0, 10);
        const sig = `${corr}|${amt}|${dayKey}`;
        if (corr) seenPayKeys.add(sig);
        unifiedPayments.push(j);
      }
      const cxcRegistryArr: any[] = Array.isArray(cxcRegRes?.data?.value) ? cxcRegRes.data.value : [];
      for (const p of cxcRegistryArr) {
        const corr = p.correlative || (p.sale_id ? saleCorrelativeById.get(p.sale_id) : '') || '';
        if (!corr) continue;
        const amt = Number(parseFloat(p.amount) || 0).toFixed(2);
        const dayKey = String(p.created_at || '').slice(0, 10);
        const sig = `${corr}|${amt}|${dayKey}`;
        if (seenPayKeys.has(sig)) continue;
        seenPayKeys.add(sig);
        unifiedPayments.push({
          id: p.id || `cxc-${corr}-${amt}-${dayKey}`,
          description: `Abono a Crédito [${corr}] | Pago: ${p.method || 'Finanzas/CXC'}${p.reference ? ` | Ref: ${p.reference}` : ''}`,
          amount: parseFloat(p.amount) || 0,
          type: 'Ingreso',
          created_at: p.created_at || new Date().toISOString(),
          method: p.method || '',
          source: 'cxc_payments_registry',
        });
      }
      setJournalPayments(unifiedPayments);

      if (cashConfRes.data?.value) {
        setCashConfig(cashConfRes.data.value);
      }

      const initInvData = initInvRes.data || [];
      if (initInvData.length > 0) {
        const initStData = await fetchAllSupabaseRows<any>(
          'inventory_stock',
          'sku, warehouse_id, quantity'
        );

        const whMap: Record<string, string> = {};
        whData.forEach((w: any) => { whMap[w.id] = w.name; });

        const stockBySkuMap = new Map<string, Array<{ warehouse_id: string; quantity: any }>>();
        (initStData || []).forEach((s: any) => {
          const list = stockBySkuMap.get(s.sku) || [];
          list.push(s);
          stockBySkuMap.set(s.sku, list);
        });

        const mappedInit = initInvData.map(item => {
          const itemStocks = stockBySkuMap.get(item.sku) || [];
          const bodegasMap: Record<string, number> = {};
          itemStocks.forEach(s => {
            const whName = whMap[s.warehouse_id];
            if (whName) bodegasMap[whName] = parseFloat(s.quantity) || 0;
          });
          const restrictedWhObj = restrictedWarehouseId
            ? whData.find((w: any) => w.id === restrictedWarehouseId)
            : null;
          const stationWhName = restrictedWhObj?.name || activeWarehouse?.name || null;
          const visibleBodegasMap = restrictedWhObj && stationWhName
            ? { [stationWhName]: bodegasMap[stationWhName] || 0 }
            : bodegasMap;
          const filteredQty = stationWhName ? (bodegasMap[stationWhName] || 0) : Object.values(bodegasMap).reduce((sum, val) => sum + val, 0);

          return {
            id: item.sku,
            sku: item.sku,
            name: item.name,
            category: item.category || 'General',
            brand: item.brand || '',
            location: item.location || '',
            unit: item.unit || 'Unidad',
            min_stock: Number(item.min_stock || 0),
            cost: parseFloat(item.cost) || 0,
            price: parseFloat(item.price) || 0,
            is_service: Boolean(item.is_service),
            quantity: filteredQty,
            bodegas: visibleBodegasMap
          };
        });
        setMasterCatalog(mappedInit);
        setInventory([]);
        try {
          const sMap: Record<string, number> = {};
          mappedInit.forEach(p => { sMap[p.sku] = p.quantity; });
          cacheOfflineCatalog(mappedInit, sMap, whData);
        } catch {}
      }

    } catch (e: any) {
      console.error('Error al cargar datos en facturación:', e);
      // Fallback a catálogo local offline si falla la conexión
      const offlineCat = getOfflineCatalog();
      if (offlineCat.products.length > 0) {
        setMasterCatalog(offlineCat.products);
        setInventory([]);
        if (offlineCat.warehouses.length > 0) {
          setWarehouses(prev => (prev.length > 0 ? prev : offlineCat.warehouses));
        }
        const snapHour = offlineCat.timestamp
          ? new Date(offlineCat.timestamp).toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })
          : '';
        toast({
          title: 'Catálogo Offline Activo ⚡',
          description: `Cargados ${offlineCat.products.length} productos desde copia local${snapHour ? ` (${snapHour})` : ''}.`,
        });
      }
    } finally {
      setLoadingData(false);
    }
  };

  const filterLocalCatalogInstant = (rawQuery: string) => {
    const term = rawQuery.trim();
    if (!term) return [];
    const source = masterCatalog.length > 0 ? masterCatalog : getOfflineCatalog().products;
    if (!source || source.length === 0) return [];
    const stationWhName = activeWarehouse?.name || null;
    const normalized = source.map((p: any) => {
      const bodegasObj = p.bodegas && typeof p.bodegas === 'object' ? p.bodegas : {};
      const hasBodegaMap = Object.keys(bodegasObj).length > 0;
      const qty = stationWhName
        ? (bodegasObj[stationWhName] !== undefined ? Number(bodegasObj[stationWhName]) : (hasBodegaMap ? 0 : Number(p.quantity || 0)))
        : Number(p.quantity || 0);
      return { ...p, quantity: qty };
    });
    return smartFilterAndSort(
      normalized,
      term,
      {
        code: (p: any) => p.sku,
        name: (p: any) => p.name,
        extra: (p: any) => [p.category, p.brand, p.location],
      },
      { limit: 25 }
    );
  };

  const handleSearchInventory = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchTerm.trim()) {
      setInventory([]);
      return;
    }

    // Modo Caja Ultrarrápido: buscar instantáneamente en el catálogo local en memoria (0 peticiones HTTP)
    const localMatches = filterLocalCatalogInstant(searchTerm);
    if (localMatches.length > 0 || masterCatalog.length > 0 || (typeof window !== 'undefined' && !navigator.onLine)) {
      const exactSku = localMatches.find(
        (p: any) => String(p.sku || '').toUpperCase() === searchTerm.trim().toUpperCase()
      );
      if (e && (exactSku || localMatches.length === 1)) {
        const chosen = exactSku || localMatches[0];
        const outOfStock = !chosen.is_service && (Number(chosen.quantity) || 0) <= 0;
        addToCart(chosen, '1/1');
        if (!outOfStock) {
          setSearchTerm('');
          setInventory([]);
        }
        return;
      }
      setInventory(localMatches);
      return;
    }

    setLoadingData(true);
    try {
      let whQuery = supabase.from('warehouses').select('*');
      if (activeBranchId) {
        whQuery = whQuery.eq('branch_id', activeBranchId);
      }
      const { data: whData } = await whQuery;
      const { data: invData } = await supabase
        .from('inventory')
        .select('*')
        .or(`sku.ilike.%${searchTerm}%,name.ilike.%${searchTerm}%`)
        .limit(50);
      
      const foundSkus = (invData || []).map(item => item.sku);
      let stockData: any[] = [];
      if (foundSkus.length > 0) {
        const { data: stData } = await supabase
          .from('inventory_stock')
          .select('*')
          .in('sku', foundSkus);
        stockData = stData || [];
      }

      const whMap: Record<string, string> = {};
      (whData || []).forEach(w => {
        whMap[w.id] = w.name;
      });

      const mappedInventory = (invData || []).map(item => {
        const itemStocks = stockData.filter(s => s.sku === item.sku);
        const bodegasMap: Record<string, number> = {};
        itemStocks.forEach(s => {
          const whName = whMap[s.warehouse_id];
          if (whName) {
            bodegasMap[whName] = parseFloat(s.quantity) || 0;
          }
        });

        // Si hay bodega asignada restringida o estación activa, mostrar solo ese stock
        const restrictedWhObj = restrictedWarehouseId
          ? (whData || []).find((w: any) => w.id === restrictedWarehouseId)
          : null;
        const stationWhName = restrictedWhObj?.name || activeWarehouse?.name || null;
        const visibleBodegasMap = restrictedWhObj && stationWhName
          ? { [stationWhName]: bodegasMap[stationWhName] || 0 }
          : bodegasMap;
        const filteredQty = stationWhName
          ? (bodegasMap[stationWhName] || 0)
          : Object.values(bodegasMap).reduce((sum, val) => sum + val, 0);

        return {
          id: item.sku,
          sku: item.sku,
          name: item.name,
          category: item.category,
          price: parseFloat(item.price) || 0,
          quantity: filteredQty,
          bodegas: visibleBodegasMap
        };
      });

      if (mappedInventory.length === 1 && mappedInventory[0].sku.toLowerCase() === searchTerm.trim().toLowerCase()) {
        addToCart(mappedInventory[0]);
        setSearchTerm('');
        setInventory([]);
        return;
      }

      setInventory(mappedInventory);
    } catch (err) {
      console.error(err);
      toast({ variant: "destructive", title: "Error", description: "No se pudo realizar la búsqueda." });
    } finally {
      setLoadingData(false);
    }
  };

  // Cargar datos al montar el componente + escuchar botón global Actualizar
  useEffect(() => {
    const onGlobalRefresh = () => {
      void loadBillingData();
    };
    window.addEventListener('nexway:global-refresh', onGlobalRefresh);
    return () => window.removeEventListener('nexway:global-refresh', onGlobalRefresh);
  }, []);

  // Cargar precios especiales del cliente seleccionado (respetando subpestaña billing_precio_especial)
  useEffect(() => {
    const fetchClientPrices = async () => {
      if (!isSubTabVisible('billing_precio_especial')) {
        setClientPricesMap({});
        return;
      }
      if (selectedCustomer?.price_list_id) {
        try {
          const { data, error } = await supabase
            .from('price_list_items')
            .select('sku, price')
            .eq('price_list_id', selectedCustomer.price_list_id);
          if (error) throw error;
          if (data) {
            const map: Record<string, number> = {};
            data.forEach((item: any) => {
              const val = parseFloat(item.price) || 0;
              if (item.sku) {
                map[item.sku] = val;
                map[String(item.sku).trim().toUpperCase()] = val;
              }
            });
            setClientPricesMap(map);
            
            // Re-evaluar precios de ítems actuales en el carrito (respetando ítems ya cargados desde una cotización cerrada y respetando fracciones)
            setCart(prev => prev.map(item => {
              if ((item as any).fromQuotation || (item as any).isComboBlock) return item;
              const skuUp = String(item.sku || '').trim().toUpperCase();
              const matchedPrice = map[item.sku] !== undefined ? map[item.sku] : map[skuUp];
              if (matchedPrice !== undefined) {
                const fracFactor = Number((item as any).fractionFactor || 1);
                const suppliesCost = Number((item as any).suppliesCost || 0);
                const nextPrice =
                  fracFactor !== 1
                    ? Number(((matchedPrice * fracFactor) + suppliesCost).toFixed(2))
                    : matchedPrice;
                return { ...item, originalPrice: matchedPrice, baseUnitPrice: matchedPrice, price: nextPrice };
              }
              return item;
            }));
          }
        } catch (err) {
          console.error('Error fetching custom prices:', err);
        }
      } else {
        setClientPricesMap({});
      }
    };
    fetchClientPrices();
  }, [selectedCustomer]);

  // Manejar cambios de sucursal activa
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

  useEffect(() => {
    // Evitar múltiples disparos solapados al hidratar estación/sucursal y priorizar render inmediato en ?tab=cotizacion
    const delayMs = activeTab === 'cotizacion' ? 650 : 120;
    const timer = setTimeout(() => {
      void loadBillingData();
    }, delayMs);
    return () => clearTimeout(timer);
  }, [activeBranchId, activeWarehouse?.id, userAssignedBranchId, restrictedWarehouseId, canSeeAllBranches]);

  const openAbonoModalForSale = (sale: any) => {
    const custName = sale?.customer || '';
    setSelectedSaleForAbono(sale);
    setAbonoCustomerFilter(custName);
    setAbonoAllocations(sale?.id ? { [sale.id]: '' } : {});
    setAbonoAmount('');
    setAbonoPaymentMethod('Efectivo');
    setAbonoBankId(bankAccounts[0]?.id || '');
    setAbonoCardLast4('');
    setAbonoNotes('');
  };

  const handleRegisterAbono = async () => {
    const customerNameTarget = abonoCustomerFilter || selectedSaleForAbono?.customer || '';
    const isCreditPendingSale = (s: any) => {
      if (s.status !== 'PENDIENTE') return false;
      const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return pm.includes('credito') || (pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0);
    };
    const getCreditPrincipal = (s: any) => {
      const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0) {
        return Number(s.paymentDetails.credit) || 0;
      }
      return Number(s.total || 0);
    };
    const customerPendingSales = (salesAll || []).filter(
      s => isCreditPendingSale(s) && (s.customer || '') === customerNameTarget
    );

    // Construir lista de aplicaciones multi-factura (o fallback a la factura seleccionada)
    const applications: Array<{ sale: any; amount: number; currentBalance: number }> = [];
    for (const s of customerPendingSales) {
      const rawVal = abonoAllocations[s.id];
      const parsed = parseFloat(rawVal || '0');
      if (parsed > 0) {
        const prevPaid = (journalPayments || [])
          .filter(j => {
            const d = String(j.description || '');
            return !d.toUpperCase().includes('CIERRE DIARIO DE CAJA') && d.includes(`[${s.correlative}]`);
          })
          .reduce((sum, j) => sum + (parseFloat(j.amount) || 0), 0);
        const bal = Math.max(0, Number((getCreditPrincipal(s) - prevPaid).toFixed(2)));
        if (parsed > bal + 0.01) {
          toast({
            variant: "destructive",
            title: "Monto Excedido",
            description: `El abono de $${parsed.toFixed(2)} para ${s.correlative} supera su saldo pendiente de $${bal.toFixed(2)}.`
          });
          return;
        }
        applications.push({ sale: s, amount: Number(parsed.toFixed(2)), currentBalance: bal });
      }
    }

    if (applications.length === 0 && selectedSaleForAbono && parseFloat(abonoAmount || '0') > 0) {
      const amt = parseFloat(abonoAmount);
      const prevPaid = (journalPayments || [])
        .filter(j => {
          const d = String(j.description || '');
          return !d.toUpperCase().includes('CIERRE DIARIO DE CAJA') && d.includes(`[${selectedSaleForAbono.correlative}]`);
        })
        .reduce((sum, j) => sum + (parseFloat(j.amount) || 0), 0);
      const bal = Math.max(0, Number((getCreditPrincipal(selectedSaleForAbono) - prevPaid).toFixed(2)));
      if (amt > bal + 0.01) {
        toast({
          variant: "destructive",
          title: "Monto Excedido",
          description: `El abono de $${amt.toFixed(2)} supera el saldo pendiente de $${bal.toFixed(2)}.`
        });
        return;
      }
      applications.push({ sale: selectedSaleForAbono, amount: Number(amt.toFixed(2)), currentBalance: bal });
    }

    if (applications.length === 0) {
      toast({ variant: "destructive", title: "Sin montos a aplicar", description: "Seleccione al menos una factura e ingrese el monto a abonar." });
      return;
    }

    if (abonoPaymentMethod === 'Tarjeta' && abonoCardLast4.replace(/\D/g, '').length !== 4) {
      toast({ variant: "destructive", title: "Faltan 4 dígitos", description: "Ingrese los últimos 4 dígitos de la tarjeta para registrar el abono." });
      return;
    }

    const chosenBank = abonoPaymentMethod === 'Transferencia'
      ? bankAccounts.find(b => b.id === abonoBankId)
      : null;

    const methodExtra =
      abonoPaymentMethod === 'Tarjeta'
        ? `Tarjeta •••• ${abonoCardLast4.replace(/\D/g, '').slice(-4)}`
        : abonoPaymentMethod === 'Transferencia' && chosenBank
        ? `Transferencia (${chosenBank.bank_name})`
        : abonoPaymentMethod;

    setIsRegisteringAbono(true);
    try {
      let liquidatedCount = 0;
      let totalApplied = 0;
      const nowIso = new Date().toISOString();
      const newCxcEntries: any[] = [];
      const receiptCode = `REC-AB-${Date.now().toString().slice(-6)}`;

      for (const app of applications) {
        const noteSuffix = abonoNotes.trim() ? ` | Ref: ${abonoNotes.trim()}` : '';
        const abonoCashAcc =
          abonoPaymentMethod === 'Tarjeta' || abonoPaymentMethod === 'Transferencia'
            ? {
                code: '1102',
                name: chosenBank ? `Bancos - ${chosenBank.bank_name}` : 'Bancos e Instituciones Financieras',
              }
            : { code: '1101', name: 'Efectivo y Equivalentes de Efectivo' };
        const abonoAmt = Number((app.amount || 0).toFixed(2));
        const jRes = await postDoubleEntryJournal({
          description: `Abono a Crédito [${app.sale.correlative}] - Cliente: ${app.sale.customer} | Pago: ${methodExtra}${noteSuffix}`,
          type: 'Ingreso',
          amount: abonoAmt,
          branchId: activeBranchId || null,
          lines: [
            { account_code: abonoCashAcc.code, account_name: abonoCashAcc.name, debit: abonoAmt, credit: 0 },
            { account_code: '1103', account_name: 'Cuentas por Cobrar Clientes', debit: 0, credit: abonoAmt },
          ],
        });

        if (!jRes.success) throw jRes.error || new Error('No se pudo registrar partida contable del abono.');

        newCxcEntries.push({
          id: `${receiptCode}-${app.sale.id.slice(0, 6)}`,
          sale_id: app.sale.id,
          correlative: app.sale.correlative,
          amount: abonoAmt,
          method: methodExtra,
          bank_id: chosenBank?.id || null,
          reference: abonoNotes.trim() || receiptCode,
          notes: `Abono en Caja POS (${receiptCode}) por ${getSafeOperatorLabel(user?.email, 'Caja')}`,
          created_at: nowIso,
        });

        totalApplied += app.amount;
        const newBalance = app.currentBalance - app.amount;
        if (newBalance <= 0.01) {
          const { error: saleUpdateErr } = await supabase
            .from('sales')
            .update({ status: 'ACTIVA' })
            .eq('id', app.sale.id);
          if (saleUpdateErr) throw saleUpdateErr;
          liquidatedCount += 1;
        }
      }

      // Sincronizar también en cxc_payments_registry (lectura fresca para evitar pisar abonos de /finanzas)
      try {
        const { data: freshCfg } = await supabase
          .from('system_config')
          .select('value')
          .eq('key', 'cxc_payments_registry')
          .maybeSingle();
        const currList: any[] = Array.isArray(freshCfg?.value) ? freshCfg.value : [];
        await supabase
          .from('system_config')
          .upsert({ key: 'cxc_payments_registry', value: [...currList, ...newCxcEntries] }, { onConflict: 'key' });
      } catch (regErr) {
        console.warn('No se pudo sincronizar abono en cxc_payments_registry:', regErr);
      }

      await logAuditEvent({
        module: 'FACTURACION',
        action: 'ABONO_CXC_CAJA',
        entity: receiptCode,
        summary: `Abono CXC de $${totalApplied.toFixed(2)} a ${customerNameTarget} vía ${methodExtra} (${applications.map(a => a.sale.correlative).join(', ')}).`,
        userEmail: user?.email || 'Caja POS',
        severity: 'INFO',
        metadata: {
          receiptCode,
          customer: customerNameTarget,
          method: methodExtra,
          totalApplied,
          invoices: applications.map(a => ({ correlative: a.sale.correlative, amount: a.amount })),
        },
      }).catch(() => {});

      // Imprimir comprobante formal de Abono de Caja
      try {
        const branding = await loadPrintBranding('billing').catch(() => null);
        const rowsHtml = applications
          .map(
            (a) =>
              `<tr><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;">${a.sale.correlative}</td><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">$${a.currentBalance.toFixed(2)}</td><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:#059669;">$${a.amount.toFixed(2)}</td><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">$${Math.max(0, a.currentBalance - a.amount).toFixed(2)}</td></tr>`
          )
          .join('');
        const recHtml = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"/><title>Recibo de Abono ${receiptCode}</title><style>body{font-family:Arial,sans-serif;color:#0f172a;max-width:640px;margin:20px auto;}table{width:100%;border-collapse:collapse;font-size:12px;margin-top:12px;}th{background:#f1f5f9;text-align:left;padding:6px 8px;font-size:10px;text-transform:uppercase;}</style></head><body><div style="border:1.5px solid #cbd5e1;border-radius:12px;padding:18px;"><div style="display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:10px;"><div><h2 style="margin:0;font-size:16px;">${branding?.companyName || 'ERP NEXWAY'}</h2><p style="margin:2px 0 0;font-size:11px;color:#475569;">RECIBO OFICIAL DE ABONO A CUENTAS POR COBRAR</p></div><div style="font-family:monospace;font-weight:800;font-size:13px;">${receiptCode}</div></div><p style="font-size:12px;margin:12px 0 4px;"><strong>Cliente:</strong> ${customerNameTarget} &nbsp;|&nbsp; <strong>Fecha:</strong> ${new Date(nowIso).toLocaleString('es-SV')}</p><p style="font-size:12px;margin:0 0 8px;"><strong>Forma de Pago:</strong> ${methodExtra}${abonoNotes.trim() ? ` &nbsp;|&nbsp; <strong>Ref:</strong> ${abonoNotes.trim()}` : ''}</p><table><thead><tr><th>Documento</th><th style="text-align:right;">Saldo Ant.</th><th style="text-align:right;">Abono</th><th style="text-align:right;">Nuevo Saldo</th></tr></thead><tbody>${rowsHtml}</tbody></table><div style="margin-top:14px;text-align:right;font-size:15px;font-weight:800;color:#059669;">TOTAL RECIBIDO: $${totalApplied.toFixed(2)}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:32px;margin-top:38px;font-size:11px;text-align:center;"><div style="border-top:1px solid #334155;padding-top:5px;">Recibido por (${getSafeOperatorLabel(user?.email, 'Caja')})</div><div style="border-top:1px solid #334155;padding-top:5px;">Firma del Cliente</div></div></div></body></html>`;
        printHtmlDocument(recHtml, `Recibo_Abono_${receiptCode}`);
      } catch {}

      toast({
        title: liquidatedCount > 0 ? "¡Pago / Abono Aplicado y Factura(s) Cancelada(s)!" : "Abono Registrado Exitosamente",
        description: `Recibo ${receiptCode}: $${totalApplied.toFixed(2)} aplicados en ${applications.length} factura(s) vía ${methodExtra}.${liquidatedCount > 0 ? ` (${liquidatedCount} cancelada(s) en totalidad)` : ''}`
      });

      setSelectedSaleForAbono(null);
      setAbonoAllocations({});
      setAbonoAmount('');
      setAbonoCardLast4('');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('nexway:bms-sync'));
      }
      setAbonoNotes('');
      await loadBillingData();
    } catch (err: any) {
      console.error('Error al registrar abono:', err);
      toast({ variant: "destructive", title: "Error al registrar", description: err.message || "Ocurrió un error inesperado." });
    } finally {
      setIsRegisteringAbono(false);
    }
  };

  const filteredProducts = inventory;

  const filteredCustomers = useMemo(() => {
    if (!customers) return [];
    return customers.filter(c => 
      c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
      (c.nit && c.nit.toLowerCase().includes(customerSearch.toLowerCase()))
    );
  }, [customerSearch, customers]);

  // Ventas asociadas únicamente a la Jornada / Turno Activo (posteriores al último cierre)
  const closedDateSet = useMemo(() => {
    const set = new Set<string>();
    (pastDailyClosings || []).forEach((c: any) => {
      if (c?.date) set.add(String(c.date).slice(0, 10));
    });
    if (lastClosingDateStr) set.add(String(lastClosingDateStr).slice(0, 10));
    return set;
  }, [pastDailyClosings, lastClosingDateStr]);

  const activeShiftSales = useMemo(() => {
    if (!salesAll || salesAll.length === 0) return [];

    const now = new Date();
    const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const toLocalYmd = (ts: string) => {
      const d = new Date(ts);
      if (isNaN(d.getTime())) return '';
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const closingTime = lastClosingTimestamp ? new Date(lastClosingTimestamp).getTime() : 0;

    return salesAll.filter(s => {
      if (!s.timestamp) return false;
      const saleYmd = toLocalYmd(s.timestamp);
      if (!saleYmd) return false;

      // Si es de un día pasado que YA tiene corte registrado en daily_closings, nunca lo arrastra como pendiente
      if (saleYmd < todayYmd && closedDateSet.has(saleYmd)) {
        return false;
      }
      // Si hay una fecha de último corte y esta venta es de un día anterior o igual a ese corte (y ya pasó ese día), excluir
      if (lastClosingDateStr && saleYmd < todayYmd && saleYmd <= String(lastClosingDateStr).slice(0, 10)) {
        return false;
      }
      if (closingTime > 0) {
        const saleTime = new Date(s.timestamp).getTime();
        if (saleYmd === String(lastClosingDateStr || '').slice(0, 10)) {
          return saleTime > closingTime;
        }
        return saleYmd > String(lastClosingDateStr || '').slice(0, 10) || saleTime > closingTime;
      }
      return saleYmd === todayYmd;
    });
  }, [salesAll, lastClosingTimestamp, lastClosingDateStr, closedDateSet]);

  // Abonos CXC recibidos en caja dentro del turno actual (para cuadrar Arqueo real)
  const activeShiftAbonos = useMemo(() => {
    const todayYmd = getLocalYmd(new Date());
    return (journalPayments || []).filter((j) => {
      const desc = String(j.description || '').toUpperCase();
      if (!desc.includes('ABONO A CR') || desc.includes('CIERRE DIARIO DE CAJA') || desc.includes('NOTA DE CR')) {
        return false;
      }
      if (!j.created_at) return false;
      const ts = new Date(j.created_at).getTime();
      const ymd = getLocalYmd(new Date(j.created_at));
      if (lastClosingTimestamp && lastClosingDateStr === todayYmd) {
        return ts > new Date(lastClosingTimestamp).getTime();
      }
      return ymd === todayYmd;
    });
  }, [journalPayments, lastClosingTimestamp, lastClosingDateStr]);

  const systemCashSales = useMemo(() => {
    const fromSales = activeShiftSales?.filter(s => s.status !== 'CANCELADA' && s.status !== 'PENDIENTE DE IMPRESION' && (s.status !== 'PENDIENTE' || s.paymentMethod === 'Mixto'))
      .reduce((acc, s) => {
        if (s.paymentMethod === 'Efectivo') return acc + (s.total || 0);
        if (s.paymentMethod === 'Mixto' && s.paymentDetails?.cash) return acc + (Number(s.paymentDetails.cash) || 0);
        return acc;
      }, 0) || 0;
    const fromAbonos = activeShiftAbonos.reduce((acc, j) => {
      const d = String(j.description || '').toLowerCase();
      if (d.includes('pago: tarjeta') || d.includes('pago: transferencia') || d.includes('pago: cheque')) return acc;
      return acc + (parseFloat(j.amount) || 0);
    }, 0);
    return Number((fromSales + fromAbonos).toFixed(2));
  }, [activeShiftSales, activeShiftAbonos]);

  // Cart Functions
  const totalCart = useMemo(() => cart.reduce((acc, item) => acc + (item.price * (Number(item.quantity) || 0)), 0), [cart]);

  // Validación Ministerio de Hacienda (CCF) y Retención 1% IVA (Gran Contribuyente)
  const ccfMhValidation = useMemo(() => {
    if (docType !== 'CCF' || !selectedCustomer) return null;
    return validateContribuyenteMH({ ...selectedCustomer, category: 'Crédito Fiscal' });
  }, [docType, selectedCustomer]);

  const ivaRetention1 = useMemo(() => {
    if (docType !== 'CCF' || !selectedCustomer?.is_gran_contribuyente) return 0;
    const subtotalGravado = totalCart / 1.13;
    return calculateIvaRetention1Percent(subtotalGravado, true, 'CCF');
  }, [docType, selectedCustomer, totalCart]);

  const netPayableTotal = Math.max(0, totalCart - ivaRetention1);

  // Split Payment Calculations
  const splitCashVal = parseFloat(splitAmounts.cash) || 0;
  const splitCardVal = parseFloat(splitAmounts.card) || 0;
  const splitTransferVal = parseFloat(splitAmounts.transfer) || 0;
  const splitCreditVal = parseFloat(splitAmounts.credit) || 0;
  const splitChequeVal = parseFloat(splitAmounts.cheque) || 0;
  const splitTotal = splitCashVal + splitCardVal + splitTransferVal + splitCreditVal + splitChequeVal;
  const splitRemaining = Math.max(0, Number((netPayableTotal - splitTotal).toFixed(2)));

  // Cálculos de Deuda Financiera y Límites de Crédito
  const { pendingCreditInvoices, outstandingDebt } = useMemo(() => {
    if (!selectedCustomer) return { pendingCreditInvoices: [], outstandingDebt: 0 };
    
    const invoices = salesAll?.filter(s => {
      if (s.customerId !== selectedCustomer.id || s.status !== 'PENDIENTE') return false;
      const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return pm.includes('credito') || (pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0);
    }) || [];

    const debt = invoices.reduce((sum, s) => {
      const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const principal = pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0 ? Number(s.paymentDetails.credit) : Number(s.total || 0);
      const totalAbonado = journalPayments
        ?.filter(j => String(j.description || '').includes(`[${s.correlative}]`))
        .reduce((sAcc, j) => sAcc + (parseFloat(j.amount) || 0), 0) || 0;
      return sum + Math.max(0, principal - totalAbonado);
    }, 0);

    return { pendingCreditInvoices: invoices, outstandingDebt: debt };
  }, [selectedCustomer, salesAll, journalPayments]);

  // Limpiar autorización excepcional de crédito si cambia de cliente o si el carrito supera el monto autorizado
  useEffect(() => {
    setCreditOverrideAuth(null);
  }, [selectedCustomer?.id]);

  useEffect(() => {
    if (creditOverrideAuth && totalCart > Number(creditOverrideAuth.newSaleAmount || 0) + 0.01) {
      setCreditOverrideAuth(null);
      toast({
        variant: 'destructive',
        title: 'Autorización de crédito invalidada',
        description: 'El total del carrito aumentó tras la aprobación; solicite nuevamente el PIN de Encargado.',
      });
    }
  }, [totalCart, creditOverrideAuth]);

  const creditStatusDetail = useMemo(() => {
    return evaluateCustomerCreditStatus({
      customer: selectedCustomer,
      outstandingDebt,
      pendingInvoicesCount: pendingCreditInvoices.length,
      saleAmount: totalCart,
    });
  }, [selectedCustomer, pendingCreditInvoices, outstandingDebt, totalCart]);

  const creditValidation = useMemo(() => {
    if (!selectedCustomer) {
      return {
        disabled: true,
        needsOverride: false,
        reason: creditStatusDetail.message,
      };
    }

    if (creditStatusDetail.needsManagerOverride && !creditOverrideAuth) {
      return {
        disabled: true,
        needsOverride: true,
        reason: creditStatusDetail.message,
      };
    }

    if (creditOverrideAuth) {
      return {
        disabled: false,
        needsOverride: false,
        reason: `Exceso autorizado por ${creditOverrideAuth.authorizedByName} (${creditOverrideAuth.reason}).`,
      };
    }

    return {
      disabled: false,
      needsOverride: false,
      reason: creditStatusDetail.message,
    };
  }, [selectedCustomer, creditStatusDetail, creditOverrideAuth]);

  const handleConfirmCreditOverride = async () => {
    if (!selectedCustomer) return;
    if (!authReason.trim()) {
      toast({
        variant: 'destructive',
        title: 'Motivo requerido',
        description: 'Ingrese el motivo de la autorización excepcional de crédito.',
      });
      return;
    }

    setAuthorizingCredit(true);
    try {
      let approverName = '';
      let approverEmail = '';

      if (isUserAdmin) {
        const me = appUsersList.find((u) => u.email?.toLowerCase() === user?.email?.toLowerCase());
        approverName = me?.full_name || user?.email || 'Administrador';
        approverEmail = user?.email || 'admin@nexway.sv';
      } else {
        const pinCheck = await verifySecurityPin(authManagerPin, undefined, { requireSupervisorOnly: true });
        if (!pinCheck.valid) {
          toast({
            variant: 'destructive',
            title: 'PIN de Encargado / Gerencia Incorrecto',
            description: pinCheck.error || 'Solo un Encargado, Supervisor o Administrador puede autorizar créditos excepcionales.',
          });
          setAuthorizingCredit(false);
          return;
        }
        // Usar estrictamente la identidad verificada por el servidor del dueño del PIN (nunca el dropdown editable)
        approverName = pinCheck.authorizedByName || 'Encargado / Gerencia';
        approverEmail = pinCheck.authorizedByEmail || 'gerencia@nexway.sv';
      }

      const authRecord: CreditOverrideAuthorization = {
        authorizedByName: approverName,
        authorizedByEmail: approverEmail,
        reason: authReason.trim(),
        authorizedAt: new Date().toISOString(),
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        exceededAmount: creditStatusDetail.exceededAmount,
        limitAmount: creditStatusDetail.limit,
        debtBefore: creditStatusDetail.outstandingDebt,
        newSaleAmount: totalCart,
      };

      setCreditOverrideAuth(authRecord);
      setPaymentMethod('Credito');
      setIsCreditAuthModalOpen(false);
      setAuthManagerPin('');
      toast({
        title: 'Despacho al Crédito Autorizado ✓',
        description: `Autorizado por ${approverName}. Ya puede emitir la factura al crédito.`,
      });
    } finally {
      setAuthorizingCredit(false);
    }
  };

  // Revertir forma de pago a Efectivo si el crédito queda invalidado y no hay autorización de encargado
  useEffect(() => {
    if (paymentMethod === 'Credito' && creditValidation.disabled && !creditOverrideAuth) {
      setPaymentMethod('Efectivo');
    }
  }, [creditValidation.disabled, creditOverrideAuth, paymentMethod]);

  const systemCardSales = useMemo(() => {
    const fromSales = activeShiftSales?.filter(s => s.status !== 'CANCELADA' && s.status !== 'PENDIENTE DE IMPRESION' && (s.status !== 'PENDIENTE' || s.paymentMethod === 'Mixto'))
      .reduce((acc, s) => {
        if (s.paymentMethod === 'Tarjeta') return acc + (s.total || 0);
        if (s.paymentMethod === 'Mixto' && s.paymentDetails?.card) return acc + (Number(s.paymentDetails.card) || 0);
        return acc;
      }, 0) || 0;
    const fromAbonos = activeShiftAbonos.reduce((acc, j) => {
      const d = String(j.description || '').toLowerCase();
      return d.includes('pago: tarjeta') ? acc + (parseFloat(j.amount) || 0) : acc;
    }, 0);
    return Number((fromSales + fromAbonos).toFixed(2));
  }, [activeShiftSales, activeShiftAbonos]);

  const systemTransferSales = useMemo(() => {
    const fromSales = activeShiftSales?.filter(s => s.status !== 'CANCELADA' && s.status !== 'PENDIENTE DE IMPRESION' && (s.status !== 'PENDIENTE' || s.paymentMethod === 'Mixto'))
      .reduce((acc, s) => {
        if (s.paymentMethod === 'Transferencia') return acc + (s.total || 0);
        if (s.paymentMethod === 'Mixto' && s.paymentDetails?.transfer) return acc + (Number(s.paymentDetails.transfer) || 0);
        return acc;
      }, 0) || 0;
    const fromAbonos = activeShiftAbonos.reduce((acc, j) => {
      const d = String(j.description || '').toLowerCase();
      return d.includes('pago: transferencia') ? acc + (parseFloat(j.amount) || 0) : acc;
    }, 0);
    return Number((fromSales + fromAbonos).toFixed(2));
  }, [activeShiftSales, activeShiftAbonos]);

  const systemCreditSales = useMemo(() => 
    activeShiftSales?.filter(s => s.status !== 'CANCELADA' && s.status !== 'PENDIENTE DE IMPRESION')
      .reduce((acc, s) => {
        const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (pm.includes('credito')) return acc + (s.total || 0);
        if (pm === 'mixto' && s.paymentDetails?.credit) return acc + (Number(s.paymentDetails.credit) || 0);
        return acc;
      }, 0) || 0
  , [activeShiftSales]);

  const systemCheckSales = useMemo(() => 
    activeShiftSales?.filter(s => s.status !== 'CANCELADA' && s.status !== 'PENDIENTE DE IMPRESION' && (s.status !== 'PENDIENTE' || s.paymentMethod === 'Mixto'))
      .reduce((acc, s) => {
        if (s.paymentMethod === 'Cheque') return acc + (s.total || 0);
        if (s.paymentMethod === 'Mixto' && s.paymentDetails?.cheque) return acc + (Number(s.paymentDetails.cheque) || 0);
        return acc;
      }, 0) || 0
  , [activeShiftSales]);

  const baseFloatFromDenoms = useMemo(() =>
    Object.entries(baseFloatDenominations).reduce((acc, [den, qty]) => acc + (parseFloat(den) * qty), 0)
  , [baseFloatDenominations]);

  const countedBaseFloat = useMemo(() => {
    if (baseFloatDirectAmount !== '') return Math.max(0, parseFloat(baseFloatDirectAmount) || 0);
    return baseFloatFromDenoms;
  }, [baseFloatDirectAmount, baseFloatFromDenoms]);

  const deliveryCashFromDenoms = useMemo(() =>
    Object.entries(cashDenominations).reduce((acc, [den, qty]) => acc + (parseFloat(den) * qty), 0)
  , [cashDenominations]);

  const countedDeliveryCash = useMemo(() => {
    if (deliveryCashDirectAmount !== '') return Math.max(0, parseFloat(deliveryCashDirectAmount) || 0);
    return deliveryCashFromDenoms;
  }, [deliveryCashDirectAmount, deliveryCashFromDenoms]);

  const totalPhysicalCash = useMemo(() =>
    Number((countedBaseFloat + countedDeliveryCash).toFixed(2))
  , [countedBaseFloat, countedDeliveryCash]);

  const netPhysicalCash = useMemo(() =>
    Number(countedDeliveryCash.toFixed(2))
  , [countedDeliveryCash]);

  const handleAiBmsAutoSync = () => {
    setPhysicalCard(systemCardSales);
    setPhysicalTransfer(systemTransferSales);
    setPhysicalCheck(systemCheckSales);
    setPhysicalCredit(systemCreditSales);
    toast({
      title: "✓ Formas de Pago Verificadas",
      description: "Se confirmaron los montos de Tarjetas, Transferencias, Cheques y Crédito contra el sistema."
    });
  };

  const totalExpenses = useMemo(() => 
    expenses.reduce((acc, e) => acc + e.amount, 0)
  , [expenses]);

  const expectedDeliveryCash = useMemo(() =>
    Number(Math.max(0, systemCashSales - totalExpenses).toFixed(2))
  , [systemCashSales, totalExpenses]);

  const baseFloatDifference = useMemo(() =>
    Number((countedBaseFloat - (cashConfig?.cashFloat || 0)).toFixed(2))
  , [countedBaseFloat, cashConfig]);

  const deliveryCashDifference = useMemo(() =>
    Number((countedDeliveryCash - expectedDeliveryCash).toFixed(2))
  , [countedDeliveryCash, expectedDeliveryCash]);

  const cashDifference = useMemo(() => 
    Number((totalPhysicalCash - (systemCashSales + (cashConfig?.cashFloat || 0) - totalExpenses)).toFixed(2))
  , [totalPhysicalCash, systemCashSales, cashConfig, totalExpenses]);

  const cardDifference = useMemo(() => physicalCard - systemCardSales, [physicalCard, systemCardSales]);
  const transferDifference = useMemo(() => physicalTransfer - systemTransferSales, [physicalTransfer, systemTransferSales]);
  const creditDifference = useMemo(() => physicalCredit - systemCreditSales, [physicalCredit, systemCreditSales]);
  const checkDifference = useMemo(() => physicalCheck - systemCheckSales, [physicalCheck, systemCheckSales]);

  const activeShiftDateObj = useMemo(() => {
    const parseLocalYmd = (ymd: string): Date | null => {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
      if (!m) return null;
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    };

    const today = new Date();
    const todayLocal = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    // 1. Si ya se cerró el día actual (ej. hoy es viernes y ya se registró el cierre de viernes),
    //    la fecha operativa avanza inmediatamente al día siguiente (ej. sábado) aunque el reloj siga en viernes.
    if (lastClosingDateStr) {
      const parsedLast = parseLocalYmd(lastClosingDateStr);
      if (parsedLast && parsedLast.getTime() >= todayLocal.getTime()) {
        return new Date(parsedLast.getFullYear(), parsedLast.getMonth(), parsedLast.getDate() + 1);
      }
    }

    // 2. Si existen ventas sin cerrar en la jornada activa, mantener el día de la venta más antigua pendiente de cierre
    const openSales = (activeShiftSales || []).filter(
      s => s.status !== 'CANCELADA' && s.status !== 'PENDIENTE DE IMPRESION' && s.timestamp
    );
    if (openSales.length > 0) {
      const earliest = openSales.reduce((minDate, s) => {
        const d = new Date(s.timestamp);
        return d.getTime() < minDate.getTime() ? d : minDate;
      }, new Date(openSales[0].timestamp));
      return new Date(earliest.getFullYear(), earliest.getMonth(), earliest.getDate());
    }

    // 3. Si hay un último cierre de días anteriores, avanzar al día siguiente de ese último cierre
    if (lastClosingDateStr) {
      const parsedLast = parseLocalYmd(lastClosingDateStr);
      if (parsedLast) {
        return new Date(parsedLast.getFullYear(), parsedLast.getMonth(), parsedLast.getDate() + 1);
      }
    }

    if (lastClosingTimestamp) {
      const lastClosing = new Date(lastClosingTimestamp);
      return new Date(lastClosing.getFullYear(), lastClosing.getMonth(), lastClosing.getDate() + 1);
    }

    return todayLocal;
  }, [activeShiftSales, lastClosingDateStr, lastClosingTimestamp]);

  const activeShiftDateIso = useMemo(() => {
    const y = activeShiftDateObj.getFullYear();
    const m = String(activeShiftDateObj.getMonth() + 1).padStart(2, '0');
    const d = String(activeShiftDateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, [activeShiftDateObj]);

  const isPendingPreviousDay = useMemo(() => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return activeShiftDateIso < todayIso;
  }, [activeShiftDateIso]);

  // Desglose detallado de ventas con Tarjeta del turno (para Cuadre de Caja)
  const cardTransactionsBreakdown = useMemo(() => {
    return (activeShiftSales || [])
      .filter(s => s.status !== 'CANCELADA' && s.status !== 'PENDIENTE DE IMPRESION' && (s.status !== 'PENDIENTE' || s.paymentMethod === 'Mixto'))
      .map(s => {
        const amount =
          s.paymentMethod === 'Tarjeta'
            ? Number(s.total || 0)
            : s.paymentMethod === 'Mixto' && Number(s.paymentDetails?.card || 0) > 0
            ? Number(s.paymentDetails.card)
            : 0;
        if (amount <= 0) return null;
        return {
          correlative: s.correlative,
          customer: s.customer || 'Consumidor Final',
          cardLast4: s.paymentDetails?.cardLast4 || '----',
          cardBrand: s.paymentDetails?.cardBrand || 'Tarjeta',
          amount,
          timestamp: s.timestamp,
        };
      })
      .filter(Boolean) as Array<{
        correlative: string;
        customer: string;
        cardLast4: string;
        cardBrand: string;
        amount: number;
        timestamp?: string;
      }>;
  }, [activeShiftSales]);

  // Desglose de Transferencias por Banco Designado (para Cuadre de Caja / Gerencia)
  const transferBankBreakdown = useMemo(() => {
    const grouped: Record<string, { bankName: string; accountNumber: string; total: number; count: number; items: Array<{ correlative: string; customer: string; amount: number; reference?: string }> }> = {};
    (activeShiftSales || [])
      .filter(s => s.status !== 'CANCELADA' && s.status !== 'PENDIENTE DE IMPRESION' && (s.status !== 'PENDIENTE' || s.paymentMethod === 'Mixto'))
      .forEach(s => {
        const amount =
          s.paymentMethod === 'Transferencia'
            ? Number(s.total || 0)
            : s.paymentMethod === 'Mixto' && Number(s.paymentDetails?.transfer || 0) > 0
            ? Number(s.paymentDetails.transfer)
            : 0;
        if (amount <= 0) return;
        const bName = s.paymentDetails?.bankName || 'Banco sin especificar';
        const bAcc = s.paymentDetails?.bankAccount || '';
        const key = `${bName}__${bAcc}`;
        if (!grouped[key]) {
          grouped[key] = { bankName: bName, accountNumber: bAcc, total: 0, count: 0, items: [] };
        }
        grouped[key].total += amount;
        grouped[key].count += 1;
        grouped[key].items.push({
          correlative: s.correlative,
          customer: s.customer || 'Consumidor Final',
          amount,
          reference: s.paymentDetails?.transferReference || '',
        });
      });
    return Object.values(grouped);
  }, [activeShiftSales]);

  const formattedTodayDate = useMemo(() => {
    return activeShiftDateObj.toLocaleDateString('es-SV', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }, [activeShiftDateObj]);

  const displayedSalesHistory = useMemo(() => {
    if (!salesAll) return [];

    if (historialFilter === 'active_shift') {
      return activeShiftSales;
    }

    if (historialFilter === 'custom' && historialCustomDate) {
      return salesAll.filter(s => {
        if (!s.timestamp) return false;
        const sDate = getLocalYmd(new Date(s.timestamp));
        return sDate === historialCustomDate;
      });
    }

    return salesAll;
  }, [salesAll, activeShiftSales, historialFilter, historialCustomDate]);

  // --- BMS & AI AUTOMATED CASH RECONCILIATION ---
  const bmsReconciliationStatus = useMemo(() => {
    const totalDiff = Math.abs(cashDifference) + Math.abs(cardDifference) + Math.abs(transferDifference) + Math.abs(checkDifference);
    const isZeroSalesDay = systemCashSales === 0 && systemCardSales === 0 && systemTransferSales === 0 && systemCheckSales === 0;

    if (totalDiff === 0) {
      return {
        isApproved: true,
        statusLabel: isZeroSalesDay ? '🤖 BMS AUTORIZADO - CAJA SIN VENTAS OK' : '🤖 BMS AUTORIZADO - CUADRE OK',
        badgeColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
        suggestion: isZeroSalesDay 
          ? `Sugerencia IA: Jornada sin ventas registradas. El saldo concuerda 100% con el Fondo Base ($${(cashConfig?.cashFloat || 0).toFixed(2)}). Cierre autorizado.`
          : 'Sugerencia IA: El conteo físico coincide al 100% con los registros del sistema. Proceda a otorgar el Visto Bueno del Cajero e imprimir el reporte de cierre de jornada.'
      };
    } else if (Math.abs(cashDifference) > 0 && Math.abs(cardDifference) === 0 && Math.abs(transferDifference) === 0) {
      return {
        isApproved: false,
        statusLabel: '⚠️ BMS ALERTA - DIFERENCIA EN EFECTIVO',
        badgeColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30',
        suggestion: `Sugerencia IA: Se detectó un ${cashDifference < 0 ? 'faltante' : 'sobrante'} de $${Math.abs(cashDifference).toFixed(2)} en efectivo. Verifique si existe algún comprobante de gasto no registrado o cambio entregado de más.`
      };
    } else {
      return {
        isApproved: false,
        statusLabel: '⚠️ BMS AUDITORÍA REQUERIDA - DESCUADRE MULTIMEDIO',
        badgeColor: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30',
        suggestion: 'Sugerencia IA: Existen descuadres en múltiples medios de pago. Por favor revise vouchers de tarjeta, cheques y bancas en línea antes de otorgar la conformidad.'
      };
    }
  }, [cashDifference, cardDifference, transferDifference, checkDifference, systemCashSales, systemCardSales, systemTransferSales, systemCheckSales, cashConfig]);

  // CLASIFICACIÓN DE FACTURAS (CF), CRÉDITOS FISCALES (CCF) Y ABONOS DEL DÍA
  const salesCF = useMemo(() => 
    salesAll?.filter(s => (s.docType === 'CF' || s.correlative?.startsWith('CF')) && s.status !== 'CANCELADA') || []
  , [salesAll]);

  const salesCCF = useMemo(() => 
    salesAll?.filter(s => (s.docType === 'CCF' || s.correlative?.startsWith('CCF')) && s.status !== 'CANCELADA') || []
  , [salesAll]);

  const todaysAbonos = useMemo(() => 
    journalPayments?.filter(j => j.description?.toLowerCase().includes('abono') || j.description?.toLowerCase().includes('cobro') || j.description?.toLowerCase().includes('crédito') || j.amount > 0) || []
  , [journalPayments]);


  // Cart Functions

  const changeDue = useMemo(() => {
    const received = parseFloat(cashReceived) || 0;
    return Math.max(0, Number((received - netPayableTotal).toFixed(2)));
  }, [cashReceived, netPayableTotal]);

  const getFractionOptionsForSku = (sku: string) => {
    const rule = productFractionRules[sku];
    const baseMeasureDef = rule ? (MEASURE_UNITS_CATALOG[rule.baseMeasure] || MEASURE_UNITS_CATALOG.GALON) : null;
    const baseOpt = {
      value: '1/1',
      label: baseMeasureDef ? `1/1 ${baseMeasureDef.shortLabel} (Entero)` : '1/1 Entero',
      shortLabel: baseMeasureDef ? `1/1 ${baseMeasureDef.shortLabel}` : '1/1 Entero',
      factor: 1,
      suppliesCost: 0,
      customSalePrice: undefined as number | undefined,
      fixedSupplies: undefined as any,
      measureShort: baseMeasureDef?.shortLabel || 'Ud',
    };

    if (!rule || rule.enabledForSale === false || !Array.isArray(rule.enabledFractions) || rule.enabledFractions.length === 0) {
      return [baseOpt];
    }

    const enabledOpts = rule.enabledFractions.map(f => {
      const sup = f.fixedSupplies || undefined;
      const supCost = f.suppliesTotalCost !== undefined ? f.suppliesTotalCost : computeSuppliesCost(sup);
      return {
        value: f.fractionText,
        label: f.label,
        shortLabel: `${f.fractionText} ${baseMeasureDef?.shortLabel || ''}`.trim(),
        factor: f.factor,
        suppliesCost: supCost,
        customSalePrice: f.customSalePrice,
        fixedSupplies: sup,
        measureShort: baseMeasureDef?.shortLabel || 'Ud',
      };
    });

    return [baseOpt, ...enabledOpts];
  };

  const addToCart = (product: any, initialFractionValue: string = '1/1') => {
    const opts = getFractionOptionsForSku(product.sku || '');
    const fracOpt = opts.find(f => f.value === initialFractionValue) || opts[0];

    // Validación automática de existencia en bodega/sala activa (excepto servicios)
    const isServiceItem = Boolean(product?.is_service);
    if (!isServiceItem && product.quantity !== undefined && product.quantity !== null) {
      const availableStock = Number(product.quantity) || 0;
      if (availableStock <= 0) {
        toast({
          variant: 'destructive',
          title: 'Sin existencia disponible',
          description: `No se puede agregar [${product.sku}] ${product.name} a la factura por falta de existencia (Stock: 0). Puedes usar "Pedir a Bodega".`,
        });
        return;
      }
      // Calcular consumo actual ya en el carrito para ese SKU (incluyendo fracciones)
      const currentSkuUnitsInCart = cart.reduce((acc, it: any) => {
        if (String(it.sku || '').toUpperCase() !== String(product.sku || '').toUpperCase()) return acc;
        const factor = Number(it.fractionFactor || 1);
        return acc + (Number(it.quantity) || 0) * factor;
      }, 0);
      const nextRequiredUnits = currentSkuUnitsInCart + Number(fracOpt.factor || 1);
      if (nextRequiredUnits > availableStock + 0.0001) {
        toast({
          variant: 'destructive',
          title: 'Existencia insuficiente',
          description: `Solo hay ${availableStock} unidad(es) disponibles de [${product.sku}] ${product.name} en tu bodega/sala actual.`,
        });
        return;
      }
    }

    setCart(prev => {
      const cartItemId = fracOpt.value === '1/1' ? product.id : `${product.id}__frac_${fracOpt.value}`;
      const existing = prev.find(item => item.id === cartItemId);
      const skuUp = String(product.sku || '').trim().toUpperCase();
      let basePrice = product.price;
      const hasSpecialPrice =
        clientPricesMap[product.sku] !== undefined || clientPricesMap[skuUp] !== undefined;
      if (clientPricesMap[product.sku] !== undefined) {
        basePrice = clientPricesMap[product.sku];
      } else if (clientPricesMap[skuUp] !== undefined) {
        basePrice = clientPricesMap[skuUp];
      }

      let discount = 0;
      // Si aplica Lista de Precios Especial, NO acumular descuento adicional de benefit_profile
      if (!hasSpecialPrice && !selectedCustomer?.price_list_id) {
        const profile = selectedCustomer?.benefit_profile?.toLowerCase() || '';
        if (profile.includes('constructor')) discount = 0.15;
        else if (profile.includes('distribuidor')) discount = 0.20;
        else if (profile.includes('vip')) discount = 0.10;
      }

      const discountedBasePrice = basePrice * (1 - discount);
      const effectivePrice =
        fracOpt.value === '1/1'
          ? discountedBasePrice
          : fracOpt.customSalePrice !== undefined && fracOpt.customSalePrice > 0
          ? fracOpt.customSalePrice
          : Number(((discountedBasePrice * fracOpt.factor) + (fracOpt.suppliesCost || 0)).toFixed(2));

      const cleanBaseName = (product.name || '').replace(/\s*\[Fracción[^\]]*\]$/i, '').trim();
      const effectiveName =
        fracOpt.value === '1/1'
          ? cleanBaseName
          : `${cleanBaseName} [Fracción ${fracOpt.label}]`;

      if (existing) {
        return prev.map(item => item.id === cartItemId ? {
          ...item,
          quantity: Number(item.quantity || 0) + 1,
          availableStock: product.quantity !== undefined ? Number(product.quantity) : (item as any).availableStock,
          cost: Number(product.cost || (item as any).cost || 0),
          is_service: Boolean(product.is_service || (item as any).is_service),
          price: effectivePrice,
          originalPrice: basePrice,
          baseUnitPrice: discountedBasePrice,
          baseName: cleanBaseName,
          fractionText: fracOpt.value,
          fractionFactor: fracOpt.factor,
          fixedSupplies: fracOpt.fixedSupplies,
          suppliesCost: fracOpt.suppliesCost || 0
        } as any : item);
      }
      return [...prev, {
        id: cartItemId,
        name: effectiveName,
        baseName: cleanBaseName,
        sku: product.sku || 'N/A',
        price: effectivePrice || 0,
        originalPrice: basePrice,
        baseUnitPrice: discountedBasePrice,
        cost: Number(product.cost || 0),
        is_service: Boolean(product.is_service),
        availableStock: product.quantity !== undefined ? Number(product.quantity) : undefined,
        quantity: 1,
        fractionText: fracOpt.value,
        fractionFactor: fracOpt.factor,
        fixedSupplies: fracOpt.fixedSupplies,
        suppliesCost: fracOpt.suppliesCost || 0
      } as any];
    });
  };

  // Autocompletar producto en carrito POS cuando se llega desde Dashboard (/billing?addSku=SKU)
  useEffect(() => {
    if (!pendingUrlAddSku || activeTab !== 'facturacion') return;
    const skuTarget = pendingUrlAddSku.trim().toUpperCase();
    const pool = inventory.length > 0 ? inventory : masterCatalog;
    if (!pool || pool.length === 0) return;

    const matched = pool.find((p: any) => String(p.sku || '').trim().toUpperCase() === skuTarget);
    if (matched) {
      addToCart(matched);
      toast({
        title: 'Producto agregado a Facturación',
        description: `[${matched.sku}] ${matched.name} listo en el carrito.`,
      });
      setPendingUrlAddSku(null);
      if (typeof window !== 'undefined') {
        const u = new URL(window.location.href);
        u.searchParams.delete('addSku');
        window.history.replaceState({}, '', u.pathname + u.search);
      }
    }
  }, [pendingUrlAddSku, activeTab, inventory, masterCatalog]);

  const updateCartFraction = (id: string, fractionValue: string) => {
    setCart(prev => prev.map(item => {
      if (item.id !== id) return item;
      const opts = getFractionOptionsForSku(item.sku || '');
      const fracOpt = opts.find(f => f.value === fractionValue) || opts[0];
      const baseName = ((item as any).baseName || item.name || '').replace(/\s*\[Fracción[^\]]*\]$/i, '').trim();
      const baseUnitPrice = Number((item as any).baseUnitPrice ?? (item as any).originalPrice ?? item.price) || 0;
      const newPrice =
        fracOpt.value === '1/1'
          ? baseUnitPrice
          : fracOpt.customSalePrice !== undefined && fracOpt.customSalePrice > 0
          ? fracOpt.customSalePrice
          : Number(((baseUnitPrice * fracOpt.factor) + (fracOpt.suppliesCost || 0)).toFixed(2));
      const newName =
        fracOpt.value === '1/1'
          ? baseName
          : `${baseName} [Fracción ${fracOpt.label}]`;
      return {
        ...item,
        name: newName,
        baseName,
        baseUnitPrice,
        price: newPrice,
        fractionText: fracOpt.value,
        fractionFactor: fracOpt.factor,
        fixedSupplies: fracOpt.fixedSupplies,
        suppliesCost: fracOpt.suppliesCost || 0
      } as any;
    }));
  };

  const updateCartPrice = (id: string, priceVal: string) => {
    const numPrice = parseFloat(priceVal);
    if (isNaN(numPrice) || numPrice < 0) return;
    if (!isUserAdmin) {
      const target = cart.find((i) => i.id === id) as any;
      const minAllowed = Math.max(0.01, Number(target?.cost || 0) * Number(target?.fractionFactor || 1));
      if (numPrice < minAllowed && !target?.is_service) {
        toast({
          variant: 'destructive',
          title: 'Precio por debajo del costo',
          description: `Solo Administración puede fijar precios menores a $${minAllowed.toFixed(2)} (o $0.00).`,
        });
        return;
      }
    }
    setCart(prev => prev.map(item => item.id === id ? { ...item, price: Number(numPrice.toFixed(4)) } : item));
  };

  const resolveLiveHistoryItem = (itemToAdd: { sku: string; name: string; price: number; quantity?: number }) => {
    const skuUp = String(itemToAdd.sku || '').trim().toUpperCase();
    const catMatch = (masterCatalog.length > 0 ? masterCatalog : inventory).find(
      (p: any) => String(p.sku || '').trim().toUpperCase() === skuUp
    );
    const activeWhName = activeWarehouse?.name || activeStation?.warehouse_name || '';
    const liveStock = catMatch
      ? activeWhName && catMatch.bodegas && typeof catMatch.bodegas === 'object'
        ? Number(catMatch.bodegas[activeWhName] ?? 0)
        : Number(catMatch.quantity ?? 0)
      : undefined;
    const isService = Boolean(catMatch?.is_service);
    const specialPrice = clientPricesMap[skuUp];
    const basePrice = catMatch ? Number(catMatch.price || 0) : Number(itemToAdd.price || 0);
    const livePrice = specialPrice !== undefined ? specialPrice : basePrice;
    return {
      sku: itemToAdd.sku,
      name: catMatch?.name || itemToAdd.name || itemToAdd.sku,
      price: livePrice,
      originalPrice: basePrice,
      cost: Number(catMatch?.cost || 0),
      is_service: isService,
      availableStock: liveStock,
      quantity: itemToAdd.quantity || 1,
      priceChanged: Math.abs(livePrice - Number(itemToAdd.price || 0)) > 0.009,
    };
  };

  const handleAddToCartFromHistory = (itemToAdd: { sku: string; name: string; price: number; quantity?: number }) => {
    const resolved = resolveLiveHistoryItem(itemToAdd);
    if (!resolved.is_service && typeof resolved.availableStock === 'number' && resolved.availableStock <= 0) {
      toast({
        variant: 'destructive',
        title: 'Producto sin existencias',
        description: `${resolved.name} [${resolved.sku}] tiene stock 0 en la sala de venta activa.`,
      });
      return;
    }
    setCart(prev => {
      const existing = prev.find(item => item.sku === resolved.sku || item.id === resolved.sku);
      if (existing) {
        return prev.map(item => (item.sku === resolved.sku || item.id === resolved.sku)
          ? { ...item, quantity: Number(item.quantity || 0) + resolved.quantity }
          : item
        );
      }
      return [
        ...prev,
        {
          id: resolved.sku,
          sku: resolved.sku,
          name: resolved.name,
          price: resolved.price,
          originalPrice: resolved.originalPrice,
          cost: resolved.cost,
          is_service: resolved.is_service,
          availableStock: resolved.availableStock,
          quantity: resolved.quantity
        } as any
      ];
    });
    toast({
      title: "Producto agregado",
      description: resolved.priceChanged
        ? `${resolved.name} añadido con tarifa vigente ($${resolved.price.toFixed(2)}).`
        : `${resolved.name} se añadió a la factura actual.`
    });
  };

  const handleAddMultipleToCartFromHistory = (itemsToAdd: Array<{ sku: string; name: string; price: number; quantity?: number }>) => {
    if (!itemsToAdd || itemsToAdd.length === 0) return;
    const skippedOutOfStock: string[] = [];
    const resolvedList = itemsToAdd
      .map(resolveLiveHistoryItem)
      .filter((r) => {
        if (!r.is_service && typeof r.availableStock === 'number' && r.availableStock <= 0) {
          skippedOutOfStock.push(r.name);
          return false;
        }
        return true;
      });
    if (resolvedList.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin existencias disponibles',
        description: `Ninguno de los productos de esa compra tiene stock en la sala activa (${skippedOutOfStock.slice(0, 3).join(', ')}).`,
      });
      return;
    }
    setCart(prev => {
      let currentCart = [...prev];
      resolvedList.forEach(resolved => {
        const existingIndex = currentCart.findIndex(item => item.sku === resolved.sku || item.id === resolved.sku);
        if (existingIndex > -1) {
          currentCart[existingIndex] = {
            ...currentCart[existingIndex],
            quantity: Number(currentCart[existingIndex].quantity || 0) + resolved.quantity
          };
        } else {
          currentCart.push({
            id: resolved.sku,
            sku: resolved.sku,
            name: resolved.name,
            price: resolved.price,
            originalPrice: resolved.originalPrice,
            cost: resolved.cost,
            is_service: resolved.is_service,
            availableStock: resolved.availableStock,
            quantity: resolved.quantity
          } as any);
        }
      });
      return currentCart;
    });
    toast({
      title: "Compra cargada con precios vigentes",
      description: skippedOutOfStock.length > 0
        ? `Se añadieron ${resolvedList.length} producto(s). Omitidos sin stock: ${skippedOutOfStock.slice(0, 2).join(', ')}.`
        : `Se añadieron ${resolvedList.length} producto(s) a la factura actual.`
    });
  };

  const updateCartQuantity = (id: string, qty: number | string) => {
    const numQty = typeof qty === 'string' ? (qty === '' ? '' : parseFloat(qty)) : qty;
    if (numQty !== '' && (isNaN(Number(numQty)) || Number(numQty) < 0)) {
      return;
    }
    if (numQty !== '' && Number(numQty) > 0) {
      const targetItem: any = cart.find(i => i.id === id);
      const avail = targetItem?.availableStock;
      if (typeof avail === 'number') {
        const factor = Number(targetItem?.fractionFactor || 1);
        const required = Number(numQty) * factor;
        if (required > avail + 0.0001) {
          toast({
            variant: 'destructive',
            title: 'Existencia insuficiente',
            description: `Solo hay ${avail} unidad(es) disponibles de ${targetItem?.name || targetItem?.sku} en esta bodega/sala.`,
          });
          return;
        }
      }
    }
    setCart(prev => prev.map(item => item.id === id ? { ...item, quantity: (numQty === '' ? '' : (numQty || 0)) as any } : item));
  };

  const removeFromCart = (id: string) => {
    setCart(prev => prev.filter(item => item.id !== id));
  };

  const handleOpenCheckout = async () => {
    if (cart.length === 0) {
      toast({ variant: "destructive", title: "Carrito vacío" });
      return;
    }

    const specialInCart = cart.filter(
      (i: any) =>
        i.isSpecialQuoteItem ||
        i.isStandby ||
        String(i.id || '').startsWith('custom-') ||
        String(i.sku || '').toUpperCase().startsWith('TEMP-')
    );
    if (specialInCart.length > 0) {
      toast({
        variant: 'destructive',
        title: 'Producto especial no facturable',
        description: `Retira los productos especiales de cotización (${specialInCart.map((x: any) => x.name || x.sku).join(', ')}) o créalos con existencia en Inventario antes de facturar.`,
      });
      return;
    }

    // Validación estricta MH para Crédito Fiscal (CCF) antes de pasar a cobro/transmisión
    if (docType === 'CCF' && ccfMhValidation && !ccfMhValidation.isReady) {
      const issues = [
        ...ccfMhValidation.formatErrors,
        ...(ccfMhValidation.missing.length > 0 ? [`Faltan: ${ccfMhValidation.missing.join(', ')}`] : []),
      ];
      toast({
        variant: 'destructive',
        title: 'Datos fiscales del cliente incompletos para Hacienda (CCF)',
        description: `${issues.join(' · ')}. Se abrió el ajuste rápido del cliente para corregirlo sin perder tu venta.`,
      });
      setQuickCustomerMode(selectedCustomer?.id ? 'edit' : 'new');
      setIsQuickCustomerModalOpen(true);
      return;
    }

    // Validar autorización de crédito antes de abrir el cobro
    if (paymentMethod === 'Credito' && creditValidation.disabled) {
      if (creditValidation.needsOverride) {
        setIsCreditAuthModalOpen(true);
      } else {
        toast({
          variant: 'destructive',
          title: 'Crédito No Permitido',
          description: creditValidation.reason,
        });
      }
      return;
    }

    const deductWh = activeWarehouse || (warehouses.length > 0 ? warehouses[0] : null);
    if (deductWh) {
      const localCatalogSource = masterCatalog.length > 0 ? masterCatalog : getOfflineCatalog().products;
      if (localCatalogSource.length > 0) {
        // Agrupar requerimiento total por SKU (soporta líneas repetidas, fracciones, combos en bloque y envases; omite servicios y bonificaciones)
        const requiredBySku = new Map<string, { qty: number; label: string }>();
        const addReq = (rawSku: string, qtyNeeded: number, label: string) => {
          const skuKey = String(rawSku || '').trim().toUpperCase();
          if (!skuKey || skuKey === 'PROMO-BONIF' || qtyNeeded <= 0) return;
          const prev = requiredBySku.get(skuKey);
          requiredBySku.set(skuKey, {
            qty: Number(((prev?.qty || 0) + qtyNeeded).toFixed(4)),
            label: prev?.label || label,
          });
        };

        for (const item of cart) {
          const skuUp = String(item.sku || '').trim().toUpperCase();
          if (skuUp === 'PROMO-BONIF' || (item as any).is_service) continue;
          const unitsSold = Number(item.quantity) || 0;
          if ((item as any).isComboBlock && Array.isArray((item as any).comboComponents)) {
            for (const comp of (item as any).comboComponents) {
              if (comp?.is_service) continue;
              const compUnits = unitsSold * (Number(comp.quantity) || 1);
              const compFactor = Number(comp.fractionFactor) || 1;
              addReq(comp.sku, compUnits * compFactor, `${comp.name || comp.sku} (Combo ${item.name})`);
              const cSup = comp.fixedSupplies;
              if (cSup && compUnits > 0 && compFactor !== 1) {
                if (cSup.packageSku) addReq(cSup.packageSku, compUnits, `Envase ${cSup.packageSku}`);
                if (cSup.capSku) addReq(cSup.capSku, compUnits, `Tapa ${cSup.capSku}`);
                if (cSup.extraSku) addReq(cSup.extraSku, compUnits, `Insumo ${cSup.extraSku}`);
              }
            }
            continue;
          }
          const localProdCheck = localCatalogSource.find(
            (p: any) => String(p.sku || '').trim().toUpperCase() === skuUp
          );
          if (localProdCheck?.is_service) continue;
          const fracFactor = Number((item as any).fractionFactor) || 1;
          addReq(item.sku, unitsSold * fracFactor, item.name || item.sku);
          const sup = (item as any).fixedSupplies;
          if (sup && unitsSold > 0 && fracFactor !== 1) {
            if (sup.packageSku) addReq(sup.packageSku, unitsSold, `Envase ${sup.packageSku}`);
            if (sup.capSku) addReq(sup.capSku, unitsSold, `Tapa ${sup.capSku}`);
            if (sup.extraSku) addReq(sup.extraSku, unitsSold, `Insumo ${sup.extraSku}`);
          }
        }

        for (const [skuUp, reqInfo] of Array.from(requiredBySku.entries())) {
          const localProd = localCatalogSource.find(
            (p: any) => String(p.sku || '').trim().toUpperCase() === skuUp
          );
          if (localProd?.is_service) continue;
          const bodegasObj = localProd?.bodegas && typeof localProd.bodegas === 'object' ? localProd.bodegas : {};
          const hasBodegas = Object.keys(bodegasObj).length > 0;
          const physical = localProd
            ? (bodegasObj[deductWh.name] !== undefined
                ? Number(bodegasObj[deductWh.name])
                : (hasBodegas ? 0 : Number(localProd.quantity || 0)))
            : 0;
          const available = physical;
          if (available + 0.0001 < reqInfo.qty) {
            toast({
              variant: "destructive",
              title: "Stock Insuficiente",
              description: `El producto "${reqInfo.label}" no tiene existencias suficientes en "${deductWh.name}". Disponible: ${physical}, Requerido: ${reqInfo.qty}. No se puede facturar.`
            });
            return;
          }
        }
      } else {
        try {
          const skusInCart = Array.from(
            new Set(
              cart.flatMap((i: any) =>
                i.isComboBlock && Array.isArray(i.comboComponents)
                  ? i.comboComponents.map((c: any) => c.sku).filter(Boolean)
                  : [i.sku]
              )
            )
          );
          const { data: dbStocks, error: stockCheckErr } = await supabase
            .from('inventory_stock')
            .select('*')
            .eq('warehouse_id', deductWh.id)
            .in('sku', skusInCart);

          if (stockCheckErr) throw stockCheckErr;

          const stockMap: Record<string, number> = {};
          (dbStocks || []).forEach(s => {
            stockMap[s.sku] = parseFloat(s.quantity) || 0;
          });

          for (const item of cart) {
            if ((item as any).isComboBlock && Array.isArray((item as any).comboComponents)) {
              for (const comp of (item as any).comboComponents) {
                const cPhysical = stockMap[comp.sku] || 0;
                const cPending = pendingIncomingQty[comp.sku] || 0;
                const cAvailable = cPhysical + cPending;
                const cFactor = Number(comp.fractionFactor) || 1;
                const cReq = Number(((Number(item.quantity) || 0) * (Number(comp.quantity) || 1) * cFactor).toFixed(4));
                if (cAvailable < cReq) {
                  toast({
                    variant: "destructive",
                    title: "Stock Insuficiente en Combo",
                    description: `El componente "${comp.name}" del combo "${item.name}" no tiene suficiente existencia en "${deductWh.name}". Disponible: ${cPhysical}, Requerido: ${cReq}.`
                  });
                  return;
                }
              }
              continue;
            }
            const physical = stockMap[item.sku] || 0;
            const pendingIncoming = pendingIncomingQty[item.sku] || 0;
            const available = physical + pendingIncoming;
            const fracFactor = Number((item as any).fractionFactor) || 1;
            const requiredStock = Number(((Number(item.quantity) || 0) * fracFactor).toFixed(4));
            if (available < requiredStock) {
              toast({ 
                variant: "destructive",
                title: "Stock Insuficiente", 
                description: `El producto "${item.name}" no tiene existencias suficientes en "${deductWh.name}". Disponible: ${physical}, Requerido: ${requiredStock} (${item.quantity} × ${(item as any).fractionText || '1/1'}). No se puede facturar.` 
              });
              return;
            }
          }
        } catch (err) {
          console.error(err);
          toast({ variant: "destructive", title: "Error de Validación", description: "No se pudo verificar el stock." });
          return;
        }
      }
    }

    setCashReceived('');
    setPaymentReference('');
    setIsCheckoutOpen(true);
  };

  const handleSaveDraft = async () => {
    if (cart.length === 0) return;
    setIsProcessing(true);
    const draftNumber = `BORR-${Math.floor(100000 + Math.random() * 900000)}`;
    const draftObject = {
      id: `draft-${Date.now()}`,
      quote_number: draftNumber,
      customer_name: customerName || 'Consumidor Final',
      seller_email: selectedSellerEmail || user?.email || 'admin@nexway.sv',
      items: cart,
      total: totalCart,
      status: 'EN_ESPERA',
      created_at: new Date().toISOString()
    };

    try {
      const { error } = await supabase
        .from('quotations')
        .insert({
          quote_number: draftNumber,
          customer_name: draftObject.customer_name,
          items: cart,
          total: totalCart,
          status: 'EN_ESPERA'
        });

      if (error) {
        console.warn('Supabase quotation insert failed, using localStorage fallback:', error.message);
      }
    } catch (err: any) {
      console.warn('Supabase quotation insert exception, saving to localStorage:', err);
    }

    // Siempre respaldar en localStorage para garantizar disponibilidad 100% libre de fallos
    if (typeof window !== 'undefined') {
      try {
        const existing = localStorage.getItem('nexway_draft_sales_list');
        const list = existing ? JSON.parse(existing) : [];
        list.unshift(draftObject);
        localStorage.setItem('nexway_draft_sales_list', JSON.stringify(list));
      } catch (e) {
        console.error('Error writing draft to localStorage:', e);
      }
    }

    toast({
      title: "Factura en Espera Guardada ⏸️",
      description: `Se guardó el borrador ${draftNumber}. Puedes recuperarlo en cualquier momento desde el botón 'Pendientes'.`
    });

    setCart([]);
    setCustomerName('');
    setCustomerEmail('');
    setIsProcessing(false);
  };

  const handleFinalizeSale = async () => {
    const payableTarget = Number(netPayableTotal.toFixed(2));

    if (paymentMethod === 'Credito' && creditValidation.disabled) {
      toast({
        variant: 'destructive',
        title: 'Crédito No Permitido',
        description: creditValidation.reason || 'El cliente no tiene crédito autorizado ni aprobación vigente de Encargado.',
      });
      if (creditValidation.needsOverride) {
        setIsCheckoutOpen(false);
        setIsCreditAuthModalOpen(true);
      }
      return;
    }

    if (paymentMethod === 'Efectivo' && (parseFloat(cashReceived) || 0) + 0.005 < payableTarget) {
      toast({ variant: "destructive", title: "Monto Insuficiente", description: `El efectivo recibido es menor al total neto a cobrar ($${payableTarget.toFixed(2)}).` });
      return;
    }

    if (paymentMethod === 'Mixto') {
      const sCash = parseFloat(splitAmounts.cash) || 0;
      const sCard = parseFloat(splitAmounts.card) || 0;
      const sTransfer = parseFloat(splitAmounts.transfer) || 0;
      const sCredit = parseFloat(splitAmounts.credit) || 0;
      const sCheque = parseFloat(splitAmounts.cheque) || 0;
      const sTotal = sCash + sCard + sTransfer + sCredit + sCheque;

      if (Math.abs(sTotal - payableTarget) > 0.01) {
        toast({
          variant: "destructive",
          title: "Pago Mixto Descuadrado",
          description: `El total asignado ($${sTotal.toFixed(2)}) debe ser igual al total neto a cobrar ($${payableTarget.toFixed(2)}).`
        });
        return;
      }

      if (sCredit > 0 && creditValidation.disabled) {
        toast({
          variant: "destructive",
          title: "Crédito No Permitido",
          description: creditValidation.reason
        });
        return;
      }
    }

    setIsProcessing(true);

    // 0. Validar bodega activa y detectar contingencia/offline ANTES de llamar a Supabase
    const deductWh = activeWarehouse || (warehouses.length > 0 ? warehouses[0] : null);
    if (!deductWh) {
      toast({ variant: "destructive", title: "Error de Bodega", description: "No hay una bodega activa o configurada." });
      setIsProcessing(false);
      return;
    }

    try {
      const isPreFacturaOnly = activeStation?.station_role === 'PREFACTURACION_ONLY';

      const needsCardLast4 =
        !isPreFacturaOnly &&
        (paymentMethod === 'Tarjeta' || (paymentMethod === 'Mixto' && (parseFloat(splitAmounts.card) || 0) > 0));
      const cleanCardLast4 = cardLast4.replace(/\D/g, '').slice(-4);
      if (needsCardLast4 && cleanCardLast4.length !== 4) {
        toast({
          variant: "destructive",
          title: "Faltan los últimos 4 dígitos",
          description: "Ingrese los últimos 4 dígitos de la tarjeta antes de finalizar el cobro."
        });
        setIsProcessing(false);
        return;
      }

      const needsTransferBank =
        !isPreFacturaOnly &&
        (paymentMethod === 'Transferencia' || (paymentMethod === 'Mixto' && (parseFloat(splitAmounts.transfer) || 0) > 0));
      const chosenBank = bankAccounts.find(b => b.id === selectedTransferBankId) || bankAccounts[0] || null;
      if (needsTransferBank && !chosenBank) {
        toast({
          variant: "destructive",
          title: "Seleccione un Banco Designado",
          description: "Debe elegir el banco destino para registrar la transferencia."
        });
        setIsProcessing(false);
        return;
      }

      const correlativeDatePart = activeShiftDateIso.replace(/-/g, '');
      const uniqueTail = `${String(Date.now()).slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
      const correlative = isPreFacturaOnly 
        ? `PRE-${correlativeDatePart}-${uniqueTail}`
        : `${docType}-${correlativeDatePart}-${uniqueTail}`;

      const selectedCust =
        selectedCustomer ||
        customers.find(c => String(c.name || '').trim().toLowerCase() === String(customerName || '').trim().toLowerCase()) ||
        null;

      const cleanPayRef = (paymentReference || transferReference || '').trim();

      const baseSplitDetails = paymentMethod === 'Mixto' ? {
        cash: parseFloat(splitAmounts.cash) || 0,
        card: parseFloat(splitAmounts.card) || 0,
        transfer: parseFloat(splitAmounts.transfer) || 0,
        credit: parseFloat(splitAmounts.credit) || 0,
        cheque: parseFloat(splitAmounts.cheque) || 0,
      } : {};

      const cardMeta = needsCardLast4 ? {
        cardLast4: cleanCardLast4,
        cardBrand: cardBrand || 'Tarjeta',
      } : {};

      const transferMeta = needsTransferBank && chosenBank ? {
        bankId: chosenBank.id,
        bankName: chosenBank.bank_name,
        bankAccount: chosenBank.account_number || '',
        transferReference: cleanPayRef || undefined,
      } : {};

      const refMeta = cleanPayRef ? { reference: cleanPayRef } : {};
      const retMeta = ivaRetention1 > 0 ? { grossTotal: Number(totalCart.toFixed(2)), ivaRetention1: Number(ivaRetention1.toFixed(2)) } : {};

      const mergedPaymentDetails = {
        ...baseSplitDetails,
        ...cardMeta,
        ...transferMeta,
        ...refMeta,
        ...retMeta,
      };
      const paymentDetails = Object.keys(mergedPaymentDetails).length > 0 ? mergedPaymentDetails : null;

      // --- RUTA DE CONTINGENCIA MH (MODELO DIFERIDO) SI NO HAY RED O HAY CONTINGENCIA MANUAL ACTIVA ---
      // Se evalúa ANTES de consultar Supabase para que funcione realmente sin internet
      const isManualContingency = Boolean(activeContingency && activeContingency.tipoContingencia !== 3);
      const isInContingencyFlow =
        (typeof window !== 'undefined' && !navigator.onLine) || isManualContingency;
      if (isInContingencyFlow) {
        const contCode: MhContingencyCode = activeContingency?.tipoContingencia || 3;
        const contReason =
          activeContingency?.motivoContingencia ||
          'Falla en el suministro de servicio de Internet del emisor';

        const offlineCorrelative = allocateOfflineStationCorrelative({
          stationName: activeStation?.name || null,
          docType: isPreFacturaOnly ? 'PRE' : docType,
          codEstableMH: (activeStation as any)?.codEstableMH || (activeStation as any)?.cod_estable_mh || null,
          codPuntoVentaMH: (activeStation as any)?.codPuntoVentaMH || (activeStation as any)?.cod_punto_venta_mh || null,
        });

        let mhAmbiente: '00' | '01' = '00';
        try {
          const cachedMh = await loadHaciendaSandboxConfig();
          if (cachedMh?.ambiente === '01') mhAmbiente = '01';
        } catch {}

        // Construir DTE diferido oficial (tipoModelo=2, tipoOperacion=2, tipoContingencia=1..5)
        const deferredDteJson = buildOfficialDteJson({
          correlative: offlineCorrelative,
          docType: docType === 'CCF' ? 'CCF' : 'FACTURA',
          total: totalCart,
          ivaRete1: ivaRetention1 || 0,
          paymentMethod,
          items: cart.map((i) => ({
            sku: i.sku,
            name: i.name,
            quantity: Number(i.quantity) || 1,
            unitPrice: Number(i.price) || 0,
          })),
          customer: selectedCust
            ? {
                name: selectedCust.name,
                nit: selectedCust.nit,
                nrc: selectedCust.nrc,
                dui: selectedCust.dui,
                giro: selectedCust.giro,
                departamento: selectedCust.departamento,
                municipio: selectedCust.municipio,
                distrito: selectedCust.distrito,
                address: selectedCust.address,
                phone: selectedCust.phone,
                email: sanitizeVisibleEmail(customerEmail || selectedCust.email),
              }
            : {
                name: customerName || 'Consumidor Final',
                email: sanitizeVisibleEmail(customerEmail),
              },
          ambiente: mhAmbiente,
          contingency: {
            tipoContingencia: contCode,
            motivoContin: contReason,
          },
        });

        const deferredCodGen = deferredDteJson.identificacion.codigoGeneracion;
        const deferredNumControl = deferredDteJson.identificacion.numeroControl;

        enqueueOfflineSale({
          correlative: offlineCorrelative,
          docType: isPreFacturaOnly ? 'PRE_FACTURA' : docType,
          customerName: customerName || (docType === 'CF' ? 'Consumidor Final' : 'Cliente CCF'),
          customerId: selectedCust ? selectedCust.id : null,
          customerEmail: customerEmail || '',
          total: payableTarget,
          paymentMethod,
          paymentDetails,
          splitAmounts: paymentMethod === 'Mixto' ? splitAmounts : undefined,
          items: cart.map((i: any) => ({
            id: i.id,
            sku: i.sku,
            name: i.name,
            price: i.price,
            originalPrice: i.originalPrice || i.price,
            quantity: Number(i.quantity) || 1,
            fractionFactor: Number(i.fractionFactor || 1),
            fixedSupplies: i.fixedSupplies,
            isComboBlock: Boolean(i.isComboBlock),
            comboComponents: i.comboComponents,
          })) as any,
          sellerEmail: sanitizeVisibleEmail(selectedSellerEmail || user?.email) || null,
          stationName: activeStation?.name || null,
          branchId: activeBranchId || null,
          warehouseId: deductWh?.id || null,
          warehouseName: deductWh?.name || null,
          codigoGeneracion: deferredCodGen,
          numeroControl: deferredNumControl,
          tipoContingencia: contCode,
          motivoContingencia: contReason,
          dteJson: deferredDteJson,
        });

        const updatedSession = addDteToActiveContingencySession({
          id: `cdte_${Date.now()}`,
          correlative: offlineCorrelative,
          tipoDoc: docType === 'CCF' ? '03' : '01',
          codigoGeneracion: deferredCodGen,
          numeroControl: deferredNumControl,
          customerName: customerName || (docType === 'CF' ? 'Consumidor Final' : 'Cliente CCF'),
          customerEmail: customerEmail || selectedCust?.email || '',
          total: payableTarget,
          createdAt: new Date().toISOString(),
          dteJson: deferredDteJson,
          status: 'PENDIENTE_EVENTO',
        });
        setActiveContingency(updatedSession);
        setOfflineQueue(getOfflineSalesQueue());

        // Descuento local inmediato anti-sobreventa (RAM + caché offline) respetando fracciones y combos
        const soldItemsForDeduct: Array<{ sku: string; quantity: number }> = [];
        cart.forEach((i: any) => {
          const uQty = Number(i.quantity) || 1;
          if (i.isComboBlock && Array.isArray(i.comboComponents)) {
            i.comboComponents.forEach((c: any) => {
              if (c?.sku) soldItemsForDeduct.push({ sku: c.sku, quantity: uQty * (Number(c.quantity) || 1) * (Number(c.fractionFactor) || 1) });
            });
          } else if (i.sku && String(i.sku).toUpperCase() !== 'PROMO-BONIF') {
            soldItemsForDeduct.push({ sku: i.sku, quantity: uQty * (Number(i.fractionFactor) || 1) });
          }
        });
        deductOfflineCatalogStock(soldItemsForDeduct, deductWh?.name || null);
        const soldBySku: Record<string, number> = {};
        soldItemsForDeduct.forEach(it => {
          const k = String(it.sku || '').trim();
          if (k) soldBySku[k] = (soldBySku[k] || 0) + it.quantity;
        });
        const whKey = deductWh?.name || null;
        setInventory(prev =>
          prev.map(p => {
            const sold = soldBySku[String(p.sku || '').trim()] || 0;
            if (sold <= 0) return p;
            const nextQty = Math.max(0, Number(((Number(p.quantity) || 0) - sold).toFixed(4)));
            const nextBodegas = p.bodegas ? { ...p.bodegas } : {};
            if (whKey && typeof nextBodegas[whKey] === 'number') {
              nextBodegas[whKey] = Math.max(0, Number((nextBodegas[whKey] - sold).toFixed(4)));
            }
            return { ...p, quantity: nextQty, bodegas: nextBodegas };
          })
        );

        const cashVal = parseFloat(cashReceived) || payableTarget;
        const changeVal = Math.max(0, Number((cashVal - payableTarget).toFixed(2)));

        setCompletedSaleData({
          correlative: offlineCorrelative,
          docType,
          total: payableTarget,
          cashReceived: paymentMethod === 'Credito' ? 0 : cashVal,
          change: paymentMethod === 'Credito' ? 0 : changeVal,
          paymentMethod,
          creditDays: paymentMethod === 'Credito' || splitCreditVal > 0 ? (parseInt(posCreditDays) || 30) : undefined,
          creditAmount: paymentMethod === 'Credito' ? payableTarget : (paymentMethod === 'Mixto' ? splitCreditVal : 0),
          customerName: customerName || (docType === 'CF' ? 'Consumidor Final' : 'Cliente CCF'),
          customerEmail: sanitizeVisibleEmail(customerEmail || selectedCust?.email),
          customerNit: selectedCust?.nit,
          customerNrc: selectedCust?.nrc,
          customerGiro: selectedCust?.giro,
          customerAddress: selectedCust?.address,
          codigoGeneracion: deferredCodGen,
          numeroControl: deferredNumControl,
          selloRecibido: '',
          fecEmi: deferredDteJson.identificacion.fecEmi,
          horEmi: deferredDteJson.identificacion.horEmi,
          isContingency: true,
          contingencyReason: contReason,
          items: [...cart]
        });

        toast({
          title: "DTE Emitido en Contingencia MH (Modelo Diferido) ⚡",
          description: `Comprobante ${offlineCorrelative} (${deferredCodGen.slice(0, 8)}...) guardado en sesión de contingencia. Transmite el Evento al volver la conexión (24h).`
        });

        setCart([]);
        setCustomerName('');
        setCustomerEmail('');
        setSelectedCustomer(null);
        setSelectedPendingSaleId(null);
        setSelectedQuoteId(null);
        setCashReceived('');
        setIsCheckoutOpen(false);
        setIsProcessing(false);
        return;
      }

      // Validar stock real en base de datos agrupado por SKU (soporta líneas duplicadas, fracciones, combos y envases; omite servicios y bonificaciones)
      const requiredDbBySku = new Map<string, { sku: string; qty: number; label: string }>();
      const addDbReq = (rawSku: string, qtyNeeded: number, label: string) => {
        const cleanSku = String(rawSku || '').trim();
        const skuUp = cleanSku.toUpperCase();
        if (!cleanSku || skuUp === 'PROMO-BONIF' || qtyNeeded <= 0) return;
        const prev = requiredDbBySku.get(skuUp);
        requiredDbBySku.set(skuUp, {
          sku: prev?.sku || cleanSku,
          qty: Number(((prev?.qty || 0) + qtyNeeded).toFixed(4)),
          label: prev?.label || label,
        });
      };

      const serviceSkusInMaster = new Set<string>(
        (masterCatalog || [])
          .filter((p: any) => Boolean(p?.is_service))
          .map((p: any) => String(p.sku || '').trim().toUpperCase())
      );

      for (const item of cart) {
        const skuUp = String(item.sku || '').trim().toUpperCase();
        if (skuUp === 'PROMO-BONIF' || (item as any).is_service || serviceSkusInMaster.has(skuUp)) continue;
        const unitsSold = Number(item.quantity) || 0;
        if ((item as any).isComboBlock && Array.isArray((item as any).comboComponents)) {
          for (const comp of (item as any).comboComponents) {
            if (comp?.is_service || serviceSkusInMaster.has(String(comp?.sku || '').trim().toUpperCase())) continue;
            const compUnits = unitsSold * (Number(comp.quantity) || 1);
            const compFactor = Number(comp.fractionFactor) || 1;
            addDbReq(comp.sku, compUnits * compFactor, `${comp.name || comp.sku} (Combo ${item.name})`);
            const cSup = comp.fixedSupplies;
            if (cSup && compUnits > 0 && compFactor !== 1) {
              if (cSup.packageSku) addDbReq(cSup.packageSku, compUnits, `Envase ${cSup.packageSku}`);
              if (cSup.capSku) addDbReq(cSup.capSku, compUnits, `Tapa ${cSup.capSku}`);
              if (cSup.extraSku) addDbReq(cSup.extraSku, compUnits, `Insumo ${cSup.extraSku}`);
            }
          }
          continue;
        }
        const fracFactor = Number((item as any).fractionFactor) || 1;
        addDbReq(item.sku, unitsSold * fracFactor, item.name || item.sku);
        const sup = (item as any).fixedSupplies;
        if (sup && unitsSold > 0 && fracFactor !== 1) {
          if (sup.packageSku) addDbReq(sup.packageSku, unitsSold, `Envase ${sup.packageSku}`);
          if (sup.capSku) addDbReq(sup.capSku, unitsSold, `Tapa ${sup.capSku}`);
          if (sup.extraSku) addDbReq(sup.extraSku, unitsSold, `Insumo ${sup.extraSku}`);
        }
      }

      const skusInCart = Array.from(requiredDbBySku.values()).map((r) => r.sku);
      const stockMap: Record<string, number> = {};
      if (skusInCart.length > 0) {
        const [{ data: dbStocks, error: stockCheckErr }, { data: dbInvFlags }] = await Promise.all([
          supabase
            .from('inventory_stock')
            .select('*')
            .eq('warehouse_id', deductWh.id)
            .in('sku', skusInCart),
          supabase.from('inventory').select('sku, is_service').in('sku', skusInCart),
        ]);
        if (stockCheckErr) throw stockCheckErr;
        (dbInvFlags || []).forEach((r: any) => {
          if (r?.is_service && r?.sku) serviceSkusInMaster.add(String(r.sku).trim().toUpperCase());
        });
        (dbStocks || []).forEach(s => {
          stockMap[s.sku] = parseFloat(s.quantity) || 0;
        });

        for (const [skuUp, reqInfo] of Array.from(requiredDbBySku.entries())) {
          if (serviceSkusInMaster.has(skuUp)) continue;
          const physical = stockMap[reqInfo.sku] || 0;
          if (physical + 0.0001 < reqInfo.qty) {
            logNexbotEvent(
              'inventory',
              'BLOQUEO_STOCK',
              { sku: reqInfo.sku, name: reqInfo.label, available: physical, requested: reqInfo.qty },
              `El sistema bloqueó una venta porque intentaron facturar ${reqInfo.qty} unidades de "${reqInfo.label}" (SKU: ${reqInfo.sku}), pero solo hay ${physical} disponibles en ${deductWh.name}.`
            );
            toast({
              variant: "destructive",
              title: "Stock Insuficiente (Bloqueado)",
              description: `No hay existencias suficientes para "${reqInfo.label}" en ${deductWh.name}. Disponible: ${physical}, Requerido: ${reqInfo.qty}.`
            });
            setIsProcessing(false);
            return;
          }
        }
      }

      // Persistir espejo de metadatos de pago (Mixto, tarjeta, banco, referencia) leyendo versión fresca
      if (paymentDetails) {
        try {
          const { data: freshPayRow } = await supabase
            .from('system_config')
            .select('value')
            .eq('key', 'sales_payment_metadata')
            .maybeSingle();
          const basePayMap =
            freshPayRow?.value && typeof freshPayRow.value === 'object'
              ? { ...(freshPayRow.value as Record<string, any>) }
              : { ...salesPaymentMeta };
          const nextMeta = { ...basePayMap, [correlative]: paymentDetails };
          setSalesPaymentMeta(nextMeta);
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('nexway_sales_payment_metadata', JSON.stringify(nextMeta));
            } catch {}
          }
          await supabase
            .from('system_config')
            .upsert({ key: 'sales_payment_metadata', value: nextMeta }, { onConflict: 'key' });
        } catch {}
      }

      let insertedSale: any = null;

      const saleHasCreditBalance =
        paymentMethod === 'Credito' || (paymentMethod === 'Mixto' && (parseFloat(splitAmounts.credit) || 0) > 0);

      const includePaymentDetailsCol = (() => {
        if (typeof window === 'undefined') return true;
        try {
          return window.sessionStorage.getItem('nexway_sales_has_payment_details_v1') !== '0';
        } catch {
          return true;
        }
      })();

      if (selectedPendingSaleId && !isPreFacturaOnly) {
        // Actualizar la Pre-Factura existente a Factura DTE formal
        const updatePayload: any = {
          correlative,
          doc_type: docType,
          customer_id: selectedCust ? selectedCust.id : null,
          total: payableTarget,
          status: saleHasCreditBalance ? 'PENDIENTE' : 'ACTIVA',
          payment_method: paymentMethod,
          ...(includePaymentDetailsCol ? { payment_details: paymentDetails } : {}),
          customer_name: customerName || (docType === 'CF' ? 'Consumidor Final' : 'Cliente CCF'),
          seller_email: sanitizeVisibleEmail(selectedSellerEmail || user?.email) || null,
          station_name: activeStation?.name || null,
          branch_id: activeBranchId || null
        };

        let { data: updatedSale, error: updateErr } = await supabase
          .from('sales')
          .update(updatePayload)
          .eq('id', selectedPendingSaleId)
          .select()
          .single();

        if (updateErr && (updateErr.message?.includes('payment_details') || updateErr.code === 'PGRST204')) {
          try { window.sessionStorage.setItem('nexway_sales_has_payment_details_v1', '0'); } catch {}
          delete updatePayload.payment_details;
          const retry = await supabase.from('sales').update(updatePayload).eq('id', selectedPendingSaleId).select().single();
          updatedSale = retry.data;
          updateErr = retry.error;
        }

        if (updateErr) throw updateErr;
        insertedSale = updatedSale;

        // Limpiar ítems anteriores y reinsertar los confirmados
        await supabase.from('sales_items').delete().eq('sale_id', selectedPendingSaleId);
      } else {
        // 1. Insert into public.sales
        const insertPayload: any = {
          correlative,
          doc_type: isPreFacturaOnly ? 'PRE_FACTURA' : docType,
          customer_id: selectedCust ? selectedCust.id : null,
          total: payableTarget,
          status: isPreFacturaOnly ? 'PENDIENTE_COBRO' : (saleHasCreditBalance ? 'PENDIENTE' : 'ACTIVA'),
          payment_method: paymentMethod,
          ...(includePaymentDetailsCol ? { payment_details: paymentDetails } : {}),
          customer_name: customerName || (docType === 'CF' ? 'Consumidor Final' : 'Cliente CCF'),
          seller_email: sanitizeVisibleEmail(selectedSellerEmail || user?.email) || null,
          station_name: activeStation?.name || null,
          branch_id: activeBranchId || null
        };

        let { data: newSale, error: saleErr } = await supabase
          .from('sales')
          .insert(insertPayload)
          .select()
          .single();

        if (saleErr && (saleErr.message?.includes('payment_details') || saleErr.code === 'PGRST204')) {
          try { window.sessionStorage.setItem('nexway_sales_has_payment_details_v1', '0'); } catch {}
          delete insertPayload.payment_details;
          const retry = await supabase.from('sales').insert(insertPayload).select().single();
          newSale = retry.data;
          saleErr = retry.error;
        }

        if (saleErr) throw saleErr;
        insertedSale = newSale;
      }

      // 2. Asegurar que los códigos de Combo Bloque existan en inventory (evita error de FK en sales_items)
      const comboBlocksInCart = cart.filter((it: any) => it.isComboBlock && it.sku);
      if (comboBlocksInCart.length > 0) {
        for (const cb of comboBlocksInCart) {
          const { error: cbErr } = await supabase
            .from('inventory')
            .upsert(
              { sku: cb.sku, name: cb.name, category: 'Combos', cost: 0, price: Number(cb.price || 0), is_service: true },
              { onConflict: 'sku' }
            );
          if (cbErr) {
            await supabase
              .from('inventory')
              .upsert(
                { sku: cb.sku, name: cb.name, category: 'Combos', cost: 0, price: Number(cb.price || 0) },
                { onConflict: 'sku' }
              );
          }
        }
      }

      // 2.1 Insert items into public.sales_items
      const itemsToInsert = cart.map(item => {
        const skuUp = String(item.sku || '').trim().toUpperCase();
        const hasSpecial = selectedCustomer && (clientPricesMap[item.sku] !== undefined || clientPricesMap[skuUp] !== undefined);
        return {
          sale_id: insertedSale.id,
          sku: item.sku,
          quantity: Number(item.quantity) || 0,
          price: item.price,
          subtotal: (Number(item.quantity) || 0) * item.price,
          price_list_id: hasSpecial ? selectedCustomer.price_list_id : null
        };
      });

      const { error: itemsErr } = await supabase
        .from('sales_items')
        .insert(itemsToInsert);

      if (itemsErr) throw itemsErr;

      if (isPreFacturaOnly) {
        toast({
          title: "Pre-Factura Creada 📋",
          description: `El vale ${correlative} fue guardado en la cola para ser cobrado en la Caja Principal.`
        });
        setCart([]);
        setCustomerName('');
        setCustomerEmail('');
        setSelectedCustomer(null);
        setCashReceived('');
        setIsCheckoutOpen(false);
        await loadBillingData();
        setIsProcessing(false);
        return;
      }

      // 3. Update Inventory Stock and Kardex Atomically (incluyendo envases/tapas vinculados a cada medida de fracción)
      if (deductWh) {
        const runningStock: Record<string, number> = { ...stockMap };
        const stockUpdatesMap = new Map<string, { action: string; sku: string; warehouse_id: string; quantity: number }>();
        const kardexInserts: any[] = [];

        // Precargar existencias en bodega de los envases vinculados y componentes de combo que no estuvieran en stockMap
        const supplySkusNeeded = new Set<string>();
        for (const item of cart) {
          const sup = (item as any).fixedSupplies;
          if (sup?.packageSku && runningStock[sup.packageSku] === undefined) supplySkusNeeded.add(sup.packageSku);
          if (sup?.capSku && runningStock[sup.capSku] === undefined) supplySkusNeeded.add(sup.capSku);
          if (sup?.extraSku && runningStock[sup.extraSku] === undefined) supplySkusNeeded.add(sup.extraSku);
          const comboComps = (item as any).comboComponents;
          if (Array.isArray(comboComps)) {
            comboComps.forEach((comp: any) => {
              if (comp?.sku && runningStock[comp.sku] === undefined) supplySkusNeeded.add(comp.sku);
              const cSup = comp?.fixedSupplies;
              if (cSup?.packageSku && runningStock[cSup.packageSku] === undefined) supplySkusNeeded.add(cSup.packageSku);
              if (cSup?.capSku && runningStock[cSup.capSku] === undefined) supplySkusNeeded.add(cSup.capSku);
              if (cSup?.extraSku && runningStock[cSup.extraSku] === undefined) supplySkusNeeded.add(cSup.extraSku);
            });
          }
        }
        if (supplySkusNeeded.size > 0) {
          const { data: supStockRows } = await supabase
            .from('inventory_stock')
            .select('sku, quantity')
            .eq('warehouse_id', deductWh.id)
            .in('sku', Array.from(supplySkusNeeded));
          (supStockRows || []).forEach((r: any) => {
            runningStock[r.sku] = parseFloat(r.quantity) || 0;
          });
        }

        const masterCostBySku = new Map<string, number>();
        (masterCatalog || []).forEach((p: any) => {
          if (p?.sku) masterCostBySku.set(String(p.sku).trim().toUpperCase(), Number(p.cost || 0));
        });

        const applyDeduction = (sku: string, deductQty: number, movementType: string, unitCost: number) => {
          const skuUp = String(sku || '').trim().toUpperCase();
          if (!skuUp || skuUp === 'PROMO-BONIF' || serviceSkusInMaster.has(skuUp) || deductQty <= 0) return;
          const prev = runningStock[sku] || 0;
          const next = Number((prev - deductQty).toFixed(4));
          runningStock[sku] = next;
          stockUpdatesMap.set(sku, {
            action: 'UPSERT',
            sku,
            warehouse_id: deductWh.id,
            quantity: next,
          });
          kardexInserts.push({
            sku,
            movement_type: movementType,
            location: deductWh.name,
            document_ref: correlative,
            qty_in: 0,
            qty_out: deductQty,
            balance: next,
            unit_cost: Number(unitCost || masterCostBySku.get(skuUp) || 0),
          });
        };

        for (const item of cart) {
          const unitsSold = Number(item.quantity) || 0;
          const comboComps = (item as any).comboComponents;

          if ((item as any).isComboBlock && Array.isArray(comboComps) && comboComps.length > 0) {
            for (const comp of comboComps) {
              const compUnits = Number((unitsSold * (Number(comp.quantity) || 1)).toFixed(4));
              const compFactor = Number(comp.fractionFactor) || 1;
              const compQty = Number((compUnits * compFactor).toFixed(4));
              const compSkuUp = String(comp.sku || '').trim().toUpperCase();
              const compRealCost = Number(comp.cost || masterCostBySku.get(compSkuUp) || 0);
              if (comp.sku && compQty > 0) {
                applyDeduction(comp.sku, compQty, 'FACTURA_COMBO', compRealCost);
              }
              const cSup = comp.fixedSupplies;
              if (cSup && compUnits > 0 && compFactor !== 1) {
                if (cSup.packageSku) applyDeduction(cSup.packageSku, compUnits, 'ENVASE_FRACCION', Number(cSup.packageCost || 0));
                if (cSup.capSku) applyDeduction(cSup.capSku, compUnits, 'ENVASE_FRACCION', Number(cSup.capCost || 0));
                if (cSup.extraSku) applyDeduction(cSup.extraSku, compUnits, 'ENVASE_FRACCION', Number(cSup.extraCost || 0));
              }
            }
            continue;
          }

          const fracFactor = Number((item as any).fractionFactor) || 1;
          const qty = Number((unitsSold * fracFactor).toFixed(4));
          const itemSkuUp = String(item.sku || '').trim().toUpperCase();
          const itemRealCost = Number((item as any).cost || masterCostBySku.get(itemSkuUp) || 0);

          applyDeduction(item.sku, qty, 'FACTURA', itemRealCost);

          // Descontar automáticamente envase / tapa / complemento vinculado a la medida de fracción vendida
          const sup = (item as any).fixedSupplies;
          if (sup && unitsSold > 0 && fracFactor !== 1) {
            if (sup.packageSku) {
              applyDeduction(sup.packageSku, unitsSold, 'ENVASE_FRACCION', Number(sup.packageCost || 0));
            }
            if (sup.capSku) {
              applyDeduction(sup.capSku, unitsSold, 'ENVASE_FRACCION', Number(sup.capCost || 0));
            }
            if (sup.extraSku) {
              applyDeduction(sup.extraSku, unitsSold, 'ENVASE_FRACCION', Number(sup.extraCost || 0));
            }
          }
        }

        const stockUpdates = Array.from(stockUpdatesMap.values());
        const canUseInvRpc = (() => {
          if (typeof window === 'undefined') return true;
          try {
            return window.sessionStorage.getItem('nexway_rpc_inv_tx_v1') !== '0';
          } catch {
            return true;
          }
        })();

        let rpcSucceeded = false;
        if (canUseInvRpc) {
          try {
            const { error: rpcErr } = await supabase.rpc('process_inventory_transaction', {
              p_stock_updates: stockUpdates,
              p_kardex_inserts: kardexInserts
            });
            if (rpcErr) {
              if (rpcErr.code === 'PGRST202' || String(rpcErr.message || '').includes('Could not find the function')) {
                try { window.sessionStorage.setItem('nexway_rpc_inv_tx_v1', '0'); } catch {}
              }
              throw rpcErr;
            }
            rpcSucceeded = true;
          } catch (rpcFallbackErr) {
            console.warn('RPC process_inventory_transaction fallback execution:', rpcFallbackErr);
          }
        }
        if (!rpcSucceeded) {
          await Promise.all([
            ...stockUpdates.map((update) =>
              supabase.from('inventory_stock').upsert(
                { sku: update.sku, warehouse_id: update.warehouse_id, quantity: update.quantity },
                { onConflict: 'sku,warehouse_id' }
              )
            ),
            ...(kardexInserts.length > 0 ? [supabase.from('kardex').insert(kardexInserts)] : []),
          ]);
        }
      }

      // Marcar cotización / pre-factura como FACTURADA con traza CRM unificada (actualizando status y estado_comercial)
      // Si selectedQuoteId se perdió en un reinicio anterior, también intenta detectar coincidencia exacta por cliente + SKUs/cantidades
      let invoicedQuoteId: string | null = selectedQuoteId;
      if (!invoicedQuoteId && quotationsList.length > 0 && cart.length > 0) {
        const activeCustLower = String(customerName || selectedCustomer?.name || '').trim().toLowerCase();
        const cartSig = [...cart]
          .map((it) => `${String(it.sku || '').trim().toUpperCase()}:${Number(it.quantity || 0)}`)
          .sort()
          .join('|');
        const matchedPending = quotationsList.find((q) => {
          if (q.isPreFacturaSale) return false;
          const qCust = String(q.customer_name || '').trim().toLowerCase();
          if (!activeCustLower || qCust !== activeCustLower) return false;
          const qItems = Array.isArray(q.items) ? q.items : [];
          if (qItems.length !== cart.length) return false;
          const qSig = [...qItems]
            .map((it: any) => `${String(it.sku || '').trim().toUpperCase()}:${Number(it.quantity || 0)}`)
            .sort()
            .join('|');
          return qSig === cartSig;
        });
        if (matchedPending?.id) {
          invoicedQuoteId = matchedPending.id;
        }
      }

      if (invoicedQuoteId) {
        let markedByApi = false;
        try {
          const apiRes = await callQuoteActionApi({
            action: 'MARK_INVOICED',
            quoteId: invoicedQuoteId,
            converted_invoice_id: correlative,
          });
          markedByApi = Boolean((apiRes as any)?.ok === true);
        } catch {
          markedByApi = false;
        }
        // Si el endpoint API falló o no devolvió ok: true, ejecutar fallback directo progresivo en Supabase
        if (!markedByApi) {
          try {
            const { error: updBothErr } = await supabase
              .from('quotations')
              .update({ status: 'FACTURADA', estado_comercial: 'FACTURADA' })
              .eq('id', invoicedQuoteId);
            if (updBothErr) {
              await supabase
                .from('quotations')
                .update({ status: 'FACTURADA' })
                .eq('id', invoicedQuoteId);
            }
          } catch {
            await supabase
              .from('quotations')
              .update({ status: 'FACTURADA' })
              .eq('id', invoicedQuoteId);
          }
        }
        setQuotationsList((prev) => prev.filter((q) => q.id !== invoicedQuoteId));
        setSelectedQuoteId(null);
        if (typeof window !== 'undefined') {
          localStorage.removeItem('billing_draft_quote_id');
        }
        await fetchQuotations();
      }

      // Envío DTE unificado (PDF + JSON) — ahorra cuota omitiendo CF sin correo del cliente
      const cleanCustomerEmail = String(customerEmail || '').trim();
      if (cleanCustomerEmail && cleanCustomerEmail.includes('@')) {
        void sendDocumentEmailClient({
          to: cleanCustomerEmail,
          docCategory: 'DTE_VENTA',
          docType,
          correlative,
          customerName: customerName || (docType === 'CF' ? 'Consumidor Final' : 'Cliente CCF'),
          customerNit: selectedCustomer?.nit || undefined,
          customerNrc: selectedCustomer?.nrc || undefined,
          paymentMethod,
          total: totalCart,
          items: cart.map(i => ({
            sku: i.sku,
            name: i.name,
            quantity: Number(i.quantity) || 0,
            price: i.price,
          })),
        }).catch(() => {});
      }

      const cashVal = parseFloat(cashReceived) || payableTarget;
      const changeVal = Math.max(0, Number((cashVal - payableTarget).toFixed(2)));

      if (paymentMethod === 'Efectivo') {
        processChange(payableTarget, cashVal);
      }

      // 4. Registro Contable Automático en Journal (Partida Doble Balanceada incluyendo Retención 1% IVA y COGS real)
      const gravada = Number((totalCart / 1.13).toFixed(2));
      const ivaDebito = Number((totalCart - gravada).toFixed(2));
      const reteAmt = Number((ivaRetention1 || 0).toFixed(2));

      const journalLines: any[] = [];
      if (paymentMethod === 'Efectivo') {
        journalLines.push({ account_code: '1101', account_name: 'Efectivo y Equivalentes de Efectivo', debit: payableTarget, credit: 0 });
      } else if (paymentMethod === 'Tarjeta' || paymentMethod === 'Transferencia') {
        journalLines.push({ account_code: '1102', account_name: chosenBank ? `Bancos - ${chosenBank.bank_name}` : 'Bancos e Instituciones Financieras', debit: payableTarget, credit: 0 });
      } else if (paymentMethod === 'Credito') {
        journalLines.push({ account_code: '1103', account_name: 'Cuentas por Cobrar Clientes', debit: payableTarget, credit: 0 });
      } else if (paymentMethod === 'Cheque') {
        journalLines.push({ account_code: '1101', account_name: 'Efectivo y Equivalentes (Cheques)', debit: payableTarget, credit: 0 });
      } else if (paymentMethod === 'Mixto') {
        const sCash = parseFloat(splitAmounts.cash) || 0;
        const sCard = parseFloat(splitAmounts.card) || 0;
        const sTransfer = parseFloat(splitAmounts.transfer) || 0;
        const sCredit = parseFloat(splitAmounts.credit) || 0;
        const sCheque = parseFloat(splitAmounts.cheque) || 0;

        if (sCash > 0) journalLines.push({ account_code: '1101', account_name: 'Efectivo y Equivalentes (Caja)', debit: sCash, credit: 0 });
        if (sCard + sTransfer > 0) journalLines.push({ account_code: '1102', account_name: 'Bancos (POS / Transferencia)', debit: sCard + sTransfer, credit: 0 });
        if (sCredit > 0) journalLines.push({ account_code: '1103', account_name: 'Cuentas por Cobrar Clientes', debit: sCredit, credit: 0 });
        if (sCheque > 0) journalLines.push({ account_code: '1101', account_name: 'Efectivo y Equivalentes (Cheques)', debit: sCheque, credit: 0 });
      }

      if (reteAmt > 0) {
        journalLines.push({
          account_code: '1106',
          account_name: 'IVA Retenido 1% por Cobrar (Gran Contribuyente)',
          debit: reteAmt,
          credit: 0,
        });
      }

      // Créditos Fiscales / Ingresos
      journalLines.push({ account_code: '2102', account_name: 'IVA Débito Fiscal (13%)', debit: 0, credit: ivaDebito });
      journalLines.push({ account_code: '4101', account_name: 'Ventas de Mercadería Gravadas', debit: 0, credit: gravada });

      // Costo de Ventas automático (5101 Debe vs 1105 Haber) sobre costo real de masterCatalog + fracciones + combos + envases
      let totalCogs = 0;
      const catalogPool = masterCatalog.length > 0 ? masterCatalog : inventory;
      const cogsLookup = new Map<string, number>();
      catalogPool.forEach((p: any) => {
        if (p?.sku) cogsLookup.set(String(p.sku).trim().toUpperCase(), Number(p.cost || 0));
      });
      for (const ci of cart) {
        const qtySold = Number(ci.quantity) || 0;
        if (qtySold <= 0) continue;
        if ((ci as any).isComboBlock && Array.isArray((ci as any).comboComponents)) {
          for (const comp of (ci as any).comboComponents) {
            const cSkuUp = String(comp.sku || '').trim().toUpperCase();
            const cCost = Number(comp.cost || cogsLookup.get(cSkuUp) || 0);
            const cQty = qtySold * (Number(comp.quantity) || 1) * (Number(comp.fractionFactor) || 1);
            if (cCost > 0 && cQty > 0) totalCogs += cCost * cQty;
          }
          continue;
        }
        const skuUp = String(ci.sku || '').trim().toUpperCase();
        const unitCost = Number((ci as any).cost || cogsLookup.get(skuUp) || 0);
        const fracFactor = Number((ci as any).fractionFactor || 1);
        const supCost = fracFactor !== 1 ? Number((ci as any).suppliesCost || 0) : 0;
        if (unitCost > 0) {
          totalCogs += unitCost * qtySold * fracFactor;
        }
        if (supCost > 0) {
          totalCogs += supCost * qtySold;
        }
      }
      totalCogs = Number(totalCogs.toFixed(2));
      if (totalCogs > 0) {
        journalLines.push({ account_code: '5101', account_name: 'Costo de Mercadería Vendida', debit: totalCogs, credit: 0 });
        journalLines.push({ account_code: '1105', account_name: 'Inventarios de Mercadería', debit: 0, credit: totalCogs });
      }

      try {
        const jRes = await postDoubleEntryJournal({
          description: `Venta POS [${correlative}] - ${customerName || 'Consumidor Final'} (${paymentMethod})`,
          amount: totalCart,
          type: 'Avanzado',
          branchId: activeBranchId || null,
          lines: journalLines
        });
        if (!jRes.success) {
          toast({
            variant: 'destructive',
            title: 'Aviso Contable',
            description: `La venta ${correlative} se guardó, pero el asiento contable fue rechazado: ${jRes.error?.message || 'Período contable cerrado o descuadre.'}`,
          });
        }
      } catch (jErr) {
        console.warn('Error al registrar partida contable en journal:', jErr);
      }

      // 5. Transmisión automática DTE MH v2.0 (Simulador Interno / MH Pruebas / MH Producción)
      let dteTransmitSummary: {
        dteEstado?: 'PROCESADO' | 'RECHAZADO' | 'ERROR';
        selloRecibido?: string | null;
        codigoGeneracion?: string | null;
        numeroControl?: string | null;
        fecEmi?: string | null;
        horEmi?: string | null;
        ambiente?: '00' | '01';
        dteJson?: any | null;
        dteObservaciones?: string[];
      } = {};

      try {
        const [mhConfig, companyCfgRes] = await Promise.all([
          loadHaciendaSandboxConfig(),
          supabase.from('system_config').select('value').eq('key', 'company_profile').maybeSingle(),
        ]);

        if (mhConfig.enabled && mhConfig.autoTransmit) {
          const dteJson = buildOfficialDteJson({
            saleId: insertedSale?.id || null,
            correlative,
            docType: docType === 'CCF' ? 'CCF' : 'FACTURA',
            total: totalCart,
            ivaRete1: ivaRetention1 || 0,
            paymentMethod,
            items: cart.map((i) => ({
              sku: i.sku,
              name: i.name,
              quantity: Number(i.quantity) || 1,
              unitPrice: Number(i.price) || 0,
            })),
            customer: selectedCust
              ? {
                  name: selectedCust.name,
                  nit: selectedCust.nit,
                  nrc: selectedCust.nrc,
                  dui: selectedCust.dui,
                  giro: selectedCust.giro,
                  codActividad: selectedCust.cod_actividad || selectedCust.codActividad,
                  descActividad: selectedCust.desc_actividad || selectedCust.giro,
                  departamento: selectedCust.departamento,
                  municipio: selectedCust.municipio,
                  distrito: selectedCust.distrito,
                  address: selectedCust.address,
                  phone: selectedCust.phone,
                  email: sanitizeVisibleEmail(customerEmail || selectedCust.email),
                }
              : {
                  name: customerName || 'Consumidor Final',
                  email: sanitizeVisibleEmail(customerEmail),
                },
            company: companyCfgRes?.data?.value || null,
            ambiente: mhConfig.ambiente,
            codEstableMH: mhConfig.codEstableMH,
            codPuntoVentaMH: mhConfig.codPuntoVentaMH,
          });

          const txRes = await transmitDteViaSandbox({
            dteJson,
            baseUrl: mhConfig.baseUrl,
            ambiente: mhConfig.ambiente,
          });

          const estado: 'PROCESADO' | 'RECHAZADO' | 'ERROR' =
            txRes?.estado === 'PROCESADO'
              ? 'PROCESADO'
              : txRes?.estado === 'RECHAZADO'
              ? 'RECHAZADO'
              : 'ERROR';

          const finalDteJson = txRes?.dteJson || dteJson;
          const finalCodGen =
            txRes?.codigoGeneracion ||
            finalDteJson?.identificacion?.codigoGeneracion ||
            dteJson.identificacion.codigoGeneracion;
          const finalNumControl =
            txRes?.numeroControl ||
            finalDteJson?.identificacion?.numeroControl ||
            dteJson.identificacion.numeroControl;
          const finalSello = txRes?.selloRecibido || finalDteJson?.selloRecepcionMH || null;

          await appendDteTransmission({
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            saleId: insertedSale?.id || null,
            correlative,
            tipoDte: docType === 'CCF' ? '03' : '01',
            docTypeLabel: docType === 'CCF' ? 'CCF (03)' : 'Factura (01)',
            numeroControl: finalNumControl,
            codigoGeneracion: finalCodGen,
            estado,
            selloRecibido: finalSello,
            fhaRecibido: txRes?.fhaRecibido || null,
            codigoMsg: txRes?.codigoMsg || null,
            descripcionMsg: txRes?.descripcionMsg || null,
            observaciones: Array.isArray(txRes?.observaciones) ? txRes.observaciones : [],
            customerName: customerName || (docType === 'CF' ? 'Consumidor Final' : 'Cliente CCF'),
            total: totalCart,
            ambiente: mhConfig.ambiente,
            signedJws: txRes?.signedJws || null,
            dteJson: finalDteJson,
            createdAt: new Date().toISOString(),
          });

          dteTransmitSummary = {
            dteEstado: estado,
            selloRecibido: finalSello,
            codigoGeneracion: finalCodGen,
            numeroControl: finalNumControl,
            fecEmi: finalDteJson?.identificacion?.fecEmi || dteJson.identificacion.fecEmi,
            horEmi: finalDteJson?.identificacion?.horEmi || dteJson.identificacion.horEmi,
            ambiente: mhConfig.ambiente,
            dteJson: finalDteJson,
            dteObservaciones: Array.isArray(txRes?.observaciones) ? txRes.observaciones : [],
          };

          if (estado === 'PROCESADO') {
            toast({
              title: 'Sello MH Recibido (Sandbox)',
              description: `Sello: ${txRes.selloRecibido}`,
            });
          } else {
            toast({
              variant: 'destructive',
              title: 'DTE Rechazado por Sandbox MH',
              description:
                (txRes?.observaciones && txRes.observaciones[0]) ||
                txRes?.descripcionMsg ||
                'Revisa el historial en Contabilidad → Hacienda e IVA (MH).',
            });
          }
        }
      } catch (mhErr) {
        console.warn('Error en transmisión Sandbox MH (venta guardada correctamente):', mhErr);
      }

      // Registrar auditoría si hubo autorización excepcional de exceso de crédito
      if (creditOverrideAuth && (paymentMethod === 'Credito' || splitCreditVal > 0)) {
        logCreditOverrideAudit({
          ...creditOverrideAuth,
          id: `ov-${Date.now()}`,
          correlative,
        }).catch(() => {});
      }

      // Desplegar Modal de Venta Completada
      const completedPayload = {
        correlative,
        docType,
        total: totalCart,
        cashReceived: paymentMethod === 'Credito' ? 0 : cashVal,
        change: paymentMethod === 'Credito' ? 0 : changeVal,
        paymentMethod,
        creditDays: paymentMethod === 'Credito' || splitCreditVal > 0 ? (parseInt(posCreditDays) || 30) : undefined,
        creditAmount: paymentMethod === 'Credito' ? totalCart : (paymentMethod === 'Mixto' ? splitCreditVal : 0),
        creditAuthorizedBy: creditOverrideAuth?.authorizedByName,
        creditAuthReason: creditOverrideAuth?.reason,
        customerName: customerName || (docType === 'CF' ? 'Consumidor Final' : 'Cliente CCF'),
        customerEmail: customerEmail || selectedCustomer?.email || cashConfig?.catchAllEmail || '',
        customerNit: selectedCustomer?.nit,
        customerNrc: selectedCustomer?.nrc,
        customerGiro: selectedCustomer?.giro,
        customerAddress: selectedCustomer?.address,
        customerPhone: selectedCustomer?.phone,
        items: [...cart],
        ...dteTransmitSummary
      };
      setCompletedSaleData(completedPayload);

      // Impresión rápida automática según impresora predeterminada configurada en Gerencia
      if (!isPreFacturaOnly) {
        const printerCfg = getCachedDefaultPrinterSettings();
        if (printerCfg.autoPrintOnSale) {
          loadPrintBranding('billing')
            .then(branding => {
              const html = buildInvoiceDocumentHtml({
                branding,
                paperSize: printerCfg.paperSize || '80mm',
                correlative: completedPayload.correlative,
                docType: completedPayload.docType,
                customerName: completedPayload.customerName,
                customerNit: completedPayload.customerNit,
                customerNrc: completedPayload.customerNrc,
                customerGiro: completedPayload.customerGiro,
                customerAddress: completedPayload.customerAddress,
                customerPhone: completedPayload.customerPhone,
                customerEmail: completedPayload.customerEmail,
                codigoGeneracion: completedPayload.codigoGeneracion || undefined,
                numeroControl: completedPayload.numeroControl || undefined,
                selloRecibido: completedPayload.selloRecibido || undefined,
                fecEmi: completedPayload.fecEmi || undefined,
                horEmi: completedPayload.horEmi || undefined,
                ambiente: completedPayload.ambiente || '00',
                paymentMethod: completedPayload.paymentMethod,
                total: completedPayload.total,
                cashReceived: completedPayload.cashReceived,
                change: completedPayload.change,
                creditDays: completedPayload.creditDays,
                creditAmount: completedPayload.creditAmount,
                creditAuthorizedBy: completedPayload.creditAuthorizedBy,
                creditAuthReason: completedPayload.creditAuthReason,
                items: completedPayload.items.map((it: any) => ({
                  sku: it.sku,
                  name: it.name,
                  quantity: Number(it.quantity) || 1,
                  price: Number(it.price) || 0,
                })),
              });
              printHtmlDocument(html, `${completedPayload.docType} ${completedPayload.correlative}`);
            })
            .catch(err => console.warn('Auto-impresión rápida omitida:', err));
        }
      }

      toast({ title: "Venta Registrada Exitosamente", description: `DTE: ${correlative}` });

      // Enviar automáticamente a Ruta de Motociclista en CRM si el cajero activó el despacho
      if (sendToMotoRoute && selectedCustomer && !isPreFacturaOnly) {
        enqueueInvoiceToMotoRoute({
          correlative,
          total: totalCart,
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.name,
          customerAddress: selectedCustomer.address || '',
          customerPhone: selectedCustomer.phone || '',
          customerObject: selectedCustomer,
          motoId: motoRouteUnitId || undefined,
          priority: motoRoutePriority,
        })
          .then((res) => {
            if (res.ok) {
              toast({
                title: '🏍️ Enviado a Ruta de Motociclista',
                description: `${selectedCustomer.name} agregado a ${res.motoName || 'ruta activa'} (${motoRoutePriority}). La línea sugerida por carretera ya está disponible en /crm.`,
              });
            } else if (res.needsCoords) {
              toast({
                title: '📍 Cliente sin GPS guardado',
                description: `La factura ${correlative} aparece en "Facturas del Día" dentro de CRM → Motociclistas para ubicarlo en el mapa en 1 clic.`,
              });
            }
          })
          .catch(() => {});
      }
      // Descontar inmediatamente del catálogo local en memoria y localStorage para respuesta instantánea en la siguiente venta
      const soldSnapshot = [...cart];
      const whNameForDeduct = activeWarehouse?.name || warehouses[0]?.name || null;
      try {
        deductOfflineCatalogStock(
          soldSnapshot.map((i) => ({
            sku: i.sku,
            quantity: Number(((Number(i.quantity) || 0) * (Number((i as any).fractionFactor) || 1)).toFixed(4)),
          })),
          whNameForDeduct
        );
      } catch {}
      // Agregar descuentos reales por SKU (incluye líneas repetidas, fracciones, combos y envases/insumos fijos)
      const deductedBySku = new Map<string, number>();
      soldSnapshot.forEach((line: any) => {
        const lineQty = Number(line.quantity) || 0;
        if (line.isComboBlock && Array.isArray(line.comboComponents) && line.comboComponents.length > 0) {
          line.comboComponents.forEach((comp: any) => {
            const cSku = String(comp.sku || '').trim().toUpperCase();
            if (!cSku) return;
            const cQty = lineQty * (Number(comp.quantity) || 1) * (Number(comp.fractionFactor) || 1);
            deductedBySku.set(cSku, Number(((deductedBySku.get(cSku) || 0) + cQty).toFixed(4)));
            if (Array.isArray(comp.fixedSupplies)) {
              comp.fixedSupplies.forEach((sup: any) => {
                const sSku = String(sup.sku || '').trim().toUpperCase();
                if (!sSku) return;
                const sQty = lineQty * (Number(comp.quantity) || 1) * (Number(sup.quantity) || 1);
                deductedBySku.set(sSku, Number(((deductedBySku.get(sSku) || 0) + sQty).toFixed(4)));
              });
            }
          });
        } else {
          const skuUp = String(line.sku || '').trim().toUpperCase();
          if (skuUp && skuUp !== 'PROMO-BONIF') {
            const q = lineQty * (Number(line.fractionFactor) || 1);
            deductedBySku.set(skuUp, Number(((deductedBySku.get(skuUp) || 0) + q).toFixed(4)));
          }
          if (Array.isArray(line.fixedSupplies)) {
            line.fixedSupplies.forEach((sup: any) => {
              const sSku = String(sup.sku || '').trim().toUpperCase();
              if (!sSku) return;
              const sQty = lineQty * (Number(sup.quantity) || 1);
              deductedBySku.set(sSku, Number(((deductedBySku.get(sSku) || 0) + sQty).toFixed(4)));
            });
          }
        }
      });

      setMasterCatalog((prev) =>
        prev.map((p) => {
          const soldQty = deductedBySku.get(String(p.sku || '').trim().toUpperCase());
          if (!soldQty || soldQty <= 0) return p;
          const nextQty = Math.max(0, Number((Number(p.quantity || 0) - soldQty).toFixed(4)));
          const nextBodegas = p.bodegas && typeof p.bodegas === 'object' ? { ...p.bodegas } : {};
          if (whNameForDeduct && nextBodegas[whNameForDeduct] !== undefined) {
            nextBodegas[whNameForDeduct] = Math.max(0, Number((Number(nextBodegas[whNameForDeduct]) - soldQty).toFixed(4)));
          }
          return { ...p, quantity: nextQty, bodegas: nextBodegas };
        })
      );

      setSendToMotoRoute(false);
      setMotoRoutePriority('NORMAL');
      setCart([]);
      setCustomerName('');
      setCustomerEmail('');
      setSelectedCustomer(null);
      setCreditOverrideAuth(null);
      setSelectedPendingSaleId(null);
      setCashReceived('');
      setSplitAmounts({
        cash: '',
        card: '',
        transfer: '',
        credit: '',
        cheque: ''
      });
      setCardLast4('');
      setTransferReference('');
      setIsCheckoutOpen(false);
      // Sincronizar historial y saldos en segundo plano sin trabar la caja
      loadBillingData().catch(() => {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('nexway:inventory-updated'));
      }

    } catch (err: any) {
      console.error(err);
      toast({ variant: "destructive", title: "Error al procesar venta", description: err.message });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleProcessAdjustment = async (type: 'CREDITO' | 'DEBITO') => {
    if (!adjustmentForm.refDoc || !adjustmentForm.reason || adjustmentForm.items.length === 0) {
      toast({ variant: "destructive", title: "Faltan Datos", description: "Complete documento de referencia, motivo y productos." });
      return;
    }

    const totalAdjustment = Number(
      adjustmentForm.items.reduce((acc, i) => acc + ((Number(i.price) || 0) * (Number(i.quantity) || 0)), 0).toFixed(2)
    );
    if (totalAdjustment <= 0) {
      toast({ variant: "destructive", title: "Monto inválido", description: "El monto total de la nota fiscal debe ser mayor a $0.00." });
      return;
    }

    // Exigir PIN de Encargado / Admin a operadores no administradores
    if (!isUserAdmin) {
      const pinInput = typeof window !== 'undefined'
        ? window.prompt(`Se requiere PIN de Encargado o Administrador para emitir esta Nota de ${type === 'CREDITO' ? 'Crédito' : 'Débito'} ($${totalAdjustment.toFixed(2)}):`)
        : '';
      if (!pinInput || pinInput.trim().length < 4) {
        toast({ variant: 'destructive', title: 'Autorización cancelada', description: 'Se requiere PIN de supervisor para emitir notas fiscales.' });
        return;
      }
      const pinCheck = await verifySecurityPin(pinInput.trim(), undefined, { requireSupervisorOnly: true });
      if (!pinCheck.valid) {
        toast({ variant: 'destructive', title: 'PIN de Encargado inválido', description: pinCheck.error || 'No se autorizó emitir la nota fiscal.' });
        return;
      }
    }

    setIsProcessing(true);
    const table_name = type === 'CREDITO' ? 'credit_notes' : 'debit_notes';
    const targetWh = activeWarehouse || (warehouses.length > 0 ? warehouses[0] : null);

    // Detectar si el motivo es puramente financiero (descuentos, bonificaciones, mora, flete, diferencia de precio) => NO mover inventario físico
    const reasonLower = String(adjustmentForm.reason || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const isFinancialOnlyAdjustment =
      reasonLower.includes('descuento') ||
      reasonLower.includes('bonificac') ||
      reasonLower.includes('interes') ||
      reasonLower.includes('mora') ||
      reasonLower.includes('diferencia de precio') ||
      reasonLower.includes('flete') ||
      reasonLower.includes('transporte') ||
      reasonLower.includes('ajuste de precio');
    const affectsStock = !isFinancialOnlyAdjustment;

    try {
      // Buscar factura origen y validar que NC no exceda el total disponible (descontando NC previas emitidas)
      const { data: matchedSale } = await supabase
        .from('sales')
        .select('*')
        .eq('correlative', adjustmentForm.refDoc)
        .maybeSingle();

      if (type === 'CREDITO' && matchedSale) {
        const origTotal = Number(matchedSale.total || 0);
        const { data: prevNcs } = await supabase
          .from('credit_notes')
          .select('total, status')
          .eq('ref_doc', adjustmentForm.refDoc);
        const alreadyCredited = (prevNcs || [])
          .filter((n: any) => String(n.status || '').toUpperCase() !== 'ANULADA')
          .reduce((sum: number, n: any) => sum + (Number(n.total) || 0), 0);
        const maxRemaining = Number(Math.max(0, origTotal - alreadyCredited).toFixed(2));
        if (totalAdjustment > maxRemaining + 0.01) {
          toast({
            variant: 'destructive',
            title: 'Monto excede la factura original',
            description: `La factura ${adjustmentForm.refDoc} ($${origTotal.toFixed(2)}) ya tiene $${alreadyCredited.toFixed(2)} en NC emitidas. Máximo acreditable: $${maxRemaining.toFixed(2)}.`,
          });
          setIsProcessing(false);
          return;
        }
      }

      // Si es nota de débito CON movimiento físico de mercadería, validar stock estricto
      if (type === 'DEBITO' && affectsStock && targetWh) {
        const skus = adjustmentForm.items.map(i => i.sku).filter(Boolean);
        const { data: dbStocks } = await supabase
          .from('inventory_stock')
          .select('sku, quantity')
          .eq('warehouse_id', targetWh.id)
          .in('sku', skus);
        
        const stockMap: Record<string, number> = {};
        (dbStocks || []).forEach(s => stockMap[s.sku] = parseFloat(s.quantity) || 0);

        for (const item of adjustmentForm.items) {
          const catMatch = (masterCatalog || []).find(
            (p: any) => String(p.sku || '').trim().toUpperCase() === String(item.sku || '').trim().toUpperCase()
          );
          if (catMatch?.is_service) continue;
          const current = stockMap[item.sku] || 0;
          if (current < item.quantity) {
            toast({ variant: "destructive", title: "Stock Insuficiente", description: `No hay existencias de ${item.sku} en ${targetWh.name} para la Nota de Débito.` });
            setIsProcessing(false);
            return;
          }
        }
      }

      const netAdj = Number((totalAdjustment / 1.13).toFixed(2));
      const ivaAdj = Number((totalAdjustment - netAdj).toFixed(2));
      const isCreditOrigin = Boolean(
        matchedSale &&
          String(matchedSale.payment_method || matchedSale.type || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .includes('credito')
      );

      // Validar asiento contable PRIMERO (período cerrado) antes de insertar la nota fiscal
      const tempRef = `${type === 'CREDITO' ? 'NC' : 'ND'}-${Date.now().toString().slice(-6)}`;
      const adjJournalLines =
        type === 'CREDITO'
          ? [
              { account_code: '4101', account_name: 'Ventas de Mercadería Gravadas', debit: netAdj, credit: 0 },
              { account_code: '2102', account_name: 'IVA Débito Fiscal (13%)', debit: ivaAdj, credit: 0 },
              {
                account_code: isCreditOrigin ? '1103' : '1101',
                account_name: isCreditOrigin ? 'Cuentas por Cobrar Clientes' : 'Efectivo y Equivalentes de Efectivo',
                debit: 0,
                credit: totalAdjustment,
              },
            ]
          : [
              { account_code: '1103', account_name: 'Cuentas por Cobrar Clientes', debit: totalAdjustment, credit: 0 },
              { account_code: '4101', account_name: 'Ventas de Mercadería Gravadas', debit: 0, credit: netAdj },
              { account_code: '2102', account_name: 'IVA Débito Fiscal (13%)', debit: 0, credit: ivaAdj },
            ];

      const jAdjRes = await postDoubleEntryJournal({
        description: `Nota de ${type === 'CREDITO' ? 'Crédito' : 'Débito'} Cliente [${tempRef}] Ref: ${adjustmentForm.refDoc} - ${adjustmentForm.customerName || 'Cliente'}`,
        amount: totalAdjustment,
        type: 'Avanzado',
        branchId: activeBranchId || null,
        lines: adjJournalLines,
      });
      if (!jAdjRes.success) {
        toast({
          variant: 'destructive',
          title: 'Emisión bloqueada por Contabilidad',
          description: jAdjRes.error?.message || 'El período contable está cerrado o el asiento no cuadra.',
        });
        setIsProcessing(false);
        return;
      }

      const { data: insertedAdjustment, error } = await supabase
        .from(table_name)
        .insert({
          ref_doc: adjustmentForm.refDoc,
          customer_name: adjustmentForm.customerName || 'Cliente General',
          reason: adjustmentForm.reason,
          items: adjustmentForm.items,
          total: totalAdjustment,
          status: 'EMITIDA'
        })
        .select()
        .single();

      if (error) throw error;

      const docCode = `${type === 'CREDITO' ? 'NC' : 'ND'}-${insertedAdjustment.id.split('-')[0].toUpperCase()}`;
      
      // Mover inventario/Kárdex únicamente si la nota conlleva movimiento físico de mercadería (usando costo real y bodega activa)
      if (affectsStock && targetWh) {
        const stockUpdates: any[] = [];
        const kardexInserts: any[] = [];
        
        for (const item of adjustmentForm.items) {
          const catMatch = (masterCatalog || []).find(
            (p: any) => String(p.sku || '').trim().toUpperCase() === String(item.sku || '').trim().toUpperCase()
          );
          if (!item.sku || catMatch?.is_service) continue;
          const { data: stRecord } = await supabase
            .from('inventory_stock')
            .select('quantity')
            .eq('sku', item.sku)
            .eq('warehouse_id', targetWh.id)
            .maybeSingle();

          const currentStock = stRecord ? (parseFloat(stRecord.quantity) || 0) : 0;
          const newQty =
            type === 'CREDITO'
              ? Number((currentStock + item.quantity).toFixed(4))
              : Math.max(0, Number((currentStock - item.quantity).toFixed(4)));
          
          stockUpdates.push({
            action: 'UPSERT',
            sku: item.sku,
            warehouse_id: targetWh.id,
            quantity: newQty
          });
          
          kardexInserts.push({
            sku: item.sku,
            movement_type: type === 'CREDITO' ? 'NOTA_CREDITO' : 'NOTA_DEBITO',
            location: targetWh.name,
            document_ref: docCode,
            qty_in: type === 'CREDITO' ? item.quantity : 0,
            qty_out: type === 'DEBITO' ? item.quantity : 0,
            balance: newQty,
            unit_cost: Number(catMatch?.cost || 0)
          });
        }
        
        if (stockUpdates.length > 0) {
          const canUseInvRpcNc = (() => {
            if (typeof window === 'undefined') return true;
            try {
              return window.sessionStorage.getItem('nexway_rpc_inv_tx_v1') !== '0';
            } catch {
              return true;
            }
          })();
          let ncRpcOk = false;
          if (canUseInvRpcNc) {
            try {
              const { error: rpcErr } = await supabase.rpc('process_inventory_transaction', {
                p_stock_updates: stockUpdates,
                p_kardex_inserts: kardexInserts
              });
              if (rpcErr) {
                if (rpcErr.code === 'PGRST202' || String(rpcErr.message || '').includes('Could not find the function')) {
                  try { window.sessionStorage.setItem('nexway_rpc_inv_tx_v1', '0'); } catch {}
                }
                throw rpcErr;
              }
              ncRpcOk = true;
            } catch (rpcFallbackErr) {
              console.warn('RPC process_inventory_transaction fallback execution (NC/ND):', rpcFallbackErr);
            }
          }
          if (!ncRpcOk) {
            const stockResults = await Promise.all(
              stockUpdates.map((update) =>
                supabase.from('inventory_stock').upsert(
                  { sku: update.sku, warehouse_id: update.warehouse_id, quantity: update.quantity },
                  { onConflict: 'sku,warehouse_id' }
                )
              )
            );
            const firstErr = stockResults.find((r) => r.error)?.error;
            if (firstErr) throw firstErr;
            if (kardexInserts.length > 0) {
              const { error: kardexErr } = await supabase.from('kardex').insert(kardexInserts);
              if (kardexErr) console.warn('Kardex insert warning (NC/ND):', kardexErr);
            }
          }
        }
      }

      if (type === 'CREDITO') {
        // Rebajar saldo CXC ÚNICAMENTE si la factura vinculada era al crédito (nunca en devoluciones de contado)
        if (matchedSale && isCreditOrigin) {
          try {
            const { data: cxcCfg } = await supabase
              .from('system_config')
              .select('value')
              .eq('key', 'cxc_payments_registry')
              .maybeSingle();
            const currPays: any[] = Array.isArray(cxcCfg?.value) ? cxcCfg.value : [];
            const ncAbono = {
              id: `${docCode}-CXC`,
              sale_id: matchedSale.id,
              correlative: matchedSale.correlative,
              amount: totalAdjustment,
              method: 'Nota de Crédito Cliente',
              reference: docCode,
              notes: `Devolución / NC ${docCode} sobre factura ${adjustmentForm.refDoc} (${adjustmentForm.reason})`,
              created_at: new Date().toISOString(),
            };
            await supabase.from('system_config').upsert({
              key: 'cxc_payments_registry',
              value: [...currPays, ncAbono],
            }, { onConflict: 'key' });
          } catch (cxcErr) {
            console.warn('Error aplicando Nota de Crédito a CXC:', cxcErr);
          }
        }
      } else {
        // Nota de Débito a Cliente (Cargo adicional a CXC)
        if (matchedSale) {
          try {
            const { data: manCfg } = await supabase
              .from('system_config')
              .select('value')
              .eq('key', 'cxc_manual_records')
              .maybeSingle();
            const currMan: any[] = Array.isArray(manCfg?.value) ? manCfg.value : [];
            const ndCharge = {
              id: `ND-${insertedAdjustment.id}`,
              correlative: docCode,
              doc_type: 'ND',
              customer_id: matchedSale.customer_id || adjustmentForm.customerId || null,
              customer_name: adjustmentForm.customerName || matchedSale.customer_name || 'Cliente',
              total: totalAdjustment,
              payment_method: 'Crédito',
              status: 'PENDIENTE',
              credit_days: 30,
              notes: `Nota de Débito sobre factura ${adjustmentForm.refDoc}: ${adjustmentForm.reason}`,
              created_at: new Date().toISOString(),
            };
            await supabase.from('system_config').upsert({
              key: 'cxc_manual_records',
              value: [ndCharge, ...currMan],
            }, { onConflict: 'key' });
          } catch (ndErr) {
            console.warn('Error registrando cargo de Nota de Débito en CXC:', ndErr);
          }
        }
      }

      // 3. Resolver aviso pendiente en BMS si aplicaba
      const resolvedClientAlerts =
        type === 'CREDITO'
          ? await resolveMatchingCreditNoteAlerts({
              type: 'VENTA_CLIENTE',
              entityName: adjustmentForm.customerName || '',
              invoiceRef: adjustmentForm.refDoc,
              resolvedDocNumber: docCode,
            })
          : [];

      // Generar JSON DTE-05 / DTE-06 con ambiente y documento relacionado reales (NUNCA fabricar sello MH apócrifo)
      const [ncBranding, mhCfgAdj] = await Promise.all([
        loadPrintBranding('credit_notes'),
        loadHaciendaSandboxConfig().catch(() => ({ enabled: false, autoTransmit: false, ambiente: '00' as const })),
        loadDefaultPrinterSettings(),
      ]);
      const adjAmbiente: '00' | '01' = mhCfgAdj?.ambiente === '01' ? '01' : '00';
      const origTipoDoc = String(matchedSale?.doc_type || '').toUpperCase().includes('CCF') ? '03' : '01';
      const origFechaEmi = matchedSale?.created_at
        ? new Date(matchedSale.created_at).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      const matchedCustomerObj = customers.find(
        c =>
          (adjustmentForm.customerId && c.id === adjustmentForm.customerId) ||
          (c.name || '').toLowerCase() === (adjustmentForm.customerName || '').toLowerCase()
      );
      const generatedDteJson = buildDteV2Document({
        tipoDte: type === 'DEBITO' ? '06' : '05',
        correlative: docCode,
        ambiente: adjAmbiente,
        tenant: {
          nit: ncBranding?.nit || '',
          nrc: ncBranding?.nrc || '',
          companyName: ncBranding?.razonSocial || ncBranding?.companyName || 'ERP-NEXWAY',
          commercialName: ncBranding?.companyName || 'ERP-NEXWAY',
          address: ncBranding?.address || 'El Salvador',
          phone: ncBranding?.phone || '',
          email: ncBranding?.email || '',
        },
        items: adjustmentForm.items.map((it) => ({
          sku: it.sku || 'ITEM',
          name: it.name || 'Producto / Concepto',
          quantity: Number(it.quantity) || 1,
          unitPrice: Number(it.price) || 0,
        })),
        receiver: {
          name: adjustmentForm.customerName || 'Consumidor Final',
          nit: matchedCustomerObj?.nit || null,
          nrc: matchedCustomerObj?.nrc || null,
          address: matchedCustomerObj?.address || null,
          phone: matchedCustomerObj?.phone || null,
          email: matchedCustomerObj?.email || null,
        },
        relatedDocs: [
          {
            tipoDocumento: origTipoDoc,
            tipoGeneracion: 1,
            numeroDocumento: String(adjustmentForm.refDoc),
            fechaEmision: origFechaEmi,
          },
        ],
        observaciones: adjustmentForm.reason,
      });
      const codGenAdj = generatedDteJson?.identificacion?.codigoGeneracion || '';
      const numCtrlAdj = generatedDteJson?.identificacion?.numeroControl || '';
      // Solo guardar sello real recibido de MH/Sandbox (nunca fabricar un sello falso con el UUID)
      let selloAdj = '';
      if (mhCfgAdj?.enabled && mhCfgAdj?.autoTransmit) {
        try {
          const txAdjRes = await transmitDteViaSandbox(generatedDteJson as any);
          if (txAdjRes?.selloRecibido) {
            selloAdj = String(txAdjRes.selloRecibido);
          }
        } catch (mhAdjErr) {
          console.warn('Transmisión DTE-05/06 pendiente:', mhAdjErr);
        }
      }

      toast({ 
        title: resolvedClientAlerts.length > 0
          ? `🔔 Nota de Crédito Emitida y Aviso BMS Resuelto (${docCode})`
          : `Nota de ${type === 'CREDITO' ? 'Crédito' : 'Débito'} Emitida (${docCode})`, 
        description: `Vinculada a ${adjustmentForm.refDoc} ($${totalAdjustment.toFixed(2)}). ${affectsStock ? 'Stock y Kárdex actualizados.' : 'Ajuste financiero (sin alterar stock físico).'} ${selloAdj ? `Sello MH: ${selloAdj.slice(0, 12)}...` : 'Pendiente de sello MH.'}` 
      });

      try {
        const { data: freshMetaRow } = await supabase
          .from('system_config')
          .select('value')
          .eq('key', ADJUSTMENT_DTE_META_KEY)
          .maybeSingle();
        const baseMetaMap =
          freshMetaRow?.value && typeof freshMetaRow.value === 'object'
            ? { ...(freshMetaRow.value as Record<string, any>) }
            : { ...adjustmentDteMetaMap };
        const nextMeta = {
          ...baseMetaMap,
          [insertedAdjustment.id]: {
            docCode,
            noteType: type,
            codGeneracion: codGenAdj,
            numeroControl: numCtrlAdj,
            selloRecepcion: selloAdj || null,
            ambiente: adjAmbiente,
            affectsStock,
            warehouseId: targetWh?.id || null,
            isCreditOrigin,
            dteJson: selloAdj ? { ...generatedDteJson, selloRecepcionMH: selloAdj } : generatedDteJson,
            emailSent: false,
          },
        };
        setAdjustmentDteMetaMap(nextMeta);
        await supabase.from('system_config').upsert({ key: ADJUSTMENT_DTE_META_KEY, value: nextMeta }, { onConflict: 'key' });
      } catch (metaErr) {
        console.warn('No se pudo guardar metadata DTE de nota:', metaErr);
      }

      // Imprimir Nota de Crédito / Débito en Hoja Carta Oficial DTE con QR y códigos exactos
      try {
        const ncHtml = buildCreditNoteDocumentHtml({
          branding: ncBranding,
          docCode,
          noteType: type,
          refDoc: adjustmentForm.refDoc,
          reason: adjustmentForm.reason,
          customerName: adjustmentForm.customerName || 'Consumidor Final',
          customerNit: matchedCustomerObj?.nit,
          customerNrc: matchedCustomerObj?.nrc,
          customerAddress: matchedCustomerObj?.address,
          customerPhone: matchedCustomerObj?.phone,
          customerEmail: matchedCustomerObj?.email,
          codGeneracion: codGenAdj,
          numeroControl: numCtrlAdj,
          selloRecepcion: selloAdj || 'PENDIENTE TRANSMISIÓN MH',
          ambiente: adjAmbiente,
          status: 'EMITIDA',
          items: adjustmentForm.items.map(it => ({
            sku: it.sku,
            name: it.name,
            quantity: Number(it.quantity) || 1,
            price: Number(it.price) || 0,
          })),
          subtotal: netAdj,
          iva: ivaAdj,
          total: totalAdjustment,
          paperSize: 'letter',
        });
        printHtmlDocument(ncHtml, `${type === 'CREDITO' ? 'Nota_Credito' : 'Nota_Debito'}_${docCode}`);
      } catch (printErr) {
        console.warn('No se pudo imprimir la Nota de Crédito automáticamente:', printErr);
      }

      setAdjustmentForm({ refDoc: '', customerId: null, customerName: '', reason: '', items: [], total: 0 });
      await Promise.all([loadBillingData(), loadAdjustmentsHistory()]);
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message || "No se pudo registrar la nota." });
    } finally {
      setIsProcessing(false);
    }
  };

  const addAdjustmentItem = (product: any) => {
    setAdjustmentForm(prev => {
      const existing = prev.items.find(i => i.id === product.id);
      if (existing) {
        return {
          ...prev,
          items: prev.items.map(i => i.id === product.id ? { ...i, quantity: i.quantity + 1 } : i)
        };
      }
      return {
        ...prev,
        items: [...prev.items, { id: product.id, name: product.name, sku: product.sku, price: product.price, quantity: 1 }]
      };
    });
  };

  const addExpense = () => {
    const amt = parseFloat(expenseAmount);
    if (!expenseDesc || isNaN(amt)) return;
    setExpenses([...expenses, { description: expenseDesc, amount: amt }]);
    setExpenseDesc('');
    setExpenseAmount('');
  };

  const handleDayClosing = async () => {
    // Regla estricta de Fondo Base: el fondo base configurado no debe cambiar (ni más ni menos)
    const configuredBaseFloat = Number(cashConfig?.cashFloat || 0);
    if (configuredBaseFloat > 0 && Math.abs(countedBaseFloat - configuredBaseFloat) >= 0.01) {
      const diffBase = Number((countedBaseFloat - configuredBaseFloat).toFixed(2));
      toast({
        variant: 'destructive',
        title:
          diffBase > 0
            ? '⚠️ No puedes poner más dinero del Fondo Base'
            : '⚠️ No puedes poner menos dinero del Fondo Base',
        description:
          diffBase > 0
            ? `El Fondo Base configurado es fijo ($${configuredBaseFloat.toFixed(2)}). Tienes +$${diffBase.toFixed(2)} de más en el Paso 1; ese excedente corresponde a Entrega de Efectivo (Paso 3).`
            : `El Fondo Base configurado es fijo ($${configuredBaseFloat.toFixed(2)}). Faltan $${Math.abs(diffBase).toFixed(2)} para completar el fondo base antes de cerrar caja.`,
      });
      return;
    }

    const hasDifference =
      Math.abs(cashDifference) > 0.009 ||
      Math.abs(cardDifference) > 0.009 ||
      Math.abs(checkDifference) > 0.009 ||
      Math.abs(transferDifference) > 0.009 ||
      Math.abs(creditDifference) > 0.009;

    if (hasDifference) {
      const diff =
        Math.abs(cashDifference) > 0.009 ? cashDifference :
        Math.abs(cardDifference) > 0.009 ? cardDifference :
        Math.abs(checkDifference) > 0.009 ? checkDifference :
        Math.abs(transferDifference) > 0.009 ? transferDifference : creditDifference;
      triggerArqueoAlert(diff);
    }

    setIsProcessing(true);
    try {
      const closingDateStr = activeShiftDateIso;
      const todayLocalYmd = getLocalYmd(new Date());
      if (closingDateStr > todayLocalYmd) {
        toast({
          variant: 'destructive',
          title: 'Fecha futura bloqueada',
          description: `No se puede cerrar la jornada del ${closingDateStr} porque aún no ha iniciado (hoy es ${todayLocalYmd}).`,
        });
        setIsProcessing(false);
        return;
      }

      const currentStationKey = activeStation?.id || activeStation?.name || 'Caja Principal';
      const duplicateTodayClosing = pastDailyClosings.find((c: any) => {
        if (c.date !== closingDateStr) return false;
        const cBranch = c.branch_id || c.denominations?._meta?.branch_id || null;
        const cStation = c.denominations?._meta?.station_key || null;
        if (activeBranchId && cBranch && cBranch !== activeBranchId) return false;
        if (cStation && cStation !== currentStationKey) return false;
        return true;
      });
      if (duplicateTodayClosing) {
        toast({
          variant: 'destructive',
          title: 'Jornada ya cerrada',
          description: `La caja "${activeStation?.name || 'Principal'}" ya registró cierre para el ${closingDateStr}. No se permite doble cierre.`,
        });
        setIsProcessing(false);
        return;
      }

      const outgoingUser = getSafeOperatorLabel(outgoingCashierEmail || user?.email, 'Administración');
      const incomingUser = !incomingCashierEmail || incomingCashierEmail === 'SIN_RELEVO' ? 'Cierre de Día' : incomingCashierEmail;
      const diffLabel =
        Math.abs(cashDifference) < 0.01
          ? 'Cuadrado ($0.00)'
          : cashDifference > 0
          ? `Sobrante (+$${cashDifference.toFixed(2)})`
          : `Faltante (-$${Math.abs(cashDifference).toFixed(2)})`;

      const noteText = closingDifferenceNote.trim() ? ` | Nota: ${closingDifferenceNote.trim()}` : '';

      // 1. Contabilizar PRIMERO gastos de caja chica, sobrantes/faltantes y remesa (valida período contable cerrado y nunca duplica ventas 4101)
      if (totalExpenses > 0) {
        const expAmt = Number(totalExpenses.toFixed(2));
        const expRes = await postDoubleEntryJournal({
          description: `EGRESOS Y GASTOS LIQUIDADOS DE CAJA CHICA [${closingDateStr}] (${activeStation?.name || 'Caja'})`,
          type: 'Avanzado',
          amount: expAmt,
          branchId: activeBranchId || null,
          lines: [
            { account_code: '6101', account_name: 'Gastos de Administración / Caja Chica', debit: expAmt, credit: 0 },
            { account_code: '1101', account_name: 'Efectivo y Equivalentes de Efectivo', debit: 0, credit: expAmt },
          ],
        });
        if (!expRes.success) {
          toast({
            variant: 'destructive',
            title: 'Cierre bloqueado por Contabilidad',
            description: expRes.error?.message || 'El período contable está cerrado.',
          });
          setIsProcessing(false);
          return;
        }
      }

      if (Math.abs(cashDifference) >= 0.01) {
        const diffAbs = Number(Math.abs(cashDifference).toFixed(2));
        const diffLines =
          cashDifference > 0
            ? [
                { account_code: '1101', account_name: 'Efectivo y Equivalentes de Efectivo', debit: diffAbs, credit: 0 },
                { account_code: '4201', account_name: 'Otros Ingresos — Sobrantes de Caja', debit: 0, credit: diffAbs },
              ]
            : [
                { account_code: '6205', account_name: 'Faltantes de Caja por Liquidar', debit: diffAbs, credit: 0 },
                { account_code: '1101', account_name: 'Efectivo y Equivalentes de Efectivo', debit: 0, credit: diffAbs },
              ];
        const diffRes = await postDoubleEntryJournal({
          description: `AJUSTE DE ARQUEO (${diffLabel}) [${closingDateStr}] (${activeStation?.name || 'Caja'})${noteText}`,
          type: 'Avanzado',
          amount: diffAbs,
          branchId: activeBranchId || null,
          lines: diffLines,
        });
        if (!diffRes.success) {
          toast({
            variant: 'destructive',
            title: 'Cierre bloqueado por Contabilidad',
            description: diffRes.error?.message || 'No se pudo contabilizar la diferencia de arqueo.',
          });
          setIsProcessing(false);
          return;
        }
      }

      if (countedDeliveryCash > 0) {
        const remAmt = Number(countedDeliveryCash.toFixed(2));
        await postDoubleEntryJournal({
          description: `REMESA / ENTREGA DE EFECTIVO EN CIERRE [${closingDateStr}] (${activeStation?.name || 'Caja'}) | Por: ${outgoingUser}`,
          type: 'Avanzado',
          amount: remAmt,
          branchId: activeBranchId || null,
          lines: [
            { account_code: '1101-REM', account_name: 'Remesas en Tránsito / Tesorería', debit: remAmt, credit: 0 },
            { account_code: '1101', account_name: 'Efectivo en Caja POS', debit: 0, credit: remAmt },
          ],
        });
      }

      // 2. Persistir registro de cierre aislando sucursal/estación (evita sobrescribir el cierre de otra sucursal el mismo día)
      const denominationsPayload: Record<string, any> = {
        ...cashDenominations,
        _meta: {
          branch_id: activeBranchId || null,
          station_key: currentStationKey,
          station_name: activeStation?.name || 'Caja Principal',
          base_float_counted: countedBaseFloat,
          base_float_expected: cashConfig?.cashFloat || 0,
          base_float_denominations: baseFloatDenominations,
          delivery_cash_counted: countedDeliveryCash,
          delivery_cash_expected: expectedDeliveryCash,
          closing_note: closingDifferenceNote.trim() || diffLabel,
          incoming_cashier: incomingUser,
          cash_deliveries: cashDeliveries,
          card_breakdown: cardTransactionsBreakdown,
          transfer_bank_breakdown: transferBankBreakdown,
        }
      };

      const closingRowPayload: Record<string, any> = {
        date: closingDateStr,
        cash_float: configuredBaseFloat > 0 ? configuredBaseFloat : (countedBaseFloat || 0),
        system_cash_sales: systemCashSales,
        physical_cash_found: totalPhysicalCash,
        expenses: totalExpenses,
        difference: cashDifference,
        denominations: denominationsPayload,
        system_card_sales: systemCardSales,
        physical_card_found: physicalCard,
        card_difference: cardDifference,
        system_check_sales: systemCheckSales,
        physical_check_found: physicalCheck,
        check_difference: checkDifference,
        system_transfer_sales: systemTransferSales,
        physical_transfer_found: physicalTransfer,
        transfer_difference: transferDifference,
        system_credit_sales: systemCreditSales,
        physical_credit_found: physicalCredit,
        credit_difference: creditDifference,
        closed_by: outgoingUser,
      };

      // Si existe un cierre de OTRA sucursal en esa misma fecha, guardar copia en registro multi-caja y usar insert/upsert seguro
      const otherBranchSameDate = pastDailyClosings.find(
        (c: any) =>
          c.date === closingDateStr &&
          activeBranchId &&
          (c.branch_id || c.denominations?._meta?.branch_id) &&
          (c.branch_id || c.denominations?._meta?.branch_id) !== activeBranchId
      );
      if (otherBranchSameDate) {
        // Respaldar en system_config.multi_branch_closings para no perder el cierre de ninguna sucursal si date es PK única
        try {
          const { data: mbRow } = await supabase
            .from('system_config')
            .select('value')
            .eq('key', 'multi_branch_closings')
            .maybeSingle();
          const prevList: any[] = Array.isArray(mbRow?.value) ? mbRow.value : [];
          await supabase
            .from('system_config')
            .upsert(
              {
                key: 'multi_branch_closings',
                value: [{ ...closingRowPayload, id: `mbc-${Date.now()}`, created_at: new Date().toISOString() }, ...prevList.slice(0, 199)],
              },
              { onConflict: 'key' }
            );
        } catch {}
      } else {
        const { error } = await supabase
          .from('daily_closings')
          .upsert(closingRowPayload, { onConflict: 'date' });
        if (error) throw error;
      }

      logNexbotEvent(
        'billing',
        'AUDITORIA_JORNADA',
        {
          difference: cashDifference,
          closed_by: outgoingUser,
          base_float_counted: countedBaseFloat,
          delivery_cash_counted: countedDeliveryCash,
          closing_note: closingDifferenceNote.trim() || diffLabel
        },
        `El cajero ${outgoingUser} cerró la jornada. Fondo Base: $${countedBaseFloat.toFixed(2)} | Entrega Efectivo: $${countedDeliveryCash.toFixed(2)} | Estado: ${diffLabel}.`
      );

      void logAuditEvent({
        module: 'FACTURACION',
        action: 'CIERRE_DIARIO_CAJA',
        entity: activeStation?.name || 'Caja Principal',
        summary: `Cerró jornada ${closingDateStr} · Fondo Base $${countedBaseFloat.toFixed(2)} · Entrega $${countedDeliveryCash.toFixed(2)} · ${diffLabel}`,
        userEmail: outgoingUser,
        severity: Math.abs(cashDifference) > 1 ? 'WARNING' : 'INFO',
      });

      // 2. Reiniciar todos los conteos y montos a CERO ($0.00) para el nuevo día
      setCashDenominations({
        '100.00': 0, '50.00': 0, '20.00': 0, '10.00': 0, '5.00': 0, '1.00': 0,
        '0.25': 0, '0.10': 0, '0.05': 0, '0.01': 0
      });
      setBaseFloatDenominations({
        '100.00': 0, '50.00': 0, '20.00': 0, '10.00': 0, '5.00': 0, '1.00': 0,
        '0.25': 0, '0.10': 0, '0.05': 0, '0.01': 0
      });
      setBaseFloatDirectAmount('');
      setDeliveryCashDirectAmount('');
      setClosingDifferenceNote('');
      setExpenses([]);
      setCashDeliveries([]);
      setPhysicalCard(0);
      setPhysicalTransfer(0);
      setPhysicalCredit(0);
      setPhysicalCheck(0);
      setReportedSalesAmount('');
      setCashierVistoBueno(false);

      if (typeof window !== 'undefined') {
        localStorage.removeItem('nexway_saved_arqueo_draft');
      }

      await supabase.from('system_config').delete().eq('key', 'active_cash_draft');
      setLastClosingTimestamp(new Date().toISOString());
      setLastClosingDateStr(closingDateStr);
      setIsDayClosingConfirmOpen(false);
      await loadBillingData();

      toast({ 
        title: "¡Día Cerrado Exitosamente! ✓", 
        description: `Fondo Base: $${countedBaseFloat.toFixed(2)} · Entrega Efectivo: $${countedDeliveryCash.toFixed(2)} · ${diffLabel}.` 
      });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error al guardar cierre", description: e.message });
    } finally {
      setIsProcessing(false);
    }
  };

  const addCashDelivery = () => {
    const amt = parseFloat(deliveryAmount);
    if (!deliveryConcept.trim() || isNaN(amt) || amt <= 0) return;
    if (!deliveryRecipient.trim()) {
      toast({
        variant: "destructive",
        title: "Seleccione un Encargado / Administrativo",
        description: "Debe elegir a qué usuario administrativo o encargado se le entrega el efectivo."
      });
      return;
    }
    const nextIdx = cashDeliveries.length + 2;
    setCashDeliveries((prev) => [
      ...prev,
      {
        concept: deliveryConcept.trim(),
        recipient: deliveryRecipient.trim(),
        amount: Number(amt.toFixed(2)),
      },
    ]);
    setDeliveryConcept(`${nextIdx}ª ENTREGA`);
    setDeliveryAmount('');
  };

  const buildTaxTypeRowsForRange = (
    dateFromIso: string,
    dateToIso: string,
    liveSales?: any[],
    liveJournal?: any[],
    liveCreditNotes?: any[]
  ): TaxTypeDocumentRow[] => {
    const startMs = new Date(`${dateFromIso}T00:00:00`).getTime();
    const endMs = new Date(`${dateToIso}T23:59:59.999`).getTime();
    const customerMap = new Map<string, any>();
    for (const c of customers || []) {
      if (c?.name) customerMap.set(String(c.name).trim().toLowerCase(), c);
    }

    const rows: TaxTypeDocumentRow[] = [];
    const journalSource = Array.isArray(liveJournal) ? liveJournal : (journalPayments || []);
    const salesSource = Array.isArray(liveSales) ? liveSales : (salesAll || []);
    const ncSource = Array.isArray(liveCreditNotes) ? liveCreditNotes : [];

    // 1. Abonos / Recuperación de Créditos del rango
    const abonosInRange = journalSource.filter((j) => {
      const desc = String(j.description || '').toUpperCase();
      if (desc.includes('CIERRE DIARIO DE CAJA') || desc.includes('ARQUEO')) return false;
      if (!desc.includes('ABONO') && !desc.includes('COBRO') && !desc.includes('RECUPERAC')) return false;
      const t = j.created_at ? new Date(j.created_at).getTime() : 0;
      return t >= startMs && t <= endMs;
    });

    for (const ab of abonosInRange) {
      const amt = Number(ab.amount || 0);
      if (!(amt > 0)) continue;
      const desc = String(ab.description || '');
      const docMatch = desc.match(/\[([^\]]+)\]/);
      const docNum = docMatch ? docMatch[1] : `AB-${String(ab.id || '').slice(0, 6)}`;
      const custMatch = desc.match(/Cliente:\s*([^|–-]+)/i);
      const custName = custMatch ? custMatch[1].trim() : desc.slice(0, 32);
      const custObj = customerMap.get(custName.toLowerCase());
      const descLower = desc.toLowerCase();
      const isCheque = descLower.includes('cheque');
      const isCardOrTrans =
        descLower.includes('transfer') ||
        descLower.includes('tarjeta') ||
        descLower.includes('pos') ||
        descLower.includes('banco');
      const isCash = !isCheque && !isCardOrTrans;
      const neto = Number((amt / 1.13).toFixed(2));
      const iva = Number((amt - neto).toFixed(2));
      const dt = ab.created_at ? new Date(ab.created_at).toLocaleDateString('es-SV') : dateFromIso;

      rows.push({
        group: 'ABONO',
        customerName: custName || 'Abono Cliente',
        nrcOrNit: custObj?.nrc || custObj?.nit || '',
        dateStr: dt,
        documentNumber: docNum,
        neto,
        impuesto: iva,
        exento: 0,
        noSujeto: 0,
        percRet: 0,
        total: amt,
        credito: 0,
        efectivo: isCash ? amt : 0,
        tarjetaTransferencia: isCardOrTrans ? amt : 0,
        cheque: isCheque ? amt : 0,
        isNull: false,
      });
    }

    // 2. Ventas emitidas (CCF, CF y NC) del rango
    const salesInRange = salesSource
      .filter((s) => {
        const rawDocType = String(s.docType || s.doc_type || s.type || '').toUpperCase();
        const rawStatus = String(s.status || '').toUpperCase();
        if (rawDocType === 'PRE_FACTURA' || rawStatus === 'PENDIENTE_COBRO' || rawStatus === 'PENDIENTE DE IMPRESION') {
          return false;
        }
        const rawTs = s.timestamp || s.created_at;
        if (!rawTs) return false;
        const t = new Date(rawTs).getTime();
        return t >= startMs && t <= endMs;
      })
      .sort((a, b) => new Date(a.timestamp || a.created_at || 0).getTime() - new Date(b.timestamp || b.created_at || 0).getTime());

    for (const s of salesInRange) {
      const total = Number(s.total || 0);
      const corrStr = String(s.correlative || s.id?.slice(0, 10) || 'S/N');
      const docTypeRaw = String(s.docType || s.doc_type || s.type || s.document_type || '').toUpperCase();
      const corrUpper = corrStr.toUpperCase();
      const statusRaw = String(s.status || '').toUpperCase();
      const isNull = statusRaw.includes('ANUL') || statusRaw.includes('NUL') || statusRaw.includes('CANCEL');
      const group: TaxTypeDocumentRow['group'] =
        docTypeRaw.includes('NC') || docTypeRaw.includes('NOTA') || corrUpper.startsWith('NC-')
          ? 'NC'
          : docTypeRaw.includes('CCF') || docTypeRaw.includes('CREDITO') || corrUpper.startsWith('CCF-')
          ? 'CCF'
          : 'CF';

      const custName = String(s.customer || s.customer_name || 'Consumidor Final').trim();
      const custObj = customerMap.get(custName.toLowerCase());
      const pm = String(s.payment_method || s.paymentMethod || 'Efectivo').toLowerCase();
      const pDet = s.paymentDetails || s.payment_details || null;

      let creditoAmt = 0;
      let efectivoAmt = 0;
      let tarjTransfAmt = 0;
      let chequeAmt = 0;

      if (pm.includes('mixto') && pDet) {
        efectivoAmt = Number(pDet.cash || 0);
        tarjTransfAmt = Number(pDet.card || 0) + Number(pDet.transfer || 0);
        creditoAmt = Number(pDet.credit || 0);
        chequeAmt = Number(pDet.cheque || 0);
      } else {
        const isCredit = pm.includes('crédito') || pm.includes('credito') || statusRaw === 'PENDIENTE';
        const isCheque = !isCredit && pm.includes('cheque');
        const isCardOrTrans =
          !isCredit &&
          !isCheque &&
          (pm.includes('tarjeta') || pm.includes('transfer') || pm.includes('pos') || pm.includes('depósito') || pm.includes('deposito'));
        const isCash = !isCredit && !isCheque && !isCardOrTrans;
        creditoAmt = isCredit ? total : 0;
        efectivoAmt = isCash ? total : 0;
        tarjTransfAmt = isCardOrTrans ? total : 0;
        chequeAmt = isCheque ? total : 0;
      }

      const neto = Number((total / 1.13).toFixed(2));
      const iva = Number((total - neto).toFixed(2));
      const dt = (s.timestamp || s.created_at)
        ? new Date(s.timestamp || s.created_at).toLocaleDateString('es-SV')
        : dateFromIso;

      rows.push({
        group,
        customerName: custName,
        nrcOrNit: custObj?.nrc || custObj?.nit || s.customer_nrc || '',
        dateStr: dt,
        documentNumber: corrStr,
        neto,
        impuesto: iva,
        exento: 0,
        noSujeto: 0,
        percRet: 0,
        total,
        credito: creditoAmt,
        efectivo: efectivoAmt,
        tarjetaTransferencia: tarjTransfAmt,
        cheque: chequeAmt,
        isNull,
      });
    }

    // 3. Notas de Crédito emitidas en el rango (tabla credit_notes, excluyendo anuladas)
    for (const nc of ncSource) {
      const ncSt = String(nc.status || '').toUpperCase();
      if (ncSt === 'ANULADA' || ncSt === 'CANCELADA') continue;
      const rawTs = nc.created_at || nc.timestamp;
      if (!rawTs) continue;
      const t = new Date(rawTs).getTime();
      if (t < startMs || t > endMs) continue;
      const total = Number(nc.total || 0);
      if (!(total > 0)) continue;
      const neto = Number((total / 1.13).toFixed(2));
      const iva = Number((total - neto).toFixed(2));
      const custName = String(nc.customer_name || 'Cliente').trim();
      const custObj = customerMap.get(custName.toLowerCase());
      const docCode = `NC-${String(nc.id || '').split('-')[0].toUpperCase()}`;
      rows.push({
        group: 'NC',
        customerName: custName,
        nrcOrNit: custObj?.nrc || custObj?.nit || '',
        dateStr: new Date(rawTs).toLocaleDateString('es-SV'),
        documentNumber: docCode,
        neto,
        impuesto: iva,
        exento: 0,
        noSujeto: 0,
        percRet: 0,
        total,
        credito: 0,
        efectivo: 0,
        tarjetaTransferencia: 0,
        cheque: 0,
        isNull: false,
      });
    }

    return rows;
  };

  const fetchLiveTaxReportRows = async (from: string, to: string): Promise<TaxTypeDocumentRow[]> => {
    const startIso = new Date(`${from}T00:00:00`).toISOString();
    const endIso = new Date(`${to}T23:59:59.999`).toISOString();

    let salesQ = supabase
      .from('sales')
      .select('*')
      .gte('created_at', startIso)
      .lte('created_at', endIso)
      .order('created_at', { ascending: true })
      .limit(1000);
    if (activeBranchId) {
      salesQ = salesQ.or(`branch_id.eq.${activeBranchId},branch_id.is.null`);
    }

    const [salesLiveRes, journalLiveRes, ncLiveRes] = await Promise.all([
      salesQ,
      supabase
        .from('journal')
        .select('*')
        .eq('type', 'Ingreso')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: true })
        .limit(1000),
      supabase
        .from('credit_notes')
        .select('*')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: true })
        .limit(500),
    ]);

    // Solo permitir fallback global si el usuario tiene permiso multi-sucursal (nunca romper aislamiento de sucursal)
    let finalSales = salesLiveRes.data || [];
    if (finalSales.length === 0 && activeBranchId && canSeeAllBranches) {
      const { data: allBranchSales } = await supabase
        .from('sales')
        .select('*')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: true })
        .limit(1000);
      if (allBranchSales && allBranchSales.length > 0) {
        finalSales = allBranchSales;
      }
    }

    const finalJournal = journalLiveRes.data && journalLiveRes.data.length > 0 ? journalLiveRes.data : journalPayments;
    const finalNcs = ncLiveRes.data || [];

    return buildTaxTypeRowsForRange(
      from,
      to,
      finalSales.length > 0 ? finalSales : salesAll,
      finalJournal,
      finalNcs
    );
  };

  const handlePrintTaxTypeReport = async (overrideFrom?: string, overrideTo?: string) => {
    try {
      const from = overrideFrom || taxReportFrom || activeShiftDateIso || getLocalTodayIso();
      const to = overrideTo || taxReportTo || from;
      const [branding, rows] = await Promise.all([
        loadPrintBranding('billing'),
        fetchLiveTaxReportRows(from, to),
      ]);
      const html = buildSalesByTaxTypeReportHtml({
        branding,
        stationName: activeStation?.name || 'Matriz',
        dateFrom: from,
        dateTo: to,
        rows,
      });
      printHtmlDocument(html, `Listado_Facturas_Impuesto_${from}_al_${to}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al generar reporte', description: err?.message || 'No se pudo generar el listado.' });
    }
  };

  const handleExportTaxTypeExcel = async (overrideFrom?: string, overrideTo?: string) => {
    try {
      const from = overrideFrom || taxReportFrom || activeShiftDateIso || getLocalTodayIso();
      const to = overrideTo || taxReportTo || from;
      const rows = await fetchLiveTaxReportRows(from, to);
      const detailSheetRows = rows.map((r) => ({
        Movimiento: r.group === 'ABONO' ? 'Abono Factura' : r.group === 'CCF' ? 'CCF' : r.group === 'NC' ? 'Nota Crédito' : 'Factura CF',
        Cliente: r.customerName,
        'Registro / NRC': r.nrcOrNit || '',
        Fecha: r.dateStr,
        Documento: r.documentNumber,
        Neto: r.isNull ? 0 : r.neto,
        Impuesto: r.isNull ? 0 : r.impuesto,
        Exento: r.isNull ? 0 : r.exento,
        'No Sujeto': r.isNull ? 0 : r.noSujeto,
        'Perc / Ret': r.isNull ? 0 : r.percRet,
        TOTAL: r.isNull ? 0 : r.total,
        Crédito: r.isNull ? 0 : r.credito,
        Efectivo: r.isNull ? 0 : r.efectivo,
        'Tarjeta / Transferencia': r.isNull ? 0 : r.tarjetaTransferencia,
        Cheque: r.isNull ? 0 : r.cheque,
        Nula: r.isNull ? 'SI' : 'NO',
      }));

      const validSales = rows.filter((r) => (r.group === 'CCF' || r.group === 'CF') && !r.isNull);
      const validAbonos = rows.filter((r) => r.group === 'ABONO' && !r.isNull);
      const validNc = rows.filter((r) => r.group === 'NC' && !r.isNull);
      const sumField = (arr: TaxTypeDocumentRow[], key: keyof TaxTypeDocumentRow) =>
        Number(arr.reduce((s, x) => s + Number(x[key] || 0), 0).toFixed(2));

      const summarySheetRows = [
        {
          Concepto: 'Sub Total Devoluciones / NC',
          Neto: sumField(validNc, 'neto'),
          Impuesto: sumField(validNc, 'impuesto'),
          TOTAL: sumField(validNc, 'total'),
          Crédito: sumField(validNc, 'credito'),
          Efectivo: sumField(validNc, 'efectivo'),
          'Tarjeta / Transf.': sumField(validNc, 'tarjetaTransferencia'),
          Cheque: sumField(validNc, 'cheque'),
        },
        {
          Concepto: 'Sub Total Ventas (CCF + CF)',
          Neto: sumField(validSales, 'neto'),
          Impuesto: sumField(validSales, 'impuesto'),
          TOTAL: sumField(validSales, 'total'),
          Crédito: sumField(validSales, 'credito'),
          Efectivo: sumField(validSales, 'efectivo'),
          'Tarjeta / Transf.': sumField(validSales, 'tarjetaTransferencia'),
          Cheque: sumField(validSales, 'cheque'),
        },
        {
          Concepto: '+ Total Recuperación (Abonos)',
          Neto: sumField(validAbonos, 'neto'),
          Impuesto: sumField(validAbonos, 'impuesto'),
          TOTAL: sumField(validAbonos, 'total'),
          Crédito: sumField(validAbonos, 'credito'),
          Efectivo: sumField(validAbonos, 'efectivo'),
          'Tarjeta / Transf.': sumField(validAbonos, 'tarjetaTransferencia'),
          Cheque: sumField(validAbonos, 'cheque'),
        },
        {
          Concepto: '= Total en Caja (Cheques + Efectivo)',
          Neto: '',
          Impuesto: '',
          TOTAL: Number((sumField(validSales, 'efectivo') + sumField(validAbonos, 'efectivo') + sumField(validSales, 'cheque') + sumField(validAbonos, 'cheque') - sumField(validNc, 'efectivo')).toFixed(2)),
          Crédito: '',
          Efectivo: Number((sumField(validSales, 'efectivo') + sumField(validAbonos, 'efectivo') - sumField(validNc, 'efectivo')).toFixed(2)),
          'Tarjeta / Transf.': Number((sumField(validSales, 'tarjetaTransferencia') + sumField(validAbonos, 'tarjetaTransferencia')).toFixed(2)),
          Cheque: Number((sumField(validSales, 'cheque') + sumField(validAbonos, 'cheque')).toFixed(2)),
        },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailSheetRows.length > 0 ? detailSheetRows : [{ Mensaje: 'Sin movimientos en el rango' }]), 'Listado Impuestos');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summarySheetRows), 'Cuadro Resumen');
      XLSX.writeFile(wb, `Listado_Facturas_Impuesto_${from}_al_${to}.xlsx`);
      toast({ title: 'Excel Exportado', description: `Se generó Listado_Facturas_Impuesto_${from}_al_${to}.xlsx con ${rows.length} movimientos.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al exportar Excel', description: err?.message || 'No se pudo exportar.' });
    }
  };

  const handlePrintReport = async () => {
    const branding = await loadPrintBranding('billing');
    const todayIso = getLocalTodayIso();
    const todayDisplay = todayIso.split('-').reverse().join('/');

    // Calcular recuperaciones (abonos) del día local por método de pago
    const todayAbonos = (journalPayments || []).filter((j) => {
      const desc = String(j.description || '').toUpperCase();
      if (desc.includes('CIERRE DIARIO DE CAJA') || desc.includes('ARQUEO')) return false;
      if (!desc.includes('ABONO') && !desc.includes('COBRO') && !desc.includes('RECUPERAC')) return false;
      return j.created_at && getLocalYmd(new Date(j.created_at)) === todayIso;
    });

    let recoveryCash = 0;
    let recoveryCard = 0;
    let recoveryTransfer = 0;
    let recoveryCheck = 0;
    const deliveriesAndVouchers: CashDeliveryEntry[] = [];

    // 1. Entregas parciales de efectivo registradas (o entrega total contada)
    if (cashDeliveries.length > 0) {
      for (const d of cashDeliveries) {
        deliveriesAndVouchers.push({
          concept: d.concept,
          document: d.recipient,
          bankOrExpense: d.amount,
          income: 0,
          distribution: d.amount,
          date: todayDisplay,
        });
      }
      const sumPartial = cashDeliveries.reduce((s, d) => s + d.amount, 0);
      const remainingCash = Number((countedDeliveryCash - sumPartial).toFixed(2));
      if (remainingCash > 0.01) {
        deliveriesAndVouchers.push({
          concept: 'ULTIMA ENTREGA',
          document: 'EFECTIVO CIERRE DE TURNO',
          bankOrExpense: remainingCash,
          income: 0,
          distribution: remainingCash,
          date: todayDisplay,
        });
      }
    } else if (countedDeliveryCash > 0) {
      deliveriesAndVouchers.push({
        concept: 'ENTREGA DE EFECTIVO',
        document: 'EFECTIVO RECAUDADO EN CAJA',
        bankOrExpense: countedDeliveryCash,
        income: 0,
        distribution: countedDeliveryCash,
        date: todayDisplay,
      });
    }

    // 2. Detalle de Transferencias y Tarjetas de ventas activas del turno (incluyendo Mixto)
    for (const s of activeShiftSales || []) {
      if (s.status === 'CANCELADA' || s.status === 'PENDIENTE DE IMPRESION') continue;
      const pm = String(s.paymentMethod || s.payment_method || '').toLowerCase();
      const totalAmt = Number(s.total || 0);
      if (!(totalAmt > 0)) continue;
      const transferAmt = pm === 'mixto' ? Number(s.paymentDetails?.transfer || 0) : (pm.includes('transfer') || pm.includes('depósito') || pm.includes('deposito') ? totalAmt : 0);
      const cardAmt = pm === 'mixto' ? Number(s.paymentDetails?.card || 0) : (pm.includes('tarjeta') || pm.includes('pos') ? totalAmt : 0);
      if (transferAmt > 0) {
        deliveriesAndVouchers.push({
          concept: String(s.customer || 'Cliente').slice(0, 28),
          document: `Transferencia · ${s.correlative || ''}`.trim(),
          bankOrExpense: transferAmt,
          income: 0,
          distribution: transferAmt,
          date: todayDisplay,
        });
      }
      if (cardAmt > 0) {
        deliveriesAndVouchers.push({
          concept: `doc ${s.correlative || ''} - ${String(s.customer || 'Cliente').slice(0, 16)}`,
          document: `POS Tarjeta`,
          bankOrExpense: 0,
          income: 0,
          distribution: cardAmt,
          date: todayDisplay,
        });
      }
    }

    // 3. Abonos del día (clasificados y detallados si son transferencia/tarjeta)
    for (const ab of todayAbonos) {
      const amt = Number(ab.amount || 0);
      if (!(amt > 0)) continue;
      const desc = String(ab.description || '');
      const dl = desc.toLowerCase();
      if (dl.includes('transfer') || dl.includes('banco')) {
        recoveryTransfer += amt;
        deliveriesAndVouchers.push({
          concept: desc.slice(0, 28),
          document: 'Transferencia (Abono CxC)',
          bankOrExpense: amt,
          income: 0,
          distribution: amt,
          date: todayDisplay,
        });
      } else if (dl.includes('tarjeta') || dl.includes('pos')) {
        recoveryCard += amt;
        deliveriesAndVouchers.push({
          concept: desc.slice(0, 28),
          document: 'POS Tarjeta (Abono CxC)',
          bankOrExpense: 0,
          income: 0,
          distribution: amt,
          date: todayDisplay,
        });
      } else if (dl.includes('cheque')) {
        recoveryCheck += amt;
      } else {
        recoveryCash += amt;
      }
    }

    // 4. Gastos menores de caja chica
    for (const exp of expenses) {
      deliveriesAndVouchers.push({
        concept: exp.description,
        document: 'Gasto / Egreso de Caja',
        bankOrExpense: exp.amount,
        income: 0,
        distribution: exp.amount,
        date: todayDisplay,
      });
    }

    const html = buildCashClosingDocumentHtml({
      branding,
      stationName: activeStation?.name || 'Matriz',
      dateStr: new Date().toLocaleString('es-SV'),
      dateFrom: todayIso,
      dateTo: todayIso,
      outgoingCashier: getSafeOperatorLabel(outgoingCashierEmail || user?.email, 'Cajero POS'),
      incomingCashier: incomingCashierEmail && incomingCashierEmail !== 'SIN_RELEVO' ? incomingCashierEmail : undefined,
      salesCash: systemCashSales || 0,
      salesCard: systemCardSales || 0,
      salesTransfer: systemTransferSales || 0,
      salesCredit: systemCreditSales || 0,
      salesCheck: systemCheckSales || 0,
      recoveryCash,
      recoveryCard,
      recoveryTransfer,
      recoveryCheck,
      totalSales: (systemCashSales || 0) + (systemCardSales || 0) + (systemTransferSales || 0) + (systemCreditSales || 0) + (systemCheckSales || 0),
      baseFloat: countedBaseFloat || 0,
      physicalCash: countedDeliveryCash || 0,
      expensesTotal: totalExpenses || 0,
      difference: cashDifference || 0,
      denominations: cashDenominations,
      baseFloatDenominations,
      deliveriesAndVouchers,
      notes: closingDifferenceNote || undefined
    });
    printHtmlDocument(html, `Cuadre_Caja_${activeStation?.name || 'Matriz'}_${todayIso}`);
  };

  if (!isModuleAllowed('billing')) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-2xl border border-border shadow-md">
          <CardHeader>
            <CardTitle className="text-base font-black flex items-center gap-2">
              <Lock size={18} className="text-amber-500" /> Módulo de Facturación Desactivado
            </CardTitle>
            <CardDescription className="text-xs">
              Esta empresa opera en modo <strong>Solo Inventario / Facturador Externo</strong>. Puedes gestionar los descargos automáticos por JSON desde Logística.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button onClick={() => router.push('/logistica?tab=descargos-dte')} className="rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white">
              Ir a Descargos DTE Externos
            </Button>
            <Button variant="outline" onClick={() => router.push('/')} className="rounded-xl text-xs font-bold">
              Volver al Inicio
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-transparent pt-2 sm:pt-3 pb-8">
      {/* Header Estilo Terminal Glass */}
      <div className="w-full max-w-[1920px] mx-auto px-2 sm:px-4 md:px-6 mb-5 print:hidden relative z-10">
      <div className="w-full flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 exec-glass-shell p-4 px-5 sm:px-6 rounded-3xl">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" className="w-8 h-8 rounded-lg bg-white/50 dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:bg-slate-200 dark:hover:bg-white/10" onClick={() => router.push('/')}>
            <ArrowLeft className="text-slate-600 dark:text-white/50" size={16} />
          </Button>
          <div>
            <h1 className="text-sm md:text-base font-bold font-headline">Terminal de Ventas NexWay</h1>
            <p className="text-[11px] text-slate-500 dark:text-white/40 mt-0.5">Gestión de caja y facturación con DTE</p>
            {activeStation ? (
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 dark:bg-[#5b5ef4]/20 text-blue-700 dark:text-[#7c7fff] border border-blue-200 dark:border-[#5b5ef4]/30">
                  <Store size={10} /> {activeStation.name}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25">
                  <Warehouse size={10} /> {activeStation.warehouse_name}
                </span>
                {activeStation.station_role === 'PREFACTURACION_ONLY' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 animate-pulse">
                    📋 ESTACIÓN DE PRE-FACTURACIÓN (SOLO VALES)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
                    👑 CAJA EMISORA PRINCIPAL (DTE)
                  </span>
                )}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                ⚠ Sin caja asignada — stock global visible
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-white/30 tracking-wider hidden sm:inline whitespace-nowrap">Estación/Caja</span>
            <Select 
              value={activeStation?.id || ''} 
              onValueChange={handleAssignStation}
              disabled={!!establishedStationId}
            >
              <SelectTrigger className="h-8 w-[160px] text-xs rounded-lg bg-white/50 dark:bg-white/5 border-slate-200 dark:border-white/10 font-medium text-slate-700 dark:text-white/70">
                <SelectValue placeholder="Seleccionar..." />
              </SelectTrigger>
              <SelectContent className="rounded-xl dark:bg-[#0a0a14] dark:border-white/10">
                {filteredAvailableStations.map((station: any) => (
                  <SelectItem key={station.id} value={station.id} className="text-xs">
                    {station.name} ({station.warehouse_name})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Acciones para establecer/liberar caja fija */}
            {activeStation && (
              establishedStationId === activeStation.id ? (
                <div className="inline-flex items-center gap-1.5">
                  <span
                    title="Esta estación está fijada como caja predeterminada en este equipo"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 select-none"
                  >
                    🔒 Caja Fija
                  </span>
                  {isUserAdmin && (
                    <Button 
                      type="button"
                      variant="outline" 
                      size="sm" 
                      onClick={handleClearEstablishedStation}
                      className="h-8 px-3 border-rose-500/30 text-rose-600 dark:text-rose-400 bg-rose-500/10 dark:bg-rose-500/15 hover:bg-rose-500/20 rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      Cambiar / Liberar
                    </Button>
                  )}
                </div>
              ) : (
                <Button 
                  type="button"
                  variant="outline" 
                  size="sm" 
                  onClick={handleEstablishStation}
                  className="h-8 px-3 border-indigo-500/30 text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 dark:bg-indigo-500/15 hover:bg-indigo-500/20 rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  Fijar esta Caja
                </Button>
              )
            )}
          </div>

          {/* Indicador de Conectividad, Modo Contingencia MH, Existencias Offline y Cola */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={openOfflineStockViewer}
              className="h-8 px-2.5 flex items-center gap-1.5 text-[11px] font-bold rounded-lg border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20"
              title="Consultar existencias de todas las bodegas y pasillos (funciona incluso sin internet)"
            >
              <Package size={13} />
              <span>Existencias{!isOnline ? ' (Offline)' : ''}</span>
            </Button>

            {!isOnline || (activeContingency && activeContingency.tipoContingencia !== 3) ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setIsContingencyDialogOpen(true)}
                className="h-8 px-2.5 flex items-center gap-1.5 text-[11px] font-black uppercase rounded-lg shadow-sm animate-pulse"
                title="Gestionar sesión activa de Contingencia MH"
              >
                <WifiOff size={14} />
                <span>
                  CONTINGENCIA MH ({activeContingency?.dtes?.length || offlineQueue.length} DTE)
                </span>
              </Button>
            ) : activeContingency && (activeContingency.dtes?.length || 0) > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsContingencyDialogOpen(true)}
                className="h-8 px-2.5 flex items-center gap-1.5 text-[11px] font-bold rounded-lg border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25"
                title="Ya estás en línea · Tienes DTEs de contingencia pendientes de transmitir a Hacienda"
              >
                <Wifi size={13} className="text-emerald-500" />
                <span>En Línea · {activeContingency.dtes.length} DTE Contingencia</span>
              </Button>
            ) : offlineQueue.length > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={triggerOfflineSync}
                disabled={isSyncingOffline}
                className="h-8 px-3 border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 rounded-lg text-[11px] font-bold flex items-center gap-1.5"
                title="Haga clic para sincronizar las ventas guardadas localmente"
              >
                {isSyncingOffline ? (
                  <>
                    <RefreshCw size={13} className="animate-spin text-amber-500" />
                    <span>Sincronizando {offlineQueue.length}...</span>
                  </>
                ) : (
                  <>
                    <CloudOff size={13} className="text-amber-500" />
                    <span>Sincronizar {offlineQueue.length} Venta(s)</span>
                  </>
                )}
              </Button>
            ) : (
              <button
                type="button"
                onClick={() => setIsContingencyDialogOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 font-semibold px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 transition-colors"
                title="Conexión activa · Clic si necesitas activar Modo Contingencia MH manualmente"
              >
                <Wifi size={13} />
                <span className="hidden md:inline">Online · MH</span>
              </button>
            )}
          </div>

          <ModuleManualButton moduleKey="billing" compact />
          <ModeToggle />
        </div>
      </div>
      </div>

      <div className="w-full max-w-[1920px] mx-auto px-2 sm:px-4 md:px-6 print:hidden relative z-10">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6 w-full">
          <div className="flex flex-wrap items-center gap-2">
            <TabsList className="exec-glass-card p-1.5 h-auto rounded-full flex flex-wrap w-fit max-w-full justify-start gap-1">
              {config?.['billing_facturacion'] !== false && isTabVisible('billing_facturacion') && (
                <TabsTrigger data-tour-id="tab-pos" value="facturacion" className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5">
                  <ShoppingCart size={14} /> Venta
                </TabsTrigger>
              )}
              {isTabVisible('cotizacion') && (
                <TabsTrigger value="cotizacion" className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5">
                  <FileText size={14} /> Cotización
                </TabsTrigger>
              )}
              {config?.['billing_historial'] !== false && isTabVisible('billing_historial') && (
                <TabsTrigger data-tour-id="tab-history" value="historial" className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5">
                  <History size={14} /> Historial
                </TabsTrigger>
              )}
              {config?.['billing_arqueo'] !== false && isTabVisible('billing_arqueo') && (
                <TabsTrigger data-tour-id="tab-arqueo" value="arqueo" className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5">
                  <Calculator size={14} /> Arqueo / Cierre
                </TabsTrigger>
              )}
              {config?.['billing_creditos'] !== false && isTabVisible('billing_creditos') && (
                <TabsTrigger data-tour-id="tab-creditos" value="creditos" className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5">
                  <Wallet size={14} /> Créditos / Abonos
                </TabsTrigger>
              )}
              {config?.['billing_ajustes'] !== false && isTabVisible('billing_ajustes') && (
                <TabsTrigger value="ajustes_devoluciones" className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5">
                  <ArrowDownCircle size={14} /> Ajustes
                </TabsTrigger>
              )}
            </TabsList>

            {(isSubTabVisible('billing_conteo_rutinario') || isTabVisible('rutas_moto')) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="exec-glass-card rounded-full px-3.5 h-9 font-bold text-xs flex items-center gap-1.5 shadow-sm"
                  >
                    <SlidersHorizontal size={13} />
                    Más POS
                    {motoLiveBadgeCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[9.5px] font-black">
                        {motoLiveBadgeCount}
                      </span>
                    )}
                    <ChevronDown size={13} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-60 rounded-xl p-1.5">
                  <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Herramientas de Sala de Ventas
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {isSubTabVisible('billing_conteo_rutinario') && (
                    <DropdownMenuItem onClick={() => setIsRoutineCountOpen(true)} className="gap-2 text-xs font-semibold cursor-pointer rounded-lg">
                      <ClipboardCheck size={14} className="text-emerald-600" /> Conteo Rutinario
                    </DropdownMenuItem>
                  )}
                  {isTabVisible('rutas_moto') && (
                    <DropdownMenuItem onClick={() => setIsMotoSyncOpen(true)} className="gap-2 text-xs font-semibold cursor-pointer rounded-lg justify-between">
                      <span className="flex items-center gap-2">
                        <Bike size={14} className="text-red-600" /> Rutas Motoristas
                      </span>
                      {motoLiveBadgeCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[9.5px] font-black">
                          {motoLiveBadgeCount}
                        </span>
                      )}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          {/* TAB VENTA (Responsive optimizado para Tablet y Desktop) */}
          <TabsContent value="facturacion" className="outline-none animate-in fade-in duration-300">
            {/* SUPERFICIE ÚNICA UNIFICADA — FACTURACIÓN POS (SIN BLOQUES SEPARADOS) */}
            <div className="exec-glass-shell rounded-3xl overflow-visible">
              {/* FRANJA 1: TIPO DE DOCUMENTO, TURNO Y ACCIONES RÁPIDAS */}
              <div className="px-5 py-3 border-b border-slate-200/70 dark:border-white/10 bg-white/45 dark:bg-slate-900/35 flex flex-wrap items-center justify-between gap-2 rounded-t-3xl">
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Selector segmentado CF / CCF */}
                  <div className="inline-flex items-center p-1 rounded-full bg-white/75 dark:bg-slate-900/60 border border-slate-200/80 dark:border-white/10 shadow-sm">
                    <button
                      type="button"
                      onClick={() => setDocType('CF')}
                      className={`px-3.5 py-1 rounded-full text-[11px] font-black transition-all ${
                        docType === 'CF'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Factura CF (01)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocType('CCF')}
                      className={`px-3.5 py-1 rounded-full text-[11px] font-black transition-all ${
                        docType === 'CCF'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Crédito Fiscal CCF (03)
                    </button>
                  </div>

                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-background border border-border text-muted-foreground">
                    <Calendar size={11} className="text-indigo-500" />
                    Emisión: {activeShiftDateObj.toLocaleDateString('es-SV', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>

                  {docType === 'CCF' && selectedCustomer && (
                    ccfMhValidation?.isReady ? (
                      <span
                        title={`NIT: ${selectedCustomer.nit || '—'} · NRC: ${selectedCustomer.nrc || '—'}`}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30"
                      >
                        <ShieldCheck size={11} /> MH Listo
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickCustomerMode(selectedCustomer?.id ? 'edit' : 'new');
                          setIsQuickCustomerModalOpen(true);
                        }}
                        title={[
                          ...(ccfMhValidation?.formatErrors || []),
                          ...(ccfMhValidation?.missing?.length ? [`Faltan: ${ccfMhValidation.missing.join(', ')}`] : []),
                        ].join(' · ')}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/40 hover:bg-amber-500/25 transition-colors"
                      >
                        <AlertTriangle size={11} />
                        Datos MH ({(ccfMhValidation?.missing?.length || 0) + (ccfMhValidation?.formatErrors?.length || 0)}) · Corregir
                      </button>
                    )
                  )}

                  {selectedCustomer?.is_gran_contribuyente && docType === 'CCF' && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9.5px] font-black bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/35">
                      Ret. 1% IVA
                    </span>
                  )}

                  {cart.length > 0 && (
                    <span className="text-[10.5px] font-mono font-bold text-indigo-600 dark:text-indigo-300 px-2 py-0.5 rounded-md bg-indigo-500/10">
                      {cart.length} ítem(s)
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const destId = activeStation?.warehouse_id || warehouses[0]?.id || '';
                      const otherWh = warehouses.find((w) => w.id !== destId);
                      setQtDestWh(destId);
                      if (otherWh) setQtOriginWh(otherWh.id);
                      if (cart.length > 0 && !qtSku) setQtSku(cart[cart.length - 1].sku);
                      setQtPriority('URGENTE');
                      setIsQuickTransferOpen(true);
                    }}
                    className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20"
                    title="Crear solicitud de traslado y avisar en vivo al bodeguero (Mi Buzón)"
                  >
                    Pedir a Bodega
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIsSalesRequisitionOpen(true)}
                    className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold border-teal-500/40 text-teal-700 dark:text-teal-300 bg-teal-500/10 hover:bg-teal-500/20"
                    title="Abrir Hoja de Pedido independiente de Sala de Ventas"
                  >
                    Hoja Pedido
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      loadProductCombos().then(list => setProductCombos(list.filter(c => c.active))).catch(() => {});
                      setIsComboModalOpen(true);
                    }}
                    className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold"
                    title="Agregar productos con complementos (desglose parcial)"
                  >
                    Complementos ({productCombos.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      loadCrmPromotions().then(list => setCrmPromotions(list.filter(p => p.active))).catch(() => {});
                      fetchCommercialPromotionsAndSettings()
                        .then(res => setCommercialPromos((res.promotions || []).filter(p => p.activa && (!p.fecha_fin || new Date(p.fecha_fin).getTime() >= Date.now()))))
                        .catch(() => {});
                      setIsPromoModalOpen(true);
                    }}
                    className={`h-7 px-2.5 rounded-lg text-[10.5px] font-bold transition-all ${
                      matchedPromotions.length > 0
                        ? 'border-pink-500 text-white bg-pink-600 hover:bg-pink-700 animate-pulse'
                        : ''
                    }`}
                    title="Ver promociones CRM disponibles para esta venta"
                  >
                    Promociones{matchedPromotions.length + commercialPromos.length > 0 ? ` (${matchedPromotions.length + commercialPromos.length})` : ''}
                  </Button>
                  <SalesDaysSummaryModal
                    warehouseId={activeWarehouse?.id || null}
                    warehouseName={activeWarehouse?.name || activeStation?.warehouse_name || null}
                    branchId={activeBranchId || null}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => { fetchQuotations(); setShowQuotationsDialog(true); }}
                    className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold border-indigo-500/40 text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 gap-1.5"
                  >
                    <FileText size={12} />
                    Cargar Cotización
                    {quotationsList.length > 0 && (
                      <span className="bg-indigo-600 text-white text-[9.5px] font-black px-1.5 rounded-full leading-tight">
                        {quotationsList.length}
                      </span>
                    )}
                  </Button>
                </div>
              </div>

              {/* FRANJA 2: CLIENTE RECEPTOR Y ASESOR INTEGRADOS EN UNA LÍNEA */}
              <div className="relative z-30 px-4 py-2.5 border-b border-border bg-background/40 flex flex-col lg:flex-row lg:items-center gap-3">
                <div className="flex-1 flex items-center gap-2 min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground shrink-0 hidden sm:inline">
                    Cliente:
                  </span>
                  <div className="relative flex-1 min-w-0">
                    {(() => {
                      const normalizeCustName = (raw?: string | null) => {
                        const s = String(raw || '').trim();
                        return /cliente\s*(de\s*)?mostrador/i.test(s) ? 'Cliente Consumidor Final' : s;
                      };
                      const qCust = customerName.trim().toLowerCase();
                      const liveMatches =
                        qCust.length >= 1 && !selectedCustomer
                          ? (customers || [])
                              .filter((c: any) => {
                                const display = normalizeCustName(c.name).toLowerCase();
                                return (
                                  display.includes(qCust) ||
                                  String(c.name || '').toLowerCase().includes(qCust) ||
                                  String(c.nit || '').toLowerCase().includes(qCust) ||
                                  String(c.nrc || '').toLowerCase().includes(qCust)
                                );
                              })
                              .slice(0, 6)
                          : [];
                      const selectLiveCustomer = (c: any) => {
                        const cleanName = normalizeCustName(c.name);
                        const catNorm = String(c.category || c.doc_type || c.tipo_contribuyente || '')
                          .toLowerCase()
                          .normalize('NFD')
                          .replace(/[\u0300-\u036f]/g, '');
                        const hasNrc = Boolean(c.nrc && String(c.nrc).trim().length > 0);
                        const isCcfClient =
                          hasNrc ||
                          catNorm.includes('credito') ||
                          catNorm.includes('ccf') ||
                          catNorm.includes('contribuyente') ||
                          catNorm.includes('empresa') ||
                          catNorm.includes('juridic');
                        setSelectedCustomer({ ...c, name: cleanName });
                        setCustomerName(cleanName);
                        setCustomerEmail(c.email || '');
                        setDocType(isCcfClient ? 'CCF' : 'CF');
                      };
                      return (
                        <>
                          <Input
                            placeholder="Cliente Consumidor Final — escribe nombre, NIT o NRC y presiona Enter..."
                            value={customerName}
                            onChange={e => {
                              setCustomerName(e.target.value);
                              if (selectedCustomer && e.target.value !== selectedCustomer.name) {
                                setSelectedCustomer(null);
                              }
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && liveMatches.length > 0) {
                                e.preventDefault();
                                selectLiveCustomer(liveMatches[0]);
                              }
                            }}
                            className="h-9 bg-background border-border rounded-xl text-xs font-semibold"
                          />
                          {liveMatches.length > 0 && (
                            <div className="absolute left-0 right-0 top-10 z-[90] rounded-xl border border-indigo-500/30 bg-card shadow-2xl overflow-hidden divide-y divide-border/60">
                              {liveMatches.map((c: any, idx: number) => {
                                const hasNrc = Boolean(c.nrc && String(c.nrc).trim().length > 0);
                                const displayName = normalizeCustName(c.name);
                                return (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => selectLiveCustomer(c)}
                                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-indigo-500/10 transition-colors ${
                                      idx === 0 ? 'bg-indigo-500/5' : ''
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-foreground truncate">{displayName}</div>
                                      <div className="text-[10px] text-muted-foreground truncate">
                                        {hasNrc ? `NRC: ${c.nrc}` : c.nit ? `NIT: ${c.nit}` : c.email || 'Cliente Consumidor Final'}
                                        {Number(c.credit_limit || 0) > 0 ? ` · Crédito: $${Number(c.credit_limit).toFixed(2)}` : ''}
                                      </div>
                                    </div>
                                    {idx === 0 && (
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-600 text-white shrink-0">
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

                  <Popover open={isCustomerPopoverOpen} onOpenChange={setIsCustomerPopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" title="Seleccionar cliente del directorio" className="h-9 w-9 shrink-0 rounded-xl px-0">
                        <Users size={15} className="text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      className="z-[120] w-80 p-0 rounded-2xl overflow-hidden bg-popover border-border shadow-2xl"
                      align="end"
                      sideOffset={8}
                      collisionPadding={12}
                    >
                      <div className="p-3 border-b border-border">
                        <Input placeholder="Buscar cliente..." value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} className="h-8 text-xs rounded-lg" />
                      </div>
                      <ScrollArea className="h-48">
                        {filteredCustomers.map(c => {
                          const cleanName = /cliente\s*(de\s*)?mostrador/i.test(String(c.name || ''))
                            ? 'Cliente Consumidor Final'
                            : c.name;
                          const catNorm = String(c.category || c.doc_type || c.tipo_contribuyente || '')
                            .toLowerCase()
                            .normalize('NFD')
                            .replace(/[\u0300-\u036f]/g, '');
                          const hasNrc = Boolean(c.nrc && String(c.nrc).trim().length > 0);
                          const isCcfClient =
                            hasNrc ||
                            catNorm.includes('credito') ||
                            catNorm.includes('ccf') ||
                            catNorm.includes('contribuyente') ||
                            catNorm.includes('empresa') ||
                            catNorm.includes('juridic');
                          return (
                            <div
                              key={c.id}
                              onClick={() => {
                                setSelectedCustomer({ ...c, name: cleanName });
                                setCustomerName(cleanName);
                                setCustomerEmail(c.email || '');
                                setDocType(isCcfClient ? 'CCF' : 'CF');
                                setIsCustomerPopoverOpen(false);
                              }}
                              className="p-2.5 hover:bg-muted cursor-pointer border-b border-border/50 transition-colors flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-[11px] font-bold text-foreground truncate">{cleanName}</p>
                                <p className="text-[9.5px] text-muted-foreground mt-0.5 truncate">
                                  {hasNrc ? `NRC: ${c.nrc}` : c.email || 'Cliente Consumidor Final'}
                                </p>
                              </div>
                              <span
                                className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${
                                  isCcfClient
                                    ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30'
                                    : 'bg-muted text-muted-foreground'
                                }`}
                              >
                                {isCcfClient ? 'CCF' : 'CF'}
                              </span>
                            </div>
                          );
                        })}
                      </ScrollArea>
                    </PopoverContent>
                  </Popover>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setQuickCustomerMode(selectedCustomer?.id ? 'edit' : 'new');
                      setIsQuickCustomerModalOpen(true);
                    }}
                    title={
                      selectedCustomer?.id
                        ? 'Ajustes rápidos del cliente seleccionado (correo DTE, NIT, NRC, giro, crédito)'
                        : 'Registrar un cliente nuevo rápidamente sin salir del POS'
                    }
                    className={`h-9 shrink-0 rounded-xl px-2.5 text-xs font-bold gap-1.5 ${
                      selectedCustomer?.id
                        ? 'border-indigo-500/40 text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20'
                        : ''
                    }`}
                  >
                    {selectedCustomer?.id ? <UserCog size={14} /> : <UserPlus size={14} />}
                    <span className="hidden sm:inline">
                      {selectedCustomer?.id ? 'Ajustar' : '+ Cliente'}
                    </span>
                  </Button>

                  <CustomerQuickDrawer
                    customer={selectedCustomer}
                    customerId={selectedCustomer?.id || null}
                    customerName={selectedCustomer?.name || customerName || ''}
                    branchId={!canSeeAllBranches ? (userAssignedBranchId || activeBranchId) : null}
                    onAddToCart={handleAddToCartFromHistory}
                  />
                  <CustomerHistoryDialog
                    customerId={selectedCustomer?.id || null}
                    customerName={selectedCustomer?.name || customerName || ''}
                    branchId={!canSeeAllBranches ? (userAssignedBranchId || activeBranchId) : null}
                    onAddToCart={handleAddToCartFromHistory}
                    onAddMultipleToCart={handleAddMultipleToCartFromHistory}
                  />

                  <QuickCustomerEditDialog
                    open={isQuickCustomerModalOpen}
                    onOpenChange={setIsQuickCustomerModalOpen}
                    customer={quickCustomerMode === 'edit' ? selectedCustomer : null}
                    initialName={quickCustomerMode === 'new' ? customerName : ''}
                    canEditCredit={isUserAdmin}
                    onSaved={(savedCust, isNewCust) => {
                      setCustomers((prev) =>
                        isNewCust
                          ? [savedCust, ...prev]
                          : prev.map((c) => (c.id === savedCust.id ? { ...c, ...savedCust } : c))
                      );
                      setSelectedCustomer(savedCust);
                      setCustomerName(savedCust.name || '');
                      setCustomerEmail(savedCust.email || '');
                      const hasNrc = Boolean(savedCust.nrc && String(savedCust.nrc).trim().length > 0);
                      const catNorm = String(savedCust.tipo_contribuyente || savedCust.category || '').toLowerCase();
                      if (hasNrc || catNorm.includes('ccf') || catNorm.includes('contribuyente')) {
                        setDocType('CCF');
                      }
                    }}
                  />
                </div>

                {/* Vendedor / Asesor compacto inline */}
                <div className="flex items-center gap-2 lg:w-64 shrink-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1 shrink-0">
                    <UserCheck size={12} /> Asesor:
                  </span>
                  <Select value={selectedSellerEmail} onValueChange={setSelectedSellerEmail}>
                    <SelectTrigger className="h-9 rounded-xl text-xs font-bold flex-1">
                      <SelectValue placeholder="Seleccionar Asesor" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {appUsersList.map(u => (
                        <SelectItem key={u.id} value={u.email} className="text-xs">
                          {u.full_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* CUERPO PRINCIPAL UNIDO (DIVIDIDO SOLO POR LÍNEA VERTICAL FINA 1px) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-border">
                {/* ZONA IZQUIERDA (68%): BUSCADOR PROTAGONISTA + TABLA VIVA DE FACTURA */}
                <div className="xl:col-span-8 flex flex-col min-h-[470px]">
                  {/* Buscador unificado por nombre, SKU o código de barras */}
                  <form onSubmit={handleSearchInventory} className="px-4 py-3 border-b border-border/70 flex gap-2 relative z-20">
                    <div className="relative flex-1">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
                      <Input
                        placeholder="Escribe nombre, SKU o escanea código de barras (Enter para agregar)..."
                        value={searchTerm}
                        onChange={e => {
                          const val = e.target.value;
                          setSearchTerm(val);
                          if (!val.trim()) {
                            setInventory([]);
                          } else {
                            setInventory(filterLocalCatalogInstant(val));
                          }
                        }}
                        className="pl-10 h-11 bg-background border-border rounded-xl text-xs md:text-sm font-medium focus-visible:ring-indigo-500"
                      />
                      {inventory.length > 0 && searchTerm.trim() !== '' && (
                        <div className="absolute left-0 right-0 mt-1.5 bg-popover border border-border shadow-2xl z-50 max-h-64 overflow-y-auto no-scrollbar rounded-xl divide-y divide-border/50">
                          {inventory.map((p) => {
                            const outOfStock = !p.is_service && (Number(p.quantity) || 0) <= 0;
                            return (
                            <div
                              key={p.id}
                              className={`px-3.5 py-2.5 flex justify-between items-center gap-3 transition-colors ${
                                outOfStock ? 'bg-rose-500/[0.04] opacity-80' : 'hover:bg-muted/60'
                              }`}
                            >
                              <div
                                onClick={() => {
                                  addToCart(p, '1/1');
                                  if (!outOfStock) {
                                    setSearchTerm('');
                                    setInventory([]);
                                  }
                                }}
                                className="flex flex-col gap-0.5 flex-1 min-w-0 cursor-pointer"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-xs font-bold text-foreground truncate">{p.name}</span>
                                  {outOfStock && (
                                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-rose-600/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 shrink-0">
                                      Sin existencia (0)
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-muted-foreground font-mono">
                                  SKU: {p.sku} {p.category ? `· ${p.category}` : ''} · Stock: {p.quantity}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                                {outOfStock ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const destId = activeStation?.warehouse_id || warehouses[0]?.id || '';
                                      const otherWh = warehouses.find((w) => w.id !== destId);
                                      setQtDestWh(destId);
                                      if (otherWh) setQtOriginWh(otherWh.id);
                                      setQtSku(p.sku);
                                      setQtSkuSearch(p.sku);
                                      setQtPriority('URGENTE');
                                      setIsQuickTransferOpen(true);
                                      setSearchTerm('');
                                      setInventory([]);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold"
                                  >
                                    Pedir a Bodega
                                  </button>
                                ) : (
                                  <>
                                    {getFractionOptionsForSku(p.sku || '').length > 1 && (
                                      <Select
                                        value="1/1"
                                        onValueChange={(fracVal) => {
                                          addToCart(p, fracVal);
                                          setSearchTerm('');
                                          setInventory([]);
                                        }}
                                      >
                                        <SelectTrigger className="h-7 px-2 text-[10px] font-bold rounded-lg bg-indigo-500/10 border-indigo-500/30 text-indigo-600 dark:text-indigo-300 w-[120px]">
                                          <SelectValue placeholder="Fracción" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {getFractionOptionsForSku(p.sku || '').map(fOpt => (
                                            <SelectItem key={fOpt.value} value={fOpt.value} className="text-xs">
                                              {fOpt.shortLabel}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        addToCart(p, '1/1');
                                        setSearchTerm('');
                                        setInventory([]);
                                      }}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold font-mono"
                                    >
                                      <span>${p.price.toFixed(2)}</span>
                                      <Plus size={12} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                          })}
                        </div>
                      )}
                    </div>
                    <Button type="submit" variant="secondary" className="h-11 px-4 rounded-xl text-xs font-bold gap-1.5 shrink-0">
                      <Search size={14} /> Buscar
                    </Button>
                  </form>

                  {/* Tabla viva de líneas del documento */}
                  <div className="flex-1 overflow-x-auto no-scrollbar">
                    <Table>
                      <TableHeader className="bg-muted/30 border-b border-border/70">
                        <TableRow className="hover:bg-transparent border-none">
                          <TableHead className="text-[10px] font-bold uppercase text-muted-foreground w-10 text-center h-9">#</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-muted-foreground h-9">Código</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-muted-foreground h-9">Descripción</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-indigo-500 dark:text-indigo-400 text-center h-9">Fracción</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-muted-foreground text-center w-28 h-9">Cantidad</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-muted-foreground text-right h-9">Precio Unit.</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-muted-foreground text-right pr-4 h-9">Subtotal</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cart.length === 0 ? (
                          <TableRow className="hover:bg-transparent border-none">
                            <TableCell colSpan={7} className="text-center py-16">
                              <div className="flex flex-col items-center justify-center gap-2">
                                <Package size={30} className="text-muted-foreground/30" />
                                <p className="text-xs font-semibold text-muted-foreground">
                                  Escribe un producto o escanea un código arriba para llenar el documento
                                </p>
                              </div>
                            </TableCell>
                          </TableRow>
                        ) : cart.map((item, idx) => (
                          <TableRow key={item.id} className="hover:bg-muted/30 border-b border-border/50 transition-colors">
                            <TableCell className="text-center text-xs font-mono text-muted-foreground">{idx + 1}</TableCell>
                            <TableCell className="text-xs font-mono text-muted-foreground whitespace-nowrap">{item.sku}</TableCell>
                            <TableCell className="font-semibold text-xs text-foreground py-2.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{item.name}</span>
                                {(item as any).isComboBlock && (
                                  <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[9px] font-black px-1.5 py-0">
                                    COMBO BLOQUE
                                  </Badge>
                                )}
                              </div>
                              {(item as any).isComboBlock && Array.isArray((item as any).comboComponents) && (
                                <div className="text-[10px] font-normal text-muted-foreground mt-0.5">
                                  Descuenta en inventario:{' '}
                                  {(item as any).comboComponents.map((c: any) => `${c.quantity}× ${c.name}`).join(' + ')}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-center">
                              {getFractionOptionsForSku(item.sku || '').length > 1 ? (
                                <Select
                                  value={(item as any).fractionText || '1/1'}
                                  onValueChange={(val) => updateCartFraction(item.id, val)}
                                >
                                  <SelectTrigger className="h-7 px-2 text-[10.5px] font-bold rounded-lg bg-indigo-500/10 border-indigo-500/30 text-indigo-600 dark:text-indigo-300 w-[118px] mx-auto">
                                    <SelectValue placeholder="1/1 Entero" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {getFractionOptionsForSku(item.sku || '').map(fOpt => (
                                      <SelectItem key={fOpt.value} value={fOpt.value} className="text-xs">
                                        {fOpt.shortLabel}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <span className="text-[10px] font-medium text-muted-foreground">Entero</span>
                              )}
                            </TableCell>
                            <TableCell className="text-center">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => updateCartQuantity(item.id, String(Math.max(1, (Number(item.quantity) || 1) - 1)))}
                                  className="h-7 w-6 rounded-md border border-border bg-muted/50 hover:bg-muted text-xs font-bold"
                                >
                                  −
                                </button>
                                <Input
                                  type="number"
                                  min="1"
                                  className="w-14 h-7 text-xs text-center bg-background border-border rounded-md font-bold font-mono px-1"
                                  value={item.quantity === 0 ? '' : item.quantity}
                                  onChange={(e) => updateCartQuantity(item.id, e.target.value)}
                                />
                                <button
                                  type="button"
                                  onClick={() => updateCartQuantity(item.id, String((Number(item.quantity) || 0) + 1))}
                                  className="h-7 w-6 rounded-md border border-border bg-muted/50 hover:bg-muted text-xs font-bold"
                                >
                                  +
                                </button>
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                className="w-20 h-7 text-xs text-right ml-auto bg-background border-border rounded-md font-mono font-bold px-2"
                                value={item.price}
                                onChange={(e) => updateCartPrice(item.id, e.target.value)}
                                title={(item as any).suppliesCost > 0 ? `Incluye +${Number((item as any).suppliesCost).toFixed(2)} de insumos fijos (Editable)` : 'Precio unitario editable'}
                              />
                            </TableCell>
                            <TableCell className="text-right pr-3">
                              <div className="flex items-center justify-end gap-2">
                                <span className="text-xs font-black font-mono text-indigo-600 dark:text-indigo-400">
                                  ${(item.price * (Number(item.quantity) || 0)).toFixed(2)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removeFromCart(item.id)}
                                  className="text-muted-foreground hover:text-rose-500 transition-colors p-1 rounded hover:bg-rose-500/10"
                                  title="Quitar línea"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Venta cruzada integrada limpiamente al pie de la tabla */}
                  {crossSellSuggestions.length > 0 && (
                    <div className="px-4 py-2.5 border-t border-border/70 bg-indigo-500/[0.04] flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-300 shrink-0">
                        Suelen llevar:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {crossSellSuggestions.map((sug) => (
                          <button
                            key={sug.sku}
                            type="button"
                            onClick={() => addToCart(sug.product, '1/1')}
                            title={`${sug.reason} · Stock: ${sug.stock.toFixed(1)}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-background border border-indigo-500/30 hover:bg-indigo-600 hover:text-white text-[10.5px] font-bold transition-colors"
                          >
                            <Plus size={11} />
                            <span className="max-w-[140px] truncate">{sug.name}</span>
                            <span className="font-mono opacity-80">${sug.price.toFixed(2)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* ZONA DERECHA (32%): RESUMEN FISCAL, PAGO Y COBRO INTEGRADOS */}
                <div className="xl:col-span-4 p-4 sm:p-5 flex flex-col justify-between gap-4 bg-muted/[0.12]">
                  <div className="space-y-4">
                    {/* Resumen fiscal limpio */}
                    <div className="space-y-1.5 pb-3 border-b border-border/70">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{docType === 'CCF' ? 'Subtotal Gravado' : 'Subtotal'}</span>
                        <span className="font-mono font-semibold text-foreground">
                          ${(docType === 'CCF' ? totalCart / 1.13 : totalCart).toFixed(2)}
                        </span>
                      </div>
                      {docType === 'CCF' && (
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>IVA (13%)</span>
                          <span className="font-mono font-semibold text-foreground">
                            ${(totalCart - totalCart / 1.13).toFixed(2)}
                          </span>
                        </div>
                      )}
                      {ivaRetention1 > 0 && (
                        <div className="flex items-center justify-between text-xs text-amber-600 dark:text-amber-400 font-bold">
                          <span>Retención 1% IVA (MH)</span>
                          <span className="font-mono">-${ivaRetention1.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex items-baseline justify-between pt-2">
                        <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                          Total a Pagar
                        </span>
                        <span className="text-3xl font-black font-mono tracking-tight text-emerald-600 dark:text-emerald-400">
                          ${netPayableTotal.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {/* Método de Pago en 1 toque */}
                    <div className="space-y-2">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider block">
                        Método de Pago
                      </Label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {['Efectivo', 'Tarjeta', 'Transferencia', 'Cheque', 'Mixto'].map(method => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method as PaymentMethod)}
                            className={`flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-[11px] font-bold transition-all border ${
                              paymentMethod === method
                                ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                                : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/60'
                            }`}
                          >
                            {method === 'Efectivo' && <Wallet size={12} />}
                            {method === 'Tarjeta' && <CardIcon size={12} />}
                            {method === 'Cheque' && <FileText size={12} />}
                            {method === 'Transferencia' && <Landmark size={12} />}
                            {method === 'Mixto' && <Layers size={12} />}
                            <span className="truncate">{method}</span>
                          </button>
                        ))}
                        {/* Solo mostrar botón Crédito en la barra del cajero si el cliente tiene crédito autorizado o ya fue aprobado por Encargado */}
                        {selectedCustomer && (creditStatusDetail.isAuthorizedCredit || creditOverrideAuth) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (creditValidation.needsOverride) {
                                setIsCreditAuthModalOpen(true);
                                return;
                              }
                              if (!creditValidation.disabled) {
                                setPaymentMethod('Credito');
                              }
                            }}
                            className={`flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-[11px] font-bold transition-all border ${
                              paymentMethod === 'Credito'
                                ? 'bg-amber-600 border-amber-600 text-white'
                                : creditValidation.needsOverride
                                ? 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                                : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/60'
                            }`}
                          >
                            <Receipt size={12} /> Crédito {creditValidation.needsOverride ? '🔒' : ''}
                          </button>
                        )}
                      </div>

                      {/* Si el cliente NO tiene crédito autorizado, el cajero no ve opción de crédito; solo botón de intervención de Encargado */}
                      {selectedCustomer && !creditStatusDetail.isAuthorizedCredit && !creditOverrideAuth && (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-muted/40 border border-border/70 text-[11px]">
                          <span className="text-muted-foreground font-medium">
                            Cliente de <strong className="text-foreground">Contado</strong> (sin crédito habilitado en Directorio).
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsCreditAuthModalOpen(true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/35 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-black transition-colors"
                          >
                            🔐 Solicitar Encargado (PIN)
                          </button>
                        </div>
                      )}

                      {(paymentMethod === 'Tarjeta' || paymentMethod === 'Transferencia') && (
                        <div className="px-3 py-2 rounded-xl bg-muted/50 border border-border/70 text-[11px] text-muted-foreground flex items-center gap-2">
                          {paymentMethod === 'Tarjeta' ? <CardIcon size={13} className="text-blue-500 shrink-0" /> : <Landmark size={13} className="text-indigo-500 shrink-0" />}
                          <span>
                            {paymentMethod === 'Tarjeta'
                              ? 'Los datos de tarjeta se confirman al pulsar Cobrar.'
                              : 'El banco y referencia se confirman al pulsar Cobrar.'}
                          </span>
                        </div>
                      )}

                      {/* Semáforo de Crédito */}
                      {selectedCustomer && (() => {
                        const isCashOnly = !creditStatusDetail.isAuthorizedCredit && !creditOverrideAuth;
                        const isGreen = Boolean(creditOverrideAuth) || (!isCashOnly && !creditValidation.needsOverride && !creditValidation.disabled);
                        const isRed = !creditOverrideAuth && !isCashOnly && (
                          creditStatusDetail.isExceeded ||
                          String(creditValidation.reason || '').toLowerCase().includes('exced') ||
                          String(creditValidation.reason || '').toLowerCase().includes('vencid') ||
                          String(creditValidation.reason || '').toLowerCase().includes('sobregiro')
                        );
                        return (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setShowCreditDetails(prev => !prev)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-bold transition-all ${
                                  isCashOnly
                                    ? 'bg-muted/70 border-border text-muted-foreground'
                                    : isGreen
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                    : isRed
                                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'
                                    : 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200'
                                }`}
                              >
                                <span>{isCashOnly ? '⚪' : isGreen ? '🟢' : isRed ? '🔴' : '🟡'}</span>
                                <span>
                                  {creditOverrideAuth
                                    ? 'Crédito Autorizado ✓'
                                    : isCashOnly
                                    ? 'Solo Contado (Sin crédito)'
                                    : isGreen
                                    ? 'Crédito Sano'
                                    : isRed
                                    ? 'Debe / Límite Excedido (Ver)'
                                    : 'Revisar Crédito (Ver)'}
                                </span>
                              </button>
                              {creditOverrideAuth && (
                                <button
                                  type="button"
                                  onClick={() => setCreditOverrideAuth(null)}
                                  className="text-[10px] font-bold text-muted-foreground underline hover:text-foreground"
                                >
                                  Revocar
                                </button>
                              )}
                            </div>

                            {showCreditDetails && (
                              <div className={`p-2.5 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                                isGreen
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                  : isRed
                                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                                  : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200'
                              }`}>
                                <div className="flex items-start gap-1.5 flex-1 min-w-[160px]">
                                  <AlertCircle size={13} className="shrink-0 mt-0.5" />
                                  <span className="leading-snug">{creditValidation.reason}</span>
                                </div>
                                {creditValidation.needsOverride && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => setIsCreditAuthModalOpen(true)}
                                    className={`h-7 px-2.5 text-[10px] font-black text-white rounded-lg shrink-0 ${
                                      isRed ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
                                    }`}
                                  >
                                    Autorizar PIN
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Botón protagonista de Cobro */}
                  <div className="space-y-2 pt-3 border-t border-border/70">
                    <button
                      type="button"
                      onClick={handleOpenCheckout}
                      disabled={cart.length === 0 || isProcessing}
                      className="w-full rounded-xl py-3.5 px-4 text-xs font-black text-white bg-indigo-600 hover:bg-indigo-700 shadow-lg shadow-indigo-600/20 tracking-wide transition-all disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle2 size={16} />
                      COBRAR Y EMITIR {docType === 'CCF' ? 'CCF' : 'DTE'}
                    </button>
                    {cart.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setCart([]);
                          setSelectedQuoteId(null);
                        }}
                        className="w-full h-7 text-[10.5px] font-bold text-muted-foreground hover:text-rose-500"
                      >
                        Limpiar líneas ({cart.length})
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* MODALES OPERATIVOS DEL POS (PRESERVADOS INTACTOS) */}
            <Dialog open={isPromoModalOpen} onOpenChange={setIsPromoModalOpen}>
              <DialogContent className="sm:max-w-lg rounded-2xl">
                <DialogHeader>
                  <DialogTitle className="text-sm font-black flex items-center gap-2">
                    Promociones Disponibles para Esta Venta (CRM IA)
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Detectamos automáticamente las promociones activas de CRM que califican para el carrito actual.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 py-1 max-h-[60vh] overflow-y-auto">
                  {matchedPromotions.length > 0 ? (
                    <div className="space-y-2">
                      <div className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">
                        Califican para esta venta ({matchedPromotions.length})
                      </div>
                      {matchedPromotions.map(m => {
                        const already = appliedPromoIds.includes(m.promotion.id);
                        return (
                          <div key={m.promotion.id} className="p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-xs font-black text-foreground">{m.promotion.title}</div>
                                <div className="text-[11px] text-muted-foreground">{m.promotion.description}</div>
                                <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold mt-0.5">
                                  ✓ {m.matchReason}
                                  {m.estimatedSavings > 0 ? ` · Ahorro: $${m.estimatedSavings.toFixed(2)}` : ''}
                                </div>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                disabled={already}
                                onClick={() => handleApplyPromotionToCart(m)}
                                className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0"
                              >
                                {already ? 'Aplicada ✓' : 'Aplicar'}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl border border-border bg-muted/20 text-center text-xs text-muted-foreground">
                      {cart.length === 0
                        ? 'Agrega productos al carrito para verificar si califican a una promoción.'
                        : 'Esta venta aún no cumple condiciones de las promociones activas.'}
                    </div>
                  )}
                  {commercialPromos.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-border">
                      <div className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">
                        Promociones Comerciales Unificadas ({commercialPromos.length})
                      </div>
                      {commercialPromos.map(cp => {
                        const already = appliedPromoIds.includes(cp.id);
                        return (
                          <div key={cp.id} className="p-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/5 flex items-center justify-between gap-2 text-[11px]">
                            <div>
                              <div className="font-bold text-foreground">{cp.nombre}</div>
                              <div className="text-muted-foreground">
                                {cp.tipo} · Hasta -{cp.descuento_max_pct}%
                                {cp.fecha_fin ? ` · Vence ${String(cp.fecha_fin).slice(0, 10)}` : ''}
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              disabled={already || cart.length === 0 || Number(cp.descuento_max_pct || 0) <= 0}
                              onClick={() => {
                                const pct = Number(cp.descuento_max_pct || 0);
                                const factor = Math.max(0, 1 - pct / 100);
                                setCart(prev =>
                                  prev.map(it => ({
                                    ...it,
                                    originalPrice: (it as any).originalPrice || it.price,
                                    price: Number((((it as any).originalPrice || it.price) * factor).toFixed(4)),
                                  }))
                                );
                                setAppliedPromoIds(prev => [...prev, cp.id]);
                                toast({
                                  title: `Promoción aplicada (-${pct}%)`,
                                  description: `"${cp.nombre}" aplicada al carrito actual.`,
                                });
                              }}
                              className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shrink-0"
                            >
                              {already ? 'Aplicada ✓' : `Aplicar -${cp.descuento_max_pct}%`}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {crmPromotions.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-border">
                      <div className="text-[10px] font-black uppercase text-muted-foreground">
                        Todas las Promociones Vigentes en CRM ({crmPromotions.length})
                      </div>
                      {crmPromotions.map(p => (
                        <div key={p.id} className="p-2.5 rounded-lg border border-border/60 bg-background/60 text-[11px]">
                          <div className="font-bold text-foreground">{p.title}</div>
                          <div className="text-muted-foreground">{p.description}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsPromoModalOpen(false)} className="h-9 rounded-xl text-xs">
                    Cerrar
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Dialog open={isComboModalOpen} onOpenChange={setIsComboModalOpen}>
              <DialogContent className="sm:max-w-lg rounded-2xl">
                <DialogHeader>
                  <DialogTitle className="text-sm font-black flex items-center gap-2">
                    Agregar Combo de Productos (Bloque Único o Parcial)
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Por defecto se factura como <strong>1 solo bloque</strong> con el nombre del combo (y descuenta cada componente en inventario).
                  </DialogDescription>
                </DialogHeader>
                {productCombos.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    No hay combos activos todavía. Créalos en <strong>Logística → 1. Inventario & Catálogo → Combos de Productos</strong>.
                  </div>
                ) : (
                  <div className="space-y-3 py-1">
                    <div className="flex flex-wrap gap-1.5">
                      {productCombos.map(c => (
                        <Button
                          key={c.id}
                          type="button"
                          size="sm"
                          variant={selectedComboObj?.id === c.id ? 'default' : 'outline'}
                          onClick={() => setSelectedComboId(c.id)}
                          className="h-8 text-xs font-bold rounded-xl"
                        >
                          {c.name} (${c.comboPrice.toFixed(2)})
                        </Button>
                      ))}
                    </div>
                    {selectedComboObj && (
                      <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                          <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px] font-bold">
                            <button
                              type="button"
                              onClick={() => setComboAddMode('block')}
                              className={`px-2.5 py-1 rounded-md transition-colors ${
                                comboAddMode === 'block'
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              1 Bloque (Combo)
                            </button>
                            <button
                              type="button"
                              onClick={() => setComboAddMode('split')}
                              className={`px-2.5 py-1 rounded-md transition-colors ${
                                comboAddMode === 'split'
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              Desglosar ítems
                            </button>
                          </div>
                          <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            Total: $
                            {selectedComboObj.items
                              .filter(it => comboCheckedSkus[it.sku] !== false)
                              .reduce((s, it) => s + it.quantity * it.unitPrice, 0)
                              .toFixed(2)}
                          </span>
                        </div>
                        {selectedComboObj.items.map(it => {
                          const checked = comboCheckedSkus[it.sku] !== false;
                          return (
                            <label
                              key={it.sku}
                              className={`flex items-center justify-between gap-2 p-2 rounded-lg border cursor-pointer text-xs transition-all ${
                                checked
                                  ? 'bg-card border-indigo-500/40'
                                  : 'bg-muted/30 border-border/50 opacity-55 line-through'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={e =>
                                    setComboCheckedSkus(prev => ({ ...prev, [it.sku]: e.target.checked }))
                                  }
                                  className="rounded"
                                />
                                <div className="min-w-0">
                                  <div className="font-bold truncate">{it.name}</div>
                                  <div className="text-[10px] font-mono text-muted-foreground">
                                    {it.sku} · {it.quantity}x ${it.unitPrice.toFixed(2)}
                                  </div>
                                </div>
                              </div>
                              <span className="font-mono font-bold shrink-0">
                                ${(it.quantity * it.unitPrice).toFixed(2)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsComboModalOpen(false)} className="h-9 rounded-xl text-xs">
                    Cerrar
                  </Button>
                  {selectedComboObj && (
                    <Button
                      type="button"
                      onClick={handleAddSelectedComboToCart}
                      className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                    >
                      {comboAddMode === 'block' ? 'Agregar Combo como 1 Bloque' : 'Agregar Desglosado al Carrito'}
                    </Button>
                  )}
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Dialog open={isSalesRequisitionOpen} onOpenChange={setIsSalesRequisitionOpen}>
              <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl">
                <DialogHeader>
                  <DialogTitle className="text-base font-black flex items-center gap-2">
                    Hoja de Pedido Oficial — Sala de Ventas
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Tus solicitudes se mantienen separadas de Bodega y agrupadas por Proveedor Habitual para que Compras emita la OC formal.
                  </DialogDescription>
                </DialogHeader>
                <ProcurementRequisitionSheet originArea="SALA_VENTAS" compact />
              </DialogContent>
            </Dialog>

            <Dialog
              open={isQuickTransferOpen}
              onOpenChange={(open) => {
                setIsQuickTransferOpen(open);
                if (!open) {
                  setQtSkuSearch('');
                  setQtNotes('');
                  setQtQty('1');
                  setQtSku('');
                  setQtSelectedProd(null);
                  setQtPriority('URGENTE');
                }
              }}
            >
              <DialogContent className="sm:max-w-md rounded-2xl max-h-[88dvh] flex flex-col overflow-hidden p-0 gap-0">
                <DialogHeader className="px-5 pt-4 pb-2.5 border-b border-border/60 shrink-0">
                  <DialogTitle className="text-sm font-black flex items-center gap-2">
                    Pedir Producto a Bodega (Traslado + Aviso)
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Genera la solicitud de traslado hacia tu Sala de Venta y notifica al bodeguero en vivo por Mi Buzón.
                  </DialogDescription>
                </DialogHeader>
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-3 space-y-3">
                  {/* Pedidos en curso hacia tu Sala de Venta — Recepción rápida en 1 clic */}
                  {(loadingIncomingTransfers || pendingIncomingTransfers.length > 0) && (
                    <div className="p-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                          <CheckCircle2 size={12} /> Pedidos por Recepcionar ({pendingIncomingTransfers.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => void loadPendingIncomingTransfers(qtDestWh || activeWarehouse?.id)}
                          className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                        >
                          Actualizar
                        </button>
                      </div>
                      {loadingIncomingTransfers && pendingIncomingTransfers.length === 0 ? (
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 py-1">
                          <Loader2 size={11} className="animate-spin" /> Consultando pedidos en curso...
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-0.5">
                          {pendingIncomingTransfers.map((tr) => {
                            const trItems = Array.isArray(tr.items) ? tr.items : [];
                            const summary = trItems
                              .slice(0, 2)
                              .map((it: any) => `${it.quantity}x ${it.name || it.sku}`)
                              .join(', ');
                            const isRecBusy = receivingQuickTransferId === tr.id;
                            return (
                              <div
                                key={tr.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-background/90 border border-border/70 text-[11px]"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono font-black text-[10px] text-indigo-600 dark:text-indigo-400">
                                      {tr.correlativo}
                                    </span>
                                    <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                      {tr.estado === 'DESPACHADO'
                                        ? 'En camino'
                                        : tr.estado === 'EN_PICKING'
                                        ? 'Preparando'
                                        : 'Solicitado'}
                                    </span>
                                  </div>
                                  <p className="text-[10.5px] text-muted-foreground truncate">
                                    {tr.origen_nombre} → {summary}{trItems.length > 2 ? '...' : ''}
                                  </p>
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={isRecBusy}
                                  onClick={() => handleReceiveQuickTransferInPos(tr.id)}
                                  className="h-7 px-2 text-[10px] font-black rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white gap-1 shrink-0"
                                  title="Confirmar recepción y sumar stock a Sala de Venta"
                                >
                                  {isRecBusy ? <Loader2 size={11} className="animate-spin" /> : <CheckCircle2 size={11} />}
                                  Recepcionar
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">Sale de (Bodega Origen)</Label>
                      <Select value={qtOriginWh} onValueChange={setQtOriginWh}>
                        <SelectTrigger className="h-8 text-xs mt-1"><SelectValue placeholder="Origen..." /></SelectTrigger>
                        <SelectContent>
                          {warehouses.map(w => (
                            <SelectItem key={w.id} value={w.id} className="text-xs">{w.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">Entra a (Sala de Venta / Dest.)</Label>
                      <Select value={qtDestWh} onValueChange={setQtDestWh}>
                        <SelectTrigger className="h-8 text-xs mt-1"><SelectValue placeholder="Destino..." /></SelectTrigger>
                        <SelectContent>
                          {warehouses.map(w => (
                            <SelectItem key={w.id} value={w.id} className="text-xs">{w.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                        Buscar Producto (SKU o Nombre) *
                      </Label>
                      {qtLoadingCatalog && (
                        <span className="text-[10px] text-indigo-500 font-bold flex items-center gap-1">
                          <Loader2 size={10} className="animate-spin" /> Buscando...
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={qtSkuSearch}
                        onChange={(e) => setQtSkuSearch(e.target.value.toUpperCase())}
                        placeholder="Escribe nombre o SKU del producto..."
                        className="h-9 pl-8 pr-8 text-xs font-semibold uppercase rounded-xl"
                      />
                      {qtSkuSearch && (
                        <button
                          type="button"
                          onClick={() => setQtSkuSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    {/* Producto actualmente elegido */}
                    {qtSku && (
                      <div className="px-3 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-mono font-black text-emerald-700 dark:text-emerald-300">
                            SELECCIONADO: {qtSku}
                          </p>
                          <p className="text-xs font-bold text-foreground truncate">
                            {qtSelectedProd?.name || qtCatalog.find((p) => p.sku === qtSku)?.name || qtSku}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setQtSku('');
                            setQtSelectedProd(null);
                          }}
                          className="text-[10px] font-bold text-muted-foreground hover:text-rose-500 shrink-0"
                        >
                          Cambiar
                        </button>
                      </div>
                    )}

                    {/* Listado táctil independiente del buscador del POS */}
                    <div className="max-h-40 overflow-y-auto overscroll-contain rounded-xl border border-border bg-muted/20 divide-y divide-border/50">
                      {qtLoadingCatalog && qtCatalog.length === 0 ? (
                        <div className="p-4 text-center text-[11px] text-muted-foreground flex items-center justify-center gap-1.5">
                          <Loader2 size={12} className="animate-spin" /> Cargando productos...
                        </div>
                      ) : qtCatalog.length === 0 ? (
                        <div className="p-4 text-center text-[11px] text-muted-foreground">
                          No se encontraron productos para “{qtSkuSearch || 'este filtro'}”.
                        </div>
                      ) : (
                        qtCatalog.map((p) => {
                          const isChosen = qtSku === p.sku;
                          return (
                            <button
                              key={p.sku}
                              type="button"
                              onClick={() => {
                                setQtSku(p.sku);
                                setQtSelectedProd(p);
                              }}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                                isChosen
                                  ? 'bg-indigo-600/15 text-foreground'
                                  : 'hover:bg-muted/60 text-foreground'
                              }`}
                            >
                              <div className="min-w-0">
                                <span className="text-[10px] font-mono font-bold text-indigo-600 dark:text-indigo-400 block">
                                  {p.sku}
                                </span>
                                <span className="text-xs font-semibold truncate block">{p.name}</span>
                              </div>
                              <span
                                className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-full shrink-0 ${
                                  p.originStock > 0
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                Disp: {p.originStock}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                  <div>
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Cantidad a Pedir *</Label>
                    <Input
                      type="number"
                      min={1}
                      step={1}
                      value={qtQty}
                      onChange={e => setQtQty(e.target.value)}
                      className="h-9 text-xs font-mono font-bold mt-1 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Prioridad en Mi Buzón</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setQtPriority('URGENTE')}
                        className={`h-8 rounded-xl text-[11px] font-black border transition-all ${
                          qtPriority === 'URGENTE'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-muted/40 text-muted-foreground border-border'
                        }`}
                      >
                        URGENTE (Timbre Bodega)
                      </button>
                      <button
                        type="button"
                        onClick={() => setQtPriority('NORMAL')}
                        className={`h-8 rounded-xl text-[11px] font-bold border transition-all ${
                          qtPriority === 'NORMAL'
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-muted/40 text-muted-foreground border-border'
                        }`}
                      >
                        Normal (Reposición)
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Nota para Bodega (opc.)</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Cliente esperando en mostrador',
                        'Reposición de Sala de Venta',
                        'Urgente para facturar hoy',
                      ].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setQtNotes(chip)}
                          className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted hover:bg-accent border border-border text-muted-foreground hover:text-foreground"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                    <Input
                      value={qtNotes}
                      onChange={e => setQtNotes(e.target.value)}
                      placeholder="Ej. Cliente esperando en mostrador..."
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
                <DialogFooter className="px-5 py-3 border-t border-border/60 bg-muted/20 shrink-0 flex flex-row justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setIsQuickTransferOpen(false)} className="h-8 rounded-xl text-xs">
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    disabled={sendingQuickTransfer}
                    onClick={handleSubmitQuickTransfer}
                    className="h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1"
                  >
                    {sendingQuickTransfer ? <Loader2 size={12} className="animate-spin" /> : null}
                    Enviar Solicitud a Bodega
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* VISOR INSTANTÁNEO DE EXISTENCIAS POR BODEGA (100% FUNCIONAL SIN INTERNET) */}
            <Dialog open={isOfflineStockViewerOpen} onOpenChange={setIsOfflineStockViewerOpen}>
              <DialogContent className="sm:max-w-2xl rounded-2xl max-h-[88dvh] flex flex-col overflow-hidden p-0 gap-0">
                <DialogHeader className="px-5 pt-4 pb-3 border-b border-border/60 shrink-0">
                  <div className="flex items-center justify-between gap-2 pr-6">
                    <div>
                      <DialogTitle className="text-sm font-black flex items-center gap-2">
                        <Package size={16} className="text-indigo-500" />
                        Consulta Rápida de Existencias {!isOnline ? '(Modo Sin Internet ⚡)' : '(Respaldo Local Activo)'}
                      </DialogTitle>
                      <DialogDescription className="text-[11px] mt-0.5">
                        {offlineStockSnapshot.products.length} producto(s) disponibles localmente
                        {offlineStockSnapshot.timestamp
                          ? ` · Última sincronización: ${new Date(offlineStockSnapshot.timestamp).toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })}`
                          : ''}
                        . Las ventas en contingencia descuentan este saldo en tiempo real.
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>

                <div className="px-5 py-3 border-b border-border/50 bg-muted/20 shrink-0">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={offlineStockSearch}
                      onChange={(e) => setOfflineStockSearch(e.target.value)}
                      placeholder="Buscar por SKU, nombre, categoría o pasillo..."
                      className="h-9 pl-9 pr-8 text-xs rounded-xl"
                      autoFocus
                    />
                    {offlineStockSearch && (
                      <button
                        type="button"
                        onClick={() => setOfflineStockSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-border/50">
                  {(() => {
                    const q = offlineStockSearch.trim().toLowerCase();
                    const list = (offlineStockSnapshot.products || [])
                      .filter((p: any) => {
                        if (!q) return true;
                        return (
                          String(p.sku || '').toLowerCase().includes(q) ||
                          String(p.name || '').toLowerCase().includes(q) ||
                          String(p.category || '').toLowerCase().includes(q) ||
                          String(p.location || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 120);

                    if (list.length === 0) {
                      return (
                        <div className="p-8 text-center text-xs text-muted-foreground">
                          No hay productos que coincidan en la copia local de existencias.
                        </div>
                      );
                    }

                    return list.map((p: any) => {
                      const restrictedWhObj = restrictedWarehouseId
                        ? warehouses.find((w: any) => w.id === restrictedWarehouseId)
                        : null;
                      const restrictedWhName = restrictedWhObj?.name || null;
                      const rawWhEntries =
                        p.bodegas && typeof p.bodegas === 'object'
                          ? Object.entries(p.bodegas as Record<string, number>)
                          : [];
                      const whEntries = restrictedWhName
                        ? rawWhEntries.filter(([name]) => name.toLowerCase() === restrictedWhName.toLowerCase())
                        : rawWhEntries;
                      const totalQty = restrictedWhName
                        ? Number(whEntries[0]?.[1] ?? p.bodegas?.[restrictedWhName] ?? 0)
                        : Number(p.quantity || 0);
                      return (
                        <div key={p.sku} className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-muted/30">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10.5px] font-mono font-black text-indigo-600 dark:text-indigo-400">
                                {p.sku}
                              </span>
                              <span className="text-xs font-bold text-foreground truncate">{p.name}</span>
                              {p.location && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono">
                                  📍 {p.location}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {whEntries.length > 0 ? (
                                whEntries.map(([whName, qty]) => (
                                  <span
                                    key={whName}
                                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                      Number(qty) > 0
                                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                        : 'border-border bg-muted/40 text-muted-foreground'
                                    }`}
                                  >
                                    {whName}: <strong className="font-mono">{Number(qty)}</strong>
                                  </span>
                                ))
                              ) : (
                                <span className="text-[10px] text-muted-foreground">
                                  Existencia local: <strong className="font-mono">{totalQty}</strong>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-mono font-black text-foreground">
                              ${Number(p.price || 0).toFixed(2)}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              disabled={!p.is_service && totalQty <= 0}
                              onClick={() => {
                                addToCart(p, '1/1');
                                setIsOfflineStockViewerOpen(false);
                              }}
                              className="h-7 px-2.5 text-[10.5px] font-bold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40"
                            >
                              {!p.is_service && totalQty <= 0 ? 'Agotado' : '+ Facturar'}
                            </Button>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>

                <DialogFooter className="px-5 py-2.5 border-t border-border/60 bg-muted/20 shrink-0 flex flex-row justify-between items-center">
                  <span className="text-[10.5px] text-muted-foreground">
                    {!isOnline
                      ? '⚡ Trabajando sin conexión — los cambios se sincronizarán al volver la señal.'
                      : '✓ Copia sincronizada para contingencias.'}
                  </span>
                  <Button type="button" size="sm" variant="outline" onClick={() => setIsOfflineStockViewerOpen(false)} className="h-8 rounded-xl text-xs">
                    Cerrar
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </TabsContent>

          {/* TAB AJUSTES Y DEVOLUCIONES (Rediseñado estilo POS con control por unidad y descuento unitario) */}
          <TabsContent value="ajustes_devoluciones" className="grid grid-cols-1 xl:grid-cols-12 gap-6 outline-none">
             <div className="xl:col-span-5 space-y-3.5">
                <div className="exec-glass-shell rounded-3xl p-5 flex flex-col gap-3">
                   <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-white/40">
                        Resumen de Nota Fiscal
                      </span>
                      {/* Selector compacto estilo píldora (NC / ND) */}
                      <div className="bg-muted/60 dark:bg-white/5 border border-border dark:border-white/10 p-0.5 rounded-full inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => setAdjustmentType('CREDITO')}
                          className={`rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                            adjustmentType === 'CREDITO'
                              ? 'bg-rose-600 text-white shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Nota Crédito (NC)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdjustmentType('DEBITO')}
                          className={`rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                            adjustmentType === 'DEBITO'
                              ? 'bg-amber-500 text-slate-950 shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Nota Débito (ND)
                        </button>
                      </div>
                   </div>

                   {(() => {
                     const adjTotal = adjustmentForm.items.reduce((acc, i) => acc + (Number(i.price || 0) * Number(i.quantity || 0)), 0);
                     const adjNet = adjTotal / 1.13;
                     const adjIva = adjTotal - adjNet;
                     return (
                       <div className="flex items-end justify-between gap-2">
                         <div>
                           <div className={`text-3xl font-black tracking-tight font-mono ${adjustmentType === 'CREDITO' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`}>
                             {adjustmentType === 'CREDITO' ? '-' : '+'}${adjTotal.toFixed(2)}
                           </div>
                           <p className="text-[10px] text-muted-foreground mt-0.5">
                             {adjustmentForm.items.length} concepto(s) · {adjustmentForm.refDoc ? `Ref: ${adjustmentForm.refDoc}` : 'Sin factura seleccionada'}
                           </p>
                         </div>
                         <div className="text-right font-mono text-[10px] text-muted-foreground space-y-0.5">
                           <div>Neto: <strong className="text-foreground">${adjNet.toFixed(2)}</strong></div>
                           <div>IVA 13%: <strong className="text-foreground">${adjIva.toFixed(2)}</strong></div>
                         </div>
                       </div>
                     );
                   })()}

                   <div className="h-[1px] bg-slate-200 dark:bg-white/10" />

                   {/* Carrito editable por unidad (cantidad y precio/descuento unitario) */}
                   <ScrollArea className="h-[290px]">
                      <div className="space-y-2 pr-2">
                        {adjustmentForm.items.length === 0 ? (
                          <div className="flex flex-col items-center justify-center py-14 gap-2 text-center">
                            <RotateCcw className="text-slate-300 dark:text-white/15" size={28} />
                            <p className="text-[11px] text-muted-foreground leading-relaxed">
                              Busca la factura original a la derecha y agrega productos por unidad,<br/>o carga un concepto global.
                            </p>
                          </div>
                        ) : adjustmentForm.items.map((item) => {
                          const origMatch = selectedSaleInfo?.items?.find((p: any) => p.sku === item.sku || p.id === item.id);
                          const maxQty = origMatch ? Number(origMatch.quantity || 9999) : 9999;
                          const origUnitPrice = origMatch ? Number(origMatch.price || item.price) : Number(item.price || 0);
                          const updateLine = (patch: { quantity?: number; price?: number }) => {
                            setAdjustmentForm((prev) => ({
                              ...prev,
                              items: prev.items.map((i) =>
                                i.id === item.id ? { ...i, ...patch } : i
                              ),
                            }));
                          };
                          return (
                            <div key={item.id} className="p-3 rounded-xl bg-slate-50 dark:bg-black/25 border border-slate-200/70 dark:border-white/10 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h4 className="text-xs font-bold text-foreground truncate">{item.name}</h4>
                                  <p className="text-[9.5px] text-muted-foreground font-mono">
                                    {item.sku || 'CONCEPTO'}{origMatch ? ` · Facturado: ${maxQty}x a $${origUnitPrice.toFixed(2)}` : ''}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className={`text-xs font-mono font-black ${adjustmentType === 'CREDITO' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`}>
                                    {adjustmentType === 'CREDITO' ? '-' : '+'}${(Number(item.price || 0) * Number(item.quantity || 0)).toFixed(2)}
                                  </span>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 rounded-lg text-muted-foreground hover:text-rose-500"
                                    onClick={() => setAdjustmentForm({ ...adjustmentForm, items: adjustmentForm.items.filter(i => i.id !== item.id) })}
                                  >
                                    <Trash2 size={12} />
                                  </Button>
                                </div>
                              </div>

                              {/* Controles por unidad: Cantidad + Monto/Descuento por Unidad */}
                              <div className="grid grid-cols-12 gap-2 items-center">
                                <div className="col-span-6 flex items-center gap-1">
                                  <span className="text-[9.5px] font-bold text-muted-foreground uppercase mr-0.5">Cant:</span>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-7 w-7 rounded-lg text-xs font-black"
                                    onClick={() => updateLine({ quantity: Math.max(0.25, Number((Number(item.quantity) - 1).toFixed(2))) })}
                                  >
                                    -
                                  </Button>
                                  <Input
                                    type="number"
                                    step="0.25"
                                    min="0.01"
                                    max={maxQty}
                                    value={item.quantity}
                                    onChange={(e) => {
                                      const v = Math.max(0.01, Math.min(maxQty, parseFloat(e.target.value) || 0));
                                      updateLine({ quantity: v });
                                    }}
                                    className="h-7 w-14 text-center font-mono font-bold text-xs px-1 rounded-lg"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-7 w-7 rounded-lg text-xs font-black"
                                    onClick={() => updateLine({ quantity: Math.min(maxQty, Number((Number(item.quantity) + 1).toFixed(2))) })}
                                  >
                                    +
                                  </Button>
                                </div>

                                <div className="col-span-6 flex items-center gap-1 justify-end">
                                  <span className="text-[9.5px] font-bold text-muted-foreground uppercase">$/u:</span>
                                  <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={item.price}
                                    onChange={(e) => updateLine({ price: Math.max(0, parseFloat(e.target.value) || 0) })}
                                    className="h-7 w-20 text-right font-mono font-bold text-xs px-2 rounded-lg"
                                    title="Monto o descuento a aplicar por cada unidad"
                                  />
                                </div>
                              </div>

                              {origMatch && origUnitPrice > 0 && adjustmentType === 'CREDITO' && (
                                <div className="flex items-center gap-1 pt-0.5">
                                  <span className="text-[9px] text-muted-foreground mr-1">Desc. unitario rápido:</span>
                                  {[
                                    { label: '10%', mult: 0.1 },
                                    { label: '25%', mult: 0.25 },
                                    { label: '50%', mult: 0.5 },
                                    { label: '100% (Dev.)', mult: 1 },
                                  ].map((btn) => (
                                    <button
                                      key={btn.label}
                                      type="button"
                                      onClick={() => updateLine({ price: Number((origUnitPrice * btn.mult).toFixed(2)) })}
                                      className="px-1.5 py-0.5 rounded-md bg-muted hover:bg-indigo-600 hover:text-white text-[9.5px] font-bold transition-colors"
                                    >
                                      {btn.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                   </ScrollArea>

                   <Button
                     type="button"
                     className={`w-full h-11 rounded-xl font-black text-xs tracking-wide transition-all flex items-center justify-center gap-2 ${
                       adjustmentType === 'CREDITO'
                         ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-600/20'
                         : 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md shadow-amber-500/20'
                     }`}
                     onClick={() => handleProcessAdjustment(adjustmentType)}
                     disabled={isProcessing || adjustmentForm.items.length === 0}
                   >
                     {isProcessing ? <Loader2 className="animate-spin" size={16} /> : (adjustmentType === 'CREDITO' ? <RotateCcw size={15} /> : <TrendingUp size={15} />)}
                     EMITIR NOTA DE {adjustmentType === 'CREDITO' ? 'CRÉDITO (NC)' : 'DÉBITO (ND)'}
                   </Button>

                   {adjustmentType === 'CREDITO' && (
                     <Button
                       type="button"
                       variant="outline"
                       disabled={isProcessing || !adjustmentForm.refDoc || adjustmentForm.items.length === 0}
                       onClick={async () => {
                         if (!adjustmentForm.refDoc || !adjustmentForm.reason) {
                           toast({
                             variant: 'destructive',
                             title: 'Faltan datos del retorno',
                             description: 'Selecciona la factura de referencia y el motivo antes de registrar el Evento de Retorno DTE v2.0.',
                           });
                           return;
                         }
                         const adjTotal = adjustmentForm.items.reduce(
                           (acc, i) => acc + Number(i.price || 0) * Number(i.quantity || 0),
                           0
                         );
                         try {
                           const rec = await registerDteReturnEvent({
                             refDoc: adjustmentForm.refDoc,
                             refTipoDte: '01',
                             customerName: adjustmentForm.customerName || 'Consumidor Final',
                             amount: adjTotal,
                             reason: adjustmentForm.reason,
                             createdBy: user?.email || 'OPERADOR',
                           });
                           toast({
                             title: `Evento de Retorno DTE v2.0 Registrado (${rec.eventCode}) ✓`,
                             description: `Devolución parcial/total por $${rec.amount.toFixed(2)} registrada sin invalidar el DTE original.`,
                           });
                         } catch (err: any) {
                           toast({
                             variant: 'destructive',
                             title: 'Error registrando Evento de Retorno',
                             description: err?.message || 'No se pudo guardar el evento.',
                           });
                         }
                       }}
                       className="w-full h-9 rounded-xl font-bold text-[11px] border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30"
                     >
                       Registrar Evento de Retorno (DTE v2.0 · Sin Invalidar DTE)
                     </Button>
                   )}
                </div>
             </div>
             <div className="xl:col-span-7 space-y-4">
                <div className="p-5 exec-glass-shell rounded-3xl space-y-4 relative z-40">
                   <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5 relative z-50">
                         <Label className="text-[10px] font-medium uppercase text-slate-500 dark:text-white/30 tracking-wider">Buscar Factura / Cliente</Label>
                          <div className="relative">
                             <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                             <Input 
                               placeholder="Nombre del cliente o N° Factura..." 
                               value={invoiceSearchTerm} 
                               onFocus={() => {
                                 if (invoiceSearchTerm.trim()) {
                                   handleSearchInvoices({ target: { value: invoiceSearchTerm } } as any);
                                 }
                               }}
                               onChange={handleSearchInvoices}
                               className="pl-9 h-10 bg-white/50 dark:bg-black/20 border-slate-200 dark:border-white/10 rounded-[10px] text-xs font-medium text-slate-800 dark:text-white/70"
                             />
                             {invoiceSearchTerm && (
                               <button
                                 type="button"
                                 onClick={() => { setInvoiceSearchTerm(''); setInvoiceSearchResults([]); }}
                                 className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-600"
                               >
                                 ✕
                               </button>
                             )}
                          </div>
                          {invoiceSearchResults.length > 0 && (
                            <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-[#0d0f18] border border-slate-200 dark:border-white/10 shadow-2xl z-[9999] max-h-64 overflow-y-auto rounded-xl p-1">
                              {invoiceSearchResults.map((sale) => (
                                <div 
                                  key={sale.id}
                                  onClick={() => handleSelectInvoice(sale)}
                                  className="p-3 hover:bg-indigo-50/50 dark:hover:bg-white/10 cursor-pointer rounded-lg border-b last:border-none border-slate-100 dark:border-white/5 flex flex-col gap-1 transition-colors"
                                >
                                  <div className="flex justify-between items-center">
                                    <span className="text-xs font-bold text-slate-800 dark:text-white">{sale.customer_name || 'Consumidor Final'}</span>
                                    <span className="text-[10px] font-mono font-bold bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                                      {sale.correlative || sale.id.substring(0,8)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className="text-[10px] text-slate-500 dark:text-white/40">
                                      {sale.doc_type || 'CF'} • {sale.created_at ? format(new Date(sale.created_at), "dd MMM yyyy, h:mm a", { locale: es }) : 'Reciente'}
                                    </span>
                                    <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400">${Number(sale.total || 0).toFixed(2)}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                      </div>
                      <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Label className="text-[10px] font-medium uppercase text-slate-500 dark:text-white/30 tracking-wider">Documento Seleccionado</Label>
                            {adjustmentForm.refDoc && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setAdjustmentForm(prev => ({
                                    ...prev,
                                    refDoc: '',
                                    customerName: '',
                                    customerId: null,
                                    items: []
                                  }));
                                  setSelectedSaleInfo(null);
                                  toast({ title: "Factura deseleccionada", description: "Se limpiaron los datos del comprobante." });
                                }}
                                className="h-5 px-1.5 text-[9px] font-bold text-rose-600 dark:text-rose-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded flex items-center gap-1"
                              >
                                <Trash2 size={11} /> Borrar Factura
                              </Button>
                            )}
                          </div>
                          <div className="flex flex-col gap-1">
                             <div className="relative flex items-center">
                               <Input disabled placeholder="FACT-001" value={adjustmentForm.refDoc} className="h-10 bg-slate-50/50 dark:bg-black/40 border-slate-200 dark:border-white/10 rounded-[10px] text-xs font-bold text-slate-800 dark:text-white/80 pr-9 w-full" />
                               {adjustmentForm.refDoc && (
                                 <button
                                   type="button"
                                   title="Borrar Factura Seleccionada"
                                   onClick={() => {
                                     setAdjustmentForm(prev => ({
                                       ...prev,
                                       refDoc: '',
                                       customerName: '',
                                       customerId: null,
                                       items: []
                                     }));
                                     setSelectedSaleInfo(null);
                                     toast({ title: "Factura deseleccionada", description: "Se limpiaron los datos del comprobante." });
                                   }}
                                   className="absolute right-2.5 p-1 rounded-md text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                 >
                                   <Trash2 size={15} />
                                 </button>
                               )}
                             </div>
                             {adjustmentForm.customerName && (
                               <div className="flex items-center">
                                 <span className="text-[10px] text-slate-500 font-medium px-1">Cliente: {adjustmentForm.customerName}</span>
                                 <CustomerQuickDrawer
                                    customerId={adjustmentForm.customerId}
                                    customerName={adjustmentForm.customerName}
                                    branchId={!canSeeAllBranches ? (userAssignedBranchId || activeBranchId) : null}
                                    compact
                                    buttonLabel="Ficha"
                                    onAddToCart={handleAddToCartFromHistory}
                                  />
                  <CustomerHistoryDialog 
                                   customerId={adjustmentForm.customerId} 
                                   customerName={adjustmentForm.customerName} 
                                   branchId={!canSeeAllBranches ? (userAssignedBranchId || activeBranchId) : null}
                                   onAddToCart={handleAddToCartFromHistory}
                                   onAddMultipleToCart={handleAddMultipleToCartFromHistory}
                                 />
                               </div>
                             )}
                          </div>
                       </div>
                   </div>

                   {/* Ficha Interactiva de Productos de la Factura de Origen */}
                   {selectedSaleInfo && selectedSaleInfo.items && selectedSaleInfo.items.length > 0 && (
                     <div className="p-3.5 bg-indigo-500/5 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/40 rounded-xl space-y-2.5 animate-in fade-in">
                       <div className="flex items-center justify-between">
                         <div className="flex items-center gap-2">
                           <Receipt className="text-indigo-600 dark:text-indigo-400" size={15} />
                           <span className="text-xs font-bold text-slate-800 dark:text-white">
                             Productos Vendidos en {selectedSaleInfo.correlative}
                           </span>
                         </div>
                         <Button
                           size="sm"
                           type="button"
                           variant="outline"
                           onClick={() => {
                             setAdjustmentForm(prev => ({
                               ...prev,
                               items: [...selectedSaleInfo.items]
                             }));
                             toast({ title: 'Productos cargados', description: 'Se agregaron todos los productos de la factura.' });
                           }}
                           className="h-7 text-[10px] font-bold text-indigo-600 border-indigo-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg"
                         >
                           + Cargar Todos
                         </Button>
                       </div>

                       <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                         {selectedSaleInfo.items.map((prod: any, idx: number) => {
                           const isAdded = adjustmentForm.items.some(i => i.sku === prod.sku || i.id === prod.id);
                           return (
                             <div key={idx} className="p-2 bg-white/70 dark:bg-black/40 border border-slate-200/80 dark:border-white/5 rounded-lg flex items-center justify-between text-xs">
                               <div className="flex flex-col">
                                 <span className="font-bold text-slate-800 dark:text-white/90">{prod.name}</span>
                                 <span className="text-[10px] text-slate-500 dark:text-white/40 font-mono">SKU: {prod.sku} • {prod.quantity}x a ${Number(prod.price).toFixed(2)}</span>
                               </div>
                               <Button
                                 size="sm"
                                 type="button"
                                 variant={isAdded ? "secondary" : "default"}
                                 onClick={() => {
                                   if (isAdded) {
                                     setAdjustmentForm(prev => ({
                                       ...prev,
                                       items: prev.items.filter(i => i.sku !== prod.sku && i.id !== prod.id)
                                     }));
                                   } else {
                                     setAdjustmentForm(prev => ({
                                       ...prev,
                                       items: [...prev.items, prod]
                                     }));
                                   }
                                 }}
                                 className={`h-7 px-2.5 text-[10px] font-bold rounded-lg ${isAdded ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-indigo-600 hover:bg-indigo-700 text-white'}`}
                               >
                                 {isAdded ? '✓ Agregado' : '+ Devolver'}
                               </Button>
                             </div>
                           );
                         })}
                       </div>
                     </div>
                   )}

                   <div className="space-y-1.5">
                      <Label className="text-[10px] font-medium uppercase text-slate-500 dark:text-white/30 tracking-wider">Motivo del Ajuste / Devolución</Label>
                      <Select 
                        value={adjustmentForm.reason} 
                        onValueChange={(val) => setAdjustmentForm({...adjustmentForm, reason: val})}
                      >
                        <SelectTrigger className="h-10 rounded-[10px] bg-white/50 dark:bg-black/20 border-slate-200 dark:border-white/10 text-xs font-medium text-slate-800 dark:text-white/70">
                          <SelectValue placeholder="Seleccione el motivo de la Nota de Crédito/Débito" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl dark:bg-[#0a0a14] dark:border-white/10">
                          {adjustmentType === 'CREDITO' ? (
                            <>
                              <SelectItem value="Devoluciones de mercancías (Cliente retorna producto)">Devoluciones de mercancías</SelectItem>
                              <SelectItem value="Anulación o Invalidación fuera de tiempo legal">Anulaciones o Invalidadas fuera de tiempo</SelectItem>
                              <SelectItem value="Descuentos o bonificaciones post-venta concedidos">Descuentos o bonificaciones post-venta</SelectItem>
                              <SelectItem value="Corrección de errores a la baja (Precio o cantidad menor)">Corrección de errores (A la baja)</SelectItem>
                            </>
                          ) : (
                            <>
                              <SelectItem value="Intereses por mora (Cargos financieros por atraso)">Intereses por mora</SelectItem>
                              <SelectItem value="Gastos de transporte o fletes adicionales cobrados a posteriori">Gastos de transporte o fletes adicionales</SelectItem>
                              <SelectItem value="Diferencias de precio al alza (Precio cobrado fue menor al real)">Diferencias de precio (Al alza)</SelectItem>
                            </>
                          )}
                        </SelectContent>
                      </Select>
                   </div>
                </div>
                <form onSubmit={handleSearchInventory} className="relative z-10 flex gap-3">
                    <div className="relative flex-1">
                       <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-white/30" size={16} />
                       <Input 
                         placeholder={`Buscar conceptos para ${adjustmentType === 'CREDITO' ? 'devolución' : 'cargo'} (Presione Enter)...`} 
                         value={searchTerm} 
                         onChange={e => {
                           setSearchTerm(e.target.value);
                           if (!e.target.value) setInventory([]);
                         }} 
                         className="pl-11 h-[48px] bg-white/40 dark:bg-white/5 backdrop-blur-md border-slate-200 dark:border-white/10 shadow-sm dark:shadow-none rounded-[10px] text-xs font-medium text-slate-800 dark:text-white/70 focus-visible:ring-rose-500" 
                       />
                       {inventory.length > 0 && searchTerm.trim() !== "" && (
                         <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-[#0a0a14] border border-slate-200 dark:border-white/10 shadow-2xl z-50 max-h-64 overflow-y-auto no-scrollbar rounded-2xl p-1">
                           {inventory.map((p) => (
                             <div 
                               key={p.id} 
                               onClick={() => {
                                 addAdjustmentItem(p);
                                 setSearchTerm('');
                                 setInventory([]);
                               }}
                               className="p-3 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer rounded-xl border-b last:border-none border-slate-100 dark:border-white/5 flex justify-between items-center transition-colors"
                             >
                               <div className="flex flex-col gap-0.5">
                                 <span className="text-xs font-bold text-slate-800 dark:text-white/80">{p.name}</span>
                                 <span className="text-[9px] text-slate-500 dark:text-white/40 font-mono">SKU: {p.sku} {p.category ? `• Ref: ${p.category}` : ''} • Stock: {p.quantity}</span>
                               </div>
                               <span className="text-xs font-bold text-rose-600 dark:text-rose-400">${p.price.toFixed(2)}</span>
                             </div>
                           ))}
                         </div>
                       )}
                    </div>
                    <button type="submit" className={`h-[48px] border font-semibold rounded-[10px] shadow-none px-6 transition-colors flex items-center gap-2 whitespace-nowrap text-[13px] shrink-0 ${adjustmentType === 'CREDITO' ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 border-rose-500/30' : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 border-amber-500/30'}`}>
                       <Search size={15} /> Buscar
                    </button>
                </form>
             </div>

             {/* HISTORIAL COMPLETO DE NOTAS DE CRÉDITO (DTE-05) Y DÉBITO (DTE-06) */}
             <div className="xl:col-span-12 exec-glass-shell rounded-3xl overflow-hidden">
               <div className="p-5 border-b border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 bg-white/45 dark:bg-slate-900/35">
                 <div>
                   <h3 className="text-sm font-black flex items-center gap-2 text-foreground">
                     <History size={16} className="text-rose-500" /> Historial de Notas Emitidas (NC y ND)
                   </h3>
                   <p className="text-[11px] text-muted-foreground mt-0.5">
                     Consulta, imprime en Hoja Carta (con QR Hacienda), descarga JSON DTE-05/06, envía/reenvía por correo o anula notas emitidas.
                   </p>
                 </div>
                 <div className="flex flex-wrap items-center gap-2">
                   <div className="bg-background border border-border rounded-full p-0.5 inline-flex gap-0.5">
                     {([
                       { id: 'ALL', label: `Todas (${adjustmentNotesHistory.length})` },
                       { id: 'CREDITO', label: `NC (${adjustmentNotesHistory.filter((n) => n.noteType === 'CREDITO').length})` },
                       { id: 'DEBITO', label: `ND (${adjustmentNotesHistory.filter((n) => n.noteType === 'DEBITO').length})` },
                     ] as const).map((pill) => (
                       <button
                         key={pill.id}
                         type="button"
                         onClick={() => setAdjustmentHistoryFilter(pill.id)}
                         className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                           adjustmentHistoryFilter === pill.id
                             ? 'bg-indigo-600 text-white shadow-sm'
                             : 'text-muted-foreground hover:text-foreground'
                         }`}
                       >
                         {pill.label}
                       </button>
                     ))}
                   </div>
                   <div className="relative">
                     <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                     <Input
                       value={adjustmentHistorySearch}
                       onChange={(e) => setAdjustmentHistorySearch(e.target.value)}
                       placeholder="Buscar NC/ND, factura o cliente..."
                       className="h-8 pl-8 w-52 text-xs rounded-xl bg-background"
                     />
                   </div>
                   <Button
                     type="button"
                     size="sm"
                     variant="outline"
                     onClick={loadAdjustmentsHistory}
                     disabled={loadingAdjustmentsHistory}
                     className="h-8 rounded-xl text-xs font-bold gap-1"
                   >
                     <RefreshCw size={12} className={loadingAdjustmentsHistory ? 'animate-spin' : ''} /> Actualizar
                   </Button>
                 </div>
               </div>

               <div className="overflow-x-auto">
                 <Table>
                   <TableHeader className="bg-muted/30">
                     <TableRow>
                       <TableHead className="text-[10px] font-black uppercase px-4">Folio / Tipo</TableHead>
                       <TableHead className="text-[10px] font-black uppercase">Fecha</TableHead>
                       <TableHead className="text-[10px] font-black uppercase">Doc. Ref.</TableHead>
                       <TableHead className="text-[10px] font-black uppercase">Cliente</TableHead>
                       <TableHead className="text-right text-[10px] font-black uppercase">Total</TableHead>
                       <TableHead className="text-center text-[10px] font-black uppercase">Estado</TableHead>
                       <TableHead className="text-center text-[10px] font-black uppercase">Correo DTE</TableHead>
                       <TableHead className="text-right text-[10px] font-black uppercase px-4">Acciones</TableHead>
                     </TableRow>
                   </TableHeader>
                   <TableBody>
                     {(() => {
                       const q = adjustmentHistorySearch.trim().toLowerCase();
                       const filtered = adjustmentNotesHistory.filter((n) => {
                         if (adjustmentHistoryFilter !== 'ALL' && n.noteType !== adjustmentHistoryFilter) return false;
                         if (!q) return true;
                         return (
                           String(n.docCode || '').toLowerCase().includes(q) ||
                           String(n.ref_doc || '').toLowerCase().includes(q) ||
                           String(n.customer_name || '').toLowerCase().includes(q) ||
                           String(n.reason || '').toLowerCase().includes(q)
                         );
                       });

                       if (loadingAdjustmentsHistory && filtered.length === 0) {
                         return (
                           <TableRow>
                             <TableCell colSpan={8} className="text-center py-8 text-xs text-muted-foreground">
                               <Loader2 className="animate-spin inline mr-2" size={14} /> Cargando historial de NC/ND...
                             </TableCell>
                           </TableRow>
                         );
                       }

                       if (filtered.length === 0) {
                         return (
                           <TableRow>
                             <TableCell colSpan={8} className="text-center py-10 text-xs text-muted-foreground italic">
                               No hay notas de crédito o débito registradas con el filtro actual.
                             </TableCell>
                           </TableRow>
                         );
                       }

                       return filtered.map((note) => {
                         const isAnnulled = String(note.status || '').toUpperCase().includes('ANUL');
                         const isDeb = note.noteType === 'DEBITO';
                         return (
                           <TableRow key={`${note.noteType}-${note.id}`} className={isAnnulled ? 'opacity-65 bg-rose-500/[0.03]' : ''}>
                             <TableCell className="px-4 py-2.5">
                               <div className="flex items-center gap-1.5">
                                 <Badge
                                   variant="outline"
                                   className={`text-[9px] font-black px-1.5 py-0 ${
                                     isDeb
                                       ? 'border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10'
                                       : 'border-rose-500/40 text-rose-700 dark:text-rose-300 bg-rose-500/10'
                                   }`}
                                 >
                                   {isDeb ? 'ND-06' : 'NC-05'}
                                 </Badge>
                                 <span className="font-mono font-bold text-xs">{note.docCode}</span>
                               </div>
                             </TableCell>
                             <TableCell className="text-[11px] font-mono text-muted-foreground whitespace-nowrap">
                               {note.created_at ? new Date(note.created_at).toLocaleDateString('es-SV') : '—'}
                             </TableCell>
                             <TableCell className="font-mono text-[11px] font-bold">{note.ref_doc || '—'}</TableCell>
                             <TableCell className="text-xs font-medium max-w-[200px] truncate" title={note.customer_name}>
                               {note.customer_name || 'Consumidor Final'}
                             </TableCell>
                             <TableCell className={`text-right font-mono font-black text-xs ${isDeb ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}>
                               ${Number(note.total || 0).toFixed(2)}
                             </TableCell>
                             <TableCell className="text-center">
                               <Badge
                                 className={`text-[9px] font-black uppercase ${
                                   isAnnulled
                                     ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                                     : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                 }`}
                               >
                                 {isAnnulled ? 'ANULADA' : 'EMITIDA'}
                               </Badge>
                             </TableCell>
                             <TableCell className="text-center">
                               {note.emailSent ? (
                                 <span
                                   className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                                   title={`Enviado a ${note.emailSentTo || ''}${note.emailSentAt ? ` el ${new Date(note.emailSentAt).toLocaleString('es-SV')}` : ''}`}
                                 >
                                   <CheckCircle2 size={10} /> Enviado
                                 </span>
                               ) : (
                                 <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                                   Sin enviar
                                 </span>
                               )}
                             </TableCell>
                             <TableCell className="px-4 py-2 text-right">
                               <div className="flex items-center justify-end gap-1">
                                 <Button
                                   type="button"
                                   size="icon"
                                   variant="outline"
                                   className="h-7 w-7 rounded-lg"
                                   title="Ver / Imprimir Hoja Carta (PDF con QR Hacienda)"
                                   onClick={() => handlePrintAdjustmentNote(note, 'letter')}
                                 >
                                   <Printer size={12} />
                                 </Button>
                                 <Button
                                   type="button"
                                   size="icon"
                                   variant="outline"
                                   className="h-7 w-7 rounded-lg border-indigo-500/30 text-indigo-600 dark:text-indigo-400"
                                   title="Descargar JSON oficial DTE-05 / DTE-06"
                                   onClick={() => handleDownloadAdjustmentJson(note)}
                                 >
                                   <Download size={12} />
                                 </Button>
                                 <Button
                                   type="button"
                                   size="icon"
                                   variant="outline"
                                   className="h-7 w-7 rounded-lg border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                                   title={note.emailSent ? 'Reenviar por correo (PDF + JSON)' : 'Enviar por correo (PDF + JSON)'}
                                   onClick={() => handleOpenAdjustmentEmail(note)}
                                 >
                                   <Mail size={12} />
                                 </Button>
                                 <Button
                                   type="button"
                                   size="icon"
                                   variant="outline"
                                   disabled={isAnnulled}
                                   className="h-7 w-7 rounded-lg border-rose-500/30 text-rose-600 dark:text-rose-400 disabled:opacity-40"
                                   title={isAnnulled ? 'Nota ya anulada' : 'Anular / Invalidar Nota'}
                                   onClick={() => {
                                     setAnnullingAdjustmentNote(note);
                                     setAnnulAdjustmentReason('');
                                     setAnnulAdjustmentPin('');
                                   }}
                                 >
                                   <Ban size={12} />
                                 </Button>
                               </div>
                             </TableCell>
                           </TableRow>
                         );
                       });
                     })()}
                   </TableBody>
                 </Table>
               </div>
             </div>
          </TabsContent>

           {/* TAB HISTORIAL */}
          <TabsContent value="historial" className="outline-none">
            <div className="exec-glass-shell rounded-3xl overflow-hidden">
              
              {/* Barra de Filtros de Historial */}
              <div className="p-5 border-b border-slate-200/70 dark:border-white/10 bg-white/45 dark:bg-slate-900/35 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold text-slate-500 dark:text-white/30 uppercase tracking-wider mb-0.5">Historial de Ventas por Jornada</p>
                  <p className="text-[11px] text-slate-600 dark:text-white/60">
                    {historialFilter === 'active_shift' 
                      ? '⚡ Mostrando únicamente ventas de la jornada activa en curso (Limpia a $0.00 tras cierre)' 
                      : historialFilter === 'all' 
                      ? '📚 Mostrando el historial completo de ventas registradas' 
                      : `📅 Mostrando ventas registradas el fecha: ${historialCustomDate}`}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    size="sm"
                    variant={historialFilter === 'active_shift' ? 'default' : 'outline'}
                    onClick={() => setHistorialFilter('active_shift')}
                    className="h-8 text-xs font-bold gap-1 rounded-xl"
                  >
                    <Clock size={13} /> Jornada Activa ({activeShiftSales.length})
                  </Button>

                  <Button
                    size="sm"
                    variant={historialFilter === 'all' ? 'default' : 'outline'}
                    onClick={() => setHistorialFilter('all')}
                    className="h-8 text-xs font-bold gap-1 rounded-xl"
                  >
                    <BookOpen size={13} /> Histórico Completo ({salesAll?.length || 0})
                  </Button>

                  <div className="flex items-center gap-1.5 border border-slate-200 dark:border-white/10 px-2 py-1 rounded-xl bg-background shadow-sm">
                    <span className="text-[10px] font-bold text-slate-400">Filtrar Día:</span>
                    <Input
                      type="date"
                      value={historialCustomDate}
                      onChange={e => {
                        setHistorialCustomDate(e.target.value);
                        if (e.target.value) setHistorialFilter('custom');
                      }}
                      className="h-6 text-xs w-36 border-none focus-visible:ring-0 p-0"
                    />
                    {historialFilter === 'custom' && (
                      <Button size="icon" variant="ghost" className="h-5 w-5 text-slate-400 hover:text-white" onClick={() => { setHistorialFilter('active_shift'); setHistorialCustomDate(''); }}>
                        <X size={12} />
                      </Button>
                    )}
                  </div>

                  {/* Reporte Oficial: Listado de Facturas por Tipo Impuesto + Cuadro Resumen */}
                  <div className="flex items-center gap-1.5 border border-indigo-500/30 bg-indigo-500/5 px-2 py-1 rounded-xl">
                    <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300">Del</span>
                    <Input
                      type="date"
                      value={taxReportFrom}
                      onChange={(e) => setTaxReportFrom(e.target.value)}
                      className="h-6 text-[11px] w-28 border-none focus-visible:ring-0 p-0 bg-transparent"
                    />
                    <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300">al</span>
                    <Input
                      type="date"
                      value={taxReportTo}
                      onChange={(e) => setTaxReportTo(e.target.value)}
                      className="h-6 text-[11px] w-28 border-none focus-visible:ring-0 p-0 bg-transparent"
                    />
                    <Button
                      size="sm"
                      variant="default"
                      onClick={() => handlePrintTaxTypeReport(taxReportFrom, taxReportTo)}
                      className="h-7 px-2.5 text-[11px] font-bold gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
                      title="Imprimir Listado de Facturas por Tipo de Impuesto + Cuadro Resumen"
                    >
                      <Printer size={12} /> Listado Impuestos
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleExportTaxTypeExcel(taxReportFrom, taxReportTo)}
                      className="h-7 px-2 text-[11px] font-bold gap-1 rounded-lg border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                      title="Exportar Listado de Facturas por Tipo de Impuesto a Excel"
                    >
                      <FileSpreadsheet size={12} /> Excel
                    </Button>
                  </div>
                </div>
              </div>

              <Table>
                <TableHeader className="bg-slate-100/50 dark:bg-transparent">
                  <TableRow className="border-b border-slate-200 dark:border-white/5 hover:bg-transparent">
                    <TableHead className="px-6 text-[10px] font-medium uppercase text-slate-500 dark:text-white/40 tracking-wide">Fecha y Hora Emisión</TableHead>
                    <TableHead className="text-[10px] font-medium uppercase text-slate-500 dark:text-white/40 tracking-wide">Tipo</TableHead>
                    <TableHead className="text-[10px] font-medium uppercase text-slate-500 dark:text-white/40 tracking-wide">Cliente</TableHead>
                    <TableHead className="text-[10px] font-medium uppercase text-slate-500 dark:text-white/40 tracking-wide">Forma Pago</TableHead>
                    <TableHead className="text-right text-[10px] font-medium uppercase text-slate-500 dark:text-white/40 tracking-wide">Total</TableHead>
                    <TableHead className="text-center text-[10px] font-medium uppercase text-slate-500 dark:text-white/40 tracking-wide">Estado</TableHead>
                    <TableHead className="text-center text-[10px] font-medium uppercase text-slate-500 dark:text-white/40 tracking-wide">Acción</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayedSalesHistory?.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-slate-400 text-xs font-bold">
                        No hay ventas registradas para el filtro seleccionado.
                      </TableCell>
                    </TableRow>
                  ) : (
                    displayedSalesHistory?.slice(0, historyDisplayLimit).map((sale: any) => (
                    <TableRow 
                      key={sale.id} 
                      className="cursor-pointer hover:bg-slate-50/50 dark:hover:bg-white/5 select-none transition-colors border-b border-slate-100 dark:border-white/5"
                      onDoubleClick={() => handleFetchSaleDetails(sale)}
                    >
                      <TableCell className="px-6 text-[11px] text-slate-600 dark:text-white/60 font-mono whitespace-nowrap">
                        {new Date(sale.timestamp).toLocaleDateString('es-SV', { day: '2-digit', month: '2-digit', year: 'numeric' })} · {new Date(sale.timestamp).toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })}
                      </TableCell>
                      <TableCell><Badge variant="outline" className="text-[9px] border-slate-200 dark:border-white/10 dark:text-white/70">{sale.docType}</Badge></TableCell>
                      <TableCell className="font-medium text-[12px] text-slate-800 dark:text-white/80">{sale.customer}</TableCell>
                      <TableCell className="font-medium text-[11px] text-slate-600 dark:text-white/60">{sale.paymentMethod || 'Efectivo'}</TableCell>
                      <TableCell className="text-right font-bold text-[12px] text-slate-800 dark:text-white/90">${sale.total.toFixed(2)}</TableCell>
                      <TableCell className="text-center">
                        <div className="flex flex-col items-center gap-1">
                          <Badge className={`text-[9px] uppercase tracking-wider ${sale.status === 'CANCELADA' ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400 border-rose-200 dark:border-rose-500/20' : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'}`}>
                            {sale.status}
                          </Badge>
                          {sale.status !== 'CANCELADA' && (() => {
                            const tDte = String(sale.docType || '').toUpperCase().includes('CCF') ? '03' : '01';
                            const chk = checkDteInvalidationDeadline(tDte, sale.timestamp || sale.created_at || new Date().toISOString());
                            if (!chk.allowed) {
                              return (
                                <span
                                  className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 whitespace-nowrap"
                                  title={`${chk.ruleLabel} · Venció: ${chk.deadlineDate}. Usa NC o Evento de Retorno.`}
                                >
                                  Plazo vencido
                                </span>
                              );
                            }
                            const isUrgent = chk.remainingDays <= (tDte === '03' ? 3 : 7);
                            return (
                              <span
                                className={`inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap ${
                                  isUrgent
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                                    : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                                }`}
                                title={`${chk.ruleLabel} · Límite legal: ${chk.deadlineDate}`}
                              >
                                <Clock size={9} /> {chk.remainingDays === 0 ? 'Vence hoy' : `Anulable: ${chk.remainingDays}d`}
                              </span>
                            );
                          })()}
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Corregir y Re-emitir DTE"
                            className="h-8 w-8 text-blue-500 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCorrectAndReissueSale(sale);
                            }}
                          >
                            <RefreshCw size={13} />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Duplicar Venta en Carrito"
                            className="h-8 w-8 text-emerald-500 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDuplicateSale(sale);
                            }}
                          >
                            <Copy size={13} />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Ver Detalles"
                            className="h-8 w-8 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/20"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleFetchSaleDetails(sale);
                            }}
                          >
                            <Eye size={14} />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Enviar DTE por Correo (Simulación)"
                            className="h-8 w-8 text-indigo-500 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEmailSimulatorForSale(sale);
                            }}
                          >
                            <Mail size={14} />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Invalidar / Anular DTE"
                            disabled={sale.status === 'CANCELADA'}
                            className="h-8 w-8 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950 disabled:opacity-50"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleInvalidateSale(sale);
                            }}
                          >
                            <Ban size={14} />
                          </Button>
                          {isUserAdmin && (
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              title="Corregir Método de Pago"
                              disabled={sale.status === 'CANCELADA'}
                              className="h-8 w-8 text-amber-500 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950 disabled:opacity-50"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingPaymentSale(sale);
                                setNewPaymentMethod(sale.paymentMethod);
                                setIsPaymentCorrectionOpen(true);
                              }}
                            >
                              <CardIcon size={14} />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )))}
                </TableBody>
              </Table>
              {(displayedSalesHistory?.length || 0) > historyDisplayLimit && (
                <div className="p-3 border-t border-border bg-muted/20 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground font-medium">
                    Mostrando {Math.min(historyDisplayLimit, displayedSalesHistory.length)} de {displayedSalesHistory.length} documentos
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setHistoryDisplayLimit((prev) => prev + 25)}
                    className="h-8 text-xs font-bold rounded-xl"
                  >
                    Cargar 25 más
                  </Button>
                </div>
              )}
            </div>

            <Dialog open={isPaymentCorrectionOpen} onOpenChange={setIsPaymentCorrectionOpen}>
              <DialogContent className="max-w-md rounded-2xl border shadow-xl">
                <DialogHeader>
                  <DialogTitle className="text-lg font-black tracking-tight text-foreground">
                    Corregir Método de Pago
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Se registrará una reversión y un ajuste contable en el libro diario para {editingPaymentSale?.correlative}.
                  </DialogDescription>
                </DialogHeader>
                <div className="py-4 space-y-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Método de Pago Actual</Label>
                    <p className="font-semibold">{editingPaymentSale?.paymentMethod}</p>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Nuevo Método de Pago</Label>
                    <Select value={newPaymentMethod} onValueChange={setNewPaymentMethod}>
                      <SelectTrigger className="w-full h-12 rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-sm">
                        <SelectValue placeholder="Seleccione método de pago" />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-slate-200 dark:border-white/10 shadow-xl">
                        <SelectItem value="Efectivo" className="text-sm rounded-lg my-1">💵 Efectivo</SelectItem>
                        <SelectItem value="Tarjeta" className="text-sm rounded-lg my-1">💳 Tarjeta (POS)</SelectItem>
                        <SelectItem value="Transferencia" className="text-sm rounded-lg my-1">🏦 Transferencia / Bitcoin</SelectItem>
                        <SelectItem value="Credito" className="text-sm rounded-lg my-1">📝 Crédito / Cuenta por Cobrar</SelectItem>
                        <SelectItem value="Cheque" className="text-sm rounded-lg my-1">🧾 Cheque</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Justificación / Motivo Obligatorio *</Label>
                    <Textarea
                      value={paymentCorrectionReason}
                      onChange={(e) => setPaymentCorrectionReason(e.target.value)}
                      placeholder="Ej: El cliente pagó con tarjeta POS pero se digitó en efectivo por error..."
                      className="min-h-[72px] text-xs rounded-xl"
                    />
                  </div>
                  {!isUserAdmin && (
                    <div className="space-y-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
                      <Label className="text-xs font-black uppercase tracking-wide text-amber-700 dark:text-amber-300">
                        PIN de Autorización (Encargado / Administrador) *
                      </Label>
                      <Input
                        type="password"
                        value={paymentCorrectionPin}
                        onChange={(e) => setPaymentCorrectionPin(e.target.value)}
                        placeholder="Ingrese PIN de encargado..."
                        className="h-10 rounded-xl font-mono text-sm"
                      />
                    </div>
                  )}
                </div>
                <DialogFooter className="border-t border-slate-100 dark:border-white/10 pt-4 flex gap-2">
                  <Button variant="outline" className="rounded-xl flex-1" onClick={() => setIsPaymentCorrectionOpen(false)}>Cancelar</Button>
                  <Button className="rounded-xl flex-1 bg-amber-500 hover:bg-amber-600 text-white" onClick={handleCorrectPaymentMethod}>Aplicar Corrección</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Modal de Invalidación con Motivo Obligatorio y PIN de Encargado para Cajeros */}
            <Dialog open={Boolean(invalidatingSale)} onOpenChange={(o) => { if (!o) setInvalidatingSale(null); }}>
              <DialogContent className="max-w-md rounded-2xl border shadow-xl">
                <DialogHeader>
                  <DialogTitle className="text-lg font-black tracking-tight text-rose-600 dark:text-rose-400">
                    Invalidar Documento DTE
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Documento: <strong className="text-foreground">{invalidatingSale?.correlative}</strong> · Cliente: <strong className="text-foreground">{invalidatingSale?.customer || 'Consumidor Final'}</strong> · Monto: <strong className="text-foreground">${Number(invalidatingSale?.total || 0).toFixed(2)}</strong>. Esta acción quedará registrada en la Bitácora de Gerencia.
                  </DialogDescription>
                </DialogHeader>
                <div className="py-3 space-y-4">
                  {invalidatingSale && (() => {
                    const tipoDte = String(invalidatingSale.docType || '').toUpperCase().includes('CCF') ? '03' : '01';
                    const check = checkDteInvalidationDeadline(
                      tipoDte,
                      invalidatingSale.timestamp || invalidatingSale.created_at || new Date().toISOString()
                    );
                    return (
                      <div
                        className={`p-3 rounded-xl border text-xs space-y-1 ${
                          check.allowed
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/10 border-amber-500/40 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        <div className="font-black flex items-center justify-between gap-2">
                          <span>
                            {check.allowed
                              ? `✓ Dentro del plazo legal DTE v2.0 (${check.remainingDays} día(s) restantes)`
                              : '⚠ Fuera de plazo legal de invalidación DTE v2.0'}
                          </span>
                          <span className="font-mono text-[10px]">Límite: {check.deadlineDate}</span>
                        </div>
                        <p className="text-[11px] opacity-90">{check.ruleLabel}</p>
                        {!check.allowed && (
                          <p className="text-[11px] font-semibold">
                            Recomendación MH: Usa Nota de Crédito (CCF) o Evento de Retorno DTE v2.0 (CF) en la pestaña Ajustes y Devoluciones.
                          </p>
                        )}
                      </div>
                    );
                  })()}
                  <div className="space-y-2">
                    <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      Tipo de Invalidación MH (Reglamento v2) *
                    </Label>
                    <Select
                      value={String(invalidationType)}
                      onValueChange={(v) => {
                        const t = Number(v) as MhInvalidationType;
                        setInvalidationType(t);
                        if (t === 1) setInvalidationRestoreStock(false);
                        if (t === 2) setInvalidationRestoreStock(true);
                      }}
                    >
                      <SelectTrigger className="h-9 rounded-xl text-xs font-bold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MH_INVALIDATION_TYPES.map((opt) => (
                          <SelectItem key={opt.code} value={String(opt.code)} className="text-xs">
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[10.5px] text-muted-foreground">
                      {MH_INVALIDATION_TYPES.find((o) => o.code === invalidationType)?.hint}
                    </p>
                  </div>

                  {(invalidationType === 1 || invalidationType === 3) && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        Código de Generación de Reemplazo (UUID · Opcional/MH)
                      </Label>
                      <Input
                        value={invalidationReplacementUuid}
                        onChange={(e) => setInvalidationReplacementUuid(e.target.value.toUpperCase())}
                        placeholder="Ej. 46E8BEC7-804A-4BE1-91F6-445DEB6E184E"
                        className="h-9 rounded-xl font-mono text-xs uppercase"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-muted/35 border border-border">
                    <div>
                      <p className="text-xs font-bold text-foreground">Reingresar mercadería a inventario (Kárdex)</p>
                      <p className="text-[10px] text-muted-foreground">
                        Además se generará automáticamente la contrapartida contable en Libro Diario y el Evento MH (/fesv/anulardte).
                      </p>
                    </div>
                    <Switch
                      checked={invalidationRestoreStock}
                      onCheckedChange={setInvalidationRestoreStock}
                    />
                  </div>

                  <div className="p-2.5 rounded-xl bg-muted/35 border border-border space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-foreground">Notificar invalidación por correo al cliente</p>
                        <p className="text-[10px] text-muted-foreground">
                          Envía aviso oficial MH v2.0 con el comprobante PDF y el JSON del Evento de Invalidación.
                        </p>
                      </div>
                      <Switch
                        checked={invalidationNotifyCustomer}
                        onCheckedChange={setInvalidationNotifyCustomer}
                      />
                    </div>
                    {invalidationNotifyCustomer && (
                      <Input
                        type="email"
                        value={invalidationNotifyEmail}
                        onChange={(e) => setInvalidationNotifyEmail(e.target.value)}
                        placeholder="correo.cliente@empresa.com"
                        className="h-8 rounded-lg text-xs"
                      />
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      Motivo / Justificación de Invalidación *
                    </Label>
                    <Textarea
                      value={invalidationReason}
                      onChange={(e) => setInvalidationReason(e.target.value)}
                      placeholder="Indica exactamente por qué se invalida esta venta (mín. 8 caracteres)..."
                      className="min-h-[84px] text-xs rounded-xl"
                    />
                  </div>
                  {!isUserAdmin && (
                    <div className="space-y-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30">
                      <Label className="text-xs font-black uppercase tracking-wide text-rose-700 dark:text-rose-300">
                        Autorización de Encargado / Administrador (PIN) *
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        Los cajeros requieren autorización del encargado para invalidar documentos fiscales.
                      </p>
                      <Input
                        type="password"
                        value={invalidationPin}
                        onChange={(e) => setInvalidationPin(e.target.value)}
                        placeholder="Ingrese PIN de encargado..."
                        className="h-10 rounded-xl font-mono text-sm"
                      />
                    </div>
                  )}
                </div>
                <DialogFooter className="border-t border-slate-100 dark:border-white/10 pt-4 flex gap-2">
                  <Button variant="outline" className="rounded-xl flex-1" onClick={() => setInvalidatingSale(null)}>
                    Cancelar
                  </Button>
                  <Button
                    disabled={isInvalidatingSubmitting}
                    className="rounded-xl flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold"
                    onClick={confirmInvalidateSaleWithAudit}
                  >
                    {isInvalidatingSubmitting ? 'Registrando...' : 'Confirmar Invalidación'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Modal de Control de Modo Contingencia MH (CAT-005 · 24h Evento / 72h DTEs) */}
            <Dialog open={isContingencyDialogOpen} onOpenChange={setIsContingencyDialogOpen}>
              <DialogContent className="max-w-md rounded-2xl border shadow-xl">
                <DialogHeader>
                  <DialogTitle className="text-base font-black flex items-center gap-2 text-amber-600 dark:text-amber-400">
                    <WifiOff size={18} />
                    Modo Contingencia MH (Reglamento 24h / 72h)
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Activa el Modelo Diferido (tipoModelo=2, tipoOperacion=2) si cae Internet, la energía o el portal de Hacienda, sin detener la caja.
                  </DialogDescription>
                </DialogHeader>

                {activeContingency ? (
                  <div className="space-y-3 py-2">
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs space-y-1">
                      <p className="font-black text-rose-600 dark:text-rose-400">
                        ● Sesión de Contingencia ACTIVA
                      </p>
                      <p className="text-muted-foreground">
                        Inicio: <strong className="font-mono text-foreground">{activeContingency.fInicio} {activeContingency.hInicio}</strong>
                      </p>
                      <p className="text-muted-foreground">
                        Causa CAT-005: <strong className="text-foreground">{activeContingency.motivoContingencia}</strong>
                      </p>
                      <p className="text-muted-foreground">
                        DTEs emitidos en contingencia: <strong className="font-mono text-foreground">{activeContingency.dtes.length}</strong>
                      </p>
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      Al restablecer el servicio, cierra la contingencia aquí y transmite el <strong>Evento de Contingencia (&lt;24h)</strong> y los <strong>DTEs diferidos (&lt;72h)</strong> desde <strong>Contabilidad → Centro Fiscal Hacienda</strong>.
                    </p>
                    <DialogFooter className="gap-2 pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={async () => {
                          await closeContingencySessionLocal(activeContingency.id);
                          setActiveContingency(null);
                          setIsContingencyDialogOpen(false);
                          toast({
                            title: 'Ventana de Contingencia cerrada ✓',
                            description: 'Ahora transmite el Evento de Contingencia (<24h) desde Contabilidad → Centro Fiscal.',
                          });
                        }}
                        className="rounded-xl text-xs font-bold flex-1"
                      >
                        Cerrar Contingencia
                      </Button>
                      <Button
                        type="button"
                        onClick={() => {
                          setIsContingencyDialogOpen(false);
                          router.push('/accounting?tab=tributario');
                        }}
                        className="rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white flex-1"
                      >
                        Ir a Centro Fiscal MH →
                      </Button>
                    </DialogFooter>
                  </div>
                ) : (
                  <div className="space-y-3 py-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Causa Oficial CAT-005 (Hacienda)</Label>
                      <Select
                        value={String(contingencyCause)}
                        onValueChange={(v) => {
                          const code = Number(v) as MhContingencyCode;
                          setContingencyCause(code);
                          const found = MH_CONTINGENCY_TYPES.find((t) => t.code === code);
                          if (found && code !== 5) setContingencyReason(found.label.replace(/^\d+\s*·\s*/, ''));
                        }}
                      >
                        <SelectTrigger className="h-9 rounded-xl text-xs font-bold">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {MH_CONTINGENCY_TYPES.map((t) => (
                            <SelectItem key={t.code} value={String(t.code)} className="text-xs">
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Detalle / Motivo de Contingencia</Label>
                      <Textarea
                        value={contingencyReason}
                        onChange={(e) => setContingencyReason(e.target.value)}
                        placeholder="Describe brevemente el incidente (obligatorio para código 5)..."
                        className="min-h-[72px] text-xs rounded-xl"
                      />
                    </div>
                    <DialogFooter className="gap-2 pt-2">
                      <Button type="button" variant="outline" onClick={() => setIsContingencyDialogOpen(false)} className="rounded-xl text-xs">
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        onClick={async () => {
                          const sess = await openContingencySession({
                            tipoContingencia: contingencyCause,
                            motivoContingencia: contingencyReason,
                            nombreResponsable: user?.email || 'Encargado POS',
                          });
                          setActiveContingency(sess);
                          setIsContingencyDialogOpen(false);
                          toast({
                            title: 'Modo Contingencia MH Activado ⚡',
                            description: 'Las ventas emitirán DTE diferido (tipoModelo=2, tipoOperacion=2) sin detener la caja.',
                          });
                        }}
                        className="rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-600 text-slate-950"
                      >
                        Activar Modo Contingencia
                      </Button>
                    </DialogFooter>
                  </div>
                )}
              </DialogContent>
            </Dialog>

            <Dialog open={isDetailsDialogOpen} onOpenChange={setIsDetailsDialogOpen}>
              <DialogContent className="max-w-2xl rounded-2xl border shadow-xl flex flex-col gap-4 overflow-hidden max-h-[90vh]">
                <DialogHeader>
                  <DialogTitle className="text-lg font-black tracking-tight text-foreground flex items-center justify-between">
                    <span>Detalle de Facturación</span>
                    {selectedSaleDetails && (
                      <Badge className="font-mono bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[10px] font-bold">
                        {selectedSaleDetails.correlative}
                      </Badge>
                    )}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Detalles completos del documento emitido.
                  </DialogDescription>
                </DialogHeader>

                {loadingDetails ? (
                  <div className="flex flex-col items-center justify-center py-20 gap-3">
                    <Loader2 className="animate-spin text-primary" size={24} />
                    <p className="text-xs text-muted-foreground">Obteniendo productos de la venta...</p>
                  </div>
                ) : selectedSaleDetails ? (
                  <div className="flex-1 overflow-y-auto pr-2 space-y-5" id="printable-sale-area">
                    {/* Header info */}
                    <div className="grid grid-cols-2 gap-4 p-4 border rounded-2xl bg-muted/30">
                      <div className="space-y-1">
                        <span className="text-[9px] font-black uppercase text-muted-foreground tracking-wider">Cliente</span>
                        <p className="text-xs font-black text-foreground">{selectedSaleDetails.customer}</p>
                      </div>
                      <div className="space-y-1">
                        <span className="text-[9px] font-black uppercase text-muted-foreground tracking-wider">Fecha / Hora</span>
                        <p className="text-xs font-semibold text-foreground">{new Date(selectedSaleDetails.timestamp).toLocaleString()}</p>
                      </div>
                      <div className="space-y-1">
                        <span className="text-[9px] font-black uppercase text-muted-foreground tracking-wider">Forma de Pago</span>
                        <p className="text-xs font-semibold text-foreground">{selectedSaleDetails.paymentMethod}</p>
                      </div>
                      <div className="space-y-1">
                        <span className="text-[9px] font-black uppercase text-muted-foreground tracking-wider">Tipo Documento</span>
                        <p className="text-xs font-semibold text-foreground">{selectedSaleDetails.docType === 'CF' ? 'Factura de Consumo Final' : 'Comprobante de Crédito Fiscal'}</p>
                      </div>
                    </div>

                    {/* Products list */}
                    <div className="space-y-2">
                      <span className="text-[10px] font-black uppercase text-muted-foreground tracking-wider px-1">Productos Facturados</span>
                      <Card className="rounded-2xl border overflow-hidden">
                        <Table>
                          <TableHeader className="bg-muted/40">
                            <TableRow>
                              <TableHead className="text-[10px] font-bold">Producto / SKU</TableHead>
                              <TableHead className="text-center text-[10px] font-bold">Cant.</TableHead>
                              <TableHead className="text-right text-[10px] font-bold">P. Unitario</TableHead>
                              <TableHead className="text-right text-[10px] font-bold pr-4">Subtotal</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                             {selectedSaleDetails.items?.map((item: any) => (
                               <TableRow key={item.id}>
                                <TableCell className="py-2.5">
                                  <p className="text-xs font-bold text-foreground">{item.name || 'Producto General'}</p>
                                  <p className="text-[9px] font-mono text-muted-foreground">{item.sku}</p>
                                </TableCell>
                                <TableCell className="text-center text-xs font-black py-2.5">{item.quantity}</TableCell>
                                <TableCell className="text-right text-xs font-semibold py-2.5">${(parseFloat(item.price) || 0).toFixed(2)}</TableCell>
                                <TableCell className="text-right text-xs font-black text-indigo-600 dark:text-indigo-400 py-2.5 pr-4">
                                  ${((parseFloat(item.price) || 0) * item.quantity).toFixed(2)}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </Card>
                    </div>

                    {/* Total balance info */}
                    <div className="flex justify-between items-center p-4 rounded-2xl bg-indigo-550/5 border border-indigo-500/10">
                      <div>
                        <span className="text-[9px] font-black uppercase text-indigo-500 dark:text-indigo-400 tracking-wider">Total Transacción</span>
                        <p className="text-xs text-muted-foreground">Impuestos incluidos</p>
                      </div>
                      <p className="text-xl font-black text-indigo-600 dark:text-indigo-400">
                        ${selectedSaleDetails.total.toFixed(2)}
                      </p>
                    </div>
                  </div>
                ) : null}

                <DialogFooter className="border-t border-white/10 pt-3 flex items-center justify-between sm:justify-between gap-3">
                  <Button 
                    variant="outline" 
                    className="rounded-xl h-10 text-xs font-bold" 
                    onClick={() => setIsDetailsDialogOpen(false)}
                  >
                    Cerrar
                  </Button>
                  {selectedSaleDetails && (
                    <div className="flex items-center gap-2">
                    <Button 
                      className="rounded-xl h-10 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                      onClick={async () => {
                        if (!selectedSaleDetails) return;
                        try {
                          const branding = await loadPrintBranding('billing');
                          const isVoidedDoc = String(selectedSaleDetails.status || '').toUpperCase() === 'CANCELADA';
                          const html = buildInvoiceDocumentHtml({
                            branding,
                            paperSize: 'letter',
                            correlative: isVoidedDoc
                              ? `${selectedSaleDetails.correlative || 'N/A'} [ANULADA]`
                              : selectedSaleDetails.correlative || 'N/A',
                            docType: selectedSaleDetails.docType || 'CF',
                            codigoGeneracion: selectedSaleDetails.codigoGeneracion || undefined,
                            customerName: selectedSaleDetails.customer || 'Consumidor Final',
                            customerNit: selectedSaleDetails.customerNit,
                            customerNrc: selectedSaleDetails.customerNrc,
                            customerGiro: selectedSaleDetails.customerGiro,
                            customerAddress: selectedSaleDetails.customerAddress,
                            customerPhone: selectedSaleDetails.customerPhone,
                            customerEmail: sanitizeVisibleEmail(selectedSaleDetails.customerEmail) || undefined,
                            paymentMethod: selectedSaleDetails.paymentMethod || 'Efectivo',
                            total: Number(selectedSaleDetails.total) || 0,
                            dateStr: selectedSaleDetails.timestamp
                              ? new Date(selectedSaleDetails.timestamp).toLocaleString('es-SV')
                              : new Date().toLocaleString('es-SV'),
                            items: (selectedSaleDetails.items || []).map((item: any) => ({
                              sku: item.sku || '',
                              name: item.name || item.sku || 'Ítem',
                              quantity: Number(item.quantity) || 0,
                              price: parseFloat(item.price) || 0,
                            })),
                          });
                          printHtmlDocument(html, `Factura_${selectedSaleDetails.correlative || 'Venta'}`);
                        } catch (err: any) {
                          toast({
                            variant: 'destructive',
                            title: 'Error al imprimir',
                            description: err?.message || 'No se pudo generar el documento oficial.',
                          });
                        }
                      }}
                    >
                      <Printer size={14} className="mr-2" />
                      Imprimir / PDF
                    </Button>
                    <Button 
                      className="rounded-xl h-10 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => {
                        setIsDetailsDialogOpen(false);
                        handleOpenEmailSimulatorForSale(selectedSaleDetails);
                      }}
                    >
                      <Mail size={14} className="mr-2" />
                      Enviar por Correo (DTE)
                    </Button>
                    </div>
                  )}
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </TabsContent>

          {/* TAB ARQUEO — Flujo Simple en 4 Pasos */}
          <TabsContent value="arqueo" className="space-y-5 outline-none">
            {/* Barra Superior: Fecha, Cierres Anteriores y Herramientas */}
            <div className="p-4 sm:p-5 exec-glass-shell rounded-3xl flex flex-wrap justify-between items-center gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-indigo-500/15 rounded-xl text-indigo-500">
                  <Clock size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-black text-foreground uppercase tracking-tight">
                      {selectedPastClosure ? `Cierre Histórico: ${selectedPastClosure.date}` : 'Cierre de Caja del Día'}
                    </h3>
                    {!selectedPastClosure && isPendingPreviousDay && (
                      <Badge className="bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[10px] font-black uppercase">
                        Jornada sin cerrar ({activeShiftDateIso})
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground capitalize">
                    {selectedPastClosure
                      ? `Cerrado por: ${selectedPastClosure.closed_by || 'Cajero'} · Recaudación: $${((selectedPastClosure.physical_cash_found || 0) - (selectedPastClosure.cash_float || 0)).toFixed(2)}`
                      : formattedTodayDate}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-1 rounded-full bg-white/75 dark:bg-slate-900/60 border border-slate-200/80 dark:border-white/10 shadow-sm">
                  <button
                    type="button"
                    onClick={() => setArqueoSubTab('corte')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                      arqueoSubTab === 'corte'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Corte del Día
                  </button>
                  <button
                    type="button"
                    onClick={() => setArqueoSubTab('historial')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                      arqueoSubTab === 'historial'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Historial de Cortes ({(pastClosings.length > 0 ? pastClosings : pastDailyClosings).length})
                  </button>
                </div>
                {pastDailyClosings.length > 0 && (
                  <Select
                    value={selectedPastClosure ? selectedPastClosure.id : 'active'}
                    onValueChange={(val) => {
                      if (val === 'active') {
                        setSelectedPastClosure(null);
                      } else {
                        const found = pastDailyClosings.find(c => c.id === val);
                        setSelectedPastClosure(found || null);
                      }
                    }}
                  >
                    <SelectTrigger className="w-52 h-9 text-xs font-bold rounded-xl">
                      <SelectValue placeholder="Ver Cierre Anterior" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active" className="text-xs font-bold text-emerald-500">
                        ⚡ Jornada Activa (Hoy)
                      </SelectItem>
                      {pastDailyClosings.map(c => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">
                          📜 Cierre {c.date} ($${((c.physical_cash_found || 0) - (c.cash_float || 0)).toFixed(2)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                <Button variant="outline" size="sm" className="h-9 rounded-xl text-xs font-bold gap-1.5" onClick={handleSaveArqueoDraft}>
                  <Save size={13} /> Guardar Borrador
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-xl text-xs font-bold gap-1.5 border-indigo-500/40 text-indigo-600 dark:text-indigo-300"
                  onClick={() => selectedPastClosure ? handlePrintPastClosing(selectedPastClosure) : handlePrintReport()}
                >
                  <Printer size={13} /> Cuadre de Caja
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                  onClick={() => {
                    const targetDate = selectedPastClosure?.date || activeShiftDateIso || getLocalTodayIso();
                    handlePrintTaxTypeReport(targetDate, targetDate);
                  }}
                  title="Imprimir Listado de Facturas por Tipo Impuesto + Cuadro Resumen del día"
                >
                  <FileText size={13} /> Listado Impuestos
                </Button>
                <Button variant="outline" size="sm" className="h-9 rounded-xl text-xs font-bold text-rose-500 hover:text-rose-600 gap-1.5" onClick={handleResetArqueo}>
                  <RotateCcw size={13} /> Limpiar
                </Button>
              </div>
            </div>

            {selectedPastClosure && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex justify-between items-center text-amber-600 dark:text-amber-300 text-xs font-bold">
                <span>📜 Estás viendo el cierre guardado del {selectedPastClosure.date}.</span>
                <Button size="sm" variant="outline" onClick={() => setSelectedPastClosure(null)} className="h-7 text-[11px] rounded-xl">
                  <X size={12} className="mr-1" /> Volver a Hoy
                </Button>
              </div>
            )}

            {/* FLUJO LÓGICO EN 4 PASOS CLAROS */}
            {/* CUERPO PRINCIPAL DE ARQUEO (Corte del Día vs Historial de Cortes a Ancho Completo) */}
            {arqueoSubTab === 'corte' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">

              {/* COLUMNA IZQUIERDA (PASOS 1 Y 2) */}
              <div className="lg:col-span-6 space-y-5">

                {/* PASO 1: CONTAR DINERO EN CAJA PARA EL FONDO BASE */}
                <div className="exec-glass-card rounded-3xl overflow-hidden">
                  <div className="p-4 border-b border-border bg-muted/30 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">1</span>
                      <div>
                        <h4 className="text-sm font-black text-foreground">Fondo Base en Caja</h4>
                        <p className="text-[11px] text-muted-foreground">Dinero que se queda en caja para abrir mañana.</p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-xs font-mono font-black px-2.5 py-1 ${
                        countedBaseFloat > 0 && Math.abs(baseFloatDifference) < 0.01
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                      }`}
                    >
                      Contado: ${countedBaseFloat.toFixed(2)}
                    </Badge>
                  </div>

                  <div className="p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-muted/40 border border-border">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-muted-foreground block">Fondo Base Configurado</span>
                        <span className="text-lg font-black font-mono text-indigo-600 dark:text-indigo-400">
                          ${(cashConfig?.cashFloat || 0).toFixed(2)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative w-32">
                          <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={baseFloatDirectAmount !== '' ? baseFloatDirectAmount : (baseFloatFromDenoms > 0 ? baseFloatFromDenoms.toFixed(2) : '')}
                            onFocus={e => e.target.select()}
                            onChange={e => setBaseFloatDirectAmount(e.target.value)}
                            className="h-9 pl-7 pr-2 text-right font-mono font-black text-sm rounded-xl"
                          />
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            const target = cashConfig?.cashFloat || 0;
                            setBaseFloatDenominations({
                              '100.00': 0, '50.00': 0, '20.00': 0, '10.00': 0, '5.00': 0, '1.00': 0,
                              '0.25': 0, '0.10': 0, '0.05': 0, '0.01': 0
                            });
                            setBaseFloatDirectAmount(target.toFixed(2));
                            setShowBaseDenoms(false);
                          }}
                          className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl"
                        >
                          ✓ Fondo Completo (${(cashConfig?.cashFloat || 0).toFixed(2)})
                        </Button>
                      </div>
                    </div>

                    {/* Progreso en vivo hacia el Fondo Base configurado */}
                    {(() => {
                      const targetBase = cashConfig?.cashFloat || 0;
                      const pct = targetBase > 0 ? Math.min(100, Math.round((countedBaseFloat / targetBase) * 100)) : 0;
                      const remaining = Number((targetBase - countedBaseFloat).toFixed(2));
                      return (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-muted-foreground">
                              Acumulado: <span className="font-mono text-foreground">${countedBaseFloat.toFixed(2)}</span> / <span className="font-mono">${targetBase.toFixed(2)}</span>
                            </span>
                            {targetBase > 0 && (
                              Math.abs(remaining) < 0.01 ? (
                                <span className="font-bold text-emerald-600 dark:text-emerald-400">✓ Fondo Base completo</span>
                              ) : remaining > 0 ? (
                                <span className="font-bold text-amber-600 dark:text-amber-400">Faltan ${remaining.toFixed(2)} para completar base</span>
                              ) : (
                                <span className="font-bold text-blue-600 dark:text-blue-400">+${Math.abs(remaining).toFixed(2)} sobre el fondo base</span>
                              )
                            )}
                          </div>
                          {targetBase > 0 && (
                            <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  Math.abs(remaining) < 0.01
                                    ? 'bg-emerald-500'
                                    : 'bg-rose-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                          {targetBase > 0 && Math.abs(remaining) >= 0.01 && (
                            <div className="mt-2 p-3 rounded-xl border-2 border-rose-500/60 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                                <div>
                                  <p className="font-black uppercase text-[10.5px]">
                                    {remaining < 0
                                      ? `No puedes poner más dinero del Fondo Base ($${targetBase.toFixed(2)})`
                                      : `No puedes poner menos dinero del Fondo Base ($${targetBase.toFixed(2)})`}
                                  </p>
                                  <p className="opacity-90 mt-0.5">
                                    {remaining < 0
                                      ? `El fondo base es fijo y no cambia. El excedente (+$${Math.abs(remaining).toFixed(2)}) debe pasar a Entrega de Efectivo (Paso 3).`
                                      : `El fondo base es fijo y no cambia. Faltan $${remaining.toFixed(2)} para completar el fondo antes de cerrar caja.`}
                                  </p>
                                </div>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  setBaseFloatDenominations({
                                    '100.00': 0, '50.00': 0, '20.00': 0, '10.00': 0, '5.00': 0, '1.00': 0,
                                    '0.25': 0, '0.10': 0, '0.05': 0, '0.01': 0
                                  });
                                  setBaseFloatDirectAmount(targetBase.toFixed(2));
                                  setShowBaseDenoms(false);
                                }}
                                className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black shrink-0"
                              >
                                Ajustar a ${targetBase.toFixed(2)}
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setShowBaseDenoms(prev => !prev)}
                        className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        <Coins size={13} />
                        {showBaseDenoms ? 'Ocultar detalle por billetes/monedas' : 'Contar Fondo Base por billetes y monedas'}
                      </button>
                    </div>

                    {showBaseDenoms && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                        {['100.00', '50.00', '20.00', '10.00', '5.00', '1.00', '0.25', '0.10', '0.05', '0.01'].map(den => {
                          const qty = baseFloatDenominations[den] || 0;
                          const denSubtotal = parseFloat(den) * qty;
                          return (
                            <div key={`base-${den}`} className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors ${qty > 0 ? 'bg-indigo-500/10 border-indigo-500/35' : 'bg-muted/40 border-border'}`}>
                              <span className="text-[10px] font-black text-foreground">
                                {parseFloat(den) >= 1 ? `$${parseInt(den)}` : `¢${Math.round(parseFloat(den) * 100)}`}
                              </span>
                              <div className="flex items-center gap-1">
                                <button type="button" onClick={() => adjustBaseDenomination(den, -1)} className="w-5 h-5 rounded bg-background border text-xs font-bold">-</button>
                                <Input
                                  type="number"
                                  value={qty || ''}
                                  placeholder="0"
                                  onFocus={e => e.target.select()}
                                  onChange={e => {
                                    setBaseFloatDirectAmount('');
                                    setBaseFloatDenominations({ ...baseFloatDenominations, [den]: Math.max(0, parseInt(e.target.value) || 0) });
                                  }}
                                  className="h-6 w-10 text-center font-bold text-xs p-0 rounded-md"
                                />
                                <button type="button" onClick={() => adjustBaseDenomination(den, 1)} className="w-5 h-5 rounded bg-background border text-xs font-bold">+</button>
                              </div>
                              <span className={`text-[10px] font-mono font-bold ${qty > 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-muted-foreground'}`}>
                                ${denSubtotal.toFixed(2)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* PASO 3: VERIFICAR TARJETAS Y DEMÁS FORMAS DE PAGO */}
                <div className="exec-glass-card rounded-3xl overflow-hidden">
                  <div className="p-4 border-b border-border bg-muted/30 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0">3</span>
                      <div>
                        <h4 className="text-sm font-black text-foreground">Tarjetas y Demás Formas de Pago</h4>
                        <p className="text-[11px] text-muted-foreground">Verifica tus vouchers de POS, transferencias, cheques y créditos.</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleAiBmsAutoSync}
                      className="h-8 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl gap-1"
                    >
                      <CheckCircle2 size={13} /> Verificar Todo Exacto
                    </Button>
                  </div>

                  <div className="p-0">
                    <Table>
                      <TableHeader className="bg-muted/30">
                        <TableRow>
                          <TableHead className="text-[10px] uppercase font-black px-4 py-2.5">Forma de Pago</TableHead>
                          <TableHead className="text-right text-[10px] uppercase font-black py-2.5">Sistema</TableHead>
                          <TableHead className="text-right text-[10px] uppercase font-black w-32 py-2.5">Verificado ($)</TableHead>
                          <TableHead className="text-right text-[10px] uppercase font-black px-4 py-2.5">Estado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {[
                          { label: 'Tarjeta (POS)', icon: <CardIcon size={14} className="text-blue-500" />, sys: systemCardSales, val: physicalCard, set: setPhysicalCard, diff: cardDifference },
                          { label: 'Transferencia', icon: <Landmark size={14} className="text-amber-500" />, sys: systemTransferSales, val: physicalTransfer, set: setPhysicalTransfer, diff: transferDifference },
                          { label: 'Cheque', icon: <FileText size={14} className="text-purple-500" />, sys: systemCheckSales, val: physicalCheck, set: setPhysicalCheck, diff: checkDifference },
                          { label: 'Crédito', icon: <Receipt size={14} className="text-teal-500" />, sys: systemCreditSales, val: physicalCredit, set: setPhysicalCredit, diff: creditDifference },
                        ].map((row) => (
                          <TableRow key={row.label} className="border-b border-border/60">
                            <TableCell className="font-bold text-xs px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                {row.icon}
                                <span>{row.label}</span>
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-mono font-bold text-xs text-muted-foreground">
                              ${row.sys.toFixed(2)}
                            </TableCell>
                            <TableCell className="text-right py-2">
                              <div className="flex items-center justify-end gap-1">
                                <Input
                                  type="number"
                                  step="0.01"
                                  className="h-8 w-24 text-right font-mono font-bold text-xs rounded-lg"
                                  value={row.val || ''}
                                  placeholder="0.00"
                                  onFocus={e => e.target.select()}
                                  onChange={e => row.set(parseFloat(e.target.value) || 0)}
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  title="Confirmar igual al sistema"
                                  onClick={() => row.set(row.sys)}
                                  className="h-8 px-1.5 text-[10px] font-black text-emerald-600 hover:bg-emerald-500/10 rounded-lg"
                                >
                                  ✓
                                </Button>
                              </div>
                            </TableCell>
                            <TableCell className="text-right px-4">
                              <span className={`font-mono font-black text-xs ${Math.abs(row.diff) < 0.01 ? 'text-emerald-600 dark:text-emerald-400' : row.diff < 0 ? 'text-rose-500' : 'text-blue-500'}`}>
                                {Math.abs(row.diff) < 0.01 ? '✓ OK' : `${row.diff > 0 ? '+' : ''}$${row.diff.toFixed(2)}`}
                              </span>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* DESGLOSE DE TARJETAS POS (ÚLTIMOS 4 DÍGITOS) */}
                  {cardTransactionsBreakdown.length > 0 && (
                    <div className="p-3 border-t border-border bg-blue-500/5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                          <CardIcon size={13} /> Desglose de Tarjetas ({cardTransactionsBreakdown.length})
                        </span>
                        <span className="text-xs font-mono font-black text-blue-700 dark:text-blue-300">
                          Total: ${systemCardSales.toFixed(2)}
                        </span>
                      </div>
                      <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                        {cardTransactionsBreakdown.map((tx, idx) => (
                          <div key={`${tx.correlative}-${idx}`} className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-background/80 border border-border/70">
                            <div className="flex items-center gap-2 min-w-0">
                              <Badge variant="outline" className="font-mono text-[10px] font-black border-blue-500/30 text-blue-600 dark:text-blue-300 shrink-0">
                                {tx.cardBrand} •••• {tx.cardLast4}
                              </Badge>
                              <span className="font-semibold truncate text-foreground">{tx.customer}</span>
                              <span className="text-[10px] font-mono text-muted-foreground shrink-0">{tx.correlative}</span>
                            </div>
                            <span className="font-mono font-black text-blue-600 dark:text-blue-400 shrink-0">
                              ${tx.amount.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* DESGLOSE DE TRANSFERENCIAS POR BANCO DESIGNADO */}
                  {transferBankBreakdown.length > 0 && (
                    <div className="p-3 border-t border-border bg-indigo-500/5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                          <Landmark size={13} /> Transferencias por Banco Designado
                        </span>
                        <span className="text-xs font-mono font-black text-indigo-700 dark:text-indigo-300">
                          Total: ${systemTransferSales.toFixed(2)}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {transferBankBreakdown.map((grp, idx) => (
                          <div key={idx} className="px-2.5 py-1.5 rounded-lg bg-background/80 border border-border/70 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-foreground">
                                {grp.bankName}
                                {grp.accountNumber ? <span className="text-[10px] font-mono text-muted-foreground ml-1.5">({grp.accountNumber})</span> : null}
                              </span>
                              <span className="font-mono font-black text-indigo-600 dark:text-indigo-400">
                                {grp.count} op. · ${grp.total.toFixed(2)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Gastos Menores Opcional (Colapsable) */}
                  <div className="p-3 border-t border-border bg-muted/20">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setShowExpensesBox(prev => !prev)}
                        className="text-xs font-bold text-muted-foreground hover:text-foreground flex items-center gap-1.5"
                      >
                        <TrendingDown size={14} className="text-rose-500" />
                        Gastos Menores de Caja ({expenses.length}){totalExpenses > 0 ? ` · -$${totalExpenses.toFixed(2)}` : ' · Opcional'}
                      </button>
                      <span className="text-[10px] text-muted-foreground">{showExpensesBox ? 'Ocultar ▲' : 'Agregar ▼'}</span>
                    </div>

                    {showExpensesBox && (
                      <div className="mt-3 space-y-2.5">
                        <div className="flex gap-2">
                          <Input
                            placeholder="Ej: Compra de agua, combustible..."
                            value={expenseDesc}
                            onChange={e => setExpenseDesc(e.target.value)}
                            className="h-9 text-xs rounded-xl"
                          />
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={expenseAmount}
                            onChange={e => setExpenseAmount(e.target.value)}
                            className="h-9 w-24 text-xs font-mono font-bold text-rose-500 rounded-xl"
                          />
                          <Button type="button" onClick={addExpense} size="sm" className="h-9 rounded-xl font-bold text-xs">
                            <Plus size={14} />
                          </Button>
                        </div>
                        {expenses.length > 0 && (
                          <div className="space-y-1">
                            {expenses.map((exp, idx) => (
                              <div key={idx} className="flex justify-between items-center text-xs px-2.5 py-1.5 rounded-lg bg-background border border-border">
                                <span className="font-semibold">{exp.description}</span>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-black text-rose-500">-${exp.amount.toFixed(2)}</span>
                                  <button
                                    type="button"
                                    onClick={() => setExpenses(prev => prev.filter((_, i) => i !== idx))}
                                    className="text-muted-foreground hover:text-rose-500"
                                  >
                                    <X size={12} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Entregas Parciales de Efectivo / Remesas (Solo usuarios administrativos / encargados) */}
                  <div className="p-3 border-t border-border bg-muted/10">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setShowDeliveriesBox(prev => !prev)}
                        className="text-xs font-bold text-muted-foreground hover:text-foreground flex items-center gap-1.5"
                      >
                        <Banknote size={14} className="text-indigo-500" />
                        Entregas Parciales / Remesas
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDeliveriesBox(prev => !prev)}
                        className="text-[10px] font-bold text-muted-foreground hover:text-foreground"
                      >
                        {showDeliveriesBox ? 'Ocultar ▲' : 'Registrar ▼'}
                      </button>
                    </div>

                    {showDeliveriesBox && (
                      <div className="mt-3 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <Input
                            placeholder="Ej: 1ª ENTREGA"
                            value={deliveryConcept}
                            onChange={e => setDeliveryConcept(e.target.value)}
                            className="h-9 sm:col-span-4 text-xs rounded-xl"
                          />
                          <div className="sm:col-span-5">
                            <Select value={deliveryRecipient} onValueChange={setDeliveryRecipient}>
                              <SelectTrigger className="h-9 text-xs font-bold rounded-xl">
                                <SelectValue placeholder="Entregar a (Admin / Encargado)..." />
                              </SelectTrigger>
                              <SelectContent>
                                {managerialRecipients.length === 0 ? (
                                  <SelectItem value="Gerencia / Encargado" className="text-xs">
                                    Gerencia / Encargado
                                  </SelectItem>
                                ) : (
                                  managerialRecipients.map((u: any) => {
                                    const label = `${u.full_name || u.email} (${u.role || 'Encargado'})`;
                                    return (
                                      <SelectItem key={u.id || u.email} value={label} className="text-xs">
                                        {label}
                                      </SelectItem>
                                    );
                                  })
                                )}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="sm:col-span-3 flex gap-1.5">
                            <Input
                              type="number"
                              step="0.01"
                              placeholder="0.00"
                              value={deliveryAmount}
                              onChange={e => setDeliveryAmount(e.target.value)}
                              className="h-9 text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 rounded-xl"
                            />
                            <Button type="button" onClick={addCashDelivery} size="sm" className="h-9 px-2.5 rounded-xl font-bold text-xs shrink-0">
                              <Plus size={14} />
                            </Button>
                          </div>
                        </div>
                        {cashDeliveries.length > 0 && (
                          <div className="space-y-1">
                            {cashDeliveries.map((del, idx) => (
                              <div key={idx} className="flex justify-between items-center text-xs px-2.5 py-1.5 rounded-lg bg-background border border-border">
                                <div className="truncate">
                                  <span className="font-bold text-foreground">{del.concept}</span>
                                  <span className="text-muted-foreground ml-2 text-[11px]">→ {del.recipient}</span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono font-black text-indigo-600 dark:text-indigo-400">${del.amount.toFixed(2)}</span>
                                  <button
                                    type="button"
                                    onClick={() => setCashDeliveries(prev => prev.filter((_, i) => i !== idx))}
                                    className="text-muted-foreground hover:text-rose-500"
                                  >
                                    <X size={12} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* COLUMNA DERECHA (PASOS 3 Y 4) */}
              <div className="lg:col-span-6 space-y-5">

                {/* PASO 2: DINERO PARA ENTREGA DE EFECTIVO (MODO RÁPIDO + DESGLOSE OPCIONAL) */}
                <div className="exec-glass-card rounded-3xl overflow-hidden">
                  <div className="p-4 border-b border-border bg-muted/30 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-emerald-600 text-white text-xs font-black flex items-center justify-center shrink-0">2</span>
                      <div>
                        <h4 className="text-sm font-black text-foreground">Dinero para Entrega de Efectivo</h4>
                        <p className="text-[11px] text-muted-foreground">Ingresa directo el total a entregar (aparte del fondo base) o detalla billetes si lo prefieres.</p>
                      </div>
                    </div>
                    <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono font-black text-xs px-2.5 py-1">
                      Entrega: ${countedDeliveryCash.toFixed(2)}
                    </Badge>
                  </div>

                  {/* Entrada Rápida Directa */}
                  <div className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
                      <div className="flex-1 space-y-1">
                        <Label className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider">
                          Total Efectivo a Entregar ($)
                        </Label>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={deliveryCashDirectAmount !== '' ? deliveryCashDirectAmount : (deliveryCashFromDenoms > 0 ? deliveryCashFromDenoms.toFixed(2) : '')}
                          onFocus={e => e.target.select()}
                          onChange={e => setDeliveryCashDirectAmount(e.target.value)}
                          className="h-11 text-lg font-mono font-black text-emerald-600 dark:text-emerald-400 rounded-xl border-emerald-500/30"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setDeliveryCashDirectAmount(expectedDeliveryCash.toFixed(2))}
                        className="h-11 px-3.5 text-xs font-black rounded-xl border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 shrink-0"
                      >
                        ✓ Igual al esperado (${expectedDeliveryCash.toFixed(2)})
                      </Button>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => setShowDeliveryDenoms(prev => !prev)}
                        className="text-[11px] font-bold text-muted-foreground hover:text-foreground underline underline-offset-4"
                      >
                        {showDeliveryDenoms ? 'Ocultar conteo por billetes y monedas ▲' : 'Detallar por billetes y monedas (Opcional) ▼'}
                      </button>
                      {deliveryCashDirectAmount !== '' && (
                        <button
                          type="button"
                          onClick={() => setDeliveryCashDirectAmount('')}
                          className="text-[10px] font-bold text-rose-500 hover:underline"
                        >
                          Limpiar monto
                        </button>
                      )}
                    </div>
                  </div>

                  {showDeliveryDenoms && (
                  <div className="px-4 pb-4 pt-1 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Billetes */}
                    <div className="space-y-2">
                      <h5 className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider">Billetes</h5>
                      {['100.00', '50.00', '20.00', '10.00', '5.00'].map(den => {
                        const qty = cashDenominations[den] || 0;
                        const subtotal = parseFloat(den) * qty;
                        return (
                          <div key={den} className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-muted/30 border border-border">
                            <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 w-10">${parseInt(den)}</span>
                            <div className="flex items-center gap-1">
                              <Button type="button" variant="ghost" size="icon" className="h-6 w-6 rounded-md font-bold" onClick={() => adjustDenomination(den, -1)}>-</Button>
                              <Input
                                type="number"
                                className="h-7 w-12 text-center font-mono font-black text-xs p-0 rounded-lg"
                                value={qty || ''}
                                placeholder="0"
                                onFocus={e => e.target.select()}
                                onChange={e => setCashDenominations({ ...cashDenominations, [den]: Math.max(0, parseInt(e.target.value) || 0) })}
                              />
                              <Button type="button" variant="ghost" size="icon" className="h-6 w-6 rounded-md font-bold" onClick={() => adjustDenomination(den, 1)}>+</Button>
                            </div>
                            <span className="text-xs font-mono font-bold text-right w-16">${subtotal.toFixed(2)}</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Monedas */}
                    <div className="space-y-2">
                      <h5 className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400 tracking-wider">Monedas</h5>
                      {['1.00', '0.25', '0.10', '0.05', '0.01'].map(den => {
                        const qty = cashDenominations[den] || 0;
                        const subtotal = parseFloat(den) * qty;
                        return (
                          <div key={den} className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-muted/30 border border-border">
                            <span className="text-xs font-black text-amber-600 dark:text-amber-400 w-10">
                              {parseFloat(den) >= 1 ? '$1' : `¢${Math.round(parseFloat(den) * 100)}`}
                            </span>
                            <div className="flex items-center gap-1">
                              <Button type="button" variant="ghost" size="icon" className="h-6 w-6 rounded-md font-bold" onClick={() => adjustDenomination(den, -1)}>-</Button>
                              <Input
                                type="number"
                                className="h-7 w-12 text-center font-mono font-black text-xs p-0 rounded-lg"
                                value={qty || ''}
                                placeholder="0"
                                onFocus={e => e.target.select()}
                                onChange={e => {
                                  setDeliveryCashDirectAmount('');
                                  setCashDenominations({ ...cashDenominations, [den]: Math.max(0, parseInt(e.target.value) || 0) });
                                }}
                              />
                              <Button type="button" variant="ghost" size="icon" className="h-6 w-6 rounded-md font-bold" onClick={() => adjustDenomination(den, 1)}>+</Button>
                            </div>
                            <span className="text-xs font-mono font-bold text-right w-16">${subtotal.toFixed(2)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  )}

                  {/* Resumen de Entrega */}
                  <div className="px-4 py-3 border-t border-border bg-muted/30 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-muted-foreground block">Esperado Sistema</span>
                      <span className="text-sm font-mono font-black text-foreground">${expectedDeliveryCash.toFixed(2)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-muted-foreground block">Contado Entrega</span>
                      <span className="text-sm font-mono font-black text-emerald-600 dark:text-emerald-400">${countedDeliveryCash.toFixed(2)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-muted-foreground block">Diferencia</span>
                      <span className={`text-sm font-mono font-black ${
                        Math.abs(deliveryCashDifference) < 0.01
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : deliveryCashDifference > 0
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-rose-500'
                      }`}>
                        {Math.abs(deliveryCashDifference) < 0.01
                          ? '✓ $0.00'
                          : `${deliveryCashDifference > 0 ? '+' : '-'}$${Math.abs(deliveryCashDifference).toFixed(2)}`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* PASO 4: VALIDAR CUADRE Y CERRAR EL DÍA */}
                <div className="exec-glass-shell rounded-3xl overflow-hidden ring-1 ring-indigo-500/25">
                  <div className="p-4 border-b border-border bg-indigo-500/5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-amber-500 text-slate-950 text-xs font-black flex items-center justify-center shrink-0">4</span>
                      <div>
                        <h4 className="text-sm font-black text-foreground">Validar Cuadre y Cerrar el Día</h4>
                        <p className="text-[11px] text-muted-foreground">Revisa el resultado final, anota si hay sobrante/faltante y cierra.</p>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 space-y-4">
                    {/* Resumen Consolidado */}
                    <div className="grid grid-cols-3 gap-2.5 text-xs">
                      <div className="p-2.5 rounded-xl bg-muted/40 border border-border">
                        <span className="text-[10px] text-muted-foreground block">1. Fondo Base</span>
                        <span className="font-mono font-black text-sm">${countedBaseFloat.toFixed(2)}</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                        <span className="text-[10px] text-emerald-700 dark:text-emerald-300 block">2. Entrega Efectivo</span>
                        <span className="font-mono font-black text-sm text-emerald-600 dark:text-emerald-400">${countedDeliveryCash.toFixed(2)}</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-muted/40 border border-border">
                        <span className="text-[10px] text-muted-foreground block">3. Tarjetas / Otros</span>
                        <span className="font-mono font-black text-sm">${(physicalCard + physicalTransfer + physicalCheck + physicalCredit).toFixed(2)}</span>
                      </div>
                    </div>

                    {/* Estado del Cuadre (Bueno / Sobrante / Faltante) */}
                    <div className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                      Math.abs(cashDifference) < 0.01 && Math.abs(cardDifference) < 0.01 && Math.abs(transferDifference) < 0.01 && Math.abs(checkDifference) < 0.01
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : cashDifference > 0
                        ? 'bg-blue-500/10 border-blue-500/40 text-blue-700 dark:text-blue-300'
                        : 'bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-rose-300'
                    }`}>
                      <div className="flex items-center gap-2.5">
                        {Math.abs(cashDifference) < 0.01 ? (
                          <CheckCircle2 size={20} className="shrink-0" />
                        ) : (
                          <AlertTriangle size={20} className="shrink-0" />
                        )}
                        <div>
                          <div className="text-xs font-black uppercase">
                            {Math.abs(cashDifference) < 0.01
                              ? 'Cuadre Bueno — Caja Exacta'
                              : cashDifference > 0
                              ? `Sobrante de Efectivo: +$${cashDifference.toFixed(2)}`
                              : `Faltante de Efectivo: -$${Math.abs(cashDifference).toFixed(2)}`}
                          </div>
                          <div className="text-[11px] opacity-85">
                            Total Físico en Caja + Entrega: ${totalPhysicalCash.toFixed(2)} vs Esperado: ${((cashConfig?.cashFloat || 0) + systemCashSales - totalExpenses).toFixed(2)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Campo directo para registrar sobrante / faltante / nota */}
                    <div className="space-y-1.5">
                      <Label className="text-[11px] font-bold text-muted-foreground">
                        {Math.abs(cashDifference) < 0.01
                          ? 'Observación de Cierre (Opcional)'
                          : cashDifference > 0
                          ? `Detalle del Sobrante (+$${cashDifference.toFixed(2)})`
                          : `Motivo del Faltante (-$${Math.abs(cashDifference).toFixed(2)})`}
                      </Label>
                      <Input
                        placeholder={
                          Math.abs(cashDifference) < 0.01
                            ? 'Ej: Caja cuadrada sin novedades...'
                            : cashDifference > 0
                            ? 'Ej: Sobrante registrado en caja por cambio...'
                            : 'Ej: Faltante pendiente de verificar...'
                        }
                        value={closingDifferenceNote}
                        onChange={e => setClosingDifferenceNote(e.target.value)}
                        className="h-10 text-xs rounded-xl"
                      />
                    </div>

                    {/* Botón Único de Cierre del Día (abre confirmación irreversible) */}
                    <Button
                      type="button"
                      onClick={() => setIsDayClosingConfirmOpen(true)}
                      disabled={isProcessing}
                      className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-black text-sm shadow-lg shadow-emerald-600/20 gap-2"
                    >
                      {isProcessing ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle2 size={18} />}
                      {Math.abs(cashDifference) < 0.01
                        ? 'Validar de Bueno y Cerrar el Día'
                        : cashDifference > 0
                        ? `Registrar Sobrante (+$${cashDifference.toFixed(2)}) y Cerrar el Día`
                        : `Registrar Faltante (-$${Math.abs(cashDifference).toFixed(2)}) y Cerrar el Día`}
                    </Button>
                  </div>
                </div>
                </div>
              </div>
            )}

            {/* HISTORIAL DE CIERRES DE DÍAS ANTERIORES (SUBPESTAÑA DEDICADA A ANCHO COMPLETO) */}
            {arqueoSubTab === 'historial' && (
                <div className="exec-glass-card rounded-3xl overflow-hidden">
                  <div className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                        <History size={14} className="text-indigo-500" /> Historial de Cortes Anteriores (Imprimir Reportes)
                      </h4>
                      <p className="text-[11px] text-muted-foreground">
                        Consulta y reimprime el reporte estructurado de cualquier jornada cerrada.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="date"
                        value={closingSearchDate}
                        onChange={e => setClosingSearchDate(e.target.value)}
                        className="h-8 w-40 text-xs rounded-xl"
                      />
                      {closingSearchDate && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 rounded-xl text-muted-foreground hover:text-foreground"
                          onClick={() => setClosingSearchDate('')}
                          title="Mostrar todos los cierres"
                        >
                          <X size={13} />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="overflow-x-auto max-h-64">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-[10px] font-black uppercase">Fecha</TableHead>
                          <TableHead className="text-[10px] font-black uppercase">Cerrado por</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase">Fondo Base</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase">Efectivo Físico</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase">Diferencia</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase">Reporte</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(() => {
                          const allClosings = pastClosings.length > 0 ? pastClosings : pastDailyClosings;
                          const matchesDate = (c: any) => {
                            if (!closingSearchDate) return true;
                            const rawDate = String(c.date || c.created_at || '').slice(0, 10);
                            const altSlash = closingSearchDate.split('-').reverse().join('/');
                            return rawDate.includes(closingSearchDate) || String(c.date || '').includes(altSlash);
                          };
                          const filteredClosings = allClosings.filter(matchesDate);

                          if (loadingPastClosings) {
                            return (
                              <TableRow>
                                <TableCell colSpan={6} className="text-center py-6 text-xs text-muted-foreground">
                                  Cargando historial de cierres...
                                </TableCell>
                              </TableRow>
                            );
                          }

                          if (filteredClosings.length === 0) {
                            return (
                              <TableRow>
                                <TableCell colSpan={6} className="text-center py-6 text-xs text-muted-foreground">
                                  <div className="space-y-2">
                                    <p className="italic">
                                      {closingSearchDate
                                        ? `No hay un cierre guardado para la fecha ${closingSearchDate}.`
                                        : 'No hay cierres anteriores para mostrar.'}
                                    </p>
                                    {closingSearchDate && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handlePrintTaxTypeReport(closingSearchDate, closingSearchDate)}
                                        className="h-7 px-3 text-[11px] font-bold rounded-lg gap-1.5 border-indigo-500/40 text-indigo-600 dark:text-indigo-300"
                                      >
                                        <FileText size={12} /> Imprimir Listado de Facturas del {closingSearchDate}
                                      </Button>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          }

                          return filteredClosings.map((c) => {
                            const baseVal = Number(c.cash_float ?? c.initial_float ?? 0);
                            const physVal = Number(c.physical_cash_found ?? 0);
                            const diffVal = Number(c.difference ?? c.cash_difference ?? 0);
                            const rowDateIso = String(c.date || c.created_at || '').slice(0, 10);
                            return (
                              <TableRow key={c.id || c.date}>
                                <TableCell className="font-mono text-xs font-bold">{rowDateIso}</TableCell>
                                <TableCell className="text-xs">{c.closed_by || 'Cajero'}</TableCell>
                                <TableCell className="text-right font-mono text-xs">${baseVal.toFixed(2)}</TableCell>
                                <TableCell className="text-right font-mono text-xs font-bold">${physVal.toFixed(2)}</TableCell>
                                <TableCell className={`text-right font-mono text-xs font-black ${Math.abs(diffVal) < 0.01 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                  {diffVal >= 0 ? '+' : '-'}${Math.abs(diffVal).toFixed(2)}
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handlePrintPastClosing(c)}
                                      className="h-7 px-2.5 text-[11px] font-bold rounded-lg gap-1"
                                      title="Reimprimir Cuadre de Caja de esta fecha"
                                    >
                                      <Printer size={12} /> Cuadre
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handlePrintTaxTypeReport(rowDateIso, rowDateIso)}
                                      className="h-7 px-2 text-[11px] font-bold rounded-lg gap-1 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                                      title="Imprimir Listado de Facturas por Tipo Impuesto de esta fecha"
                                    >
                                      <FileText size={12} /> Impuestos
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          });
                        })()}
                      </TableBody>
                    </Table>
                  </div>
                </div>
            )}

                {/* MODAL ALERTA IRREVERSIBLE ANTES DE CERRAR EL DÍA */}
                <Dialog open={isDayClosingConfirmOpen} onOpenChange={setIsDayClosingConfirmOpen}>
                  <DialogContent className="sm:max-w-md rounded-2xl">
                    <DialogHeader>
                      <DialogTitle className="text-base font-black text-rose-600 flex items-center gap-2">
                        <AlertTriangle size={18} /> Confirmar Cierre Definitivo del Día
                      </DialogTitle>
                      <DialogDescription className="text-xs leading-relaxed pt-1">
                        ¿Estás seguro de cerrar la jornada de hoy? <strong>Una vez cerrado el día no se podrán realizar cambios</strong> en el conteo de caja y los contadores se reiniciarán para el siguiente turno.
                      </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 pt-2">
                      <Button type="button" variant="outline" onClick={() => setIsDayClosingConfirmOpen(false)} className="rounded-xl text-xs">
                        Cancelar y Revisar
                      </Button>
                      <Button
                        type="button"
                        disabled={isProcessing}
                        onClick={async () => {
                          await handleDayClosing();
                          await loadPastClosings();
                        }}
                        className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                      >
                        {isProcessing ? <Loader2 size={14} className="animate-spin mr-1.5" /> : null}
                        Sí, Cerrar el Día Definitivamente
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
          </TabsContent>

          {/* TAB CRÉDITOS / ABONOS */}
          <TabsContent value="creditos" className="space-y-6 outline-none">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              
              {/* Cuentas por Cobrar / Ventas al Crédito */}
              <div className="lg:col-span-8 space-y-4">
                <div className="exec-glass-shell rounded-3xl overflow-hidden">
                  <div className="bg-white/45 dark:bg-slate-900/35 text-foreground p-5 flex flex-col gap-3 border-b border-slate-200/70 dark:border-white/10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <Wallet size={18} className="text-indigo-400" /> Cuentas por Cobrar (Créditos Activos)
                        </h3>
                        <p className="text-[10px] text-muted-foreground mt-1">
                          Busca clientes con crédito activo, registra abonos y genera su Estado de Cuenta en PDF.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handlePrintCreditStatement('GLOBAL')}
                          className="h-8 rounded-xl text-[11px] font-bold gap-1"
                          title="Estado de Cuenta al Corte con Cuadro de Antigüedad de Saldos (30/60/90/120+)"
                        >
                          <Printer size={12} /> Saldos y Antigüedad
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handlePrintCreditStatement('DESGLOSADO')}
                          className="h-8 rounded-xl text-[11px] font-bold gap-1 border-indigo-300 text-indigo-600 dark:text-indigo-400"
                          title="Auxiliar Cronológico con Saldo Acumulado línea por línea + Antigüedad"
                        >
                          <FileText size={12} /> Auxiliar Detallado
                        </Button>
                        <Badge variant="outline" className="border-indigo-500/30 text-indigo-400 bg-indigo-500/10 font-bold text-xs px-3 py-1">
                          Pendientes: {salesAll?.filter(s => {
                            if (s.status !== 'PENDIENTE') return false;
                            const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                            return pm.includes('credito') || (pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0);
                          }).length || 0}
                        </Badge>
                      </div>
                    </div>

                    {/* Buscador rápido de clientes en Créditos y Abonos + Coincidencias con Barra de Consumo */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[220px]">
                          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            value={creditSearchTerm}
                            onChange={e => setCreditSearchTerm(e.target.value)}
                            placeholder="Buscar cliente por nombre/NIT o número de factura al crédito..."
                            className="pl-9 h-9 text-xs rounded-xl bg-background"
                          />
                          {creditSearchTerm && (
                            <button
                              type="button"
                              onClick={() => setCreditSearchTerm('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                        <div className="bg-muted/50 border border-border rounded-full p-0.5 inline-flex gap-0.5 shrink-0">
                          {([
                            { id: 'ALL', label: 'Todos' },
                            { id: 'OVERDUE', label: 'Con Mora' },
                            { id: 'CURRENT', label: 'Vigentes' },
                          ] as const).map((pill) => (
                            <button
                              key={pill.id}
                              type="button"
                              onClick={() => setCreditStatusFilter(pill.id)}
                              className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                                creditStatusFilter === pill.id
                                  ? pill.id === 'OVERDUE'
                                    ? 'bg-rose-600 text-white shadow-sm'
                                    : 'bg-indigo-600 text-white shadow-sm'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {pill.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Resumen rápido de clientes con saldo (ordenados de deuda más antigua a más nueva) */}
                      {!creditSearchTerm.trim() && (() => {
                        const creditOpen = (salesAll || []).filter((s: any) => {
                          if (s.status !== 'PENDIENTE') return false;
                          const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                          return pm.includes('credito') || (pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0);
                        });
                        const byClient = new Map<string, { name: string; balance: number; count: number; oldestMs: number; hasOverdue: boolean; maxDaysOverdue: number }>();
                        creditOpen.forEach((s: any) => {
                          const name = String(s.customer || 'Cliente').trim();
                          const key = name.toLowerCase();
                          const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                          const principal = pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0 ? Number(s.paymentDetails.credit) : Number(s.total || 0);
                          const ab = (journalPayments || [])
                            .filter((j: any) => {
                              const d = String(j.description || '');
                              return !d.toUpperCase().includes('CIERRE DIARIO DE CAJA') && d.includes(`[${s.correlative}]`);
                            })
                            .reduce((sum: number, j: any) => sum + (parseFloat(j.amount) || 0), 0);
                          const bal = Math.max(0, principal - ab);
                          if (bal <= 0.01) return;
                          const custObj = (customers || []).find((c: any) => String(c.name || '').trim().toLowerCase() === key);
                          const saleMs = new Date(s.timestamp || Date.now()).getTime();
                          const daysTerm = Number(custObj?.credit_days || 30);
                          const dueMs = saleMs + daysTerm * 86400000;
                          const daysOverdue = Math.floor((Date.now() - dueMs) / 86400000);
                          const cur = byClient.get(key) || { name, balance: 0, count: 0, oldestMs: saleMs, hasOverdue: false, maxDaysOverdue: 0 };
                          cur.balance += bal;
                          cur.count += 1;
                          cur.oldestMs = Math.min(cur.oldestMs, saleMs);
                          if (daysOverdue > 0) {
                            cur.hasOverdue = true;
                            cur.maxDaysOverdue = Math.max(cur.maxDaysOverdue, daysOverdue);
                          }
                          byClient.set(key, cur);
                        });
                        const list = Array.from(byClient.values())
                          .filter((c) => {
                            if (creditStatusFilter === 'OVERDUE') return c.hasOverdue;
                            if (creditStatusFilter === 'CURRENT') return !c.hasOverdue;
                            return true;
                          })
                          .sort((a, b) => a.oldestMs - b.oldestMs)
                          .slice(0, 6);
                        if (list.length === 0) return null;
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                            {list.map((c) => (
                              <button
                                key={c.name}
                                type="button"
                                onClick={() => setCreditSearchTerm(c.name)}
                                className={`text-left p-2.5 rounded-xl border transition-all hover:shadow-sm ${
                                  c.hasOverdue
                                    ? 'border-rose-500/35 bg-rose-500/[0.06] hover:border-rose-500/60'
                                    : 'border-border bg-background hover:border-indigo-500/40'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-black truncate text-foreground">{c.name}</span>
                                  {c.hasOverdue && (
                                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-rose-600 text-white shrink-0">
                                      {c.maxDaysOverdue}d mora
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center justify-between mt-1 text-[10px]">
                                  <span className="text-muted-foreground">{c.count} doc. pend.</span>
                                  <span className={`font-mono font-black ${c.hasOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'}`}>
                                    ${c.balance.toFixed(2)}
                                  </span>
                                </div>
                              </button>
                            ))}
                          </div>
                        );
                      })()}

                      {creditSearchTerm.trim().length >= 1 && (() => {
                        const q = creditSearchTerm.trim().toLowerCase();
                        const matchedClients = (customers || [])
                          .filter((c: any) =>
                            String(c.name || '').toLowerCase().includes(q) ||
                            String(c.nit || '').toLowerCase().includes(q) ||
                            String(c.nrc || '').toLowerCase().includes(q)
                          )
                          .slice(0, 5);
                        if (matchedClients.length === 0) return null;

                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                            {matchedClients.map((c: any) => {
                              const clientCreditSales = (salesAll || []).filter((s: any) => {
                                if (s.status !== 'PENDIENTE') return false;
                                const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                                const isCred = pm.includes('credito') || (pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0);
                                return (
                                  isCred &&
                                  (s.customerId === c.id ||
                                    String(s.customer || '').trim().toLowerCase() === String(c.name || '').trim().toLowerCase())
                                );
                              });
                              const usedBalance = clientCreditSales.reduce((acc: number, s: any) => {
                                const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                                const principal = pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0 ? Number(s.paymentDetails.credit) : Number(s.total || 0);
                                const ab = (journalPayments || [])
                                  .filter((j: any) => {
                                    const d = String(j.description || '');
                                    return !d.toUpperCase().includes('CIERRE DIARIO DE CAJA') && d.includes(`[${s.correlative}]`);
                                  })
                                  .reduce((sum: number, j: any) => sum + (parseFloat(j.amount) || 0), 0);
                                return acc + Math.max(0, principal - ab);
                              }, 0);
                              const limit = Number(c.credit_limit || 0);
                              const pct = limit > 0 ? Math.min(100, Math.round((usedBalance / limit) * 100)) : usedBalance > 0 ? 100 : 0;
                              const barColor =
                                pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500';
                              return (
                                <div
                                  key={c.id}
                                  className="p-3 rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] space-y-2"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setCreditSearchTerm(c.name)}
                                      className="text-left min-w-0 flex-1"
                                    >
                                      <div className="text-xs font-black text-foreground truncate hover:text-indigo-600">
                                        {c.name}
                                      </div>
                                      <div className="text-[10px] text-muted-foreground">
                                        {clientCreditSales.length} factura(s) pendiente(s) · Disponible:{' '}
                                        <strong className="text-foreground">
                                          ${Math.max(0, limit - usedBalance).toFixed(2)}
                                        </strong>
                                      </div>
                                    </button>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        title={`Estado de Cuenta PDF de ${c.name}`}
                                        onClick={() => handlePrintCreditStatement('GLOBAL', c.name)}
                                        className="h-7 w-7 rounded-lg"
                                      >
                                        <Printer size={12} />
                                      </Button>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        title={`Enviar por WhatsApp a ${c.name}`}
                                        onClick={() => handleSendBillingStatementWhatsapp(c.name)}
                                        className="h-7 w-7 rounded-lg border-emerald-400/50 text-emerald-600 dark:text-emerald-400"
                                      >
                                        <MessageCircle size={12} />
                                      </Button>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        title={`Enviar por Correo a ${c.name}`}
                                        onClick={() => handleSendBillingStatementEmail(c.name)}
                                        className="h-7 w-7 rounded-lg border-sky-400/50 text-sky-600 dark:text-sky-400"
                                      >
                                        <Mail size={12} />
                                      </Button>
                                    </div>
                                  </div>

                                  {/* Barra de consumo del crédito */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between text-[10px] font-mono">
                                      <span className="font-bold text-rose-600 dark:text-rose-400">
                                        Usado: ${usedBalance.toFixed(2)}
                                      </span>
                                      <span className="text-muted-foreground font-semibold">
                                        {limit > 0 ? `Límite: $${limit.toFixed(2)} (${pct}%)` : 'Sin límite asignado'}
                                      </span>
                                    </div>
                                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="p-0">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader className="bg-background border-input/40">
                          <TableRow className="border-b dark:border-border">
                            <TableHead className="text-[10px] uppercase font-black px-6 py-3 text-muted-foreground">Factura / Correlativo</TableHead>
                            <TableHead className="text-[10px] uppercase font-black py-3 text-muted-foreground">Cliente</TableHead>
                            <TableHead className="text-[10px] uppercase font-black py-3 text-muted-foreground">Fecha Venta</TableHead>
                            <TableHead className="text-right text-[10px] uppercase font-black py-3 text-muted-foreground">Total Venta</TableHead>
                            <TableHead className="text-right text-[10px] uppercase font-black py-3 text-muted-foreground">Total Abonado</TableHead>
                            <TableHead className="text-right text-[10px] uppercase font-black py-3 text-muted-foreground">Saldo Pendiente</TableHead>
                            <TableHead className="w-40 py-3 px-6 text-right text-[10px] uppercase font-black text-muted-foreground">Acciones</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(() => {
                            const filteredCredits = (salesAll || []).filter(s => {
                              if (s.status !== 'PENDIENTE') return false;
                              const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                              if (!pm.includes('credito') && !(pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0)) return false;
                              const custObj = (customers || []).find(
                                (c: any) =>
                                  c.id === s.customerId ||
                                  String(c.name || '').trim().toLowerCase() === String(s.customer || '').trim().toLowerCase()
                              );
                              if (creditStatusFilter !== 'ALL') {
                                const daysTerm = Number(custObj?.credit_days || 30);
                                const dueMs = new Date(s.timestamp || Date.now()).getTime() + daysTerm * 86400000;
                                const isOverdue = Date.now() > dueMs;
                                if (creditStatusFilter === 'OVERDUE' && !isOverdue) return false;
                                if (creditStatusFilter === 'CURRENT' && isOverdue) return false;
                              }
                              if (!creditSearchTerm.trim()) return true;
                              const q = creditSearchTerm.trim().toLowerCase();
                              return (
                                String(s.customer || '').toLowerCase().includes(q) ||
                                String(s.correlative || '').toLowerCase().includes(q) ||
                                String(custObj?.nit || '').toLowerCase().includes(q) ||
                                String(custObj?.nrc || '').toLowerCase().includes(q)
                              );
                            }).sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

                            if (filteredCredits.length === 0) {
                              return (
                                <TableRow>
                                  <TableCell colSpan={7} className="text-center py-16 text-muted-foreground italic text-xs">
                                    {creditSearchTerm.trim()
                                      ? `No se encontraron créditos para "${creditSearchTerm}".`
                                      : '🎉 No hay créditos pendientes de pago. ¡Todas las cuentas están al día!'}
                                  </TableCell>
                                </TableRow>
                              );
                            }

                            return filteredCredits.map(s => {
                              const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                              const creditPrincipal = pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0 ? Number(s.paymentDetails.credit) : Number(s.total || 0);
                              const totalAbonado = (journalPayments || [])
                                .filter(j => {
                                  const d = String(j.description || '');
                                  return !d.toUpperCase().includes('CIERRE DIARIO DE CAJA') && d.includes(`[${s.correlative}]`);
                                })
                                .reduce((sum, j) => sum + (parseFloat(j.amount) || 0), 0);

                              const saldoPendiente = Math.max(0, Number((creditPrincipal - totalAbonado).toFixed(2)));

                              return (
                                <TableRow key={s.id} className="hover:bg-accent border-b border-border">
                                  <TableCell className="font-mono font-bold text-xs px-6 py-4 text-foreground">
                                    {s.correlative}
                                  </TableCell>
                                  <TableCell className="font-bold text-xs text-foreground">
                                    {s.customer}
                                  </TableCell>
                                  <TableCell className="text-xs text-muted-foreground">
                                    {new Date(s.timestamp).toLocaleDateString()}
                                  </TableCell>
                                  <TableCell className="text-right font-bold text-xs text-foreground">
                                    ${s.total.toFixed(2)}
                                  </TableCell>
                                  <TableCell className="text-right font-black text-xs text-emerald-600 dark:text-emerald-400">
                                    ${totalAbonado.toFixed(2)}
                                  </TableCell>
                                  <TableCell className="text-right font-black text-xs text-rose-600 dark:text-rose-400">
                                    ${saldoPendiente.toFixed(2)}
                                  </TableCell>
                                  <TableCell className="px-6 text-right py-3">
                                    <div className="flex items-center justify-end gap-1">
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        title={`Estado de Cuenta (Saldos y Antigüedad) de ${s.customer}`}
                                        onClick={() => handlePrintCreditStatement('GLOBAL', s.customer)}
                                        className="h-8 w-8 rounded-lg"
                                      >
                                        <Printer size={12} />
                                      </Button>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        title={`Auxiliar Detallado (Saldo Acumulado) de ${s.customer}`}
                                        onClick={() => handlePrintCreditStatement('DESGLOSADO', s.customer)}
                                        className="h-8 w-8 rounded-lg border-indigo-300 text-indigo-600 dark:text-indigo-400"
                                      >
                                        <FileText size={12} />
                                      </Button>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        title={`Enviar Estado de Cuenta de ${s.customer} por WhatsApp`}
                                        onClick={() => handleSendBillingStatementWhatsapp(s.customer)}
                                        className="h-8 w-8 rounded-lg border-emerald-400/50 text-emerald-600 dark:text-emerald-400"
                                      >
                                        <MessageCircle size={12} />
                                      </Button>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        title={`Enviar Estado de Cuenta de ${s.customer} por Correo`}
                                        onClick={() => handleSendBillingStatementEmail(s.customer)}
                                        className="h-8 w-8 rounded-lg border-sky-400/50 text-sky-600 dark:text-sky-400"
                                      >
                                        <Mail size={12} />
                                      </Button>
                                      <Button 
                                        onClick={() => openAbonoModalForSale(s)} 
                                        className="h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10px] px-3 flex items-center gap-1 active:scale-95 transition-all shadow-sm shadow-indigo-500/10 border-none"
                                      >
                                        <Coins size={12} />
                                        Abonar
                                      </Button>
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            });
                          })()}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                </div>
              </div>

              {/* Historial de Abonos Recientes (Filtrado: oculta cierres de caja al cajero) */}
              <div className="lg:col-span-4 space-y-4">
                <div className="exec-glass-shell rounded-3xl overflow-hidden">
                  <div className="bg-white/45 dark:bg-slate-900/35 text-foreground p-4 border-b border-slate-200/70 dark:border-white/10 flex flex-row items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <History size={16} className="text-emerald-400" /> Abonos Recientes de Clientes
                      </h3>
                      <p className="text-[10px] text-muted-foreground mt-1">Solo abonos aplicados a créditos (excluye cierres de caja).</p>
                    </div>
                  </div>
                  <div className="p-0">
                    <ScrollArea className="h-[400px]">
                      {(() => {
                        const onlyClientAbonos = (journalPayments || []).filter(j => {
                          const d = String(j.description || '').toUpperCase();
                          if (d.includes('CIERRE DIARIO DE CAJA') || d.includes('ARQUEO')) return false;
                          if (creditSearchTerm.trim()) {
                            return d.includes(creditSearchTerm.trim().toUpperCase());
                          }
                          return d.includes('ABONO') || d.includes('CREDITO') || d.includes('CRÉDITO');
                        });

                        if (onlyClientAbonos.length === 0) {
                          return (
                            <div className="text-center py-20 text-xs text-muted-foreground italic">
                              No hay abonos de clientes registrados recientemente.
                            </div>
                          );
                        }

                        return onlyClientAbonos.map(j => (
                          <div key={j.id} className="p-4 border-b border-border last:border-0 hover:bg-accent transition-all flex flex-col gap-1.5">
                            <div className="flex justify-between items-start">
                              <span className="text-[10px] font-black text-foreground line-clamp-2 pr-2">
                                {j.description}
                              </span>
                              <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 flex-shrink-0">
                                +${parseFloat(j.amount).toFixed(2)}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-[9px] text-slate-400 dark:text-muted-foreground">
                              <span>{new Date(j.created_at).toLocaleDateString()} a las {new Date(j.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                              <Badge variant="outline" className="text-[8px] h-4 py-0 font-bold bg-background border-input text-slate-500">Abono Cliente</Badge>
                            </div>
                          </div>
                        ));
                      })()}
                    </ScrollArea>
                  </div>
                </div>
              </div>

            </div>
          </TabsContent>

          {isUserAdmin && (
            <TabsContent value="foco_venta" className="space-y-6 outline-none">
              <Card className="exec-glass-shell border-0 rounded-3xl p-6">
                <div className="mb-4">
                  <h3 className="text-sm font-black text-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="text-[#a5a8ff] drop-shadow-[0_0_6px_rgba(165,168,255,0.8)]" size={16} />
                    Foco de Venta (Alerta de Stock)
                  </h3>
                  <p className="text-xs text-muted-foreground">KPIs de analítica comercial y prioridad de ventas diaria.</p>
                </div>
                <FocoVentaKPI />
              </Card>
            </TabsContent>
          )}

          <TabsContent value="cotizacion" className="space-y-6 outline-none">
            <QuotationsTab
              initialAddSku={activeTab === 'cotizacion' ? pendingUrlAddSku : null}
              onConsumedInitialAddSku={() => {
                setPendingUrlAddSku(null);
                if (typeof window !== 'undefined') {
                  const u = new URL(window.location.href);
                  u.searchParams.delete('addSku');
                  window.history.replaceState({}, '', u.pathname + u.search);
                }
              }}
              onQuotationSaved={fetchQuotations}
              onLoadQuoteToCart={async (quote) => {
                const ok = await loadQuotationToCart(quote);
                if (ok) {
                  setActiveTab('facturacion');
                }
              }}
            />
          </TabsContent>
        </Tabs>
      </div>

      {/* REPORT PRINT VIEW */}
      <div className="hidden print:block w-full max-w-4xl mx-auto p-8 space-y-8 text-black">
        <div className="text-center space-y-2 border-b pb-8">
           <h1 className="text-3xl font-black uppercase tracking-tighter">NexWay ERP - Reporte de Arqueo</h1>
           <p className="text-sm font-bold">Fecha de Cierre: {new Date().toLocaleDateString()} - {new Date().toLocaleTimeString()}</p>
           <p className="text-xs italic">Cajero Responsable: {getSafeOperatorLabel(user?.email, 'Administración')}</p>
        </div>

        <div className="grid grid-cols-2 gap-8">
           <div className="space-y-4">
              <h2 className="text-lg font-black border-b pb-2 uppercase text-blue-800">Resumen de Caja</h2>
              <div className="space-y-2 text-sm">
                 <div className="flex justify-between"><span>Fondo Inicial:</span> <span className="font-bold">${(cashConfig?.cashFloat || 0).toFixed(2)}</span></div>
                 <div className="flex justify-between"><span>Ventas Efectivo:</span> <span className="font-bold">${systemCashSales.toFixed(2)}</span></div>
                 <div className="flex justify-between"><span>Total Gastos:</span> <span className="font-bold text-red-600">-${totalExpenses.toFixed(2)}</span></div>
                 <div className="flex justify-between border-t border-white/10 pt-2 text-lg font-black">
                    <span>Esperado en Caja:</span> 
                    <span>${((cashConfig?.cashFloat || 0) + systemCashSales - totalExpenses).toFixed(2)}</span>
                 </div>
                 <div className="flex justify-between text-lg font-black text-blue-600">
                    <span>Físico Encontrado:</span> 
                    <span>${totalPhysicalCash.toFixed(2)}</span>
                 </div>
              </div>
           </div>

           <div className="space-y-4">
              <h2 className="text-lg font-black border-b pb-2 uppercase text-blue-800">Detalle Denominaciones</h2>
              <div className="grid grid-cols-2 gap-x-8 gap-y-1 text-xs">
                 {Object.entries(cashDenominations).map(([den, qty]) => (
                   <div key={den} className="flex justify-between">
                      <span>${den}:</span>
                      <span className="font-bold">{qty} un.</span>
                   </div>
                 ))}
              </div>
           </div>
        </div>

        <div className="space-y-4">
            <h2 className="text-lg font-black border-b pb-2 uppercase text-blue-800">Otros Medios de Pago</h2>
            <Table className="border text-xs">
               <TableHeader>
                  <TableRow className="bg-gray-100">
                     <TableHead className="font-bold text-black">Medio de Pago</TableHead>
                     <TableHead className="text-right font-bold text-black">Ventas Sistema</TableHead>
                     <TableHead className="text-right font-bold text-black">Físico / Comprobantes</TableHead>
                     <TableHead className="text-right font-bold text-black">Diferencia</TableHead>
                  </TableRow>
               </TableHeader>
               <TableBody>
                  <TableRow>
                     <TableCell className="font-bold">Tarjeta</TableCell>
                     <TableCell className="text-right font-mono">${systemCardSales.toFixed(2)}</TableCell>
                     <TableCell className="text-right font-mono">${physicalCard.toFixed(2)}</TableCell>
                     <TableCell className={`text-right font-black font-mono ${cardDifference < 0 ? 'text-red-600' : 'text-green-600'}`}>${cardDifference.toFixed(2)}</TableCell>
                  </TableRow>
                  <TableRow>
                     <TableCell className="font-bold">Cheque</TableCell>
                     <TableCell className="text-right font-mono">${systemCheckSales.toFixed(2)}</TableCell>
                     <TableCell className="text-right font-mono">${physicalCheck.toFixed(2)}</TableCell>
                     <TableCell className={`text-right font-black font-mono ${checkDifference < 0 ? 'text-red-600' : 'text-green-600'}`}>${checkDifference.toFixed(2)}</TableCell>
                  </TableRow>
                  <TableRow>
                     <TableCell className="font-bold">Transferencia</TableCell>
                     <TableCell className="text-right font-mono">${systemTransferSales.toFixed(2)}</TableCell>
                     <TableCell className="text-right font-mono">${physicalTransfer.toFixed(2)}</TableCell>
                     <TableCell className={`text-right font-black font-mono ${transferDifference < 0 ? 'text-red-600' : 'text-green-600'}`}>${transferDifference.toFixed(2)}</TableCell>
                  </TableRow>
                  <TableRow>
                     <TableCell className="font-bold">Crédito</TableCell>
                     <TableCell className="text-right font-mono">${systemCreditSales.toFixed(2)}</TableCell>
                     <TableCell className="text-right font-mono">${physicalCredit.toFixed(2)}</TableCell>
                     <TableCell className={`text-right font-black font-mono ${creditDifference < 0 ? 'text-red-600' : 'text-green-600'}`}>${creditDifference.toFixed(2)}</TableCell>
                  </TableRow>
               </TableBody>
            </Table>
         </div>

        {/* FACTURAS CONSUMIDOR FINAL (CF) */}
        <div className="space-y-3">
           <div className="flex justify-between items-center border-b pb-1">
              <h2 className="text-base font-black uppercase text-blue-900">1. Facturas Consumidor Final (CF) ({salesCF.length})</h2>
              <span className="text-xs font-black text-slate-700">Total CF: ${salesCF.reduce((acc, s) => acc + (s.total || 0), 0).toFixed(2)}</span>
           </div>
           <Table className="border text-[10px]">
              <TableHeader>
                 <TableRow className="bg-gray-100">
                    <TableHead className="font-bold text-black">Correlativo</TableHead>
                    <TableHead className="font-bold text-black">Hora</TableHead>
                    <TableHead className="font-bold text-black">Cliente</TableHead>
                    <TableHead className="font-bold text-black">Método Pago</TableHead>
                    <TableHead className="text-right font-bold text-black">Monto Total</TableHead>
                 </TableRow>
              </TableHeader>
              <TableBody>
                 {salesCF.length === 0 ? (
                   <TableRow><TableCell colSpan={5} className="text-center py-2 text-gray-400 italic">No se emitieron Facturas CF en la jornada.</TableCell></TableRow>
                 ) : salesCF.map((sale: any) => (
                    <TableRow key={sale.id}>
                       <TableCell className="font-mono font-bold">{sale.correlative || sale.docType}</TableCell>
                       <TableCell>{new Date(sale.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</TableCell>
                       <TableCell className="font-semibold">{sale.customer}</TableCell>
                       <TableCell>{sale.paymentMethod}</TableCell>
                       <TableCell className="text-right font-black font-mono">${(sale.total || 0).toFixed(2)}</TableCell>
                    </TableRow>
                 ))}
              </TableBody>
           </Table>
        </div>

        {/* CRÉDITOS FISCALES (CCF) */}
        <div className="space-y-3">
           <div className="flex justify-between items-center border-b pb-1">
              <h2 className="text-base font-black uppercase text-blue-900">2. Comprobantes de Crédito Fiscal (CCF) ({salesCCF.length})</h2>
              <span className="text-xs font-black text-slate-700">Total CCF: ${salesCCF.reduce((acc, s) => acc + (s.total || 0), 0).toFixed(2)}</span>
           </div>
           <Table className="border text-[10px]">
              <TableHeader>
                 <TableRow className="bg-gray-100">
                    <TableHead className="font-bold text-black">Correlativo / Control DTE</TableHead>
                    <TableHead className="font-bold text-black">Hora</TableHead>
                    <TableHead className="font-bold text-black">Cliente / Empresa</TableHead>
                    <TableHead className="font-bold text-black">Método Pago</TableHead>
                    <TableHead className="text-right font-bold text-black">Monto Total</TableHead>
                 </TableRow>
              </TableHeader>
              <TableBody>
                 {salesCCF.length === 0 ? (
                   <TableRow><TableCell colSpan={5} className="text-center py-2 text-gray-400 italic">No se emitieron Créditos Fiscales CCF en la jornada.</TableCell></TableRow>
                 ) : salesCCF.map((sale: any) => (
                    <TableRow key={sale.id}>
                       <TableCell className="font-mono font-bold">{sale.correlative || sale.docType}</TableCell>
                       <TableCell>{new Date(sale.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</TableCell>
                       <TableCell className="font-semibold">{sale.customer}</TableCell>
                       <TableCell>{sale.paymentMethod}</TableCell>
                       <TableCell className="text-right font-black font-mono">${(sale.total || 0).toFixed(2)}</TableCell>
                    </TableRow>
                 ))}
              </TableBody>
           </Table>
        </div>

        {/* ABONOS Y COBROS DE CRÉDITO */}
        <div className="space-y-3">
           <div className="flex justify-between items-center border-b pb-1">
              <h2 className="text-base font-black uppercase text-blue-900">3. Abonos y Cobros de Crédito ({todaysAbonos.length})</h2>
              <span className="text-xs font-black text-slate-700">Total Abonos: ${todaysAbonos.reduce((acc, a) => acc + (parseFloat(a.amount) || 0), 0).toFixed(2)}</span>
           </div>
           <Table className="border text-[10px]">
              <TableHeader>
                 <TableRow className="bg-gray-100">
                    <TableHead className="font-bold text-black">Fecha / Hora</TableHead>
                    <TableHead className="font-bold text-black">Concepto / Referencia</TableHead>
                    <TableHead className="text-right font-bold text-black">Monto Ingresado</TableHead>
                 </TableRow>
              </TableHeader>
              <TableBody>
                 {todaysAbonos.length === 0 ? (
                   <TableRow><TableCell colSpan={3} className="text-center py-2 text-gray-400 italic">No hay abonos a crédito procesados en esta jornada.</TableCell></TableRow>
                 ) : todaysAbonos.map((abono: any) => (
                    <TableRow key={abono.id}>
                       <TableCell>{new Date(abono.created_at).toLocaleString()}</TableCell>
                       <TableCell className="font-medium">{abono.description}</TableCell>
                       <TableCell className="text-right font-black font-mono">${(parseFloat(abono.amount) || 0).toFixed(2)}</TableCell>
                    </TableRow>
                 ))}
              </TableBody>
           </Table>
        </div>

        {/* FIRMAS DE CONFORMIDAD Y AUDITORÍA BMS */}
        <div className="grid grid-cols-2 gap-16 pt-16 border-t border-gray-300">
           <div className="border-t border-black text-center pt-3">
              <p className="text-sm font-black uppercase">Visto Bueno del Cajero</p>
              <p className="text-xs font-bold text-gray-700">{getSafeOperatorLabel(user?.email || selectedSellerEmail, 'Cajero POS')}</p>
              <p className="text-[10px] text-gray-500 italic mt-0.5">{cashierVistoBueno ? '✓ Conformidad Otorgada Digitalmente' : 'Pendiente de firma'}</p>
           </div>
           <div className="border-t border-black text-center pt-3">
              <p className="text-sm font-black uppercase">Autorización BMS / Gerencia</p>
              <p className="text-xs font-bold text-blue-900">{bmsReconciliationStatus.statusLabel}</p>
              <p className="text-[10px] text-gray-500 italic mt-0.5">Sistema Integrado BMS NexWay ERP</p>
           </div>
        </div>
      </div>

      {/* CHECKOUT DIALOG */}
      <Dialog open={isCheckoutOpen} onOpenChange={setIsCheckoutOpen}>
        <DialogContent className="rounded-2xl w-[calc(100vw-1.5rem)] max-w-md p-5 sm:p-6 bg-card border shadow-2xl overflow-hidden">
          <DialogHeader className="min-w-0">
            <DialogTitle className="text-xl sm:text-2xl font-black">Confirmar Venta</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">El DTE será notificado al cliente vía correo.</DialogDescription>
          </DialogHeader>
          <div className="space-y-5 py-3 min-w-0 w-full">
            <div className="bg-slate-900 rounded-2xl p-5 sm:p-6 text-white flex justify-between items-center gap-3 min-w-0">
               <div className="min-w-0">
                 <p className="text-[10px] font-black uppercase opacity-60">
                   {ivaRetention1 > 0 ? 'Neto a Cobrar (Menos Ret. 1% IVA)' : 'Monto Total'}
                 </p>
                 <p className="text-2xl sm:text-3xl font-black text-blue-400 truncate">${netPayableTotal.toFixed(2)}</p>
                 {ivaRetention1 > 0 && (
                   <p className="text-[10px] text-slate-300 font-mono mt-0.5">
                     Bruto: ${totalCart.toFixed(2)} · Ret. 1%: -${ivaRetention1.toFixed(2)}
                   </p>
                 )}
               </div>
               <div className="h-11 w-11 sm:h-12 sm:w-12 bg-white/10 rounded-2xl flex items-center justify-center shrink-0"><Calculator size={22} /></div>
            </div>

            {paymentMethod === 'Efectivo' ? (
              <div className="space-y-3 min-w-0">
                <div className="grid grid-cols-3 gap-1.5">
                  <Button type="button" variant="outline" size="sm" onClick={() => setCashReceived(netPayableTotal.toFixed(2))} className="text-[11px] font-black bg-emerald-500/10 text-emerald-600 border-emerald-500/30 truncate">
                    Exacto (${netPayableTotal.toFixed(2)})
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setCashReceived('5.00')} className="text-[11px] font-bold">$5.00</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setCashReceived('10.00')} className="text-[11px] font-bold">$10.00</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setCashReceived('20.00')} className="text-[11px] font-bold">$20.00</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setCashReceived('50.00')} className="text-[11px] font-bold">$50.00</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setCashReceived('100.00')} className="text-[11px] font-bold">$100.00</Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="space-y-2 min-w-0">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">Efectivo Recibido</Label>
                    <Input type="number" placeholder="0.00" value={cashReceived} onChange={e => setCashReceived(e.target.value)} className="h-12 text-lg font-bold rounded-xl w-full" />
                  </div>
                  <div className="space-y-2 min-w-0">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">Cambio</Label>
                    <div className="h-12 flex items-center px-4 bg-emerald-500/10 text-emerald-600 rounded-xl font-black text-lg">${changeDue.toFixed(2)}</div>
                  </div>
                </div>
              </div>
            ) : paymentMethod === 'Mixto' ? (
              <div className="space-y-3 min-w-0">
                <div className="p-3 bg-muted/50 dark:bg-muted/20 rounded-2xl border flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase font-black text-muted-foreground">Total Asignado</p>
                    <p className="text-lg font-black text-foreground font-mono">${splitTotal.toFixed(2)} <span className="text-xs text-muted-foreground font-normal">/ ${netPayableTotal.toFixed(2)}</span></p>
                  </div>
                  {Math.abs(splitTotal - netPayableTotal) < 0.01 ? (
                    <Badge className="bg-emerald-500/20 text-emerald-500 border-0 text-[10px] font-black py-1 px-2.5 rounded-full shrink-0">
                      <CheckCircle2 size={12} className="mr-1 inline" /> Cuadre Exacto
                    </Badge>
                  ) : splitTotal < netPayableTotal ? (
                    <Badge className="bg-amber-500/20 text-amber-500 border-0 text-[10px] font-black py-1 px-2.5 rounded-full shrink-0">
                      Faltan ${(netPayableTotal - splitTotal).toFixed(2)}
                    </Badge>
                  ) : (
                    <Badge className="bg-rose-500/20 text-rose-500 border-0 text-[10px] font-black py-1 px-2.5 rounded-full shrink-0">
                      Excede ${(splitTotal - netPayableTotal).toFixed(2)}
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <div className="flex justify-between items-center gap-1">
                      <Label className="text-[10px] font-black uppercase flex items-center gap-1">
                        <Wallet size={11} className="text-emerald-500" /> Efectivo ($)
                      </Label>
                      {splitRemaining > 0 && (
                        <button
                          type="button"
                          onClick={() => setSplitAmounts(prev => ({ ...prev, cash: (splitCashVal + splitRemaining).toFixed(2) }))}
                          className="text-[9px] font-bold text-indigo-500 hover:underline cursor-pointer shrink-0"
                        >
                          Restante
                        </button>
                      )}
                    </div>
                    <Input 
                      type="number" 
                      placeholder="0.00" 
                      value={splitAmounts.cash} 
                      onChange={e => setSplitAmounts(prev => ({ ...prev, cash: e.target.value }))}
                      className="h-10 text-sm font-bold rounded-xl w-full"
                    />
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="flex justify-between items-center gap-1">
                      <Label className="text-[10px] font-black uppercase flex items-center gap-1">
                        <CardIcon size={11} className="text-blue-500" /> Tarjeta ($)
                      </Label>
                      {splitRemaining > 0 && (
                        <button
                          type="button"
                          onClick={() => setSplitAmounts(prev => ({ ...prev, card: (splitCardVal + splitRemaining).toFixed(2) }))}
                          className="text-[9px] font-bold text-indigo-500 hover:underline cursor-pointer shrink-0"
                        >
                          Restante
                        </button>
                      )}
                    </div>
                    <Input 
                      type="number" 
                      placeholder="0.00" 
                      value={splitAmounts.card} 
                      onChange={e => setSplitAmounts(prev => ({ ...prev, card: e.target.value }))}
                      className="h-10 text-sm font-bold rounded-xl w-full"
                    />
                    {splitCardVal > 0 && (
                      <div className="pt-1 flex items-center gap-1.5 min-w-0">
                        <Input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          placeholder="Últimos 4 *"
                          value={cardLast4}
                          onChange={e => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          className="h-8 text-xs font-mono font-black tracking-widest rounded-lg border-blue-500/40 min-w-0 flex-1"
                        />
                        <Select value={cardBrand} onValueChange={setCardBrand}>
                          <SelectTrigger className="h-8 w-24 shrink-0 text-[11px] font-bold rounded-lg">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Visa" className="text-xs">Visa</SelectItem>
                            <SelectItem value="Mastercard" className="text-xs">Mastercard</SelectItem>
                            <SelectItem value="Débito" className="text-xs">Débito</SelectItem>
                            <SelectItem value="Otra" className="text-xs">Otra</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="flex justify-between items-center gap-1">
                      <Label className="text-[10px] font-black uppercase flex items-center gap-1">
                        <Landmark size={11} className="text-indigo-500" /> Transferencia ($)
                      </Label>
                      {splitRemaining > 0 && (
                        <button
                          type="button"
                          onClick={() => setSplitAmounts(prev => ({ ...prev, transfer: (splitTransferVal + splitRemaining).toFixed(2) }))}
                          className="text-[9px] font-bold text-indigo-500 hover:underline cursor-pointer shrink-0"
                        >
                          Restante
                        </button>
                      )}
                    </div>
                    <Input 
                      type="number" 
                      placeholder="0.00" 
                      value={splitAmounts.transfer} 
                      onChange={e => setSplitAmounts(prev => ({ ...prev, transfer: e.target.value }))}
                      className="h-10 text-sm font-bold rounded-xl w-full"
                    />
                    {splitTransferVal > 0 && (
                      <div className="pt-1 min-w-0">
                        <Select value={selectedTransferBankId} onValueChange={setSelectedTransferBankId}>
                          <SelectTrigger className="h-8 w-full min-w-0 text-[11px] font-bold rounded-lg border-indigo-500/40">
                            <SelectValue placeholder="Banco destino..." />
                          </SelectTrigger>
                          <SelectContent>
                            {bankAccounts.map(b => (
                              <SelectItem key={b.id} value={b.id} className="text-xs">
                                {b.bank_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="flex justify-between items-center gap-1">
                      <Label className="text-[10px] font-black uppercase flex items-center gap-1">
                        <Receipt size={11} className="text-purple-500" /> Crédito ($)
                      </Label>
                      {splitRemaining > 0 && !creditValidation.disabled && (
                        <button
                          type="button"
                          onClick={() => setSplitAmounts(prev => ({ ...prev, credit: (splitCreditVal + splitRemaining).toFixed(2) }))}
                          className="text-[9px] font-bold text-indigo-500 hover:underline cursor-pointer shrink-0"
                        >
                          Restante
                        </button>
                      )}
                    </div>
                    <Input 
                      type="number" 
                      placeholder="0.00" 
                      value={splitAmounts.credit} 
                      disabled={creditValidation.disabled}
                      onChange={e => setSplitAmounts(prev => ({ ...prev, credit: e.target.value }))}
                      className="h-10 text-sm font-bold rounded-xl disabled:opacity-50 w-full"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1 min-w-0">
                    <div className="flex justify-between items-center gap-1">
                      <Label className="text-[10px] font-black uppercase flex items-center gap-1">
                        <FileText size={11} className="text-amber-500" /> Cheque ($)
                      </Label>
                      {splitRemaining > 0 && (
                        <button
                          type="button"
                          onClick={() => setSplitAmounts(prev => ({ ...prev, cheque: (splitChequeVal + splitRemaining).toFixed(2) }))}
                          className="text-[9px] font-bold text-indigo-500 hover:underline cursor-pointer shrink-0"
                        >
                          Restante
                        </button>
                      )}
                    </div>
                    <Input 
                      type="number" 
                      placeholder="0.00" 
                      value={splitAmounts.cheque} 
                      onChange={e => setSplitAmounts(prev => ({ ...prev, cheque: e.target.value }))}
                      className="h-10 text-sm font-bold rounded-xl w-full"
                    />
                  </div>
                </div>
              </div>
            ) : paymentMethod === 'Credito' ? (
              <div className="space-y-3 min-w-0">
                <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-200 space-y-1.5">
                  <div className="text-xs font-black uppercase flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                    <Receipt size={14} className="shrink-0" /> Aviso a Cajero · Factura al Crédito (CXC)
                  </div>
                  <p className="text-[11px] leading-snug">
                    <strong>No cobrar efectivo en ventanilla.</strong> El saldo de <strong>${totalCart.toFixed(2)}</strong> pasará a Cuentas por Cobrar de <strong>{customerName || selectedCustomer?.name || 'Cliente'}</strong>. Al imprimir, solicite firma y sello en la copia de caja.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">Plazo Autorizado (Días)</Label>
                    <Select value={posCreditDays} onValueChange={setPosCreditDays}>
                      <SelectTrigger className="h-11 w-full min-w-0 rounded-xl font-bold text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="15">15 días</SelectItem>
                        <SelectItem value="30">30 días</SelectItem>
                        <SelectItem value="45">45 días</SelectItem>
                        <SelectItem value="60">60 días</SelectItem>
                        <SelectItem value="90">90 días</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">Orden / Autorización (Opc.)</Label>
                    <Input
                      placeholder="Ej. OC-Cliente..."
                      value={paymentReference}
                      onChange={e => setPaymentReference(e.target.value)}
                      className="h-11 rounded-xl text-xs w-full"
                    />
                  </div>
                </div>
              </div>
            ) : paymentMethod === 'Tarjeta' ? (
              <div className="space-y-3 min-w-0">
                <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/30 space-y-2.5 min-w-0">
                  <div className="text-xs font-black uppercase flex items-center gap-1.5 text-blue-700 dark:text-blue-300">
                    <CardIcon size={14} className="shrink-0" /> Datos de Tarjeta POS (Requerido para Cuadre)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <Label className="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400">
                        Últimos 4 Dígitos *
                      </Label>
                      <Input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        autoFocus
                        placeholder="Ej. 4821"
                        value={cardLast4}
                        onChange={e => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        className="h-11 w-full text-base font-mono font-black tracking-widest rounded-xl border-blue-500/40"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground">
                        Red / Tipo
                      </Label>
                      <Select value={cardBrand} onValueChange={setCardBrand}>
                        <SelectTrigger className="h-11 w-full min-w-0 text-xs font-bold rounded-xl">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Visa" className="text-xs">Visa</SelectItem>
                          <SelectItem value="Mastercard" className="text-xs">Mastercard</SelectItem>
                          <SelectItem value="Débito" className="text-xs">Débito</SelectItem>
                          <SelectItem value="Otra" className="text-xs">Otra</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1 min-w-0">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                      N° Voucher / Autorización (Opcional)
                    </Label>
                    <Input
                      placeholder="Ej. AUT-984512..."
                      value={paymentReference}
                      onChange={e => setPaymentReference(e.target.value)}
                      className="h-10 w-full rounded-xl text-xs"
                    />
                  </div>
                </div>
              </div>
            ) : paymentMethod === 'Transferencia' ? (
              <div className="space-y-3 min-w-0 w-full">
                <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 space-y-2.5 min-w-0 w-full">
                  <div className="text-xs font-black uppercase flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300">
                    <Landmark size={14} className="shrink-0" /> Banco Destino de Transferencia *
                  </div>
                  <Select value={selectedTransferBankId} onValueChange={setSelectedTransferBankId}>
                    <SelectTrigger className="h-11 w-full min-w-0 text-xs font-bold rounded-xl border-indigo-500/40">
                      <SelectValue placeholder="Seleccionar banco destino..." />
                    </SelectTrigger>
                    <SelectContent>
                      {bankAccounts.map(b => (
                        <SelectItem key={b.id} value={b.id} className="text-xs">
                          {b.bank_name}{b.account_number ? ` · ${b.account_number}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="space-y-1 min-w-0">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                      N° Comprobante / Referencia (Opcional)
                    </Label>
                    <Input
                      placeholder="ID Transacción o comprobante..."
                      value={paymentReference}
                      onChange={e => setPaymentReference(e.target.value)}
                      className="h-10 w-full rounded-xl text-xs"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2 min-w-0">
                <Label className="text-[10px] font-black uppercase text-muted-foreground">Referencia ({paymentMethod})</Label>
                <Input placeholder="ID Transacción..." value={paymentReference} onChange={e => setPaymentReference(e.target.value)} className="h-12 w-full rounded-xl" />
              </div>
            )}

            {/* Despacho opcional a Ruta de Motociclista (CRM) para clientes registrados */}
            {selectedCustomer && activeStation?.station_role !== 'PREFACTURACION_ONLY' && (
              <div className="p-3 rounded-2xl border border-red-500/25 bg-red-500/[0.04] space-y-2.5 min-w-0 w-full">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-black text-foreground flex flex-wrap items-center gap-1.5">
                      <span>🏍️ Enviar a Ruta de Motociclista</span>
                      {(typeof selectedCustomer.lat === 'number' && typeof selectedCustomer.lng === 'number') || selectedCustomer.maps_url ? (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          GPS ✓
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[10px] text-muted-foreground line-clamp-2">
                      Genera la línea sugerida por carretera desde la tienda en CRM → Rutas
                    </p>
                  </div>
                  <Switch className="shrink-0" checked={sendToMotoRoute} onCheckedChange={setSendToMotoRoute} />
                </div>

                {sendToMotoRoute && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-red-500/15">
                    <div className="space-y-1">
                      <Label className="text-[9.5px] font-bold uppercase text-muted-foreground">Prioridad de Entrega</Label>
                      <div className="grid grid-cols-3 gap-1">
                        {(['URGENTE', 'ALTA', 'NORMAL'] as MotoPriorityLevel[]).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setMotoRoutePriority(lvl)}
                            className={`h-7 rounded-lg text-[10px] font-black border transition-all ${
                              motoRoutePriority === lvl
                                ? lvl === 'URGENTE'
                                  ? 'bg-red-600 text-white border-red-600'
                                  : lvl === 'ALTA'
                                  ? 'bg-amber-500 text-slate-950 border-amber-500'
                                  : 'bg-blue-600 text-white border-blue-600'
                                : 'bg-background text-muted-foreground border-border hover:border-foreground/40'
                            }`}
                          >
                            {lvl === 'URGENTE' ? '🚨 Urg.' : lvl === 'ALTA' ? '🟠 Alta' : '🔵 Norm.'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {availableMotoUnits.length > 0 && (
                      <div className="space-y-1">
                        <Label className="text-[9.5px] font-bold uppercase text-muted-foreground">Unidad / Motorista</Label>
                        <Select value={motoRouteUnitId || availableMotoUnits[0]?.id} onValueChange={setMotoRouteUnitId}>
                          <SelectTrigger className="h-7 text-[11px] font-bold rounded-lg">
                            <SelectValue placeholder="Elegir moto..." />
                          </SelectTrigger>
                          <SelectContent>
                            {availableMotoUnits.map((u) => (
                              <SelectItem key={u.id} value={u.id} className="text-xs">
                                {u.vehicleType === 'VEHICULO' ? '🚗' : '🏍️'} {u.name}
                                {u.liveStatus ? ` · ${DRIVER_STATUS_META[u.liveStatus].short}` : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button 
              className={`w-full h-14 rounded-2xl font-black text-base sm:text-lg shadow-xl ${
                activeStation?.station_role === 'PREFACTURACION_ONLY'
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-amber-500/20'
                  : 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20'
              }`} 
              onClick={handleFinalizeSale} 
              disabled={isProcessing}
            >
              {isProcessing ? <Loader2 className="animate-spin mr-2" /> : <CheckCircle2 className="mr-2" />}
              {activeStation?.station_role === 'PREFACTURACION_ONLY' 
                ? '📝 GENERAR PRE-FACTURA / VALE DE CAJA' 
                : 'COMPLETAR OPERACIÓN Y EMITIR DTE'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE AUTORIZACIÓN EXCEPCIONAL DE LÍMITE DE CRÉDITO */}
      <Dialog open={isCreditAuthModalOpen} onOpenChange={setIsCreditAuthModalOpen}>
        <DialogContent className="rounded-2xl max-w-md p-6 bg-card border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-black text-amber-600 dark:text-amber-400 flex items-center gap-2">
              🔐 Autorización de Despacho al Crédito
            </DialogTitle>
            <DialogDescription className="text-xs">
              El cliente supera su límite autorizado o tiene saldo pendiente. Se requiere aprobación de Encargado o Administrador.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1.5">
              <div className="flex justify-between"><span>Cliente:</span><strong className="text-foreground">{selectedCustomer?.name || 'N/A'}</strong></div>
              <div className="flex justify-between"><span>Límite Autorizado:</span><span className="font-mono font-bold">${creditStatusDetail.limit.toFixed(2)}</span></div>
              <div className="flex justify-between"><span>Deuda Pendiente Actual:</span><span className="font-mono font-bold text-amber-600 dark:text-amber-400">${creditStatusDetail.outstandingDebt.toFixed(2)}</span></div>
              <div className="flex justify-between"><span>Nueva Factura:</span><span className="font-mono font-bold">${totalCart.toFixed(2)}</span></div>
              <div className="flex justify-between border-t border-amber-500/30 pt-1.5 text-rose-600 dark:text-rose-400 font-black">
                <span>Monto Excedido:</span>
                <span className="font-mono">${creditStatusDetail.exceededAmount.toFixed(2)}</span>
              </div>
            </div>

            {!isUserAdmin && (
              <div className="grid grid-cols-1 gap-3">
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Encargado / Administrador que Autoriza</Label>
                  <Select value={authManagerEmail} onValueChange={setAuthManagerEmail}>
                    <SelectTrigger className="h-9 text-xs font-bold">
                      <SelectValue placeholder="Seleccione encargado..." />
                    </SelectTrigger>
                    <SelectContent>
                      {appUsersList.map((u) => (
                        <SelectItem key={u.id} value={u.email} className="text-xs">
                          {u.full_name} ({u.role})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">PIN de Autorización (Gerencia)</Label>
                  <Input
                    type="password"
                    placeholder="Ingrese PIN de encargado..."
                    value={authManagerPin}
                    onChange={(e) => setAuthManagerPin(e.target.value)}
                    className="h-10 text-sm font-mono tracking-widest"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Motivo / Observación de Autorización *</Label>
              <Input
                placeholder="Ej. Cliente habitual, cancela el viernes con cheque..."
                value={authReason}
                onChange={(e) => setAuthReason(e.target.value)}
                className="h-10 text-xs"
              />
            </div>

            {isUserAdmin && (
              <div className="pt-1 border-t border-border/60">
                <button
                  type="button"
                  onClick={() => setShowChangePin(!showChangePin)}
                  className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  {showChangePin ? 'Ocultar configuración de PIN' : 'Configurar PIN de autorización para cajeros'}
                </button>
                {showChangePin && (
                  <div className="mt-2 flex gap-2">
                    <Input
                      type="password"
                      placeholder="Nuevo PIN (mín. 4 dígitos)"
                      value={newManagerPinInput}
                      onChange={(e) => setNewManagerPinInput(e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs font-bold"
                      onClick={async () => {
                        try {
                          await saveManagerCreditPin(newManagerPinInput);
                          setNewManagerPinInput('');
                          setShowChangePin(false);
                          toast({ title: 'PIN de Gerencia Actualizado ✓' });
                        } catch (e: any) {
                          toast({ variant: 'destructive', title: 'Error', description: e?.message });
                        }
                      }}
                    >
                      Guardar PIN
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 flex-wrap sm:justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!selectedCustomer) return;
                const suggestedLimit = Math.ceil((creditStatusDetail.outstandingDebt + totalCart) * 100) / 100;
                setIsCreditAuthModalOpen(false);
                openEntityThread({
                  category: 'APROBACION',
                  priority: 'URGENTE',
                  entityType: 'CREDITO_CLIENTE',
                  entityId: String(selectedCustomer.id),
                  entityLabel: `Ampliación Crédito · ${selectedCustomer.name}`,
                  entityRoute: '/directorio',
                  targetArea: 'GERENCIA',
                  summaryPayload: {
                    customer: selectedCustomer.name,
                    customerId: String(selectedCustomer.id),
                    amount: totalCart,
                    requestedCreditLimit: suggestedLimit,
                    notes: `Límite actual: $${creditStatusDetail.limit.toFixed(2)} · Deuda: $${creditStatusDetail.outstandingDebt.toFixed(2)} · Nueva factura: $${totalCart.toFixed(2)}`,
                  },
                });
              }}
              className="text-xs font-bold border-indigo-400/50 text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 rounded-xl"
              title="Enviar tarjeta formal de aprobación con PIN a Gerencia por Mi Buzón"
            >
              📥 Pedir Aprobación (Mi Buzón)
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => setIsCreditAuthModalOpen(false)} className="text-xs font-bold">
                Cancelar
              </Button>
              <Button
                onClick={handleConfirmCreditOverride}
                disabled={authorizingCredit}
                className="bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-xl"
              >
                {authorizingCredit ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
                ✓ Autorizar Despacho al Crédito
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE VENTA COMPLETADA E IMPRESIÓN DE DTE */}
      <Dialog open={completedSaleData !== null} onOpenChange={(open) => !open && setCompletedSaleData(null)}>
        {completedSaleData && (
          <DialogContent className="rounded-2xl max-w-lg p-6 bg-card border shadow-2xl">
            <DialogHeader className="text-center">
              <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center mx-auto mb-2">
                <CheckCircle2 size={36} />
              </div>
              <DialogTitle className="text-xl font-black text-emerald-500 text-center">¡Venta Registrada Exitosamente!</DialogTitle>
              <DialogDescription className="text-xs text-center">
                DTE Emitido: <strong className="font-mono text-slate-800 dark:text-white">{completedSaleData.correlative}</strong>
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 my-2">
              {(completedSaleData.paymentMethod === 'Credito' || (completedSaleData.creditAmount || 0) > 0) && (
                <div className="p-3.5 rounded-xl bg-amber-500/20 border-2 border-amber-500 text-amber-900 dark:text-amber-200 space-y-1">
                  <div className="text-xs font-black uppercase tracking-wide flex items-center justify-between">
                    <span>⚠️ VENTA AL CRÉDITO — AVISO CAJERO</span>
                    <Badge className="bg-amber-600 text-white border-0 text-[9px] font-black">
                      {completedSaleData.creditDays || 30} DÍAS
                    </Badge>
                  </div>
                  <p className="text-[11px] font-medium leading-snug">
                    <strong>NO COBRAR EN EFECTIVO</strong> (${(completedSaleData.creditAmount || completedSaleData.total).toFixed(2)} registrado en CXC). Imprima el comprobante y <strong>solicite FIRMA Y SELLO del cliente</strong> para archivo de caja.
                  </p>
                </div>
              )}

              <div className="bg-slate-900 text-white p-4 rounded-xl space-y-2 text-xs">
                <div className="flex justify-between">
                  <span>Fecha de Emisión:</span>
                  <span className="font-mono font-bold text-slate-200">
                    {completedSaleData.fecEmi
                      ? `${completedSaleData.fecEmi}${completedSaleData.horEmi ? ` · ${completedSaleData.horEmi}` : ''}`
                      : new Date().toLocaleString('es-SV', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <div className="flex justify-between"><span>Cliente:</span><span className="font-bold">{completedSaleData.customerName}</span></div>
                <div className="flex justify-between"><span>Tipo Doc:</span><span className="font-bold uppercase text-amber-400">{completedSaleData.docType}</span></div>
                <div className="flex justify-between"><span>Condición / Pago:</span><span className="font-bold text-indigo-300">{completedSaleData.paymentMethod || 'Efectivo'}</span></div>
                <div className="flex justify-between"><span>Monto Total:</span><span className="font-black text-blue-400 text-sm">${completedSaleData.total.toFixed(2)}</span></div>
                {completedSaleData.paymentMethod === 'Credito' || (completedSaleData.creditAmount || 0) > 0 ? (
                  <div className="flex justify-between border-t border-white/10 pt-2 text-amber-400 font-bold">
                    <span>Saldo a Crédito (CXC):</span>
                    <span className="font-black text-base">${(completedSaleData.creditAmount || completedSaleData.total).toFixed(2)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between"><span>Efectivo Recibido:</span><span className="font-bold">${completedSaleData.cashReceived.toFixed(2)}</span></div>
                    <div className="flex justify-between border-t border-white/10 pt-2 text-emerald-400 font-bold">
                      <span>Vuelto a Entregar:</span>
                      <span className="font-black text-base">${completedSaleData.change.toFixed(2)}</span>
                    </div>
                  </>
                )}
              </div>

              {completedSaleData.dteEstado && (
                <div
                  className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                    completedSaleData.dteEstado === 'PROCESADO'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <div className="flex items-center justify-between font-black uppercase text-[10px]">
                    <span>Hacienda SV (Sandbox)</span>
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-black ${
                        completedSaleData.dteEstado === 'PROCESADO'
                          ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                          : 'border-amber-500/40 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {completedSaleData.dteEstado}
                    </Badge>
                  </div>
                  {completedSaleData.selloRecibido && (
                    <div className="font-mono text-[10px] break-all">
                      <span className="font-bold opacity-75">Sello:</span> {completedSaleData.selloRecibido}
                    </div>
                  )}
                  {completedSaleData.codigoGeneracion && (
                    <div className="font-mono text-[10px] break-all opacity-80">
                      <span className="font-bold">UUID:</span> {completedSaleData.codigoGeneracion}
                    </div>
                  )}
                  {completedSaleData.dteEstado !== 'PROCESADO' && (
                    <div className="pt-1.5 space-y-2 border-t border-rose-500/20 mt-1.5">
                      {completedSaleData.dteObservaciones && completedSaleData.dteObservaciones.length > 0 && (
                        <ul className="text-[10.5px] space-y-0.5 list-disc pl-4">
                          {completedSaleData.dteObservaciones.map((obs, idx) => (
                            <li key={idx}>{obs}</li>
                          ))}
                        </ul>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const matchedCust =
                            selectedCustomer ||
                            customers.find(
                              (c: any) =>
                                String(c.name || '').trim().toLowerCase() ===
                                String(completedSaleData.customerName || '').trim().toLowerCase()
                            ) ||
                            null;
                          if (matchedCust) setSelectedCustomer(matchedCust);
                          setQuickCustomerMode(matchedCust?.id ? 'edit' : 'new');
                          setCompletedSaleData(null);
                          setIsQuickCustomerModalOpen(true);
                        }}
                        className="w-full h-8 rounded-xl text-[11px] font-black border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      >
                        Corregir datos del cliente en 1 clic
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <DialogFooter className="flex flex-col sm:flex-col sm:space-x-0 gap-2.5 w-full pt-2">
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-muted/50 border border-border text-xs">
                <span className="font-bold text-muted-foreground">Copias de ticket:</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTicketPrintCopies(n)}
                      className={`h-6 px-2.5 rounded-lg text-[11px] font-black transition-all ${
                        ticketPrintCopies === n
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-background text-muted-foreground border border-border hover:text-foreground'
                      }`}
                    >
                      {n}x
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                <Button
                  onClick={async () => {
                    const branding = await loadPrintBranding('billing');
                    const html = buildInvoiceDocumentHtml({
                      branding,
                      paperSize: '80mm',
                      copies: ticketPrintCopies,
                      correlative: completedSaleData.correlative,
                      docType: completedSaleData.docType,
                      customerName: completedSaleData.customerName,
                      customerNit: completedSaleData.customerNit,
                      customerNrc: completedSaleData.customerNrc,
                      customerGiro: completedSaleData.customerGiro,
                      customerAddress: completedSaleData.customerAddress,
                      customerPhone: completedSaleData.customerPhone,
                      customerEmail: completedSaleData.customerEmail,
                      codigoGeneracion: completedSaleData.codigoGeneracion || undefined,
                      numeroControl: completedSaleData.numeroControl || undefined,
                      selloRecibido: completedSaleData.selloRecibido || undefined,
                      fecEmi: completedSaleData.fecEmi || undefined,
                      horEmi: completedSaleData.horEmi || undefined,
                      ambiente: completedSaleData.ambiente || '00',
                      isContingency: Boolean(completedSaleData.isContingency),
                      contingencyReason: completedSaleData.contingencyReason || undefined,
                      sellerName: appUsersList.find((u) => u.email === selectedSellerEmail)?.full_name || selectedSellerEmail,
                      paymentMethod: completedSaleData.paymentMethod || paymentMethod,
                      creditDays: completedSaleData.creditDays,
                      creditAmount: completedSaleData.creditAmount,
                      creditAuthorizedBy: completedSaleData.creditAuthorizedBy,
                      creditAuthReason: completedSaleData.creditAuthReason,
                      items: completedSaleData.items,
                      total: completedSaleData.total,
                      ivaRetention1,
                      cashReceived: completedSaleData.cashReceived,
                      change: completedSaleData.change
                    } as any);
                    printHtmlDocument(html, `Ticket ${completedSaleData.correlative}`);
                  }}
                  className="w-full bg-blue-600 hover:bg-blue-700 font-bold text-xs h-11 rounded-xl text-white"
                >
                  <Printer size={15} className="mr-1.5" /> TICKET ({ticketPrintCopies}x · 80mm)
                </Button>
                <Button
                  variant="outline"
                  onClick={async () => {
                    const branding = await loadPrintBranding('billing');
                    const html = buildInvoiceDocumentHtml({
                      branding,
                      paperSize: 'letter',
                      correlative: completedSaleData.correlative,
                      docType: completedSaleData.docType,
                      customerName: completedSaleData.customerName,
                      customerNit: completedSaleData.customerNit,
                      customerNrc: completedSaleData.customerNrc,
                      customerGiro: completedSaleData.customerGiro,
                      customerAddress: completedSaleData.customerAddress,
                      customerPhone: completedSaleData.customerPhone,
                      customerEmail: completedSaleData.customerEmail,
                      codigoGeneracion: completedSaleData.codigoGeneracion || undefined,
                      numeroControl: completedSaleData.numeroControl || undefined,
                      selloRecibido: completedSaleData.selloRecibido || undefined,
                      fecEmi: completedSaleData.fecEmi || undefined,
                      horEmi: completedSaleData.horEmi || undefined,
                      ambiente: completedSaleData.ambiente || '00',
                      isContingency: Boolean(completedSaleData.isContingency),
                      contingencyReason: completedSaleData.contingencyReason || undefined,
                      sellerName: appUsersList.find((u) => u.email === selectedSellerEmail)?.full_name || selectedSellerEmail,
                      paymentMethod: completedSaleData.paymentMethod || paymentMethod,
                      creditDays: completedSaleData.creditDays,
                      creditAmount: completedSaleData.creditAmount,
                      creditAuthorizedBy: completedSaleData.creditAuthorizedBy,
                      creditAuthReason: completedSaleData.creditAuthReason,
                      items: completedSaleData.items,
                      total: completedSaleData.total,
                      ivaRetention1,
                      cashReceived: completedSaleData.cashReceived,
                      change: completedSaleData.change
                    });
                    printHtmlDocument(html, `Factura ${completedSaleData.correlative}`);
                  }}
                  className="w-full font-bold text-xs h-11 rounded-xl"
                >
                  <FileText size={15} className="mr-1.5" /> HOJA CARTA / PDF
                </Button>
              </div>

              <Button
                onClick={() => {
                  const snapshot = completedSaleData;
                  setCompletedSaleData(null);
                  setEmailSimSaleData({
                    correlative: snapshot.correlative,
                    docType: snapshot.docType,
                    customerName: snapshot.customerName,
                    customerEmail: sanitizeVisibleEmail(snapshot.customerEmail) || '',
                    customerNit: snapshot.customerNit,
                    customerNrc: snapshot.customerNrc,
                    customerGiro: snapshot.customerGiro,
                    customerAddress: snapshot.customerAddress,
                    customerPhone: snapshot.customerPhone,
                    codigoGeneracion: snapshot.codigoGeneracion,
                    numeroControl: snapshot.numeroControl,
                    selloRecibido: snapshot.selloRecibido,
                    fecEmi: snapshot.fecEmi,
                    horEmi: snapshot.horEmi,
                    ambiente: snapshot.ambiente || '00',
                    dteJson: snapshot.dteJson,
                    total: snapshot.total,
                    paymentMethod: snapshot.paymentMethod || paymentMethod,
                    timestamp: new Date().toISOString(),
                    items: snapshot.items.map((i: any) => ({
                      sku: i.sku || 'ITEM',
                      name: i.name,
                      quantity: Number(i.quantity) || 1,
                      price: Number(i.price) || 0
                    }))
                  });
                  setIsEmailSimOpen(true);
                }}
                className="w-full bg-indigo-600 hover:bg-indigo-700 font-bold text-xs h-11 rounded-xl text-white"
              >
                <Mail size={16} className="mr-1.5" /> ENVIAR DTE POR CORREO (PDF + JSON)
              </Button>

              <Button
                variant="outline"
                onClick={() => setCompletedSaleData(null)}
                className="w-full font-bold text-xs h-10 rounded-xl border-slate-700"
              >
                ⚡ NUEVA VENTA
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* DIALOG EJECUTIVO DE PAGOS Y ABONOS (MULTI-FACTURA POR CLIENTE) */}
      <Dialog open={selectedSaleForAbono !== null} onOpenChange={(open) => !open && setSelectedSaleForAbono(null)}>
        {selectedSaleForAbono && (() => {
          const allPendingCreditSales = (salesAll || []).filter(s => {
            if (s.status !== 'PENDIENTE') return false;
            const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            return pm.includes('credito') || (pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0);
          });
          const uniqueCreditCustomers = Array.from(
            new Set(allPendingCreditSales.map(s => s.customer || 'Cliente'))
          ).sort();
          const activeCustomerName = abonoCustomerFilter || selectedSaleForAbono.customer || '';

          const customerInvoices = allPendingCreditSales
            .filter(s => (s.customer || '') === activeCustomerName)
            .map(s => {
              const pm = String(s.paymentMethod || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
              const principal = pm === 'mixto' && Number(s.paymentDetails?.credit || 0) > 0 ? Number(s.paymentDetails.credit) : Number(s.total || 0);
              const paid = (journalPayments || [])
                .filter(j => {
                  const d = String(j.description || '');
                  return !d.toUpperCase().includes('CIERRE DIARIO DE CAJA') && d.includes(`[${s.correlative}]`);
                })
                .reduce((sum, j) => sum + (parseFloat(j.amount) || 0), 0);
              const balance = Math.max(0, Number((principal - paid).toFixed(2)));
              const daysOld = s.timestamp
                ? Math.max(0, Math.floor((Date.now() - new Date(s.timestamp).getTime()) / 86400000))
                : 0;
              return { ...s, paid, balance, daysOld };
            })
            .sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

          const totalCustomerDebt = customerInvoices.reduce((acc, inv) => acc + inv.balance, 0);
          const totalToApply = customerInvoices.reduce(
            (acc, inv) => acc + Math.max(0, parseFloat(abonoAllocations[inv.id] || '0') || 0),
            0
          );
          const remainingAfterPayment = Math.max(0, Number((totalCustomerDebt - totalToApply).toFixed(2)));
          const selectedCount = customerInvoices.filter(inv => (parseFloat(abonoAllocations[inv.id] || '0') || 0) > 0).length;

          const handleDistributeFifo = (globalVal: string) => {
            setAbonoAmount(globalVal);
            let remaining = Math.max(0, parseFloat(globalVal) || 0);
            const nextAlloc: Record<string, string> = {};
            for (const inv of customerInvoices) {
              if (remaining <= 0.005) {
                nextAlloc[inv.id] = '';
              } else {
                const apply = Math.min(inv.balance, remaining);
                nextAlloc[inv.id] = apply.toFixed(2);
                remaining = Number((remaining - apply).toFixed(2));
              }
            }
            setAbonoAllocations(nextAlloc);
          };

          const handlePayAllCustomerInvoices = () => {
            const nextAlloc: Record<string, string> = {};
            customerInvoices.forEach(inv => {
              nextAlloc[inv.id] = inv.balance.toFixed(2);
            });
            setAbonoAllocations(nextAlloc);
            setAbonoAmount(totalCustomerDebt.toFixed(2));
          };

          return (
            <DialogContent className="rounded-2xl max-w-3xl max-h-[92vh] overflow-y-auto p-6 bg-card border shadow-2xl border-border">
              <DialogHeader className="pb-3 border-b border-border">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <DialogTitle className="text-lg font-black flex items-center gap-2 text-foreground">
                      <Coins size={20} className="text-indigo-500" /> Módulo de Pagos y Abonos a Cartera
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                      Seleccione las facturas pendientes del cliente y defina el abono a aplicar en cada documento.
                    </DialogDescription>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs font-black bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/30 px-3 py-1">
                    {customerInvoices.length} {customerInvoices.length === 1 ? 'Factura Pendiente' : 'Facturas Pendientes'}
                  </Badge>
                </div>
              </DialogHeader>

              <div className="space-y-4 py-2">
                {/* Selector de Cliente + Tarjetas Resumen */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-5 space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">Cliente con Saldo Pendiente</Label>
                    <Select
                      value={activeCustomerName}
                      onValueChange={(val) => {
                        setAbonoCustomerFilter(val);
                        setAbonoAllocations({});
                        setAbonoAmount('');
                      }}
                    >
                      <SelectTrigger className="h-10 rounded-xl font-bold text-xs">
                        <SelectValue placeholder="Seleccionar cliente..." />
                      </SelectTrigger>
                      <SelectContent>
                        {uniqueCreditCustomers.map(cName => (
                          <SelectItem key={cName} value={cName} className="text-xs font-semibold">
                            {cName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="md:col-span-7 grid grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25">
                      <span className="text-[9px] font-black uppercase text-rose-500 block">Deuda Total</span>
                      <span className="text-sm font-mono font-black text-rose-600 dark:text-rose-400">${totalCustomerDebt.toFixed(2)}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                      <span className="text-[9px] font-black uppercase text-emerald-600 dark:text-emerald-400 block">A Aplicar ({selectedCount})</span>
                      <span className="text-sm font-mono font-black text-emerald-600 dark:text-emerald-400">${totalToApply.toFixed(2)}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-muted/40 border border-border">
                      <span className="text-[9px] font-black uppercase text-muted-foreground block">Nuevo Saldo</span>
                      <span className="text-sm font-mono font-black text-foreground">${remainingAfterPayment.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                {/* Barra de distribución rápida FIFO */}
                <div className="p-3 rounded-xl bg-indigo-500/5 border border-indigo-500/20 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <Label className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-300 shrink-0">
                      Monto Global ($):
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Distribuir automático..."
                      value={abonoAmount}
                      onChange={e => handleDistributeFifo(e.target.value)}
                      className="h-9 max-w-[170px] font-mono font-black text-sm text-emerald-600 dark:text-emerald-400 rounded-lg bg-background"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handlePayAllCustomerInvoices}
                      className="h-8 text-[11px] font-bold rounded-lg border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                    >
                      Liquidar Todo (${totalCustomerDebt.toFixed(2)})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => { setAbonoAllocations({}); setAbonoAmount(''); }}
                      className="h-8 text-[11px] font-bold text-muted-foreground rounded-lg"
                    >
                      Limpiar
                    </Button>
                  </div>
                </div>

                {/* Tabla explícita de Facturas Pendientes del Cliente */}
                <div className="border border-border rounded-xl overflow-hidden">
                  <div className="max-h-60 overflow-y-auto">
                    <Table>
                      <TableHeader className="bg-muted/50 sticky top-0 z-10">
                        <TableRow>
                          <TableHead className="w-10 text-center py-2.5">Sel.</TableHead>
                          <TableHead className="text-[10px] font-black uppercase py-2.5">Documento</TableHead>
                          <TableHead className="text-[10px] font-black uppercase py-2.5">Fecha / Antig.</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase py-2.5">Original</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase py-2.5">Abonado</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase py-2.5">Saldo Pend.</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase py-2.5 w-36">Monto a Abonar</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {customerInvoices.map(inv => {
                          const currentVal = abonoAllocations[inv.id] ?? '';
                          const isChecked = (parseFloat(currentVal) || 0) > 0;
                          const isOrigin = inv.id === selectedSaleForAbono.id;
                          return (
                            <TableRow
                              key={inv.id}
                              className={`${isChecked ? 'bg-emerald-500/5' : isOrigin ? 'bg-indigo-500/5' : ''} border-b border-border/60`}
                            >
                              <TableCell className="text-center py-2">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    setAbonoAllocations(prev => ({
                                      ...prev,
                                      [inv.id]: e.target.checked ? inv.balance.toFixed(2) : ''
                                    }));
                                  }}
                                  className="h-4 w-4 accent-indigo-600 rounded cursor-pointer"
                                />
                              </TableCell>
                              <TableCell className="py-2">
                                <span className="font-mono font-black text-xs text-foreground block">{inv.correlative}</span>
                                {isOrigin && (
                                  <span className="text-[9px] font-bold text-indigo-500 uppercase">Seleccionada</span>
                                )}
                              </TableCell>
                              <TableCell className="py-2 text-xs text-muted-foreground">
                                <div>{inv.timestamp ? new Date(inv.timestamp).toLocaleDateString() : '-'}</div>
                                <span className={`text-[10px] font-bold ${inv.daysOld > 30 ? 'text-rose-500' : 'text-amber-600 dark:text-amber-400'}`}>
                                  {inv.daysOld} día(s)
                                </span>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs py-2">${inv.total.toFixed(2)}</TableCell>
                              <TableCell className="text-right font-mono text-xs text-emerald-600 dark:text-emerald-400 py-2">
                                ${inv.paid.toFixed(2)}
                              </TableCell>
                              <TableCell className="text-right font-mono font-black text-xs text-rose-600 dark:text-rose-400 py-2">
                                ${inv.balance.toFixed(2)}
                              </TableCell>
                              <TableCell className="text-right py-2">
                                <div className="flex items-center justify-end gap-1">
                                  <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    max={inv.balance}
                                    placeholder="0.00"
                                    value={currentVal}
                                    onFocus={e => e.target.select()}
                                    onChange={e =>
                                      setAbonoAllocations(prev => ({
                                        ...prev,
                                        [inv.id]: e.target.value
                                      }))
                                    }
                                    className="h-8 w-24 text-right font-mono font-black text-xs text-emerald-600 dark:text-emerald-400 rounded-lg"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    title="Liquidar esta factura"
                                    onClick={() =>
                                      setAbonoAllocations(prev => ({
                                        ...prev,
                                        [inv.id]: inv.balance.toFixed(2)
                                      }))
                                    }
                                    className="h-8 px-1.5 text-[10px] font-black text-indigo-600 hover:bg-indigo-500/10 rounded-lg"
                                  >
                                    100%
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {/* Método de Pago + Detalles (Banco / Últimos 4 dígitos) + Notas */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-4 space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">Método de Pago</Label>
                    <Select value={abonoPaymentMethod} onValueChange={setAbonoPaymentMethod}>
                      <SelectTrigger className="h-10 bg-background rounded-xl text-xs font-bold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Efectivo">Efectivo</SelectItem>
                        <SelectItem value="Tarjeta">Tarjeta de Crédito / Débito</SelectItem>
                        <SelectItem value="Transferencia">Transferencia Bancaria</SelectItem>
                        <SelectItem value="Cheque">Cheque</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {abonoPaymentMethod === 'Transferencia' && (
                    <div className="sm:col-span-4 space-y-1">
                      <Label className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">Banco Designado</Label>
                      <Select value={abonoBankId} onValueChange={setAbonoBankId}>
                        <SelectTrigger className="h-10 bg-background rounded-xl text-xs font-bold border-indigo-500/40">
                          <SelectValue placeholder="Elegir banco..." />
                        </SelectTrigger>
                        <SelectContent>
                          {bankAccounts.map(b => (
                            <SelectItem key={b.id} value={b.id} className="text-xs">
                              {b.bank_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {abonoPaymentMethod === 'Tarjeta' && (
                    <div className="sm:col-span-4 space-y-1">
                      <Label className="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400">Últimos 4 Dígitos *</Label>
                      <Input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        placeholder="1234"
                        value={abonoCardLast4}
                        onChange={e => setAbonoCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        className="h-10 font-mono font-black tracking-widest rounded-xl border-blue-500/40"
                      />
                    </div>
                  )}

                  <div className={`${abonoPaymentMethod === 'Transferencia' || abonoPaymentMethod === 'Tarjeta' ? 'sm:col-span-4' : 'sm:col-span-8'} space-y-1`}>
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">Referencia / Observación</Label>
                    <Input
                      placeholder="N° recibo, transferencia, cheque o notas..."
                      value={abonoNotes}
                      onChange={e => setAbonoNotes(e.target.value)}
                      className="h-10 bg-background rounded-xl text-xs"
                    />
                  </div>
                </div>
              </div>

              <DialogFooter className="pt-3 border-t border-border">
                <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                  <div className="text-xs text-muted-foreground">
                    Aplicando <strong className="font-mono text-emerald-600 dark:text-emerald-400">${totalToApply.toFixed(2)}</strong> a{' '}
                    <strong>{selectedCount}</strong> factura(s)
                  </div>
                  <div className="flex gap-2.5">
                    <Button
                      variant="outline"
                      className="h-10 px-5 rounded-xl text-xs font-bold"
                      onClick={() => setSelectedSaleForAbono(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      className="h-10 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs shadow-lg shadow-indigo-500/20"
                      onClick={handleRegisterAbono}
                      disabled={isRegisteringAbono || totalToApply <= 0}
                    >
                      {isRegisteringAbono ? <Loader2 className="animate-spin mr-1.5" size={14} /> : <CheckCircle2 size={14} className="mr-1.5" />}
                      Aplicar Pago (${totalToApply.toFixed(2)})
                    </Button>
                  </div>
                </div>
              </DialogFooter>
            </DialogContent>
          );
        })()}
      </Dialog>

      {/* Diálogo de Importar Cotización / Pre-Factura */}
      <Dialog open={showQuotationsDialog} onOpenChange={setShowQuotationsDialog}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-2xl bg-white dark:bg-zinc-950 border-slate-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-6 overflow-hidden">
          <DialogHeader className="min-w-0">
            <DialogTitle className="text-lg font-bold text-slate-800 dark:text-slate-200 font-headline flex items-center gap-2">
              <FileText size={20} className="text-indigo-500 shrink-0" />
              <span className="truncate">Pre-Facturas y Cotizaciones Pendientes ({quotationsList.length})</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              Selecciona una pre-factura creada desde Cotización para cargarla a caja y emitir la factura. El inventario solo se descuenta al cobrar.
            </DialogDescription>
          </DialogHeader>

          <div className="relative mt-2 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <Input
              placeholder="Buscar por cliente o código PRE-..."
              value={quoteSearchTerm}
              onChange={(e) => setQuoteSearchTerm(e.target.value)}
              className="pl-9 h-9 text-xs rounded-xl w-full"
            />
          </div>

          <div className="h-[340px] mt-3 overflow-y-auto overflow-x-hidden pr-1 min-w-0">
            {loadingQuotes ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-2 py-12">
                <Loader2 className="animate-spin" />
                <p className="text-xs font-bold">Cargando pre-facturas...</p>
              </div>
            ) : quotationsList.filter(q =>
                !quoteSearchTerm.trim() ||
                (q.customer_name || '').toLowerCase().includes(quoteSearchTerm.toLowerCase()) ||
                (q.quote_number || '').toLowerCase().includes(quoteSearchTerm.toLowerCase())
              ).length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-2 py-12">
                <FileText size={32} className="opacity-50" />
                <p className="text-xs font-bold">No hay pre-facturas / cotizaciones pendientes</p>
                <p className="text-[11px] text-slate-500">Crea una desde la pestaña &quot;Cotización&quot; para enviarla a caja.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {quotationsList
                  .filter(q =>
                    !quoteSearchTerm.trim() ||
                    (q.customer_name || '').toLowerCase().includes(quoteSearchTerm.toLowerCase()) ||
                    (q.quote_number || '').toLowerCase().includes(quoteSearchTerm.toLowerCase())
                  )
                  .map(q => {
                    const itemsArr = Array.isArray(q.items) ? q.items : [];
                    const missingInStore = getQuoteMissingInActiveWarehouse(q);
                    const isRequestingMissing = requestingQuoteTransferId === q.id;
                    return (
                      <div
                        key={q.id}
                        className="flex flex-col gap-3 p-4 bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl hover:border-indigo-400 dark:hover:border-indigo-600 transition-colors w-full min-w-0 overflow-hidden"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                              {q.quote_number}
                            </span>
                            {Number(q.version_num || 1) > 1 && (
                              <Badge variant="outline" className="text-[9.5px] font-mono font-black">
                                v{q.version_num}
                              </Badge>
                            )}
                            <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 break-words">
                              {q.customer_name || 'Cliente Consumidor Final'}
                            </h4>
                            {q.sellerName && (
                              <Badge variant="outline" className="text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/30 gap-1">
                                <UserCheck size={10} /> {q.sellerName}
                              </Badge>
                            )}
                            {(q.is_factory_quote || Number(q.descuento_total_pct || 0) > 0) && (
                              <Badge variant="outline" className="text-[9.5px] font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30">
                                {q.is_factory_quote ? 'Fábrica' : 'Promo'} -{Number(q.descuento_total_pct || 12)}%
                              </Badge>
                            )}
                            {q.fecha_vigencia && new Date(q.fecha_vigencia).getTime() < Date.now() && (
                              <Badge className="text-[9.5px] font-black bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/40">
                                VENCIDA ({String(q.fecha_vigencia).slice(0, 10)})
                              </Badge>
                            )}
                            {q.override_approved_by && (
                              <Badge variant="outline" className="text-[9.5px] font-bold gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                                <ShieldCheck size={10} /> PIN: {q.override_approved_by}
                              </Badge>
                            )}
                            {q.paymentMethod && (
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-black uppercase ${
                                  q.paymentMethod === 'Credito'
                                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40'
                                    : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {q.paymentMethod === 'Credito' ? `⚠️ CRÉDITO (${q.creditDays || 30}d)` : q.paymentMethod}
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 break-words">
                            {itemsArr.length} {itemsArr.length === 1 ? 'producto' : 'productos'}
                            {itemsArr.length > 0 ? `: ${itemsArr.slice(0, 2).map((i: any) => `${i.quantity}x ${i.name}`).join(', ')}${itemsArr.length > 2 ? '...' : ''}` : ''}
                          </p>
                          <p className="text-[10px] text-slate-400">{new Date(q.created_at).toLocaleString()}</p>

                          {missingInStore.length > 0 && activeWarehouse && (
                            <div className="mt-1.5 p-2 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[10.5px] text-amber-800 dark:text-amber-200 flex flex-col gap-1">
                              <span className="font-black">
                                ⚠️ Falta en {activeWarehouse.name} ({missingInStore.length} prod.):
                              </span>
                              <span className="line-clamp-2 break-words">
                                {missingInStore
                                  .map(
                                    (m) =>
                                      `${m.missingQty}x ${m.name}${m.bestOriginWhName ? ` (Disp. en ${m.bestOriginWhName}: ${m.bestOriginQty})` : ' (Sin stock en otra bodega)'}`
                                  )
                                  .join(' · ')}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/80 dark:border-zinc-800">
                          <div className="flex items-center gap-2">
                            <p className="text-base font-mono font-black text-indigo-600 dark:text-indigo-400">${Number(q.total || 0).toFixed(2)}</p>
                            <Badge variant="outline" className="text-[9px] uppercase bg-amber-500/10 text-amber-600 border-amber-500/20">
                              Pre-Factura
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {missingInStore.length > 0 && activeWarehouse && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isRequestingMissing}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleRequestQuoteMissingToWarehouse(q);
                                }}
                                className="h-8 px-2.5 text-xs font-black rounded-xl gap-1.5 border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-200 hover:bg-amber-500/25"
                                title={`Solicitar faltantes hacia ${activeWarehouse.name}`}
                              >
                                {isRequestingMissing ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : (
                                  <ArrowLeftRight size={12} />
                                )}
                                Pedir a Bodega
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={async (e) => {
                                e.stopPropagation();
                                try {
                                  const branding = await loadPrintBranding('quotations');
                                  const qTotal = Number(q.total || 0);
                                  const qSub = Number(q.subtotal ?? (qTotal / 1.13));
                                  const qIva = Number(q.iva ?? (qTotal - qSub));
                                  const html = buildQuotationDocumentHtml({
                                    branding,
                                    quoteNumber: q.quote_number || `PRE-${String(q.id).slice(0, 6).toUpperCase()}`,
                                    customerName: q.customer_name || 'Cliente Consumidor Final',
                                    sellerName: q.sellerName || undefined,
                                    paymentMethod: q.paymentMethod || 'Efectivo',
                                    creditDays: q.creditDays,
                                    taxMode: 'con-iva',
                                    subtotal: qSub,
                                    iva: qIva,
                                    total: qTotal,
                                    items: itemsArr.map((it: any) => ({
                                      sku: it.sku || '',
                                      name: it.name || 'Producto',
                                      quantity: Number(it.quantity || 1),
                                      price: Number(it.price || 0),
                                    })),
                                  });
                                  printHtmlDocument(html, `Pre-Factura ${q.quote_number || ''}`);
                                } catch (err: any) {
                                  toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message });
                                }
                              }}
                              className="h-8 px-2.5 text-xs font-bold rounded-xl gap-1.5"
                              title="Imprimir pre-factura"
                            >
                              <Printer size={13} /> Imprimir
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => loadQuotationToCart(q)}
                              className="h-8 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl gap-1.5"
                            >
                              <ShoppingCart size={13} /> Cargar a Caja
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={(e) => deleteQuotationFromModal(q, e)}
                              className="h-8 w-8 text-slate-400 hover:text-rose-500 rounded-xl"
                              title="Eliminar pre-factura"
                            >
                              <Trash2 size={14} />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* DIÁLOGO: FACTURAS EN ESPERA Y BORRADORES PENDIENTES */}
      <Dialog open={showPendingDraftsDialog} onOpenChange={setShowPendingDraftsDialog}>
        <DialogContent className="max-w-xl rounded-2xl bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-6">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-slate-800 dark:text-white">
              <Clock className="text-amber-500" size={18} />
              Facturas en Espera y Borradores Pendientes
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              Selecciona cualquier factura pausada o borrador guardado para reanudar la venta en el carrito.
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="max-h-80 my-2 pr-2">
            {loadingQuotes ? (
              <div className="flex flex-col items-center justify-center p-8 text-slate-400 gap-2">
                <Loader2 className="animate-spin text-amber-500" size={20} />
                <span className="text-xs font-bold">Cargando borradores...</span>
              </div>
            ) : pendingDraftsList.length === 0 ? (
              <div className="text-center py-12 text-xs text-slate-400 italic border border-dashed rounded-xl border-slate-200 dark:border-zinc-800">
                No hay facturas en espera guardadas actualmente.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingDraftsList.map((draft) => (
                  <div key={draft.id || draft.quote_number} className="p-3.5 bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl flex items-center justify-between gap-3 hover:border-amber-500/50 transition-all">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded border border-amber-500/20">
                          {draft.quote_number || '#BORR-001'}
                        </span>
                        <span className="text-xs font-bold text-slate-800 dark:text-white">
                          {draft.customer_name || 'Consumidor Final'}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400">
                        {draft.items?.length || 0} productos • Total: <strong className="text-emerald-600 dark:text-emerald-400 font-mono">${(Number(draft.total) || 0).toFixed(2)}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => loadDraftToCart(draft)}
                        className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl flex items-center gap-1.5 shadow-sm"
                      >
                        <ShoppingCart size={13} /> Cargar en Carrito
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => deleteDraft(draft)}
                        className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-xl"
                        title="Eliminar borrador"
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Modal de Conteo Rutinario en POS (reutiliza DailyPhysicalCountPanel / physical-count.ts) */}
      <Dialog open={isRoutineCountOpen} onOpenChange={setIsRoutineCountOpen}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl p-4 sm:p-6">
          <DialogHeader className="pb-2 border-b border-border">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <ClipboardCheck size={18} className="text-emerald-600" /> Conteo Rutinario de Revisión — POS / Sala de Ventas
            </DialogTitle>
            <DialogDescription className="text-xs">
              Conectado directamente al historial oficial de Toma Física de Logística. Los cajeros realizan conteo de revisión (sin alterar inventario salvo autorización con PIN).
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            <DailyPhysicalCountPanel
              warehouses={warehouses}
              restrictedWarehouseId={!isUserAdmin && assignedWarehouseId ? assignedWarehouseId : activeWarehouse?.id || null}
              defaultWarehouseName={activeWarehouse?.name}
              categories={routineCountCategories}
              isBlindCountMode={!isUserAdmin}
              userEmail={user?.email}
              onStockAdjusted={() => {
                loadBillingData();
              }}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal para Enviar / Reenviar Nota de Crédito o Débito por Correo (PDF + JSON DTE) */}
      <Dialog open={Boolean(emailingAdjustmentNote)} onOpenChange={(o) => { if (!o) setEmailingAdjustmentNote(null); }}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Mail size={16} className="text-emerald-600" />
              {emailingAdjustmentNote?.emailSent ? 'Reenviar' : 'Enviar'} {emailingAdjustmentNote?.noteType === 'DEBITO' ? 'Nota de Débito' : 'Nota de Crédito'} por Correo
            </DialogTitle>
            <DialogDescription className="text-xs">
              Folio: <strong className="font-mono text-foreground">{emailingAdjustmentNote?.docCode}</strong> · Cliente: <strong className="text-foreground">{emailingAdjustmentNote?.customer_name}</strong> · Total: <strong className="font-mono text-foreground">${Number(emailingAdjustmentNote?.total || 0).toFixed(2)}</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Correo destinatario *</Label>
              <Input
                type="email"
                value={adjustmentEmailTo}
                onChange={(e) => setAdjustmentEmailTo(e.target.value)}
                placeholder="cliente@empresa.com"
                className="h-9 text-xs rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Mensaje adicional (opcional)</Label>
              <Textarea
                rows={2}
                value={adjustmentEmailCustomNote}
                onChange={(e) => setAdjustmentEmailCustomNote(e.target.value)}
                placeholder="Adjuntamos representación gráfica PDF y archivo JSON DTE..."
                className="text-xs rounded-xl"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="rounded-xl text-xs" onClick={() => setEmailingAdjustmentNote(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={sendingAdjustmentEmail}
              onClick={handleConfirmSendAdjustmentEmail}
              className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              {sendingAdjustmentEmail ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              Enviar PDF + JSON
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal para Anular / Invalidar Nota de Crédito o Débito */}
      <Dialog open={Boolean(annullingAdjustmentNote)} onOpenChange={(o) => { if (!o) setAnnullingAdjustmentNote(null); }}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <Ban size={16} /> Anular {annullingAdjustmentNote?.noteType === 'DEBITO' ? 'Nota de Débito' : 'Nota de Crédito'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Folio: <strong className="font-mono text-foreground">{annullingAdjustmentNote?.docCode}</strong> · Ref: <strong className="font-mono">{annullingAdjustmentNote?.ref_doc}</strong> · Total: <strong className="font-mono">${Number(annullingAdjustmentNote?.total || 0).toFixed(2)}</strong>. Se revertirá el inventario/Kárdex y el ajuste CXC.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Motivo de anulación *</Label>
              <Textarea
                rows={3}
                value={annulAdjustmentReason}
                onChange={(e) => setAnnulAdjustmentReason(e.target.value)}
                placeholder="Describe por qué se invalida esta nota..."
                className="text-xs rounded-xl"
              />
            </div>
            {!isUserAdmin && (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">PIN de Encargado / Admin *</Label>
                <Input
                  type="password"
                  value={annulAdjustmentPin}
                  onChange={(e) => setAnnulAdjustmentPin(e.target.value)}
                  placeholder="Ingresa el PIN de autorización"
                  className="h-9 text-xs rounded-xl font-mono"
                />
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="rounded-xl text-xs" onClick={() => setAnnullingAdjustmentNote(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={annullingAdjustmentLoading}
              onClick={handleConfirmAnnulAdjustment}
              className="rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white gap-1.5"
            >
              {annullingAdjustmentLoading ? <Loader2 size={13} className="animate-spin" /> : <Ban size={13} />}
              Confirmar Anulación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Simulación y Despacho de Correo Electrónico DTE */}
      <DteEmailSimulationModal
        open={isEmailSimOpen}
        onOpenChange={setIsEmailSimOpen}
        saleData={emailSimSaleData}
      />

      {/* Modal en Vivo de Sincronización Caja ↔ Motociclistas / Motoristas */}
      {isTabVisible('rutas_moto') && (
        <CashierMotoSyncModal
          open={isMotoSyncOpen}
          onOpenChange={setIsMotoSyncOpen}
          onLiveBadgeChange={setMotoLiveBadgeCount}
        />
      )}
    </div>
  );
}



