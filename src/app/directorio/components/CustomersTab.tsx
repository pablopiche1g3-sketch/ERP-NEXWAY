'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Users, 
  ArrowLeft, 
  Search, 
  Trash2, 
  Mail, 
  Phone, 
  MapPin, 
  Hash, 
  BadgeInfo, 
  Building2, 
  User, 
  Briefcase,
  UserCheck,
  Loader2,
  Plus,
  Pencil,
  Lock,
  FileSpreadsheet,
  Upload,
  Download,
  Calendar,
  Settings,
  ClipboardList,
  Eye,
  MessageCircle,
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  FileText,
  DollarSign,
  TrendingUp,
  ShieldCheck,
  Filter,
  ExternalLink,
  Sparkles,
  LayoutGrid,
  LayoutList,
  Copy,
  Receipt,
  Save,
  Printer,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { verifySecurityPin } from '@/lib/credit-authorization';
import {
  DEFAULT_CREDIT_DOSSIER,
  GUARANTEE_TYPE_LABELS,
  buildCreditApplicationContractHtml,
  type CreditGuaranteeType,
  type CustomerCreditDossier,
} from '@/lib/credit-dossier';
import { loadPrintBranding, printHtmlDocument } from '@/lib/print-engine';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useRouter } from 'next/navigation';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { ModeToggle } from '@/components/mode-toggle';
import { PriceListManager } from '@/components/PriceListManager';
import { HaciendaGiroSelector } from '@/components/shared/HaciendaGiroSelector';
import {
  CAT_012_DEPARTAMENTOS,
  findDepartmentCode,
  findMunicipalityList,
  parseCustomerFromDteJson,
  validateContribuyenteMH
} from '@/lib/hacienda-sv-catalogs';
import { parseCoordsFromText } from '@/components/CrmMap';
import { scoreSmartMatch } from '@/lib/smart-search';
import * as XLSX from 'xlsx';

export interface CustomerRecord {
  id: string;
  name: string;
  commercial_name?: string;
  nit?: string;
  nrc?: string;
  giro?: string;
  cod_actividad?: string;
  email?: string;
  phone?: string;
  address?: string;
  maps_url?: string;
  lat?: number | null;
  lng?: number | null;
  department?: string;
  department_code?: string;
  municipality?: string;
  municipality_code?: string;
  type?: string;
  category?: string;
  is_authorized_credit?: boolean;
  credit_limit?: number;
  credit_days?: number;
  balance?: number;
  is_gran_contribuyente?: boolean;
  notes?: string;
  price_list_id?: string;
  created_at?: string;
}

export default function CustomersTab() {
  const router = useRouter();
  const { toast } = useToast();
  
  // Pestaña principal
  const [mainTab, setMainTab] = useState('cartera');
  const dteCustomerJsonRef = useRef<HTMLInputElement | null>(null);

  // Búsqueda y filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [showAllCustomers, setShowAllCustomers] = useState(false);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [typeFilter, setTypeFilter] = useState<'all' | 'cf' | 'ccf' | 'credit'>('all');
  const [activeFormTab, setActiveFormTab] = useState<'cf' | 'ccf'>('cf');
  const [quickNoteDraft, setQuickNoteDraft] = useState('');
  const [savingQuickNote, setSavingQuickNote] = useState(false);

  // Formulario de Alta
  const [form, setForm] = useState({
    name: '',
    commercial_name: '',
    nit: '',
    nrc: '',
    giro: '',
    cod_actividad: '',
    email: '',
    phone: '',
    address: '',
    maps_url: '',
    department: 'San Salvador',
    department_code: '06',
    municipality: 'San Salvador Centro (San Salvador / Mejicanos / Cuscatancingo / Ayutuxtepeque)',
    municipality_code: '23',
    is_authorized_credit: false,
    credit_limit: '0.00',
    credit_days: '30',
    is_gran_contribuyente: false,
    price_list_id: '',
    notes: ''
  });

  // Modal de Edición
  const [editingCustomer, setEditingCustomer] = useState<CustomerRecord | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    id: '',
    name: '',
    commercial_name: '',
    nit: '',
    nrc: '',
    giro: '',
    cod_actividad: '',
    email: '',
    phone: '',
    address: '',
    maps_url: '',
    department: 'San Salvador',
    department_code: '06',
    municipality: 'San Salvador Centro (San Salvador / Mejicanos / Cuscatancingo / Ayutuxtepeque)',
    municipality_code: '23',
    type: 'Individual',
    category: 'Consumidor Final',
    is_authorized_credit: false,
    credit_limit: '0.00',
    credit_days: '30',
    is_gran_contribuyente: false,
    price_list_id: '',
    notes: ''
  });
  const [editCreditDossier, setEditCreditDossier] = useState<CustomerCreditDossier>({ ...DEFAULT_CREDIT_DOSSIER });

  // Modal de Ficha 360°
  const [selectedCust360, setSelectedCust360] = useState<CustomerRecord | null>(null);
  const [custSalesHistory, setCustSalesHistory] = useState<any[]>([]);
  const [loadingCustSales, setLoadingCustSales] = useState(false);

  // Listas de Precios
  const [priceLists, setPriceLists] = useState<any[]>([]);
  const [selectedListId, setSelectedListId] = useState<string>('');
  const [newListName, setNewListName] = useState('');
  const [priceListItems, setPriceListItems] = useState<any[]>([]);
  const [loadingListItems, setLoadingListItems] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [itemsSearchTerm, setItemsSearchTerm] = useState('');

  // Clientes cargados
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Cargar datos
  const loadCustomersData = async () => {
    try {
      setLoadingData(true);
      const [{ data, error }, { data: metaRow }] = await Promise.all([
        supabase.from('customers').select('*').order('name'),
        supabase.from('system_config').select('value').eq('key', 'customers_extended_metadata').maybeSingle()
      ]);
      
      if (error) throw error;

      let localMeta: Record<string, any> = {};
      if (typeof window !== 'undefined') {
        try {
          const rawLocal = localStorage.getItem('nexway_customers_extended_meta');
          if (rawLocal) localMeta = JSON.parse(rawLocal);
        } catch {
          // ignore
        }
      }
      const remoteMeta: Record<string, any> = (metaRow?.value && typeof metaRow.value === 'object') ? metaRow.value : {};
      const combinedMeta = { ...localMeta, ...remoteMeta };

      const enriched = (data || []).map((c: any) => ({
        ...c,
        ...(combinedMeta[c.id] || {})
      }));
      setCustomers(enriched);
    } catch (err: any) {
      console.error('Error al cargar clientes:', err);
      toast({
        variant: 'destructive',
        title: 'Error de Conexión',
        description: 'No se pudo cargar la cartera de clientes.'
      });
    } finally {
      setLoadingData(false);
    }
  };

  const loadPriceLists = async () => {
    try {
      const { data, error } = await supabase
        .from('price_lists')
        .select('*')
        .order('name');
      if (error) throw error;
      setPriceLists(data || []);
    } catch (err) {
      console.error('Error al cargar listas de precios:', err);
    }
  };

  const loadPriceListItems = async (listId: string) => {
    if (!listId) {
      setPriceListItems([]);
      return;
    }
    try {
      setLoadingListItems(true);
      const { data, error } = await supabase
        .from('price_list_items')
        .select('*')
        .eq('price_list_id', listId)
        .order('sku');
      if (error) throw error;
      setPriceListItems(data || []);
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudieron cargar los productos de la lista.' });
    } finally {
      setLoadingListItems(false);
    }
  };

  useEffect(() => {
    loadCustomersData();
    loadPriceLists();
    const onGlobalRefresh = () => {
      void loadCustomersData();
      void loadPriceLists();
    };
    window.addEventListener('nexway:global-refresh', onGlobalRefresh);
    return () => window.removeEventListener('nexway:global-refresh', onGlobalRefresh);
  }, []);

  useEffect(() => {
    if (selectedListId) {
      loadPriceListItems(selectedListId);
    } else {
      setPriceListItems([]);
    }
  }, [selectedListId]);

  // Cargar historial de ventas al abrir Ficha 360°
  const handleOpen360Modal = async (cust: CustomerRecord) => {
    setSelectedCust360(cust);
    setQuickNoteDraft(cust.notes || '');
    setLoadingCustSales(true);
    try {
      const { data, error } = await supabase
        .from('sales')
        .select('*')
        .or(`customer_id.eq.${cust.id},customer_name.ilike.%${cust.name}%`)
        .order('created_at', { ascending: false })
        .limit(10);

      if (!error && data) {
        setCustSalesHistory(data);
      } else {
        setCustSalesHistory([]);
      }
    } catch (e) {
      setCustSalesHistory([]);
    } finally {
      setLoadingCustSales(false);
    }
  };

  const saveCustomerExtendedMetadata = async (customerId: string, extra: Record<string, any>) => {
    if (!customerId) return;
    try {
      let currentMeta: Record<string, any> = {};
      if (typeof window !== 'undefined') {
        const rawLocal = localStorage.getItem('nexway_customers_extended_meta');
        if (rawLocal) currentMeta = JSON.parse(rawLocal);
      }
      const { data: metaRow } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'customers_extended_metadata')
        .maybeSingle();

      if (metaRow?.value && typeof metaRow.value === 'object') {
        currentMeta = { ...currentMeta, ...metaRow.value };
      }

      currentMeta[customerId] = { ...(currentMeta[customerId] || {}), ...extra };

      if (typeof window !== 'undefined') {
        localStorage.setItem('nexway_customers_extended_meta', JSON.stringify(currentMeta));
      }

      await supabase.from('system_config').upsert(
        {
          key: 'customers_extended_metadata',
          value: currentMeta},
        { onConflict: 'key' }
      );
    } catch (e) {
      console.warn('Advertencia guardando metadatos extendidos de cliente:', e);
    }
  };

  // Control obligatorio de PIN de usuario al habilitar o cambiar límite de crédito (sin excepción de rol)
  const [creditPinAction, setCreditPinAction] = useState<'create' | 'update' | null>(null);
  const [creditPinInput, setCreditPinInput] = useState('');
  const [verifyingCreditPin, setVerifyingCreditPin] = useState(false);

  const executeCreateCustomer = async () => {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const validPriceListId = form.price_list_id && uuidRegex.test(form.price_list_id.trim()) ? form.price_list_id.trim() : null;

      // Solo enviar columnas reales de public.customers para evitar error de columna en PostgREST
      const dbPayload: any = {
        name: form.name.trim(),
        nit: form.nit.trim() || null,
        nrc: form.nrc.trim() || null,
        giro: form.giro.trim() || null,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        type: activeFormTab === 'cf' ? 'Individual' : 'Empresa',
        category: activeFormTab === 'cf' ? 'Consumidor Final' : 'Crédito Fiscal',
        is_authorized_credit: form.is_authorized_credit,
        credit_limit: parseFloat(form.credit_limit) || 0.00,
        credit_days: parseInt(form.credit_days) || 30,
        price_list_id: validPriceListId
      };

      const { data: insertedCust, error } = await supabase
        .from('customers')
        .insert(dbPayload)
        .select('id')
        .single();
      if (error) throw error;

      if (insertedCust?.id) {
        const parsedGps = parseCoordsFromText(form.maps_url);
        await saveCustomerExtendedMetadata(insertedCust.id, {
          commercial_name: form.commercial_name.trim() || null,
          cod_actividad: form.cod_actividad.trim() || null,
          department: form.department || 'San Salvador',
          department_code: form.department_code || findDepartmentCode(form.department),
          municipality: form.municipality || 'San Salvador Centro (San Salvador / Mejicanos / Cuscatancingo / Ayutuxtepeque)',
          municipality_code: form.municipality_code || '23',
          is_gran_contribuyente: form.is_gran_contribuyente,
          maps_url: form.maps_url.trim() || null,
          lat: parsedGps ? parsedGps.lat : null,
          lng: parsedGps ? parsedGps.lng : null,
          notes: form.notes.trim() || null
        });
      }

      toast({ 
        title: "Cliente Registrado con Éxito", 
        description: `${form.name} se incorporó a la cartera comercial.` 
      });

      setForm({
        name: '',
        commercial_name: '',
        nit: '',
        nrc: '',
        giro: '',
        cod_actividad: '',
        email: '',
        phone: '',
        address: '',
        maps_url: '',
        department: 'San Salvador',
        department_code: '06',
        municipality: 'San Salvador Centro (San Salvador / Mejicanos / Cuscatancingo / Ayutuxtepeque)',
        municipality_code: '23',
        is_authorized_credit: false,
        credit_limit: '0.00',
        credit_days: '30',
        is_gran_contribuyente: false,
        price_list_id: '',
        notes: ''
      });

      await loadCustomersData();
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('nexway:bms-sync'));
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error al registrar", description: err.message });
    }
  };

  const executeUpdateCustomer = async () => {
    try {
      setIsSavingEdit(true);
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const validPriceListId = editForm.price_list_id && uuidRegex.test(editForm.price_list_id.trim()) ? editForm.price_list_id.trim() : null;

      // Solo actualizar columnas existentes en public.customers
      const dbUpdatePayload: any = {
        name: editForm.name.trim(),
        nit: editForm.nit.trim() || null,
        nrc: editForm.nrc.trim() || null,
        giro: editForm.giro.trim() || null,
        email: editForm.email.trim() || null,
        phone: editForm.phone.trim() || null,
        address: editForm.address.trim() || null,
        type: editForm.type,
        category: editForm.category,
        is_authorized_credit: editForm.is_authorized_credit,
        credit_limit: parseFloat(editForm.credit_limit) || 0.00,
        credit_days: parseInt(editForm.credit_days) || 30,
        price_list_id: validPriceListId
      };

      const { error } = await supabase
        .from('customers')
        .update(dbUpdatePayload)
        .eq('id', editForm.id);

      if (error) throw error;

      const parsedEditGps = parseCoordsFromText(editForm.maps_url);
      await saveCustomerExtendedMetadata(editForm.id, {
        commercial_name: editForm.commercial_name.trim() || null,
        cod_actividad: editForm.cod_actividad.trim() || null,
        department: editForm.department || 'San Salvador',
        department_code: editForm.department_code || findDepartmentCode(editForm.department),
        municipality: editForm.municipality || 'San Salvador Centro (San Salvador / Mejicanos / Cuscatancingo / Ayutuxtepeque)',
        municipality_code: editForm.municipality_code || '23',
        is_gran_contribuyente: editForm.is_gran_contribuyente,
        maps_url: editForm.maps_url.trim() || null,
        lat: parsedEditGps ? parsedEditGps.lat : null,
        lng: parsedEditGps ? parsedEditGps.lng : null,
        notes: editForm.notes.trim() || null,
        credit_dossier: {
          ...editCreditDossier,
          updatedAt: new Date().toISOString(),
        },
      });

      toast({ title: "Cliente Actualizado", description: `${editForm.name} ha sido modificado.` });
      setIsEditOpen(false);
      setEditingCustomer(null);
      await loadCustomersData();
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('nexway:bms-sync'));
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error al actualizar", description: err.message });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmCreditPin = async () => {
    setVerifyingCreditPin(true);
    try {
      const check = await verifySecurityPin(creditPinInput);
      if (!check.valid) {
        toast({
          variant: 'destructive',
          title: 'PIN Incorrecto',
          description: 'Ingrese su PIN personal o el PIN de Gerencia configurado en Gestión de Usuarios.',
        });
        return;
      }
      const action = creditPinAction;
      setCreditPinAction(null);
      setCreditPinInput('');
      if (action === 'create') {
        await executeCreateCustomer();
      } else if (action === 'update') {
        await executeUpdateCustomer();
      }
    } finally {
      setVerifyingCreditPin(false);
    }
  };

  // Crear Cliente
  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast({ variant: 'destructive', title: 'Campo Obligatorio', description: 'El nombre o razón social es requerido.' });
      return;
    }
    const wantsCredit = form.is_authorized_credit || (parseFloat(form.credit_limit) || 0) > 0;
    if (wantsCredit) {
      setCreditPinInput('');
      setCreditPinAction('create');
      return;
    }
    await executeCreateCustomer();
  };

  // Actualizar Cliente
  const handleUpdateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm.name.trim()) {
      toast({ variant: 'destructive', title: 'Faltan campos', description: 'El nombre es obligatorio.' });
      return;
    }
    const prevAuth = Boolean(editingCustomer?.is_authorized_credit);
    const prevLimit = Number(editingCustomer?.credit_limit || 0);
    const nextLimit = parseFloat(editForm.credit_limit) || 0;
    const creditChanged =
      editForm.is_authorized_credit !== prevAuth ||
      Math.abs(nextLimit - prevLimit) > 0.01;
    if (creditChanged && (editForm.is_authorized_credit || nextLimit > 0)) {
      setCreditPinInput('');
      setCreditPinAction('update');
      return;
    }
    await executeUpdateCustomer();
  };

  // Eliminar Cliente
  const handleDeleteCustomer = async (id: string) => {
    if (!confirm('¿Está seguro de eliminar este cliente de la cartera?')) return;
    try {
      const { error } = await supabase.from('customers').delete().eq('id', id);
      if (error) throw error;
      toast({ title: "Cliente Removido", description: "El registro ha sido eliminado." });
      await loadCustomersData();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error al eliminar", description: err.message });
    }
  };

  // Exportar a Excel
  const handleExportToExcel = () => {
    if (customers.length === 0) {
      toast({ variant: 'destructive', title: 'Sin Datos', description: 'No hay clientes para exportar.' });
      return;
    }

    const exportRows = customers.map(c => ({
      "Nombre / Razón Social": c.name,
      "Nombre Comercial": c.commercial_name || '',
      "Categoría": c.category || 'Consumidor Final',
      "Tipo": c.type || 'Individual',
      "NIT": c.nit || '',
      "NRC": c.nrc || '',
      "Código Actividad (CAT-019)": c.cod_actividad || '',
      "Giro Comercial": c.giro || '',
      "Gran Contribuyente": c.is_gran_contribuyente ? 'SÍ' : 'NO',
      "Teléfono": c.phone || '',
      "Correo Electrónico": c.email || '',
      "Dirección": c.address || '',
      "Departamento": c.department || '',
      "Municipio": c.municipality || '',
      "Crédito Autorizado": c.is_authorized_credit ? 'SÍ' : 'NO',
      "Límite Crédito ($)": c.credit_limit || 0,
      "Plazo (Días)": c.credit_days || 0,
      "Fecha Registro": c.created_at ? new Date(c.created_at).toLocaleDateString() : ''
    }));

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Cartera_Clientes");
    XLSX.writeFile(wb, `Cartera_Clientes_NexWay_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast({ title: "Exportación Completada", description: `Se descargaron ${customers.length} registros en Excel.` });
  };

  const [priceReportMonth, setPriceReportMonth] = useState<string>(
    (new Date().getMonth() + 1).toString().padStart(2, '0')
  );
  const [priceReportYear, setPriceReportYear] = useState<string>(
    new Date().getFullYear().toString()
  );
  const [exportingPriceReport, setExportingPriceReport] = useState(false);

  const handleExportMonthlyPriceListReport = async () => {
    setExportingPriceReport(true);
    try {
      const startIso = `${priceReportYear}-${priceReportMonth}-01T00:00:00.000Z`;
      const nextMonthNum = parseInt(priceReportMonth, 10) === 12 ? 1 : parseInt(priceReportMonth, 10) + 1;
      const nextYearNum = parseInt(priceReportMonth, 10) === 12 ? parseInt(priceReportYear, 10) + 1 : parseInt(priceReportYear, 10);
      const endIso = `${nextYearNum}-${String(nextMonthNum).padStart(2, '0')}-01T00:00:00.000Z`;

      const [{ data: salesData }, { data: invData }] = await Promise.all([
        supabase
          .from('sales')
          .select('id, correlative, customer_id, customer_name, total, created_at, sales_items(sku, quantity, price, subtotal)')
          .gte('created_at', startIso)
          .lt('created_at', endIso)
          .neq('status', 'CANCELADA'),
        supabase.from('inventory').select('sku, name, price'),
      ]);

      const invMap: Record<string, { name: string; price: number }> = {};
      (invData || []).forEach((it: any) => {
        invMap[it.sku] = { name: it.name || it.sku, price: Number(it.price || 0) };
      });

      const custById: Record<string, any> = {};
      customers.forEach(c => {
        if (c.price_list_id) custById[c.id] = c;
      });

      const rows: any[] = [];
      (salesData || []).forEach((s: any) => {
        const cust = s.customer_id ? custById[s.customer_id] : null;
        if (!cust) return;
        const listName = priceLists.find(pl => pl.id === cust.price_list_id)?.name || 'Lista Personalizada';
        (s.sales_items || []).forEach((it: any) => {
          const normalPrice = invMap[it.sku]?.price || Number(it.price || 0);
          const appliedPrice = Number(it.price || 0);
          const qty = Number(it.quantity || 0);
          const diffUnit = normalPrice - appliedPrice;
          rows.push({
            Fecha: s.created_at ? new Date(s.created_at).toLocaleDateString('es-SV') : '',
            Factura: s.correlative || s.id?.slice(0, 8),
            Cliente: cust.name,
            'Lista de Precios': listName,
            SKU: it.sku,
            Producto: invMap[it.sku]?.name || it.sku,
            Cantidad: qty,
            'Precio Normal ($)': Number(normalPrice.toFixed(2)),
            'Precio Aplicado ($)': Number(appliedPrice.toFixed(2)),
            'Descuento Otorgado ($)': Number((diffUnit * qty).toFixed(2)),
            'Subtotal Facturado ($)': Number((appliedPrice * qty).toFixed(2)),
          });
        });
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          rows.length > 0 ? rows : [{ Nota: `Sin ventas con lista personalizada en ${priceReportMonth}/${priceReportYear}` }]
        ),
        'Precios_Personalizados'
      );
      const fileName = `Reporte_Precios_Personalizados_${priceReportMonth}_${priceReportYear}.xlsx`;
      XLSX.writeFile(wb, fileName);
      toast({
        title: 'Reporte Mensual Exportado ✓',
        description: `Se descargó ${fileName} (${rows.length} línea(s) facturadas con lista especial).`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo generar el reporte.' });
    } finally {
      setExportingPriceReport(false);
    }
  };

  // Métricas Calculadas
  const stats = useMemo(() => {
    const total = customers.length;
    const ccfCount = customers.filter(c => c.category === 'Crédito Fiscal').length;
    const cfCount = total - ccfCount;
    const creditCount = customers.filter(c => c.is_authorized_credit).length;
    const totalCreditLimit = customers.reduce((acc, c) => acc + (Number(c.credit_limit) || 0), 0);
    const granContribCount = customers.filter(c => c.is_gran_contribuyente).length;

    return { total, ccfCount, cfCount, creditCount, totalCreditLimit, granContribCount };
  }, [customers]);

  const isCustomerSearchActive =
    searchTerm.trim().length > 0 || typeFilter !== 'all' || showAllCustomers;

  // Filtrado reactivo inteligente (bajo demanda)
  const filteredCustomers = useMemo(() => {
    if (!isCustomerSearchActive) return [];
    const q = searchTerm.trim();
    const list = customers.filter(c => {
      const matchSearch =
        !q ||
        scoreSmartMatch(q, c.nit || c.nrc || '', c.name, [
          c.commercial_name,
          c.nrc,
          c.phone,
          c.giro,
          c.email,
        ]) > 0;

      const matchType =
        typeFilter === 'all' ||
        (typeFilter === 'cf' && c.category === 'Consumidor Final') ||
        (typeFilter === 'ccf' && c.category === 'Crédito Fiscal') ||
        (typeFilter === 'credit' && c.is_authorized_credit);

      return matchSearch && matchType;
    });

    if (!q) return list;
    return [...list].sort(
      (a, b) =>
        scoreSmartMatch(q, b.nit || b.nrc || '', b.name, [b.commercial_name, b.phone, b.giro]) -
        scoreSmartMatch(q, a.nit || a.nrc || '', a.name, [a.commercial_name, a.phone, a.giro])
    );
  }, [searchTerm, typeFilter, customers, isCustomerSearchActive]);

  const handleSaveQuickCustomerNote = async () => {
    if (!selectedCust360) return;
    setSavingQuickNote(true);
    try {
      const { error } = await supabase
        .from('customers')
        .update({ notes: quickNoteDraft.trim() })
        .eq('id', selectedCust360.id);
      if (error) throw error;
      setSelectedCust360({ ...selectedCust360, notes: quickNoteDraft.trim() });
      setCustomers((prev) =>
        prev.map((c) => (c.id === selectedCust360.id ? { ...c, notes: quickNoteDraft.trim() } : c))
      );
      toast({ title: 'Nota guardada ✓', description: `Seguimiento actualizado para ${selectedCust360.name}.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setSavingQuickNote(false);
    }
  };

  const handleOpenEditModal = (customer: CustomerRecord) => {
    const deptCode = customer.department_code || findDepartmentCode(customer.department || 'San Salvador') || '06';
    const munis = findMunicipalityList(deptCode);
    const matchedMuni =
      munis.find((m) => m.codigo === customer.municipality_code) ||
      munis.find((m) => m.descripcion.toLowerCase() === (customer.municipality || '').toLowerCase()) ||
      munis[0];
    setEditingCustomer(customer);
    setEditForm({
      id: customer.id,
      name: customer.name,
      commercial_name: customer.commercial_name || '',
      nit: customer.nit || '',
      nrc: customer.nrc || '',
      giro: customer.giro || '',
      cod_actividad: customer.cod_actividad || '',
      email: customer.email || '',
      phone: customer.phone || '',
      address: customer.address || '',
      maps_url:
        customer.maps_url ||
        (typeof customer.lat === 'number' && typeof customer.lng === 'number'
          ? `${customer.lat.toFixed(6)}, ${customer.lng.toFixed(6)}`
          : ''),
      department: customer.department || CAT_012_DEPARTAMENTOS.find((d) => d.codigo === deptCode)?.descripcion || 'San Salvador',
      department_code: deptCode,
      municipality: matchedMuni?.descripcion || customer.municipality || '',
      municipality_code: matchedMuni?.codigo || customer.municipality_code || '',
      type: customer.type || 'Individual',
      category: customer.category || 'Consumidor Final',
      is_authorized_credit: !!customer.is_authorized_credit,
      credit_limit: (customer.credit_limit || 0).toString(),
      credit_days: (customer.credit_days || 30).toString(),
      is_gran_contribuyente: !!customer.is_gran_contribuyente,
      price_list_id: customer.price_list_id || '',
      notes: customer.notes || '',
    });
    setEditCreditDossier({
      ...DEFAULT_CREDIT_DOSSIER,
      ...((customer as any).credit_dossier || {}),
    });
    setIsEditOpen(true);
  };

  const handlePrintCreditContract = async () => {
    const branding = await loadPrintBranding('billing');
    const html = buildCreditApplicationContractHtml({
      branding,
      customer: {
        name: editForm.name || 'Cliente',
        commercial_name: editForm.commercial_name,
        nit: editForm.nit,
        nrc: editForm.nrc,
        giro: editForm.giro,
        phone: editForm.phone,
        email: editForm.email,
        address: editForm.address,
        credit_limit: parseFloat(editForm.credit_limit) || 0,
        credit_days: parseInt(editForm.credit_days) || 30,
      },
      dossier: editCreditDossier,
    });
    printHtmlDocument(html, `Contrato_Credito_${(editForm.name || 'Cliente').replace(/\s+/g, '_')}`);
  };

  const handleImportCustomerDteJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text);
      const parsed = parseCustomerFromDteJson(raw, 'auto');
      if (!parsed) {
        toast({
          variant: 'destructive',
          title: 'JSON DTE no reconocido',
          description: 'No se encontró un bloque receptor/emisor válido en el archivo .json.',
        });
        return;
      }
      setActiveFormTab(parsed.category === 'Crédito Fiscal' ? 'ccf' : 'cf');
      setForm((prev) => ({
        ...prev,
        name: parsed.name || prev.name,
        commercial_name: parsed.commercial_name || prev.commercial_name,
        nit: parsed.nit || prev.nit,
        nrc: parsed.nrc || prev.nrc,
        giro: parsed.giro || prev.giro,
        cod_actividad: parsed.cod_actividad || prev.cod_actividad,
        email: parsed.email || prev.email,
        phone: parsed.phone || prev.phone,
        address: parsed.address || prev.address,
        department: parsed.department || prev.department,
        department_code: parsed.department_code || prev.department_code,
        municipality: parsed.municipality || prev.municipality,
        municipality_code: parsed.municipality_code || prev.municipality_code,
        category: parsed.category,
      }));
      toast({
        title: `Cliente cargado desde DTE .json (${parsed.sourceBlock}) ✓`,
        description: `${parsed.name}${parsed.nit ? ` · NIT ${parsed.nit}` : ''}. Revisa el formulario y pulsa Guardar.`,
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'Archivo JSON inválido',
        description: 'Asegúrate de seleccionar un archivo DTE .json emitido en El Salvador.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-transparent p-4 md:p-6 transition-colors duration-300 relative overflow-hidden space-y-6">
      
      {/* BARRA DE ACCIONES RÁPIDAS */}
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
        <p className="text-xs text-muted-foreground font-medium">
          Gestión de clientes, datos fiscales DTE, control de líneas de crédito y listas de precios.
        </p>
        <div className="flex items-center gap-2">
          <input
            ref={dteCustomerJsonRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportCustomerDteJson}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => dteCustomerJsonRef.current?.click()}
            className="h-8 text-xs font-bold gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
            title="Cargar automáticamente NIT, NRC, giro y dirección de un cliente desde un DTE .json"
          >
            <Upload size={13} />
            Importar desde DTE .json
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportToExcel}
            className="h-8 text-xs font-semibold gap-1.5 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
          >
            <FileSpreadsheet size={13} />
            Exportar Excel
          </Button>
        </div>
      </div>

      {/* TARJETAS DE KPIs EJECUTIVOS */}
      <div className="max-w-7xl mx-auto grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-border/60 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Total Clientes</div>
              <div className="text-2xl font-black text-foreground">{stats.total}</div>
              <div className="text-[10px] text-muted-foreground">{stats.cfCount} CF • {stats.ccfCount} Empresas CCF</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
              <Users size={20} />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border/60 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Créditos Autorizados</div>
              <div className="text-2xl font-black text-emerald-500">{stats.creditCount}</div>
              <div className="text-[10px] text-muted-foreground">Clientes con línea activa</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <CreditCard size={20} />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border/60 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Límite Global de Cartera</div>
              <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
                ${stats.totalCreditLimit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[10px] text-muted-foreground">Cupo rotativo total</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
              <DollarSign size={20} />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border/60 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Grandes Contribuyentes</div>
              <div className="text-2xl font-black text-amber-500">{stats.granContribCount}</div>
              <div className="text-[10px] text-muted-foreground">Aplica 1% Retención IVA</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <ShieldCheck size={20} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* PESTAÑAS PRINCIPALES */}
      <Tabs value={mainTab} onValueChange={setMainTab} className="max-w-7xl mx-auto space-y-6">
        <TabsList className="bg-muted/40 border border-border/60 rounded-xl p-1 justify-start h-auto gap-1">
          <TabsTrigger value="cartera" className="rounded-lg text-xs px-5 py-2 font-bold gap-1.5">
            <Users size={14} /> Cartera de Clientes (Directorio 360°)
          </TabsTrigger>
          <TabsTrigger value="precios" className="rounded-lg text-xs px-5 py-2 font-bold gap-1.5">
            <Settings size={14} /> Listas de Precios Personalizadas
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: CARTERA DE CLIENTES */}
        <TabsContent value="cartera" className="outline-none">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            
            {/* Formulario Lateral: Alta de Cliente */}
            <div className="xl:col-span-4 space-y-4">
              <Card className="border-border/60 shadow-sm rounded-2xl overflow-hidden">
                <CardHeader className="border-b border-border/50 p-4 bg-muted/20">
                  <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                    <Plus size={16} className="text-indigo-500" />
                    Registrar Nuevo Cliente
                  </CardTitle>
                  <CardDescription className="text-muted-foreground text-xs">
                    Ingresa los datos para facturación electrónica y crédito.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4">
                  <Tabs value={activeFormTab} onValueChange={(v: any) => setActiveFormTab(v)} className="w-full">
                    <TabsList className="grid grid-cols-2 mb-4 bg-muted/40 rounded-xl p-1">
                      <TabsTrigger value="cf" className="rounded-lg text-xs font-semibold">
                        <User size={12} className="mr-1.5" /> Consumidor Final
                      </TabsTrigger>
                      <TabsTrigger value="ccf" className="rounded-lg text-xs font-semibold">
                        <Building2 size={12} className="mr-1.5" /> Crédito Fiscal
                      </TabsTrigger>
                    </TabsList>

                    <form onSubmit={handleCreateCustomer} className="space-y-3.5">
                      <div className="space-y-1">
                        <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">
                          Nombre Completo / Razón Social *
                        </Label>
                        <Input 
                          placeholder={activeFormTab === 'cf' ? "Ej. Juan Carlos Pérez" : "Ej. Distribuidora Salvadoreña S.A. de C.V."}
                          value={form.name}
                          onChange={e => setForm({...form, name: e.target.value})}
                          className="h-9 text-xs font-semibold"
                          required
                        />
                      </div>

                      {activeFormTab === 'ccf' && (
                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">
                            Nombre Comercial (Opcional)
                          </Label>
                          <Input 
                            placeholder="Ej. Súper Tienda El Ahorro"
                            value={form.commercial_name}
                            onChange={e => setForm({...form, commercial_name: e.target.value})}
                            className="h-8 text-xs"
                          />
                        </div>
                      )}

                      {activeFormTab === 'ccf' && (
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">NIT</Label>
                            <Input 
                              placeholder="0614-000000-000-0" 
                              value={form.nit}
                              onChange={e => setForm({...form, nit: e.target.value})}
                              className="h-8 text-xs font-mono font-semibold"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">NRC</Label>
                            <Input 
                              placeholder="Registro..." 
                              value={form.nrc}
                              onChange={e => setForm({...form, nrc: e.target.value})}
                              className="h-8 text-xs font-mono font-semibold"
                            />
                          </div>
                        </div>
                      )}

                      {activeFormTab === 'ccf' && (
                        <div className="space-y-2.5">
                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">
                              Actividad Económica / Giro Oficial (CAT-019 MH) *
                            </Label>
                            <HaciendaGiroSelector
                              compact
                              codActividad={form.cod_actividad}
                              descActividad={form.giro}
                              onSelect={(cod, desc) => setForm({ ...form, cod_actividad: cod, giro: desc })}
                            />
                          </div>

                          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                                <ShieldCheck size={13} /> Gran Contribuyente (MH)
                              </div>
                              <p className="text-[10px] text-amber-800/80 dark:text-amber-200/80">
                                Aplica retención 1% IVA en CCF ≥ $100
                              </p>
                            </div>
                            <Switch
                              checked={form.is_gran_contribuyente}
                              onCheckedChange={(val) => setForm({ ...form, is_gran_contribuyente: val })}
                            />
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">
                            Depto. (CAT-012) {activeFormTab === 'ccf' && '*'}
                          </Label>
                          <Select
                            value={form.department_code}
                            onValueChange={(deptCode) => {
                              const dept = CAT_012_DEPARTAMENTOS.find((d) => d.codigo === deptCode);
                              const munis = findMunicipalityList(deptCode);
                              const firstMuni = munis[0];
                              setForm({
                                ...form,
                                department_code: deptCode,
                                department: dept?.descripcion || 'San Salvador',
                                municipality_code: firstMuni?.codigo || '',
                                municipality: firstMuni?.descripcion || ''
                              });
                            }}
                          >
                            <SelectTrigger className="h-8 text-xs font-medium">
                              <SelectValue placeholder="Departamento..." />
                            </SelectTrigger>
                            <SelectContent>
                              {CAT_012_DEPARTAMENTOS.map((d) => (
                                <SelectItem key={d.codigo} value={d.codigo} className="text-xs">
                                  [{d.codigo}] {d.descripcion}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">
                            Municipio (CAT-013) {activeFormTab === 'ccf' && '*'}
                          </Label>
                          <Select
                            value={form.municipality_code}
                            onValueChange={(muniCode) => {
                              const munis = findMunicipalityList(form.department_code);
                              const muni = munis.find((m) => m.codigo === muniCode);
                              setForm({
                                ...form,
                                municipality_code: muniCode,
                                municipality: muni?.descripcion || ''
                              });
                            }}
                          >
                            <SelectTrigger className="h-8 text-xs font-medium">
                              <SelectValue placeholder="Municipio..." />
                            </SelectTrigger>
                            <SelectContent className="max-w-[300px]">
                              {findMunicipalityList(form.department_code).map((m) => (
                                <SelectItem key={m.codigo} value={m.codigo} className="text-xs">
                                  [{m.codigo}] {m.descripcion}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">Teléfono / WhatsApp</Label>
                          <Input 
                            value={form.phone} 
                            onChange={e => setForm({...form, phone: e.target.value})} 
                            placeholder="7000-0000" 
                            className="h-8 text-xs font-medium" 
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">Correo DTE</Label>
                          <Input 
                            type="email" 
                            value={form.email} 
                            onChange={e => setForm({...form, email: e.target.value})} 
                            placeholder="cliente@mail.com" 
                            className="h-8 text-xs" 
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">Dirección Física</Label>
                        <Input 
                          value={form.address} 
                          onChange={e => setForm({...form, address: e.target.value})} 
                          placeholder="Calle principal, Local #2..." 
                          className="h-8 text-xs" 
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">Ubicación GPS / Enlace Google Maps</Label>
                          {parseCoordsFromText(form.maps_url) && (
                            <span className="text-[9.5px] font-bold text-emerald-500">📍 GPS válido ✓</span>
                          )}
                        </div>
                        <Input
                          value={form.maps_url}
                          onChange={e => setForm({...form, maps_url: e.target.value})}
                          placeholder="Pega enlace Google Maps o coords (13.6929, -89.2182)"
                          className="h-8 text-[11px] font-mono"
                        />
                      </div>

                      {/* Lista de Precios */}
                      <div className="space-y-1">
                        <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">Lista de Precios Vinculada</Label>
                        <Select value={form.price_list_id || '__none'} onValueChange={(val) => setForm({...form, price_list_id: val === '__none' ? '' : val})}>
                          <SelectTrigger className="h-8 text-xs font-semibold">
                            <SelectValue placeholder="Precio General (Por Defecto)" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none" className="text-xs">Precio General (Sin Lista Especial)</SelectItem>
                            {priceLists.map(pl => (
                              <SelectItem key={pl.id} value={pl.id} className="text-xs">{pl.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Control de Crédito */}
                      <div className="p-3 rounded-xl bg-muted/20 border border-border/60 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="space-y-0.5">
                            <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                              <CreditCard size={13} className="text-indigo-500" /> Línea de Crédito
                            </div>
                            <p className="text-[10px] text-muted-foreground">Autorizar compras a plazo</p>
                          </div>
                          <Switch 
                            checked={form.is_authorized_credit}
                            onCheckedChange={val => setForm({...form, is_authorized_credit: val})}
                          />
                        </div>

                        {form.is_authorized_credit && (
                          <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-border/40 animate-in fade-in">
                            <div className="space-y-1">
                              <Label className="text-[9px] font-bold uppercase text-muted-foreground">Límite ($)</Label>
                              <Input 
                                type="number" 
                                value={form.credit_limit} 
                                onChange={e => setForm({...form, credit_limit: e.target.value})} 
                                className="h-7 text-xs font-bold text-emerald-600 dark:text-emerald-400" 
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[9px] font-bold uppercase text-muted-foreground">Plazo (Días)</Label>
                              <Input 
                                type="number" 
                                value={form.credit_days} 
                                onChange={e => setForm({...form, credit_days: e.target.value})} 
                                className="h-7 text-xs font-bold" 
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <Button 
                        type="submit" 
                        className="w-full h-9 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs shadow-sm gap-1.5"
                      >
                        <Plus size={14} /> Registrar en Cartera
                      </Button>
                    </form>
                  </Tabs>
                </CardContent>
              </Card>
            </div>

            {/* Panel Central/Derecho: Tabla Densa y Filtros */}
            <div className="xl:col-span-8 space-y-4">
              
              {/* Barra de Filtros Interactiva */}
              <div className="bg-card p-3 rounded-2xl border border-border/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shadow-sm">
                <div className="relative flex-1 flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
                    <Input 
                      placeholder="Escribe nombre, NIT, NRC o teléfono del cliente..." 
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className="pl-8 h-8 text-xs bg-background"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={showAllCustomers ? 'secondary' : 'outline'}
                    onClick={() => setShowAllCustomers((v) => !v)}
                    className="h-8 text-[11px] px-2.5 font-bold shrink-0"
                  >
                    {showAllCustomers ? 'Solo buscar' : `Ver todos (${stats.total})`}
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button 
                    size="sm" 
                    variant={typeFilter === 'all' ? 'default' : 'outline'}
                    onClick={() => setTypeFilter('all')}
                    className="h-8 text-xs px-2.5"
                  >
                    Todos ({stats.total})
                  </Button>
                  <Button 
                    size="sm" 
                    variant={typeFilter === 'ccf' ? 'default' : 'outline'}
                    onClick={() => setTypeFilter('ccf')}
                    className="h-8 text-xs px-2.5"
                  >
                    Empresas ({stats.ccfCount})
                  </Button>
                  <Button 
                    size="sm" 
                    variant={typeFilter === 'credit' ? 'default' : 'outline'}
                    onClick={() => setTypeFilter('credit')}
                    className="h-8 text-xs px-2.5 text-emerald-600 dark:text-emerald-400"
                  >
                    Crédito ({stats.creditCount})
                  </Button>
                  <div className="flex items-center border border-border rounded-lg p-0.5 bg-background">
                    <button
                      type="button"
                      onClick={() => setViewMode('cards')}
                      className={`p-1 rounded-md ${viewMode === 'cards' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:text-foreground'}`}
                      title="Vista Tarjetas Interactivas"
                    >
                      <LayoutGrid size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      className={`p-1 rounded-md ${viewMode === 'table' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:text-foreground'}`}
                      title="Vista Tabla"
                    >
                      <LayoutList size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Vista Tarjetas Interactivas (360° en 1 clic) */}
              {!loadingData && !isCustomerSearchActive ? (
                <Card className="border-dashed border-border/70 rounded-2xl p-10 text-center space-y-2.5 bg-card/60">
                  <Search size={26} className="mx-auto text-indigo-500/60" />
                  <p className="text-xs font-black text-foreground">Escribe el nombre, NIT o teléfono del cliente que buscas</p>
                  <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                    Solo aparecerán las coincidencias exactas con accesos directos a Facturar, Cotizar, WhatsApp y Expediente 360°.
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowAllCustomers(true)} className="h-8 rounded-xl text-xs font-bold">
                    Ver todos los clientes ({stats.total})
                  </Button>
                </Card>
              ) : !loadingData && viewMode === 'cards' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredCustomers.length === 0 ? (
                    <Card className="md:col-span-2 p-10 text-center text-xs text-muted-foreground rounded-2xl">
                      No se encontraron clientes que coincidan con la búsqueda.
                    </Card>
                  ) : (
                    filteredCustomers.map((customer) => {
                      const cleanPhone = customer.phone ? customer.phone.replace(/[^0-9]/g, '') : '';
                      const waLink = cleanPhone ? `https://wa.me/503${cleanPhone}` : null;
                      const creditLimit = Number(customer.credit_limit || 0);
                      const hasGps = Boolean(customer.maps_url || (customer.lat && customer.lng));
                      const mapHref =
                        customer.maps_url ||
                        (customer.lat && customer.lng ? `https://www.google.com/maps?q=${customer.lat},${customer.lng}` : '');

                      return (
                        <Card
                          key={customer.id}
                          onClick={() => handleOpen360Modal(customer)}
                          className="rounded-2xl border-border/60 hover:border-indigo-500/50 hover:shadow-md transition-all cursor-pointer p-3.5 space-y-2.5 bg-card"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h4 className="text-xs font-black text-foreground truncate">{customer.name}</h4>
                                <Badge variant="outline" className="text-[9px] px-1.5 h-4">
                                  {customer.category || 'CF'}
                                </Badge>
                                {customer.is_gran_contribuyente && (
                                  <Badge className="bg-amber-500 text-white text-[8.5px] h-4 px-1.5">Gran Contrib.</Badge>
                                )}
                              </div>
                              <p className="text-[10.5px] text-muted-foreground font-mono mt-0.5 truncate">
                                NIT: {customer.nit || '—'} · NRC: {customer.nrc || '—'}
                              </p>
                            </div>
                            {customer.is_authorized_credit ? (
                              <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-mono text-[10px] shrink-0">
                                Crédito ${creditLimit.toFixed(0)}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] text-muted-foreground shrink-0">Contado</Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-muted-foreground">
                            {customer.phone && <span className="inline-flex items-center gap-1"><Phone size={11} /> {customer.phone}</span>}
                            {customer.email && <span className="inline-flex items-center gap-1 truncate max-w-[190px]"><Mail size={11} /> {customer.email}</span>}
                            {customer.department && <span className="inline-flex items-center gap-1"><MapPin size={11} /> {customer.department}</span>}
                          </div>

                          <div className="pt-2 border-t border-border/60 flex flex-wrap items-center justify-between gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <div className="flex flex-wrap items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => router.push('/billing')}
                                className="h-7 px-2 rounded-lg text-[10px] font-bold gap-1 text-indigo-600 dark:text-indigo-400 border-indigo-500/30"
                              >
                                <Receipt size={11} /> Facturar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => router.push('/finanzas?tab=creditos')}
                                className="h-7 px-2 rounded-lg text-[10px] font-bold gap-1"
                              >
                                <DollarSign size={11} /> CXC
                              </Button>
                              {waLink && (
                                <a
                                  href={waLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 text-[10px] font-bold"
                                >
                                  <MessageCircle size={11} /> WA
                                </a>
                              )}
                              {hasGps && mapHref && (
                                <a
                                  href={mapHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-sky-500/30 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 text-[10px] font-bold"
                                >
                                  <MapPin size={11} /> Mapa
                                </a>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleOpen360Modal(customer)}
                                className="h-7 px-2 rounded-lg text-[10px] font-black text-indigo-600 dark:text-indigo-400"
                              >
                                <Eye size={12} className="mr-1" /> 360°
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleOpenEditModal(customer)}
                                className="h-7 w-7 p-0 rounded-lg text-muted-foreground hover:text-foreground"
                                title="Editar cliente"
                              >
                                <Pencil size={12} />
                              </Button>
                            </div>
                          </div>
                        </Card>
                      );
                    })
                  )}
                </div>
              ) : (

              /* Tabla de Clientes de Alta Densidad (optimizada para scroll táctil en iPad) */
              <Card className="border-border/60 shadow-sm rounded-2xl overflow-hidden">
                <div className="max-h-[620px] overflow-x-auto overflow-y-auto touch-pan-x touch-pan-y" style={{ WebkitOverflowScrolling: 'touch' }}>
                  <Table className="min-w-[760px]">
                    <TableHeader className="bg-muted/40 sticky top-0 z-10 border-b border-border/50 text-[11px]">
                      <TableRow>
                        <TableHead className="px-4">Cliente & Categoría</TableHead>
                        <TableHead>Datos Fiscales DTE</TableHead>
                        <TableHead>Contacto Rápido</TableHead>
                        <TableHead>Condiciones / Crédito</TableHead>
                        <TableHead className="text-right px-4 sticky right-0 bg-muted/95 backdrop-blur-sm border-l border-border/50 z-20">Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loadingData ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-20">
                            <Loader2 className="animate-spin mx-auto text-indigo-500 h-6 w-6" />
                            <span className="text-xs text-muted-foreground mt-2 block">Cargando directorio comercial...</span>
                          </TableCell>
                        </TableRow>
                      ) : filteredCustomers.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-16 text-xs text-muted-foreground">
                            No se encontraron clientes que coincidan con la búsqueda.
                          </TableCell>
                        </TableRow>
                      ) : filteredCustomers.map((customer) => {
                        const cleanPhone = customer.phone ? customer.phone.replace(/[^0-9]/g, '') : '';
                        const waLink = cleanPhone ? `https://wa.me/503${cleanPhone}` : null;
                        const creditLimit = Number(customer.credit_limit || 0);

                        return (
                          <TableRow key={customer.id} className="hover:bg-muted/30 border-border/40 text-xs">
                            {/* 1. Cliente & Categoría */}
                            <TableCell className="px-4 py-3">
                              <div className="space-y-1">
                                <div className="font-bold text-foreground flex items-center gap-1.5">
                                  <span>{customer.name}</span>
                                  {customer.is_gran_contribuyente && (
                                    <Badge className="bg-amber-500 text-white text-[8px] h-4 px-1 font-bold">
                                      Gran Contrib.
                                    </Badge>
                                  )}
                                </div>
                                {customer.commercial_name && (
                                  <div className="text-[10px] text-muted-foreground italic">
                                    "{customer.commercial_name}"
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <Badge variant="outline" className={`text-[9px] font-semibold ${
                                    customer.category === 'Crédito Fiscal' 
                                      ? 'bg-indigo-500/10 text-indigo-500 border-indigo-500/30' 
                                      : 'bg-muted text-muted-foreground'
                                  }`}>
                                    {customer.category || 'Consumidor Final'}
                                  </Badge>
                                  {customer.address && (
                                    <span className="text-[10px] text-muted-foreground flex items-center gap-0.5 truncate max-w-[150px]" title={customer.address}>
                                      <MapPin size={10} /> {customer.address}
                                    </span>
                                  )}
                                  {((typeof customer.lat === 'number' && typeof customer.lng === 'number') || Boolean(parseCoordsFromText(customer.maps_url || ''))) && (
                                    <Badge variant="outline" className="text-[9px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                                      📍 GPS ✓
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </TableCell>

                            {/* 2. Datos Fiscales DTE */}
                            <TableCell className="py-3">
                              {(() => {
                                const mhStatus = validateContribuyenteMH(customer);
                                return (
                                  <div className="space-y-1 font-mono text-[10px]">
                                    {customer.nit && (
                                      <div className="text-foreground font-semibold">NIT: {customer.nit}</div>
                                    )}
                                    {customer.nrc && (
                                      <div className="text-muted-foreground">NRC: {customer.nrc}</div>
                                    )}
                                    {(customer.cod_actividad || customer.giro) && (
                                      <div
                                        className="text-[9px] font-sans text-muted-foreground truncate max-w-[200px]"
                                        title={customer.cod_actividad ? `[${customer.cod_actividad}] ${customer.giro || ''}` : customer.giro}
                                      >
                                        {customer.cod_actividad && (
                                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mr-1">
                                            [{customer.cod_actividad}]
                                          </span>
                                        )}
                                        {customer.giro}
                                      </div>
                                    )}
                                    {mhStatus.isCcf && (
                                      <div className="pt-0.5 font-sans">
                                        {mhStatus.isReady ? (
                                          <Badge variant="outline" className="text-[8px] h-4 px-1.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-semibold">
                                            ✓ Listo MH (CCF)
                                          </Badge>
                                        ) : (
                                          <Badge
                                            variant="outline"
                                            title={`Faltan campos MH: ${mhStatus.missing.join(', ')}`}
                                            className="text-[8px] h-4 px-1.5 bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/40 font-semibold"
                                          >
                                            ⚠ Falta: {mhStatus.missing.slice(0, 2).join(', ')}{mhStatus.missing.length > 2 ? ` +${mhStatus.missing.length - 2}` : ''}
                                          </Badge>
                                        )}
                                      </div>
                                    )}
                                    {!customer.nit && !customer.nrc && (
                                      <span className="text-muted-foreground font-sans italic text-[10px]">Sin Registro Tributario</span>
                                    )}
                                  </div>
                                );
                              })()}
                            </TableCell>

                            {/* 3. Contacto Rápido */}
                            <TableCell className="py-3">
                              <div className="flex items-center gap-1.5">
                                {waLink && (
                                  <a 
                                    href={waLink} 
                                    target="_blank" 
                                    rel="noreferrer"
                                    title={`Abrir WhatsApp (${customer.phone})`}
                                    className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                                  >
                                    <MessageCircle size={13} />
                                  </a>
                                )}
                                {customer.phone && (
                                  <a 
                                    href={`tel:${customer.phone}`}
                                    title={`Llamar a ${customer.phone}`}
                                    className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 transition-colors"
                                  >
                                    <Phone size={13} />
                                  </a>
                                )}
                                {customer.email && (
                                  <a 
                                    href={`mailto:${customer.email}`}
                                    title={`Enviar correo a ${customer.email}`}
                                    className="p-1.5 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20 transition-colors"
                                  >
                                    <Mail size={13} />
                                  </a>
                                )}
                                {!customer.phone && !customer.email && (
                                  <span className="text-[10px] text-muted-foreground italic">Sin contacto</span>
                                )}
                              </div>
                            </TableCell>

                            {/* 4. Condiciones & Crédito */}
                            <TableCell className="py-3">
                              <div className="space-y-1">
                                {customer.is_authorized_credit ? (
                                  <div className="space-y-0.5">
                                    <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[9px] font-bold">
                                      Límite: ${creditLimit.toFixed(2)} ({customer.credit_days || 30}d)
                                    </Badge>
                                  </div>
                                ) : (
                                  <span className="text-[10px] text-muted-foreground">Contado</span>
                                )}

                                {customer.price_list_id && (
                                  <div>
                                    <Badge variant="outline" className="text-[8px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30">
                                      Lista: {priceLists.find(pl => pl.id === customer.price_list_id)?.name || 'Especial'}
                                    </Badge>
                                  </div>
                                )}
                              </div>
                            </TableCell>

                            {/* 5. Acciones (siempre visible en iPad/tablet) */}
                            <TableCell className="px-3 py-3 text-right sticky right-0 bg-card/95 backdrop-blur-sm border-l border-border/40 z-10">
                              <div className="flex items-center justify-end gap-1">
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  title="Ver Expediente 360°"
                                  onClick={() => handleOpen360Modal(customer)}
                                  className="h-7 w-7 text-indigo-500 hover:text-indigo-600 hover:bg-indigo-500/10"
                                >
                                  <Eye size={13} />
                                </Button>
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  title="Editar Cliente"
                                  onClick={() => {
                                    const deptCode = customer.department_code || findDepartmentCode(customer.department);
                                    const munis = findMunicipalityList(deptCode);
                                    const matchedMuni =
                                      munis.find((m) => m.codigo === customer.municipality_code) ||
                                      munis.find((m) => m.descripcion.toLowerCase() === (customer.municipality || '').toLowerCase()) ||
                                      munis[0];
                                    setEditForm({
                                      id: customer.id,
                                      name: customer.name,
                                      commercial_name: customer.commercial_name || '',
                                      nit: customer.nit || '',
                                      nrc: customer.nrc || '',
                                      giro: customer.giro || '',
                                      cod_actividad: customer.cod_actividad || '',
                                      email: customer.email || '',
                                      phone: customer.phone || '',
                                      address: customer.address || '',
                                      maps_url:
                                        customer.maps_url ||
                                        (typeof customer.lat === 'number' && typeof customer.lng === 'number'
                                          ? `${customer.lat.toFixed(6)}, ${customer.lng.toFixed(6)}`
                                          : ''),
                                      department: customer.department || CAT_012_DEPARTAMENTOS.find((d) => d.codigo === deptCode)?.descripcion || 'San Salvador',
                                      department_code: deptCode,
                                      municipality: matchedMuni?.descripcion || customer.municipality || '',
                                      municipality_code: matchedMuni?.codigo || customer.municipality_code || '',
                                      type: customer.type || 'Individual',
                                      category: customer.category || 'Consumidor Final',
                                      is_authorized_credit: !!customer.is_authorized_credit,
                                      credit_limit: (customer.credit_limit || 0).toString(),
                                      credit_days: (customer.credit_days || 30).toString(),
                                      is_gran_contribuyente: !!customer.is_gran_contribuyente,
                                      price_list_id: customer.price_list_id || '',
                                      notes: customer.notes || ''
                                    });
                                    setIsEditOpen(true);
                                  }}
                                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                >
                                  <Pencil size={13} />
                                </Button>
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  title="Eliminar Cliente"
                                  onClick={() => handleDeleteCustomer(customer.id)} 
                                  className="h-7 w-7 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                                >
                                  <Trash2 size={13} />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </Card>
              )}
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: GESTOR DE LISTAS DE PRECIOS */}
        <TabsContent value="precios" className="outline-none space-y-4">
          <Card className="bg-card border-border/70 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                Reporte Mensual de Precios Personalizados
              </h4>
              <p className="text-[11px] text-muted-foreground">
                Descarga el detalle mensual de clientes facturados con lista especial (precio normal vs precio aplicado y descuento otorgado).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={priceReportMonth} onValueChange={setPriceReportMonth}>
                <SelectTrigger className="h-8 w-28 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 12 }, (_, i) => (
                    <SelectItem key={i + 1} value={String(i + 1).padStart(2, '0')} className="text-xs">
                      {new Date(2026, i, 1).toLocaleString('es', { month: 'long' }).toUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={priceReportYear} onValueChange={setPriceReportYear}>
                <SelectTrigger className="h-8 w-20 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2025" className="text-xs">2025</SelectItem>
                  <SelectItem value="2026" className="text-xs">2026</SelectItem>
                  <SelectItem value="2027" className="text-xs">2027</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                disabled={exportingPriceReport}
                onClick={handleExportMonthlyPriceListReport}
                className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5"
              >
                {exportingPriceReport ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                Descargar Reporte (.xlsx)
              </Button>
            </div>
          </Card>

          <PriceListManager />
        </TabsContent>
      </Tabs>

      {/* MODAL 1: FICHA Y EXPEDIENTE 360° DEL CLIENTE */}
      <Dialog open={!!selectedCust360} onOpenChange={(open) => !open && setSelectedCust360(null)}>
        <DialogContent className="max-w-2xl bg-card border-border/60">
          <DialogHeader className="border-b border-border/50 pb-3">
            <div className="flex items-center justify-between pr-4">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-indigo-500" />
                <DialogTitle className="text-base font-bold">
                  Expediente Comercial 360°: {selectedCust360?.name}
                </DialogTitle>
              </div>
              <Badge className={selectedCust360?.category === 'Crédito Fiscal' ? 'bg-indigo-500 text-white' : 'bg-muted text-foreground'}>
                {selectedCust360?.category || 'Consumidor Final'}
              </Badge>
            </div>
            <DialogDescription className="text-xs">
              Historial de compras, facturas DTE emitidas y estado de línea de crédito.
            </DialogDescription>
          </DialogHeader>

          {selectedCust360 && (
            <div className="space-y-4 py-2 text-xs">
              
              {/* Resumen de Datos Clave */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-muted/20 border border-border/60">
                <div>
                  <div className="text-[10px] text-muted-foreground uppercase font-bold">NIT / DTE</div>
                  <div className="font-mono font-semibold text-foreground mt-0.5">{selectedCust360.nit || 'N/A'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-muted-foreground uppercase font-bold">NRC</div>
                  <div className="font-mono font-semibold text-foreground mt-0.5">{selectedCust360.nrc || 'N/A'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-muted-foreground uppercase font-bold">Teléfono</div>
                  <div className="font-semibold text-foreground mt-0.5">{selectedCust360.phone || 'N/A'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-muted-foreground uppercase font-bold">Línea Crédito</div>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {selectedCust360.is_authorized_credit ? `$${Number(selectedCust360.credit_limit || 0).toFixed(2)}` : 'Contado'}
                  </div>
                </div>
              </div>

              {/* Giro y Dirección Hacienda */}
              {(selectedCust360.giro || selectedCust360.cod_actividad || selectedCust360.department) && (
                <div className="p-2.5 rounded-lg bg-card border border-border/50 text-[11px] space-y-1">
                  {(selectedCust360.cod_actividad || selectedCust360.giro) && (
                    <div>
                      <span className="font-bold text-muted-foreground">Giro Económico (CAT-019): </span>
                      {selectedCust360.cod_actividad && (
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mr-1">
                          [{selectedCust360.cod_actividad}]
                        </span>
                      )}
                      <span className="text-foreground">{selectedCust360.giro}</span>
                    </div>
                  )}
                  {(selectedCust360.department || selectedCust360.municipality) && (
                    <div>
                      <span className="font-bold text-muted-foreground">Ubicación MH: </span>
                      <span className="text-foreground">
                        {[selectedCust360.department, selectedCust360.municipality].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Historial Reciente de Ventas DTE */}
              <div className="space-y-2">
                <div className="font-bold text-xs flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <FileText size={14} className="text-indigo-500" /> Últimas Facturas / DTE Emitidos
                  </span>
                  <span className="text-[10px] text-muted-foreground">Mostrando hasta 10 registros</span>
                </div>

                <div className="border border-border/60 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                  <Table>
                    <TableHeader className="bg-muted/40 text-[10px]">
                      <TableRow>
                        <TableHead>Correlativo / DTE</TableHead>
                        <TableHead>Tipo Doc</TableHead>
                        <TableHead>Fecha</TableHead>
                        <TableHead className="text-right">Monto Total</TableHead>
                        <TableHead className="text-center">Estado</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loadingCustSales ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-6">
                            <Loader2 className="animate-spin mx-auto text-indigo-500 h-4 w-4" />
                          </TableCell>
                        </TableRow>
                      ) : custSalesHistory.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-6 text-muted-foreground text-[11px]">
                            No hay compras registradas para este cliente todavía.
                          </TableCell>
                        </TableRow>
                      ) : (
                        custSalesHistory.map((s) => (
                          <TableRow key={s.id} className="text-[11px]">
                            <TableCell className="font-mono font-bold text-foreground">{s.correlative}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className="text-[9px]">
                                {s.doc_type === 'CCF' ? 'Crédito Fiscal' : 'Factura'}
                              </Badge>
                            </TableCell>
                            <TableCell>{new Date(s.created_at).toLocaleDateString()}</TableCell>
                            <TableCell className="text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              ${Number(s.total || 0).toFixed(2)}
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge className={`text-[8px] ${s.status === 'ACTIVA' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'}`}>
                                {s.status || 'EMITIDO'}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {/* Bitácora / Nota rápida interactiva */}
              <div className="space-y-1.5 pt-1">
                <Label className="text-[11px] font-bold text-muted-foreground">Nota / Seguimiento Interno</Label>
                <div className="flex gap-2">
                  <Input
                    value={quickNoteDraft}
                    onChange={(e) => setQuickNoteDraft(e.target.value)}
                    placeholder="Ej. Prefiere entregas por la tarde, contactar por WhatsApp..."
                    className="h-8 text-xs rounded-xl flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={savingQuickNote}
                    onClick={handleSaveQuickCustomerNote}
                    className="h-8 rounded-xl text-xs font-bold gap-1 shrink-0"
                  >
                    {savingQuickNote ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Guardar
                  </Button>
                </div>
              </div>

              {/* Botones de Acción Directa */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/40">
                {selectedCust360.phone && (
                  <Button 
                    size="sm"
                    onClick={() => {
                      const clean = selectedCust360.phone!.replace(/[^0-9]/g, '');
                      window.open(`https://wa.me/503${clean}`, '_blank');
                    }}
                    className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                  >
                    <MessageCircle size={13} /> Chat WhatsApp
                  </Button>
                )}
                <Button 
                  size="sm"
                  variant="outline"
                  onClick={() => router.push(`/billing?customer=${encodeURIComponent(selectedCust360.name)}`)}
                  className="h-8 text-xs gap-1.5 border-indigo-500/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10"
                >
                  <ExternalLink size={13} /> Facturar en POS
                </Button>
              </div>

            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL 2: EDICIÓN COMPLETA DE CLIENTE */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto bg-card border-border/60">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Pencil size={16} className="text-indigo-500" />
              Editar Cliente: {editForm.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Modifica los datos tributarios, contacto y límites comerciales.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdateCustomer} className="space-y-3.5 py-2">
            <div className="space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Nombre / Razón Social *</Label>
              <Input 
                value={editForm.name} 
                onChange={e => setEditForm({...editForm, name: e.target.value})} 
                className="h-9 text-xs font-semibold"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Categoría Fiscal</Label>
                <Select value={editForm.category} onValueChange={(val) => setEditForm({...editForm, category: val})}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Consumidor Final" className="text-xs">Consumidor Final</SelectItem>
                    <SelectItem value="Crédito Fiscal" className="text-xs">Crédito Fiscal (CCF)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Nombre Comercial</Label>
                <Input 
                  value={editForm.commercial_name} 
                  onChange={e => setEditForm({...editForm, commercial_name: e.target.value})} 
                  className="h-8 text-xs" 
                />
              </div>
            </div>

            {editForm.category === 'Crédito Fiscal' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">NIT</Label>
                    <Input 
                      value={editForm.nit} 
                      onChange={e => setEditForm({...editForm, nit: e.target.value})} 
                      placeholder="0614-000000-000-0"
                      className="h-8 text-xs font-mono font-semibold" 
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">NRC</Label>
                    <Input 
                      value={editForm.nrc} 
                      onChange={e => setEditForm({...editForm, nrc: e.target.value})} 
                      placeholder="Ej. 123456-7"
                      className="h-8 text-xs font-mono font-semibold" 
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                    Actividad Económica / Giro Oficial (CAT-019 MH)
                  </Label>
                  <HaciendaGiroSelector
                    codActividad={editForm.cod_actividad}
                    descActividad={editForm.giro}
                    onSelect={(cod, desc) => setEditForm({ ...editForm, cod_actividad: cod, giro: desc })}
                  />
                </div>

                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                      <ShieldCheck size={14} /> Gran Contribuyente (MH)
                    </div>
                    <p className="text-[10px] text-amber-800/80 dark:text-amber-200/80">
                      Aplica retención del 1% de IVA en CCF cuando el subtotal gravado sea ≥ $100.00
                    </p>
                  </div>
                  <Switch
                    checked={editForm.is_gran_contribuyente}
                    onCheckedChange={(val) => setEditForm({ ...editForm, is_gran_contribuyente: val })}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Departamento (CAT-012)</Label>
                <Select
                  value={editForm.department_code}
                  onValueChange={(deptCode) => {
                    const dept = CAT_012_DEPARTAMENTOS.find((d) => d.codigo === deptCode);
                    const munis = findMunicipalityList(deptCode);
                    const firstMuni = munis[0];
                    setEditForm({
                      ...editForm,
                      department_code: deptCode,
                      department: dept?.descripcion || 'San Salvador',
                      municipality_code: firstMuni?.codigo || '',
                      municipality: firstMuni?.descripcion || ''
                    });
                  }}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Departamento..." />
                  </SelectTrigger>
                  <SelectContent>
                    {CAT_012_DEPARTAMENTOS.map((d) => (
                      <SelectItem key={d.codigo} value={d.codigo} className="text-xs">
                        [{d.codigo}] {d.descripcion}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Municipio (CAT-013)</Label>
                <Select
                  value={editForm.municipality_code}
                  onValueChange={(muniCode) => {
                    const munis = findMunicipalityList(editForm.department_code);
                    const muni = munis.find((m) => m.codigo === muniCode);
                    setEditForm({
                      ...editForm,
                      municipality_code: muniCode,
                      municipality: muni?.descripcion || ''
                    });
                  }}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Municipio..." />
                  </SelectTrigger>
                  <SelectContent className="max-w-[300px]">
                    {findMunicipalityList(editForm.department_code).map((m) => (
                      <SelectItem key={m.codigo} value={m.codigo} className="text-xs">
                        [{m.codigo}] {m.descripcion}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Teléfono / WhatsApp</Label>
                <Input 
                  value={editForm.phone} 
                  onChange={e => setEditForm({...editForm, phone: e.target.value})} 
                  className="h-8 text-xs" 
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Correo Electrónico</Label>
                <Input 
                  type="email" 
                  value={editForm.email} 
                  onChange={e => setEditForm({...editForm, email: e.target.value})} 
                  className="h-8 text-xs" 
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Dirección</Label>
              <Input 
                value={editForm.address} 
                onChange={e => setEditForm({...editForm, address: e.target.value})} 
                className="h-8 text-xs" 
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Ubicación GPS / Enlace Google Maps (para Rutas)</Label>
                {parseCoordsFromText(editForm.maps_url) && (
                  <span className="text-[9.5px] font-bold text-emerald-500">📍 Coordenadas detectadas ✓</span>
                )}
              </div>
              <Input
                value={editForm.maps_url}
                onChange={e => setEditForm({...editForm, maps_url: e.target.value})}
                placeholder="Pega enlace de Google Maps o 13.6929, -89.2182"
                className="h-8 text-[11px] font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">Lista de Precios Especial Vinculada</Label>
              <Select
                value={editForm.price_list_id || '__none'}
                onValueChange={(val) => setEditForm({ ...editForm, price_list_id: val === '__none' ? '' : val })}
              >
                <SelectTrigger className="h-8 text-xs font-semibold">
                  <SelectValue placeholder="Precio General (Por Defecto)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none" className="text-xs">Precio General (Sin Lista Especial)</SelectItem>
                  {priceLists.map((pl) => (
                    <SelectItem key={pl.id} value={pl.id} className="text-xs">
                      {pl.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="p-3 rounded-xl bg-muted/20 border border-border/60 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground">¿Autorizar Línea de Crédito?</span>
                <Switch 
                  checked={editForm.is_authorized_credit}
                  onCheckedChange={val => setEditForm({...editForm, is_authorized_credit: val})}
                />
              </div>

              {editForm.is_authorized_credit && (
                <div className="space-y-3 pt-2 border-t border-border/40">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[9px] font-bold uppercase text-muted-foreground">Límite ($)</Label>
                      <Input 
                        type="number" 
                        value={editForm.credit_limit} 
                        onChange={e => setEditForm({...editForm, credit_limit: e.target.value})} 
                        className="h-7 text-xs font-bold text-emerald-500" 
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] font-bold uppercase text-muted-foreground">Plazo (Días)</Label>
                      <Input 
                        type="number" 
                        value={editForm.credit_days} 
                        onChange={e => setEditForm({...editForm, credit_days: e.target.value})} 
                        className="h-7 text-xs font-bold" 
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] font-bold uppercase text-muted-foreground">Mora % Mensual</Label>
                      <Input
                        type="number"
                        step="0.1"
                        min="0"
                        value={editCreditDossier.lateFeeRatePct ?? 0}
                        onChange={(e) =>
                          setEditCreditDossier((prev) => ({
                            ...prev,
                            lateFeeRatePct: parseFloat(e.target.value) || 0,
                          }))
                        }
                        className="h-7 text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Checklist de Requisitos Documentales */}
                  <div className="space-y-1.5">
                    <Label className="text-[9.5px] font-black uppercase text-muted-foreground">
                      Requisitos Recibidos (Expediente de Crédito)
                    </Label>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      {[
                        { key: 'reqDuiNit', label: 'Copia DUI / NIT' },
                        { key: 'reqNrcIva', label: 'Tarjeta NRC / IVA' },
                        { key: 'reqAddressProof', label: 'Comprobante domicilio' },
                        { key: 'reqFinancials', label: 'Constancia / Est. Fin.' },
                      ].map((req) => (
                        <label
                          key={req.key}
                          className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-background border border-border/70 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean((editCreditDossier as any)[req.key])}
                            onChange={(e) =>
                              setEditCreditDossier((prev) => ({ ...prev, [req.key]: e.target.checked }))
                            }
                            className="rounded"
                          />
                          <span className="truncate font-medium">{req.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Referencias Comerciales */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[9px] font-bold uppercase text-muted-foreground">Ref. Comercial 1</Label>
                      <Input
                        value={editCreditDossier.commercialRef1 || ''}
                        onChange={(e) =>
                          setEditCreditDossier((prev) => ({ ...prev, commercialRef1: e.target.value }))
                        }
                        placeholder="Empresa / Teléfono"
                        className="h-7 text-[11px]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] font-bold uppercase text-muted-foreground">Ref. Comercial 2</Label>
                      <Input
                        value={editCreditDossier.commercialRef2 || ''}
                        onChange={(e) =>
                          setEditCreditDossier((prev) => ({ ...prev, commercialRef2: e.target.value }))
                        }
                        placeholder="Empresa / Teléfono"
                        className="h-7 text-[11px]"
                      />
                    </div>
                  </div>

                  {/* Garantía por Incumplimiento de Pago */}
                  <div className="space-y-2 rounded-lg bg-indigo-500/[0.06] border border-indigo-500/25 p-2.5">
                    <Label className="text-[9.5px] font-black uppercase text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                      <ShieldCheck size={12} /> Garantía por Incumplimiento de Pago (Enlazada a Finanzas)
                    </Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Select
                        value={editCreditDossier.guaranteeType || 'NINGUNA'}
                        onValueChange={(val) =>
                          setEditCreditDossier((prev) => ({
                            ...prev,
                            guaranteeType: val as CreditGuaranteeType,
                          }))
                        }
                      >
                        <SelectTrigger className="h-7 text-[11px] font-semibold bg-background">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(GUARANTEE_TYPE_LABELS).map(([k, lbl]) => (
                            <SelectItem key={k} value={k} className="text-xs">
                              {lbl}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        value={editCreditDossier.guaranteeDetail || ''}
                        onChange={(e) =>
                          setEditCreditDossier((prev) => ({ ...prev, guaranteeDetail: e.target.value }))
                        }
                        placeholder="N.° pagaré, cheque, banco o monto..."
                        className="h-7 text-[11px] bg-background"
                      />
                    </div>

                    {editCreditDossier.guaranteeType === 'FIADOR' && (
                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        <Input
                          value={editCreditDossier.guarantorName || ''}
                          onChange={(e) =>
                            setEditCreditDossier((prev) => ({ ...prev, guarantorName: e.target.value }))
                          }
                          placeholder="Nombre fiador"
                          className="h-7 text-[11px] bg-background"
                        />
                        <Input
                          value={editCreditDossier.guarantorDui || ''}
                          onChange={(e) =>
                            setEditCreditDossier((prev) => ({ ...prev, guarantorDui: e.target.value }))
                          }
                          placeholder="DUI fiador"
                          className="h-7 text-[11px] font-mono bg-background"
                        />
                        <Input
                          value={editCreditDossier.guarantorPhone || ''}
                          onChange={(e) =>
                            setEditCreditDossier((prev) => ({ ...prev, guarantorPhone: e.target.value }))
                          }
                          placeholder="Teléfono"
                          className="h-7 text-[11px] bg-background"
                        />
                      </div>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handlePrintCreditContract}
                      className="w-full h-8 rounded-lg text-[11px] font-bold border-indigo-500/40 text-indigo-700 dark:text-indigo-300 gap-1.5"
                    >
                      <Printer size={13} /> Imprimir Solicitud y Contrato de Crédito (Para Firma)
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="pt-2 gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsEditOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={isSavingEdit} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
                {isSavingEdit ? <Loader2 className="animate-spin h-3.5 w-3.5" /> : 'Guardar Cambios'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal PIN Obligatorio para Habilitar o Modificar Crédito de Cliente */}
      <Dialog open={creditPinAction !== null} onOpenChange={(o) => { if (!o) { setCreditPinAction(null); setCreditPinInput(''); } }}>
        <DialogContent className="max-w-sm rounded-2xl border border-border bg-card">
          <DialogHeader>
            <DialogTitle className="text-sm font-black flex items-center gap-2">
              <Lock size={15} className="text-indigo-600" />
              PIN Obligatorio de Autorización de Crédito
            </DialogTitle>
            <DialogDescription className="text-xs">
              Por seguridad, habilitar o modificar un límite de crédito requiere ingresar el PIN de usuario (aplica para todos los roles).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-[11px] font-bold uppercase text-muted-foreground">PIN de Seguridad *</Label>
            <Input
              type="password"
              inputMode="numeric"
              autoFocus
              placeholder="••••"
              value={creditPinInput}
              onChange={(e) => setCreditPinInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleConfirmCreditPin(); } }}
              className="h-11 text-center font-mono text-lg tracking-widest rounded-xl"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => { setCreditPinAction(null); setCreditPinInput(''); }}>
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={verifyingCreditPin || !creditPinInput.trim()}
              onClick={handleConfirmCreditPin}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-1.5"
            >
              {verifyingCreditPin ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
              Confirmar y Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
