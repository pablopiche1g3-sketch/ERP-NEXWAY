'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { 
  BarChart3, 
  ArrowLeft, 
  Plus, 
  TrendingUp, 
  TrendingDown, 
  Scale, 
  Calendar, 
  Download,
  FileText,
  Search,
  PieChart,
  Calculator,
  ArrowRightLeft,
  PlusCircle,
  Loader2,
  Trash2,
  Settings,
  Check,
  AlertCircle,
  BookOpen,
  Percent,
  Eye,
  FileSpreadsheet,
  TrendingUp as GainIcon,
  Activity,
  Briefcase,
  Printer,
  FileSearch,
  CheckCircle2,
  ShieldCheck,
  Lock,
  Unlock,
  Building2
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/supabase/client';
import HaciendaSandboxPanel from './components/HaciendaSandboxPanel';
import { AccountingAiAssistant, type AccountingLiveContext } from './components/AccountingAiAssistant';
import AccountLedgerPanel from './components/AccountLedgerPanel';
import { useModuleConfig } from '@/supabase/use-module-config';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import { useTabs } from '@/hooks/use-tabs';
import { useToast } from '@/hooks/use-toast';
import { SettingsTab } from './components/settings-tab';
import FiscalReportsTab from './components/FiscalReportsTab';
import ManualAuditTab from './components/ManualAuditTab';
import FixedAssetsAndAnnualCloseTab from './components/FixedAssetsAndAnnualCloseTab';
import FiscalMonitorDteTab from './components/FiscalMonitorDteTab';
import InventoryReconciliationAndNiifTab from './components/InventoryReconciliationAndNiifTab';
import FiscalSpecialDocsTab from '@/app/compras/components/FiscalSpecialDocsTab';
import { verifySecurityPin } from '@/lib/credit-authorization';
import { logAuditEvent } from '@/lib/audit-trail';
import { reverseDoubleEntryJournal } from '@/lib/accounting-journal';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import UtilityBillsTab, {
  UTILITY_BILLS_CONFIG_KEY,
  type UtilityBillRecord,
} from './components/UtilityBillsTab';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useRouter } from 'next/navigation';
import { ModeToggle } from '@/components/mode-toggle';
import { ModuleManualButton } from '@/components/ModuleManualButton';
import {
  buildSalesByTaxTypeReportHtml,
  loadPrintBranding,
  printHtmlDocument,
  type TaxTypeDocumentRow
} from '@/lib/print-engine';
import {
  MH_RENT_CLASSIFICATIONS_KEY,
  MH_TIPO_OPERACION_RENTA,
  MH_CLASIFICACION_RENTA,
  MH_SECTOR_RENTA,
  MH_TIPO_COSTO_GASTO_RENTA,
  inferDefaultRentClassification,
  saveMhRentClassificationOverride,
  buildDgiiAnexo1VentasCcfCsv,
  buildDgiiAnexo2VentasCfCsv,
  buildDgiiAnexo3ComprasCsv,
  buildDgiiAnexo5SujetoExcluidoCsv,
  buildDgiiF14RetencionesCsv,
  downloadDgiiCsvFile,
  type MhRentClassification,
} from '@/lib/hacienda-tax-2026';
import {
  DEFAULT_SV_ACCOUNTING_CATALOG,
  inferAccountGroupFromCode,
  loadAccountingCatalog,
  saveAccountingCatalog,
  type AccountGroup,
  type AccountingAccount,
} from '@/lib/accounting-catalog';
import {
  DEFAULT_COST_CENTERS,
  loadCostCenters,
  saveCostCenters,
  type CostCenterRecord,
} from '@/lib/cost-centers';

const DEFAULT_CATALOG = DEFAULT_SV_ACCOUNTING_CATALOG;

export default function AccountingPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { config } = useModuleConfig();
  const { isTabVisible } = useTenantPlan();

  const accountingTabs = [
    { id: 'diario', key: 'accounting_diario' },
    { id: 'auditoria', key: 'accounting_auditoria' },
    { id: 'balance-comprobacion', key: 'accounting_balance-comprobacion' },
    { id: 'rentabilidad', key: 'accounting_rentabilidad' },
    { id: 'libros_iva', key: 'accounting_libros_iva' },
    { id: 'mh_forms', key: 'accounting_mh_forms' },
    { id: 'tributario', key: 'accounting_tributario' },
    { id: 'caja-chica', key: 'accounting_caja-chica' },
    { id: 'pnl', key: 'accounting_pnl' },
    { id: 'settings', key: 'accounting_settings' },
  ];
  const { activeTab, setActiveTab } = useTabs(config, accountingTabs, 'diario');
  
  // Estados para datos cargados desde Supabase
  const [sales, setSales] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [journal, setJournal] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [instSales, setInstSales] = useState<any[]>([]);
  const [instPurchases, setInstPurchases] = useState<any[]>([]);
  const [instProjects, setInstProjects] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenterRecord[]>(DEFAULT_COST_CENTERS);
  const [newCcCode, setNewCcCode] = useState('');
  const [newCcName, setNewCcName] = useState('');
  const [newCcDept, setNewCcDept] = useState('');
  const [catalogAccounts, setCatalogAccounts] = useState<AccountingAccount[]>(DEFAULT_SV_ACCOUNTING_CATALOG);
  const [newAccCode, setNewAccCode] = useState('');
  const [newAccName, setNewAccName] = useState('');
  const [newAccGroup, setNewAccGroup] = useState<AccountGroup>('Gastos');
  const [savingCatalog, setSavingCatalog] = useState(false);

  useEffect(() => {
    loadAccountingCatalog().then(setCatalogAccounts).catch(() => {});
  }, []);

  const handleAddCatalogAccount = async () => {
    const code = newAccCode.trim();
    const name = newAccName.trim();
    if (!code || !name) {
      toast({ variant: 'destructive', title: 'Datos incompletos', description: 'Ingresa código y nombre de la cuenta.' });
      return;
    }
    if (catalogAccounts.some((a) => a.code === code)) {
      toast({ variant: 'destructive', title: 'Código duplicado', description: `La cuenta ${code} ya existe en el catálogo.` });
      return;
    }
    setSavingCatalog(true);
    const nextList: AccountingAccount[] = [
      ...catalogAccounts,
      { code, name, group: newAccGroup, active: true, isCustom: true },
    ].sort((a, b) => a.code.localeCompare(b.code));
    const res = await saveAccountingCatalog(nextList);
    setSavingCatalog(false);
    if (!res.ok) {
      toast({ variant: 'destructive', title: 'Error guardando cuenta', description: res.error });
      return;
    }
    setCatalogAccounts(nextList);
    setNewAccCode('');
    setNewAccName('');
    toast({ title: 'Cuenta agregada ✓', description: `${code} · ${name} disponible en Libro Diario, Mayor y Balance.` });
  };

  const handleToggleCatalogAccount = async (code: string) => {
    const nextList = catalogAccounts.map((a) =>
      a.code === code ? { ...a, active: a.active === false ? true : false } : a
    );
    setCatalogAccounts(nextList);
    await saveAccountingCatalog(nextList);
  };

  const handleDeleteCustomAccount = async (code: string) => {
    const nextList = catalogAccounts.filter((a) => a.code !== code);
    setCatalogAccounts(nextList);
    const res = await saveAccountingCatalog(nextList);
    if (res.ok) {
      toast({ title: 'Cuenta eliminada', description: `Se removió la subcuenta ${code}.` });
    }
  };

  const [loadingSales, setLoadingSales] = useState(true);
  const [loadingExpenses, setLoadingExpenses] = useState(true);
  const [loadingJournal, setLoadingJournal] = useState(true);
  const [loadingPurchases, setLoadingPurchases] = useState(true);

  // Función para cargar de forma segura los datos de Contabilidad desde Supabase en paralelo
  const loadAccountingData = async () => {
    try {
      setLoadingSales(true);
      setLoadingExpenses(true);
      setLoadingJournal(true);
      setLoadingPurchases(true);

      const [
        custRes,
        suppRes,
        salesRows,
        purchasesRows,
        invRows,
        journalRows,
        linesRows,
        bRes,
        instProjRes,
        instSalesRes,
        instPurchRes
      ] = await Promise.all([
        supabase.from('customers').select('id, name, nit, nrc'),
        supabase.from('suppliers').select('id, name, nit, nrc'),
        fetchAllSupabaseRows<any>('sales', '*', { orderBy: 'created_at', ascending: false, pageSize: 1000, maxPages: 10 }),
        fetchAllSupabaseRows<any>('purchases', '*', { orderBy: 'created_at', ascending: false, pageSize: 1000, maxPages: 10 }),
        fetchAllSupabaseRows<any>('inventory', 'sku, name, category, price, cost', { pageSize: 1000, maxPages: 10 }),
        fetchAllSupabaseRows<any>('journal', '*', { orderBy: 'created_at', ascending: false, pageSize: 1000, maxPages: 10 }),
        fetchAllSupabaseRows<any>('journal_lines', '*', { pageSize: 1000, maxPages: 20 }),
        supabase.from('branches').select('*'),
        supabase.from('institutional_projects').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('institutional_sales').select('*').order('created_at', { ascending: false }).limit(300),
        supabase.from('institutional_purchases').select('*').order('created_at', { ascending: false }).limit(300)
      ]);
      const salesRes = { data: salesRows, error: null as any };
      const purchasesRes = { data: purchasesRows, error: null as any };
      const invRes = { data: invRows, error: null as any };
      const journalRes = { data: journalRows, error: null as any };
      const linesRes = { data: linesRows, error: null as any };

      const custData = custRes.data || [];
      const suppData = suppRes.data || [];
      const custById = new Map<string, any>();
      custData.forEach((c: any) => { if (c?.id) custById.set(c.id, c); });
      const suppById = new Map<string, any>();
      suppData.forEach((sp: any) => { if (sp?.id) suppById.set(sp.id, sp); });

      if (!salesRes.error) {
        setSales((salesRes.data || []).map(s => {
          const cust = s.customer_id ? custById.get(s.customer_id) : undefined;
          return {
            id: s.id,
            correlative: s.correlative,
            docType: s.doc_type,
            customerId: s.customer_id,
            customer: s.customer_name || cust?.name || (s.doc_type === 'CCF' ? 'Cliente Contribuyente' : 'Consumidor Final'),
            nit: cust?.nit || s.nit,
            nrc: cust?.nrc || s.nrc,
            paymentMethod: s.payment_method || 'EFECTIVO',
            branchId: s.branch_id || null,
            branch_id: s.branch_id || null,
            items: s.items || [],
            total: parseFloat(s.total) || 0,
            status: s.status,
            timestamp: s.created_at
          };
        }));
      }

      if (!purchasesRes.error) {
        setPurchases((purchasesRes.data || []).map(p => {
          const supp = p.supplier_id ? suppById.get(p.supplier_id) : undefined;
          return {
            id: p.id,
            orderId: p.order_id,
            supplierId: p.supplier_id,
            supplier: p.supplier_name || supp?.name || 'Proveedor Local',
            nit: supp?.nit || p.nit,
            nrc: supp?.nrc || p.nrc,
            enteredBy: p.entered_by,
            warehouseId: p.warehouse_id,
            branchId: p.branch_id || null,
            branch_id: p.branch_id || null,
            items: p.items || [],
            total: parseFloat(p.total) || 0,
            status: p.status,
            paymentMethod: p.payment_method || 'CONTADO',
            creditDays: p.credit_days,
            paymentStatus: p.payment_status,
            timestamp: p.created_at
          };
        }));
      }

      if (!invRes.error) {
        setInventory((invRes.data || []).map(item => ({
          sku: item.sku,
          name: item.name,
          category: item.category,
          price: parseFloat(item.price) || 0,
          cost: parseFloat(item.cost) || 0,
        })));
      }

      if (!journalRes.error) {
        const linesData = linesRes.data || [];
        const linesByJournalId = new Map<string, any[]>();
        linesData.forEach((l: any) => {
          if (!l?.journal_id) return;
          const bucket = linesByJournalId.get(l.journal_id);
          if (bucket) bucket.push(l);
          else linesByJournalId.set(l.journal_id, [l]);
        });
        const accNameByCode = new Map<string, string>();
        DEFAULT_CATALOG.forEach((a) => accNameByCode.set(a.code, a.name));
        catalogAccounts.forEach((a) => accNameByCode.set(a.code, a.name));

        const mappedJournal = (journalRes.data || []).map(j => {
          const jLines = !linesRes.error
            ? (linesByJournalId.get(j.id) || []).map(l => ({
                accountCode: l.account_code,
                accountName: accNameByCode.get(l.account_code) || 'Cuenta Desconocida',
                debit: parseFloat(l.debit) || 0,
                credit: parseFloat(l.credit) || 0
              }))
            : [];

          return {
            id: j.id,
            description: j.description,
            type: j.type,
            branchId: j.branch_id || null,
            amount: parseFloat(j.amount) || 0,
            timestamp: j.created_at,
            lines: jLines
          };
        });

        setJournal(mappedJournal);
        setExpenses(mappedJournal.filter(j => j.type === 'Egreso'));
      }

      setInstProjects(
        (instProjRes?.data || []).map((p: any) => ({
          id: p.id,
          name: p.name,
          purchaseOrder: p.purchase_order,
          totalBudget: parseFloat(p.total_budget) || 0,
          customerName: p.customer_name || 'Cliente Institucional',
          items: Array.isArray(p.items) ? p.items : [],
          status: p.status || 'EN CURSO',
          createdAt: p.created_at,
        }))
      );
      setInstSales(
        (instSalesRes?.data || []).map((s: any) => ({
          id: s.id,
          projectId: s.project_id,
          docNumber: s.doc_number,
          total: parseFloat(s.total) || 0,
          date: s.date,
          items: s.items,
          cartItems: Array.isArray(s.cart_items) ? s.cart_items : [],
          concept: s.concept,
          customerName: s.customer_name,
          status: s.status || 'COMPLETADA',
          timestamp: s.created_at,
        }))
      );
      setInstPurchases(
        (instPurchRes?.data || []).map((p: any) => ({
          id: p.id,
          projectId: p.project_id,
          supplier: p.supplier,
          docNumber: p.doc_number,
          items: Array.isArray(p.items) ? p.items : [],
          total: parseFloat(p.total) || 0,
          date: p.date,
          timestamp: p.created_at,
        }))
      );

      setBranches(bRes.data || []);
      const loadedCenters = await loadCostCenters();
      setCostCenters(loadedCenters);

    } catch (err: any) {
      console.error('Error al cargar datos contables de Supabase:', err);
    } finally {
      setLoadingSales(false);
      setLoadingExpenses(false);
      setLoadingJournal(false);
      setLoadingPurchases(false);
    }
  };

  // Cargar datos en el montaje + escuchar actualizaciones de Institucional y botón global Actualizar
  useEffect(() => {
    loadAccountingData();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const ch = (params.get('channel') || '').toLowerCase();
      if (ch === 'institucional' || ch === 'estandar' || ch === 'consolidado') {
        setSelectedChannel(ch);
      }
      const qTab = (params.get('tab') || '').toLowerCase();
      if (qTab === 'otros_dte' || qTab === 'especiales') {
        setActiveTab('otros_dte');
      } else if (qTab === 'monitor_dte' || qTab === 'sandbox_mh' || qTab === 'libros_iva' || qTab === 'mh_forms' || qTab === 'tributario') {
        setActiveTab(qTab);
      }
    }
    const onRefresh = () => {
      void loadAccountingData();
    };
    window.addEventListener('nexway:institutional-updated', onRefresh);
    window.addEventListener('nexway:global-refresh', onRefresh);
    return () => {
      window.removeEventListener('nexway:institutional-updated', onRefresh);
      window.removeEventListener('nexway:global-refresh', onRefresh);
    };
  }, []);

  // Ajustes de Contabilidad Modular
  const [settings, setSettings] = useState({
    taxProfile: 'Normal', // Normal, Gran Contribuyente, Exento
    accountingLevel: 'Simplificado', // Simplificado, Avanzado
    ivaRate: 13,
    pagoCuentaRate: 1.75
  });

  const [activeSubTab, setActiveSubTab] = useState<'movimientos' | 'mayor' | 'auditoria' | 'catalogo'>('movimientos');
  const [cajaChicaSubTab, setCajaChicaSubTab] = useState<'caja' | 'consumos'>('caja');
  const [utilityBills, setUtilityBills] = useState<UtilityBillRecord[]>([]);
  const [selectedLedgerAccount, setSelectedLedgerAccount] = useState<string>('1101');
  const [closedPeriods, setClosedPeriods] = useState<
    Record<
      string,
      {
        closedAt: string;
        totalDebe: number;
        totalHaber: number;
        ivaDebito?: number;
        ivaCredito?: number;
        ivaNeto?: number;
        f14Total?: number;
      }
    >
  >({});
  const [togglingClose, setTogglingClose] = useState(false);
  const [journalSearch, setJournalSearch] = useState('');
  const [activeTaxTab, setActiveTaxTab] = useState<'vcf' | 'vc' | 'compras' | 'fse'>('vcf');
  const [activeFormTab, setActiveFormTab] = useState<'f07' | 'f14'>('f07');
  const [rentabilidadSubTab, setRentabilidadSubTab] = useState<'productos' | 'licitaciones'>('productos');
  const [specialDteDocs, setSpecialDteDocs] = useState<any[]>([]);
  const [payrollHistory, setPayrollHistory] = useState<any[]>([]);
  const [mhClassifications, setMhClassifications] = useState<Record<string, MhRentClassification>>({});
  const [editingClsDoc, setEditingClsDoc] = useState<{
    id: string;
    title: string;
    cls: MhRentClassification;
  } | null>(null);
  const [savingCls, setSavingCls] = useState(false);
  
  // Filtro de fechas para Libros de IVA (Mes y Año actual)
  const [filterMonth, setFilterMonth] = useState<string>((new Date().getMonth() + 1).toString().padStart(2, '0'));
  const [filterYear, setFilterYear] = useState<string>(new Date().getFullYear().toString());

  // Búsqueda en rentabilidad
  const [rentabilidadSearch, setRentabilidadSearch] = useState('');

  // Selector de canal contable (Estándar vs. Institucional vs. Consolidado)
  const [selectedChannel, setSelectedChannel] = useState<'consolidado' | 'estandar' | 'institucional'>('consolidado');

  useEffect(() => {
    const saved = localStorage.getItem('nexway_accounting_settings');
    if (saved) {
      try {
        setSettings(JSON.parse(saved));
      } catch (e) {
        console.error("Error cargando configuraciones contables", e);
      }
    }
    supabase
      .from('system_config')
      .select('key, value')
      .in('key', [
        'accounting_closed_periods',
        UTILITY_BILLS_CONFIG_KEY,
        'special_dte_documents_history',
        'payroll_hr_registry',
        MH_RENT_CLASSIFICATIONS_KEY,
      ])
      .then(({ data }) => {
        if (!Array.isArray(data)) return;
        for (const row of data) {
          if (row.key === 'accounting_closed_periods' && row.value && typeof row.value === 'object') {
            setClosedPeriods(row.value as any);
          }
          if (row.key === UTILITY_BILLS_CONFIG_KEY && Array.isArray(row.value)) {
            setUtilityBills(row.value as UtilityBillRecord[]);
          }
          if (row.key === 'special_dte_documents_history' && Array.isArray(row.value)) {
            setSpecialDteDocs(row.value);
          }
          if (row.key === 'payroll_hr_registry' && row.value && typeof row.value === 'object') {
            const hist = (row.value as any).history;
            if (Array.isArray(hist)) setPayrollHistory(hist);
          }
          if (row.key === MH_RENT_CLASSIFICATIONS_KEY && row.value && typeof row.value === 'object') {
            setMhClassifications(row.value as Record<string, MhRentClassification>);
          }
        }
      });
  }, []);

  const handleSaveSettings = (newSettings: typeof settings) => {
    setSettings(newSettings);
    localStorage.setItem('nexway_accounting_settings', JSON.stringify(newSettings));
    toast({ title: "Configuración Actualizada", description: "Los parámetros contables han sido guardados." });
  };

  // Modales
  const [isJournalModalOpen, setIsJournalModalOpen] = useState(false);
  const [isAdvancedModalOpen, setIsAdvancedModalOpen] = useState(false);
  const [selectedAdvEntry, setSelectedAdvEntry] = useState<any>(null);

  // Estado para Nuevo Asiento Simple
  const [newEntry, setNewEntry] = useState({
    description: '',
    amount: '',
    type: 'Egreso',
    account: 'Gastos de Administración',
    branchId: '',
    costCenterId: ''
  });

  // Estado para Nuevo Asiento Avanzado (Doble Entrada)
  const [advDescription, setAdvDescription] = useState('');
  const [advDate, setAdvDate] = useState(new Date().toISOString().split('T')[0]);
  const [advBranchId, setAdvBranchId] = useState('');
  const [advCostCenterId, setAdvCostCenterId] = useState('');
  const [advLines, setAdvLines] = useState<Array<{ accountCode: string; debit: string; credit: string }>>([
    { accountCode: '1101', debit: '0.00', credit: '0.00' },
    { accountCode: '4101', debit: '0.00', credit: '0.00' }
  ]);

  // Cálculos Avanzados de Doble Entrada
  const totalDebitLines = useMemo(() => 
    advLines.reduce((acc, l) => acc + (parseFloat(l.debit) || 0), 0)
  , [advLines]);

  const totalCreditLines = useMemo(() => 
    advLines.reduce((acc, l) => acc + (parseFloat(l.credit) || 0), 0)
  , [advLines]);

  const isBalanced = useMemo(() => 
    Math.abs(totalDebitLines - totalCreditLines) < 0.01 && totalDebitLines > 0
  , [totalDebitLines, totalCreditLines]);

  const balanceDifference = useMemo(() => 
    totalDebitLines - totalCreditLines
  , [totalDebitLines, totalCreditLines]);

  // Manejo de Líneas en Modal Avanzado
  const handleAddLine = () => {
    setAdvLines([...advLines, { accountCode: '6101', debit: '0.00', credit: '0.00' }]);
  };

  const handleRemoveLine = (idx: number) => {
    if (advLines.length <= 2) return;
    setAdvLines(advLines.filter((_, i) => i !== idx));
  };

  const handleLineChange = (idx: number, field: 'accountCode' | 'debit' | 'credit', val: string) => {
    setAdvLines(advLines.map((line, i) => {
      if (i !== idx) return line;
      return { ...line, [field]: val };
    }));
  };

  // --- INTEGRACIÓN DE INGRESOS Y EGRESOS POR CANAL (ESTÁNDAR vs INSTITUCIONAL vs CONSOLIDADO) ---
  
  // Suma de ventas filtrada por canal
  const totalSales = useMemo(() => {
    const stdSales = sales?.filter(s => s.status !== 'CANCELADA').reduce((acc, s) => acc + (s.total || 0), 0) || 0;
    const instSalesSum = instSales?.filter(s => s.status !== 'CANCELADA').reduce((acc, s) => acc + (s.total || 0), 0) || 0;
    if (selectedChannel === 'estandar') return stdSales;
    if (selectedChannel === 'institucional') return instSalesSum;
    return stdSales + instSalesSum;
  }, [sales, instSales, selectedChannel]);

  // Suma de gastos/costos filtrada por canal (sin doble conteo de egresos de journal)
  const totalExpensesSimplificado = useMemo(() => {
    const purchaseExpenses = purchases?.filter(p => p.status === 'CERRADA').reduce((acc, p) => acc + (p.total || 0), 0) || 0;
    const instPurchExpenses = instPurchases?.reduce((acc, p) => acc + (p.total || 0), 0) || 0;
    const manualExpenses = journal?.filter(j => j.type === 'Egreso').reduce((acc, j) => acc + (j.amount || 0), 0) || 0;

    if (selectedChannel === 'estandar') {
      return purchaseExpenses + manualExpenses;
    }
    if (selectedChannel === 'institucional') {
      return instPurchExpenses;
    }
    return purchaseExpenses + instPurchExpenses + manualExpenses;
  }, [purchases, instPurchases, journal, selectedChannel]);

  const totalManualIncome = useMemo(() => {
    if (selectedChannel === 'institucional') return 0;
    return journal?.filter(j => j.type === 'Ingreso').reduce((acc, j) => acc + (j.amount || 0), 0) || 0;
  }, [journal, selectedChannel]);

  // Sumas de Contabilidad Avanzada desde el Libro Diario
  const totalAdvancedIncome = useMemo(() => {
    let sum = 0;
    journal?.filter(j => j.type === 'Avanzado').forEach(j => {
      j.lines?.forEach((l: any) => {
        if (l.accountCode?.startsWith('4')) {
          sum += (l.credit || 0) - (l.debit || 0);
        }
      });
    });
    return sum;
  }, [journal]);

  const totalAdvancedExpenses = useMemo(() => {
    let sum = 0;
    journal?.filter(j => j.type === 'Avanzado').forEach(j => {
      j.lines?.forEach((l: any) => {
        if (l.accountCode?.startsWith('5') || l.accountCode?.startsWith('6')) {
          sum += (l.debit || 0) - (l.credit || 0);
        }
      });
    });
    return sum;
  }, [journal]);

  // Selección de Indicadores según Nivel de Configuración
  const activeIncome = useMemo(() => {
    if (settings.accountingLevel === 'Avanzado') {
      if (selectedChannel !== 'consolidado') {
        return totalSales + totalManualIncome;
      }
      return totalAdvancedIncome > 0 ? totalAdvancedIncome : (totalSales + totalManualIncome);
    }
    return totalSales + totalManualIncome;
  }, [settings.accountingLevel, totalAdvancedIncome, totalSales, totalManualIncome, selectedChannel]);

  const activeExpenses = useMemo(() => {
    if (settings.accountingLevel === 'Avanzado') {
      if (selectedChannel !== 'consolidado') {
        return totalExpensesSimplificado;
      }
      return totalAdvancedExpenses > 0 ? totalAdvancedExpenses : totalExpensesSimplificado;
    }
    return totalExpensesSimplificado;
  }, [settings.accountingLevel, totalAdvancedExpenses, totalExpensesSimplificado, selectedChannel]);

  const grossProfit = activeIncome - activeExpenses;

  // --- CÁLCULO DE GANANCIAS POR COSTO DE PRODUCTO (GANADO O PERDIDO) ---
  
  const productProfitability = useMemo(() => {
    if (!inventory) return [];
    
    // Diccionario temporal para consolidar estadísticas por producto
    const stats: Record<string, {
      sku: string;
      name: string;
      category: string;
      qtySold: number;
      revenue: number;
      qtyPurchased: number;
      totalCost: number;
    }> = {};

    // Inicializar diccionario con productos maestros
    inventory.forEach(p => {
      stats[p.sku] = {
        sku: p.sku,
        name: p.name,
        category: p.category || 'General',
        qtySold: 0,
        revenue: 0,
        qtyPurchased: 0,
        totalCost: 0
      };
    });

    // 1. Sumar ventas de caja estándar (solo si consolidado o estandar)
    if (selectedChannel === 'consolidado' || selectedChannel === 'estandar') {
      sales?.forEach(s => {
        if (s.status === 'CANCELADA') return;
        s.items?.forEach((item: any) => {
          const sku = (item.sku || '').toUpperCase();
          if (sku && stats[sku]) {
            stats[sku].qtySold += item.quantity || 0;
            stats[sku].revenue += (item.price * item.quantity) || 0;
          }
        });
      });
    }

    // 2. Sumar ventas del canal Institucional/Proyectos (solo si consolidado o institucional)
    if (selectedChannel === 'consolidado' || selectedChannel === 'institucional') {
      instSales?.forEach(s => {
        if (s.status === 'CANCELADA') return;
        s.cartItems?.forEach((item: any) => {
          const sku = (item.sku || '').toUpperCase();
          if (sku && stats[sku]) {
            stats[sku].qtySold += item.quantity || 0;
            stats[sku].revenue += (item.price * item.quantity) || 0;
          }
        });
      });
    }

    // 3. Sumar costos de Compras Estándar (solo si consolidado o estandar)
    if (selectedChannel === 'consolidado' || selectedChannel === 'estandar') {
      purchases?.forEach(p => {
        if (p.status !== 'CERRADA') return;
        p.items?.forEach((item: any) => {
          const sku = (item.sku || '').toUpperCase();
          if (sku && stats[sku]) {
            stats[sku].qtyPurchased += item.quantity || 0;
            stats[sku].totalCost += (item.cost * item.quantity) || 0;
          }
        });
      });
    }

    // 4. Sumar costos de Compras Institucionales/Proyectos (solo si consolidado o institucional)
    if (selectedChannel === 'consolidado' || selectedChannel === 'institucional') {
      instPurchases?.forEach(p => {
        p.items?.forEach((item: any) => {
          // En compras institucionales, 'item.name' puede ser el SKU o el Nombre del producto.
          const matched = inventory.find(inv => inv.sku === item.name || inv.name === item.name);
          const sku = matched ? matched.sku : item.name?.toUpperCase();
          if (sku && stats[sku]) {
            stats[sku].qtyPurchased += item.quantity || 0;
            stats[sku].totalCost += (item.price * item.quantity) || 0; // 'price' en compras de proyectos representa el costo
          }
        });
      });
    }

    // 5. Formatear y calcular utilidades por producto (Gano/Perdió)
    return Object.values(stats)
      .filter(p => p.qtySold > 0) // Solo mostrar productos que han registrado ventas
      .map(p => {
        const avgSellingPrice = p.revenue / p.qtySold;
        
        // Costo promedio de compra. Si no hay compras registradas en Firestore, usar estimación razonable (60% del precio de venta maestro)
        const masterProduct = inventory.find(inv => inv.sku === p.sku);
        const fallbackCost = masterProduct ? (masterProduct.price * 0.6) : 0;
        const avgCost = p.qtyPurchased > 0 ? (p.totalCost / p.qtyPurchased) : fallbackCost;

        const profitPerUnit = avgSellingPrice - avgCost;
        const totalProfit = p.qtySold * profitPerUnit;

        return {
          sku: p.sku,
          name: p.name,
          category: p.category,
          qtySold: p.qtySold,
          revenue: p.revenue,
          avgSellingPrice,
          avgCost,
          profitPerUnit,
          totalProfit
        };
      });
  }, [inventory, sales, instSales, purchases, instPurchases, selectedChannel]);

  // Filtrado de la tabla de rentabilidad por búsqueda de texto
  const filteredProductProfitability = useMemo(() => {
    return productProfitability.filter(p => 
      p.sku.toLowerCase().includes(rentabilidadSearch.toLowerCase()) ||
      p.name.toLowerCase().includes(rentabilidadSearch.toLowerCase()) ||
      p.category.toLowerCase().includes(rentabilidadSearch.toLowerCase())
    );
  }, [productProfitability, rentabilidadSearch]);

  // --- RENTABILIDAD POR PROYECTO DE LICITACIÓN ---
  
  const projectMargins = useMemo(() => {
    if (!instProjects) return [];
    return instProjects.map(p => {
      const budget = p.totalBudget || 0;
      const billed = instSales
        ?.filter(s => s.projectId === p.id && s.status !== 'CANCELADA')
        .reduce((acc, s) => acc + (s.total || 0), 0) || 0;

      // Sumar los costos reales cargados a este proyecto en compras institucionales
      const directCosts = instPurchases
        ?.filter(purch => purch.projectId === p.id)
        .reduce((acc, purch) => acc + (purch.total || 0), 0) || 0;

      const revenueRef = billed > 0 ? billed : budget;
      const netProfit = revenueRef - directCosts;
      const roi = directCosts > 0 ? (netProfit / directCosts) * 100 : 0;

      return {
        id: p.id,
        name: p.name,
        purchaseOrder: p.purchaseOrder || '',
        customerName: p.customerName || 'Cliente Institucional',
        budget,
        billed,
        directCosts,
        netProfit,
        roi,
        status: p.status
      };
    });
  }, [instProjects, instSales, instPurchases]);

  // --- BASE DE DATOS Y FLUJOS CONTABLES GENERALES ---
  const getPeriodKeyFromDate = (dateLike?: string | Date | null) => {
    const d = dateLike ? new Date(dateLike) : new Date();
    if (isNaN(d.getTime())) return `${filterYear}-${filterMonth}`;
    const y = d.getFullYear().toString();
    const m = (d.getMonth() + 1).toString().padStart(2, '0');
    return `${y}-${m}`;
  };

  const handleAddJournalEntry = async () => {
    if (!newEntry.description || !newEntry.amount) return;
    const todayPeriodKey = getPeriodKeyFromDate(new Date());
    if (closedPeriods[todayPeriodKey] || isCurrentPeriodClosed) {
      toast({
        variant: 'destructive',
        title: `Período ${closedPeriods[todayPeriodKey] ? todayPeriodKey : currentPeriodKey} Cerrado 🔒`,
        description: 'No se pueden registrar nuevos asientos en un mes tributario cerrado. Reábrelo si necesitas un ajuste.',
      });
      return;
    }
    try {
      const { error } = await supabase
        .from('journal')
        .insert({
          description: newEntry.description,
          amount: parseFloat(newEntry.amount),
          type: newEntry.type,
          branch_id: newEntry.branchId || null,
          cost_center_id: newEntry.costCenterId || null
        });

      if (error) throw error;

      toast({ title: "Asiento Registrado", description: "Movimiento simple guardado." });
      setNewEntry({ description: '', amount: '', type: 'Egreso', account: 'Gastos de Administración', branchId: '', costCenterId: '' });
      setIsJournalModalOpen(false);
      await loadAccountingData();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message || "No se pudo registrar." });
    }
  };

  const handleAddAdvancedEntry = async () => {
    if (!isBalanced) {
      toast({ variant: "destructive", title: "Asiento Descuadrado", description: "El debe y el haber deben ser iguales." });
      return;
    }
    const targetPeriodKey = advDate ? advDate.slice(0, 7) : getPeriodKeyFromDate(new Date());
    if (closedPeriods[targetPeriodKey]) {
      toast({
        variant: 'destructive',
        title: `Período ${targetPeriodKey} Cerrado 🔒`,
        description: 'La fecha del asiento corresponde a un mes tributario cerrado. Selecciona un mes abierto o reabre el período.',
      });
      return;
    }
    try {
      const { data: insertedJ, error: jErr } = await supabase
        .from('journal')
        .insert({
          description: advDescription || 'Partida Contable Diaria',
          created_at: new Date(advDate).toISOString(),
          type: 'Avanzado',
          amount: totalDebitLines,
          branch_id: advBranchId || null,
          cost_center_id: advCostCenterId || null
        })
        .select()
        .single();

      if (jErr) throw jErr;

      const linesToInsert = advLines.map(l => ({
        journal_id: insertedJ.id,
        account_code: l.accountCode,
        debit: parseFloat(l.debit) || 0,
        credit: parseFloat(l.credit) || 0
      }));

      const { error: linesErr } = await supabase
        .from('journal_lines')
        .insert(linesToInsert);

      if (linesErr) throw linesErr;

      toast({ title: "Asiento Cuadrado Registrado", description: "Partida de doble entrada formalizada con éxito." });
      setAdvDescription('');
      setAdvBranchId('');
      setAdvCostCenterId('');
      setAdvLines([
        { accountCode: '1101', debit: '0.00', credit: '0.00' },
        { accountCode: '4101', debit: '0.00', credit: '0.00' }
      ]);
      setIsAdvancedModalOpen(false);
      await loadAccountingData();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message || "No se pudo registrar el asiento avanzado." });
    }
  };

  const handleMarkPurchaseAsPaid = async (id: string) => {
    try {
      const { error } = await supabase
        .from('purchases')
        .update({ payment_status: 'PAGADO' })
        .eq('id', id);

      if (error) throw error;
      toast({ title: "Cuenta Pagada", description: "La provisión ha sido cancelada exitosamente." });
      await loadAccountingData();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message || "No se pudo actualizar el estado de pago." });
    }
  };

  const handleDeleteEntry = async (id: string) => {
    const targetEntry = journal.find((j) => j.id === id);
    const entryPeriodKey = getPeriodKeyFromDate(targetEntry?.timestamp);
    if (closedPeriods[entryPeriodKey]) {
      toast({
        variant: 'destructive',
        title: `Período ${entryPeriodKey} Cerrado 🔒`,
        description: 'No se pueden revertir partidas de un mes tributario cerrado. Reabre el período para realizar ajustes.',
      });
      return;
    }
    const reason =
      typeof window !== 'undefined'
        ? window.prompt('Motivo de la reversa contable (se creará un contra-asiento formal sin borrar el registro original):')
        : '';
    if (!reason || reason.trim().length < 4) {
      toast({ variant: 'destructive', title: 'Reversa cancelada', description: 'Ingresa un motivo válido (mínimo 4 caracteres).' });
      return;
    }
    try {
      const rev = await reverseDoubleEntryJournal({
        journalId: id,
        reason: reason.trim(),
      });
      if (!rev.success) throw new Error(rev.error || 'No se pudo registrar la reversa contable.');

      void logAuditEvent({
        module: 'CONTABILIDAD',
        action: 'REVERSA_PARTIDA_CONTABLE',
        entity: id,
        summary: `Contra-asiento ${rev.reversalJournalId || ''} generado para revertir partida ${id}. Motivo: ${reason.trim()}`,
        severity: 'WARNING',
        metadata: { reason: reason.trim(), originalJournalId: id, reversalJournalId: rev.reversalJournalId },
      });

      toast({
        title: 'Reversa Contable Registrada',
        description: 'Se creó el contra-asiento formal conservando intacta la partida original para auditoría.',
      });
      await loadAccountingData();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message || 'No se pudo generar el contra-asiento.' });
    }
  };

  // --- REPORTES FISCALES ---

  const filteredSalesCF = useMemo(() => {
    if (!sales) return [];
    return sales.filter(s => {
      if (s.status === 'CANCELADA') return false;
      if (s.docType !== 'CF') return false;
      const saleDate = new Date(s.timestamp);
      const saleMonth = (saleDate.getMonth() + 1).toString().padStart(2, '0');
      const saleYear = saleDate.getFullYear().toString();
      return saleMonth === filterMonth && saleYear === filterYear;
    });
  }, [sales, filterMonth, filterYear]);

  const filteredSalesCCF = useMemo(() => {
    if (!sales) return [];
    return sales.filter(s => {
      if (s.status === 'CANCELADA') return false;
      if (s.docType !== 'CCF') return false;
      const saleDate = new Date(s.timestamp);
      const saleMonth = (saleDate.getMonth() + 1).toString().padStart(2, '0');
      const saleYear = saleDate.getFullYear().toString();
      return saleMonth === filterMonth && saleYear === filterYear;
    });
  }, [sales, filterMonth, filterYear]);

  const filteredUtilityCcf = useMemo(() => {
    return (utilityBills || []).filter((b) => {
      if (!b.isCcf) return false;
      const y = (b.issueDate || '').slice(0, 4);
      const m = (b.issueDate || '').slice(5, 7);
      return y === filterYear && m === filterMonth;
    });
  }, [utilityBills, filterMonth, filterYear]);

  const filteredPurchases = useMemo(() => {
    const invPurchases = (purchases || []).filter((p) => {
      if (p.status !== 'CERRADA') return false;
      const purchaseDate = new Date(p.timestamp || p.date);
      const pMonth = (purchaseDate.getMonth() + 1).toString().padStart(2, '0');
      const pYear = purchaseDate.getFullYear().toString();
      return pMonth === filterMonth && pYear === filterYear;
    });
    const utilityAsPurchases = filteredUtilityCcf.map((b) => ({
      id: b.id,
      timestamp: `${b.issueDate}T12:00:00`,
      date: b.issueDate,
      supplier: `${b.providerName} (${b.category})`,
      provider: b.providerName,
      nrc: b.providerNrc || 'N/A',
      total: Number(b.totalAmount || 0),
      explicitNet: Number(b.netAmount || 0),
      explicitIva: Number(b.ivaAmount || 0),
      isUtilityBill: true,
      utilityCategory: b.category,
      mhClassification: b.mhClassification,
      documentNumber: b.documentNumber,
      codigoGeneracion: b.codigoGeneracion,
      exemptAmount: Number(b.exemptAmount || 0),
      source: b.source,
    }));
    return [...invPurchases, ...utilityAsPurchases];
  }, [purchases, filteredUtilityCcf, filterMonth, filterYear]);

  // Anexo 5: Compras a Sujetos Excluidos (DTE-14) del período
  const filteredFseDocs = useMemo(() => {
    const targetYm = `${filterYear}-${filterMonth}`;
    return (specialDteDocs || []).filter((doc: any) => {
      if (String(doc.tipoDte || '').padStart(2, '0') !== '14') return false;
      const dt = new Date(doc.createdAt || '');
      if (Number.isNaN(dt.getTime())) return false;
      const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      return ym === targetYm;
    });
  }, [specialDteDocs, filterMonth, filterYear]);

  const fseTotal = useMemo(
    () => filteredFseDocs.reduce((acc: number, d: any) => acc + Number(d.total || 0), 0),
    [filteredFseDocs]
  );

  const fseRetention10 = useMemo(
    () => filteredFseDocs.reduce((acc: number, d: any) => acc + Number(d.retention || 0), 0),
    [filteredFseDocs]
  );

  // Retenciones ISR reales de Planilla (Decreto 10) del período seleccionado
  const payrollMonthData = useMemo(() => {
    const targetYm = `${filterYear}-${filterMonth}`;
    const details: Array<{
      employee_name: string;
      employee_email: string;
      gross: number;
      renta: number;
      isss: number;
      afp: number;
    }> = [];
    let isrTotal = 0;

    (payrollHistory || []).forEach((run: any) => {
      if (run?.status === 'ANULADA') return;
      const runPeriod = String(run?.period || '').slice(0, 7);
      const runProcessed = String(run?.processedAt || '').slice(0, 7);
      if (runPeriod !== targetYm && runProcessed !== targetYm) return;

      if (Array.isArray(run.details) && run.details.length > 0) {
        run.details.forEach((d: any) => {
          const renta = Number(d.renta || 0);
          isrTotal += renta;
          details.push({
            employee_name: String(d.employee_name || d.name || d.employee_email || 'COLABORADOR'),
            employee_email: String(d.employee_email || ''),
            gross: Number(d.gross || d.base_salary || 0),
            renta,
            isss: Number(d.isss || 0),
            afp: Number(d.afp || 0),
          });
        });
      } else if (run?.totals?.renta) {
        isrTotal += Number(run.totals.renta || 0);
      }
    });

    return { details, isrTotal: Number(isrTotal.toFixed(2)) };
  }, [payrollHistory, filterMonth, filterYear]);

  // IVA Libros
  const libVcfTotal = filteredSalesCF.reduce((acc, s) => acc + (s.total || 0), 0);
  const libVcfIVA = libVcfTotal - (libVcfTotal / (1 + settings.ivaRate / 100));
  const libVcfNeto = libVcfTotal / (1 + settings.ivaRate / 100);

  const libVcTotal = filteredSalesCCF.reduce((acc, s) => acc + (s.total || 0), 0);
  const libVcIVA = libVcTotal - (libVcTotal / (1 + settings.ivaRate / 100));
  const libVcNeto = libVcTotal / (1 + settings.ivaRate / 100);

  const libVcRetenido = useMemo(() => {
    return filteredSalesCCF.reduce((acc, s) => {
      const net = s.total / (1 + settings.ivaRate / 100);
      if (net >= 100 && (settings.taxProfile === 'Gran Contribuyente' || s.isGranContribuyente)) {
        return acc + (net * 0.01);
      }
      return acc;
    }, 0);
  }, [filteredSalesCCF, settings.taxProfile, settings.ivaRate]);

  const libComprasTotal = filteredPurchases.reduce((acc, p) => acc + (p.total || 0), 0);
  const libComprasIVA = filteredPurchases.reduce((acc, p: any) => {
    if (typeof p.explicitIva === 'number') return acc + p.explicitIva;
    return acc + ((p.total || 0) - (p.total || 0) / (1 + settings.ivaRate / 100));
  }, 0);
  const libComprasNeto = filteredPurchases.reduce((acc, p: any) => {
    if (typeof p.explicitNet === 'number') return acc + p.explicitNet;
    return acc + (p.total || 0) / (1 + settings.ivaRate / 100);
  }, 0);
  const libComprasRetenido = useMemo(() => {
    return filteredPurchases.reduce((acc, p) => {
      const net = p.total / (1 + settings.ivaRate / 100);
      if (net >= 100 && settings.taxProfile === 'Gran Contribuyente') {
        return acc + (net * 0.01);
      }
      return acc;
    }, 0);
  }, [filteredPurchases, settings.taxProfile, settings.ivaRate]);

  const totalDebitFiscal = libVcfIVA + libVcIVA;
  const totalCreditFiscal = libComprasIVA;
  // Normativa MH El Salvador: Retención 1% IVA sufrida en CCF se acredita en F-07 (IVA), NO en F-14 (Renta).
  const f07TaxBalance = totalDebitFiscal - totalCreditFiscal - libVcRetenido;

  // Base mensual real para Pago a Cuenta y Retenciones ISR (F-14) del período tributario seleccionado
  const monthlyTaxableIncome = libVcfNeto + libVcNeto;
  const f14PagoCuenta = monthlyTaxableIncome * (settings.pagoCuentaRate / 100);
  const f14Total = f14PagoCuenta + payrollMonthData.isrTotal + fseRetention10;

  // Balance de comprobación dinámico calculado por partida doble real
  const trialBalanceAccounts = useMemo(() => {
    // 1. Acumular débitos y créditos reales de todas las partidas del diario
    const realLedger: Record<string, { debit: number; credit: number }> = {};

    journal?.forEach(j => {
      if (j.lines && j.lines.length > 0) {
        j.lines.forEach((l: any) => {
          const code = l.accountCode || l.account_code;
          if (!code) return;
          if (!realLedger[code]) {
            realLedger[code] = { debit: 0, credit: 0 };
          }
          realLedger[code].debit += Number(l.debit || 0);
          realLedger[code].credit += Number(l.credit || 0);
        });
      } else if (j.type === 'Ingreso') {
        // Asiento simple ingreso: Debe 1101, Haber 4101
        if (!realLedger['1101']) realLedger['1101'] = { debit: 0, credit: 0 };
        if (!realLedger['4101']) realLedger['4101'] = { debit: 0, credit: 0 };
        realLedger['1101'].debit += Number(j.amount || 0);
        realLedger['4101'].credit += Number(j.amount || 0);
      } else if (j.type === 'Egreso') {
        // Asiento simple egreso: Debe 6101, Haber 1101
        if (!realLedger['6101']) realLedger['6101'] = { debit: 0, credit: 0 };
        if (!realLedger['1101']) realLedger['1101'] = { debit: 0, credit: 0 };
        realLedger['6101'].debit += Number(j.amount || 0);
        realLedger['1101'].credit += Number(j.amount || 0);
      }
    });

    const hasJournalActivity = Object.keys(realLedger).length > 0;

    return catalogAccounts.map(account => {
      const isExpenseOrAsset = account.group === 'Activo' || account.group === 'Costos' || account.group === 'Gastos';
      let deb = 0;
      let cred = 0;

      if (hasJournalActivity) {
        deb = realLedger[account.code]?.debit || 0;
        cred = realLedger[account.code]?.credit || 0;
      } else {
        if (account.code === '1101') {
          deb = totalSales + totalManualIncome;
          cred = totalExpensesSimplificado;
        } else if (account.code === '4101') {
          cred = totalSales;
        } else if (account.code === '5101' || account.code?.startsWith('6')) {
          deb = totalExpensesSimplificado / 2;
        } else if (account.code === '1104') {
          deb = libComprasIVA;
        } else if (account.code === '2102') {
          cred = libVcIVA + libVcfIVA;
        }
      }

      const finalBalance = isExpenseOrAsset ? (deb - cred) : (cred - deb);

      return {
        ...account,
        debit: deb,
        credit: cred,
        finalBalance
      };
    });
  }, [catalogAccounts, journal, totalSales, totalManualIncome, totalExpensesSimplificado, libComprasIVA, libVcIVA, libVcfIVA]);

  // Estado de Resultados (P&L) comparativo por Sucursal para el período seleccionado
  const branchPnlRows = useMemo(() => {
    const periodPrefix = `${filterYear}-${filterMonth}`;
    const inPeriod = (ts?: string) => !ts || String(ts).startsWith(periodPrefix);
    const branchList = branches.length > 0 ? branches : [{ id: '__general', name: 'Sucursal Principal' }];

    const rows = branchList.map((b: any) => {
      const bSales = (sales || []).filter((s: any) => {
        const sBranch = s.branchId || s.branch_id;
        return s.status !== 'CANCELADA' && inPeriod(s.timestamp || s.created_at) && (sBranch === b.id || (!sBranch && branchList.length === 1));
      });
      const bPurchases = (purchases || []).filter((p: any) => {
        const pBranch = p.branchId || p.branch_id;
        return inPeriod(p.timestamp || p.created_at) && (pBranch === b.id || (!pBranch && branchList.length === 1));
      });
      const bJournal = (journal || []).filter((j: any) => {
        const jBranch = j.branchId || j.branch_id;
        return inPeriod(j.timestamp) && (jBranch === b.id || (!jBranch && branchList.length === 1));
      });

      const ventas = bSales.reduce((acc: number, s: any) => acc + (Number(s.total) || 0), 0);
      const compras = bPurchases.reduce((acc: number, p: any) => acc + (Number(p.total) || 0), 0);
      const gastosOp = bJournal
        .filter((j: any) => j.type === 'Egreso')
        .reduce((acc: number, j: any) => acc + (Number(j.amount) || 0), 0);
      const utilidad = ventas - compras - gastosOp;
      const margenPct = ventas > 0 ? (utilidad / ventas) * 100 : 0;

      return {
        id: b.id,
        name: b.name || 'Sucursal',
        salesCount: bSales.length,
        ventas: Number(ventas.toFixed(2)),
        compras: Number(compras.toFixed(2)),
        gastosOp: Number(gastosOp.toFixed(2)),
        utilidad: Number(utilidad.toFixed(2)),
        margenPct: Number(margenPct.toFixed(1)),
      };
    });

    if (branches.length > 1) {
      const unSales = (sales || []).filter((s: any) => s.status !== 'CANCELADA' && inPeriod(s.timestamp || s.created_at) && !s.branch_id);
      const unPurchases = (purchases || []).filter((p: any) => inPeriod(p.timestamp || p.created_at) && !p.branch_id);
      const unJournal = (journal || []).filter((j: any) => inPeriod(j.timestamp) && !j.branchId && j.type === 'Egreso');
      if (unSales.length > 0 || unPurchases.length > 0 || unJournal.length > 0) {
        const ventas = unSales.reduce((acc: number, s: any) => acc + (Number(s.total) || 0), 0);
        const compras = unPurchases.reduce((acc: number, p: any) => acc + (Number(p.total) || 0), 0);
        const gastosOp = unJournal.reduce((acc: number, j: any) => acc + (Number(j.amount) || 0), 0);
        const utilidad = ventas - compras - gastosOp;
        rows.push({
          id: '__unassigned',
          name: 'General / Sin sucursal asignada',
          salesCount: unSales.length,
          ventas: Number(ventas.toFixed(2)),
          compras: Number(compras.toFixed(2)),
          gastosOp: Number(gastosOp.toFixed(2)),
          utilidad: Number(utilidad.toFixed(2)),
          margenPct: ventas > 0 ? Number(((utilidad / ventas) * 100).toFixed(1)) : 0,
        });
      }
    }

    return rows;
  }, [branches, sales, purchases, journal, filterMonth, filterYear]);

  // Contexto en vivo para el Asistente Contable IA (Nivel 1 y Nivel 2)
  const aiLiveContext: AccountingLiveContext = useMemo(() => {
    const trialTotalDebit = trialBalanceAccounts.reduce((s, a) => s + (a.debit || 0), 0);
    const trialTotalCredit = trialBalanceAccounts.reduce((s, a) => s + (a.credit || 0), 0);
    const trialBalanced = Math.abs(trialTotalDebit - trialTotalCredit) < 0.05;
    return {
      activeTab,
      filterMonth,
      filterYear,
      activeIncome,
      activeExpenses,
      grossProfit,
      totalDebitFiscal,
      totalCreditFiscal,
      f07TaxBalance,
      f14PagoCuenta,
      f14Total,
      trialTotalDebit,
      trialTotalCredit,
      trialBalanced,
      journalCount: journal?.length || 0,
      pettyCashCount: expenses?.length || 0,
      ivaRate: settings.ivaRate,
      pagoCuentaRate: settings.pagoCuentaRate,
      recentEntries: (journal || []).slice(0, 5).map((j: any) => ({
        description: j.description || 'Asiento',
        amount: Number(j.amount || 0),
        type: j.type,
        date: j.created_at || j.timestamp,
      })),
    };
  }, [
    activeTab,
    filterMonth,
    filterYear,
    activeIncome,
    activeExpenses,
    grossProfit,
    totalDebitFiscal,
    totalCreditFiscal,
    f07TaxBalance,
    f14PagoCuenta,
    f14Total,
    trialBalanceAccounts,
    journal,
    expenses,
    settings.ivaRate,
    settings.pagoCuentaRate,
  ]);

  // Guía contextual de 1 línea para el Auxiliar Contable según el paso activo
  const activeStepGuide = useMemo(() => {
    if (activeTab === 'diario') {
      return { badge: 'Paso 1 · Diario', text: 'Verifica las partidas automáticas de ventas/compras del día y registra asientos manuales (o pídele un borrador al Asistente Contable IA).' };
    }
    if (activeTab === 'caja-chica') {
      return { badge: 'Paso 2 · Diario', text: 'Registra gastos menores con recibo o factura (gasolina, papelería, agua) y controla el saldo disponible de caja chica.' };
    }
    if (activeTab === 'auditoria') {
      return { badge: 'Paso 3 · Semanal / Cierre', text: 'Revisa el detalle manual y verifica que cada partida tenga respaldo documental antes del cierre fiscal.' };
    }
    if (['libros_iva', 'mh_forms', 'tributario', 'sandbox_mh', 'monitor_dte', 'otros_dte'].includes(activeTab)) {
      return { badge: 'Paso 4 · Mensual (MH)', text: 'Exporta los 3 Libros de IVA (CSV), valida tu declaración F-07 / F-14, emite Otros DTE (FSE / Ret. / Exp.) y verifica sellos DTE.' };
    }
    if (activeTab === 'balance-comprobacion') {
      return { badge: 'Paso 5 · Cierre de Mes', text: 'Confirma que el total del Debe sea igual al total del Haber antes de emitir los reportes financieros.' };
    }
    if (['pnl', 'rentabilidad', 'balance-general'].includes(activeTab)) {
      return { badge: 'Paso 6 · Contador y Gerencia', text: 'Revisa el Estado de Resultados (P&L), Rentabilidad y Balance General (Activo = Pasivo + Patrimonio), o descarga el Paquete Contador (.xlsx).' };
    }
    return { badge: 'Administración', text: 'Configura el perfil fiscal (IVA 13%, Pago a Cuenta 1.75%) y el nivel de contabilidad del ERP.' };
  }, [activeTab]);

  // Datos estructurados del Balance General (Activo = Pasivo + Patrimonio + Resultado del Ejercicio)
  const balanceSheetData = useMemo(() => {
    const assets = trialBalanceAccounts.filter(a => a.group === 'Activo');
    const liabilities = trialBalanceAccounts.filter(a => a.group === 'Pasivo');
    const equity = trialBalanceAccounts.filter(a => a.group === 'Patrimonio');
    const ingresos = trialBalanceAccounts.filter(a => a.group === 'Ingresos').reduce((s, a) => s + a.finalBalance, 0);
    const costosYGastos = trialBalanceAccounts
      .filter(a => a.group === 'Costos' || a.group === 'Gastos')
      .reduce((s, a) => s + a.finalBalance, 0);
    const periodResult = ingresos - costosYGastos;

    const totalAssets = assets.reduce((s, a) => s + a.finalBalance, 0);
    const totalLiabilities = liabilities.reduce((s, a) => s + a.finalBalance, 0);
    const totalEquityBase = equity.reduce((s, a) => s + a.finalBalance, 0);
    const totalEquityWithResult = totalEquityBase + periodResult;
    const totalLiabilitiesAndEquity = totalLiabilities + totalEquityWithResult;
    const difference = totalAssets - totalLiabilitiesAndEquity;

    return {
      assets,
      liabilities,
      equity,
      periodResult,
      totalAssets,
      totalLiabilities,
      totalEquityBase,
      totalEquityWithResult,
      totalLiabilitiesAndEquity,
      difference,
      isBalanced: Math.abs(difference) < 0.05,
    };
  }, [trialBalanceAccounts]);

  const [exportingPackage, setExportingPackage] = useState(false);

  const currentPeriodKey = `${filterYear}-${filterMonth}`;
  const isCurrentPeriodClosed = Boolean(closedPeriods[currentPeriodKey]);

  const handleTogglePeriodClose = async () => {
    setTogglingClose(true);
    try {
      if (isCurrentPeriodClosed) {
        const enteredPin =
          typeof window !== 'undefined'
            ? window.prompt(`🔐 Ingrese PIN Interno de Gerencia/Admin para reabrir el período cerrado ${filterMonth}/${filterYear}:`)
            : '';
        if (!enteredPin || enteredPin.trim().length < 4) {
          toast({ variant: 'destructive', title: 'Reapertura cancelada', description: 'Se requiere un PIN de autorización válido.' });
          setTogglingClose(false);
          return;
        }
        const reason =
          typeof window !== 'undefined'
            ? window.prompt(`Motivo obligatorio de reapertura del período ${filterMonth}/${filterYear}:`)
            : '';
        if (!reason || reason.trim().length < 6) {
          toast({ variant: 'destructive', title: 'Motivo requerido', description: 'Debe justificar la reapertura (mínimo 6 caracteres).' });
          setTogglingClose(false);
          return;
        }

        const resp = await fetch('/api/accounting/period-reopen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'reopen',
            periodKey: currentPeriodKey,
            pin: enteredPin.trim(),
            reason: reason.trim(),
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data?.ok) {
          throw new Error(data?.error || 'No autorizado para reabrir este período contable.');
        }
        setClosedPeriods(data.closedPeriods || {});
        toast({
          title: `Período ${filterMonth}/${filterYear} Reabierto 🔓`,
          description: `Reapertura autorizada en servidor por ${data.authorizedBy || 'Administrador'} y registrada en bitácora inmutable.`,
        });
      } else {
        const totalDebe = trialBalanceAccounts.reduce((s, a) => s + (a.debit || 0), 0);
        const totalHaber = trialBalanceAccounts.reduce((s, a) => s + (a.credit || 0), 0);
        const diff = Math.abs(totalDebe - totalHaber);
        if (diff >= 0.05) {
          toast({
            variant: 'destructive',
            title: `No se puede cerrar ${filterMonth}/${filterYear} ⚠️`,
            description: `El Balance de Comprobación tiene un descuadre de $${diff.toFixed(2)} (Debe $${totalDebe.toFixed(2)} vs Haber $${totalHaber.toFixed(2)}). Cuadra las partidas antes de cerrar el mes tributario.`,
          });
          setTogglingClose(false);
          return;
        }
        const summary = {
          totalDebe: Number(totalDebe.toFixed(2)),
          totalHaber: Number(totalHaber.toFixed(2)),
          ivaDebito: Number(totalDebitFiscal.toFixed(2)),
          ivaCredito: Number(totalCreditFiscal.toFixed(2)),
          ivaNeto: Number(f07TaxBalance.toFixed(2)),
          f14Total: Number(f14Total.toFixed(2)),
        };

        const resp = await fetch('/api/accounting/period-reopen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'close',
            periodKey: currentPeriodKey,
            summary,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data?.ok) {
          throw new Error(data?.error || 'No se pudo cerrar el período contable.');
        }
        setClosedPeriods(data.closedPeriods || {});
        toast({
          title: `Período Tributario ${filterMonth}/${filterYear} Cerrado 🔒`,
          description: `Cerrado y bloqueado contra cambios. IVA F-07: $${f07TaxBalance.toFixed(2)} · Pago a Cuenta F-14: $${f14Total.toFixed(2)}.`,
        });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo actualizar el cierre.' });
    } finally {
      setTogglingClose(false);
    }
  };

  // Exportar Anexo F-987 (Informe Semestral de Proveedores y Clientes MH El Salvador)
  const handleExportF987 = () => {
    const monthNum = parseInt(filterMonth, 10) || 1;
    const isFirstHalf = monthNum <= 6;
    const semLabel = isFirstHalf ? 'S1_Ene-Jun' : 'S2_Jul-Dic';
    const inSemester = (ts: any) => {
      if (!ts) return false;
      const d = new Date(ts);
      if (d.getFullYear().toString() !== filterYear) return false;
      const m = d.getMonth() + 1;
      return isFirstHalf ? m >= 1 && m <= 6 : m >= 7 && m <= 12;
    };

    const grouped: Record<string, { tipo: string; nombre: string; doc: string; docs: number; neto: number; iva: number; total: number }> = {};

    (purchases || []).filter(p => inSemester(p.timestamp || p.date)).forEach((p: any) => {
      const name = p.supplier || p.provider || 'Proveedor Varios';
      const key = `PROV_${name.toUpperCase()}`;
      const tot = Number(p.total || 0);
      const net = tot / (1 + settings.ivaRate / 100);
      const iva = tot - net;
      if (!grouped[key]) grouped[key] = { tipo: 'PROVEEDOR', nombre: name, doc: p.nrc || p.nit || 'N/A', docs: 0, neto: 0, iva: 0, total: 0 };
      grouped[key].docs += 1;
      grouped[key].neto += net;
      grouped[key].iva += iva;
      grouped[key].total += tot;
    });

    (sales || []).filter(s => s.docType === 'CCF' && inSemester(s.timestamp)).forEach((s: any) => {
      const name = s.customer || 'Cliente Contribuyente';
      const key = `CLI_${name.toUpperCase()}`;
      const tot = Number(s.total || 0);
      const net = tot / (1 + settings.ivaRate / 100);
      const iva = tot - net;
      if (!grouped[key]) grouped[key] = { tipo: 'CLIENTE_CCF', nombre: name, doc: s.nrc || s.nit || 'N/A', docs: 0, neto: 0, iva: 0, total: 0 };
      grouped[key].docs += 1;
      grouped[key].neto += net;
      grouped[key].iva += iva;
      grouped[key].total += tot;
    });

    const headers = ['Tipo (Proveedor/Cliente)', 'Nombre / Razón Social', 'NIT / NRC', 'Cant. Documentos', 'Monto Neto ($)', 'IVA 13% ($)', 'Total Semestre ($)'];
    const rows = Object.values(grouped).map(g => [
      g.tipo,
      g.nombre,
      g.doc,
      String(g.docs),
      g.neto.toFixed(2),
      g.iva.toFixed(2),
      g.total.toFixed(2),
    ]);

    const csv = '\uFEFF' + [headers.join(','), ...rows.map(r => r.map(v => `"${v.replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Anexo_F987_${semLabel}_${filterYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: 'Anexo F-987 Exportado ✓',
      description: `Se generó Anexo_F987_${semLabel}_${filterYear}.csv con ${rows.length} registros consolidados.`,
    });
  };

  // Exportar Paquete Completo del Contador en 1 solo archivo Excel (.xlsx) con 6 hojas
  const handleExportAccountantPackage = async () => {
    setExportingPackage(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      // Hoja 1: Ventas a Consumidor Final (CF)
      const cfRows = filteredSalesCF.map((s, idx) => {
        const net = Number(s.total || 0) / (1 + settings.ivaRate / 100);
        const iva = Number(s.total || 0) - net;
        return {
          'No.': idx + 1,
          'Fecha': s.timestamp ? new Date(s.timestamp).toLocaleDateString() : '',
          'Documento': s.id || 'N/A',
          'Cliente': s.customer || 'Consumidor Final',
          'Gravado Neto ($)': Number(net.toFixed(2)),
          'IVA 13% ($)': Number(iva.toFixed(2)),
          'Total ($)': Number((s.total || 0).toFixed(2)),
        };
      });
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(cfRows.length > 0 ? cfRows : [{ Nota: 'Sin ventas CF en este período' }]),
        '1_Ventas_CF'
      );

      // Hoja 2: Ventas a Contribuyentes (CCF)
      const ccfRows = filteredSalesCCF.map((s, idx) => {
        const net = Number(s.total || 0) / (1 + settings.ivaRate / 100);
        const iva = Number(s.total || 0) - net;
        const ret = net >= 100 ? net * 0.01 : 0;
        return {
          'No.': idx + 1,
          'Fecha': s.timestamp ? new Date(s.timestamp).toLocaleDateString() : '',
          'Documento': s.id || 'N/A',
          'Cliente': s.customer || 'Contribuyente',
          'NRC': s.nrc || 'N/A',
          'Gravado Neto ($)': Number(net.toFixed(2)),
          'IVA 13% ($)': Number(iva.toFixed(2)),
          'Retencion 1% ($)': Number(ret.toFixed(2)),
          'Total ($)': Number((s.total || 0).toFixed(2)),
        };
      });
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(ccfRows.length > 0 ? ccfRows : [{ Nota: 'Sin ventas CCF en este período' }]),
        '2_Ventas_CCF'
      );

      // Hoja 3: Libro de Compras
      const purchaseRows = filteredPurchases.map((p, idx) => {
        const net = Number(p.total || 0) / (1 + settings.ivaRate / 100);
        const iva = Number(p.total || 0) - net;
        return {
          'No.': idx + 1,
          'Fecha': (p.timestamp || p.date) ? new Date(p.timestamp || p.date).toLocaleDateString() : '',
          'Proveedor': p.supplier || p.provider || 'Proveedor',
          'NRC': p.nrc || 'N/A',
          'Compra Gravada ($)': Number(net.toFixed(2)),
          'IVA Credito 13% ($)': Number(iva.toFixed(2)),
          'Total ($)': Number((p.total || 0).toFixed(2)),
        };
      });
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(purchaseRows.length > 0 ? purchaseRows : [{ Nota: 'Sin compras registradas en este período' }]),
        '3_Compras_CCF'
      );

      // Hoja 4: Resumen F-07 y F-14
      const mhSummaryRows = [
        { Concepto: 'Período Fiscal', Valor: `${filterMonth}/${filterYear}` },
        { Concepto: 'Ingresos Totales del Período ($)', Valor: Number(activeIncome.toFixed(2)) },
        { Concepto: 'Costos y Gastos Totales ($)', Valor: Number(activeExpenses.toFixed(2)) },
        { Concepto: 'Margen Neto Global ($)', Valor: Number(grossProfit.toFixed(2)) },
        { Concepto: 'IVA Débito Fiscal - Ventas (13%) ($)', Valor: Number(totalDebitFiscal.toFixed(2)) },
        { Concepto: 'IVA Crédito Fiscal - Compras (13%) ($)', Valor: Number(totalCreditFiscal.toFixed(2)) },
        { Concepto: 'Saldo F-07 (+ a Pagar / - Remanente) ($)', Valor: Number(f07TaxBalance.toFixed(2)) },
        { Concepto: `Pago a Cuenta F-14 (${settings.pagoCuentaRate}%) ($)`, Valor: Number(f14PagoCuenta.toFixed(2)) },
        { Concepto: 'Total F-14 con Retenciones ($)', Valor: Number(f14Total.toFixed(2)) },
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mhSummaryRows), '4_Resumen_F07_F14');

      // Hoja 5: Balance de Comprobación
      const trialRows = trialBalanceAccounts.map(a => ({
        'Código': a.code,
        'Cuenta': a.name,
        'Grupo': a.group,
        'Debe ($)': Number((a.debit || 0).toFixed(2)),
        'Haber ($)': Number((a.credit || 0).toFixed(2)),
        'Saldo Final ($)': Number((a.finalBalance || 0).toFixed(2)),
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(trialRows), '5_Balance_Comprobacion');

      // Hoja 6: Balance General
      const bsRows = [
        ...balanceSheetData.assets.map(a => ({ Seccion: 'ACTIVO', Codigo: a.code, Cuenta: a.name, Saldo: Number(a.finalBalance.toFixed(2)) })),
        { Seccion: 'TOTAL ACTIVO', Codigo: '', Cuenta: 'Total Activos', Saldo: Number(balanceSheetData.totalAssets.toFixed(2)) },
        ...balanceSheetData.liabilities.map(a => ({ Seccion: 'PASIVO', Codigo: a.code, Cuenta: a.name, Saldo: Number(a.finalBalance.toFixed(2)) })),
        { Seccion: 'TOTAL PASIVO', Codigo: '', Cuenta: 'Total Pasivos', Saldo: Number(balanceSheetData.totalLiabilities.toFixed(2)) },
        ...balanceSheetData.equity.map(a => ({ Seccion: 'PATRIMONIO', Codigo: a.code, Cuenta: a.name, Saldo: Number(a.finalBalance.toFixed(2)) })),
        { Seccion: 'PATRIMONIO', Codigo: '3999', Cuenta: 'Resultado del Ejercicio (Período)', Saldo: Number(balanceSheetData.periodResult.toFixed(2)) },
        { Seccion: 'TOTAL PASIVO + PATRIMONIO', Codigo: '', Cuenta: 'Total Pasivo + Patrimonio', Saldo: Number(balanceSheetData.totalLiabilitiesAndEquity.toFixed(2)) },
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bsRows), '6_Balance_General');

      const fileName = `Paquete_Contador_${filterMonth}_${filterYear}.xlsx`;
      XLSX.writeFile(wb, fileName);
      toast({
        title: 'Paquete Contador Exportado ✓',
        description: `Se descargó ${fileName} con 6 hojas listas para revisión y declaración MH.`,
      });
    } catch (err) {
      console.error('Error exportando Paquete Contador:', err);
      toast({
        variant: 'destructive',
        title: 'Error al exportar',
        description: 'No se pudo generar el archivo Excel del contador.',
      });
    } finally {
      setExportingPackage(false);
    }
  };

  // Imprimir Listado Oficial de Facturas por Tipo de Impuesto + Cuadro Resumen del período seleccionado
  const handlePrintTaxTypeSummary = async () => {
    try {
      const branding = await loadPrintBranding('billing');
      const yearNum = Number(filterYear) || new Date().getFullYear();
      const monthNum = filterMonth === 'ALL' ? 1 : Number(filterMonth) || (new Date().getMonth() + 1);
      const lastDay = filterMonth === 'ALL'
        ? `${yearNum}-12-31`
        : `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(new Date(yearNum, monthNum, 0).getDate()).padStart(2, '0')}`;
      const firstDay = filterMonth === 'ALL'
        ? `${yearNum}-01-01`
        : `${yearNum}-${String(monthNum).padStart(2, '0')}-01`;

      const startMs = new Date(`${firstDay}T00:00:00`).getTime();
      const endMs = new Date(`${lastDay}T23:59:59.999`).getTime();
      const ivaDiv = 1 + (settings.ivaRate || 13) / 100;

      const rows: TaxTypeDocumentRow[] = [];

      // 1. Abonos / Recuperaciones desde journal
      for (const j of journal || []) {
        const desc = String(j.description || '').toUpperCase();
        if (desc.includes('CIERRE DIARIO DE CAJA') || desc.includes('ARQUEO')) continue;
        if (!desc.includes('ABONO') && !desc.includes('COBRO') && !desc.includes('RECUPERAC')) continue;
        const ts = j.created_at ? new Date(j.created_at).getTime() : 0;
        if (ts < startMs || ts > endMs) continue;
        const amt = Number(j.amount || 0);
        if (!(amt > 0)) continue;
        const dl = String(j.description || '').toLowerCase();
        const isCheque = dl.includes('cheque');
        const isCardTrans = dl.includes('transfer') || dl.includes('tarjeta') || dl.includes('pos') || dl.includes('banco');
        const isCash = !isCheque && !isCardTrans;
        const neto = Number((amt / ivaDiv).toFixed(2));
        const iva = Number((amt - neto).toFixed(2));
        const docMatch = String(j.description || '').match(/\[([^\]]+)\]/);
        rows.push({
          group: 'ABONO',
          customerName: String(j.description || 'Abono').slice(0, 34),
          nrcOrNit: '',
          dateStr: j.created_at ? new Date(j.created_at).toLocaleDateString('es-SV') : firstDay,
          documentNumber: docMatch ? docMatch[1] : `AB-${String(j.id || '').slice(0, 6)}`,
          neto,
          impuesto: iva,
          exento: 0,
          noSujeto: 0,
          percRet: 0,
          total: amt,
          credito: 0,
          efectivo: isCash ? amt : 0,
          tarjetaTransferencia: isCardTrans ? amt : 0,
          cheque: isCheque ? amt : 0,
          isNull: false,
        });
      }

      // 2. Ventas CCF y CF filtradas del período
      const mapSale = (s: any, group: 'CCF' | 'CF'): TaxTypeDocumentRow => {
        const total = Number(s.total || 0);
        const neto = Number((total / ivaDiv).toFixed(2));
        const iva = Number((total - neto).toFixed(2));
        const statusRaw = String(s.status || '').toUpperCase();
        const isNull = statusRaw.includes('ANUL') || statusRaw.includes('NUL');
        const pm = String(s.payment_method || s.paymentMethod || 'Efectivo').toLowerCase();
        const isCredit = pm.includes('crédito') || pm.includes('credito') || statusRaw === 'PENDIENTE';
        const isCheque = !isCredit && pm.includes('cheque');
        const isCardTrans = !isCredit && !isCheque && (pm.includes('tarjeta') || pm.includes('transfer') || pm.includes('pos') || pm.includes('depósito'));
        const isCash = !isCredit && !isCheque && !isCardTrans;
        return {
          group,
          customerName: String(s.customer || (group === 'CCF' ? 'Contribuyente' : 'Consumidor Final')),
          nrcOrNit: s.nrc || s.customer_nrc || '',
          dateStr: s.timestamp ? new Date(s.timestamp).toLocaleDateString('es-SV') : firstDay,
          documentNumber: String(s.correlative || s.id?.slice(0, 10) || 'S/N'),
          neto,
          impuesto: iva,
          exento: 0,
          noSujeto: 0,
          percRet: 0,
          total,
          credito: isCredit ? total : 0,
          efectivo: isCash ? total : 0,
          tarjetaTransferencia: isCardTrans ? total : 0,
          cheque: isCheque ? total : 0,
          isNull,
        };
      };

      for (const s of filteredSalesCCF) rows.push(mapSale(s, 'CCF'));
      for (const s of filteredSalesCF) rows.push(mapSale(s, 'CF'));

      const html = buildSalesByTaxTypeReportHtml({
        branding,
        stationName: 'Consolidado',
        dateFrom: firstDay,
        dateTo: lastDay,
        rows,
      });
      printHtmlDocument(html, `Listado_Facturas_Impuesto_${filterMonth}_${filterYear}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message || 'No se pudo generar el listado.' });
    }
  };

  // Guardar clasificación Renta MH (4 códigos obligatorios) por documento
  const handleSaveRowMhClassification = async () => {
    if (!editingClsDoc) return;
    setSavingCls(true);
    try {
      const updated = await saveMhRentClassificationOverride(
        editingClsDoc.id,
        editingClsDoc.cls,
        mhClassifications
      );
      setMhClassifications(updated);
      setEditingClsDoc(null);
      toast({
        title: 'Clasificación Renta MH guardada ✓',
        description: `Códigos ${editingClsDoc.cls.tipoOperacion}-${editingClsDoc.cls.clasificacion}-${editingClsDoc.cls.sector}-${editingClsDoc.cls.tipoCostoGasto} aplicados para el CSV DGII.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar clasificación',
        description: err?.message || 'No se pudo actualizar la clasificación MH.',
      });
    } finally {
      setSavingCls(false);
    }
  };

  // Descargar CSV Oficial DGII (delimitado por ';', sin fila de encabezados, con 4 columnas Renta)
  const handleDownloadDgiiOfficialCsv = (kind: 'anexo1' | 'anexo2' | 'anexo3' | 'anexo5' | 'f14') => {
    const ym = `${filterYear}_${filterMonth}`;
    let csv = '';
    let filename = '';
    let label = '';

    if (kind === 'anexo1') {
      csv = buildDgiiAnexo1VentasCcfCsv({ salesCcf: filteredSalesCCF, ivaRate: settings.ivaRate });
      filename = `DGII_F07_Anexo1_VentasCCF_${ym}.csv`;
      label = `Anexo 1 · Ventas CCF (${filteredSalesCCF.length} filas)`;
    } else if (kind === 'anexo2') {
      csv = buildDgiiAnexo2VentasCfCsv({ salesCf: filteredSalesCF });
      filename = `DGII_F07_Anexo2_VentasCF_${ym}.csv`;
      label = `Anexo 2 · Ventas CF (${filteredSalesCF.length} filas)`;
    } else if (kind === 'anexo3') {
      csv = buildDgiiAnexo3ComprasCsv({
        purchases: filteredPurchases,
        ivaRate: settings.ivaRate,
        classificationsMap: mhClassifications,
      });
      filename = `DGII_F07_Anexo3_Compras_${ym}.csv`;
      label = `Anexo 3 · Compras + Consumos (${filteredPurchases.length} filas)`;
    } else if (kind === 'anexo5') {
      csv = buildDgiiAnexo5SujetoExcluidoCsv({
        fseDocs: filteredFseDocs,
        classificationsMap: mhClassifications,
      });
      filename = `DGII_F07_Anexo5_SujetosExcluidos_${ym}.csv`;
      label = `Anexo 5 · Sujetos Excluidos DTE-14 (${filteredFseDocs.length} filas)`;
    } else {
      csv = buildDgiiF14RetencionesCsv({
        fseDocs: filteredFseDocs,
        payrollDetails: payrollMonthData.details,
        periodYm: `${filterYear}-${filterMonth}`,
      });
      filename = `DGII_F14_RetencionesISR_${ym}.csv`;
      label = `F-14 · Retenciones ISR (${payrollMonthData.details.length} planilla + ${filteredFseDocs.length} FSE)`;
    }

    if (!csv.trim()) {
      toast({
        title: 'Sin registros para el período',
        description: `No existen documentos en ${filterMonth}/${filterYear} para ${label}.`,
      });
      return;
    }

    downloadDgiiCsvFile(filename, csv);
    toast({
      title: 'CSV Oficial DGII Generado ✓',
      description: `${filename} · Delimitado por ";" sin encabezados, listo para subir al portal MH.`,
    });
  };

  // Exportar anexo CSV
  const handleExportCSV = (type: 'vcf' | 'vc' | 'compras' | 'fse') => {
    let headers: string[] = [];
    let rows: string[][] = [];
    let fileName = '';

    if (type === 'vcf') {
      fileName = `Libro_Ventas_Consumidor_${filterMonth}_${filterYear}.csv`;
      headers = ['No. Correlativo', 'Fecha', 'Documento', 'Cliente', 'Exento', 'Gravado Neto', 'IVA 13%', 'Total'];
      rows = filteredSalesCF.map((s, idx) => [
        (idx + 1).toString(),
        new Date(s.timestamp).toLocaleDateString(),
        s.id || 'N/A',
        s.customer || 'Consumidor Final',
        '0.00',
        (s.total / 1.13).toFixed(2),
        (s.total - (s.total / 1.13)).toFixed(2),
        s.total.toFixed(2)
      ]);
    } else if (type === 'vc') {
      fileName = `Libro_Ventas_Contribuyentes_${filterMonth}_${filterYear}.csv`;
      headers = ['No.', 'Fecha', 'Documento', 'Cliente', 'NRC', 'Gravado Neto', 'IVA 13%', 'IVA Retenido (1%)', 'Total'];
      rows = filteredSalesCCF.map((s, idx) => {
        const net = s.total / 1.13;
        const retention = net >= 100 ? (net * 0.01).toFixed(2) : '0.00';
        return [
          (idx + 1).toString(),
          new Date(s.timestamp).toLocaleDateString(),
          s.id || 'N/A',
          s.customer || 'Contribuyente',
          s.nrc || 'N/A',
          net.toFixed(2),
          (s.total - net).toFixed(2),
          retention,
          s.total.toFixed(2)
        ];
      });
    } else if (type === 'fse') {
      fileName = `Anexo5_Sujetos_Excluidos_${filterMonth}_${filterYear}.csv`;
      headers = ['No.', 'Fecha', 'Documento DTE-14', 'Sujeto Excluido', 'DUI/NIT', 'Monto Operación', 'Retención 10% ISR', 'Clasificación MH'];
      rows = filteredFseDocs.map((d: any, idx: number) => {
        const cls =
          mhClassifications[String(d.id)] ||
          inferDefaultRentClassification({ sourceType: 'SUJETO_EXCLUIDO' });
        return [
          (idx + 1).toString(),
          d.createdAt ? new Date(d.createdAt).toLocaleDateString() : '',
          d.numeroControl || d.codigoGeneracion || d.id || 'DTE-14',
          d.entityName || 'Sujeto Excluido',
          d.entityDoc || 'N/A',
          Number(d.total || 0).toFixed(2),
          Number(d.retention || 0).toFixed(2),
          `${cls.tipoOperacion}-${cls.clasificacion}-${cls.sector}-${cls.tipoCostoGasto}`,
        ];
      });
    } else {
      fileName = `Libro_Compras_${filterMonth}_${filterYear}.csv`;
      headers = ['No.', 'Fecha', 'Proveedor', 'NRC', 'Compras Gravadas', 'IVA Crédito 13%', 'IVA Retenido Sufrido', 'Total', 'Clasificación MH'];
      rows = filteredPurchases.map((p: any, idx) => {
        const net = typeof p.explicitNet === 'number' ? p.explicitNet : p.total / 1.13;
        const iva = typeof p.explicitIva === 'number' ? p.explicitIva : p.total - net;
        const retention = net >= 100 && settings.taxProfile === 'Gran Contribuyente' ? (net * 0.01).toFixed(2) : '0.00';
        const cls =
          mhClassifications[String(p.id)] ||
          p.mhClassification ||
          inferDefaultRentClassification({
            sourceType: p.isUtilityBill ? 'CONSUMO_SERVICIO' : 'COMPRA_MERCADERIA',
            category: p.utilityCategory,
          });
        return [
          (idx + 1).toString(),
          new Date(p.timestamp || p.date).toLocaleDateString(),
          p.supplier || p.provider || 'Proveedor',
          p.nrc || 'N/A',
          net.toFixed(2),
          iva.toFixed(2),
          retention,
          p.total.toFixed(2),
          `${cls.tipoOperacion}-${cls.clasificacion}-${cls.sector}-${cls.tipoCostoGasto}`,
        ];
      });
    }

    const csvContent = "\uFEFF" + [headers.join(','), ...rows.map(r => r.map(val => `"${val.replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", fileName);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast({ title: "Libro Exportado", description: `Archivo guardado como ${fileName}` });
  };

  return (
    <div className="min-h-screen bg-transparent p-3 sm:p-5 md:p-7">
      {/* Header */}
      <div className="max-w-7xl mx-auto exec-glass-shell rounded-3xl p-4 sm:px-6 flex flex-col md:flex-row items-start md:items-center justify-between mb-6 gap-4 relative z-10">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" className="rounded-full bg-card border-border shadow-sm shadow-sm border border-slate-100 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-muted" onClick={() => router.push('/')}>
            <ArrowLeft className="text-foreground" size={20} />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl md:text-2xl font-black text-foreground font-headline tracking-tight">Finanzas & Contabilidad</h1>
              <Badge variant="secondary" className="bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 text-[9px] font-bold border border-blue-100 dark:border-blue-900/50 px-2 h-5">
                {settings.accountingLevel === 'Avanzado' ? 'CONTABILIDAD COMPLETA' : 'CONTABILIDAD SIMPLIFICADA'}
              </Badge>
            </div>
            <p className="text-slate-400 text-xs md:text-sm">Control fiscal salvadoreño, libro diario parametrizable, rentabilidad de productos y licitaciones</p>
          </div>
        </div>
        
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <ModuleManualButton moduleKey="accounting" />
          <ModeToggle />
          <Button
            type="button"
            variant="outline"
            onClick={handlePrintTaxTypeSummary}
            className="rounded-xl text-xs h-10 font-bold gap-1.5 border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/30 dark:text-indigo-300 dark:hover:bg-indigo-950/60"
            title="Imprimir Listado de Facturas por Tipo de Impuesto (Abonos, CCF, CF + Cuadro Resumen)"
          >
            <Printer size={14} />
            <span>Listado Impuestos</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={exportingPackage}
            onClick={handleExportAccountantPackage}
            className="rounded-xl text-xs h-10 font-bold gap-1.5 border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
            title="Descarga en 1 archivo Excel (.xlsx) los 3 Libros de IVA, F-07/F-14, Balance de Comprobación y Balance General"
          >
            {exportingPackage ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
            <span>Paquete Contador (.xlsx)</span>
          </Button>
          <AccountingAiAssistant
            context={aiLiveContext}
            branchId={branches[0]?.id || null}
            onJournalPosted={loadAccountingData}
          />
          {settings.accountingLevel === 'Avanzado' ? (
            <Button className="flex-1 md:flex-none bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs h-10 font-bold shadow-md shadow-blue-200" onClick={() => setIsAdvancedModalOpen(true)}>
              <Plus size={14} className="mr-1 md:mr-2" /> Nueva Partida Diario
            </Button>
          ) : (
            <Button className="flex-1 md:flex-none bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs h-10 font-bold shadow-md shadow-blue-200" onClick={() => setIsJournalModalOpen(true)}>
              <Plus size={14} className="mr-1 md:mr-2" /> Nuevo Asiento Simple
            </Button>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto space-y-6 relative z-10">
        
        {/* Selector de Canal + Período Tributario Activo */}
        <div className="exec-glass-card flex flex-col lg:flex-row items-start lg:items-center justify-between p-4 md:p-5 rounded-3xl gap-4 transition-all duration-300">
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="flex items-center gap-2">
              <Calendar size={15} className="text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Mes Tributario:
              </span>
            </div>
            <Select value={filterMonth} onValueChange={setFilterMonth}>
              <SelectTrigger className="w-32 h-9 text-xs font-bold rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 12 }, (_, i) => (
                  <SelectItem key={i + 1} value={(i + 1).toString().padStart(2, '0')} className="text-xs font-semibold">
                    {new Date(2026, i, 1).toLocaleString('es', { month: 'long' }).toUpperCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterYear} onValueChange={setFilterYear}>
              <SelectTrigger className="w-24 h-9 text-xs font-bold rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2025" className="text-xs">2025</SelectItem>
                <SelectItem value="2026" className="text-xs">2026</SelectItem>
                <SelectItem value="2027" className="text-xs">2027</SelectItem>
              </SelectContent>
            </Select>
            <Badge
              className={
                isCurrentPeriodClosed
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-0 text-[10px] font-black px-2.5 py-1'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border-0 text-[10px] font-black px-2.5 py-1'
              }
            >
              {isCurrentPeriodClosed ? `🔒 Cerrado (${filterMonth}/${filterYear})` : `🔓 Abierto (${filterMonth}/${filterYear})`}
            </Badge>
            <Button
              type="button"
              size="sm"
              disabled={togglingClose}
              variant={isCurrentPeriodClosed ? 'outline' : 'secondary'}
              onClick={handleTogglePeriodClose}
              className="rounded-xl h-8 text-[11px] font-bold gap-1.5"
              title="Bloquear o reabrir el mes tributario seleccionado"
            >
              {isCurrentPeriodClosed ? <Unlock size={13} /> : <Lock size={13} />}
              {isCurrentPeriodClosed ? 'Reabrir Mes' : 'Cerrar Mes'}
            </Button>
          </div>
          <div className="flex bg-slate-100 dark:bg-slate-950 p-1 rounded-2xl w-full lg:w-auto">
            <Button 
              variant={selectedChannel === 'consolidado' ? 'default' : 'ghost'} 
              size="sm" 
              className={`flex-1 sm:flex-none rounded-xl text-xs h-9 font-bold px-4 transition-all duration-200 ${
                selectedChannel === 'consolidado' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`} 
              onClick={() => setSelectedChannel('consolidado')}
            >
              Consolidado
            </Button>
            <Button 
              variant={selectedChannel === 'estandar' ? 'default' : 'ghost'} 
              size="sm" 
              className={`flex-1 sm:flex-none rounded-xl text-xs h-9 font-bold px-4 transition-all duration-200 ${
                selectedChannel === 'estandar' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`} 
              onClick={() => setSelectedChannel('estandar')}
            >
              Caja / Retail
            </Button>
            <Button 
              variant={selectedChannel === 'institucional' ? 'default' : 'ghost'} 
              size="sm" 
              className={`flex-1 sm:flex-none rounded-xl text-xs h-9 font-bold px-4 transition-all duration-200 ${
                selectedChannel === 'institucional' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`} 
              onClick={() => setSelectedChannel('institucional')}
            >
              Licitaciones / Proyectos
            </Button>
          </div>
        </div>

        {/* KPI Panel */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          <Card className="bg-card border-border shadow-sm rounded-2xl p-5">
            <div className="flex justify-between items-start mb-4">
              <div className="p-2 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 rounded-xl"><TrendingUp size={18} /></div>
              <Badge variant="outline" className="text-[9px] text-emerald-600 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-900/50">Unificado</Badge>
            </div>
            <p className="text-[10px] font-black uppercase text-slate-400 dark:text-muted-foreground tracking-wider">Ingresos Totales (ERP+Inst.)</p>
            <p className="text-2xl font-black text-foreground">${activeIncome.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</p>
          </Card>

          <Card className="bg-card border-border shadow-sm rounded-2xl p-5">
            <div className="flex justify-between items-start mb-4">
              <div className="p-2 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 rounded-xl"><TrendingDown size={18} /></div>
              <Badge variant="outline" className="text-[9px] text-rose-600 dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/20 border-rose-100 dark:border-rose-900/50">Consolidado</Badge>
            </div>
            <p className="text-[10px] font-black uppercase text-slate-400 dark:text-muted-foreground tracking-wider">Costos Totales (ERP+Inst.)</p>
            <p className="text-2xl font-black text-foreground">${activeExpenses.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</p>
          </Card>

          <Card className={`border shadow-sm rounded-2xl p-5 text-white ${grossProfit >= 0 ? 'bg-blue-600 dark:bg-blue-900/90 shadow-lg border-blue-600 dark:border-blue-800' : 'bg-rose-600 dark:bg-rose-900/90 shadow-lg border-rose-600 dark:border-rose-800'}`}>
            <div className="flex justify-between items-start mb-4">
              <div className="p-2 bg-white/10 rounded-xl"><Scale size={18} /></div>
              <Badge variant="outline" className="text-[9px] text-white border-white/20 uppercase font-black">Utilidad</Badge>
            </div>
            <p className="text-[10px] font-black uppercase opacity-75 tracking-wider">Margen Neto Global</p>
            <p className="text-2xl font-black">${grossProfit.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</p>
          </Card>

          <Card className="bg-card border border-border shadow-sm rounded-2xl p-5 text-foreground">
            <div className="flex justify-between items-start mb-4">
              <div className="p-2 bg-blue-50 dark:bg-blue-950/30 rounded-xl"><Percent size={18} className="text-blue-600 dark:text-blue-400" /></div>
              <Badge variant="outline" className="text-[9px] text-blue-400 border-blue-800 bg-blue-950/20">{settings.ivaRate}% IVA</Badge>
            </div>
            <p className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">Pago a Cuenta Est.</p>
            <p className="text-2xl font-black text-blue-400">${f14PagoCuenta.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</p>
          </Card>
        </div>

        {/* MÓDULO PRINCIPAL CON PESTAÑAS (ORDEN CRONOLÓGICO DE 6 PASOS PARA AUXILIAR CONTABLE) */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="exec-glass-card p-1.5 rounded-3xl flex-wrap h-auto w-full justify-start gap-1 overflow-x-auto no-scrollbar">
            {config?.['accounting_diario'] !== false && isTabVisible('contab_diario') && (
              <TabsTrigger value="diario" className="rounded-xl px-4 py-2 font-bold data-[state=active]:bg-blue-600 data-[state=active]:text-white dark:data-[state=active]:text-white text-xs md:text-sm text-slate-600 dark:text-slate-400">
                <FileText size={14} className="mr-1.5"/> 1. Libro Diario
              </TabsTrigger>
            )}
            {config?.['accounting_caja-chica'] !== false && (
              <TabsTrigger value="caja-chica" className="rounded-xl px-4 py-2 font-bold data-[state=active]:bg-blue-600 data-[state=active]:text-white dark:data-[state=active]:text-white text-xs md:text-sm text-slate-600 dark:text-slate-400">
                <Briefcase size={14} className="mr-1.5"/> 2. Caja Chica y Consumos
              </TabsTrigger>
            )}
            {config?.['accounting_auditoria'] !== false && (
              <TabsTrigger value="auditoria" className="rounded-xl px-4 py-2 font-bold data-[state=active]:bg-indigo-600 data-[state=active]:text-white dark:data-[state=active]:text-white text-xs md:text-sm text-slate-600 dark:text-slate-400">
                <FileSearch size={14} className="mr-1.5"/> 3. Auditoría
              </TabsTrigger>
            )}
            {(isTabVisible('contab_libros_iva') || isTabVisible('contab_centro_mh')) &&
              (config?.['accounting_libros_iva'] !== false ||
                config?.['accounting_mh_forms'] !== false ||
                config?.['accounting_tributario'] !== false) && (
              <button
                type="button"
                onClick={() => {
                  if (!['libros_iva', 'mh_forms', 'tributario', 'sandbox_mh', 'monitor_dte', 'otros_dte'].includes(activeTab)) {
                    setActiveTab(isTabVisible('contab_libros_iva') ? 'libros_iva' : 'sandbox_mh');
                  }
                }}
                className={`inline-flex items-center justify-center whitespace-nowrap rounded-xl px-4 py-2 font-bold text-xs md:text-sm transition-all ${
                  ['libros_iva', 'mh_forms', 'tributario', 'sandbox_mh', 'monitor_dte', 'otros_dte'].includes(activeTab)
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-foreground'
                }`}
              >
                <Percent size={14} className="mr-1.5" /> 4. Hacienda e IVA (MH)
              </button>
            )}
            {config?.['accounting_balance-comprobacion'] !== false && (
              <TabsTrigger value="balance-comprobacion" className="rounded-xl px-4 py-2 font-bold data-[state=active]:bg-blue-600 data-[state=active]:text-white dark:data-[state=active]:text-white text-xs md:text-sm text-slate-600 dark:text-slate-400">
                <Scale size={14} className="mr-1.5"/> 5. Balance Comprobación
              </TabsTrigger>
            )}
            {(config?.['accounting_pnl'] !== false || config?.['accounting_rentabilidad'] !== false) && (
              <button
                type="button"
                onClick={() => {
                  if (!['pnl', 'rentabilidad', 'balance-general', 'activos-cierre'].includes(activeTab)) {
                    setActiveTab('pnl');
                  }
                }}
                className={`inline-flex items-center justify-center whitespace-nowrap rounded-xl px-4 py-2 font-bold text-xs md:text-sm transition-all ${
                  ['pnl', 'rentabilidad', 'balance-general', 'activos-cierre'].includes(activeTab)
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-foreground'
                }`}
              >
                <BarChart3 size={14} className="mr-1.5" /> 6. Resultados y Rentabilidad
              </button>
            )}
            {config?.['accounting_settings'] !== false && (
              <TabsTrigger value="settings" className="ml-auto rounded-xl px-3.5 py-2 font-bold data-[state=active]:bg-slate-800 data-[state=active]:text-white dark:data-[state=active]:bg-slate-700 text-xs text-slate-500 dark:text-slate-400">
                <Settings size={14} className="mr-1.5"/> Ajustes ERP
              </TabsTrigger>
            )}
          </TabsList>

          {/* Barra guía compacta de 1 línea para el Auxiliar Contable */}
          <div className="exec-glass-card flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <Badge variant="secondary" className="bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-bold text-[10px] shrink-0">
                {activeStepGuide.badge}
              </Badge>
              <span className="text-slate-600 dark:text-slate-300 truncate sm:whitespace-normal">
                {activeStepGuide.text}
              </span>
            </div>
          </div>

          {/* Sub-barra unificada para 6. Resultados y Rentabilidad */}
          {['pnl', 'rentabilidad', 'balance-general', 'activos-cierre'].includes(activeTab) && (
            <div className="exec-glass-card flex flex-wrap items-center gap-1.5 p-1.5 rounded-full w-fit">
              {config?.['accounting_pnl'] !== false && (
                <Button
                  type="button"
                  size="sm"
                  variant={activeTab === 'pnl' ? 'default' : 'ghost'}
                  onClick={() => setActiveTab('pnl')}
                  className="rounded-xl h-8 text-xs font-bold gap-1.5"
                >
                  <BarChart3 size={13} /> 1. Estado de Resultados (P&L)
                </Button>
              )}
              {config?.['accounting_rentabilidad'] !== false && (
                <Button
                  type="button"
                  size="sm"
                  variant={activeTab === 'rentabilidad' ? 'default' : 'ghost'}
                  onClick={() => setActiveTab('rentabilidad')}
                  className="rounded-xl h-8 text-xs font-bold gap-1.5"
                >
                  <PieChart size={13} /> 2. Rentabilidad & Márgenes
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant={activeTab === 'balance-general' ? 'default' : 'ghost'}
                onClick={() => setActiveTab('balance-general')}
                className="rounded-xl h-8 text-xs font-bold gap-1.5"
              >
                <Scale size={13} /> 3. Balance General (Activo = Pasivo + Patrimonio)
              </Button>
              <Button
                type="button"
                size="sm"
                variant={activeTab === 'activos-cierre' ? 'default' : 'ghost'}
                onClick={() => setActiveTab('activos-cierre')}
                className="rounded-xl h-8 text-xs font-bold gap-1.5"
              >
                <Building2 size={13} /> 4. Activos Fijos y Cierre Anual
              </Button>
            </div>
          )}

          {/* Sub-barra unificada para Hacienda e IVA (MH) */}
          {['libros_iva', 'mh_forms', 'tributario', 'sandbox_mh', 'monitor_dte', 'otros_dte'].includes(activeTab) && (
            <div className="exec-glass-card flex flex-wrap items-center gap-1.5 p-1.5 rounded-full w-fit">
              {isTabVisible('contab_libros_iva') && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === 'libros_iva' ? 'default' : 'ghost'}
                    onClick={() => setActiveTab('libros_iva')}
                    className="rounded-xl h-8 text-xs font-bold gap-1.5"
                  >
                    <BookOpen size={13} /> 1. Libros de IVA
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === 'mh_forms' ? 'default' : 'ghost'}
                    onClick={() => setActiveTab('mh_forms')}
                    className="rounded-xl h-8 text-xs font-bold gap-1.5"
                  >
                    <Calculator size={13} /> 2. Declaración MH (F-07 / F-14)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === 'tributario' ? 'default' : 'ghost'}
                    onClick={() => setActiveTab('tributario')}
                    className="rounded-xl h-8 text-xs font-bold gap-1.5"
                  >
                    <Percent size={13} /> 3. Resumen Tributario
                  </Button>
                </>
              )}
              {isTabVisible('contab_centro_mh') && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === 'sandbox_mh' ? 'default' : 'ghost'}
                    onClick={() => setActiveTab('sandbox_mh')}
                    className="rounded-xl h-8 text-xs font-bold gap-1.5"
                  >
                    <ShieldCheck size={13} /> 4. Centro DTE / Hacienda MH
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === 'monitor_dte' ? 'default' : 'ghost'}
                    onClick={() => setActiveTab('monitor_dte')}
                    className="rounded-xl h-8 text-xs font-bold gap-1.5"
                  >
                    <Activity size={13} /> 5. Monitor Fiscal DTE
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="sm"
                variant={activeTab === 'otros_dte' ? 'default' : 'ghost'}
                onClick={() => setActiveTab('otros_dte')}
                className="rounded-xl h-8 text-xs font-bold gap-1.5"
              >
                <FileText size={13} /> 6. Otros DTE (FSE / Ret. / Exp.)
              </Button>
            </div>
          )}

          <TabsContent value="otros_dte" className="space-y-6 outline-none">
            <FiscalSpecialDocsTab />
          </TabsContent>

          {isTabVisible('contab_centro_mh') && (
            <>
              <TabsContent value="sandbox_mh" className="space-y-6 outline-none">
                <HaciendaSandboxPanel />
              </TabsContent>
              <TabsContent value="monitor_dte" className="space-y-6 outline-none">
                <FiscalMonitorDteTab />
              </TabsContent>
            </>
          )}

          <TabsContent value="diario" className="space-y-4 outline-none">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div className="flex flex-wrap gap-2 bg-card border-border shadow-sm p-1 rounded-xl">
                <Button variant={activeSubTab === 'movimientos' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold" onClick={() => setActiveSubTab('movimientos')}>
                  Movimientos Contables
                </Button>
                <Button variant={activeSubTab === 'mayor' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold text-blue-600 dark:text-blue-400" onClick={() => setActiveSubTab('mayor')}>
                  <BookOpen size={12} className="mr-1.5" /> Libro Mayor por Cuenta
                </Button>
                <Button variant={activeSubTab === 'catalogo' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold" onClick={() => setActiveSubTab('catalogo')}>
                  Catálogo de Cuentas Standard
                </Button>
              </div>

              {activeSubTab === 'movimientos' && (
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                  <Input placeholder="Buscar en el diario (descripción, cuentas)..." value={journalSearch} onChange={(e) => setJournalSearch(e.target.value)} className="pl-9 h-9 text-xs bg-card border-border shadow-sm rounded-xl border-slate-200 dark:border-border text-foreground" />
                </div>
              )}
            </div>

            {activeSubTab === 'movimientos' ? (
              <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-slate-50/70 dark:bg-muted/50 border-b border-slate-100 dark:border-border">
                      <TableRow>
                        <TableHead className="px-6 py-4 text-[10px] font-black uppercase text-slate-400 tracking-wider">Fecha</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Concepto / Cuenta</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Tipo / Registro</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Debe</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Haber</TableHead>
                        <TableHead className="w-16"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {journal?.length === 0 && sales?.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-16 text-slate-400 dark:text-muted-foreground text-xs italic">No hay partidas ni movimientos contables registrados.</TableCell>
                        </TableRow>
                      )}
                      
                      {(journal || []).filter(entry => {
                        if (!journalSearch.trim()) return true;
                        const term = journalSearch.toLowerCase();
                        const desc = (entry.description || '').toLowerCase();
                        const typ = (entry.type || '').toLowerCase();
                        const linesMatch = (entry.lines || []).some((l: any) => 
                          (l.accountCode || '').toLowerCase().includes(term) || 
                          (l.accountName || '').toLowerCase().includes(term)
                        );
                        return desc.includes(term) || typ.includes(term) || linesMatch;
                      }).map((entry: any) => {
                        const isAdv = entry.type === 'Avanzado';
                        return (
                          <React.Fragment key={entry.id}>
                            <TableRow className="bg-card border-border shadow-sm hover:bg-slate-50/50 dark:hover:bg-muted/20">
                              <TableCell className="px-6 py-4 text-xs font-medium text-slate-400 whitespace-nowrap">
                                {new Date(entry.timestamp).toLocaleDateString()}
                              </TableCell>
                              <TableCell className="py-4">
                                <span className="font-bold text-xs text-foreground block">{entry.description}</span>
                                {isAdv && (
                                  <span className="text-[9px] text-blue-500 font-bold block mt-0.5">Partida Diario de Doble Entrada</span>
                                )}
                              </TableCell>
                              <TableCell className="py-4">
                                <Badge variant="outline" className={`text-[9px] font-black h-5 uppercase px-2 ${
                                  entry.type === 'Ingreso' ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/50' :
                                  entry.type === 'Egreso' ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-900/50' :
                                  'bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/50'
                                }`}>
                                  {isAdv ? 'Partida' : entry.type}
                                </Badge>
                              </TableCell>
                              <TableCell className="py-4 font-black text-xs text-foreground">
                                {!isAdv ? (entry.type === 'Ingreso' ? `$${entry.amount.toFixed(2)}` : '-') : `$${entry.amount.toFixed(2)}`}
                              </TableCell>
                              <TableCell className="py-4 font-black text-xs text-foreground">
                                {!isAdv ? (entry.type === 'Egreso' ? `$${entry.amount.toFixed(2)}` : '-') : `$${entry.amount.toFixed(2)}`}
                              </TableCell>
                              <TableCell className="py-4 text-right px-6">
                                <div className="flex gap-1 justify-end">
                                  <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 dark:text-muted-foreground hover:text-blue-500" onClick={() => setSelectedAdvEntry(entry)}>
                                    <Eye size={13} />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 dark:text-muted-foreground hover:text-rose-600" onClick={() => handleDeleteEntry(entry.id)}>
                                    <Trash2 size={13} />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          </React.Fragment>
                        );
                      })}
                      
                      {settings.accountingLevel === 'Simplificado' && sales?.slice(0, 5).map((sale: any) => (
                        <TableRow key={sale.id} className="opacity-70 bg-slate-50/20 dark:bg-slate-950/20">
                          <TableCell className="px-6 py-3 text-xs text-slate-400 dark:text-muted-foreground">{new Date(sale.timestamp).toLocaleDateString()}</TableCell>
                          <TableCell className="py-3">
                            <span className="text-xs italic text-slate-400 block">Venta DTE: {sale.customer}</span>
                            <span className="text-[9px] text-slate-400 dark:text-muted-foreground font-bold block mt-0.5">Sincronizado de Ventas ({sale.docType})</span>
                          </TableCell>
                          <TableCell className="py-3"><Badge variant="outline" className="text-[8px] bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border-blue-100 dark:border-blue-900/50 h-4">AUTOMÁTICO</Badge></TableCell>
                          <TableCell className="py-3 font-black text-xs text-emerald-600 dark:text-emerald-400">+${sale.total.toFixed(2)}</TableCell>
                          <TableCell className="py-3 text-slate-400 dark:text-muted-foreground">-</TableCell>
                          <TableCell></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            ) : activeSubTab === 'mayor' ? (
              <AccountLedgerPanel
                journal={journal}
                catalog={catalogAccounts}
                initialAccountCode={selectedLedgerAccount}
              />
            ) : (
              <div className="space-y-4">
              {/* CATÁLOGO DE CUENTAS EDITABLE (NIIF PYMES) */}
              <Card className="bg-card border-border shadow-sm rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-foreground text-sm">Catálogo de Cuentas Editable (NIIF PYMES · El Salvador)</h3>
                    <p className="text-muted-foreground text-xs">
                      Crea subcuentas por banco, gasto o activo (ej. 1102.01 Banco Agrícola). Se reflejan automáticamente en Libro Diario, Mayor y Balance.
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] font-bold">
                    {catalogAccounts.filter((a) => a.active !== false).length} cuentas activas
                  </Badge>
                </div>

                {/* Formulario rápido para agregar cuenta / subcuenta */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-xl bg-muted/40 border border-border">
                  <Input
                    placeholder="Código (ej. 1102.01)"
                    value={newAccCode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewAccCode(val);
                      if (val.trim().length >= 1) {
                        setNewAccGroup(inferAccountGroupFromCode(val));
                      }
                    }}
                    className="sm:col-span-3 h-8 text-xs font-mono"
                  />
                  <Input
                    placeholder="Nombre de la cuenta o subcuenta..."
                    value={newAccName}
                    onChange={(e) => setNewAccName(e.target.value)}
                    className="sm:col-span-5 h-8 text-xs"
                  />
                  <select
                    value={newAccGroup}
                    onChange={(e) => setNewAccGroup(e.target.value as AccountGroup)}
                    className="sm:col-span-2 h-8 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    <option value="Activo">Activo</option>
                    <option value="Pasivo">Pasivo</option>
                    <option value="Patrimonio">Patrimonio</option>
                    <option value="Ingresos">Ingresos</option>
                    <option value="Costos">Costos</option>
                    <option value="Gastos">Gastos</option>
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingCatalog}
                    onClick={handleAddCatalogAccount}
                    className="sm:col-span-2 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    {savingCatalog ? <Loader2 size={13} className="animate-spin" /> : '+ Agregar'}
                  </Button>
                </div>

                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/30 border-b border-border">
                      <TableRow>
                        <TableHead className="w-32 text-[10px] font-black uppercase text-muted-foreground">Código</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-muted-foreground">Nombre de la Cuenta</TableHead>
                        <TableHead className="w-40 text-[10px] font-black uppercase text-muted-foreground">Rubro Contable</TableHead>
                        <TableHead className="w-28 text-center text-[10px] font-black uppercase text-muted-foreground">Estado</TableHead>
                        <TableHead className="w-28 text-right text-[10px] font-black uppercase text-muted-foreground">Acción</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {catalogAccounts.map((acc) => (
                        <TableRow key={acc.code} className={`hover:bg-muted/20 ${acc.active === false ? 'opacity-50' : ''}`}>
                          <TableCell className="font-mono text-xs font-bold text-foreground">{acc.code}</TableCell>
                          <TableCell className="text-xs font-semibold text-foreground">
                            {acc.name}
                            {acc.isCustom && (
                              <Badge variant="outline" className="ml-2 text-[9px] border-indigo-500/40 text-indigo-600 dark:text-indigo-400">
                                Personalizada
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge className={`text-[9px] font-black uppercase h-5 ${
                              acc.group === 'Activo' ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50' :
                              acc.group === 'Pasivo' ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50' :
                              acc.group === 'Patrimonio' ? 'bg-purple-50 dark:bg-purple-950/30 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-900/50' :
                              acc.group === 'Ingresos' ? 'bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-900/50' :
                              acc.group === 'Costos' ? 'bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-900/50' :
                              'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50'
                            }`}>{acc.group}</Badge>
                          </TableCell>
                          <TableCell className="text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleCatalogAccount(acc.code)}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                acc.active === false
                                  ? 'bg-muted text-muted-foreground border-border'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                              }`}
                            >
                              {acc.active === false ? 'Inactiva' : 'Activa'}
                            </button>
                          </TableCell>
                          <TableCell className="text-right">
                            {acc.isCustom ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDeleteCustomAccount(acc.code)}
                                className="h-7 px-2 text-[10px] text-rose-600 hover:bg-rose-500/10"
                              >
                                Eliminar
                              </Button>
                            ) : (
                              <span className="text-[10px] text-muted-foreground">Base NIIF</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Card>

              {/* CENTROS DE COSTO TRANSVERSALES */}
              <Card className="bg-card border-border shadow-sm overflow-hidden">
                <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-muted/20">
                  <div>
                    <h3 className="font-bold text-foreground text-sm">Centros de Costo</h3>
                    <p className="text-xs text-muted-foreground">
                      Clasifica partidas contables, gastos y operaciones por área o unidad de negocio.
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[11px] font-mono">
                    {costCenters.filter((c) => c.active).length} activos
                  </Badge>
                </div>
                <div className="p-4 border-b border-border grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <Input
                    value={newCcCode}
                    onChange={(e) => setNewCcCode(e.target.value.toUpperCase())}
                    placeholder="Código (ej. CC-06)"
                    className="h-9 text-xs font-mono"
                  />
                  <Input
                    value={newCcName}
                    onChange={(e) => setNewCcName(e.target.value)}
                    placeholder="Nombre del Centro de Costo"
                    className="h-9 text-xs"
                  />
                  <Input
                    value={newCcDept}
                    onChange={(e) => setNewCcDept(e.target.value)}
                    placeholder="Departamento (ej. Comercial)"
                    className="h-9 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={async () => {
                      const code = newCcCode.trim();
                      const name = newCcName.trim();
                      if (!code || !name) return;
                      const next: CostCenterRecord[] = [
                        ...costCenters,
                        {
                          id: `cc-${Date.now()}`,
                          code,
                          name,
                          department: newCcDept.trim() || 'General',
                          active: true,
                        },
                      ];
                      const res = await saveCostCenters(next);
                      if (res.ok) {
                        setCostCenters(next);
                        setNewCcCode('');
                        setNewCcName('');
                        setNewCcDept('');
                        toast({ title: 'Centro de costo guardado', description: `${code} · ${name}` });
                      }
                    }}
                    className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
                  >
                    <Plus size={13} /> Agregar Centro
                  </Button>
                </div>
                <div className="p-3 flex flex-wrap gap-2">
                  {costCenters.map((cc) => (
                    <div
                      key={cc.id}
                      className={`px-3 py-2 rounded-xl border text-xs flex items-center gap-2 ${
                        cc.active ? 'bg-muted/30 border-border' : 'bg-muted/10 border-border/50 opacity-50'
                      }`}
                    >
                      <span className="font-mono font-black text-indigo-600 dark:text-indigo-400">{cc.code}</span>
                      <span className="font-bold text-foreground">{cc.name}</span>
                      <span className="text-[10px] text-muted-foreground">({cc.department})</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = costCenters.map((c) => (c.id === cc.id ? { ...c, active: !c.active } : c));
                          const res = await saveCostCenters(next);
                          if (res.ok) setCostCenters(next);
                        }}
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-border hover:bg-muted"
                      >
                        {cc.active ? 'Activo' : 'Inactivo'}
                      </button>
                    </div>
                  ))}
                </div>
              </Card>
              </div>
            )}
          </TabsContent>

          {/* TAB AUDITORÍA & DETALLE MANUAL */}
          <TabsContent value="auditoria" className="space-y-4 outline-none">
            <ManualAuditTab 
              sales={sales}
              purchases={purchases}
              journal={journal}
              branches={branches}
              catalog={catalogAccounts}
              onRefresh={loadAccountingData}
              onOpenNewManualEntry={() => setIsAdvancedModalOpen(true)}
              toast={toast}
              settings={settings}
            />
          </TabsContent>

          {/* TAB 2: NUEVA PESTAÑA - RENTABILIDAD & GANANCIAS POR COSTO DE PRODUCTO Y LICITACIONES */}
          <TabsContent value="rentabilidad" className="space-y-6 outline-none">
            <div className="flex gap-2 bg-card border-border shadow-sm p-1 rounded-xl w-fit">
              <Button variant={rentabilidadSubTab === 'productos' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold" onClick={() => setRentabilidadSubTab('productos')}>
                Rentabilidad por Producto (Ganado / Perdido)
              </Button>
              <Button variant={rentabilidadSubTab === 'licitaciones' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold" onClick={() => setRentabilidadSubTab('licitaciones')}>
                Rentabilidad de Licitaciones (Proyectos Inst.)
              </Button>
            </div>

            {rentabilidadSubTab === 'productos' ? (
              // RENTABILIDAD POR PRODUCTO
              <div className="space-y-4 animate-in fade-in duration-300">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card border-border shadow-sm p-4 rounded-2xl border border-slate-100 dark:border-border">
                  <div>
                    <h3 className="font-black text-sm text-foreground">Análisis de Ganancias por Costo de Suministro</h3>
                    <p className="text-xs text-slate-400">Muestra cuánto se vendió cada producto, su costo unitario estimado/real y el margen de ganancia o pérdida total.</p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                    <Input 
                      placeholder="Filtrar por SKU o Nombre..." 
                      value={rentabilidadSearch}
                      onChange={e => setRentabilidadSearch(e.target.value)}
                      className="pl-9 h-9 text-xs bg-background border-input rounded-xl text-foreground"
                    />
                  </div>
                </div>

                <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-slate-50/70 dark:bg-muted/50 border-b border-slate-100 dark:border-border">
                        <TableRow>
                          <TableHead className="px-6 text-[10px] font-black uppercase text-slate-400 tracking-wider">SKU</TableHead>
                          <TableHead className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Producto</TableHead>
                          <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-wider">Cant. Vendida</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 tracking-wider">P. Venta Prom.</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 tracking-wider">Costo Prom.</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 tracking-wider">Margen Un.</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 tracking-wider">Rentabilidad Total</TableHead>
                          <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-wider">Estado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredProductProfitability.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="text-center py-16 text-slate-400 italic text-xs">
                              No hay productos con historial de facturación para evaluar.
                            </TableCell>
                          </TableRow>
                        ) : filteredProductProfitability.map((p) => {
                          const isProfit = p.totalProfit >= 0;
                          return (
                            <TableRow key={p.sku} className="hover:bg-slate-50/50 dark:hover:bg-muted/20">
                              <TableCell className="px-6 py-4 font-mono font-bold text-xs text-slate-600 dark:text-slate-400">{p.sku}</TableCell>
                              <TableCell className="py-4 font-semibold text-xs text-foreground">{p.name}</TableCell>
                              <TableCell className="text-center py-4 font-bold text-xs text-slate-800 dark:text-slate-300">{p.qtySold} un.</TableCell>
                              <TableCell className="text-right py-4 font-bold text-xs text-slate-950 dark:text-foreground">${p.avgSellingPrice.toFixed(2)}</TableCell>
                              <TableCell className="text-right py-4 font-bold text-xs text-slate-400">${p.avgCost.toFixed(2)}</TableCell>
                              <TableCell className={`text-right py-4 font-black text-xs ${isProfit ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                {isProfit ? '+' : ''}${p.profitPerUnit.toFixed(2)}
                              </TableCell>
                              <TableCell className={`text-right py-4 font-black text-xs ${isProfit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                                {isProfit ? '+' : ''}${p.totalProfit.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                              </TableCell>
                              <TableCell className="text-center py-4">
                                <Badge className={`text-[8px] font-black uppercase h-5 ${
                                  isProfit 
                                    ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50' 
                                    : 'bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50'
                                }`}>
                                  {isProfit ? 'GANANCIA ✅' : 'PÉRDIDA ❌'}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              </div>
            ) : (
              // RENTABILIDAD DE LICITACIONES
              <div className="space-y-4 animate-in fade-in duration-300">
                <div className="bg-card border-border shadow-sm p-4 rounded-2xl border border-slate-100 dark:border-border">
                  <h3 className="font-black text-sm text-foreground">Análisis Consolidado de Proyectos Institucionales</h3>
                  <p className="text-xs text-slate-400">Muestra el monto total adjudicado (presupuesto), costos reales de suministros cargados y la ganancia neta líquida obtenida por Licitación.</p>
                </div>

                <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border overflow-hidden">
                  <Table>
                    <TableHeader className="bg-slate-50/70 dark:bg-muted/50">
                      <TableRow>
                        <TableHead className="px-6 text-[10px] font-black uppercase text-slate-400 tracking-wider">Proyecto / Expediente</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Cliente Corporativo</TableHead>
                        <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 tracking-wider">Monto Adjudicado</TableHead>
                        <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 tracking-wider">Costo de Suministros</TableHead>
                        <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 tracking-wider">Ganancia Neta</TableHead>
                        <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-wider">Retorno (ROI)</TableHead>
                        <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-wider">Estado</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {projectMargins.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-16 text-slate-400 dark:text-muted-foreground italic text-xs">
                            No hay proyectos institucionales aperturados en el sistema.
                          </TableCell>
                        </TableRow>
                      ) : projectMargins.map((p) => {
                        const isProfit = p.netProfit >= 0;
                        return (
                          <TableRow key={p.id} className="hover:bg-slate-50/50 dark:hover:bg-muted/20">
                            <TableCell className="px-6 py-4">
                              <span className="font-bold text-xs text-foreground block">{p.name}</span>
                              <span className="text-[9px] text-slate-400 dark:text-muted-foreground block font-mono">ID: {p.id?.slice(0, 8)}</span>
                            </TableCell>
                            <TableCell className="text-xs font-semibold text-slate-700 dark:text-slate-300">{p.customerName}</TableCell>
                            <TableCell className="text-right font-black text-xs text-foreground">${p.budget.toLocaleString(undefined, {minimumFractionDigits: 2})}</TableCell>
                            <TableCell className="text-right font-bold text-xs text-rose-500">-${p.directCosts.toLocaleString(undefined, {minimumFractionDigits: 2})}</TableCell>
                            <TableCell className={`text-right font-black text-xs ${isProfit ? 'text-emerald-600' : 'text-rose-600'}`}>
                              ${p.netProfit.toLocaleString(undefined, {minimumFractionDigits: 2})}
                            </TableCell>
                            <TableCell className="text-center py-4 font-mono font-bold text-xs text-slate-700 dark:text-slate-300">
                              {p.roi.toFixed(1)}%
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge className={p.status === 'FINALIZADO' ? 'bg-emerald-100 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 text-[8px]' : 'bg-blue-100 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 text-[8px]'}>
                                {p.status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </Card>
              </div>
            )}
          </TabsContent>

          {/* TAB 3: LIBROS DE IVA DEL EL SALVADOR */}
          <TabsContent value="libros_iva" className="space-y-6 outline-none">
            <Card className="p-5 bg-card border-border shadow-sm border border-slate-100 dark:border-border shadow-sm rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 w-full md:w-auto">
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-400 dark:text-muted-foreground">Filtrar Mes Fiscal</Label>
                  <div className="flex gap-2">
                    <Select value={filterMonth} onValueChange={setFilterMonth}>
                      <SelectTrigger className="w-32 h-9 text-xs rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 12 }, (_, i) => (
                          <SelectItem key={i + 1} value={(i + 1).toString().padStart(2, '0')} className="text-xs">
                            {new Date(2026, i, 1).toLocaleString('es', { month: 'long' }).toUpperCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={filterYear} onValueChange={setFilterYear}>
                      <SelectTrigger className="w-24 h-9 text-xs rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="2025" className="text-xs">2025</SelectItem>
                        <SelectItem value="2026" className="text-xs">2026</SelectItem>
                        <SelectItem value="2027" className="text-xs">2027</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <Button onClick={handleExportF987} variant="outline" className="flex-1 md:flex-none rounded-xl h-10 text-xs font-bold flex gap-2 border-indigo-200 dark:border-indigo-900 text-indigo-700 dark:text-indigo-300">
                  <Download size={14} /> Anexo F-987 (Semestral)
                </Button>
                <Button
                  onClick={() =>
                    handleDownloadDgiiOfficialCsv(
                      activeTaxTab === 'vc'
                        ? 'anexo1'
                        : activeTaxTab === 'vcf'
                        ? 'anexo2'
                        : activeTaxTab === 'compras'
                        ? 'anexo3'
                        : 'anexo5'
                    )
                  }
                  className="flex-1 md:flex-none bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl h-10 text-xs font-bold flex gap-2"
                >
                  <Download size={14} /> CSV Oficial DGII (;)
                </Button>
                <Button onClick={() => handleExportCSV(activeTaxTab)} variant="outline" className="flex-1 md:flex-none rounded-xl h-10 text-xs font-bold flex gap-2">
                  <FileSpreadsheet size={14} /> CSV Trabajo
                </Button>
              </div>
            </Card>

            <div className="space-y-4">
              <div className="flex gap-2 bg-card border-border shadow-sm p-1 rounded-xl w-full justify-start overflow-x-auto">
                <Button variant={activeTaxTab === 'vcf' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold whitespace-nowrap" onClick={() => setActiveTaxTab('vcf')}>
                  Anexo 2 · Consumidor Final ({filteredSalesCF.length})
                </Button>
                <Button variant={activeTaxTab === 'vc' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold whitespace-nowrap" onClick={() => setActiveTaxTab('vc')}>
                  Anexo 1 · Contribuyentes CCF ({filteredSalesCCF.length})
                </Button>
                <Button variant={activeTaxTab === 'compras' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold whitespace-nowrap" onClick={() => setActiveTaxTab('compras')}>
                  Anexo 3 · Libro de Compras ({filteredPurchases.length})
                </Button>
                <Button variant={activeTaxTab === 'fse' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold whitespace-nowrap" onClick={() => setActiveTaxTab('fse')}>
                  Anexo 5 · Sujetos Excluidos DTE-14 ({filteredFseDocs.length})
                </Button>
              </div>

              {activeTaxTab === 'vcf' && (
                <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border overflow-hidden p-6">
                  <div className="flex justify-between items-center mb-4 border-b border-slate-100 dark:border-border pb-4">
                    <div>
                      <h3 className="font-bold text-sm text-foreground">Libro de Ventas a Consumidor Final</h3>
                      <p className="text-xs text-slate-400">Muestra las ventas facturadas a Consumidores Finales (DTE Tipo 01 / CF).</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black uppercase text-slate-400 dark:text-muted-foreground">Total IVA Débito (13%)</p>
                      <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">${libVcfIVA.toFixed(2)}</p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-white/10 border-b border-white/10">
                        <TableRow>
                          <TableHead className="text-[9px] uppercase font-bold">No.</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Fecha</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Número de DTE</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Cliente</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Ventas Gravadas</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">IVA Débito (13%)</TableHead>
                          <TableHead className="text-right text-[9px] uppercase font-bold">Total Facturado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredSalesCF.length === 0 ? (
                          <TableRow><TableCell colSpan={7} className="text-center py-12 text-slate-400 dark:text-muted-foreground text-xs italic">No hay ventas CF registradas en este período.</TableCell></TableRow>
                        ) : filteredSalesCF.map((s, idx) => {
                          const net = s.total / 1.13;
                          const iva = s.total - net;
                          return (
                            <TableRow key={s.id} className="hover:bg-slate-50/50 dark:hover:bg-muted/20">
                              <TableCell className="text-xs">{idx + 1}</TableCell>
                              <TableCell className="text-xs">{new Date(s.timestamp).toLocaleDateString()}</TableCell>
                              <TableCell className="font-mono text-xs text-blue-600 dark:text-blue-400 font-bold">{s.id?.slice(0, 8)}...</TableCell>
                              <TableCell className="text-xs font-semibold">{s.customer}</TableCell>
                              <TableCell className="text-xs font-medium">${net.toFixed(2)}</TableCell>
                              <TableCell className="text-xs font-medium">${iva.toFixed(2)}</TableCell>
                              <TableCell className="text-right font-black text-xs text-foreground">${s.total.toFixed(2)}</TableCell>
                            </TableRow>
                          );
                        })}
                        {filteredSalesCF.length > 0 && (
                          <TableRow className="bg-white/10 border-b border-white/10 font-black">
                            <TableCell colSpan={4} className="text-right text-xs">TOTALES FISCALES:</TableCell>
                            <TableCell className="text-xs text-foreground">${libVcfNeto.toFixed(2)}</TableCell>
                            <TableCell className="text-xs text-emerald-600 dark:text-emerald-400">${libVcfIVA.toFixed(2)}</TableCell>
                            <TableCell className="text-right text-xs text-foreground">${libVcfTotal.toFixed(2)}</TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              )}

              {activeTaxTab === 'vc' && (
                <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border overflow-hidden p-6">
                  <div className="flex justify-between items-center mb-4 border-b border-slate-100 dark:border-border pb-4">
                    <div>
                      <h3 className="font-bold text-sm text-foreground">Libro de Ventas a Contribuyentes</h3>
                      <p className="text-xs text-slate-400">Muestra las ventas facturadas con Comprobante de Crédito Fiscal (DTE Tipo 03 / CCF).</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black uppercase text-slate-400 dark:text-muted-foreground">Total IVA Débito (13%)</p>
                      <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">${libVcIVA.toFixed(2)}</p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-white/10 border-b border-white/10">
                        <TableRow>
                          <TableHead className="text-[9px] uppercase font-bold">No.</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Fecha</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Documento</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Cliente</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Monto Gravado</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">IVA 13%</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Retención (1%)</TableHead>
                          <TableHead className="text-right text-[9px] uppercase font-bold">Total</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredSalesCCF.length === 0 ? (
                          <TableRow><TableCell colSpan={8} className="text-center py-12 text-slate-400 dark:text-muted-foreground text-xs italic">No hay ventas de CCF en este período.</TableCell></TableRow>
                        ) : filteredSalesCCF.map((s, idx) => {
                          const net = s.total / 1.13;
                          const iva = s.total - net;
                          const hasRet = net >= 100 && (settings.taxProfile === 'Gran Contribuyente' || s.isGranContribuyente);
                          const ret = hasRet ? net * 0.01 : 0;
                          return (
                            <TableRow key={s.id} className="hover:bg-slate-50/50 dark:hover:bg-muted/20">
                              <TableCell className="text-xs">{idx + 1}</TableCell>
                              <TableCell className="text-xs">{new Date(s.timestamp).toLocaleDateString()}</TableCell>
                              <TableCell className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">{s.id?.slice(0, 8)}...</TableCell>
                              <TableCell className="text-xs">
                                <span className="font-semibold block text-foreground">{s.customer}</span>
                                <span className="text-[9px] text-slate-400 dark:text-muted-foreground block">NRC: {s.nrc || 'N/A'}</span>
                              </TableCell>
                              <TableCell className="text-xs">${net.toFixed(2)}</TableCell>
                              <TableCell className="text-xs">${iva.toFixed(2)}</TableCell>
                              <TableCell className="text-xs text-rose-600 font-bold">
                                {ret > 0 ? `-$${ret.toFixed(2)}` : '$0.00'}
                              </TableCell>
                              <TableCell className="text-right font-black text-xs text-foreground">${(s.total - ret).toFixed(2)}</TableCell>
                            </TableRow>
                          );
                        })}
                        {filteredSalesCCF.length > 0 && (
                          <TableRow className="bg-slate-50 dark:bg-white/10 border-b border-t border-slate-200 dark:border-border font-black text-foreground">
                            <TableCell colSpan={4} className="text-right text-xs">TOTALES FISCALES:</TableCell>
                            <TableCell className="text-xs">${libVcNeto.toFixed(2)}</TableCell>
                            <TableCell className="text-xs text-emerald-600 dark:text-emerald-400">${libVcIVA.toFixed(2)}</TableCell>
                            <TableCell className="text-xs text-rose-500">-${libVcRetenido.toFixed(2)}</TableCell>
                            <TableCell className="text-right text-xs text-foreground">${(libVcTotal - libVcRetenido).toFixed(2)}</TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              )}

              {activeTaxTab === 'compras' && (
                <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border overflow-hidden p-6">
                  <div className="flex justify-between items-center mb-4 border-b border-slate-100 dark:border-border pb-4">
                    <div>
                      <h3 className="font-bold text-sm text-foreground">Libro de Compras</h3>
                      <p className="text-xs text-slate-400">Muestra los gastos y costos deducibles de IVA ingresados por el ERP NexWay.</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black uppercase text-slate-400 dark:text-muted-foreground">Total IVA Crédito (13%)</p>
                      <p className="text-lg font-black text-rose-600 dark:text-rose-400">${libComprasIVA.toFixed(2)}</p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-white/10 border-b border-white/10">
                        <TableRow>
                          <TableHead className="text-[9px] uppercase font-bold">No.</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Fecha</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Proveedor</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Monto Neto</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">IVA Crédito 13%</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Retenido Sufrido</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Clasif. Renta MH</TableHead>
                          <TableHead className="text-right text-[9px] uppercase font-bold">Total Compra</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredPurchases.length === 0 ? (
                          <TableRow><TableCell colSpan={8} className="text-center py-12 text-slate-400 dark:text-muted-foreground text-xs italic">No hay compras registradas en este período.</TableCell></TableRow>
                        ) : filteredPurchases.map((p: any, idx) => {
                          const net = typeof p.explicitNet === 'number' ? p.explicitNet : p.total / 1.13;
                          const iva = typeof p.explicitIva === 'number' ? p.explicitIva : p.total - net;
                          const hasRet = net >= 100 && settings.taxProfile === 'Gran Contribuyente';
                          const ret = hasRet ? net * 0.01 : 0;
                          const cls =
                            mhClassifications[String(p.id)] ||
                            p.mhClassification ||
                            inferDefaultRentClassification({
                              sourceType: p.isUtilityBill ? 'CONSUMO_SERVICIO' : 'COMPRA_MERCADERIA',
                              category: p.utilityCategory,
                            });
                          return (
                            <TableRow key={p.id} className="hover:bg-slate-50/50 dark:hover:bg-muted/20">
                              <TableCell className="text-xs">{idx + 1}</TableCell>
                              <TableCell className="text-xs">{new Date(p.timestamp || p.date).toLocaleDateString()}</TableCell>
                              <TableCell className="text-xs">
                                <span className="font-semibold block text-foreground">{p.supplier || p.provider || 'Proveedor'}</span>
                                <span className="text-[9px] text-slate-400 dark:text-muted-foreground block">NRC: {p.nrc || 'N/A'}</span>
                              </TableCell>
                              <TableCell className="text-xs">${net.toFixed(2)}</TableCell>
                              <TableCell className="text-xs">${iva.toFixed(2)}</TableCell>
                              <TableCell className="text-xs text-rose-600 font-bold">${ret.toFixed(2)}</TableCell>
                              <TableCell className="text-xs">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingClsDoc({
                                      id: String(p.id),
                                      title: String(p.supplier || p.provider || 'Compra'),
                                      cls,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
                                  title="Clic para ajustar los 4 códigos MH (Tipo Op · Clasif · Sector · Costo/Gasto)"
                                >
                                  {cls.tipoOperacion}-{cls.clasificacion}-{cls.sector}-{cls.tipoCostoGasto}
                                </button>
                              </TableCell>
                              <TableCell className="text-right font-black text-xs text-foreground">${(p.total - ret).toFixed(2)}</TableCell>
                            </TableRow>
                          );
                        })}
                        {filteredPurchases.length > 0 && (
                          <TableRow className="bg-slate-50 dark:bg-white/10 border-b border-t border-slate-200 dark:border-border font-black text-foreground">
                            <TableCell colSpan={3} className="text-right text-xs">TOTALES COMPRAS:</TableCell>
                            <TableCell className="text-xs">${libComprasNeto.toFixed(2)}</TableCell>
                            <TableCell className="text-xs text-rose-600 dark:text-rose-400">${libComprasIVA.toFixed(2)}</TableCell>
                            <TableCell className="text-xs text-rose-500">-${libComprasRetenido.toFixed(2)}</TableCell>
                            <TableCell className="text-[10px] text-indigo-500 font-mono">4 Cód. MH ✓</TableCell>
                            <TableCell className="text-right text-xs text-foreground">${(libComprasTotal - libComprasRetenido).toFixed(2)}</TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              )}

              {activeTaxTab === 'fse' && (
                <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border overflow-hidden p-6">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4 border-b border-slate-100 dark:border-border pb-4">
                    <div>
                      <h3 className="font-bold text-sm text-foreground">Anexo 5 · Compras a Sujetos Excluidos (DTE-14)</h3>
                      <p className="text-xs text-slate-400">
                        Documentos FSE emitidos en Compras (sin crédito fiscal IVA, con retención 10% ISR acreditada automáticamente al F-14).
                      </p>
                    </div>
                    <div className="flex gap-5 text-right">
                      <div>
                        <p className="text-[10px] font-black uppercase text-slate-400">Total FSE</p>
                        <p className="text-base font-black text-foreground">${fseTotal.toFixed(2)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase text-indigo-500">Retención 10% ISR (F-14)</p>
                        <p className="text-base font-black text-indigo-600 dark:text-indigo-400">${fseRetention10.toFixed(2)}</p>
                      </div>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-white/10 border-b border-white/10">
                        <TableRow>
                          <TableHead className="text-[9px] uppercase font-bold">No.</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Fecha</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Nº Control / DTE-14</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Sujeto Excluido</TableHead>
                          <TableHead className="text-[9px] uppercase font-bold">Clasif. Renta MH</TableHead>
                          <TableHead className="text-right text-[9px] uppercase font-bold">Retención 10%</TableHead>
                          <TableHead className="text-right text-[9px] uppercase font-bold">Total FSE</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredFseDocs.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={7} className="text-center py-12 text-slate-400 dark:text-muted-foreground text-xs italic">
                              No hay Facturas de Sujeto Excluido (DTE-14) emitidas en {filterMonth}/{filterYear}. Emítelas desde Contabilidad → 4. Hacienda e IVA (MH) → 6. Otros DTE (FSE / Ret. / Exp.).
                            </TableCell>
                          </TableRow>
                        ) : (
                          filteredFseDocs.map((doc: any, idx: number) => {
                            const cls =
                              mhClassifications[String(doc.id)] ||
                              inferDefaultRentClassification({ sourceType: 'SUJETO_EXCLUIDO' });
                            return (
                              <TableRow key={doc.id} className="hover:bg-slate-50/50 dark:hover:bg-muted/20">
                                <TableCell className="text-xs">{idx + 1}</TableCell>
                                <TableCell className="text-xs">
                                  {doc.createdAt ? new Date(doc.createdAt).toLocaleDateString() : '—'}
                                </TableCell>
                                <TableCell className="font-mono text-[11px] font-bold text-teal-600 dark:text-teal-400">
                                  {doc.numeroControl || doc.codigoGeneracion?.slice(0, 12) || doc.id}
                                </TableCell>
                                <TableCell className="text-xs">
                                  <span className="font-semibold block text-foreground">{doc.entityName || 'Sujeto Excluido'}</span>
                                  <span className="text-[9px] text-slate-400 block">DUI/NIT: {doc.entityDoc || 'N/A'}</span>
                                </TableCell>
                                <TableCell className="text-xs">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingClsDoc({
                                        id: String(doc.id),
                                        title: `FSE · ${doc.entityName || 'Sujeto Excluido'}`,
                                        cls,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
                                  >
                                    {cls.tipoOperacion}-{cls.clasificacion}-{cls.sector}-{cls.tipoCostoGasto}
                                  </button>
                                </TableCell>
                                <TableCell className="text-right text-xs font-bold text-indigo-600 dark:text-indigo-400">
                                  ${Number(doc.retention || 0).toFixed(2)}
                                </TableCell>
                                <TableCell className="text-right font-black text-xs text-foreground">
                                  ${Number(doc.total || 0).toFixed(2)}
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                        {filteredFseDocs.length > 0 && (
                          <TableRow className="bg-slate-50 dark:bg-white/10 border-b border-t border-slate-200 dark:border-border font-black text-foreground">
                            <TableCell colSpan={5} className="text-right text-xs">TOTALES ANEXO 5 (DTE-14):</TableCell>
                            <TableCell className="text-right text-xs text-indigo-600 dark:text-indigo-400">${fseRetention10.toFixed(2)}</TableCell>
                            <TableCell className="text-right text-xs text-foreground">${fseTotal.toFixed(2)}</TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              )}
            </div>
          </TabsContent>

          {/* TAB 4: FORMULARIOS DE HACIENDA */}
          <TabsContent value="mh_forms" className="space-y-6 outline-none">
            <FiscalReportsTab
              periodYm={`${filterYear}-${filterMonth}`}
              salesNetTotal={monthlyTaxableIncome}
              debitFiscal={totalDebitFiscal}
              creditFiscal={totalCreditFiscal}
              ivaRetained1Pct={libVcRetenido}
              f07Balance={f07TaxBalance}
              pagoCuentaRate={settings.pagoCuentaRate}
              pagoCuentaAmount={f14PagoCuenta}
              payrollIsrRetention={payrollMonthData.isrTotal}
              fseRetention10={fseRetention10}
              f14Total={f14Total}
              counts={{
                salesCcf: filteredSalesCCF.length,
                salesCf: filteredSalesCF.length,
                purchases: filteredPurchases.length,
                fse: filteredFseDocs.length,
                payrollEmployees: payrollMonthData.details.length,
              }}
              onDownloadDgiiCsv={handleDownloadDgiiOfficialCsv}
            />
            <div className="flex gap-2 bg-card border-border shadow-sm p-1 rounded-xl w-fit mt-6">
              <Button variant={activeFormTab === 'f07' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold" onClick={() => setActiveFormTab('f07')}>
                F07 - Declaración Mensual de IVA
              </Button>
              <Button variant={activeFormTab === 'f14' ? 'default' : 'ghost'} size="sm" className="rounded-lg text-xs h-8 font-bold" onClick={() => setActiveFormTab('f14')}>
                F14 - Pago a Cuenta y Retenciones
              </Button>
            </div>

            {activeFormTab === 'f07' ? (
              // FORMULARIO F07
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2 border border-slate-100 dark:border-bg-card border-border shadow-sm rounded-2xl p-6 md:p-8 space-y-6">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-border pb-4">
                    <h3 className="font-black text-foreground text-base">F07 - Impuesto al Valor Agregado (Esquema Mensual)</h3>
                    <Badge className="bg-blue-600 text-white font-bold text-[9px] uppercase px-3 h-6">Ministerio de Hacienda</Badge>
                  </div>
                  
                  <div className="space-y-4">
                    <div className="p-3 bg-slate-50/50 dark:bg-muted/30 border dark:border-border rounded-xl space-y-3">
                      <p className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest border-b border-slate-100 dark:border-border pb-1">Sección A: Débito Fiscal (Tus Ventas)</p>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">Ventas Gravadas a Consumidores Finales (CF)</span>
                        <span className="font-bold text-foreground">${libVcfNeto.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">Ventas Gravadas a Contribuyentes (CCF)</span>
                        <span className="font-bold text-foreground">${libVcNeto.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-sm font-bold border-t border-white/10 border-slate-100 dark:border-border pt-2 text-slate-800 dark:text-foreground">
                        <span>Total Débito Fiscal Generado (13%):</span>
                        <span className="text-emerald-600 dark:text-emerald-400">${totalDebitFiscal.toFixed(2)}</span>
                      </div>
                    </div>

                    <div className="p-3 bg-slate-50/50 dark:bg-muted/30 border dark:border-border rounded-xl space-y-3">
                      <p className="text-[10px] font-black text-rose-600 dark:text-rose-400 uppercase tracking-widest border-b border-slate-100 dark:border-border pb-1">Sección B: Crédito Fiscal y Retención 1% IVA Acreditable</p>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">Compras Internas Gravadas del Período (Mercadería + Consumos CCF)</span>
                        <span className="font-bold text-foreground">${libComprasNeto.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">Retención 1% IVA Sufrida (Grandes Contribuyentes en CCF)</span>
                        <span className="font-bold text-blue-600 dark:text-blue-400">-${libVcRetenido.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-sm font-bold border-t border-white/10 border-slate-100 dark:border-border pt-2 text-slate-800 dark:text-foreground">
                        <span>Total Crédito Fiscal Deducible (13%):</span>
                        <span className="text-rose-600 dark:text-rose-400">${totalCreditFiscal.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                </Card>

                <div className="space-y-4">
                  <Card className="border border-slate-800 dark:border-border shadow-xl rounded-2xl text-white bg-slate-900 dark:bg-white/5 p-6 relative overflow-hidden">
                    <div className="relative z-10 space-y-4">
                      <p className="text-[9px] font-black uppercase text-blue-400 tracking-wider">Resultado del Período</p>
                      <h2 className="text-3xl font-black">
                        {f07TaxBalance >= 0 ? `$${f07TaxBalance.toFixed(2)}` : `$${Math.abs(f07TaxBalance).toFixed(2)}`}
                      </h2>
                      <p className="text-xs text-white/60 leading-relaxed">
                        {f07TaxBalance >= 0 
                          ? 'Monto estimado a transferir al Ministerio de Hacienda por concepto de Débito Fiscal neto.' 
                          : 'Tienes un saldo remanente a tu favor de IVA Crédito Fiscal aplicable al siguiente período.'}
                      </p>
                      <div className="pt-4">
                        <Badge className={`text-[10px] font-black px-3 py-1 rounded-full uppercase ${f07TaxBalance >= 0 ? 'bg-amber-500 text-slate-900' : 'bg-blue-500 text-white'}`}>
                          {f07TaxBalance >= 0 ? 'IMPUESTO A PAGAR F07' : 'REMANENTE DE CRÉDITO'}
                        </Badge>
                      </div>
                    </div>
                    <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl -translate-y-1/3 translate-x-1/3" />
                  </Card>

                  <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/50 p-5 rounded-2xl flex gap-3 text-amber-800 dark:text-amber-400">
                    <AlertCircle className="flex-shrink-0 text-amber-600" size={16} />
                    <div className="space-y-1 text-xs">
                      <p className="font-bold">Recordatorio Tributario</p>
                      <p className="leading-relaxed opacity-90">La declaración F07 del IVA debe presentarse ante el Ministerio de Hacienda a más tardar los primeros 10 días hábiles del mes siguiente.</p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              // FORMULARIO F14
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2 border border-slate-100 dark:border-bg-card border-border shadow-sm rounded-2xl p-6 md:p-8 space-y-6">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-border pb-4">
                    <h3 className="font-black text-foreground text-base">F14 - Declaración de Pago a Cuenta y Retenciones de Renta</h3>
                    <Badge className="bg-blue-600 text-white font-bold text-[9px] uppercase px-3 h-6">Ministerio de Hacienda</Badge>
                  </div>

                  <div className="space-y-4">
                    <div className="p-3 bg-slate-50/50 dark:bg-muted/30 border dark:border-border rounded-xl space-y-3">
                      <p className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest border-b border-slate-100 dark:border-border pb-1">Sección A: Pago a Cuenta del Impuesto sobre la Renta</p>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">Base de Ventas Gravadas del Mes ({filterMonth}/{filterYear})</span>
                        <span className="font-bold text-foreground">${monthlyTaxableIncome.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">Tasa del Pago a Cuenta Mensual</span>
                        <span className="font-bold text-foreground">{settings.pagoCuentaRate}%</span>
                      </div>
                      <div className="flex justify-between items-center text-sm font-bold border-t border-white/10 border-slate-100 dark:border-border pt-2 text-slate-800 dark:text-foreground">
                        <span>Pago a Cuenta Sugerido:</span>
                        <span className="text-blue-600 dark:text-blue-400">${f14PagoCuenta.toFixed(2)}</span>
                      </div>
                    </div>

                    <div className="p-3 bg-slate-50/50 dark:bg-muted/30 border dark:border-border rounded-xl space-y-3">
                      <p className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest border-b border-slate-100 dark:border-border pb-1">Sección B: Retenciones de Impuesto Sobre la Renta (ISR) a Enterar</p>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">Retenciones ISR Planilla Sueldos (Decreto 10 · exento hasta $550)</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">+${payrollMonthData.isrTotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">Retención 10% Servicios / Sujetos Excluidos (DTE-14 · {filteredFseDocs.length} doc.)</span>
                        <span className="font-bold text-violet-600 dark:text-violet-400">+${fseRetention10.toFixed(2)}</span>
                      </div>
                      <p className="text-[10px] text-slate-400 dark:text-muted-foreground leading-normal">
                        * Según normativa MH El Salvador, el F-14 suma el Pago a Cuenta mensual más las retenciones de ISR retenidas a empleados y sujetos excluidos. (La retención 1% de IVA se acredita en el F-07).
                      </p>
                    </div>
                  </div>
                </Card>

                <div className="space-y-4">
                  <Card className="border border-slate-800 dark:border-border shadow-xl rounded-2xl text-white bg-slate-900 dark:bg-white/5 p-6 relative overflow-hidden">
                    <div className="relative z-10 space-y-4">
                      <p className="text-[9px] font-black uppercase text-blue-400 tracking-wider">Total a Enterar en F-14</p>
                      <h2 className="text-3xl font-black">
                        ${Math.max(0, f14Total).toFixed(2)}
                      </h2>
                      <p className="text-xs text-white/60 leading-relaxed">
                        Suma de Pago a Cuenta ({settings.pagoCuentaRate}%) + ISR retenido en Planilla + 10% Sujetos Excluidos del período.
                      </p>
                      <div className="pt-4">
                        <Badge className="text-[10px] font-black px-3 py-1 rounded-full uppercase bg-blue-600 text-white">
                          PAGO A CUENTA RENTA F14
                        </Badge>
                      </div>
                    </div>
                  </Card>
                </div>
              </div>
            )}
          </TabsContent>

          {/* TAB 5: ESTADO DE RESULTADOS (P&L) */}
          <TabsContent value="pnl" className="space-y-6 outline-none">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-8">
              <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border overflow-hidden p-6 md:p-8 space-y-6">
                <h3 className="text-lg md:text-xl font-bold border-b border-slate-100 dark:border-border pb-4 text-foreground">Estructura de Pérdidas y Ganancias (P&L)</h3>
                <div className="space-y-4 md:space-y-6">
                  <div className="flex justify-between items-center text-xs md:text-sm">
                    <span className="text-slate-400 font-bold uppercase text-[9px] md:text-[10px]">Ingresos de Operación (Ventas + Proyectos)</span>
                    <span className="font-black text-emerald-600 dark:text-emerald-400">${totalSales.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs md:text-sm">
                    <span className="text-slate-400 font-bold uppercase text-[9px] md:text-[10px]">Ingresos Manuales / Ajustes</span>
                    <span className="font-black text-emerald-600 dark:text-emerald-400">${totalManualIncome.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs md:text-sm border-t border-white/10 border-slate-100 dark:border-border pt-4">
                    <span className="text-foreground font-black uppercase text-[10px] md:text-xs">Venta Bruta Total</span>
                    <span className="font-black text-emerald-700 dark:text-emerald-400 text-base md:text-lg">${activeIncome.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs md:text-sm pt-2">
                    <span className="text-slate-400 font-bold uppercase text-[9px] md:text-[10px]">Costos Totales (Compras + Suministros Proy.)</span>
                    <span className="font-black text-rose-500">-${activeExpenses.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="flex justify-between items-center text-lg md:text-xl font-black border-t border-white/10 border-slate-900 dark:border-border pt-4 md:pt-6 mt-4">
                    <span className="uppercase text-[10px] md:text-sm tracking-tight font-black text-slate-800 dark:text-foreground">UTILIDAD ESTIMADA</span>
                    <span className={grossProfit >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600'}>
                      ${grossProfit.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                    </span>
                  </div>
                </div>
              </Card>

              <div className="space-y-4 md:space-y-6">
                <Card className="border border-slate-800 dark:border-border shadow-sm rounded-2xl text-white bg-slate-900 dark:bg-white/5 p-6 md:p-8">
                  <div className="flex items-center gap-4 mb-6">
                    <div className="p-3 bg-white/10 rounded-2xl"><PieChart size={20} /></div>
                    <div>
                      <h4 className="font-bold text-sm md:text-base">Análisis de Rentabilidad</h4>
                      <p className="text-white/60 text-[10px] md:text-xs">Margen sobre las ventas brutas registradas</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-[10px] md:text-xs mb-1">
                      <span>Margen de Utilidad Bruta</span>
                      <span className="font-bold">{((grossProfit / (activeIncome || 1)) * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-blue-400 transition-all duration-1000" 
                        style={{ width: `${Math.min(100, Math.max(0, (grossProfit / (activeIncome || 1)) * 100))}%` }} 
                      />
                    </div>
                  </div>
                </Card>

                <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/50 p-5 rounded-2xl flex items-start gap-4">
                  <div className="p-2 bg-blue-600 text-white rounded-xl flex-shrink-0"><TrendingUp size={18} /></div>
                  <div className="space-y-1">
                    <h4 className="text-xs md:text-sm font-bold text-blue-900 dark:text-blue-400">Análisis NexWay Contable</h4>
                    <p className="text-[10px] md:text-xs text-blue-700 dark:text-blue-400 leading-relaxed">
                      El margen neto está operando en rango saludable. Recuerda registrar tus amortizaciones y depreciaciones trimestralmente para mayor precisión.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Comparativa de Estado de Resultados (P&L) por Sucursal */}
            <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
              <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-black">Estado de Resultados (P&amp;L) por Sucursal — {filterMonth}/{filterYear}</CardTitle>
                  <CardDescription className="text-xs">
                    Comparativa real de ventas, compras, gastos operativos y utilidad neta por tienda/sucursal.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/40 border-b border-border">
                      <TableRow>
                        <TableHead className="text-[10px] font-black uppercase px-4">Sucursal</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-center">Facturas</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right">Ventas ($)</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right">Compras ($)</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right">Gastos Op. ($)</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right">Utilidad ($)</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right px-4">Margen %</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {branchPnlRows.map((row) => (
                        <TableRow key={row.id} className="hover:bg-muted/20">
                          <TableCell className="px-4 text-xs font-bold text-foreground">{row.name}</TableCell>
                          <TableCell className="text-center font-mono text-xs">{row.salesCount}</TableCell>
                          <TableCell className="text-right font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            ${row.ventas.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-rose-500">
                            -${row.compras.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-amber-600 dark:text-amber-400">
                            -${row.gastosOp.toFixed(2)}
                          </TableCell>
                          <TableCell className={`text-right font-mono text-xs font-black ${row.utilidad >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600'}`}>
                            ${row.utilidad.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right px-4">
                            <Badge variant="outline" className={`font-mono text-[10px] font-black ${row.margenPct >= 15 ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400' : row.margenPct >= 0 ? 'border-amber-500/40 text-amber-600' : 'border-rose-500/40 text-rose-600'}`}>
                              {row.margenPct.toFixed(1)}%
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            <InventoryReconciliationAndNiifTab
              filterYear={filterYear}
              filterMonth={filterMonth}
              journal={journal}
            />
          </TabsContent>

          {/* TAB 6: AJUSTES CONTABLES DEL ERP CLIENTE */}
          <TabsContent value="activos-cierre" className="outline-none">
            <FixedAssetsAndAnnualCloseTab
              sales={sales}
              purchases={purchases}
              journal={journal}
              branches={branches}
              filterYear={filterYear}
              filterMonth={filterMonth}
              onRefresh={loadAccountingData}
            />
          </TabsContent>

          <TabsContent value="settings" className="outline-none">
            <SettingsTab
              settings={settings}
              onChange={setSettings}
              onSave={handleSaveSettings}
            />
          </TabsContent>

          {/* TAB BALANCE DE COMPROBACION */}
          <TabsContent value="balance-comprobacion" className="space-y-6 outline-none animate-in fade-in duration-300">
            <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border">
              <CardHeader className="p-6 border-b border-slate-100 dark:border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                      <Scale className="text-blue-600" size={18} />
                      Balance de Comprobación General
                    </CardTitle>
                    <Badge
                      className={
                        isCurrentPeriodClosed
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-0 text-[10px] font-bold'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-0 text-[10px] font-bold'
                      }
                    >
                      {isCurrentPeriodClosed ? `🔒 Mes ${filterMonth}/${filterYear} Cerrado` : `🔓 Mes ${filterMonth}/${filterYear} Abierto`}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs mt-1">
                    Haz clic en cualquier cuenta para abrir su Libro Mayor. Cuando el mes esté cuadrado, ciérralo con el candado.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={togglingClose}
                  variant={isCurrentPeriodClosed ? 'outline' : 'default'}
                  onClick={handleTogglePeriodClose}
                  className={`rounded-xl h-9 text-xs font-bold gap-1.5 ${
                    !isCurrentPeriodClosed ? 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-blue-600 dark:hover:bg-blue-700' : ''
                  }`}
                >
                  {isCurrentPeriodClosed ? <Unlock size={14} /> : <Lock size={14} />}
                  {isCurrentPeriodClosed ? `Reabrir ${filterMonth}/${filterYear}` : `Cerrar Mes ${filterMonth}/${filterYear}`}
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader className="bg-white/10 border-b border-white/10">
                    <TableRow>
                      <TableHead className="text-[10px] font-black uppercase px-6">Código Cuenta</TableHead>
                      <TableHead className="text-[10px] font-black uppercase">Nombre de Cuenta</TableHead>
                      <TableHead className="text-[10px] font-black uppercase">Grupo</TableHead>
                      <TableHead className="text-right text-[10px] font-black uppercase">Suma del Debe</TableHead>
                      <TableHead className="text-right text-[10px] font-black uppercase">Suma del Haber</TableHead>
                      <TableHead className="text-right text-[10px] font-black uppercase px-6">Saldo Actual</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {trialBalanceAccounts.map((account) => {
                      return (
                        <TableRow
                          key={account.code}
                          onClick={() => {
                            setSelectedLedgerAccount(account.code);
                            setActiveTab('diario');
                            setActiveSubTab('mayor');
                          }}
                          title="Clic para ver Libro Mayor de esta cuenta"
                          className="hover:bg-blue-50/50 dark:hover:bg-white/10 border-b border-white/5 cursor-pointer"
                        >
                          <TableCell className="px-6 font-mono font-bold text-xs text-slate-600 dark:text-slate-400">{account.code}</TableCell>
                          <TableCell className="font-bold text-xs text-foreground">{account.name}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[9px] font-bold">
                              {account.group}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right text-xs font-semibold">${account.debit.toFixed(2)}</TableCell>
                          <TableCell className="text-right text-xs font-semibold">${account.credit.toFixed(2)}</TableCell>
                          <TableCell className={`text-right text-xs font-black px-6 ${account.finalBalance >= 0 ? 'text-slate-800 dark:text-foreground' : 'text-rose-600'}`}>
                            ${account.finalBalance.toFixed(2)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                  <tfoot className="bg-slate-50 dark:bg-white/5 border-t font-black text-xs">
                    <tr>
                      <td colSpan={3} className="px-6 py-3 text-right uppercase text-[10px] text-slate-400">Totales Cuadrados:</td>
                      <td className="text-right px-4 py-3 text-emerald-600 dark:text-emerald-400">
                        ${trialBalanceAccounts.reduce((acc, a) => acc + a.debit, 0).toFixed(2)}
                      </td>
                      <td className="text-right px-4 py-3 text-emerald-600 dark:text-emerald-400">
                        ${trialBalanceAccounts.reduce((acc, a) => acc + a.credit, 0).toFixed(2)}
                      </td>
                      <td className="px-6 py-3 text-right text-[10px] text-slate-400 font-mono">
                        {Math.abs(trialBalanceAccounts.reduce((acc, a) => acc + a.debit, 0) - trialBalanceAccounts.reduce((acc, a) => acc + a.credit, 0)) < 0.05 ? 'PARTIDA CUADRADA ✅' : 'DESCUADRADO ⚠️'}
                      </td>
                    </tr>
                  </tfoot>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB TRIBUTARIO HACIENDA */}
          <TabsContent value="tributario" className="space-y-6 outline-none animate-in fade-in duration-300">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-4">
                <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border">
                  <CardHeader className="p-6 border-b border-slate-100 dark:border-border">
                    <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                      <Percent className="text-blue-600" size={18} />
                      Configuración de Periodos y Tasas Tributarias
                    </CardTitle>
                    <CardDescription className="text-xs dark:text-muted-foreground">Establezca los periodos activos para el envío de informes a la plataforma Hacienda.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-6 space-y-4">
                    <div className="space-y-2">
                      <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Período Tributario Activo</Label>
                      <Select value={filterMonth} onValueChange={setFilterMonth}>
                        <SelectTrigger className="h-11 bg-background border-input border-slate-100 dark:border-border rounded-xl text-xs font-bold text-foreground">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="01">Enero - Ejercicio 2026</SelectItem>
                          <SelectItem value="02">Febrero - Ejercicio 2026</SelectItem>
                          <SelectItem value="03">Marzo - Ejercicio 2026</SelectItem>
                          <SelectItem value="04">Abril - Ejercicio 2026</SelectItem>
                          <SelectItem value="05">Mayo - Ejercicio 2026</SelectItem>
                          <SelectItem value="06">Junio - Ejercicio 2026</SelectItem>
                          <SelectItem value="07">Julio - Ejercicio 2026</SelectItem>
                          <SelectItem value="08">Agosto - Ejercicio 2026</SelectItem>
                          <SelectItem value="09">Septiembre - Ejercicio 2026</SelectItem>
                          <SelectItem value="10">Octubre - Ejercicio 2026</SelectItem>
                          <SelectItem value="11">Noviembre - Ejercicio 2026</SelectItem>
                          <SelectItem value="12">Diciembre - Ejercicio 2026</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Forma de Pago Predeterminada DTE</Label>
                      <Select defaultValue="01">
                        <SelectTrigger className="h-11 bg-background border-input border-slate-100 dark:border-border rounded-xl text-xs font-bold text-foreground">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="01">Efectivo (01)</SelectItem>
                          <SelectItem value="02">Tarjeta de Crédito / Débito (02)</SelectItem>
                          <SelectItem value="03">Transferencia / Depósito Bancario (03)</SelectItem>
                          <SelectItem value="04">Crédito Operativo / Plazo (04)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Municipio Sede Contribuyente</Label>
                      <Select defaultValue="0501">
                        <SelectTrigger className="h-11 bg-background border-input border-slate-100 dark:border-border rounded-xl text-xs font-bold text-foreground">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0501">San Salvador Centro</SelectItem>
                          <SelectItem value="0502">Antiguo Cuscatlán</SelectItem>
                          <SelectItem value="0503">Santa Tecla</SelectItem>
                          <SelectItem value="0504">San Miguel Centro</SelectItem>
                          <SelectItem value="0505">Santa Ana Centro</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="p-4 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/50 rounded-2xl text-[11px] text-emerald-800 dark:text-emerald-400 leading-relaxed">
                      <strong>Conexión con Hacienda activa:</strong> Las ventas cargadas en este período tributario se sincronizarán directamente para generar las declaraciones del Impuesto a la Transferencia de Bienes Muebles y a la Prestación de Servicios (F07).
                    </div>
                  </CardContent>
                </Card>
              </div>

              <div className="lg:col-span-7">
                <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border overflow-hidden">
                  <CardHeader className="p-6 border-b border-slate-100 dark:border-border">
                    <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                      <BookOpen className="text-blue-600" size={18} />
                      Resumen de Libros de IVA de Hacienda
                    </CardTitle>
                    <CardDescription className="text-xs">Detalle de créditos y débitos fiscales consolidados para el período tributario seleccionado.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-6 space-y-6">
                    <div className="grid grid-cols-3 gap-4 text-center">
                      <div className="p-4 bg-background border-input/40 border dark:border-border rounded-2xl">
                        <p className="text-[9px] font-black uppercase text-slate-400 dark:text-muted-foreground">IVA Débito Fiscal</p>
                        <p className="text-lg font-black text-foreground mt-1">${totalDebitFiscal.toFixed(2)}</p>
                      </div>
                      <div className="p-4 bg-background border-input/40 border dark:border-border rounded-2xl">
                        <p className="text-[9px] font-black uppercase text-slate-400 dark:text-muted-foreground">IVA Crédito Fiscal</p>
                        <p className="text-lg font-black text-foreground mt-1">${totalCreditFiscal.toFixed(2)}</p>
                      </div>
                      <div className="p-4 bg-background border-input/40 border dark:border-border rounded-2xl">
                        <p className="text-[9px] font-black uppercase text-slate-400 dark:text-muted-foreground">Saldo a Pagar (F07)</p>
                        <p className={`text-lg font-black mt-1 ${f07TaxBalance >= 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          ${Math.abs(f07TaxBalance).toFixed(2)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <h4 className="font-bold text-xs text-slate-800 dark:text-foreground uppercase tracking-wider">Libros Oficiales Disponibles</h4>
                      <div className="divide-y border border-slate-100 dark:border-border rounded-2xl overflow-hidden bg-slate-50/30 dark:bg-muted/10">
                        <div className="p-4 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-muted/20">
                          <div>
                            <span className="text-xs font-bold text-foreground block">Libro de Ventas a Consumidores Finales</span>
                            <span className="text-[10px] text-slate-400 dark:text-muted-foreground block mt-0.5">{filteredSalesCF.length} documentos emitidos.</span>
                          </div>
                          <Button size="sm" variant="outline" className="rounded-xl text-[10px] font-bold dark:bg-card dark:text-foreground dark:border-border" onClick={() => handleExportCSV('vcf')}>
                            Exportar CSV
                          </Button>
                        </div>
                        <div className="p-4 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-muted/20">
                          <div>
                            <span className="text-xs font-bold text-foreground block">Libro de Ventas a Contribuyentes</span>
                            <span className="text-[10px] text-slate-400 dark:text-muted-foreground block mt-0.5">{filteredSalesCCF.length} documentos emitidos.</span>
                          </div>
                          <Button size="sm" variant="outline" className="rounded-xl text-[10px] font-bold dark:bg-card dark:text-foreground dark:border-border" onClick={() => handleExportCSV('vc')}>
                            Exportar CSV
                          </Button>
                        </div>
                        <div className="p-4 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-muted/20">
                          <div>
                            <span className="text-xs font-bold text-foreground block">Libro de Compras y Crédito Fiscal</span>
                            <span className="text-[10px] text-slate-400 dark:text-muted-foreground block mt-0.5">{filteredPurchases.length} facturas registradas.</span>
                          </div>
                          <Button size="sm" variant="outline" className="rounded-xl text-[10px] font-bold dark:bg-card dark:text-foreground dark:border-border" onClick={() => handleExportCSV('compras')}>
                            Exportar CSV
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>

            {/* Comparativa de Estado de Resultados (P&L) por Sucursal */}
            <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
              <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-black">Estado de Resultados (P&amp;L) por Sucursal — {filterMonth}/{filterYear}</CardTitle>
                  <CardDescription className="text-xs">
                    Comparativa real de ventas, compras, gastos operativos y utilidad neta por tienda/sucursal.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/40 border-b border-border">
                      <TableRow>
                        <TableHead className="text-[10px] font-black uppercase px-4">Sucursal</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-center">Facturas</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right">Ventas ($)</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right">Compras ($)</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right">Gastos Op. ($)</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right">Utilidad ($)</TableHead>
                        <TableHead className="text-[10px] font-black uppercase text-right px-4">Margen %</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {branchPnlRows.map((row) => (
                        <TableRow key={row.id} className="hover:bg-muted/20">
                          <TableCell className="px-4 text-xs font-bold text-foreground">{row.name}</TableCell>
                          <TableCell className="text-center font-mono text-xs">{row.salesCount}</TableCell>
                          <TableCell className="text-right font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            ${row.ventas.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-rose-500">
                            -${row.compras.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-amber-600 dark:text-amber-400">
                            -${row.gastosOp.toFixed(2)}
                          </TableCell>
                          <TableCell className={`text-right font-mono text-xs font-black ${row.utilidad >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600'}`}>
                            ${row.utilidad.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right px-4">
                            <Badge variant="outline" className={`font-mono text-[10px] font-black ${row.margenPct >= 15 ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400' : row.margenPct >= 0 ? 'border-amber-500/40 text-amber-600' : 'border-rose-500/40 text-rose-600'}`}>
                              {row.margenPct.toFixed(1)}%
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB CAJA CHICA Y FACTURAS DE CONSUMO */}
          <TabsContent value="caja-chica" className="space-y-6 outline-none animate-in fade-in duration-300">
            <div className="flex flex-wrap items-center gap-2 bg-card border border-border p-1.5 rounded-2xl w-fit shadow-sm">
              <Button
                type="button"
                size="sm"
                variant={cajaChicaSubTab === 'caja' ? 'default' : 'ghost'}
                onClick={() => setCajaChicaSubTab('caja')}
                className="rounded-xl h-8 text-xs font-bold gap-1.5"
              >
                <Briefcase size={13} /> Caja Chica Menor
              </Button>
              <Button
                type="button"
                size="sm"
                variant={cajaChicaSubTab === 'consumos' ? 'default' : 'ghost'}
                onClick={() => setCajaChicaSubTab('consumos')}
                className="rounded-xl h-8 text-xs font-bold gap-1.5"
              >
                <FileText size={13} /> Facturas de Consumo (Luz · Agua · Internet · JSON)
                {utilityBills.length > 0 && (
                  <Badge variant="secondary" className="ml-1 text-[10px] h-4 px-1.5">
                    {utilityBills.length}
                  </Badge>
                )}
              </Button>
            </div>

            {cajaChicaSubTab === 'consumos' ? (
              <UtilityBillsTab
                bills={utilityBills}
                onBillsChange={setUtilityBills}
                onRefreshAccounting={loadAccountingData}
                filterMonth={filterMonth}
                filterYear={filterYear}
                closedPeriods={closedPeriods}
                ivaRate={settings.ivaRate}
                branches={branches}
                toast={toast}
              />
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-4">
                <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border">
                  <CardHeader className="p-6 border-b border-slate-100 dark:border-border">
                    <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                      <Briefcase className="text-blue-600" size={18} />
                      Liquidación de Caja Chica
                    </CardTitle>
                    <CardDescription className="text-xs">Registre egresos de caja chica y provisiones menores para gastos de la oficina.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-6 space-y-4">
                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-black uppercase text-slate-400">Descripción del Gasto</Label>
                      <Input 
                        placeholder="Ej. Combustible, papelería..." 
                        value={newEntry.description}
                        onChange={(e) => setNewEntry({ ...newEntry, description: e.target.value })}
                        className="h-11 bg-background border-input border-slate-100 dark:border-border rounded-xl text-xs text-foreground"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-[10px] font-black uppercase text-slate-400">Tipo de Gasto</Label>
                        <Select 
                          value={newEntry.account}
                          onValueChange={(val) => setNewEntry({ ...newEntry, account: val })}
                        >
                          <SelectTrigger className="h-11 bg-background border-input border-slate-100 dark:border-border rounded-xl text-xs font-bold text-foreground">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Gastos de Administración">Servicios y Administración</SelectItem>
                            <SelectItem value="Servicios Básicos">Energía y Agua</SelectItem>
                            <SelectItem value="Arrendamientos y Alquileres">Alquileres</SelectItem>
                            <SelectItem value="Otros Ingresos Operacionales">Otros Ajustes</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-[10px] font-black uppercase text-slate-400">Monto Invertido ($)</Label>
                        <Input 
                          type="number"
                          placeholder="0.00" 
                          value={newEntry.amount}
                          onChange={(e) => setNewEntry({ ...newEntry, amount: e.target.value })}
                          className="h-11 bg-background border-input border-slate-100 dark:border-border rounded-xl font-bold text-rose-600 text-sm text-foreground"
                        />
                      </div>
                    </div>

                    <Button 
                      onClick={handleAddJournalEntry}
                      disabled={!newEntry.description || !newEntry.amount}
                      className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 active:scale-95 transition-all mt-2"
                    >
                      <Plus className="mr-2" size={16} />
                      LIQUIDAR GASTO
                    </Button>
                  </CardContent>
                </Card>
              </div>

              <div className="lg:col-span-7">
                <Card className="bg-card border-border shadow-sm rounded-2xl border-slate-100 dark:border-border overflow-hidden">
                  <CardHeader className="p-6 border-b border-slate-100 dark:border-border">
                    <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                      <FileText className="text-blue-600" size={18} />
                      Historial Reciente de Caja Chica
                    </CardTitle>
                    <CardDescription className="text-xs">Listado de gastos liquidados y provisionados en el período actual.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-[10px] font-black uppercase px-6">Gasto / Concepto</TableHead>
                          <TableHead className="text-[10px] font-black uppercase">Clasificación Cuenta</TableHead>
                          <TableHead className="text-right text-[10px] font-black uppercase">Monto</TableHead>
                          <TableHead className="w-12 px-6"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {journal?.filter(j => j.type === 'Egreso' || j.type === 'Ingreso').length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center py-16 text-slate-400 dark:text-muted-foreground italic text-xs">
                              No hay gastos de caja chica liquidados en este período.
                            </TableCell>
                          </TableRow>
                        ) : journal?.filter(j => j.type === 'Egreso' || j.type === 'Ingreso').map((j) => (
                          <TableRow key={j.id} className="hover:bg-slate-50 dark:hover:bg-muted/20">
                            <TableCell className="px-6 font-bold text-xs text-foreground">{j.description}</TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="text-[9px] font-bold">
                                {j.account}
                              </Badge>
                            </TableCell>
                            <TableCell className={`text-right text-xs font-black ${j.type === 'Egreso' ? 'text-rose-600' : 'text-emerald-600'}`}>
                              {j.type === 'Egreso' ? '-' : '+'}${j.amount.toFixed(2)}
                            </TableCell>
                            <TableCell className="px-6 text-right">
                              <Button variant="ghost" size="icon" onClick={() => handleDeleteEntry(j.id)} className="h-8 w-8 text-slate-400 dark:text-muted-foreground hover:text-rose-600">
                                <Trash2 size={14} />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>
            </div>
            )}
          </TabsContent>

          <TabsContent value="cuentas-pagar" className="space-y-6 outline-none animate-in fade-in duration-300">
            <Card className="border shadow-md rounded-2xl bg-card border-border shadow-sm border-slate-100 dark:border-border overflow-hidden">
              <CardHeader className="bg-card text-card-foreground p-6 border-b border-border flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-black uppercase tracking-tight flex items-center gap-2">
                    <FileText className="text-rose-400" size={20} />
                    Cuentas por Pagar (Proveedores)
                  </CardTitle>
                  <CardDescription className="text-slate-400 text-xs">Gestión de compras al crédito pendientes de pago.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50/50 dark:bg-slate-900/50 border-b-slate-100 dark:border-b-border">
                      <TableHead className="text-[10px] font-black uppercase text-slate-400">ID Compra</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-slate-400">Fecha Ingreso</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-slate-400">Crédito (Días)</TableHead>
                      <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Vencimiento</TableHead>
                      <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Total ($)</TableHead>
                      <TableHead className="text-center w-24"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {purchases.filter(p => p.paymentMethod === 'Credito' && p.paymentStatus === 'PENDIENTE').length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-32 text-center text-xs font-bold text-slate-400 dark:text-muted-foreground">
                          No hay cuentas por pagar pendientes en este momento.
                        </TableCell>
                      </TableRow>
                    ) : purchases.filter(p => p.paymentMethod === 'Credito' && p.paymentStatus === 'PENDIENTE').map((p) => {
                      const entryDate = new Date(p.timestamp);
                      const dueDate = new Date(entryDate);
                      dueDate.setDate(dueDate.getDate() + (p.creditDays || 0));
                      const isOverdue = dueDate < new Date();

                      return (
                        <TableRow key={p.id} className="border-b-slate-50 dark:border-b-border/50">
                          <TableCell className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                            {p.orderId}
                          </TableCell>
                          <TableCell className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {entryDate.toLocaleDateString()}
                          </TableCell>
                          <TableCell className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            {p.creditDays || 0}
                          </TableCell>
                          <TableCell className="text-right">
                            <span className={`text-xs font-black ${isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                              {dueDate.toLocaleDateString()}
                            </span>
                            {isOverdue && <span className="block text-[9px] text-rose-500 uppercase tracking-tighter">¡Vencida!</span>}
                          </TableCell>
                          <TableCell className="text-right font-black text-slate-800 dark:text-foreground text-sm">
                            ${p.total.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-center">
                            <Button 
                              onClick={() => handleMarkPurchaseAsPaid(p.id)} 
                              size="sm" 
                              className="h-8 bg-emerald-600 hover:bg-emerald-700 text-[10px] font-bold text-white"
                            >
                              PAGAR
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* 3. BALANCE GENERAL (ESTADO DE SITUACIÓN FINANCIERA PARA CONTADOR Y GERENCIA) */}
          <TabsContent value="balance-general" className="space-y-6 outline-none">
            <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
              <CardHeader className="p-6 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-base font-black text-foreground flex items-center gap-2">
                      <Scale className="text-blue-600" size={18} />
                      Balance General (Estado de Situación Financiera)
                    </CardTitle>
                    <Badge
                      className={
                        balanceSheetData.isBalanced
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-0 text-[10px] font-bold'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-0 text-[10px] font-bold'
                      }
                    >
                      {balanceSheetData.isBalanced
                        ? '✓ Ecuación Cuadrada'
                        : `Diferencia: $${Math.abs(balanceSheetData.difference).toFixed(2)}`}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs mt-1">
                    Resumen contable al período {filterMonth}/{filterYear} — Ecuación: Activo = Pasivo + Patrimonio (incluye Resultado del Ejercicio).
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => window.print()}
                    className="rounded-xl h-9 text-xs font-bold gap-1.5"
                  >
                    <Printer size={14} /> Imprimir
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={exportingPackage}
                    onClick={handleExportAccountantPackage}
                    className="rounded-xl h-9 text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <FileSpreadsheet size={14} /> Descargar Excel Contador
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="p-6 space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Columna Izquierda: ACTIVOS */}
                  <div className="rounded-2xl border border-border overflow-hidden bg-background/50">
                    <div className="px-4 py-3 bg-blue-50/70 dark:bg-blue-950/30 border-b border-border flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-blue-700 dark:text-blue-300">
                        1. Activos
                      </span>
                      <span className="text-sm font-black font-mono text-blue-700 dark:text-blue-300">
                        ${balanceSheetData.totalAssets.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <Table>
                      <TableBody>
                        {balanceSheetData.assets.map(acc => (
                          <TableRow key={acc.code} className="border-b-border/40">
                            <TableCell className="font-mono text-xs font-bold text-muted-foreground w-16">{acc.code}</TableCell>
                            <TableCell className="text-xs font-medium text-foreground">{acc.name}</TableCell>
                            <TableCell className="text-right font-mono text-xs font-bold text-foreground">
                              ${acc.finalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </TableCell>
                          </TableRow>
                        ))}
                        <TableRow className="bg-slate-50 dark:bg-slate-900/60 font-black">
                          <TableCell colSpan={2} className="text-xs uppercase text-foreground">Total Activos</TableCell>
                          <TableCell className="text-right font-mono text-sm text-blue-600 dark:text-blue-400">
                            ${balanceSheetData.totalAssets.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>

                  {/* Columna Derecha: PASIVOS + PATRIMONIO */}
                  <div className="space-y-4">
                    {/* PASIVOS */}
                    <div className="rounded-2xl border border-border overflow-hidden bg-background/50">
                      <div className="px-4 py-3 bg-rose-50/70 dark:bg-rose-950/30 border-b border-border flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-rose-700 dark:text-rose-300">
                          2. Pasivos
                        </span>
                        <span className="text-sm font-black font-mono text-rose-700 dark:text-rose-300">
                          ${balanceSheetData.totalLiabilities.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <Table>
                        <TableBody>
                          {balanceSheetData.liabilities.map(acc => (
                            <TableRow key={acc.code} className="border-b-border/40">
                              <TableCell className="font-mono text-xs font-bold text-muted-foreground w-16">{acc.code}</TableCell>
                              <TableCell className="text-xs font-medium text-foreground">{acc.name}</TableCell>
                              <TableCell className="text-right font-mono text-xs font-bold text-foreground">
                                ${acc.finalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="bg-slate-50 dark:bg-slate-900/60 font-black">
                            <TableCell colSpan={2} className="text-xs uppercase text-foreground">Total Pasivos</TableCell>
                            <TableCell className="text-right font-mono text-sm text-rose-600 dark:text-rose-400">
                              ${balanceSheetData.totalLiabilities.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </div>

                    {/* PATRIMONIO */}
                    <div className="rounded-2xl border border-border overflow-hidden bg-background/50">
                      <div className="px-4 py-3 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-border flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                          3. Patrimonio
                        </span>
                        <span className="text-sm font-black font-mono text-emerald-700 dark:text-emerald-300">
                          ${balanceSheetData.totalEquityWithResult.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <Table>
                        <TableBody>
                          {balanceSheetData.equity.map(acc => (
                            <TableRow key={acc.code} className="border-b-border/40">
                              <TableCell className="font-mono text-xs font-bold text-muted-foreground w-16">{acc.code}</TableCell>
                              <TableCell className="text-xs font-medium text-foreground">{acc.name}</TableCell>
                              <TableCell className="text-right font-mono text-xs font-bold text-foreground">
                                ${acc.finalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="border-b-border/40 bg-emerald-50/30 dark:bg-emerald-950/10">
                            <TableCell className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 w-16">3999</TableCell>
                            <TableCell className="text-xs font-bold text-foreground">Resultado del Ejercicio (Ingresos − Costos/Gastos)</TableCell>
                            <TableCell className={`text-right font-mono text-xs font-black ${balanceSheetData.periodResult >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              ${balanceSheetData.periodResult.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </TableCell>
                          </TableRow>
                          <TableRow className="bg-slate-100 dark:bg-slate-900 font-black">
                            <TableCell colSpan={2} className="text-xs uppercase text-foreground">Total Pasivo + Patrimonio</TableCell>
                            <TableCell className="text-right font-mono text-sm text-emerald-600 dark:text-emerald-400">
                              ${balanceSheetData.totalLiabilitiesAndEquity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

        </Tabs>
      </div>

      {/* --- MODAL NUEVO ASIENTO SIMPLE --- */}
      <Dialog open={isJournalModalOpen} onOpenChange={setIsJournalModalOpen}>
        <DialogContent className="rounded-2xl max-w-[90vw] md:max-w-sm bg-card border-border shadow-sm text-foreground border-slate-100 dark:border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-foreground">
               <PlusCircle className="text-blue-600" /> Nuevo Movimiento Simple
            </DialogTitle>
            <DialogDescription className="text-xs dark:text-muted-foreground">Registre cobros directos, planilla, servicios o caja chica.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
               <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Descripción del Movimiento</Label>
               <Input 
                 placeholder="Ej. Pago de Internet corporativo..." 
                 value={newEntry.description} 
                 onChange={e => setNewEntry({...newEntry, description: e.target.value})}
                 className="rounded-xl text-xs bg-card border-border shadow-sm border-slate-200 dark:border-border text-foreground"
               />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                 <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Monto ($)</Label>
                 <Input 
                   type="number" 
                   placeholder="0.00" 
                   value={newEntry.amount} 
                   onChange={e => setNewEntry({...newEntry, amount: e.target.value})}
                   className="rounded-xl font-bold text-xs bg-card border-border shadow-sm border-slate-200 dark:border-border text-foreground"
                 />
              </div>
              <div className="space-y-2">
                 <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Tipo de Flujo</Label>
                 <Select value={newEntry.type} onValueChange={(v) => setNewEntry({...newEntry, type: v})}>
                    <SelectTrigger className="h-10 rounded-xl text-xs bg-card border-border shadow-sm border-slate-200 dark:border-border text-foreground">
                       <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                       <SelectItem value="Ingreso" className="text-xs">Ingreso</SelectItem>
                       <SelectItem value="Egreso" className="text-xs">Egreso</SelectItem>
                    </SelectContent>
                 </Select>
              </div>
             </div>
            <div className="space-y-2">
               <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Cuenta de Clasificación</Label>
               <Select value={newEntry.account} onValueChange={(v) => setNewEntry({...newEntry, account: v})}>
                  <SelectTrigger className="h-10 rounded-xl text-xs bg-card border-border shadow-sm border-slate-200 dark:border-border text-foreground">
                     <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                     <SelectItem value="Gastos de Administración" className="text-xs">Gastos de Administración</SelectItem>
                     <SelectItem value="Sueldos y Prestaciones (Planilla)" className="text-xs">Sueldos y Prestaciones (Planilla)</SelectItem>
                     <SelectItem value="Servicios Básicos" className="text-xs">Servicios Básicos</SelectItem>
                     <SelectItem value="Arrendamientos y Alquileres" className="text-xs">Arrendamientos y Alquileres</SelectItem>
                  </SelectContent>
               </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                 <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Sucursal (Opcional)</Label>
                 <Select value={newEntry.branchId} onValueChange={(v) => setNewEntry({...newEntry, branchId: v === 'none' ? '' : v})}>
                    <SelectTrigger className="h-10 rounded-xl text-xs bg-card border-border shadow-sm border-slate-200 dark:border-border text-foreground">
                       <SelectValue placeholder="Ninguna" />
                    </SelectTrigger>
                    <SelectContent>
                       <SelectItem value="none" className="text-xs">Ninguna</SelectItem>
                       {branches.map(b => <SelectItem key={b.id} value={b.id} className="text-xs">{b.name}</SelectItem>)}
                    </SelectContent>
                 </Select>
              </div>
              <div className="space-y-2">
                 <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Centro de Costo (Opcional)</Label>
                 <Select value={newEntry.costCenterId} onValueChange={(v) => setNewEntry({...newEntry, costCenterId: v === 'none' ? '' : v})}>
                    <SelectTrigger className="h-10 rounded-xl text-xs bg-card border-border shadow-sm border-slate-200 dark:border-border text-foreground">
                       <SelectValue placeholder="Ninguno" />
                    </SelectTrigger>
                    <SelectContent>
                       <SelectItem value="none" className="text-xs">Ninguno</SelectItem>
                       {costCenters.map(c => <SelectItem key={c.id} value={c.id} className="text-xs">{c.name}</SelectItem>)}
                    </SelectContent>
                 </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold h-11 rounded-xl shadow-md text-xs" onClick={handleAddJournalEntry}>
               REGISTRAR MOVIMIENTO
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* --- MODAL NUEVO ASIENTO AVANZADO (DOBLE ENTRADA) --- */}
      <Dialog open={isAdvancedModalOpen} onOpenChange={setIsAdvancedModalOpen}>
        <DialogContent className="rounded-2xl max-w-[95vw] md:max-w-xl bg-card border-border shadow-sm border-slate-100 dark:border-border text-foreground">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-foreground">
               <ArrowRightLeft className="text-blue-600" size={18} /> Partida Contable de Doble Entrada
            </DialogTitle>
            <DialogDescription className="text-xs dark:text-muted-foreground">
               Ingrese el concepto, fecha y los cargos y abonos correspondientes. Recuerde que el asiento debe estar cuadrado.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Concepto General de la Partida</Label>
                <Input 
                  placeholder="Ej. Registro de costo de venta y salida de almacén..." 
                  value={advDescription} 
                  onChange={e => setAdvDescription(e.target.value)}
                  className="rounded-xl text-xs h-9 border-slate-200 dark:border-border bg-card border-border shadow-sm text-foreground"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Fecha</Label>
                <Input 
                  type="date" 
                  value={advDate} 
                  onChange={e => setAdvDate(e.target.value)}
                  className="rounded-xl text-xs h-9 border-slate-200 dark:border-border bg-card border-border shadow-sm font-bold text-foreground"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Sucursal (Opcional)</Label>
                <Select value={advBranchId} onValueChange={(v) => setAdvBranchId(v === 'none' ? '' : v)}>
                  <SelectTrigger className="h-9 rounded-xl text-xs bg-card border-border shadow-sm border-slate-200 dark:border-border text-foreground">
                    <SelectValue placeholder="Ninguna" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">Ninguna</SelectItem>
                    {branches.map(b => <SelectItem key={b.id} value={b.id} className="text-xs">{b.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground">Centro de Costo (Opcional)</Label>
                <Select value={advCostCenterId} onValueChange={(v) => setAdvCostCenterId(v === 'none' ? '' : v)}>
                  <SelectTrigger className="h-9 rounded-xl text-xs bg-card border-border shadow-sm border-slate-200 dark:border-border text-foreground">
                    <SelectValue placeholder="Ninguno" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">Ninguno</SelectItem>
                    {costCenters.map(c => <SelectItem key={c.id} value={c.id} className="text-xs">{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="border border-slate-100 dark:border-border rounded-2xl overflow-hidden bg-slate-50/50 dark:bg-muted/10">
              <div className="max-h-60 overflow-y-auto">
                <Table>
                  <TableHeader className="bg-card border-border shadow-sm/50">
                    <TableRow className="h-8">
                      <TableHead className="text-[9px] uppercase font-bold py-1">Cuenta Contable</TableHead>
                      <TableHead className="w-24 text-[9px] uppercase font-bold py-1">Cargo (Debe)</TableHead>
                      <TableHead className="w-24 text-[9px] uppercase font-bold py-1">Abono (Haber)</TableHead>
                      <TableHead className="w-10 py-1"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {advLines.map((line, idx) => (
                      <TableRow key={line.accountCode + '-' + idx} className="hover:bg-slate-100/30 dark:hover:bg-muted/10">
                        <TableCell className="p-1">
                          <Select 
                            value={line.accountCode} 
                            onValueChange={(v) => handleLineChange(idx, 'accountCode', v)}
                          >
                            <SelectTrigger className="h-8 text-[11px] rounded-lg bg-card border-border shadow-sm border-slate-200 dark:border-border text-foreground">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {catalogAccounts.filter((c) => c.active !== false).map(c => (
                                <SelectItem key={c.code} value={c.code} className="text-[11px]">
                                  {c.code} - {c.name} ({c.group})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="p-1">
                          <Input 
                            type="number"
                            placeholder="0.00"
                            value={line.debit}
                            onChange={(e) => handleLineChange(idx, 'debit', e.target.value)}
                            onFocus={e => e.target.select()}
                            className="h-8 w-24 text-right text-[11px] font-mono font-bold bg-card border-border shadow-sm border-slate-200 dark:border-border rounded-lg text-foreground"
                          />
                        </TableCell>
                        <TableCell className="p-1">
                          <Input 
                            type="number"
                            placeholder="0.00"
                            value={line.credit}
                            onChange={(e) => handleLineChange(idx, 'credit', e.target.value)}
                            onFocus={e => e.target.select()}
                            className="h-8 w-24 text-right text-[11px] font-mono font-bold bg-card border-border shadow-sm border-slate-200 dark:border-border rounded-lg text-foreground"
                          />
                        </TableCell>
                        <TableCell className="p-1 text-center">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="h-6 w-6 text-slate-400 dark:text-muted-foreground hover:text-rose-500 rounded-md"
                            onClick={() => handleRemoveLine(idx)}
                            disabled={advLines.length <= 2}
                          >
                            <Trash2 size={12} />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="p-2 bg-background border-input/40 border-t border-white/10 border-slate-100 dark:border-border">
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="rounded-lg h-7 text-[10px] font-bold border-slate-200 dark:border-border bg-card border-border shadow-sm" 
                  onClick={handleAddLine}
                >
                  <Plus size={10} className="mr-1" /> Añadir Cuenta
                </Button>
              </div>
            </div>

            <div className="flex justify-between items-center p-3 rounded-2xl border border-slate-100 dark:border-border text-xs font-bold bg-card border-border shadow-sm">
              <div className="flex gap-4">
                <div>
                  <span className="text-[9px] uppercase text-slate-400 dark:text-muted-foreground block">Total Debe</span>
                  <span className="text-foreground">${totalDebitLines.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-[9px] uppercase text-slate-400 dark:text-muted-foreground block">Total Haber</span>
                  <span className="text-foreground">${totalCreditLines.toFixed(2)}</span>
                </div>
              </div>
              <div className="text-right">
                {isBalanced ? (
                  <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold flex gap-1 h-6">
                    <Check size={12} /> Asiento Cuadrado
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="font-bold flex gap-1 h-6">
                    <AlertCircle size={12} /> Descuadrado (${Math.abs(balanceDifference).toFixed(2)})
                  </Badge>
                )}
              </div>
            </div>

          </div>

          <DialogFooter>
            <Button 
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black h-12 rounded-xl text-xs" 
              onClick={handleAddAdvancedEntry}
              disabled={!isBalanced}
            >
              REGISTRAR PARTIDA CONTABLE
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* --- DIALOG DETALLE PARTIDA AVANZADA --- */}
      <Dialog open={selectedAdvEntry !== null} onOpenChange={() => setSelectedAdvEntry(null)}>
        {selectedAdvEntry && (
          <DialogContent className="rounded-2xl max-w-lg bg-card border-border shadow-sm border-slate-100 dark:border-border text-foreground overflow-y-auto max-h-[90vh]">
            <style dangerouslySetInnerHTML={{__html: `
              @media print {
                body * {
                  visibility: hidden;
                }
                #print-voucher, #print-voucher * {
                  visibility: visible;
                }
                #print-voucher {
                  position: absolute;
                  left: 0;
                  top: 0;
                  width: 100%;
                  background: white !important;
                  color: black !important;
                  padding: 24px;
                }
                .no-print {
                  display: none !important;
                }
              }
            `}} />

            <div id="print-voucher" className="space-y-6">
              {/* Header de impresión */}
              <div className="border-b pb-4">
                <h2 className="text-sm font-black tracking-widest text-slate-800 dark:text-white uppercase">ERP NEXWAY</h2>
                <h3 className="text-xs font-bold text-slate-500 uppercase mt-0.5">Comprobante de Diario Contable</h3>
                <div className="grid grid-cols-2 gap-2 mt-4 text-[10px] text-slate-600 dark:text-slate-400">
                  <div>
                    <span className="font-bold">Fecha de Emisión: </span>
                    {new Date(selectedAdvEntry.timestamp).toLocaleDateString()}
                  </div>
                  <div>
                    <span className="font-bold">Hora: </span>
                    {new Date(selectedAdvEntry.timestamp).toLocaleTimeString()}
                  </div>
                  <div>
                    <span className="font-bold">Tipo de Partida: </span>
                    {selectedAdvEntry.type}
                  </div>
                  <div>
                    <span className="font-bold">Estado: </span>
                    CERRADO
                  </div>
                </div>
              </div>

              {/* Concepto */}
              <div className="bg-slate-50 dark:bg-white/5 p-3 rounded-xl border border-slate-100 dark:border-border">
                <span className="text-[9px] font-bold uppercase text-slate-400 dark:text-muted-foreground block">Concepto de la Partida</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{selectedAdvEntry.description}</span>
              </div>

              {/* Detalle de Cuentas */}
              <div className="border border-slate-100 dark:border-border rounded-xl overflow-hidden bg-slate-50/50 dark:bg-white/5">
                <Table>
                  <TableHeader className="bg-slate-100 dark:bg-zinc-900 border-b">
                    <TableRow className="h-8">
                      <TableHead className="text-[9px] uppercase font-black py-1">Cuenta / Código</TableHead>
                      <TableHead className="w-24 text-[9px] uppercase font-black py-1 text-right">Debe</TableHead>
                      <TableHead className="w-24 text-[9px] uppercase font-black py-1 text-right">Haber</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(() => {
                      const lines = selectedAdvEntry.lines && selectedAdvEntry.lines.length > 0
                        ? selectedAdvEntry.lines
                        : selectedAdvEntry.type === 'Ingreso'
                          ? [
                              { accountCode: '1101', accountName: 'Efectivo y Equivalentes de Efectivo', debit: selectedAdvEntry.amount, credit: 0 },
                              { accountCode: '4101', accountName: 'Ventas de Mercadería Gravadas', debit: 0, credit: selectedAdvEntry.amount }
                            ]
                          : selectedAdvEntry.type === 'Egreso'
                            ? [
                                { accountCode: '6101', accountName: 'Gastos de Administración', debit: selectedAdvEntry.amount, credit: 0 },
                                { accountCode: '1101', accountName: 'Efectivo y Equivalentes de Efectivo', debit: 0, credit: selectedAdvEntry.amount }
                              ]
                            : [];
                      
                      return lines.map((l: any, i: number) => (
                        <TableRow key={i} className="hover:bg-slate-50/50 dark:hover:bg-muted/20">
                          <TableCell className="py-2">
                            <span className="font-mono text-[10px] font-bold text-indigo-500 block">{l.accountCode}</span>
                            <span className="text-[10px] font-semibold text-slate-800 dark:text-foreground block">{l.accountName}</span>
                          </TableCell>
                          <TableCell className="py-2 text-[10px] font-mono font-bold text-right text-slate-900 dark:text-white">
                            {l.debit > 0 ? `$${l.debit.toFixed(2)}` : '-'}
                          </TableCell>
                          <TableCell className="py-2 text-[10px] font-mono font-bold text-right text-slate-900 dark:text-white">
                            {l.credit > 0 ? `$${l.credit.toFixed(2)}` : '-'}
                          </TableCell>
                        </TableRow>
                      ));
                    })()}

                    {/* Fila de Totales */}
                    <TableRow className="bg-slate-100 dark:bg-zinc-900 font-bold border-t">
                      <TableCell className="text-[10px] uppercase font-black text-slate-700 dark:text-slate-300">Totales Partida:</TableCell>
                      <TableCell className="text-[10px] font-mono text-right text-slate-900 dark:text-white">${selectedAdvEntry.amount?.toFixed(2)}</TableCell>
                      <TableCell className="text-[10px] font-mono text-right text-slate-900 dark:text-white">${selectedAdvEntry.amount?.toFixed(2)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>

              {/* Bloque de Firmas para Impresión */}
              <div className="grid grid-cols-3 gap-4 pt-10 text-center text-[9px] text-slate-600 dark:text-slate-400 mt-8">
                <div className="border-t pt-2">
                  <p className="font-bold">Preparado Por</p>
                  <p className="mt-8">Firma / Sello</p>
                </div>
                <div className="border-t pt-2">
                  <p className="font-bold">Revisado Por</p>
                  <p className="mt-8">Firma / Sello</p>
                </div>
                <div className="border-t pt-2">
                  <p className="font-bold">Autorizado Por</p>
                  <p className="mt-8">Firma / Sello</p>
                </div>
              </div>
            </div>

            <DialogFooter className="flex gap-2 w-full mt-4 no-print">
              <Button 
                onClick={() => { if (typeof window !== 'undefined') window.print(); }} 
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold h-10 rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Printer size={13} /> Imprimir Comprobante
              </Button>
              <Button 
                onClick={() => setSelectedAdvEntry(null)} 
                className="flex-1 bg-slate-900 dark:bg-slate-800 text-white font-bold h-10 rounded-xl text-xs hover:bg-slate-800"
              >
                Cerrar Vista
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* MODAL EDITOR DE 4 CÓDIGOS DE CLASIFICACIÓN RENTA MH (2025/2026) */}
      <Dialog open={!!editingClsDoc} onOpenChange={(open) => !open && setEditingClsDoc(null)}>
        {editingClsDoc && (
          <DialogContent className="max-w-md rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-base font-black">Clasificación Renta MH (4 Códigos)</DialogTitle>
              <DialogDescription className="text-xs">
                Documento: <span className="font-bold text-foreground">{editingClsDoc.title}</span>. Se incluirá en el CSV oficial DGII (;).
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-400">1. Tipo de Operación (Renta)</Label>
                <Select
                  value={editingClsDoc.cls.tipoOperacion}
                  onValueChange={(v) =>
                    setEditingClsDoc((prev) =>
                      prev ? { ...prev, cls: { ...prev.cls, tipoOperacion: v as MhRentClassification['tipoOperacion'] } } : null
                    )
                  }
                >
                  <SelectTrigger className="h-9 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MH_TIPO_OPERACION_RENTA.map((o) => (
                      <SelectItem key={o.code} value={o.code} className="text-xs">{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-400">2. Clasificación (Costo vs. Gasto)</Label>
                <Select
                  value={editingClsDoc.cls.clasificacion}
                  onValueChange={(v) =>
                    setEditingClsDoc((prev) =>
                      prev ? { ...prev, cls: { ...prev.cls, clasificacion: v as MhRentClassification['clasificacion'] } } : null
                    )
                  }
                >
                  <SelectTrigger className="h-9 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MH_CLASIFICACION_RENTA.map((o) => (
                      <SelectItem key={o.code} value={o.code} className="text-xs">{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-400">3. Sector Económico</Label>
                <Select
                  value={editingClsDoc.cls.sector}
                  onValueChange={(v) =>
                    setEditingClsDoc((prev) =>
                      prev ? { ...prev, cls: { ...prev.cls, sector: v as MhRentClassification['sector'] } } : null
                    )
                  }
                >
                  <SelectTrigger className="h-9 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MH_SECTOR_RENTA.map((o) => (
                      <SelectItem key={o.code} value={o.code} className="text-xs">{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-400">4. Tipo de Costo / Gasto</Label>
                <Select
                  value={editingClsDoc.cls.tipoCostoGasto}
                  onValueChange={(v) =>
                    setEditingClsDoc((prev) =>
                      prev ? { ...prev, cls: { ...prev.cls, tipoCostoGasto: v as MhRentClassification['tipoCostoGasto'] } } : null
                    )
                  }
                >
                  <SelectTrigger className="h-9 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MH_TIPO_COSTO_GASTO_RENTA.map((o) => (
                      <SelectItem key={o.code} value={o.code} className="text-xs">{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingClsDoc(null)} className="rounded-xl text-xs">
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={savingCls}
                onClick={handleSaveRowMhClassification}
                className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold"
              >
                {savingCls ? 'Guardando...' : 'Guardar Códigos MH'}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}