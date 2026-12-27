'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  Building2,
  CheckCircle2,
  Cloud,
  Crown,
  Database,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Layers,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/supabase/client';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import {
  PLAN_TEMPLATES,
  PlanCode,
  TenantPlan,
  TenantPlanStatus,
  TenantWithPlanAndUsage,
} from '@/lib/tenant-plans';
import ModuleVisibilitySettingsCard from '@/app/management/components/ModuleVisibilitySettingsCard';
import SuperAdminUsersPermissionsPanel from './components/SuperAdminUsersPermissionsPanel';
import SuperAdminErrorReportsPanel from './components/SuperAdminErrorReportsPanel';

interface EditFormState {
  id?: string;
  name: string;
  commercial_name: string;
  nit: string;
  owner_email: string;
  plan_code: PlanCode;
  status: TenantPlanStatus;
  expires_at: string;
  ai_enabled: boolean;
  cloud_storage_enabled: boolean;
  billing_enabled: boolean;
  finanzas_enabled: boolean;
  crm_enabled: boolean;
  accounting_enabled: boolean;
  payroll_enabled: boolean;
  institutional_enabled: boolean;
  ai_monthly_limit: number;
  storage_limit_mb: number;
  max_branches: number;
  max_users: number;
  max_devices: number;
  resetMonthlyAiUsage: boolean;
}

const STATUS_BADGE: Record<TenantPlanStatus, { label: string; className: string }> = {
  ACTIVE: { label: 'ACTIVA', className: 'bg-emerald-600 text-white' },
  TRIAL: { label: 'PRUEBA', className: 'bg-sky-600 text-white' },
  PAST_DUE: { label: 'PAGO VENCIDO', className: 'bg-amber-600 text-white' },
  SUSPENDED: { label: 'SUSPENDIDA', className: 'bg-rose-600 text-white' },
};

const PLAN_BADGE: Record<PlanCode, string> = {
  COMERCIAL: 'bg-slate-600 text-white',
  FULL: 'bg-indigo-600 text-white',
  CUSTOM: 'bg-violet-600 text-white',
};

function buildNewTenantForm(planCode: PlanCode = 'COMERCIAL'): EditFormState {
  const tpl = PLAN_TEMPLATES[planCode];
  return {
    name: '',
    commercial_name: '',
    nit: '',
    owner_email: '',
    status: 'ACTIVE',
    expires_at: '',
    ...tpl,
    billing_enabled: tpl.billing_enabled !== false,
    resetMonthlyAiUsage: false,
  };
}

export default function SuperAdminPage() {
  const { toast } = useToast();
  const { isSuperAdmin, refreshPlan } = useTenantPlan();

  // Desbloqueo obligatorio con PIN interno en servidor
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [unlockedPin, setUnlockedPin] = useState<string | null>(null);
  const [authorizedBy, setAuthorizedBy] = useState<string>('');

  // Datos de empresas
  const [items, setItems] = useState<TenantWithPlanAndUsage[]>([]);
  const [usingSqlTables, setUsingSqlTables] = useState<boolean>(true);
  const [platformHealth, setPlatformHealth] = useState<{
    lastBackupAt: string | null;
    mailSent30d: number;
    mailFailed30d: number;
    contingencyPendingCount: number;
    fiscalCertConfigured: boolean;
    schemaVersion: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Modal crear/editar y pestaña activa de Consola Super Admin
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<EditFormState>(buildNewTenantForm('COMERCIAL'));
  const [activeSection, setActiveSection] = useState<'tenants' | 'visibility' | 'users' | 'reports'>('tenants');

  const getAccessToken = async () => {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || '';
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) {
      setPinError('Ingresa tu PIN interno de autorización.');
      return;
    }
    setVerifyingPin(true);
    setPinError('');
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/superadmin/tenants', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action: 'verify_pin', pin: pinInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setPinError(data?.error || 'PIN incorrecto o cuenta no autorizada.');
        return;
      }
      setUnlockedPin(pinInput.trim());
      setAuthorizedBy(data.authorizedBy || data.superAdminEmail || 'Super Admin');
      setItems(Array.isArray(data.items) ? data.items : []);
      setUsingSqlTables(Boolean(data.usingSqlTables));
      if (data.platformHealth) {
        setPlatformHealth(data.platformHealth);
      }
      setPinInput('');
      toast({
        title: 'Consola Super Admin desbloqueada',
        description: `Acceso verificado para ${data.superAdminEmail}.`,
      });
    } catch (err: any) {
      setPinError(err?.message || 'Error de conexión.');
    } finally {
      setVerifyingPin(false);
    }
  };

  const fetchTenants = async (pinOverride?: string) => {
    const pin = pinOverride || unlockedPin;
    if (!pin) return;
    setLoading(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/superadmin/tenants', {
        headers: {
          'x-superadmin-pin': pin,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'No se pudieron cargar las empresas.');
      }
      setItems(Array.isArray(data.items) ? data.items : []);
      setUsingSqlTables(Boolean(data.usingSqlTables));
      if (data.platformHealth) {
        setPlatformHealth(data.platformHealth);
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error cargando empresas',
        description: err?.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const kpis = useMemo(() => {
    const total = items.length;
    const active = items.filter((i) => i.plan.status === 'ACTIVE' || i.plan.status === 'TRIAL').length;
    const suspended = items.filter((i) => i.plan.status === 'SUSPENDED').length;
    const totalAi = items.reduce((s, i) => s + (Number(i.usage.ai_requests_count) || 0), 0);
    const totalStorageMb = items.reduce((s, i) => s + (Number(i.usage.storage_used_mb) || 0), 0);
    return { total, active, suspended, totalAi, totalStorageMb };
  }, [items]);

  const openCreateModal = () => {
    setForm(buildNewTenantForm('COMERCIAL'));
    setModalOpen(true);
  };

  const openEditModal = (entry: TenantWithPlanAndUsage) => {
    setForm({
      id: entry.tenant.id,
      name: entry.tenant.name,
      commercial_name: entry.tenant.commercial_name || entry.tenant.name,
      nit: entry.tenant.nit || '',
      owner_email: entry.tenant.owner_email || '',
      plan_code: entry.plan.plan_code,
      status: entry.plan.status,
      expires_at: entry.plan.expires_at ? entry.plan.expires_at.slice(0, 10) : '',
      ai_enabled: entry.plan.ai_enabled,
      cloud_storage_enabled: entry.plan.cloud_storage_enabled,
      billing_enabled: entry.plan.billing_enabled !== false,
      finanzas_enabled: entry.plan.finanzas_enabled,
      crm_enabled: entry.plan.crm_enabled,
      accounting_enabled: entry.plan.accounting_enabled,
      payroll_enabled: entry.plan.payroll_enabled,
      institutional_enabled: entry.plan.institutional_enabled,
      ai_monthly_limit: entry.plan.ai_monthly_limit,
      storage_limit_mb: entry.plan.storage_limit_mb,
      max_branches: entry.plan.max_branches,
      max_users: entry.plan.max_users,
      max_devices: entry.plan.max_devices || 10,
      resetMonthlyAiUsage: false,
    });
    setModalOpen(true);
  };

  const applyPlanTemplate = (code: PlanCode) => {
    const tpl = PLAN_TEMPLATES[code];
    setForm((prev) => ({
      ...prev,
      ...tpl,
      plan_code: code,
    }));
  };

  const updateCustomSwitch = <K extends keyof EditFormState>(key: K, value: EditFormState[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      // Si se enciende/apaga un switch manual distinto al preset, pasar automáticamente a CUSTOM
      if (prev.plan_code !== 'CUSTOM') {
        next.plan_code = 'CUSTOM';
      }
      // Si activa Plus IA y el límite estaba en 0, sugerir 250 consultas/mes
      if (key === 'ai_enabled' && value === true && next.ai_monthly_limit === 0) {
        next.ai_monthly_limit = 250;
      }
      if (key === 'ai_enabled' && value === false) {
        next.ai_monthly_limit = 0;
      }
      // Si activa Plus Almacenamiento y el límite estaba en 0, sugerir 2000 MB
      if (key === 'cloud_storage_enabled' && value === true && next.storage_limit_mb === 0) {
        next.storage_limit_mb = 2000;
      }
      if (key === 'cloud_storage_enabled' && value === false) {
        next.storage_limit_mb = 0;
      }
      return next;
    });
  };

  const handleSaveForm = async () => {
    if (!unlockedPin) return;
    if (!form.name.trim()) {
      toast({
        variant: 'destructive',
        title: 'Falta nombre de empresa',
        description: 'Ingresa el nombre de la empresa cliente.',
      });
      return;
    }

    setSaving(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/superadmin/tenants', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'upsert',
          pin: unlockedPin,
          tenant: {
            id: form.id,
            name: form.name.trim(),
            commercial_name: (form.commercial_name || form.name).trim(),
            nit: form.nit.trim() || null,
            owner_email: form.owner_email.trim().toLowerCase() || null,
          },
          plan: {
            plan_code: form.plan_code,
            status: form.status,
            expires_at: form.expires_at ? new Date(`${form.expires_at}T23:59:59Z`).toISOString() : null,
            ai_enabled: form.ai_enabled,
            cloud_storage_enabled: form.cloud_storage_enabled,
            billing_enabled: form.billing_enabled,
            finanzas_enabled: form.finanzas_enabled,
            crm_enabled: form.crm_enabled,
            accounting_enabled: form.accounting_enabled,
            payroll_enabled: form.payroll_enabled,
            institutional_enabled: form.institutional_enabled,
            ai_monthly_limit: Math.max(0, Number(form.ai_monthly_limit) || 0),
            storage_limit_mb: Math.max(0, Number(form.storage_limit_mb) || 0),
            max_branches: Math.max(1, Number(form.max_branches) || 1),
            max_users: Math.max(1, Number(form.max_users) || 1),
            max_devices: Math.max(1, Number(form.max_devices) || 1),
          } as Partial<TenantPlan>,
          resetMonthlyAiUsage: form.resetMonthlyAiUsage,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'No se pudo guardar el plan.');
      }

      setItems(Array.isArray(data.items) ? data.items : []);
      setUsingSqlTables(Boolean(data.usingSqlTables));
      if (data.platformHealth) {
        setPlatformHealth(data.platformHealth);
      }
      setModalOpen(false);
      await refreshPlan();
      window.dispatchEvent(new Event('nexway:tenant-plan-updated'));

      toast({
        title: form.id ? 'Plan actualizado en tiempo real' : 'Nueva empresa cliente creada',
        description: `${form.name} — Plan ${form.plan_code} (${STATUS_BADGE[form.status].label}).`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar',
        description: err?.message || 'No se pudo guardar la empresa.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSuspendToggle = async (entry: TenantWithPlanAndUsage) => {
    if (!unlockedPin) return;
    const nextStatus: TenantPlanStatus =
      entry.plan.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';

    setTogglingId(entry.tenant.id);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/superadmin/tenants', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'upsert',
          pin: unlockedPin,
          tenant: entry.tenant,
          plan: { ...entry.plan, status: nextStatus },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error);
      setItems(Array.isArray(data.items) ? data.items : []);
      await refreshPlan();
      window.dispatchEvent(new Event('nexway:tenant-plan-updated'));
      toast({
        title: nextStatus === 'SUSPENDED' ? 'Empresa suspendida (datos intactos)' : 'Empresa reactivada',
        description: `${entry.tenant.name} ahora está ${STATUS_BADGE[nextStatus].label}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setTogglingId(null);
    }
  };

  if (!isSuperAdmin) {
    return null;
  }

  // Pantalla de desbloqueo con PIN Interno
  if (!unlockedPin) {
    return (
      <div className="min-h-[85vh] flex items-center justify-center p-6">
        <Card className="w-full max-w-md border-amber-300/60 shadow-lg">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
              <Crown className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl">Panel Exclusivo Super Admin</CardTitle>
            <CardDescription>
              Control Multi-Tenant de Planes, Cuotas de IA, Almacenamiento y Feature Flags.
              Ingresa tu PIN de autorización interno para desbloquear.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUnlock} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="sa-pin" className="text-xs font-semibold">
                  PIN de Seguridad Interno
                </Label>
                <div className="relative">
                  <Input
                    id="sa-pin"
                    type={showPin ? 'text' : 'password'}
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      if (pinError) setPinError('');
                    }}
                    placeholder="Ingresa tu PIN administrativo"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {pinError && <p className="text-xs text-red-600 font-medium">{pinError}</p>}
              </div>
              <Button
                type="submit"
                disabled={verifyingPin}
                className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold"
              >
                {verifyingPin ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4 mr-2" />
                )}
                Desbloquear Consola Super Admin
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Crown className="h-6 w-6 text-amber-500" />
            <h1 className="text-2xl font-black tracking-tight">Consola Super Admin</h1>
            <Badge className="bg-amber-600 text-white text-[10px]">PROPIETARIO PLATAFORMA</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Gestión centralizada de empresas clientes, planes Comercial / Full / Custom, cuotas IA y
            almacenamiento en nube. Autorizado por <strong>{authorizedBy}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => fetchTenants()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
          <Button
            size="sm"
            onClick={openCreateModal}
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Nueva Empresa Cliente
          </Button>
        </div>
      </div>

      {!usingSqlTables && (
        <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>Modo de respaldo activo (tablas SQL aún pendientes):</strong> ejecuta el script{' '}
            <code className="font-mono font-semibold">docs/multitenant_plans_migration.sql</code> en
            tu SQL Editor de Supabase para activar las tablas dedicadas{' '}
            <code className="font-mono">tenants</code>, <code className="font-mono">tenant_plans</code>{' '}
            y <code className="font-mono">tenant_usage</code> con RLS. Mientras tanto, tus cambios ya
            se guardan de forma segura en la base de datos.
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-muted-foreground font-medium">Empresas Clientes</div>
              <div className="text-2xl font-black mt-0.5">{kpis.total}</div>
              <div className="text-[11px] text-emerald-600 font-semibold">
                {kpis.active} activas / trial
              </div>
            </div>
            <Building2 className="h-7 w-7 text-indigo-500/70" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-muted-foreground font-medium">Suspendidas</div>
              <div className="text-2xl font-black mt-0.5 text-rose-600">{kpis.suspended}</div>
              <div className="text-[11px] text-muted-foreground">Datos preservados</div>
            </div>
            <PauseCircle className="h-7 w-7 text-rose-500/70" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-muted-foreground font-medium">Consultas IA (Mes)</div>
              <div className="text-2xl font-black mt-0.5">{kpis.totalAi}</div>
              <div className="text-[11px] text-muted-foreground">NexBot + Contable + CRM</div>
            </div>
            <Sparkles className="h-7 w-7 text-amber-500/80" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-muted-foreground font-medium">Storage Usado</div>
              <div className="text-2xl font-black mt-0.5">{kpis.totalStorageMb.toFixed(1)} MB</div>
              <div className="text-[11px] text-muted-foreground">Archivos y respaldos nube</div>
            </div>
            <Database className="h-7 w-7 text-sky-500/70" />
          </CardContent>
        </Card>
      </div>

      {/* Salud Operativa de la Instancia */}
      {platformHealth && (
        <Card className="border-border/70 bg-card shadow-sm">
          <CardContent className="p-4 grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Último Respaldo</p>
              <p className="font-mono font-black text-foreground mt-0.5">
                {platformHealth.lastBackupAt
                  ? new Date(platformHealth.lastBackupAt).toLocaleDateString('es-SV')
                  : 'Sin registro'}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Correo DTE (30d)</p>
              <p className="font-mono font-black text-foreground mt-0.5">
                {platformHealth.mailSent30d} ok ·{' '}
                <span className={platformHealth.mailFailed30d > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                  {platformHealth.mailFailed30d} err
                </span>
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">DTE Contingencia</p>
              <p className={`font-mono font-black mt-0.5 ${platformHealth.contingencyPendingCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {platformHealth.contingencyPendingCount} pendiente(s)
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Certificado MH</p>
              <p className={`font-bold mt-0.5 ${platformHealth.fiscalCertConfigured ? 'text-emerald-600' : 'text-muted-foreground'}`}>
                {platformHealth.fiscalCertConfigured ? 'Configurado' : 'Pendiente'}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Esquema BD</p>
              <p className="font-mono font-bold text-foreground mt-0.5 truncate" title={platformHealth.schemaVersion || ''}>
                {platformHealth.schemaVersion || 'Sin versión'}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Navegación principal de Super Admin */}
      <div className="flex flex-wrap items-center gap-2 bg-card border border-border p-1.5 rounded-2xl w-fit shadow-sm">
        <Button
          type="button"
          size="sm"
          variant={activeSection === 'tenants' ? 'default' : 'ghost'}
          onClick={() => setActiveSection('tenants')}
          className="rounded-xl h-9 text-xs font-bold gap-1.5"
        >
          <Building2 className="h-3.5 w-3.5" />
          1. Empresas y Planes
        </Button>
        <Button
          type="button"
          size="sm"
          variant={activeSection === 'visibility' ? 'default' : 'ghost'}
          onClick={() => setActiveSection('visibility')}
          className="rounded-xl h-9 text-xs font-bold gap-1.5"
        >
          <Layers className="h-3.5 w-3.5" />
          2. Módulos, Pestañas y Subpestañas
        </Button>
        <Button
          type="button"
          size="sm"
          variant={activeSection === 'users' ? 'default' : 'ghost'}
          onClick={() => setActiveSection('users')}
          className="rounded-xl h-9 text-xs font-bold gap-1.5"
        >
          <Users className="h-3.5 w-3.5" />
          3. Usuarios Limitados y Permisos
        </Button>
        <Button
          type="button"
          size="sm"
          variant={activeSection === 'reports' ? 'default' : 'ghost'}
          onClick={() => setActiveSection('reports')}
          className="rounded-xl h-9 text-xs font-bold gap-1.5"
        >
          <Bug className="h-3.5 w-3.5" />
          4. Reportes de Errores
        </Button>
      </div>

      {activeSection === 'visibility' && <ModuleVisibilitySettingsCard />}

      {activeSection === 'users' && <SuperAdminUsersPermissionsPanel />}

      {activeSection === 'reports' && <SuperAdminErrorReportsPanel />}

      {/* Tabla de Empresas */}
      {activeSection === 'tenants' && (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Empresas, Planes y Consumo en Tiempo Real</CardTitle>
          <CardDescription>
            Enciende o apaga switches de IA, Almacenamiento y Módulos por empresa sin tocar código.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-auto rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa / NIT</TableHead>
                  <TableHead>Plan / Estado</TableHead>
                  <TableHead>Plus Activos</TableHead>
                  <TableHead>Consumo IA (Mes)</TableHead>
                  <TableHead>Almacenamiento</TableHead>
                  <TableHead>Límites</TableHead>
                  <TableHead>Vencimiento</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((entry) => {
                  const aiPct =
                    entry.plan.ai_monthly_limit > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (entry.usage.ai_requests_count / entry.plan.ai_monthly_limit) * 100
                          )
                        )
                      : 0;
                  const stPct =
                    entry.plan.storage_limit_mb > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (entry.usage.storage_used_mb / entry.plan.storage_limit_mb) * 100
                          )
                        )
                      : 0;
                  return (
                    <TableRow key={entry.tenant.id}>
                      <TableCell>
                        <div className="font-bold text-sm">{entry.tenant.name}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">
                          {entry.tenant.id} {entry.tenant.nit ? `· NIT ${entry.tenant.nit}` : ''}
                        </div>
                        {entry.tenant.owner_email && (
                          <div className="text-[11px] text-muted-foreground">
                            {entry.tenant.owner_email}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1 items-start">
                          <Badge className={`${PLAN_BADGE[entry.plan.plan_code]} text-[10px]`}>
                            {entry.plan.plan_code}
                          </Badge>
                          <Badge className={`${STATUS_BADGE[entry.plan.status].className} text-[10px]`}>
                            {STATUS_BADGE[entry.plan.status].label}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1 max-w-[180px]">
                          <Badge
                            variant={entry.plan.ai_enabled ? 'default' : 'outline'}
                            className={`text-[10px] ${
                              entry.plan.ai_enabled ? 'bg-amber-600 text-white' : 'opacity-50'
                            }`}
                          >
                            <Sparkles className="h-2.5 w-2.5 mr-1" />
                            IA
                          </Badge>
                          <Badge
                            variant={entry.plan.cloud_storage_enabled ? 'default' : 'outline'}
                            className={`text-[10px] ${
                              entry.plan.cloud_storage_enabled ? 'bg-sky-600 text-white' : 'opacity-50'
                            }`}
                          >
                            <Cloud className="h-2.5 w-2.5 mr-1" />
                            Nube
                          </Badge>
                          {entry.plan.finanzas_enabled && (
                            <Badge variant="secondary" className="text-[10px]">
                              Finanzas
                            </Badge>
                          )}
                          {entry.plan.accounting_enabled && (
                            <Badge variant="secondary" className="text-[10px]">
                              Conta
                            </Badge>
                          )}
                          {entry.plan.crm_enabled && (
                            <Badge variant="secondary" className="text-[10px]">
                              CRM
                            </Badge>
                          )}
                          {entry.plan.payroll_enabled && (
                            <Badge variant="secondary" className="text-[10px]">
                              Nómina
                            </Badge>
                          )}
                          {entry.plan.institutional_enabled && (
                            <Badge variant="secondary" className="text-[10px]">
                              Instit.
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="min-w-[130px]">
                        <div className="text-xs font-mono font-semibold">
                          {entry.usage.ai_requests_count} / {entry.plan.ai_monthly_limit}
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-muted mt-1 overflow-hidden">
                          <div
                            className={`h-full ${aiPct >= 90 ? 'bg-rose-500' : 'bg-amber-500'}`}
                            style={{ width: `${aiPct}%` }}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="min-w-[130px]">
                        <div className="text-xs font-mono font-semibold">
                          {Number(entry.usage.storage_used_mb).toFixed(1)} / {entry.plan.storage_limit_mb} MB
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-muted mt-1 overflow-hidden">
                          <div
                            className={`h-full ${stPct >= 90 ? 'bg-rose-500' : 'bg-sky-500'}`}
                            style={{ width: `${stPct}%` }}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1">
                          <Users className="h-3 w-3 text-muted-foreground" />
                          {entry.usersCount ?? 0}/{entry.plan.max_users} usr
                        </div>
                        <div className="flex items-center gap-1 text-muted-foreground">
                          <Building2 className="h-3 w-3" />
                          {entry.branchesCount ?? 0}/{entry.plan.max_branches} suc
                        </div>
                        <div className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold">
                          <Laptop className="h-3 w-3" />
                          {entry.activeDevicesCount ?? 0}/{entry.plan.max_devices || 10} disp
                        </div>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {entry.plan.expires_at
                          ? new Date(entry.plan.expires_at).toLocaleDateString('es-SV')
                          : 'Sin vencimiento'}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap space-x-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(entry)}
                          className="h-8 text-xs"
                        >
                          <Edit3 className="h-3.5 w-3.5 mr-1" />
                          Plan
                        </Button>
                        <Button
                          variant={entry.plan.status === 'SUSPENDED' ? 'default' : 'ghost'}
                          size="sm"
                          disabled={togglingId === entry.tenant.id}
                          onClick={() => handleQuickSuspendToggle(entry)}
                          className={`h-8 text-xs ${
                            entry.plan.status === 'SUSPENDED'
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'text-rose-600 hover:bg-rose-500/10'
                          }`}
                          title={
                            entry.plan.status === 'SUSPENDED'
                              ? 'Reactivar acceso'
                              : 'Suspender acceso sin borrar datos'
                          }
                        >
                          {togglingId === entry.tenant.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : entry.plan.status === 'SUSPENDED' ? (
                            <>
                              <PlayCircle className="h-3.5 w-3.5 mr-1" />
                              Reactivar
                            </>
                          ) : (
                            <>
                              <PauseCircle className="h-3.5 w-3.5 mr-1" />
                              Suspender
                            </>
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      )}

      {/* Modal de Edición / Creación de Empresa y Plan */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-indigo-600" />
              {form.id ? `Editar Plan — ${form.name}` : 'Crear Nueva Empresa Cliente'}
            </DialogTitle>
            <DialogDescription>
              Selecciona una plantilla base (Comercial / Full / Custom) y personaliza cualquier Plus
              o cuota individual en tiempo real.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            {/* Datos de Empresa */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Nombre Legal / Empresa *</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ej. Distribuidora Horizonte S.A."
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Nombre Comercial</Label>
                <Input
                  value={form.commercial_name}
                  onChange={(e) => setForm({ ...form, commercial_name: e.target.value })}
                  placeholder="Nombre visible"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">NIT</Label>
                <Input
                  value={form.nit}
                  onChange={(e) => setForm({ ...form, nit: e.target.value })}
                  placeholder="0614..."
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Correo del Dueño / Administrador</Label>
                <Input
                  type="email"
                  value={form.owner_email}
                  onChange={(e) => setForm({ ...form, owner_email: e.target.value })}
                  placeholder="admin@cliente.com"
                />
              </div>
            </div>

            {/* Plantilla de Plan + Estado + Vencimiento */}
            <div className="p-3.5 rounded-xl border bg-muted/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Plantilla de Plan
                </Label>
                <div className="flex gap-1.5">
                  {(['COMERCIAL', 'FULL', 'CUSTOM'] as PlanCode[]).map((code) => (
                    <Button
                      key={code}
                      type="button"
                      size="sm"
                      variant={form.plan_code === code ? 'default' : 'outline'}
                      onClick={() => applyPlanTemplate(code)}
                      className={`h-7 text-xs ${
                        form.plan_code === code ? PLAN_BADGE[code] : ''
                      }`}
                    >
                      {code === 'COMERCIAL'
                        ? 'Plan Comercial'
                        : code === 'FULL'
                        ? 'Plan Full'
                        : 'Personalizado'}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Estado de Suscripción</Label>
                  <Select
                    value={form.status}
                    onValueChange={(v: TenantPlanStatus) => setForm({ ...form, status: v })}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ACTIVE">ACTIVA (Operación completa)</SelectItem>
                      <SelectItem value="TRIAL">PRUEBA (Trial)</SelectItem>
                      <SelectItem value="PAST_DUE">PAGO VENCIDO (Bloquea IA)</SelectItem>
                      <SelectItem value="SUSPENDED">SUSPENDIDA (Pausa acceso, datos intactos)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Fecha de Vencimiento (opcional)</Label>
                  <Input
                    type="date"
                    value={form.expires_at}
                    onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                  />
                </div>
              </div>
            </div>

            {/* Interruptores de Plus (Costos Variables) */}
            <div className="p-3.5 rounded-xl border border-amber-300/60 bg-amber-50/20 dark:bg-amber-950/10 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Interruptores de Plus (Costos Variables)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border bg-card space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold flex items-center gap-1">
                        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                        Plus Inteligencia Artificial
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        NexBot IA, Asistente Contable y Parser CRM
                      </div>
                    </div>
                    <Switch
                      checked={form.ai_enabled}
                      onCheckedChange={(v) => updateCustomSwitch('ai_enabled', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Cuota mensual de consultas IA</Label>
                    <Input
                      type="number"
                      min={0}
                      value={form.ai_monthly_limit}
                      onChange={(e) =>
                        setForm({ ...form, ai_monthly_limit: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-lg border bg-card space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold flex items-center gap-1">
                        <Cloud className="h-3.5 w-3.5 text-sky-500" />
                        Plus Almacenamiento Nube
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        PDF/JSON DTE en nube, fotos y adjuntos
                      </div>
                    </div>
                    <Switch
                      checked={form.cloud_storage_enabled}
                      onCheckedChange={(v) => updateCustomSwitch('cloud_storage_enabled', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Límite de almacenamiento (MB)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={form.storage_limit_mb}
                      onChange={(e) =>
                        setForm({ ...form, storage_limit_mb: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Módulos Activables */}
            <div className="p-3.5 rounded-xl border space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Módulos Activables
                </span>
                <span className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Core siempre activo: Logística, Compras, Directorio
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    ['billing_enabled', 'Facturación Electrónica y POS'],
                    ['finanzas_enabled', 'Finanzas, CXC Pro, CXP y Bancos'],
                    ['accounting_enabled', 'Contabilidad, IVA y Centro Fiscal DTE'],
                    ['crm_enabled', 'CRM Comercial y Mapa de Rutas'],
                    ['payroll_enabled', 'Nómina, Bonos y Anticipos'],
                    ['institutional_enabled', 'Módulo Institucional y Proyectos'],
                  ] as const
                ).map(([field, label]) => (
                  <div
                    key={field}
                    className="flex items-center justify-between p-2.5 rounded-lg border bg-card"
                  >
                    <span className="text-xs font-medium">{label}</span>
                    <Switch
                      checked={form[field]}
                      onCheckedChange={(v) => updateCustomSwitch(field, v)}
                    />
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-border/60 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">
                  ¿Necesitas desglosar pestañas, subpestañas o ver qué usuarios quedan limitados?
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setModalOpen(false);
                      setActiveSection('visibility');
                    }}
                    className="h-7 text-[11px] font-bold rounded-lg gap-1"
                  >
                    <Sliders className="h-3 w-3" />
                    Desglosar Pestañas
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setModalOpen(false);
                      setActiveSection('users');
                    }}
                    className="h-7 text-[11px] font-bold rounded-lg gap-1"
                  >
                    <Users className="h-3 w-3" />
                    Ver Usuarios Limitados
                  </Button>
                </div>
              </div>
            </div>

            {/* Límites de Infraestructura */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Máx. Sucursales</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.max_branches}
                  onChange={(e) =>
                    setForm({ ...form, max_branches: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Máx. Usuarios</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.max_users}
                  onChange={(e) =>
                    setForm({ ...form, max_users: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  Máx. Dispositivos Simultáneos
                </Label>
                <Input
                  type="number"
                  min={1}
                  value={form.max_devices}
                  onChange={(e) =>
                    setForm({ ...form, max_devices: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
                <p className="text-[10px] text-muted-foreground">
                  PC / tablets a la vez (libera en 3h si cierran sin salir).
                </p>
              </div>
            </div>

            {form.id && (
              <div className="flex items-center justify-between p-2.5 rounded-lg border border-dashed">
                <div className="text-xs flex items-center gap-1.5">
                  <RotateCcw className="h-3.5 w-3.5 text-indigo-500" />
                  Reiniciar contador de consultas IA de este mes a 0 al guardar
                </div>
                <Switch
                  checked={form.resetMonthlyAiUsage}
                  onCheckedChange={(v) => setForm({ ...form, resetMonthlyAiUsage: v })}
                />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button
              onClick={handleSaveForm}
              disabled={saving}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Save className="h-4 w-4 mr-2" />
              )}
              Guardar Plan y Aplicar Cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
