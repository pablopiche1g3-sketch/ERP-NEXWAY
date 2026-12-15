'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileJson,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import {
  DEFAULT_HACIENDA_SANDBOX_URL,
  DteTransmissionRecord,
  appendDteTransmission,
  loadDteTransmissions,
  transmitDteViaSandbox,
} from '@/lib/hacienda-sandbox';
import type {
  DteTransmissionMode,
  FiscalTenantPublicMeta,
  FiscalTenantUpsertInput,
} from '@/lib/dte/tenant-types';
import HaciendaCertificationWizard from './HaciendaCertificationWizard';
import HaciendaContingencyAndInvalidationTab from './HaciendaContingencyAndInvalidationTab';

const MODE_LABELS: Record<
  DteTransmissionMode,
  { label: string; short: string; colorClass: string; endpoint: string }
> = {
  simulator: {
    label: 'Simulador Interno MH v2.0 (Nativo NexWay)',
    short: 'SIMULADOR INTERNO',
    colorClass: 'bg-blue-700 text-white',
    endpoint: 'Motor Interno DTE v2.0 (Validación Zod + Sello local, cero caídas)',
  },
  mh_test: {
    label: 'MH Pruebas Oficial (00)',
    short: 'MH PRUEBAS (00)',
    colorClass: 'bg-amber-600 text-white',
    endpoint: 'https://apitest.dtes.mh.gob.sv',
  },
  mh_prod: {
    label: 'MH Producción Fiscal (01)',
    short: 'MH PRODUCCIÓN (01)',
    colorClass: 'bg-emerald-600 text-white',
    endpoint: 'https://api.dtes.mh.gob.sv',
  },
};

export default function HaciendaSandboxPanel() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'boveda' | 'certificacion' | 'bitacora' | 'contingencia'>('boveda');

  // Estado Multi-Tenant
  const [tenants, setTenants] = useState<FiscalTenantPublicMeta[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<string>('');
  const [vaultKeyConfigured, setVaultKeyConfigured] = useState<boolean>(true);
  const [form, setForm] = useState<FiscalTenantUpsertInput>({});
  const [showSecrets, setShowSecrets] = useState(false);

  // Modal obligatorio de PIN de autorización interno (para entrar a Pruebas 00 o Producción 01)
  const [pinDialogOpen, setPinDialogOpen] = useState(false);
  const [pendingTargetMode, setPendingTargetMode] = useState<'mh_test' | 'mh_prod' | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [pinError, setPinError] = useState('');

  // Bitácora DTE
  const [transmissions, setTransmissions] = useState<DteTransmissionRecord[]>([]);
  const [selectedTx, setSelectedTx] = useState<DteTransmissionRecord | null>(null);

  const activeTenant = useMemo(
    () => tenants.find((t) => t.id === activeTenantId) || tenants[0] || null,
    [tenants, activeTenantId]
  );

  const syncFormFromTenant = (t: FiscalTenantPublicMeta | null) => {
    if (!t) return;
    setForm({
      id: t.id,
      label: t.label,
      autoTransmit: t.autoTransmit,
      simulatorBaseUrl: t.simulatorBaseUrl || DEFAULT_HACIENDA_SANDBOX_URL,
      customSignerUrl: t.customSignerUrl || '',
      companyName: t.companyName,
      commercialName: t.commercialName,
      nit: t.nit,
      nrc: t.nrc,
      codActividad: t.codActividad,
      descActividad: t.descActividad,
      tipoEstablecimiento: t.tipoEstablecimiento || '01',
      departamento: t.departamento || '06',
      municipio: t.municipio || '14',
      address: t.address,
      phone: t.phone,
      email: t.email,
      codEstableMH: t.codEstableMH || 'M001',
      codPuntoVentaMH: t.codPuntoVentaMH || 'P001',
      testApiUser: t.testApiUser || t.nit,
      testApiPassword: '',
      testCertFileName: t.testCertFileName || '',
      testCertContent: '',
      testCertPassword: '',
      prodApiUser: t.prodApiUser || t.nit,
      prodApiPassword: '',
      prodCertFileName: t.prodCertFileName || '',
      prodCertContent: '',
      prodCertPassword: '',
    });
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [cfgRes, loadedTxs] = await Promise.all([
        fetch('/api/hacienda/tenant-config').then((r) => r.json()),
        loadDteTransmissions(),
      ]);

      if (cfgRes?.ok && Array.isArray(cfgRes.tenants)) {
        setTenants(cfgRes.tenants);
        setActiveTenantId(cfgRes.activeTenantId || cfgRes.tenants[0]?.id || '');
        setVaultKeyConfigured(Boolean(cfgRes.vaultKeyConfigured));
        const current =
          cfgRes.tenants.find((t: FiscalTenantPublicMeta) => t.id === cfgRes.activeTenantId) ||
          cfgRes.tenants[0] ||
          null;
        syncFormFromTenant(current);
      }
      setTransmissions(loadedTxs);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const kpis = useMemo(() => {
    const total = transmissions.length;
    const processed = transmissions.filter((t) => t.estado === 'PROCESADO').length;
    const rejected = total - processed;
    return { total, processed, rejected };
  }, [transmissions]);

  const handleSelectTenant = async (tenantId: string) => {
    const found = tenants.find((t) => t.id === tenantId);
    if (!found) return;
    setActiveTenantId(tenantId);
    syncFormFromTenant(found);
    try {
      await fetch('/api/hacienda/tenant-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_active_tenant', tenantId }),
      });
      toast({
        title: 'Empresa fiscal activa actualizada',
        description: `${found.label} (${MODE_LABELS[found.mode].short})`,
      });
    } catch {
      // ignore
    }
  };

  const handleCreateNewTenant = () => {
    setForm({
      id: undefined,
      label: 'Nuevo Cliente Emisor',
      autoTransmit: true,
      simulatorBaseUrl: DEFAULT_HACIENDA_SANDBOX_URL,
      customSignerUrl: '',
      companyName: '',
      commercialName: '',
      nit: '',
      nrc: '',
      codActividad: '46630',
      descActividad: '',
      tipoEstablecimiento: '01',
      departamento: '06',
      municipio: '14',
      address: 'San Salvador, El Salvador',
      phone: '',
      email: '',
      codEstableMH: 'M001',
      codPuntoVentaMH: 'P001',
      testApiUser: '',
      testApiPassword: '',
      testCertFileName: '',
      testCertContent: '',
      testCertPassword: '',
      prodApiUser: '',
      prodApiPassword: '',
      prodCertFileName: '',
      prodCertContent: '',
      prodCertPassword: '',
    });
    toast({
      title: 'Formulario listo para nueva empresa',
      description: 'Completa los datos fiscales del nuevo cliente y pulsa "Guardar en Bóveda".',
    });
  };

  const handleImportCompanyProfile = async () => {
    try {
      const res = await fetch('/api/hacienda/tenant-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import_company_profile' }),
      });
      const data = await res.json();
      const cp = data?.companyProfile;
      if (!cp) {
        toast({
          title: 'Sin datos en Perfil de Empresa',
          description: 'Configura primero tu empresa en Gerencia → Perfil de Empresa.',
        });
        return;
      }
      setForm((prev) => ({
        ...prev,
        label: cp.commercial_name || cp.company_name || prev.label,
        companyName: cp.company_name || prev.companyName,
        commercialName: cp.commercial_name || cp.company_name || prev.commercialName,
        nit: cp.nit || prev.nit,
        nrc: cp.nrc || prev.nrc,
        codActividad: cp.cod_actividad || prev.codActividad,
        descActividad: cp.desc_actividad || cp.giro || prev.descActividad,
        departamento: cp.departamento || prev.departamento,
        municipio: cp.municipio || prev.municipio,
        address: cp.address || prev.address,
        phone: cp.phone || prev.phone,
        email: cp.email || prev.email,
        testApiUser: (cp.nit || '').replace(/[^0-9]/g, '') || prev.testApiUser,
        prodApiUser: (cp.nit || '').replace(/[^0-9]/g, '') || prev.prodApiUser,
      }));
      toast({
        title: 'Datos importados desde Perfil de Empresa',
        description: 'Revisa los campos y guarda en la Bóveda.',
      });
    } catch (e: any) {
      toast({
        variant: 'destructive',
        title: 'Error importando perfil',
        description: e?.message || 'No se pudo leer company_profile.',
      });
    }
  };

  const handleCertFileUpload = (env: 'test' | 'prod', file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (env === 'test') {
        setForm((prev) => ({
          ...prev,
          testCertFileName: file.name,
          testCertContent: content,
        }));
      } else {
        setForm((prev) => ({
          ...prev,
          prodCertFileName: file.name,
          prodCertContent: content,
        }));
      }
      toast({
        title: `Certificado ${env === 'test' ? 'Pruebas' : 'Producción'} listo`,
        description: `${file.name} cargado. Pulsa "Guardar en Bóveda Cifrada" para almacenarlo seguro.`,
      });
    };
    reader.readAsText(file);
  };

  const handleSaveTenant = async () => {
    if (!form.companyName?.trim()) {
      toast({
        variant: 'destructive',
        title: 'Falta razón social',
        description: 'Ingresa el nombre o razón social de la empresa emisora.',
      });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/hacienda/tenant-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upsert_tenant', tenant: form }),
      });
      const data = await res.json();
      if (!data?.ok) {
        throw new Error(data?.error || 'No se pudo guardar.');
      }
      setTenants(data.tenants || []);
      setActiveTenantId(data.activeTenantId || data.tenantId);
      const updated = (data.tenants || []).find(
        (t: FiscalTenantPublicMeta) => t.id === (data.tenantId || data.activeTenantId)
      );
      syncFormFromTenant(updated || null);
      toast({
        title: 'Bóveda Fiscal actualizada y cifrada',
        description: `Los datos y secretos de "${updated?.label || form.companyName}" se guardaron con AES-256-GCM en servidor.`,
      });
    } catch (e: any) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar',
        description: e?.message || 'No se pudo guardar la configuración fiscal.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTenant = async () => {
    if (!activeTenant || tenants.length <= 1) return;
    try {
      const res = await fetch('/api/hacienda/tenant-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_tenant', tenantId: activeTenant.id }),
      });
      const data = await res.json();
      if (!data?.ok) throw new Error(data?.error);
      setTenants(data.tenants);
      setActiveTenantId(data.activeTenantId);
      syncFormFromTenant(
        data.tenants.find((t: FiscalTenantPublicMeta) => t.id === data.activeTenantId) || null
      );
      toast({ title: 'Empresa eliminada de la bóveda' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message });
    }
  };

  // Interruptor de Ambiente con PIN OBLIGATORIO para MH Pruebas (00) y MH Producción (01)
  const requestModeChange = async (targetMode: DteTransmissionMode) => {
    if (!activeTenant || activeTenant.mode === targetMode) return;

    if (targetMode === 'simulator') {
      setSwitchingMode(true);
      try {
        const res = await fetch('/api/hacienda/tenant-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'switch_mode',
            tenantId: activeTenant.id,
            mode: 'simulator',
          }),
        });
        const data = await res.json();
        if (!data?.ok) throw new Error(data?.error);
        setTenants(data.tenants);
        toast({
          title: 'Modo Simulador activado',
          description: 'Las transmisiones apuntarán al sandbox de demostración.',
        });
      } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e?.message });
      } finally {
        setSwitchingMode(false);
      }
      return;
    }

    // Tanto MH Pruebas (00) como MH Producción (01) exigen PIN de autorización interno
    setPendingTargetMode(targetMode);
    setPinInput('');
    setPinError('');
    setPinDialogOpen(true);
  };

  const confirmModeChangeWithPin = async () => {
    if (!activeTenant || !pendingTargetMode) return;
    if (!pinInput.trim()) {
      setPinError('Ingresa tu PIN de autorización interno.');
      return;
    }
    setSwitchingMode(true);
    setPinError('');
    try {
      const { data: authData } = await supabase.auth.getUser();
      const userEmail = authData?.user?.email || '';

      const res = await fetch('/api/hacienda/tenant-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'switch_mode',
          tenantId: activeTenant.id,
          mode: pendingTargetMode,
          pin: pinInput.trim(),
          userEmail,
        }),
      });
      const data = await res.json();
      if (!data?.ok) {
        setPinError(data?.error || 'PIN de autorización incorrecto.');
        return;
      }

      setTenants(data.tenants);
      setPinDialogOpen(false);
      setPinInput('');
      setPendingTargetMode(null);
      toast({
        title: `${MODE_LABELS[pendingTargetMode].label} activado`,
        description: `Autorizado por: ${data.authorizedBy || 'PIN Interno'}. Endpoint activo: ${MODE_LABELS[pendingTargetMode].endpoint}`,
      });
    } catch (e: any) {
      setPinError(e?.message || 'Error de conexión al validar PIN.');
    } finally {
      setSwitchingMode(false);
    }
  };

  const handleTestSingleDte = async () => {
    if (!activeTenant) return;
    setTesting(true);
    try {
      const res = await fetch('/api/hacienda/transmit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testConnection: true,
          tenantId: activeTenant.id,
          baseUrl: activeTenant.simulatorBaseUrl || DEFAULT_HACIENDA_SANDBOX_URL,
          ambiente: activeTenant.ambiente,
        }),
      });
      const data = await res.json();

      if (data?.dteJson) {
        const estado: 'PROCESADO' | 'RECHAZADO' | 'ERROR' =
          data.estado === 'PROCESADO'
            ? 'PROCESADO'
            : data.estado === 'RECHAZADO'
            ? 'RECHAZADO'
            : 'ERROR';
        const updated = await appendDteTransmission({
          id: `tx-test-${Date.now()}`,
          saleId: null,
          correlative: data.numeroControl || 'TEST-MH',
          tipoDte: '01',
          docTypeLabel: `Prueba DTE-01 (${MODE_LABELS[activeTenant.mode].short})`,
          numeroControl: data.numeroControl || data.dteJson?.identificacion?.numeroControl || 'TEST',
          codigoGeneracion:
            data.codigoGeneracion || data.dteJson?.identificacion?.codigoGeneracion || 'N/A',
          estado,
          selloRecibido: data.selloRecibido || null,
          fhaRecibido: data.fhaRecibido || null,
          codigoMsg: data.codigoMsg || null,
          descripcionMsg: data.descripcionMsg || null,
          observaciones: Array.isArray(data.observaciones) ? data.observaciones : [],
          customerName: 'Consumidor Final Prueba',
          total: 11.3,
          ambiente: activeTenant.ambiente,
          signedJws: data.signedJws || null,
          dteJson: data.dteJson,
          createdAt: new Date().toISOString(),
        });
        setTransmissions(updated);
      }

      if (data?.ok) {
        toast({
          title: `Transmisión exitosa (${MODE_LABELS[activeTenant.mode].short})`,
          description: `Sello recibido: ${data.selloRecibido || 'OK'}`,
        });
      } else {
        toast({
          variant: 'destructive',
          title: `Respuesta: ${data?.estado || 'ERROR'}`,
          description:
            data?.observaciones?.[0] || data?.descripcionMsg || 'Revisa el detalle en la bitácora.',
        });
      }
    } catch (e: any) {
      toast({
        variant: 'destructive',
        title: 'Error de transmisión',
        description: e?.message || 'No se pudo completar la prueba.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRetry = async (tx: DteTransmissionRecord) => {
    if (!activeTenant) return;
    setRetryingId(tx.id);
    try {
      const data = await transmitDteViaSandbox({
        dteJson: tx.dteJson,
        baseUrl: activeTenant.simulatorBaseUrl,
        ambiente: activeTenant.ambiente,
      });
      const estado: 'PROCESADO' | 'RECHAZADO' | 'ERROR' =
        data?.estado === 'PROCESADO'
          ? 'PROCESADO'
          : data?.estado === 'RECHAZADO'
          ? 'RECHAZADO'
          : 'ERROR';
      const updated = await appendDteTransmission({
        ...tx,
        estado,
        selloRecibido: data?.selloRecibido || tx.selloRecibido,
        fhaRecibido: data?.fhaRecibido || tx.fhaRecibido,
        codigoMsg: data?.codigoMsg || tx.codigoMsg,
        descripcionMsg: data?.descripcionMsg || tx.descripcionMsg,
        observaciones: Array.isArray(data?.observaciones) ? data.observaciones : tx.observaciones,
        signedJws: data?.signedJws || tx.signedJws,
      });
      setTransmissions(updated);
      toast({
        title: estado === 'PROCESADO' ? 'DTE retransmitido con éxito' : `Estado: ${estado}`,
        description: data?.selloRecibido || data?.descripcionMsg || '',
      });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error al reintentar', description: e?.message });
    } finally {
      setRetryingId(null);
    }
  };

  const copyText = (val?: string | null, label = 'Texto') => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    toast({ title: `${label} copiado` });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        Cargando Centro Fiscal DTE v2.0...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Encabezado Ejecutivo + Selector de Empresa Multi-Tenant + Interruptor de Ambiente con PIN */}
      <Card className="border-indigo-200 dark:border-indigo-900/60">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-indigo-600" />
                  Centro Fiscal DTE v2.0 Multi-Tenant (Ministerio de Hacienda)
                </CardTitle>
                <Badge variant="outline" className="text-[11px] font-semibold">
                  Normativa DTE v2.0
                </Badge>
                {activeTenant && (
                  <Badge className={MODE_LABELS[activeTenant.mode].colorClass}>
                    {MODE_LABELS[activeTenant.mode].short}
                  </Badge>
                )}
              </div>
              <CardDescription>
                Configuración fiscal independiente por empresa con bóveda AES-256-GCM en servidor,
                firmador JWS RS512 nativo y Asistente de Certificación MH.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select value={activeTenantId} onValueChange={handleSelectTenant}>
                <SelectTrigger className="w-[230px] h-9">
                  <Building2 className="h-4 w-4 mr-2 text-indigo-600 shrink-0" />
                  <SelectValue placeholder="Seleccionar empresa" />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label} ({t.nit || 'Sin NIT'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={handleCreateNewTenant}>
                <Plus className="h-4 w-4 mr-1" />
                Nueva Empresa
              </Button>
              <Button variant="ghost" size="icon" onClick={loadAll} title="Recargar">
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>

        {/* Interruptor de Ambiente Protegido con PIN */}
        {activeTenant && (
          <CardContent className="pt-0 space-y-3">
            <div className="p-3 rounded-xl border bg-muted/40 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-amber-600" />
                  Interruptor de Ambiente por Empresa (Pruebas y Producción requieren PIN Interno)
                </div>
                <div className="text-xs text-muted-foreground">
                  Endpoint activo: <span className="font-mono">{MODE_LABELS[activeTenant.mode].endpoint}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant={activeTenant.mode === 'simulator' ? 'default' : 'outline'}
                  onClick={() => requestModeChange('simulator')}
                  disabled={switchingMode}
                  className={activeTenant.mode === 'simulator' ? 'bg-slate-700 hover:bg-slate-800 text-white' : ''}
                >
                  Simulador
                </Button>
                <Button
                  size="sm"
                  variant={activeTenant.mode === 'mh_test' ? 'default' : 'outline'}
                  onClick={() => requestModeChange('mh_test')}
                  disabled={switchingMode}
                  className={
                    activeTenant.mode === 'mh_test'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : 'border-amber-300 text-amber-800 dark:text-amber-300'
                  }
                >
                  <KeyRound className="h-3.5 w-3.5 mr-1.5" />
                  MH Pruebas (00)
                </Button>
                <Button
                  size="sm"
                  variant={activeTenant.mode === 'mh_prod' ? 'default' : 'outline'}
                  onClick={() => requestModeChange('mh_prod')}
                  disabled={switchingMode}
                  className={
                    activeTenant.mode === 'mh_prod'
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'border-emerald-300 text-emerald-800 dark:text-emerald-300'
                  }
                >
                  <Lock className="h-3.5 w-3.5 mr-1.5" />
                  MH Producción (01)
                </Button>
              </div>
            </div>

            {/* Semáforo de Preparación Oficial MH (Plug-and-Play) */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-1">
              {[
                {
                  label: '1. Ficha Emisor',
                  ok: Boolean(activeTenant.nit && activeTenant.nrc && activeTenant.companyName),
                  detail: activeTenant.nit ? `NIT ${activeTenant.nit}` : 'Falta NIT/NRC',
                },
                {
                  label: '2. Certificado .crt',
                  ok: Boolean(activeTenant.hasTestCert || activeTenant.hasProdCert),
                  detail: activeTenant.hasProdCert
                    ? 'Prod + Pruebas'
                    : activeTenant.hasTestCert
                    ? 'Pruebas cargado'
                    : 'Pendiente subir .crt',
                },
                {
                  label: '3. API Hacienda',
                  ok: Boolean(activeTenant.hasTestApiPassword || activeTenant.hasProdApiPassword),
                  detail: activeTenant.hasProdApiPassword
                    ? 'Credenciales Prod'
                    : activeTenant.hasTestApiPassword
                    ? 'Credenciales Pruebas'
                    : 'Pendiente clave API',
                },
                {
                  label: '4. Motor Transmisión',
                  ok: true,
                  detail:
                    activeTenant.mode === 'mh_prod'
                      ? 'MH Producción (01)'
                      : activeTenant.mode === 'mh_test'
                      ? 'MH Pruebas (00)'
                      : 'Simulador Interno v2.0',
                },
              ].map((step) => (
                <div
                  key={step.label}
                  className={`rounded-lg border px-2.5 py-2 text-[11px] flex items-start gap-2 ${
                    step.ok
                      ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-200'
                      : 'border-amber-500/30 bg-amber-500/5 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {step.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-600" />
                  )}
                  <div className="min-w-0">
                    <div className="font-bold truncate">{step.label}</div>
                    <div className="text-[10px] opacity-80 truncate">{step.detail}</div>
                  </div>
                </div>
              ))}
            </div>

            {!vaultKeyConfigured && (
              <div className="p-2.5 rounded-lg border border-amber-300/70 bg-amber-50/70 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Recomendación de producción: define la variable de entorno{' '}
                  <code className="font-mono font-semibold">DTE_VAULT_SECRET</code> (mínimo 16
                  caracteres) en Firebase App Hosting (Secret Manager / apphosting.yaml) para llave
                  maestra dedicada de la bóveda AES-256-GCM.
                </span>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Sub-pestañas del Centro Fiscal */}
      <Tabs value={activeSubTab} onValueChange={(v: any) => setActiveSubTab(v)}>
        <TabsList className="grid w-full grid-cols-2 lg:grid-cols-4 h-auto gap-1">
          <TabsTrigger value="boveda" className="text-xs sm:text-sm">
            <Lock className="h-4 w-4 mr-1.5" />
            1. Empresas y Bóveda
          </TabsTrigger>
          <TabsTrigger value="certificacion" className="text-xs sm:text-sm">
            <Rocket className="h-4 w-4 mr-1.5" />
            2. Asistente de Certificación MH
          </TabsTrigger>
          <TabsTrigger value="bitacora" className="text-xs sm:text-sm">
            <FileJson className="h-4 w-4 mr-1.5" />
            3. Bitácora DTE ({kpis.total})
          </TabsTrigger>
          <TabsTrigger value="contingencia" className="text-xs sm:text-sm">
            <ShieldAlert className="h-4 w-4 mr-1.5" />
            4. Contingencia e Invalidaciones
          </TabsTrigger>
        </TabsList>

        {/* PESTAÑA 1: BÓVEDA MULTI-TENANT */}
        <TabsContent value="boveda" className="space-y-4 mt-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Ficha Fiscal del Emisor {form.id ? `(${form.label})` : '(Nueva Empresa)'}
                  </CardTitle>
                  <CardDescription>
                    Nunca fijes NIT ni certificados en código: cada empresa conserva su ficha y
                    secretos cifrados independientemente.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={handleImportCompanyProfile}>
                    Importar desde Perfil de Empresa
                  </Button>
                  {form.id && tenants.length > 1 && (
                    <Button variant="ghost" size="sm" onClick={handleDeleteTenant} className="text-red-600">
                      <Trash2 className="h-4 w-4 mr-1" />
                      Eliminar
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Etiqueta Interna (Cliente / Empresa)</Label>
                  <Input
                    value={form.label || ''}
                    onChange={(e) => setForm({ ...form, label: e.target.value })}
                    placeholder="Ej. Ferretería Central S.A."
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Razón Social Oficial (Hacienda)</Label>
                  <Input
                    value={form.companyName || ''}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                    placeholder="NOMBRE REGISTRADO EN NIT"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Nombre Comercial</Label>
                  <Input
                    value={form.commercialName || ''}
                    onChange={(e) => setForm({ ...form, commercialName: e.target.value })}
                    placeholder="Nombre comercial"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">NIT (14 dígitos sin guiones)</Label>
                  <Input
                    value={form.nit || ''}
                    onChange={(e) => setForm({ ...form, nit: e.target.value })}
                    placeholder="0614..."
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">NRC</Label>
                  <Input
                    value={form.nrc || ''}
                    onChange={(e) => setForm({ ...form, nrc: e.target.value })}
                    placeholder="1234567"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Cód. Actividad Económica</Label>
                  <Input
                    value={form.codActividad || ''}
                    onChange={(e) => setForm({ ...form, codActividad: e.target.value })}
                    placeholder="46630"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Correo Fiscal DTE</Label>
                  <Input
                    type="email"
                    value={form.email || ''}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="facturacion@empresa.sv"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Descripción Actividad / Giro</Label>
                  <Input
                    value={form.descActividad || ''}
                    onChange={(e) => setForm({ ...form, descActividad: e.target.value })}
                    placeholder="Venta al por mayor..."
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Cód. Establecimiento MH</Label>
                  <Input
                    value={form.codEstableMH || 'M001'}
                    onChange={(e) => setForm({ ...form, codEstableMH: e.target.value.toUpperCase() })}
                    placeholder="M001"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Cód. Punto Venta MH</Label>
                  <Input
                    value={form.codPuntoVentaMH || 'P001'}
                    onChange={(e) => setForm({ ...form, codPuntoVentaMH: e.target.value.toUpperCase() })}
                    placeholder="P001"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Dirección Complemento</Label>
                  <Input
                    value={form.address || ''}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="San Salvador, El Salvador"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Depto / Municipio (CAT MH)</Label>
                  <div className="flex gap-2">
                    <Input
                      value={form.departamento || '06'}
                      onChange={(e) => setForm({ ...form, departamento: e.target.value })}
                      placeholder="06"
                      maxLength={2}
                    />
                    <Input
                      value={form.municipio || '14'}
                      onChange={(e) => setForm({ ...form, municipio: e.target.value })}
                      placeholder="14"
                      maxLength={2}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Teléfono</Label>
                  <Input
                    value={form.phone || ''}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="22000000"
                  />
                </div>
              </div>

              {/* Credenciales Cifradas por Ambiente (Pruebas vs Producción lado a lado) */}
              <div className="pt-2 flex items-center justify-between">
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-indigo-600" />
                  Bóveda Cifrada de Certificados y Credenciales API MH (AES-256-GCM)
                </h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowSecrets((s) => !s)}
                >
                  {showSecrets ? <EyeOff className="h-4 w-4 mr-1" /> : <Eye className="h-4 w-4 mr-1" />}
                  {showSecrets ? 'Ocultar claves escritas' : 'Mostrar claves escritas'}
                </Button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Bóveda PRUEBAS (00) */}
                <div className="p-4 rounded-xl border border-amber-300/70 bg-amber-50/30 dark:bg-amber-950/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-amber-800 dark:text-amber-300">
                      Ambiente Pruebas (00) — apitest.dtes.mh.gob.sv
                    </span>
                    {activeTenant?.id === form.id && activeTenant?.hasTestCert && (
                      <Badge className="bg-emerald-600 text-white text-[10px]">.CRT Cifrado</Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs">Usuario API Pruebas (NIT)</Label>
                      <Input
                        value={form.testApiUser || ''}
                        onChange={(e) => setForm({ ...form, testApiUser: e.target.value })}
                        placeholder="NIT sin guiones"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">
                        Contraseña API Pruebas{' '}
                        {activeTenant?.id === form.id && activeTenant?.hasTestApiPassword && (
                          <span className="text-emerald-600 font-semibold">(✓ Guardada)</span>
                        )}
                      </Label>
                      <Input
                        type={showSecrets ? 'text' : 'password'}
                        value={form.testApiPassword || ''}
                        onChange={(e) => setForm({ ...form, testApiPassword: e.target.value })}
                        placeholder="Dejar vacío para conservar actual"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs">Archivo Certificado Pruebas (.crt)</Label>
                      <label className="flex items-center justify-center gap-2 h-9 px-3 rounded-md border border-dashed cursor-pointer text-xs hover:bg-muted/60">
                        <Upload className="h-3.5 w-3.5" />
                        <span className="truncate">
                          {form.testCertFileName || 'Subir .crt de Pruebas'}
                        </span>
                        <input
                          type="file"
                          accept=".crt,.xml,.pem"
                          className="hidden"
                          onChange={(e) => handleCertFileUpload('test', e.target.files?.[0])}
                        />
                      </label>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">
                        Clave Privada Certificado{' '}
                        {activeTenant?.id === form.id && activeTenant?.hasTestCertPassword && (
                          <span className="text-emerald-600 font-semibold">(✓ Guardada)</span>
                        )}
                      </Label>
                      <Input
                        type={showSecrets ? 'text' : 'password'}
                        value={form.testCertPassword || ''}
                        onChange={(e) => setForm({ ...form, testCertPassword: e.target.value })}
                        placeholder="Clave privada del .crt"
                      />
                    </div>
                  </div>
                </div>

                {/* Bóveda PRODUCCIÓN (01) */}
                <div className="p-4 rounded-xl border border-emerald-300/70 bg-emerald-50/30 dark:bg-emerald-950/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-emerald-800 dark:text-emerald-300">
                      Ambiente Producción (01) — api.dtes.mh.gob.sv
                    </span>
                    {activeTenant?.id === form.id && activeTenant?.hasProdCert && (
                      <Badge className="bg-emerald-600 text-white text-[10px]">.CRT Cifrado</Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs">Usuario API Producción (NIT)</Label>
                      <Input
                        value={form.prodApiUser || ''}
                        onChange={(e) => setForm({ ...form, prodApiUser: e.target.value })}
                        placeholder="NIT sin guiones"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">
                        Contraseña API Producción{' '}
                        {activeTenant?.id === form.id && activeTenant?.hasProdApiPassword && (
                          <span className="text-emerald-600 font-semibold">(✓ Guardada)</span>
                        )}
                      </Label>
                      <Input
                        type={showSecrets ? 'text' : 'password'}
                        value={form.prodApiPassword || ''}
                        onChange={(e) => setForm({ ...form, prodApiPassword: e.target.value })}
                        placeholder="Dejar vacío para conservar actual"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs">Archivo Certificado Producción (.crt)</Label>
                      <label className="flex items-center justify-center gap-2 h-9 px-3 rounded-md border border-dashed cursor-pointer text-xs hover:bg-muted/60">
                        <Upload className="h-3.5 w-3.5" />
                        <span className="truncate">
                          {form.prodCertFileName || 'Subir .crt de Producción'}
                        </span>
                        <input
                          type="file"
                          accept=".crt,.xml,.pem"
                          className="hidden"
                          onChange={(e) => handleCertFileUpload('prod', e.target.files?.[0])}
                        />
                      </label>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">
                        Clave Privada Certificado{' '}
                        {activeTenant?.id === form.id && activeTenant?.hasProdCertPassword && (
                          <span className="text-emerald-600 font-semibold">(✓ Guardada)</span>
                        )}
                      </Label>
                      <Input
                        type={showSecrets ? 'text' : 'password'}
                        value={form.prodCertPassword || ''}
                        onChange={(e) => setForm({ ...form, prodCertPassword: e.target.value })}
                        placeholder="Clave privada del .crt"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Opciones avanzadas + Guardar */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t">
                <div className="space-y-1">
                  <Label className="text-xs">URL Simulador (solo para Modo Simulador)</Label>
                  <Input
                    value={form.simulatorBaseUrl || ''}
                    onChange={(e) => setForm({ ...form, simulatorBaseUrl: e.target.value })}
                    placeholder={DEFAULT_HACIENDA_SANDBOX_URL}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    URL Firmador Externo Opcional (dejar vacío para usar Firmador Nativo RS512)
                  </Label>
                  <Input
                    value={form.customSignerUrl || ''}
                    onChange={(e) => setForm({ ...form, customSignerUrl: e.target.value })}
                    placeholder="Opcional: https://firmador.empresa.sv/firmardocumento/"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={form.autoTransmit !== false}
                    onCheckedChange={(checked) => setForm({ ...form, autoTransmit: checked })}
                  />
                  <Label className="text-xs">
                    Transmitir DTE automáticamente al finalizar ventas en Facturación POS
                  </Label>
                </div>

                <Button
                  onClick={handleSaveTenant}
                  disabled={saving}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  Guardar en Bóveda Cifrada
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* PESTAÑA 2: ASISTENTE DE CERTIFICACIÓN MH */}
        <TabsContent value="certificacion" className="mt-4">
          {activeTenant && (
            <HaciendaCertificationWizard
              tenant={activeTenant}
              onRequestProductionSwitch={() => requestModeChange('mh_prod')}
              onAfterRun={loadAll}
            />
          )}
        </TabsContent>

        {/* PESTAÑA 3: BITÁCORA DTE */}
        <TabsContent value="bitacora" className="space-y-4 mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-muted-foreground">Total Transmisiones</div>
                <div className="text-2xl font-bold">{kpis.total}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-muted-foreground">Procesados con Sello</div>
                <div className="text-2xl font-bold text-emerald-600">{kpis.processed}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs text-muted-foreground">Rechazados / Error</div>
                <div className="text-2xl font-bold text-red-600">{kpis.rejected}</div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Bitácora de Transmisiones DTE</CardTitle>
                <CardDescription>
                  Historial de envíos al modo activo ({activeTenant ? MODE_LABELS[activeTenant.mode].short : 'N/A'}).
                </CardDescription>
              </div>
              <Button size="sm" onClick={handleTestSingleDte} disabled={testing}>
                {testing ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 mr-2" />
                )}
                Enviar 1 DTE-01 de Prueba
              </Button>
            </CardHeader>
            <CardContent>
              {transmissions.length === 0 ? (
                <div className="text-center py-8 text-sm text-muted-foreground">
                  Aún no hay transmisiones registradas.
                </div>
              ) : (
                <div className="overflow-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Fecha</TableHead>
                        <TableHead>Tipo</TableHead>
                        <TableHead>Control / UUID</TableHead>
                        <TableHead>Cliente</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Sello</TableHead>
                        <TableHead className="text-right">Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {transmissions.map((tx) => (
                        <TableRow key={tx.id}>
                          <TableCell className="text-xs whitespace-nowrap">
                            {new Date(tx.createdAt).toLocaleString('es-SV')}
                          </TableCell>
                          <TableCell className="text-xs font-medium">{tx.docTypeLabel}</TableCell>
                          <TableCell className="text-[11px] font-mono">
                            <div>{tx.numeroControl}</div>
                            <div className="text-muted-foreground">
                              {tx.codigoGeneracion?.slice(0, 18)}…
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">{tx.customerName}</TableCell>
                          <TableCell>
                            {tx.estado === 'PROCESADO' ? (
                              <Badge className="bg-emerald-600 text-white text-[10px]">
                                <CheckCircle2 className="h-3 w-3 mr-1" />
                                PROCESADO
                              </Badge>
                            ) : (
                              <Badge variant="destructive" className="text-[10px]">
                                <XCircle className="h-3 w-3 mr-1" />
                                {tx.estado}
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-[11px] font-mono">
                            {tx.selloRecibido ? (
                              <button
                                onClick={() => copyText(tx.selloRecibido, 'Sello Recibido')}
                                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline"
                              >
                                {tx.selloRecibido.slice(0, 14)}…
                                <Copy className="h-3 w-3" />
                              </button>
                            ) : (
                              '—'
                            )}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap space-x-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedTx(tx)}
                              title="Ver JSON DTE"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            {tx.estado !== 'PROCESADO' && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={retryingId === tx.id}
                                onClick={() => handleRetry(tx)}
                              >
                                {retryingId === tx.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <RefreshCw className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="contingencia" className="space-y-4 mt-4">
          <HaciendaContingencyAndInvalidationTab
            activeTenant={activeTenant}
            onRefreshParent={loadAll}
          />
        </TabsContent>
      </Tabs>

      {/* Modal de PIN de Autorización Interno Obligatorio para Pruebas (00) y Producción (01) */}
      <Dialog open={pinDialogOpen} onOpenChange={setPinDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert
                className={`h-5 w-5 ${
                  pendingTargetMode === 'mh_prod' ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
              Autorización con PIN Interno
            </DialogTitle>
            <DialogDescription>
              {pendingTargetMode === 'mh_prod'
                ? 'Estás por activar MH PRODUCCIÓN FISCAL (01) contra api.dtes.mh.gob.sv. Todo DTE emitido tendrá validez legal y tributaria real.'
                : 'Estás por activar MH PRUEBAS OFICIAL (00) contra apitest.dtes.mh.gob.sv usando las credenciales y certificado de pruebas de esta empresa.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="p-3 rounded-lg bg-muted/50 text-xs space-y-1">
              <div>
                <strong>Empresa:</strong> {activeTenant?.companyName} ({activeTenant?.nit || 'Sin NIT'})
              </div>
              <div>
                <strong>Destino:</strong>{' '}
                <span className="font-mono">
                  {pendingTargetMode ? MODE_LABELS[pendingTargetMode].endpoint : ''}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mh-mode-pin" className="text-xs font-semibold">
                PIN de Autorización Interno (Gerencia / Gestión de Usuarios)
              </Label>
              <div className="relative">
                <Input
                  id="mh-mode-pin"
                  type={showPin ? 'text' : 'password'}
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    if (pinError) setPinError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') confirmModeChangeWithPin();
                  }}
                  placeholder="Ingresa tu PIN de autorización"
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
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPinDialogOpen(false)} disabled={switchingMode}>
              Cancelar
            </Button>
            <Button
              onClick={confirmModeChangeWithPin}
              disabled={switchingMode}
              className={
                pendingTargetMode === 'mh_prod'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-amber-600 hover:bg-amber-700 text-white'
              }
            >
              {switchingMode && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Autorizar y Cambiar Ambiente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Visor JSON DTE */}
      <Dialog open={Boolean(selectedTx)} onOpenChange={(o) => !o && setSelectedTx(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>Detalle JSON DTE — {selectedTx?.numeroControl}</DialogTitle>
            <DialogDescription>
              Código Generación: {selectedTx?.codigoGeneracion} · Sello:{' '}
              {selectedTx?.selloRecibido || 'Sin sello'}
            </DialogDescription>
          </DialogHeader>
          {selectedTx?.observaciones && selectedTx.observaciones.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-xs space-y-1">
              <strong>Observaciones MH:</strong>
              {selectedTx.observaciones.map((o, i) => (
                <div key={i}>• {o}</div>
              ))}
            </div>
          )}
          <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-xs overflow-auto max-h-[50vh]">
            {JSON.stringify(selectedTx?.dteJson || {}, null, 2)}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  );
}
