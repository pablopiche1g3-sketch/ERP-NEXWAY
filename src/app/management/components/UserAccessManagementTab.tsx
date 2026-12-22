'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useRouter } from 'next/navigation';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/supabase/use-user';
import {
  createEmptyDossier,
  exportEmployeeDossiersExcel,
  loadEmployeeDossiers,
  printEmployeeDossierPdf,
  saveEmployeeDossier,
  uploadEmployeeAttachment,
  type EmployeeAttachment,
  type EmployeeDossier,
} from '@/lib/employee-profiles';
import { saveManagerCreditPin } from '@/lib/credit-authorization';
import { isPlatformOwnerHiddenEmail } from '@/lib/session-operator';
import { getAuthHeadersClient } from '@/lib/mail/client-mail';
import {
  ActiveDeviceSession,
  getOrCreateLocalDeviceId,
  kickTenantDeviceSeat,
  listActiveTenantDevices,
} from '@/lib/device-sessions';
import { 
  Users, 
  UserPlus, 
  ShieldCheck, 
  Lock, 
  Unlock, 
  Search, 
  RefreshCw, 
  LogOut,
  Laptop,
  Package,
  CheckCircle2,
  Edit3,
  Sliders,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Trash2,
  Building2,
  Store,
  TrendingUp,
  Eye,
  EyeOff,
  FileText,
  FileSpreadsheet,
  Upload,
  Download,
  Copy,
  UserX,
  Briefcase,
  Printer,
  Loader2,
  ExternalLink,
} from 'lucide-react';

export interface ModuleDefinition {
  id: string;
  name: string;
  tabs: { id: string; name: string }[];
}

export const MODULE_CATALOG: ModuleDefinition[] = [
  {
    id: 'billing',
    name: 'Facturación y POS',
    tabs: [
      { id: 'facturacion', name: 'Facturación Rápida / POS' },
      { id: 'historial', name: 'Historial / Ventas DTE' },
      { id: 'pendientes', name: 'Pre-Facturas / En Espera' },
      { id: 'cotizaciones', name: 'Cotizaciones y Presupuestos' },
      { id: 'nota_credito', name: 'Notas de Crédito / Débito' },
      { id: 'arqueo', name: 'Arqueo / Cierre de Caja' },
      { id: 'creditos', name: 'Abonos y Cobros de Crédito' },
    ]
  },
  {
    id: 'compras',
    name: 'Compras y Proveedores',
    tabs: [
      { id: 'compras', name: 'Registro de Compras DTE' },
      { id: 'ordenes', name: 'Órdenes de Compra' },
      { id: 'bandeja_dte', name: 'Bandeja DTE Proveedores' },
      { id: 'credito', name: 'Notas de Crédito Proveedores (DTE-05)' },
      { id: 'mappings', name: 'Mapeo de Códigos (Excel/JSON)' },
      { id: 'historial', name: 'Historial de Compras y Pedidos' },
    ]
  },
  {
    id: 'logistica',
    name: 'Logística, Producción e Inventarios',
    tabs: [
      { id: 'inventario', name: '1. Inventario y Catálogo' },
      { id: 'bodegas', name: '2. Bodegas, Sucursales y Cajas (Admin)' },
      { id: 'fraccionamiento', name: '3. Fraccionamiento & Envasado' },
      { id: 'produccion', name: '4. Producción & Fórmulas (BOM)' },
      { id: 'traslados', name: '5. Traslados entre Bodegas' },
      { id: 'kardex-valued', name: '6. Kardex (Existencias / Valorizado)' },
      { id: 'hoja-pedido', name: '7. Hoja de Pedido (Bodega)' },
      { id: 'descargos-dte', name: '8. Descargos DTE Externos (JSON)' },
      { id: 'ver_costos_precios', name: '🔐 Permiso: Ver y Editar Costos / Precios PVP' },
      { id: 'aprobar_ajustes', name: '🔐 Permiso: Aprobar Toma Física / Ajustes' },
    ]
  },
  {
    id: 'directorio',
    name: 'Directorio Comercial',
    tabs: [
      { id: 'clientes', name: 'Directorio de Clientes' },
      { id: 'proveedores', name: 'Directorio de Proveedores' },
    ]
  },
  {
    id: 'accounting',
    name: 'Contabilidad y Hacienda',
    tabs: [
      { id: 'diario', name: 'Libro Diario & Partidas' },
      { id: 'mayor', name: 'Libro Mayor' },
      { id: 'balance-comprobacion', name: 'Balance de Comprobación' },
      { id: 'libros_iva', name: 'Libros IVA (Compras, CF, CCF)' },
      { id: 'mh_forms', name: 'Formularios MH (F07, F14, F987)' },
      { id: 'tributario', name: 'Resumen Tributario' },
      { id: 'sandbox_mh', name: 'Centro DTE / Hacienda MH' },
      { id: 'caja-chica', name: 'Caja Chica' },
      { id: 'pnl', name: 'Estado PnL & Balance' },
    ]
  },
  {
    id: 'finanzas',
    name: 'Finanzas, Bancos y Créditos',
    tabs: [
      { id: 'cuentas', name: 'Cuentas Bancarias & Conciliación' },
      { id: 'quedan', name: 'Gestión de Quedan (Cuentas por Pagar)' },
      { id: 'creditos', name: 'Cuentas por Cobrar & Créditos' },
      { id: 'movimientos', name: 'Flujo de Caja & Movimientos' },
    ]
  },
  {
    id: 'institutional',
    name: 'Institucional y Proyectos',
    tabs: [
      { id: 'licitaciones', name: 'Órdenes de Compra / Licitaciones' },
      { id: 'remisiones', name: 'Notas de Remisión y Entregas' },
    ]
  },
  {
    id: 'crm',
    name: 'CRM Comercial y Rutas',
    tabs: [
      { id: 'clientes', name: 'Clientes y Contribuyentes' },
      { id: 'proveedores', name: 'Directorio de Proveedores' },
      { id: 'cotizaciones', name: 'Cotizaciones & Oportunidades' },
      { id: 'seguimiento', name: 'Embudo Comercial & Rutas Moto' },
    ]
  },
  {
    id: 'management',
    name: 'Gerencia y Configuración',
    tabs: [
      { id: 'usuarios', name: 'Control de Usuarios y Roles' },
      { id: 'perfil_fiscal', name: 'Perfil Fiscal & DTE Hacienda' },
      { id: 'bi', name: 'Centro Analítico (BI) & KPIs' },
      { id: 'auditoria', name: 'Auditoría BMS & NexBot' },
      { id: 'payroll', name: 'Nómina y Planilla RH' },
    ]
  }
];

export const ROLE_PRESETS: Record<string, { label: string; modules: string[]; tabs: string[] }> = {
  cajero: {
    label: '🛒 Cajero POS',
    modules: ['billing', 'compras', 'management'],
    tabs: [
      'billing_facturacion', 'billing_historial', 'billing_pendientes', 'billing_arqueo', 'billing_creditos', 
      'compras_compras', 
      'management_usuarios'
    ]
  },
  bodeguero: {
    label: '📦 Bodeguero / Logística (Modo Operativo)',
    modules: ['logistica'],
    tabs: [
      'logistica_inventario', 'logistica_fraccionamiento', 'logistica_produccion', 'logistica_traslados'
    ]
  },
  compras: {
    label: '🚚 Encargado de Compras',
    modules: ['compras', 'logistica', 'management'],
    tabs: [
      'compras_compras', 'compras_ordenes', 'compras_credito', 'compras_mappings', 'compras_historial',
      'logistica_inventario', 'logistica_produccion', 'logistica_fraccionamiento', 'logistica_traslados', 'logistica_kardex-valued', 'logistica_ver_costos_precios',
      'management_usuarios'
    ]
  },
  contador: {
    label: '📊 Contador / Hacienda',
    modules: ['accounting', 'finanzas', 'billing', 'compras', 'management'],
    tabs: [
      'accounting_diario', 'accounting_mayor', 'accounting_balance-comprobacion', 'accounting_libros_iva', 
      'accounting_mh_forms', 'accounting_tributario', 'accounting_caja-chica', 'accounting_pnl',
      'finanzas_cuentas', 'finanzas_quedan', 'finanzas_creditos', 'finanzas_movimientos',
      'billing_nota_credito', 'compras_credito',
      'management_usuarios', 'management_auditoria'
    ]
  },
  administrador: {
    label: '👑 Administrador Total',
    modules: MODULE_CATALOG.map(m => m.id),
    tabs: MODULE_CATALOG.flatMap(m => m.tabs.map(t => `${m.id}_${t.id}`))
  }
};

export interface AppUser {
  id: string;
  username: string;
  email: string;
  full_name: string;
  role: string;
  branch_id?: string | null;
  station_id?: string | null;
  warehouse_id?: string | null;
  pin_code: string;
  status: 'active' | 'suspended';
  allowed_modules: string[];
  allowed_tabs?: string[];
  last_device?: string;
  last_login?: string;
}

export default function UserAccessManagementTab() {
  const router = useRouter();
  const { toast } = useToast();
  const { isAdmin } = useUser();
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [users, setUsers] = useState<AppUser[]>([]);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [posStations, setPosStations] = useState<{ id: string; name: string; warehouse_name?: string }[]>([]);

  // Modal para Nuevo Usuario / Edición de Accesos
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingOriginalEmail, setEditingOriginalEmail] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [emailEditedManually, setEmailEditedManually] = useState(false);
  const [password, setPassword] = useState('');

  const buildAutoLocalEmail = (rawName: string): string => {
    const cleanSlug = String(rawName || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s._-]/g, '')
      .replace(/\s+/g, '.')
      .replace(/\.+/g, '.')
      .replace(/^\.+|\.+$/g, '');
    if (!cleanSlug) return '';
    const baseEmail = `${cleanSlug}@nexway.local`;
    if (editingUserId) return baseEmail;
    const existingSet = new Set(users.map((u) => (u.email || '').toLowerCase().trim()));
    if (!existingSet.has(baseEmail)) return baseEmail;
    let suffix = 2;
    while (existingSet.has(`${cleanSlug}${suffix}@nexway.local`) && suffix < 99) {
      suffix++;
    }
    return `${cleanSlug}${suffix}@nexway.local`;
  };
  const [showPassword, setShowPassword] = useState(false);
  const [pinCode, setPinCode] = useState('1234');
  const [role, setRole] = useState('cajero');
  const [branchId, setBranchId] = useState<string>('__none');
  const [stationId, setStationId] = useState<string>('__none');
  const [warehouseId, setWarehouseId] = useState<string>('__none');

  const [selectedModules, setSelectedModules] = useState<string[]>(['billing']);
  const [selectedTabs, setSelectedTabs] = useState<string[]>([
    'billing_facturacion', 'billing_historial', 'billing_arqueo'
  ]);
  const [expandedModule, setExpandedModule] = useState<string | null>('billing');

  // Visualización segura de PIN (solo Admin/Gerencia, auto-ocultado en 15s)
  const [revealedPins, setRevealedPins] = useState<Record<string, string>>({});
  const [loadingPinEmail, setLoadingPinEmail] = useState<string | null>(null);

  // Expediente Completo del Personal (RRHH) + Carga de CV y Documentos
  const [dossiersMap, setDossiersMap] = useState<Record<string, EmployeeDossier>>({});
  const [dossierModalUser, setDossierModalUser] = useState<AppUser | null>(null);
  const [dossierForm, setDossierForm] = useState<EmployeeDossier | null>(null);
  const [dossierSubTab, setDossierSubTab] = useState<'datos' | 'documentos'>('datos');
  const [savingDossier, setSavingDossier] = useState(false);
  const [uploadingDocKind, setUploadingDocKind] = useState<EmployeeAttachment['kind'] | null>(null);

  // Modal formal de Baja / Retiro de Personal (suspende cuenta + revoca PIN + cierra sesiones)
  const [retireTargetUser, setRetireTargetUser] = useState<AppUser | null>(null);
  const [retireDate, setRetireDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [retireReason, setRetireReason] = useState('');
  const [processingRetire, setProcessingRetire] = useState(false);

  useEffect(() => {
    loadEmployeeDossiers().then(setDossiersMap).catch(() => {});
  }, []);

  const handleRevealUserPin = async (u: AppUser) => {
    const emailKey = u.email.toLowerCase().trim();
    if (revealedPins[emailKey]) {
      setRevealedPins((prev) => {
        const next = { ...prev };
        delete next[emailKey];
        return next;
      });
      return;
    }
    setLoadingPinEmail(emailKey);
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/users/reveal-pin', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({ email: emailKey, userId: u.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          variant: 'destructive',
          title: 'Acceso denegado',
          description: json?.error || 'Solo Administración o Gerencia puede consultar PINs.',
        });
        return;
      }
      if (json.pin) {
        setRevealedPins((prev) => ({ ...prev, [emailKey]: String(json.pin) }));
        setTimeout(() => {
          setRevealedPins((prev) => {
            const next = { ...prev };
            delete next[emailKey];
            return next;
          });
        }, 15000);
      } else if (json.legacyUnreadable) {
        toast({
          title: 'PIN legado sin bóveda de consulta',
          description: json.message || 'Pulsa "Configurar" y guarda el PIN nuevamente para poder visualizarlo.',
        });
      } else {
        toast({ title: 'Sin PIN asignado', description: json.message || 'Este usuario no tiene PIN activo.' });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo consultar el PIN.' });
    } finally {
      setLoadingPinEmail(null);
    }
  };

  const handleOpenDossierModal = (u: AppUser) => {
    const emailKey = u.email.toLowerCase().trim();
    const existing = dossiersMap[emailKey] || createEmptyDossier(emailKey, u.full_name);
    setDossierModalUser(u);
    setDossierForm({
      ...existing,
      fullName: existing.fullName || u.full_name,
      employmentStatus: existing.employmentStatus || (u.status === 'suspended' ? 'BAJA' : 'ACTIVO'),
    });
    setDossierSubTab('datos');
  };

  const handleSaveDossierModal = async () => {
    if (!dossierForm) return;
    setSavingDossier(true);
    try {
      const updated = await saveEmployeeDossier(dossierForm, dossiersMap);
      setDossiersMap(updated);
      toast({ title: 'Expediente guardado ✓', description: `Ficha laboral de ${dossierForm.fullName} actualizada.` });
      setDossierModalUser(null);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error guardando ficha', description: err?.message });
    } finally {
      setSavingDossier(false);
    }
  };

  const handleUploadDossierFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: EmployeeAttachment['kind']
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !dossierForm) return;
    setUploadingDocKind(kind);
    try {
      const att = await uploadEmployeeAttachment(dossierForm.email, file, kind);
      const nextForm: EmployeeDossier = {
        ...dossierForm,
        attachments: [att, ...(dossierForm.attachments || [])],
      };
      setDossierForm(nextForm);
      const updated = await saveEmployeeDossier(nextForm, dossiersMap);
      setDossiersMap(updated);
      toast({ title: `${kind} adjuntado ✓`, description: `${file.name} guardado en el expediente.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error subiendo archivo', description: err?.message });
    } finally {
      setUploadingDocKind(null);
    }
  };

  const handleRemoveDossierAttachment = async (attId: string) => {
    if (!dossierForm) return;
    const nextForm: EmployeeDossier = {
      ...dossierForm,
      attachments: (dossierForm.attachments || []).filter((a) => a.id !== attId),
    };
    setDossierForm(nextForm);
    try {
      const updated = await saveEmployeeDossier(nextForm, dossiersMap);
      setDossiersMap(updated);
      toast({ title: 'Adjunto eliminado' });
    } catch {}
  };

  const handleConfirmRetireEmployee = async () => {
    if (!retireTargetUser) return;
    setProcessingRetire(true);
    try {
      const headers = await getAuthHeadersClient();
      const emailKey = retireTargetUser.email.toLowerCase().trim();

      // 1. Suspender cuenta y revocar PIN en el servidor
      const res = await fetch('/api/users/create', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          email: emailKey,
          full_name: retireTargetUser.full_name,
          role: retireTargetUser.role,
          branch_id: retireTargetUser.branch_id,
          station_id: retireTargetUser.station_id,
          warehouse_id: retireTargetUser.warehouse_id,
          revoke_pin: true,
          status: 'INACTIVO',
          allowed_modules: retireTargetUser.allowed_modules,
          allowed_tabs: retireTargetUser.allowed_tabs,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.error || 'No se pudo suspender el usuario en el servidor.');
      }

      // 2. Actualizar ficha laboral a BAJA con fecha y motivo
      const existing = dossiersMap[emailKey] || createEmptyDossier(emailKey, retireTargetUser.full_name);
      const nextDossier: EmployeeDossier = {
        ...existing,
        fullName: existing.fullName || retireTargetUser.full_name,
        employmentStatus: 'BAJA',
        terminationDate: retireDate || new Date().toISOString().slice(0, 10),
        terminationReason: retireReason.trim() || 'Retiro / Baja administrativa',
      };
      const updatedMap = await saveEmployeeDossier(nextDossier, dossiersMap);
      setDossiersMap(updatedMap);

      // 3. Actualizar lista local y limpiar cualquier PIN revelado
      setUsers((prev) =>
        prev.map((u) => (u.id === retireTargetUser.id ? { ...u, status: 'suspended', pin_code: '' } : u))
      );
      setRevealedPins((prev) => {
        const n = { ...prev };
        delete n[emailKey];
        return n;
      });

      toast({
        title: `Baja registrada: ${retireTargetUser.full_name}`,
        description: 'Acceso suspendido, PIN revocado y baja archivada en su expediente (historial conservado).',
      });
      setRetireTargetUser(null);
      setRetireReason('');
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al dar de baja', description: err?.message });
    } finally {
      setProcessingRetire(false);
    }
  };

  const mapProfileToAppUser = (raw: any): AppUser => {
    const rawEmail = (raw.email || '').toLowerCase().trim();
    const rawRole = (raw.role || 'cajero').toLowerCase();
    const presetKey =
      rawRole === 'admin' || rawRole === 'gerencia' || rawRole === 'encargado'
        ? 'administrador'
        : ROLE_PRESETS[rawRole]
        ? rawRole
        : 'cajero';
    const preset = ROLE_PRESETS[presetKey] || ROLE_PRESETS.cajero;
    const perms = raw.permissions && typeof raw.permissions === 'object' ? raw.permissions : {};

    const mods =
      Array.isArray(raw.allowed_modules) && raw.allowed_modules.length > 0
        ? raw.allowed_modules
        : Array.isArray(perms.modules) && perms.modules.length > 0
        ? perms.modules
        : preset.modules;

    const tabs =
      Array.isArray(raw.allowed_tabs) && raw.allowed_tabs.length > 0
        ? raw.allowed_tabs
        : Array.isArray(perms.tabs) && perms.tabs.length > 0
        ? perms.tabs
        : preset.tabs;

    const rawStatus = (raw.status || perms.status || 'active').toString().toLowerCase();
    const isSuspended = rawStatus === 'suspended' || rawStatus === 'inactivo';

    const prefix = rawEmail.split('@')[0] || 'usuario';
    const formattedPrefix = prefix
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (l: string) => l.toUpperCase());

    return {
      id: raw.id || `usr_${prefix}`,
      username: prefix,
      email: raw.email || `${prefix}@nexway.local`,
      full_name: raw.full_name || raw.name || perms.full_name || formattedPrefix,
      role: raw.role || 'cajero',
      branch_id: raw.branch_id ?? perms.branch_id ?? null,
      station_id: raw.station_id ?? perms.station_id ?? null,
      warehouse_id: raw.warehouse_id ?? perms.warehouse_id ?? null,
      pin_code: raw.has_pin || raw.pin_hash || perms.pin_hash || perms.pin_code ? 'CONFIGURED' : '',
      status: isSuspended ? 'suspended' : 'active',
      allowed_modules: mods,
      allowed_tabs: tabs,
      last_device: raw.last_device || 'Terminal ERP Registrada',
      last_login: raw.last_login || raw.created_at || new Date().toISOString(),
    };
  };

  const loadUsers = async () => {
    setLoading(true);
    const mergedMap = new Map<string, AppUser>();

    const addRawUser = (raw: any) => {
      if (!raw?.email) return;
      const em = raw.email.toLowerCase().trim();
      if (!em || em === 'caja1@nexway.sv' || isPlatformOwnerHiddenEmail(em)) return;
      const mapped = mapProfileToAppUser(raw);
      mergedMap.set(em, mapped);
    };

    try {
      // 1. Reconciliar y obtener lista unificada desde /api/users/create (GET)
      try {
        const headers = await getAuthHeadersClient();
        const res = await fetch('/api/users/create', { method: 'GET', cache: 'no-store', headers, credentials: 'same-origin' });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.users)) {
            json.users.forEach((u: any) => addRawUser(u));
          }
        }
      } catch {
        // Fallback a consulta directa con cliente Supabase
      }

      // 2. Consultar directamente public.profiles, branches, warehouses, pos_stations y system_config
      const [profsRes, cfgRes, branchesRes, whRes, stationsRes] = await Promise.all([
        supabase.from('profiles').select('*'),
        supabase.from('system_config').select('key, value').eq('key', 'app_users_registry').maybeSingle(),
        supabase.from('branches').select('id, name').order('name'),
        supabase.from('warehouses').select('id, name').order('name'),
        supabase.from('system_config').select('value').eq('key', 'pos_stations').maybeSingle(),
      ]);

      setBranches((branchesRes.data || []) as { id: string; name: string }[]);
      setWarehouses((whRes.data || []) as { id: string; name: string }[]);
      setPosStations(Array.isArray(stationsRes.data?.value) ? stationsRes.data.value : []);

      if (Array.isArray(profsRes.data)) {
        profsRes.data.forEach((p: any) => addRawUser(p));
      }
      if (Array.isArray(cfgRes.data?.value)) {
        cfgRes.data.value.forEach((u: any) => addRawUser(u));
      }

      const finalUsers = Array.from(mergedMap.values());
      if (finalUsers.length > 0) {
        setUsers(finalUsers);
        localStorage.setItem('nexway_app_users', JSON.stringify(finalUsers));
      } else {
        const localUsers = localStorage.getItem('nexway_app_users');
        if (localUsers) {
          const parsed = JSON.parse(localUsers)
            .filter((u: any) => u.email !== 'caja1@nexway.sv' && !isPlatformOwnerHiddenEmail(u.email))
            .map((u: any) => mapProfileToAppUser(u));
          setUsers(parsed);
        }
      }
    } catch {
      const localUsers = localStorage.getItem('nexway_app_users');
      if (localUsers) {
        const parsed = JSON.parse(localUsers)
          .filter((u: any) => u.email !== 'caja1@nexway.sv' && !isPlatformOwnerHiddenEmail(u.email))
          .map((u: any) => mapProfileToAppUser(u));
        setUsers(parsed);
      }
    } finally {
      setLoading(false);
    }
  };

  const [activeDevices, setActiveDevices] = useState<ActiveDeviceSession[]>([]);
  const [maxDevicesAllowed, setMaxDevicesAllowed] = useState<number>(10);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [kickingDeviceId, setKickingDeviceId] = useState<string | null>(null);
  const currentLocalDeviceId = typeof window !== 'undefined' ? getOrCreateLocalDeviceId() : '';

  const loadActiveDevices = async () => {
    setLoadingDevices(true);
    try {
      const res = await listActiveTenantDevices();
      if (res && res.ok) {
        setActiveDevices(Array.isArray(res.devices) ? res.devices : []);
        setMaxDevicesAllowed(res.max_devices || 10);
      }
    } finally {
      setLoadingDevices(false);
    }
  };

  const handleKickDevice = async (dev: ActiveDeviceSession) => {
    if (!window.confirm(`¿Desconectar el dispositivo "${dev.device_label}" (${dev.user_name || dev.user_email}) para liberar su cupo?`)) {
      return;
    }
    setKickingDeviceId(dev.device_id);
    try {
      const res = await kickTenantDeviceSeat(dev.device_id);
      if (!res.ok) {
        toast({
          variant: 'destructive',
          title: 'No se pudo desconectar',
          description: res.error || 'Intenta nuevamente.',
        });
        return;
      }
      setActiveDevices(res.devices || []);
      toast({
        title: 'Dispositivo desconectado ✓',
        description: `Se liberó el cupo de ${dev.device_label}.`,
      });
    } finally {
      setKickingDeviceId(null);
    }
  };

  const [customPresets, setCustomPresets] = useState<
    Record<string, { label: string; modules: string[]; tabs: string[] }>
  >({});
  const [newRoleName, setNewRoleName] = useState('');
  const [savingCustomRole, setSavingCustomRole] = useState(false);

  const allRolePresets = useMemo<Record<string, { label: string; modules: string[]; tabs: string[] }>>(
    () => ({
      ...ROLE_PRESETS,
      encargado: {
        label: '🛡️ Encargado de Sucursal',
        modules: ['billing', 'directorio', 'logistica', 'compras', 'crm', 'finanzas', 'management'],
        tabs: MODULE_CATALOG.flatMap((m) => m.tabs.map((t) => `${m.id}_${t.id}`)),
      },
      vendedor: {
        label: '💼 Vendedor / Asesor',
        modules: ['billing', 'directorio', 'crm'],
        tabs: ['billing_facturacion', 'billing_historial', 'billing_cotizaciones'],
      },
      motociclista: {
        label: '🏍️ Motociclista / Reparto',
        modules: ['logistica', 'crm'],
        tabs: ['logistica_inventario', 'logistica_traslados'],
      },
      ...customPresets,
    }),
    [customPresets]
  );

  const loadCustomPresets = async () => {
    try {
      const { data } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'custom_role_presets')
        .maybeSingle();
      if (data?.value && typeof data.value === 'object') {
        setCustomPresets(data.value as any);
      }
    } catch {
      // ignore
    }
  };

  const handleCreateCustomRolePreset = async () => {
    const cleanLabel = newRoleName.trim();
    if (cleanLabel.length < 3) {
      toast({
        variant: 'destructive',
        title: 'Nombre de puesto muy corto',
        description: 'Escribe un nombre descriptivo para el puesto (ej. Supervisor de Bodega).',
      });
      return;
    }
    const slug = cleanLabel
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    if (!slug) return;

    setSavingCustomRole(true);
    try {
      const next = {
        ...customPresets,
        [slug]: {
          label: `✨ ${cleanLabel}`,
          modules: selectedModules.length > 0 ? [...selectedModules] : ['billing'],
          tabs: [...selectedTabs],
        },
      };
      const { error } = await supabase
        .from('system_config')
        .upsert({ key: 'custom_role_presets', value: next }, { onConflict: 'key' });
      if (error) throw error;
      setCustomPresets(next);
      setRole(slug);
      setNewRoleName('');
      toast({
        title: `Puesto "${cleanLabel}" creado ✓`,
        description: 'Se guardó con los módulos y pestañas actualmente seleccionados.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar el puesto',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSavingCustomRole(false);
    }
  };

  const handleDeleteCustomRolePreset = async (slug: string) => {
    if (!customPresets[slug]) return;
    const next = { ...customPresets };
    delete next[slug];
    setCustomPresets(next);
    await supabase
      .from('system_config')
      .upsert({ key: 'custom_role_presets', value: next }, { onConflict: 'key' });
    toast({ title: 'Puesto personalizado eliminado' });
  };

  useEffect(() => {
    loadUsers();
    loadActiveDevices();
    loadCustomPresets();
  }, []);

  const handleApplyRolePreset = (presetKey: string) => {
    const preset = (allRolePresets as any)[presetKey];
    if (!preset) return;
    setRole(presetKey);
    setSelectedModules(preset.modules);
    setSelectedTabs(preset.tabs);
    toast({
      title: `Puesto Aplicado: ${preset.label}`,
      description: `Se han configurado automáticamente los accesos a módulos y pestañas.`
    });
  };

  const handleEditUser = (user: AppUser) => {
    setEditingUserId(user.id);
    setEditingOriginalEmail(user.email);
    setFullName(user.full_name);
    setEmail(user.email);
    setEmailEditedManually(true);
    setPinCode(''); // Por seguridad no se muestra el PIN actual; dejar vacío para conservar el hash
    setRole(user.role || 'cajero');
    setBranchId(user.branch_id || '__none');
    setStationId(user.station_id || '__none');
    setWarehouseId(user.warehouse_id || '__none');
    setSelectedModules(user.allowed_modules || []);
    setSelectedTabs(user.allowed_tabs || ROLE_PRESETS[user.role]?.tabs || []);
    setIsModalOpen(true);
  };

  const handleQuickAssignWarehouse = async (userObj: AppUser, nextWhVal: string) => {
    const normalizedWh = nextWhVal && nextWhVal !== '__none' ? nextWhVal : null;
    setUsers((prev) => prev.map((u) => (u.id === userObj.id ? { ...u, warehouse_id: normalizedWh } : u)));
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/users/create', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          email: userObj.email,
          full_name: userObj.full_name,
          role: userObj.role,
          branch_id: userObj.branch_id ?? null,
          station_id: userObj.station_id ?? null,
          warehouse_id: normalizedWh,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Error guardando bodega asignada');
      const wName = warehouses.find((w) => w.id === normalizedWh)?.name || 'Todas (sin restricción)';
      toast({
        title: 'Bodega Asignada ✓',
        description: `${userObj.full_name} → ${wName} (solo operará en esta bodega, pudiendo observar existencias de las demás).`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al asignar bodega', description: err?.message });
      loadUsers();
    }
  };

  const handleQuickAssignBranch = async (userObj: AppUser, nextBranchVal: string) => {
    const normalizedBranch = nextBranchVal && nextBranchVal !== '__none' ? nextBranchVal : null;
    setUsers((prev) => prev.map((u) => (u.id === userObj.id ? { ...u, branch_id: normalizedBranch } : u)));
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/users/create', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          email: userObj.email,
          full_name: userObj.full_name,
          role: userObj.role,
          branch_id: normalizedBranch,
          station_id: userObj.station_id ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Error guardando sucursal');
      const bName = branches.find((b) => b.id === normalizedBranch)?.name || 'Sin sucursal';
      toast({ title: 'Sucursal Asignada', description: `${userObj.full_name} → ${bName}` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al asignar sucursal', description: err?.message });
      loadUsers();
    }
  };

  const handleQuickAssignStation = async (userObj: AppUser, nextStationVal: string) => {
    const normalizedStation = nextStationVal && nextStationVal !== '__none' ? nextStationVal : null;
    setUsers((prev) => prev.map((u) => (u.id === userObj.id ? { ...u, station_id: normalizedStation } : u)));
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/users/create', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          email: userObj.email,
          full_name: userObj.full_name,
          role: userObj.role,
          branch_id: userObj.branch_id ?? null,
          station_id: normalizedStation,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Error guardando caja POS');
      const sName = posStations.find((s) => s.id === normalizedStation)?.name || 'Sin caja asignada';
      toast({ title: 'Caja POS Asignada ✓', description: `${userObj.full_name} → ${sName}` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al asignar caja', description: err?.message });
      loadUsers();
    }
  };

  const handleSaveUser = async () => {
    if (!fullName.trim()) {
      toast({ variant: 'destructive', title: 'Nombre Requerido', description: 'Por favor ingresa el nombre del colaborador.' });
      return;
    }

    const rawEmailInput = email.trim();
    const formattedEmail = !rawEmailInput
      ? buildAutoLocalEmail(fullName)
      : rawEmailInput.includes('@')
      ? rawEmailInput.toLowerCase()
      : `${rawEmailInput
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9._-\s]/g, '')
          .replace(/\s+/g, '.')}@nexway.local`;

    if (!formattedEmail || !formattedEmail.includes('@')) {
      toast({ variant: 'destructive', title: 'Usuario / Correo Inválido', description: 'No se pudo generar un usuario válido a partir del nombre.' });
      return;
    }

    const cleanPin = pinCode.replace(/\D/g, '').slice(0, 6);
    if (!editingUserId && cleanPin.length < 4) {
      toast({ variant: 'destructive', title: 'PIN Interno Inválido', description: 'Define un PIN interno de 4 a 6 dígitos para créditos y autorizaciones.' });
      return;
    }
    if (editingUserId && cleanPin.length > 0 && cleanPin.length < 4) {
      toast({ variant: 'destructive', title: 'PIN Interno Inválido', description: 'El nuevo PIN debe tener al menos 4 dígitos (o dejarlo vacío para conservar el actual).' });
      return;
    }

    const cleanPassword = password.trim();
    const minPwdLen = 6;
    if (!editingUserId && cleanPassword.length < minPwdLen) {
      toast({
        variant: 'destructive',
        title: 'Contraseña Requerida',
        description: `Ingresa una contraseña de al menos ${minPwdLen} caracteres.`,
      });
      return;
    }
    if (cleanPassword.length > 0 && cleanPassword.length < minPwdLen) {
      toast({
        variant: 'destructive',
        title: 'Contraseña Muy Corta',
        description: `La nueva contraseña debe tener al menos ${minPwdLen} caracteres.`,
      });
      return;
    }

    const resolvedBranchId = branchId && branchId !== '__none' ? branchId : null;
    const resolvedStationId = stationId && stationId !== '__none' ? stationId : null;
    const resolvedWarehouseId = warehouseId && warehouseId !== '__none' ? warehouseId : null;

    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/users/create', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          target_user_id: editingUserId || undefined,
          previous_email: editingOriginalEmail || undefined,
          email: formattedEmail,
          username: formattedEmail.split('@')[0],
          full_name: fullName.trim(),
          password: cleanPassword.length > 0 ? cleanPassword : undefined,
          role,
          branch_id: resolvedBranchId,
          station_id: resolvedStationId,
          warehouse_id: resolvedWarehouseId,
          pin_code: cleanPin.length >= 4 ? cleanPin : undefined,
          status: 'ACTIVO',
          allowed_modules: selectedModules,
          allowed_tabs: selectedTabs,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.user?.id) {
        toast({
          variant: 'destructive',
          title: 'No se pudo guardar el usuario',
          description: json?.error || 'Verifica los permisos de Administrador y la política de contraseña.',
        });
        return;
      }

      const savedUser: AppUser = {
        id: json.user.id,
        username: formattedEmail.split('@')[0],
        email: formattedEmail,
        full_name: fullName.trim(),
        role,
        branch_id: resolvedBranchId,
        station_id: resolvedStationId,
        warehouse_id: resolvedWarehouseId,
        pin_code: json.user.has_pin ? 'CONFIGURED' : '',
        status: 'active',
        allowed_modules: selectedModules,
        allowed_tabs: selectedTabs,
        last_device: 'Computadora Registrada',
        last_login: new Date().toISOString(),
      };

      const prevEmailLower = (editingOriginalEmail || '').toLowerCase().trim();
      const cleanedPrevUsers = users.filter((u) => {
        const em = u.email.toLowerCase().trim();
        if (editingUserId && u.id === editingUserId) return false;
        if (u.id === savedUser.id) return false;
        if (em === formattedEmail) return false;
        if (prevEmailLower && em === prevEmailLower) return false;
        return true;
      });
      setUsers([savedUser, ...cleanedPrevUsers]);

      toast({
        title: editingUserId ? 'Usuario Actualizado de Forma Segura ✓' : 'Nuevo Usuario Creado ✓',
        description: `${savedUser.full_name} guardado en servidor con PIN encriptado (scrypt) y permisos RBAC activos.`,
      });

      setIsModalOpen(false);
      resetForm();
    } catch (e: any) {
      toast({
        variant: 'destructive',
        title: 'Error de conexión',
        description: e?.message || 'No se pudo conectar con el servidor de usuarios.',
      });
    }
  };

  const resetForm = () => {
    setEditingUserId(null);
    setEditingOriginalEmail(null);
    setFullName('');
    setEmail('');
    setEmailEditedManually(false);
    setPassword('');
    setPinCode('');
    setRole('cajero');
    setBranchId('__none');
    setStationId('__none');
    setSelectedModules(ROLE_PRESETS.cajero.modules);
    setSelectedTabs(ROLE_PRESETS.cajero.tabs);
  };

  const handleToggleModule = (modId: string) => {
    const isChecked = selectedModules.includes(modId);
    const modDef = MODULE_CATALOG.find(m => m.id === modId);
    const modTabKeys = modDef ? modDef.tabs.map(t => `${modId}_${t.id}`) : [];

    if (isChecked) {
      setSelectedModules(selectedModules.filter(m => m !== modId));
      setSelectedTabs(selectedTabs.filter(t => !modTabKeys.includes(t)));
    } else {
      setSelectedModules([...selectedModules, modId]);
      setSelectedTabs(Array.from(new Set([...selectedTabs, ...modTabKeys])));
    }
  };

  const handleToggleTab = (tabKey: string, modId: string) => {
    const isTabChecked = selectedTabs.includes(tabKey);
    let newTabs: string[];

    if (isTabChecked) {
      newTabs = selectedTabs.filter(t => t !== tabKey);
    } else {
      newTabs = [...selectedTabs, tabKey];
      // Si activa una pestaña, asegurar que el módulo padre esté activo
      if (!selectedModules.includes(modId)) {
        setSelectedModules([...selectedModules, modId]);
      }
    }
    setSelectedTabs(newTabs);
  };

  const handleToggleStatus = async (userObj: AppUser) => {
    const newStatus = userObj.status === 'active' ? 'suspended' : 'active';
    const updated = users.map(u => u.id === userObj.id ? { ...u, status: newStatus as any } : u);
    setUsers(updated);

    try {
      const headers = await getAuthHeadersClient();
      await fetch('/api/users/create', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          email: userObj.email,
          full_name: userObj.full_name,
          role: userObj.role,
          status: newStatus === 'active' ? 'ACTIVO' : 'INACTIVO',
          allowed_modules: userObj.allowed_modules,
          allowed_tabs: userObj.allowed_tabs,
        }),
      });
    } catch (e) {
      console.error(e);
    }

    toast({
      title: newStatus === 'active' ? 'Acceso Habilitado' : 'Acceso Suspendido',
      description: `Se actualizó el estado de ${userObj.full_name}.`
    });
  };

  const handleDeleteUser = async (userObj: AppUser) => {
    const cleanEmail = (userObj.email || '').toLowerCase().trim();
    const updated = users.filter(
      (u) => u.id !== userObj.id && (u.email || '').toLowerCase().trim() !== cleanEmail
    );

    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/users/create', {
        method: 'DELETE',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({ id: userObj.id, email: userObj.email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          variant: 'destructive',
          title: 'No se pudo eliminar completamente',
          description: data?.error || 'Verifica los permisos de servidor (SUPABASE_SERVICE_ROLE_KEY).',
        });
        return;
      }

      // Respaldo de limpieza local en caso de cualquier entrada residual
      await supabase.from('profiles').delete().eq('id', userObj.id);
      setUsers(updated);
      localStorage.setItem('nexway_app_users', JSON.stringify(updated));

      toast({
        title: 'Usuario Eliminado Permanentemente 🗑️',
        description: `Se eliminó a ${userObj.full_name} (${userObj.email}) de Auth, perfiles y registros.`,
      });
    } catch (e: any) {
      console.error('Error deleting user:', e);
      toast({
        variant: 'destructive',
        title: 'Error al eliminar usuario',
        description: e?.message || 'Ocurrió un fallo de conexión.',
      });
    }
  };

  const handleUnifyUsers = () => {
    const seen = new Set<string>();
    const unified: AppUser[] = [];
    let cleanedCount = 0;

    users.forEach(u => {
      const normalizedEmail = u.email.toLowerCase().trim();
      if (!seen.has(normalizedEmail)) {
        seen.add(normalizedEmail);
        unified.push(u);
      } else {
        cleanedCount++;
      }
    });

    setUsers(unified);
    localStorage.setItem('nexway_app_users', JSON.stringify(unified));

    toast({
      title: 'Lista Unificada 🧹',
      description: `Se eliminaron ${cleanedCount} duplicados.`
    });
  };

  const filteredUsers = users.filter(u => 
    u.full_name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.role.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card p-6 rounded-2xl border shadow-sm">
        <div>
          <h3 className="text-lg font-black text-slate-800 dark:text-white flex items-center gap-2">
            <ShieldCheck className="text-indigo-500" size={22} />
            Gestión de Usuarios y Accesos a Pestañas
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Asigne permisos detallados por módulo y por pestaña o utilice la selección rápida según categoría de empleado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={() => router.push('/finanzas?tab=payroll')}
            variant="outline"
            className="font-bold text-xs h-10 rounded-xl flex items-center gap-1.5 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
          >
            <TrendingUp size={15} /> Metas y Bonos (Finanzas)
          </Button>

          <Button
            onClick={handleUnifyUsers}
            variant="outline"
            className="font-bold text-xs h-10 rounded-xl flex items-center gap-1.5 border-amber-500/30 text-amber-600 dark:text-amber-400"
          >
            <RefreshCw size={15} /> Limpiar Duplicados
          </Button>

          <Button
            onClick={() => { resetForm(); setIsModalOpen(true); }}
            className="bg-indigo-600 hover:bg-indigo-700 font-bold text-xs h-10 rounded-xl text-white flex items-center gap-1.5"
          >
            <UserPlus size={16} /> Crear Nuevo Usuario / Cajero
          </Button>
        </div>
      </div>

      {/* Monitor de Dispositivos Conectados Simultáneos */}
      <Card className="border shadow-sm rounded-2xl bg-card overflow-hidden">
        <div className="p-4 border-b flex flex-wrap items-center justify-between gap-2 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Laptop size={16} />
            </div>
            <div>
              <h4 className="text-xs font-black text-foreground flex items-center gap-2">
                Dispositivos Conectados Ahora
                <Badge className="bg-indigo-600 text-white text-[10px] font-black">
                  {activeDevices.length} / {maxDevicesAllowed}
                </Badge>
              </h4>
              <p className="text-[11px] text-muted-foreground">
                Al cerrar sesión se libera al instante; si cierran el navegador sin salir, se libera automáticamente en 3 horas.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingDevices}
            onClick={loadActiveDevices}
            className="h-8 text-[11px] font-bold rounded-xl gap-1.5"
          >
            <RefreshCw size={12} className={loadingDevices ? 'animate-spin' : ''} />
            Actualizar Equipos
          </Button>
        </div>

        {activeDevices.length === 0 ? (
          <div className="px-4 py-3 text-xs text-muted-foreground">
            Sin equipos adicionales ocupando cupo en este momento (la cuenta Super Admin no consume cupos).
          </div>
        ) : (
          <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {activeDevices.map((dev) => {
              const isThisDevice = dev.device_id === currentLocalDeviceId;
              return (
                <div
                  key={dev.device_id}
                  className="p-3 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-foreground truncate flex items-center gap-1.5">
                      <span className="truncate">{dev.device_label}</span>
                      {isThisDevice && (
                        <Badge variant="outline" className="text-[9px] font-black text-emerald-600 border-emerald-500/30">
                          Este equipo
                        </Badge>
                      )}
                    </div>
                    <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                      {dev.user_name || dev.user_email} · Último pulso:{' '}
                      {new Date(dev.last_seen_at).toLocaleTimeString('es-SV', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={kickingDeviceId === dev.device_id}
                    onClick={() => handleKickDevice(dev)}
                    className="h-7 px-2 text-[10px] font-bold text-rose-600 hover:bg-rose-500/10 rounded-lg shrink-0 gap-1"
                    title="Desconectar este dispositivo y liberar cupo"
                  >
                    <LogOut size={12} /> Liberar
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Buscador y Tabla Principal de Usuarios */}
      <Card className="border shadow-sm rounded-2xl bg-card overflow-hidden">
        <div className="p-4 border-b flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <Input
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Buscar por nombre, correo o rol..."
              className="pl-10 text-xs h-9 rounded-xl"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => exportEmployeeDossiersExcel(users, dossiersMap)}
            className="h-9 px-3 rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
          >
            <FileSpreadsheet size={14} /> Exportar Fichas (Excel)
          </Button>
        </div>

        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="text-xs font-bold">Colaborador / Correo</TableHead>
              <TableHead className="text-xs font-bold">Categoría / Rol</TableHead>
              <TableHead className="text-xs font-bold">Sucursal</TableHead>
              <TableHead className="text-xs font-bold">Bodega Asignada</TableHead>
              <TableHead className="text-xs font-bold">Caja POS</TableHead>
              <TableHead className="text-xs font-bold text-center">PIN POS</TableHead>
              <TableHead className="text-xs font-bold">Accesos</TableHead>
              <TableHead className="text-xs font-bold text-center">Estado</TableHead>
              <TableHead className="text-xs font-bold text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredUsers.map(u => (
              <TableRow key={u.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                <TableCell>
                  <div className="flex flex-col">
                    <span className="text-xs font-black text-slate-800 dark:text-white">{u.full_name}</span>
                    <span className="text-[10px] text-slate-500 font-mono">{u.email}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge className="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-0 uppercase text-[9px] font-black">
                    {ROLE_PRESETS[u.role]?.label || u.role}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Select
                    value={u.branch_id || '__none'}
                    onValueChange={(val) => handleQuickAssignBranch(u, val)}
                  >
                    <SelectTrigger className="h-8 w-36 text-[11px] font-semibold rounded-lg bg-background">
                      <SelectValue placeholder="Sin sucursal" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none" className="text-xs">Sin sucursal</SelectItem>
                      {branches.map((b) => (
                        <SelectItem key={b.id} value={b.id} className="text-xs">
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <Select
                    value={u.warehouse_id || '__none'}
                    onValueChange={(val) => handleQuickAssignWarehouse(u, val)}
                  >
                    <SelectTrigger className="h-8 w-40 text-[11px] font-semibold rounded-lg bg-background">
                      <SelectValue placeholder="Todas (libre)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none" className="text-xs">Todas (sin restricción)</SelectItem>
                      {warehouses.map((w) => (
                        <SelectItem key={w.id} value={w.id} className="text-xs">
                          🏭 {w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <Select
                    value={u.station_id || '__none'}
                    onValueChange={(val) => handleQuickAssignStation(u, val)}
                  >
                    <SelectTrigger className="h-8 w-44 text-[11px] font-semibold rounded-lg bg-background">
                      <SelectValue placeholder="Sin caja asignada" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none" className="text-xs">Sin caja asignada</SelectItem>
                      {posStations.map((st) => (
                        <SelectItem key={st.id} value={st.id} className="text-xs">
                          {st.name}{st.warehouse_name ? ` (${st.warehouse_name})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell className="text-center font-mono font-bold text-xs text-amber-600 dark:text-amber-400">
                  {u.pin_code ? (
                    (() => {
                      const emailKey = u.email.toLowerCase().trim();
                      const visiblePin = revealedPins[emailKey];
                      const isLoadingThis = loadingPinEmail === emailKey;
                      return (
                        <div className="inline-flex items-center justify-center gap-1">
                          {visiblePin ? (
                            <>
                              <Badge className="bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-mono text-xs font-black tracking-widest">
                                {visiblePin}
                              </Badge>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(visiblePin);
                                  toast({ title: 'PIN copiado ✓' });
                                }}
                                className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                title="Copiar PIN"
                              >
                                <Copy size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRevealUserPin(u)}
                                className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                title="Ocultar PIN"
                              >
                                <EyeOff size={12} />
                              </button>
                            </>
                          ) : (
                            <>
                              <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                                🔒 Encriptado
                              </Badge>
                              {isAdmin && (
                                <button
                                  type="button"
                                  disabled={isLoadingThis}
                                  onClick={() => handleRevealUserPin(u)}
                                  className="p-1 rounded-md hover:bg-amber-500/15 text-amber-600 dark:text-amber-400 transition-colors"
                                  title="Ver PIN (solo Administración / Gerencia)"
                                >
                                  {isLoadingThis ? <Loader2 size={12} className="animate-spin" /> : <Eye size={13} />}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <span className="text-[10px] text-muted-foreground">Sin PIN</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary" className="font-mono text-[10px] font-bold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200">
                    {(u.allowed_modules || []).length} Mód · {(u.allowed_tabs || ROLE_PRESETS[u.role]?.tabs || []).length} Pest.
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
                  <Badge className={`border-0 text-[9px] font-black uppercase ${
                    u.status === 'active' ? 'bg-emerald-500/20 text-emerald-600' : 'bg-rose-500/20 text-rose-600'
                  }`}>
                    {u.status === 'active' ? 'Activo' : 'Suspendido'}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleOpenDossierModal(u)}
                      className="h-7 px-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 rounded-lg gap-1"
                      title="Ver / Editar Ficha Laboral, DUI y Currículum (CV)"
                    >
                      <Briefcase size={13} />
                      Ficha{dossiersMap[u.email.toLowerCase().trim()]?.attachments?.length ? ` (${dossiersMap[u.email.toLowerCase().trim()].attachments.length})` : ''}
                    </Button>

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleEditUser(u)}
                      className="h-7 px-2 text-[10px] font-bold text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 rounded-lg gap-1"
                      title="Editar Accesos y Pestañas"
                    >
                      <Sliders size={13} />
                      Configurar
                    </Button>

                    {isAdmin && u.status === 'active' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setRetireTargetUser(u);
                          setRetireDate(new Date().toISOString().slice(0, 10));
                          setRetireReason('');
                        }}
                        className="h-7 px-2 text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 rounded-lg gap-1"
                        title="Dar de baja personal (suspende acceso y revoca PIN)"
                      >
                        <UserX size={13} />
                        Baja
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleToggleStatus(u)}
                      className="h-7 px-2 text-[10px] font-bold text-slate-600 hover:text-slate-900"
                      title={u.status === 'active' ? 'Suspender acceso' : 'Habilitar acceso'}
                    >
                      {u.status === 'active' ? <Lock size={13} className="text-amber-500" /> : <Unlock size={13} className="text-emerald-500" />}
                    </Button>

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeleteUser(u)}
                      className="h-7 px-2 text-[10px] font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg gap-1"
                      title="Eliminar usuario permanentemente"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {/* Modal Configuración de Accesos por Categoría y Pestaña */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="rounded-2xl max-w-2xl p-6 bg-card border shadow-2xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-lg font-black text-slate-800 dark:text-white flex items-center gap-2">
              <Sliders className="text-indigo-500" size={20} />
              {editingUserId ? `Configurar Accesos: ${fullName}` : 'Registrar Nuevo Usuario / Cajero'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Seleccione la categoría del colaborador o ajuste de forma precisa el acceso a cada pestaña.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 overflow-y-auto pr-1 my-2 flex-1">
            {/* Datos Básicos */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Nombre Completo</Label>
                <Input
                  value={fullName}
                  onChange={e => {
                    const nextName = e.target.value;
                    setFullName(nextName);
                    if (!editingUserId && !emailEditedManually) {
                      setEmail(buildAutoLocalEmail(nextName));
                    }
                  }}
                  placeholder="Ej. Andrés López"
                  className="text-xs h-9 rounded-xl"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <Label className="text-xs font-bold">Usuario / Correo (Automático)</Label>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailEditedManually(false);
                      setEmail(buildAutoLocalEmail(fullName));
                    }}
                    className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                    title="Generar correo automático @nexway.local desde el nombre"
                  >
                    Auto
                  </button>
                </div>
                <Input
                  value={email}
                  onChange={e => {
                    setEmailEditedManually(true);
                    setEmail(e.target.value);
                  }}
                  placeholder="andres@nexway.local (se llena solo)"
                  className="text-xs h-9 rounded-xl font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold">PIN Interno (Solo Créditos y Autorizaciones)</Label>
                <Input
                  type="password"
                  inputMode="numeric"
                  value={pinCode}
                  onChange={e => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  placeholder={editingUserId ? 'Vacío = mantener PIN actual' : '4 a 6 dígitos (se guarda cifrado)'}
                  className="text-xs h-9 rounded-xl font-mono font-bold text-center tracking-widest"
                />
              </div>
            </div>

            {/* Sucursal, Caja POS y Contraseña */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold flex items-center gap-1">
                  <Building2 size={12} className="text-blue-500" /> Sucursal Asignada
                </Label>
                <Select value={branchId} onValueChange={setBranchId}>
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue placeholder="Sin sucursal" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none" className="text-xs">Sin sucursal</SelectItem>
                    {branches.map((b) => (
                      <SelectItem key={b.id} value={b.id} className="text-xs">{b.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold flex items-center gap-1">
                  <Store size={12} className="text-emerald-500" /> Caja POS
                </Label>
                <Select value={stationId} onValueChange={setStationId}>
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue placeholder="Sin caja asignada" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none" className="text-xs">Sin caja asignada</SelectItem>
                    {posStations.map((st) => (
                      <SelectItem key={st.id} value={st.id} className="text-xs">
                        {st.name}{st.warehouse_name ? ` (${st.warehouse_name})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-bold flex items-center gap-1">
                  <Package size={12} className="text-amber-500" /> Bodega Asignada (Solo opera en esta bodega; observa las demás)
                </Label>
                <Select value={warehouseId} onValueChange={setWarehouseId}>
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue placeholder="Todas las bodegas (sin restricción)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none" className="text-xs">Todas las bodegas (sin restricción)</SelectItem>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id} className="text-xs">
                        🏭 {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold flex items-center justify-between">
                  <span>{editingUserId ? 'Nueva Contraseña (Opcional)' : 'Contraseña *'}</span>
                  {editingUserId && (
                    <span className="text-[9.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Activa (encriptada)
                    </span>
                  )}
                </Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder={
                      editingUserId
                        ? 'Vacío = mantener actual'
                        : 'Mín. 6 caracteres (ej. 123456)'
                    }
                    className="text-xs h-9 rounded-xl pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <p className="text-[9.5px] text-muted-foreground leading-tight">
                  Mínimo 6 caracteres. Se permiten correos internos (@nexway.local) y claves prácticas para caja/bodega.
                </p>
              </div>
            </div>

            {/* SELECCIÓN RÁPIDA POR CATEGORÍA */}
            <div className="p-3.5 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-blue-500/10 rounded-2xl border border-indigo-500/20 space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-black text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 uppercase tracking-wide">
                  <Sparkles size={14} /> Selección Rápida por Categoría
                </Label>
                <span className="text-[10px] text-slate-500">1-Clic configura módulos y pestañas</span>
              </div>
              
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Object.entries(allRolePresets).map(([presetKey, preset]) => {
                  const isSelected = role === presetKey;
                  const isCustom = Boolean(customPresets[presetKey]);
                  return (
                    <div key={presetKey} className="relative group flex items-center">
                      <Button
                        type="button"
                        variant={isSelected ? 'default' : 'outline'}
                        onClick={() => handleApplyRolePreset(presetKey)}
                        className={`h-9 w-full text-xs font-bold rounded-xl justify-start px-3 transition-all ${
                          isCustom ? 'pr-7' : ''
                        } ${
                          isSelected 
                            ? 'bg-indigo-600 text-white shadow-md' 
                            : 'bg-white/50 dark:bg-black/20 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 border-slate-200 dark:border-white/10'
                        }`}
                      >
                        <span className="truncate">{preset.label}</span>
                      </Button>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCustomRolePreset(presetKey);
                          }}
                          title="Eliminar puesto personalizado"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-md flex items-center justify-center text-rose-500 hover:bg-rose-500/15"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Crear nuevo puesto personalizado con las funciones seleccionadas */}
              <div className="pt-2 border-t border-indigo-500/20 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                <Input
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="Nuevo puesto (ej: Supervisor Nocturno, Auxiliar Bodega)..."
                  className="h-8 text-xs rounded-xl bg-background/80 flex-1"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={savingCustomRole || !newRoleName.trim()}
                  onClick={handleCreateCustomRolePreset}
                  className="h-8 px-3 text-[11px] font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                >
                  {savingCustomRole ? 'Guardando...' : '+ Guardar Puesto con Permisos Actuales'}
                </Button>
              </div>
            </div>

            {/* MATRIZ DETALLADA DE ACCESO A PESTAÑAS POR MÓDULO */}
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-white/10">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-slate-800 dark:text-white">
                  Permisos Específicos por Pestaña
                </Label>
                <div className="flex items-center gap-2 text-[10px] font-bold text-slate-500">
                  <Badge variant="outline" className="bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 border-indigo-200">
                    {selectedModules.length} Módulos
                  </Badge>
                  <Badge variant="outline" className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border-emerald-200">
                    {selectedTabs.length} Pestañas
                  </Badge>
                </div>
              </div>

              <div className="space-y-2">
                {MODULE_CATALOG.map((mod) => {
                  const isModActive = selectedModules.includes(mod.id);
                  const isExpanded = expandedModule === mod.id;
                  const activeTabsCount = mod.tabs.filter(t => selectedTabs.includes(`${mod.id}_${t.id}`)).length;

                  return (
                    <div 
                      key={mod.id} 
                      className={`rounded-xl border transition-all ${
                        isModActive 
                          ? 'border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/20 dark:bg-indigo-950/20' 
                          : 'border-slate-200 dark:border-white/10 bg-white/40 dark:bg-black/20 opacity-75'
                      }`}
                    >
                      {/* Encabezado Módulo */}
                      <div className="p-3 flex items-center justify-between">
                        <div className="flex items-center gap-2 cursor-pointer" onClick={() => handleToggleModule(mod.id)}>
                          <div className={`w-4 h-4 rounded-md flex items-center justify-center border ${
                            isModActive ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 dark:border-slate-600'
                          }`}>
                            {isModActive && <CheckCircle2 size={12} />}
                          </div>
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{mod.name}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold text-slate-400">
                            {activeTabsCount} / {mod.tabs.length} pestañas
                          </span>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6 text-slate-400 hover:text-slate-700"
                            onClick={() => setExpandedModule(isExpanded ? null : mod.id)}
                          >
                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </Button>
                        </div>
                      </div>

                      {/* Desglose de Pestañas */}
                      {isExpanded && (
                        <div className="px-3 pb-3 pt-1 border-t border-slate-100 dark:border-white/5 grid grid-cols-2 gap-2 bg-white/50 dark:bg-black/40 rounded-b-xl">
                          {mod.tabs.map((tab) => {
                            const tabKey = `${mod.id}_${tab.id}`;
                            const isTabActive = selectedTabs.includes(tabKey);

                            return (
                              <div
                                key={tabKey}
                                onClick={() => handleToggleTab(tabKey, mod.id)}
                                className={`p-2 rounded-lg border text-[11px] font-medium flex items-center justify-between cursor-pointer transition-all ${
                                  isTabActive 
                                    ? 'bg-indigo-600/10 border-indigo-500/40 text-indigo-700 dark:text-indigo-300 font-bold' 
                                    : 'bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-500'
                                }`}
                              >
                                <span>{tab.name}</span>
                                {isTabActive ? (
                                  <CheckCircle2 size={13} className="text-indigo-600 dark:text-indigo-400 shrink-0 ml-1" />
                                ) : (
                                  <div className="w-3 h-3 rounded-full border border-slate-300 dark:border-slate-600 shrink-0 ml-1" />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter className="pt-3 border-t">
            <Button variant="ghost" onClick={() => setIsModalOpen(false)} className="h-9 text-xs font-semibold">Cancelar</Button>
            <Button onClick={handleSaveUser} className="h-9 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md">
              Guardar Accesos y Pestañas
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: EXPEDIENTE COMPLETO DEL PERSONAL (DUI, TELÉFONOS, CARGO Y CARGA DE CV) */}
      <Dialog open={!!dossierModalUser && !!dossierForm} onOpenChange={(o) => !o && setDossierModalUser(null)}>
        <DialogContent className="rounded-2xl max-w-2xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-card border shadow-2xl">
          <DialogHeader className="px-5 py-4 border-b border-border bg-muted/25 shrink-0">
            <div className="flex items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="text-base font-black flex items-center gap-2">
                  <Briefcase size={17} className="text-emerald-500" />
                  Expediente de Personal: {dossierForm?.fullName}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Control interno de identidad, contactos, cargo laboral y currículum (CV).
                </DialogDescription>
              </div>
              {dossierForm && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => printEmployeeDossierPdf(dossierForm, dossierModalUser?.role || 'Colaborador')}
                  className="h-8 rounded-xl text-xs font-bold gap-1.5"
                >
                  <Printer size={13} /> Imprimir Ficha
                </Button>
              )}
            </div>
          </DialogHeader>

          {dossierForm && (
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div className="flex items-center gap-2 border-b border-border pb-2.5">
                <Button
                  type="button"
                  size="sm"
                  variant={dossierSubTab === 'datos' ? 'default' : 'outline'}
                  onClick={() => setDossierSubTab('datos')}
                  className="h-8 rounded-xl text-xs font-bold"
                >
                  Datos Personales y Laborales
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={dossierSubTab === 'documentos' ? 'default' : 'outline'}
                  onClick={() => setDossierSubTab('documentos')}
                  className="h-8 rounded-xl text-xs font-bold gap-1.5"
                >
                  <FileText size={13} /> Currículum (CV) y Adjuntos ({dossierForm.attachments.length})
                </Button>
              </div>

              {dossierSubTab === 'datos' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] font-bold">Nombre Completo</Label>
                    <Input
                      value={dossierForm.fullName}
                      onChange={(e) => setDossierForm({ ...dossierForm, fullName: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Documento de Identidad (DUI)</Label>
                    <Input
                      placeholder="00000000-0"
                      value={dossierForm.dui}
                      onChange={(e) => setDossierForm({ ...dossierForm, dui: e.target.value })}
                      className="h-9 text-xs font-mono rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">NIT</Label>
                    <Input
                      placeholder="0614-..."
                      value={dossierForm.nit}
                      onChange={(e) => setDossierForm({ ...dossierForm, nit: e.target.value })}
                      className="h-9 text-xs font-mono rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Teléfono Personal</Label>
                    <Input
                      placeholder="7000-0000"
                      value={dossierForm.personalPhone}
                      onChange={(e) => setDossierForm({ ...dossierForm, personalPhone: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Teléfono de Empresa / Extensión</Label>
                    <Input
                      placeholder="2200-0000 / Ext."
                      value={dossierForm.companyPhone}
                      onChange={(e) => setDossierForm({ ...dossierForm, companyPhone: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Correo Personal</Label>
                    <Input
                      type="email"
                      placeholder="nombre@correo.com"
                      value={dossierForm.personalEmail}
                      onChange={(e) => setDossierForm({ ...dossierForm, personalEmail: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Cargo / Puesto</Label>
                    <Input
                      placeholder="Ej. Cajero Principal / Bodeguero"
                      value={dossierForm.jobTitle}
                      onChange={(e) => setDossierForm({ ...dossierForm, jobTitle: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Departamento / Área</Label>
                    <Input
                      placeholder="Ventas / Bodega / Administración"
                      value={dossierForm.department}
                      onChange={(e) => setDossierForm({ ...dossierForm, department: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Fecha de Ingreso</Label>
                    <Input
                      type="date"
                      value={dossierForm.hireDate}
                      onChange={(e) => setDossierForm({ ...dossierForm, hireDate: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] font-bold">Dirección de Residencia</Label>
                    <Input
                      placeholder="Dirección completa..."
                      value={dossierForm.address}
                      onChange={(e) => setDossierForm({ ...dossierForm, address: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Contacto de Emergencia (Nombre)</Label>
                    <Input
                      placeholder="Familiar o contacto"
                      value={dossierForm.emergencyContactName}
                      onChange={(e) => setDossierForm({ ...dossierForm, emergencyContactName: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Teléfono de Emergencia</Label>
                    <Input
                      placeholder="7000-0000"
                      value={dossierForm.emergencyContactPhone}
                      onChange={(e) => setDossierForm({ ...dossierForm, emergencyContactPhone: e.target.value })}
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] font-bold">Observaciones Internas de Gerencia</Label>
                    <textarea
                      rows={2}
                      value={dossierForm.notes}
                      onChange={(e) => setDossierForm({ ...dossierForm, notes: e.target.value })}
                      placeholder="Notas sobre desempeño, capacitaciones, equipo asignado..."
                      className="w-full rounded-xl border border-input bg-background p-2.5 text-xs"
                    />
                  </div>
                  {dossierForm.employmentStatus === 'BAJA' && (
                    <div className="sm:col-span-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 space-y-1">
                      <p className="font-black text-xs">Registro de Baja / Retiro</p>
                      <p className="text-[11px]">
                        Fecha: <strong>{dossierForm.terminationDate || '—'}</strong> · Motivo:{' '}
                        <strong>{dossierForm.terminationReason || '—'}</strong>
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(['CV', 'DUI', 'CONTRATO'] as const).map((kind) => (
                      <label
                        key={kind}
                        className="p-3.5 rounded-xl border border-dashed border-indigo-500/40 bg-indigo-500/[0.04] hover:bg-indigo-500/10 transition-colors cursor-pointer flex flex-col items-center text-center gap-1.5"
                      >
                        {uploadingDocKind === kind ? (
                          <Loader2 size={18} className="animate-spin text-indigo-500" />
                        ) : (
                          <Upload size={18} className="text-indigo-500" />
                        )}
                        <span className="text-xs font-black text-foreground">Subir {kind}</span>
                        <span className="text-[10px] text-muted-foreground">PDF, JPG, PNG o DOCX (máx. 4 MB)</span>
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                          className="hidden"
                          onChange={(e) => handleUploadDossierFile(e, kind)}
                        />
                      </label>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-black text-muted-foreground uppercase">
                      Documentos Cargados en Expediente ({dossierForm.attachments.length})
                    </h4>
                    {dossierForm.attachments.length === 0 ? (
                      <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                        Aún no se ha cargado el Currículum (CV) ni documentos de identidad.
                      </div>
                    ) : (
                      dossierForm.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="p-3 rounded-xl border border-border bg-muted/25 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex items-center gap-2.5">
                            <Badge className="bg-indigo-600 text-white text-[9.5px] shrink-0">{att.kind}</Badge>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-foreground truncate">{att.fileName}</p>
                              <p className="text-[10px] text-muted-foreground">
                                {(att.sizeBytes / 1024).toFixed(0)} KB · {new Date(att.uploadedAt).toLocaleDateString('es-SV')}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={att.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              download={att.fileName}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-border bg-background hover:bg-muted text-[11px] font-bold"
                            >
                              <Download size={12} /> Ver / Descargar
                            </a>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleRemoveDossierAttachment(att.id)}
                              className="h-7 w-7 p-0 text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 size={13} />
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="px-5 py-3 border-t border-border bg-muted/20 shrink-0 gap-2">
            <Button variant="outline" onClick={() => setDossierModalUser(null)} className="h-9 text-xs rounded-xl">
              Cerrar
            </Button>
            <Button
              disabled={savingDossier}
              onClick={handleSaveDossierModal}
              className="h-9 px-4 text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl gap-1.5"
            >
              {savingDossier ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={14} />}
              Guardar Expediente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL FORMAL: DAR DE BAJA PERSONAL (SUSPENDE ACCESO + REVOCA PIN) */}
      <Dialog open={!!retireTargetUser} onOpenChange={(o) => !o && setRetireTargetUser(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <UserX size={18} /> Dar de Baja a Personal
            </DialogTitle>
            <DialogDescription className="text-xs">
              Esta acción suspende inmediatamente el acceso al ERP de <strong>{retireTargetUser?.full_name}</strong>,{' '}
              <strong>revoca y borra su PIN de autorización</strong> y registra su baja en el expediente sin borrar su historial de facturas.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Fecha de Baja / Retiro</Label>
              <Input
                type="date"
                value={retireDate}
                onChange={(e) => setRetireDate(e.target.value)}
                className="h-9 rounded-xl text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Motivo de Baja</Label>
              <Input
                placeholder="Ej. Renuncia voluntaria, fin de contrato, traslado..."
                value={retireReason}
                onChange={(e) => setRetireReason(e.target.value)}
                className="h-9 rounded-xl text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRetireTargetUser(null)} className="h-9 rounded-xl text-xs">
              Cancelar
            </Button>
            <Button
              disabled={processingRetire}
              onClick={handleConfirmRetireEmployee}
              className="h-9 px-4 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-700 text-white gap-1.5"
            >
              {processingRetire ? <Loader2 size={13} className="animate-spin" /> : <UserX size={14} />}
              Confirmar Baja y Revocar PIN
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
