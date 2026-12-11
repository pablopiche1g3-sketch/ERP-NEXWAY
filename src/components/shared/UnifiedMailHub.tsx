'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  FileCode,
  FileText,
  Filter,
  Inbox,
  Loader2,
  Mail,
  Printer,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { supabase } from '@/supabase/client';
import { useUser } from '@/supabase/use-user';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getAuthHeadersClient } from '@/lib/mail/client-mail';
import type { MailMode, TenantMailConfig } from '@/lib/mail/mail-service';
import { getDteTypeLabel } from '@/lib/mail/dte-parser';

export interface DteInboxRow {
  id: string;
  tenant_id: string;
  inbound_alias: string;
  provider_email_id?: string | null;
  from_email?: string | null;
  subject?: string | null;
  documento_numero: string;
  codigo_generacion: string;
  tipo_dte: string;
  fecha_emision?: string | null;
  proveedor_nombre: string;
  proveedor_nit?: string | null;
  total: number;
  items_count: number;
  payload_json: Record<string, any>;
  json_filename?: string | null;
  pdf_filename?: string | null;
  pdf_storage_path?: string | null;
  pdf_size_bytes?: number;
  status: 'PENDIENTE' | 'INGRESADO' | 'DESCARTADO' | 'SPAM';
  linked_purchase_id?: string | null;
  received_at: string;
}

interface MailLogRow {
  id: string;
  doc_category: string;
  doc_ref?: string | null;
  to_email: string;
  reply_to?: string | null;
  subject: string;
  provider: string;
  mode: string;
  status: string;
  has_json: boolean;
  has_pdf: boolean;
  error_message?: string | null;
  created_at: string;
}

interface UnifiedMailHubProps {
  context?: 'compras' | 'gerencia' | 'crm';
  onImportDteToPurchase?: (dte: any) => void;
}

export default function UnifiedMailHub({
  context = 'compras',
  onImportDteToPurchase,
}: UnifiedMailHubProps) {
  const { user } = useUser();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [config, setConfig] = useState<TenantMailConfig | null>(null);
  const [recentLogs, setRecentLogs] = useState<MailLogRow[]>([]);
  const [inboxRows, setInboxRows] = useState<DteInboxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'PENDIENTE' | 'INGRESADO' | 'DESCARTADO' | 'TODOS'>('PENDIENTE');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedAlias, setCopiedAlias] = useState(false);
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [openingPdfId, setOpeningPdfId] = useState<string | null>(null);

  // Campos editables de configuración rápida
  const [editAlias, setEditAlias] = useState('');
  const [editReplyTo, setEditReplyTo] = useState('');
  const [editMailMode, setEditMailMode] = useState<MailMode>('simulation');
  const [editAutoSendCf, setEditAutoSendCf] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeadersClient();
      const [cfgRes, inboxRes] = await Promise.all([
        fetch('/api/mail/config', { cache: 'no-store', headers }).then((r) => r.json()).catch(() => null),
        supabase
          .from('dte_inbox')
          .select('*')
          .neq('status', 'SPAM')
          .order('received_at', { ascending: false })
          .limit(120),
      ]);

      if (cfgRes?.config) {
        const c = cfgRes.config as TenantMailConfig;
        setConfig(c);
        setEditAlias(c.inbound_alias || '');
        setEditReplyTo(c.reply_to_email || '');
        setEditMailMode(c.mail_mode || 'simulation');
        setEditAutoSendCf(Boolean(c.auto_send_cf_without_email));
      }
      if (Array.isArray(cfgRes?.recentLogs)) {
        setRecentLogs(cfgRes.recentLogs);
      }

      if (inboxRes.error) {
        const msg = String(inboxRes.error.message || '').toLowerCase();
        if (inboxRes.error.code === '42P01' || inboxRes.error.code === 'PGRST205' || msg.includes('does not exist')) {
          setTableMissing(true);
        }
        setInboxRows([]);
      } else {
        setTableMissing(false);
        setInboxRows((inboxRes.data || []) as DteInboxRow[]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Realtime sobre dte_inbox para ver facturas entrantes al instante sin recargar
  useEffect(() => {
    if (!user || tableMissing) return;
    const channel = supabase
      .channel(`dte-inbox-rt-${config?.tenant_id || 'principal'}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'dte_inbox' },
        () => {
          void loadAll();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, config?.tenant_id, tableMissing, loadAll]);

  const filteredInbox = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inboxRows.filter((row) => {
      if (statusFilter !== 'TODOS' && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(row.proveedor_nombre || '').toLowerCase().includes(q) ||
        String(row.proveedor_nit || '').toLowerCase().includes(q) ||
        String(row.documento_numero || '').toLowerCase().includes(q) ||
        String(row.codigo_generacion || '').toLowerCase().includes(q) ||
        String(row.from_email || '').toLowerCase().includes(q)
      );
    });
  }, [inboxRows, statusFilter, searchQuery]);

  const counts = useMemo(() => {
    let pend = 0;
    let ing = 0;
    let desc = 0;
    inboxRows.forEach((r) => {
      if (r.status === 'PENDIENTE') pend++;
      else if (r.status === 'INGRESADO') ing++;
      else if (r.status === 'DESCARTADO') desc++;
    });
    return { pend, ing, desc, total: inboxRows.length };
  }, [inboxRows]);

  const handleCopyInboundEmail = () => {
    if (!config?.inbound_address) return;
    navigator.clipboard.writeText(config.inbound_address);
    setCopiedAlias(true);
    toast({
      title: 'Correo receptor copiado',
      description: `${config.inbound_address} listo para entregar a tus proveedores o crear regla de reenvío.`,
    });
    setTimeout(() => setCopiedAlias(false), 2000);
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/mail/config', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          inbound_alias: editAlias,
          reply_to_email: editReplyTo,
          mail_mode: editMailMode,
          auto_send_cf_without_email: editAutoSendCf,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data?.error || 'No se pudo guardar la configuración.');
      }
      setConfig(data.config);
      setEditAlias(data.config.inbound_alias);
      setEditMailMode(data.config.mail_mode);
      toast({
        title: 'Configuración de Correo Actualizada',
        description: `Alias receptor: ${data.config.inbound_address} · Modo: ${data.config.mail_mode.toUpperCase()}`,
      });
      setShowConfigPanel(false);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSimulateInboundDte = async () => {
    setSimulating(true);
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/mail/inbound', {
        method: 'POST',
        headers: { ...headers, 'x-nexway-simulate-inbound': '1' },
        body: JSON.stringify({ simulate: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data?.error || 'No se pudo simular la recepción del DTE.');
      }
      toast({
        title: 'DTE de prueba recibido en Bandeja',
        description: `${data.dte?.proveedor_nombre || 'Proveedor'} ($${Number(data.dte?.total || 0).toFixed(2)}) listo para ingresar en 1 clic.`,
      });
      await loadAll();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error en prueba inbound', description: e?.message });
    } finally {
      setSimulating(false);
    }
  };

  const handleManualDropFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const jsonFile = files.find((f) => f.name.toLowerCase().endsWith('.json'));
    const pdfFile = files.find((f) => f.name.toLowerCase().endsWith('.pdf'));

    if (!jsonFile) {
      toast({
        variant: 'destructive',
        title: 'Falta archivo .JSON',
        description: 'Selecciona al menos el archivo .json oficial de Hacienda (y opcionalmente el .pdf).',
      });
      return;
    }

    setUploadingFiles(true);
    try {
      const jsonText = await jsonFile.text();
      let pdfBase64: string | undefined;
      if (pdfFile) {
        const arrBuf = await pdfFile.arrayBuffer();
        const bytes = new Uint8Array(arrBuf);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        pdfBase64 = btoa(binary);
      }

      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/mail/inbound', {
        method: 'POST',
        headers: { ...headers, 'x-nexway-simulate-inbound': '1' },
        body: JSON.stringify({
          simulate: true,
          fromEmail: 'carga-directa@erp-nexway',
          subject: `Carga directa: ${jsonFile.name}`,
          jsonFilename: jsonFile.name,
          jsonText,
          pdfFilename: pdfFile?.name,
          pdfBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data?.error || 'El archivo .json no corresponde a un DTE válido de Hacienda.');
      }

      toast({
        title: data.duplicate ? 'DTE ya existía en Bandeja' : 'DTE cargado a la Bandeja',
        description: data.pdfStoredInCloud
          ? `${data.dte?.documento_numero} guardado con PDF original en nube.`
          : `${data.dte?.documento_numero} guardado (PDF disponible al vuelo · 0 MB en Storage).`,
      });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error cargando DTE', description: err?.message });
    } finally {
      setUploadingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleOpenOrDownloadPdf = async (row: DteInboxRow, download = false) => {
    setOpeningPdfId(row.id);
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch(
        `/api/mail/dte-pdf?id=${encodeURIComponent(row.id)}${download ? '&download=1' : ''}`,
        { headers }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || 'No se pudo obtener el PDF del DTE.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (download) {
        const a = document.createElement('a');
        a.href = url;
        a.download = row.pdf_filename || `${row.documento_numero}.pdf`;
        a.click();
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error al abrir PDF', description: e?.message });
    } finally {
      setOpeningPdfId(null);
    }
  };

  const handleImportToPurchase = async (row: DteInboxRow) => {
    if (!onImportDteToPurchase) return;

    // Marcar como INGRESADO en dte_inbox
    try {
      await supabase
        .from('dte_inbox')
        .update({ status: 'INGRESADO', processed_at: new Date().toISOString() })
        .eq('id', row.id);
    } catch {
      // ignore
    }

    // Pasar exactamente el contrato que PurchasesTab espera en `initialImportedDte`
    onImportDteToPurchase({
      id: row.id,
      inbox_id: row.id,
      filename: row.json_filename || `${row.documento_numero}.json`,
      documento_numero: row.documento_numero,
      codigo_generacion: row.codigo_generacion,
      tipo_dte: row.tipo_dte,
      fecha_emision: row.fecha_emision || new Date().toISOString().slice(0, 10),
      proveedor_nombre: row.proveedor_nombre,
      proveedor_nit: row.proveedor_nit || '',
      total: Number(row.total || 0),
      items_count: Number(row.items_count || 0),
      estado: 'PENDIENTE_PROCESAR',
      payload_json: row.payload_json,
      pdf_storage_path: row.pdf_storage_path || null,
      created_at: row.received_at,
    });
  };

  const handleUpdateStatus = async (row: DteInboxRow, nextStatus: 'PENDIENTE' | 'DESCARTADO') => {
    try {
      const { error } = await supabase
        .from('dte_inbox')
        .update({
          status: nextStatus,
          processed_at: nextStatus === 'DESCARTADO' ? new Date().toISOString() : null,
        })
        .eq('id', row.id);
      if (error) throw error;
      setInboxRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: nextStatus } : r)));
      toast({
        title: nextStatus === 'DESCARTADO' ? 'DTE descartado' : 'DTE restaurado a Pendiente',
      });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message });
    }
  };

  return (
    <div className="space-y-4 w-full">
      {/* AVISO AMIGABLE SI AÚN NO SE HA CORRIDO LA MIGRACIÓN SQL */}
      {tableMissing && (
        <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong>Migración SQL pendiente:</strong> Ejecuta el archivo{' '}
            <code className="font-mono font-bold">docs/unified_mail_dte_migration.sql</code> en el SQL Editor de
            Supabase para activar la Bandeja DTE y los logs de correo.
          </div>
          <Button size="sm" variant="outline" onClick={loadAll} className="h-8 text-xs font-bold rounded-xl">
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Reintentar
          </Button>
        </div>
      )}

      {/* TARJETA DE ONBOARDING EN 1 MINUTO + ESTADO DEL CORREO UNIFICADO */}
      <Card className="border-indigo-500/25 bg-gradient-to-br from-indigo-500/[0.06] via-card to-card rounded-2xl shadow-sm">
        <CardHeader className="p-4 md:p-5 pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-indigo-600/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-sm md:text-base font-black flex flex-wrap items-center gap-2">
                  Correo Unificado DTE (Salida + Bandeja de Compras)
                  {config?.mail_mode === 'live' && (config?.brevo_configured || config?.resend_configured) ? (
                    <Badge className="bg-emerald-600 text-white text-[10px] font-black">
                      ● {config.outbound_provider === 'brevo' ? 'BREVO LIVE' : 'RESEND LIVE'}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-black">
                      ● MODO SIMULACIÓN
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  Sin Gmail OAuth ni tokens que caduquen. Recibe los .JSON + .PDF de tus proveedores directo en este buzón único.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowConfigPanel((v) => !v)}
                className="h-8 rounded-xl text-xs font-bold gap-1.5"
              >
                <Settings2 className="h-3.5 w-3.5" /> Configurar Correo
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={loadAll}
                disabled={loading}
                className="h-8 rounded-xl text-xs font-bold gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Actualizar
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 md:p-5 pt-0 space-y-4">
          {/* Alias receptor único + Copiar + Guía rápida de 2 opciones */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            <div className="lg:col-span-6 p-3.5 rounded-xl bg-background border border-border/80 flex flex-col justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                Correo Receptor Único de Compras DTE (Tu Empresa)
              </span>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 rounded-lg bg-muted/60 border border-border font-mono text-xs md:text-sm font-black text-indigo-700 dark:text-indigo-300 truncate select-all">
                  {config?.inbound_address || 'compras.principal@inbound.nexway-erp.com'}
                </code>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleCopyInboundEmail}
                  className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5 shrink-0"
                >
                  {copiedAlias ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedAlias ? 'Copiado' : 'Copiar'}
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground pt-1">
                <span>
                  Cuota mensual:{' '}
                  <strong className="text-foreground">
                    {config?.emails_sent_count ?? 0} / {config?.mail_monthly_limit ?? 300}
                  </strong>{' '}
                  envíos
                </span>
                <span>·</span>
                <span>
                  PDF Proveedor:{' '}
                  {config?.cloud_storage_enabled ? (
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      Nube activa ({config.storage_used_mb.toFixed(1)}/{config.storage_limit_mb} MB)
                    </strong>
                  ) : (
                    <strong className="text-indigo-600 dark:text-indigo-400">Al vuelo desde JSON (0 MB)</strong>
                  )}
                </span>
              </div>
            </div>

            <div className="lg:col-span-6 p-3.5 rounded-xl bg-muted/30 border border-border/70 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
              <div className="space-y-1">
                <div className="font-black text-foreground flex items-center gap-1.5">
                  <span className="h-5 w-5 rounded-full bg-indigo-600 text-white text-[10px] inline-flex items-center justify-center font-black">1</span>
                  Opción Directa (Recomendada)
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  Entrega este correo a tus proveedores para que envíen aquí sus DTE (.json y .pdf). Entran directo sin spam.
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-black text-foreground flex items-center gap-1.5">
                  <span className="h-5 w-5 rounded-full bg-emerald-600 text-white text-[10px] inline-flex items-center justify-center font-black">2</span>
                  Reenvío desde tu Correo Actual
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  Crea una regla en tu Gmail/Outlook: <em>&quot;Si contiene adjunto .json → reenviar a este buzón&quot;</em>. ¡Listo en 1 minuto!
                </p>
              </div>
            </div>
          </div>

          {/* Panel colapsable de configuración */}
          {showConfigPanel && (
            <div className="p-4 rounded-xl bg-background border border-indigo-500/30 space-y-3 animate-in fade-in duration-150">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Alias de Recepción (prefijo)</Label>
                  <Input
                    value={editAlias}
                    onChange={(e) => setEditAlias(e.target.value)}
                    placeholder="compras.mi-empresa"
                    className="h-9 text-xs font-mono"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Dominio inbound: <code>@{config?.inbound_domain || 'inbound.nexway-erp.com'}</code>
                  </p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Correo Reply-To (donde responden tus clientes)</Label>
                  <Input
                    type="email"
                    value={editReplyTo}
                    onChange={(e) => setEditReplyTo(e.target.value)}
                    placeholder="facturacion@tuempresa.com"
                    className="h-9 text-xs"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Remitente técnico: <code>{config?.from_address || 'dte@nexway-erp.com'}</code>
                  </p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Modo de Despacho Saliente</Label>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={editMailMode === 'simulation' ? 'default' : 'outline'}
                      onClick={() => setEditMailMode('simulation')}
                      className="flex-1 h-9 text-xs font-bold rounded-xl"
                    >
                      Simulación
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={editMailMode === 'live' ? 'default' : 'outline'}
                      disabled={!(config?.brevo_configured || config?.resend_configured)}
                      onClick={() => setEditMailMode('live')}
                      className="flex-1 h-9 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40"
                      title={
                        config?.brevo_configured || config?.resend_configured
                          ? `Activar envío real vía ${config?.outbound_provider === 'brevo' ? 'Brevo' : 'Resend'}`
                          : 'Configura BREVO_API_KEY o RESEND_API_KEY en tu servidor para habilitar Modo Live'
                      }
                    >
                      Live ({config?.outbound_provider === 'brevo' ? 'Brevo' : 'Resend'})
                    </Button>
                  </div>
                  {!(config?.brevo_configured || config?.resend_configured) && (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400">
                      Agrega <code>BREVO_API_KEY</code> o <code>RESEND_API_KEY</code> en Firebase App Hosting para habilitar Live.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
                <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                  <Switch
                    checked={!editAutoSendCf}
                    onCheckedChange={(checked) => setEditAutoSendCf(!checked)}
                  />
                  <span>
                    <strong>Ahorro de cuota activo:</strong> Omitir envíos automáticos en ventas a Consumidor Final sin correo del cliente.
                  </span>
                </label>

                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveConfig}
                  disabled={savingConfig}
                  className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs"
                >
                  {savingConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />}
                  Guardar Configuración
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* SUB-PESTAÑAS: BANDEJA DTE ENTRANTE vs HISTORIAL DE ENVÍOS SALIENTES */}
      <Tabs defaultValue={context === 'gerencia' ? 'salientes' : 'bandeja'} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList className="bg-muted/60 border border-border rounded-xl p-1 h-9">
            <TabsTrigger value="bandeja" className="rounded-lg text-xs font-bold gap-1.5 px-3">
              <Inbox className="h-3.5 w-3.5" />
              Bandeja DTE Entrante
              {counts.pend > 0 && (
                <Badge className="h-4 px-1.5 text-[9px] bg-indigo-600 text-white">{counts.pend}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="salientes" className="rounded-lg text-xs font-bold gap-1.5 px-3">
              <Send className="h-3.5 w-3.5" />
              Auditoría de Envíos ({recentLogs.length})
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.pdf"
              multiple
              onChange={handleManualDropFiles}
              className="hidden"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingFiles}
              className="h-8 rounded-xl text-xs font-bold gap-1.5"
            >
              {uploadingFiles ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Cargar .JSON (+ .PDF)
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSimulateInboundDte}
              disabled={simulating}
              className="h-8 rounded-xl text-xs font-bold gap-1.5 border-indigo-400/50 text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20"
            >
              {simulating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Probar Recepción DTE
            </Button>
          </div>
        </div>

        {/* PESTAÑA 1: BANDEJA DTE ENTRANTE */}
        <TabsContent value="bandeja" className="space-y-3 m-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'PENDIENTE', label: `Pendientes (${counts.pend})` },
                  { id: 'INGRESADO', label: `Ingresados (${counts.ing})` },
                  { id: 'DESCARTADO', label: `Descartados (${counts.desc})` },
                  { id: 'TODOS', label: `Todos (${counts.total})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                    statusFilter === f.id
                      ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                      : 'bg-card text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
                placeholder="Buscar proveedor, NIT o número DTE..."
                className="pl-8 h-8 text-xs rounded-xl"
              />
            </div>
          </div>

          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground border rounded-2xl bg-card">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Cargando Bandeja DTE...
            </div>
          ) : filteredInbox.length === 0 ? (
            <div className="py-16 text-center space-y-2 border border-dashed rounded-2xl bg-card/50 px-4">
              <Inbox className="h-8 w-8 text-muted-foreground/50 mx-auto" />
              <p className="text-sm font-bold text-foreground">No hay facturas DTE en esta vista</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Cuando tus proveedores envíen facturas (.json + .pdf) a{' '}
                <strong className="font-mono text-foreground">{config?.inbound_address}</strong> aparecerán aquí
                automáticamente en tiempo real. También puedes usar <strong>Probar Recepción DTE</strong>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredInbox.map((row) => (
                <Card
                  key={row.id}
                  className="rounded-2xl border-border/80 bg-card hover:border-indigo-500/40 transition-all shadow-sm"
                >
                  <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-black ${
                            row.status === 'PENDIENTE'
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                              : row.status === 'INGRESADO'
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-400/40 bg-slate-500/10 text-muted-foreground'
                          }`}
                        >
                          {row.status}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px] font-bold">
                          {getDteTypeLabel(row.tipo_dte)}
                        </Badge>
                        {row.pdf_storage_path ? (
                          <Badge variant="outline" className="text-[10px] font-bold border-emerald-500/30 text-emerald-700 dark:text-emerald-300 gap-1">
                            <Cloud className="h-3 w-3" /> PDF Original en Nube
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] font-bold border-indigo-500/30 text-indigo-700 dark:text-indigo-300 gap-1">
                            <Zap className="h-3 w-3" /> PDF al vuelo · 0 MB
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <h4 className="text-sm font-black text-foreground truncate">{row.proveedor_nombre}</h4>
                        {row.proveedor_nit && (
                          <span className="text-[11px] font-mono text-muted-foreground">NIT: {row.proveedor_nit}</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="font-mono font-bold text-foreground">{row.documento_numero}</span>
                        <span>Fecha: <strong>{row.fecha_emision || 'N/D'}</strong></span>
                        <span>Ítems: <strong>{row.items_count}</strong></span>
                        {row.from_email && <span className="truncate max-w-[220px]">De: {row.from_email}</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:justify-end shrink-0">
                      <div className="text-right mr-2">
                        <div className="text-[10px] uppercase font-bold text-muted-foreground">Total DTE</div>
                        <div className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                          ${Number(row.total || 0).toFixed(2)}
                        </div>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={openingPdfId === row.id}
                        onClick={() => handleOpenOrDownloadPdf(row, false)}
                        className="h-9 rounded-xl text-xs font-bold gap-1.5"
                        title={
                          row.pdf_storage_path
                            ? 'Abrir PDF original del proveedor guardado en nube'
                            : 'Generar y abrir PDF visual al vuelo desde JSON (0 MB en Storage)'
                        }
                      >
                        {openingPdfId === row.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Printer className="h-3.5 w-3.5" />
                        )}
                        Ver / Imprimir PDF
                      </Button>

                      {onImportDteToPurchase && row.status !== 'DESCARTADO' && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleImportToPurchase(row)}
                          className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5 shadow-sm"
                        >
                          <FileCode className="h-3.5 w-3.5" />
                          {row.status === 'INGRESADO' ? 'Reabrir en Compra' : 'Ingresar a Compra (1 clic)'}
                        </Button>
                      )}

                      {row.status === 'PENDIENTE' ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => handleUpdateStatus(row, 'DESCARTADO')}
                          title="Descartar de la bandeja"
                          className="h-9 w-9 rounded-xl text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : row.status === 'DESCARTADO' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleUpdateStatus(row, 'PENDIENTE')}
                          className="h-9 rounded-xl text-xs font-bold"
                        >
                          Restaurar
                        </Button>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* PESTAÑA 2: AUDITORÍA DE ENVÍOS SALIENTES */}
        <TabsContent value="salientes" className="m-0">
          <Card className="rounded-2xl border-border/80 bg-card overflow-hidden">
            <CardHeader className="p-4 border-b border-border/60">
              <CardTitle className="text-sm font-black">Historial de Envíos Salientes (mail_logs)</CardTitle>
              <CardDescription className="text-xs">
                Registro auditable de DTEs, Cotizaciones y Estados de Cuenta despachados desde el ERP.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              {recentLogs.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  Aún no hay envíos registrados en <code>mail_logs</code>.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-muted/40 border-b text-[10px] uppercase text-muted-foreground">
                      <th className="py-2.5 px-4 text-left">Fecha</th>
                      <th className="py-2.5 px-4 text-left">Documento</th>
                      <th className="py-2.5 px-4 text-left">Destinatario</th>
                      <th className="py-2.5 px-4 text-left">Adjuntos</th>
                      <th className="py-2.5 px-4 text-center">Modo</th>
                      <th className="py-2.5 px-4 text-right">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {recentLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-muted/20">
                        <td className="py-2.5 px-4 whitespace-nowrap text-muted-foreground">
                          {new Date(log.created_at).toLocaleString('es-SV')}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-mono font-bold text-foreground">{log.doc_ref || log.doc_category}</div>
                          <div className="text-[10px] text-muted-foreground truncate max-w-[240px]">{log.subject}</div>
                        </td>
                        <td className="py-2.5 px-4 font-medium">{log.to_email}</td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-1">
                            {log.has_pdf && <Badge variant="outline" className="text-[9px]">PDF</Badge>}
                            {log.has_json && <Badge variant="outline" className="text-[9px]">JSON</Badge>}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-center">
                          <Badge variant="secondary" className="text-[9px] uppercase">
                            {log.mode}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <Badge
                            variant="outline"
                            className={`text-[9px] font-black ${
                              log.status === 'SENT'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : log.status === 'SIMULATED'
                                ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                                : log.status === 'SKIPPED'
                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {log.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
