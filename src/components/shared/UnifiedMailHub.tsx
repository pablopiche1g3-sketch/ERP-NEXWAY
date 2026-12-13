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
import type { MailAreaChannel, MailDocCategory, MailMode, TenantMailConfig } from '@/lib/mail/mail-service';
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
  const [editChannels, setEditChannels] = useState<MailAreaChannel[]>([]);

  // Vista estilo Gmail / Outlook (3 paneles)
  const [activeFolder, setActiveFolder] = useState<'inbox_pend' | 'inbox_ing' | 'inbox_desc' | 'inbox_all' | 'sent' | 'failed'>(
    context === 'gerencia' ? 'sent' : 'inbox_pend'
  );
  const [selectedInboxId, setSelectedInboxId] = useState<string | null>(null);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);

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
        setEditChannels(Array.isArray(c.channels) ? c.channels : []);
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
          channels: editChannels,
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

              {/* CANALES MULTI-CORREO POR ÁREA / DEPARTAMENTO (CON COPIA OCULTA BCC A SU GMAIL/OUTLOOK) */}
              <div className="pt-3 border-t border-border/60 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-foreground">
                      Canales Multi-Correo por Área / Departamento
                    </div>
                    <p className="text-[10.5px] text-muted-foreground">
                      Asigna un correo distinto para Facturación, Compras, Cobros o Cotizaciones. Activa <strong>Copia Oculta (BCC)</strong> para recibir respaldo automático en tu Gmail/Outlook.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { cat: 'DTE_VENTA' as MailDocCategory, label: 'Facturación DTE' },
                        { cat: 'COMPRA_DTE' as MailDocCategory, label: 'Compras / OC' },
                        { cat: 'ESTADO_CUENTA' as MailDocCategory, label: 'Cobros / CXC' },
                        { cat: 'COTIZACION' as MailDocCategory, label: 'Cotizaciones' },
                      ]
                    ).map((preset) => {
                      const exists = editChannels.some((c) => c.doc_category === preset.cat);
                      return (
                        <Button
                          key={preset.cat}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={exists}
                          onClick={() =>
                            setEditChannels((prev) => [
                              ...prev,
                              {
                                id: `ch-${preset.cat}-${Date.now()}`,
                                doc_category: preset.cat,
                                label: preset.label,
                                display_name: `${preset.label} · ${config?.company_name || 'ERP NEXWAY'}`,
                                reply_to_email: '',
                                bcc_to_channel_email: true,
                                extra_bcc: '',
                                active: true,
                              },
                            ])
                          }
                          className="h-7 px-2.5 text-[10px] font-bold rounded-lg"
                        >
                          + {preset.label}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                {editChannels.length > 0 && (
                  <div className="space-y-2">
                    {editChannels.map((ch) => (
                      <div
                        key={ch.id}
                        className="p-2.5 rounded-xl bg-muted/30 border border-border grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                      >
                        <div className="md:col-span-2">
                          <Badge variant="secondary" className="text-[9.5px] font-black">
                            {ch.label}
                          </Badge>
                        </div>
                        <div className="md:col-span-3">
                          <Input
                            value={ch.display_name}
                            onChange={(e) =>
                              setEditChannels((prev) =>
                                prev.map((x) => (x.id === ch.id ? { ...x, display_name: e.target.value } : x))
                              )
                            }
                            placeholder="Nombre visible..."
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <Input
                            type="email"
                            value={ch.reply_to_email}
                            onChange={(e) =>
                              setEditChannels((prev) =>
                                prev.map((x) => (x.id === ch.id ? { ...x, reply_to_email: e.target.value } : x))
                              )
                            }
                            placeholder="correo.area@gmail.com"
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="md:col-span-3 flex items-center gap-2">
                          <label className="flex items-center gap-1.5 text-[10.5px] font-semibold cursor-pointer">
                            <Switch
                              checked={ch.bcc_to_channel_email}
                              onCheckedChange={(val) =>
                                setEditChannels((prev) =>
                                  prev.map((x) =>
                                    x.id === ch.id ? { ...x, bcc_to_channel_email: val } : x
                                  )
                                )
                              }
                            />
                            <span>Copia BCC a este correo</span>
                          </label>
                        </div>
                        <div className="md:col-span-1 text-right">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => setEditChannels((prev) => prev.filter((x) => x.id !== ch.id))}
                            className="h-7 w-7 text-rose-500 hover:bg-rose-500/10"
                            title="Eliminar canal"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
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

      {/* INTERFAZ ESTILO GMAIL / OUTLOOK (3 PANELES CON ESTÉTICA NEXWAY) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.pdf"
        multiple
        onChange={handleManualDropFiles}
        className="hidden"
      />

      {(() => {
        const isOutboxFolder = activeFolder === 'sent' || activeFolder === 'failed';
        const q = searchQuery.trim().toLowerCase();

        const visibleInboxList = inboxRows.filter((row) => {
          if (activeFolder === 'inbox_pend' && row.status !== 'PENDIENTE') return false;
          if (activeFolder === 'inbox_ing' && row.status !== 'INGRESADO') return false;
          if (activeFolder === 'inbox_desc' && row.status !== 'DESCARTADO') return false;
          if (!q) return true;
          return (
            String(row.proveedor_nombre || '').toLowerCase().includes(q) ||
            String(row.documento_numero || '').toLowerCase().includes(q) ||
            String(row.from_email || '').toLowerCase().includes(q) ||
            String(row.proveedor_nit || '').toLowerCase().includes(q)
          );
        });

        const visibleLogsList = recentLogs.filter((log) => {
          if (activeFolder === 'failed' && log.status !== 'FAILED') return false;
          if (!q) return true;
          return (
            String(log.to_email || '').toLowerCase().includes(q) ||
            String(log.subject || '').toLowerCase().includes(q) ||
            String(log.doc_ref || '').toLowerCase().includes(q)
          );
        });

        const failedCount = recentLogs.filter((l) => l.status === 'FAILED').length;
        const activeInboxItem =
          visibleInboxList.find((r) => r.id === selectedInboxId) || visibleInboxList[0] || null;
        const activeLogItem =
          visibleLogsList.find((l) => l.id === selectedLogId) || visibleLogsList[0] || null;

        return (
          <Card className="rounded-2xl border-border/80 bg-card shadow-sm overflow-hidden">
            {/* Barra superior estilo Gmail/Outlook */}
            <div className="px-4 py-2.5 border-b border-border bg-muted/30 flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-lg">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar en el correo por remitente, destinatario, asunto o DTE..."
                  className="pl-9 h-9 text-xs rounded-full bg-background border-border"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingFiles}
                  className="h-8 rounded-xl text-xs font-bold gap-1.5"
                >
                  {uploadingFiles ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  Cargar .JSON/.PDF
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleSimulateInboundDte}
                  disabled={simulating}
                  className="h-8 rounded-xl text-xs font-bold gap-1.5 border-indigo-400/50 text-indigo-700 dark:text-indigo-300 bg-indigo-500/10"
                >
                  {simulating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Probar Recepción
                </Button>
              </div>
            </div>

            {/* 3 Paneles: Carpetas (Izq) | Lista de Mensajes (Centro) | Panel de Lectura (Der) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
              {/* PANEL 1: CARPETAS */}
              <div className="lg:col-span-2 border-b lg:border-b-0 lg:border-r border-border p-2.5 bg-muted/15 space-y-1">
                <div className="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  Carpetas
                </div>
                {[
                  { id: 'inbox_pend', label: 'Recibidos DTE', count: counts.pend, icon: Inbox },
                  { id: 'inbox_ing', label: 'Ingresados', count: counts.ing, icon: Check },
                  { id: 'inbox_all', label: 'Todos Entrantes', count: counts.total, icon: Mail },
                  { id: 'sent', label: 'Enviados', count: recentLogs.length, icon: Send },
                  { id: 'failed', label: 'Con Error', count: failedCount, icon: Trash2 },
                  { id: 'inbox_desc', label: 'Descartados', count: counts.desc, icon: Trash2 },
                ].map((folder) => {
                  const Icon = folder.icon;
                  const active = activeFolder === folder.id;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => setActiveFolder(folder.id as any)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                        active
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-foreground/80 hover:bg-muted'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{folder.label}</span>
                      </span>
                      {folder.count > 0 && (
                        <span
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${
                            active
                              ? 'bg-white/20 text-white'
                              : folder.id === 'failed'
                              ? 'bg-rose-500/15 text-rose-600'
                              : 'bg-muted-foreground/15 text-muted-foreground'
                          }`}
                        >
                          {folder.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* PANEL 2: LISTA DE CORREOS COMPACTA */}
              <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-border max-h-[600px] overflow-y-auto divide-y divide-border/60">
                {loading ? (
                  <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Cargando correos...
                  </div>
                ) : !isOutboxFolder ? (
                  visibleInboxList.length === 0 ? (
                    <div className="py-16 px-4 text-center text-xs text-muted-foreground">
                      <Inbox className="h-7 w-7 mx-auto mb-2 opacity-40" />
                      No hay mensajes DTE en esta carpeta.
                    </div>
                  ) : (
                    visibleInboxList.map((row) => {
                      const isSel = activeInboxItem?.id === row.id;
                      return (
                        <button
                          key={row.id}
                          type="button"
                          onClick={() => setSelectedInboxId(row.id)}
                          className={`w-full text-left p-3 transition-colors border-l-2 ${
                            isSel
                              ? 'bg-indigo-500/10 border-l-indigo-600'
                              : 'hover:bg-muted/40 border-l-transparent'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-foreground truncate">
                              {row.proveedor_nombre || 'Proveedor DTE'}
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                              {row.fecha_emision || ''}
                            </span>
                          </div>
                          <div className="text-[11px] font-semibold text-foreground/80 truncate mt-0.5">
                            {getDteTypeLabel(row.tipo_dte)} · {row.documento_numero}
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-1.5">
                            <span className="text-[10px] text-muted-foreground truncate">
                              {row.from_email || `${row.items_count} ítems`}
                            </span>
                            <span className="text-xs font-mono font-black text-emerald-600 dark:text-emerald-400 shrink-0">
                              ${Number(row.total || 0).toFixed(2)}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )
                ) : visibleLogsList.length === 0 ? (
                  <div className="py-16 px-4 text-center text-xs text-muted-foreground">
                    <Send className="h-7 w-7 mx-auto mb-2 opacity-40" />
                    No hay envíos registrados en esta carpeta.
                  </div>
                ) : (
                  visibleLogsList.map((log) => {
                    const isSel = activeLogItem?.id === log.id;
                    return (
                      <button
                        key={log.id}
                        type="button"
                        onClick={() => setSelectedLogId(log.id)}
                        className={`w-full text-left p-3 transition-colors border-l-2 ${
                          isSel
                            ? 'bg-indigo-500/10 border-l-indigo-600'
                            : 'hover:bg-muted/40 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-foreground truncate">
                            Para: {log.to_email}
                          </span>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {new Date(log.created_at).toLocaleDateString('es-SV')}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-foreground/80 truncate mt-0.5">
                          {log.subject || log.doc_ref || log.doc_category}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <div className="flex items-center gap-1">
                            {log.has_pdf && <Badge variant="outline" className="text-[9px] h-4 px-1">PDF</Badge>}
                            {log.has_json && <Badge variant="outline" className="text-[9px] h-4 px-1">JSON</Badge>}
                          </div>
                          <Badge
                            variant="outline"
                            className={`text-[9px] h-4 px-1.5 font-black ${
                              log.status === 'SENT'
                                ? 'border-emerald-500/40 text-emerald-600'
                                : log.status === 'FAILED'
                                ? 'border-rose-500/40 text-rose-600'
                                : 'border-indigo-500/40 text-indigo-600'
                            }`}
                          >
                            {log.status}
                          </Badge>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* PANEL 3: VISTA DE LECTURA ESTILO GMAIL / OUTLOOK */}
              <div className="lg:col-span-6 p-5 bg-background/40 flex flex-col justify-between">
                {!isOutboxFolder ? (
                  activeInboxItem ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="secondary" className="text-[10px] font-bold">
                              {getDteTypeLabel(activeInboxItem.tipo_dte)}
                            </Badge>
                            <Badge variant="outline" className="text-[10px] font-black">
                              {activeInboxItem.status}
                            </Badge>
                            {activeInboxItem.pdf_storage_path ? (
                              <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-600 gap-1">
                                <Cloud className="h-3 w-3" /> PDF en Nube
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] border-indigo-500/30 text-indigo-600 gap-1">
                                <Zap className="h-3 w-3" /> PDF al vuelo
                              </Badge>
                            )}
                          </div>
                          <h3 className="text-base font-black text-foreground">
                            {activeInboxItem.proveedor_nombre}
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            De: <strong className="text-foreground">{activeInboxItem.from_email || 'Correo DTE'}</strong> · NIT:{' '}
                            <span className="font-mono">{activeInboxItem.proveedor_nit || '—'}</span>
                          </p>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] uppercase font-bold text-muted-foreground">Total Documento</div>
                          <div className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                            ${Number(activeInboxItem.total || 0).toFixed(2)}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-card border border-border">
                          <div className="text-[10px] uppercase font-bold text-muted-foreground">Número DTE</div>
                          <div className="font-mono font-bold mt-0.5 break-all">{activeInboxItem.documento_numero}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-card border border-border">
                          <div className="text-[10px] uppercase font-bold text-muted-foreground">Fecha Emisión</div>
                          <div className="font-bold mt-0.5">{activeInboxItem.fecha_emision || 'N/D'}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-card border border-border">
                          <div className="text-[10px] uppercase font-bold text-muted-foreground">Ítems en JSON</div>
                          <div className="font-bold mt-0.5">{activeInboxItem.items_count} líneas</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={openingPdfId === activeInboxItem.id}
                          onClick={() => handleOpenOrDownloadPdf(activeInboxItem, false)}
                          className="h-9 rounded-xl text-xs font-bold gap-1.5"
                        >
                          {openingPdfId === activeInboxItem.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Printer className="h-3.5 w-3.5" />
                          )}
                          Ver / Imprimir PDF
                        </Button>
                        {onImportDteToPurchase && activeInboxItem.status !== 'DESCARTADO' && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleImportToPurchase(activeInboxItem)}
                            className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
                          >
                            <FileCode className="h-3.5 w-3.5" />
                            {activeInboxItem.status === 'INGRESADO' ? 'Reabrir en Compra' : 'Ingresar a Compra (1 clic)'}
                          </Button>
                        )}
                        {activeInboxItem.status === 'PENDIENTE' ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleUpdateStatus(activeInboxItem, 'DESCARTADO')}
                            className="h-9 rounded-xl text-xs text-rose-600 hover:bg-rose-500/10 gap-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Descartar
                          </Button>
                        ) : activeInboxItem.status === 'DESCARTADO' ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleUpdateStatus(activeInboxItem, 'PENDIENTE')}
                            className="h-9 rounded-xl text-xs font-bold"
                          >
                            Restaurar a Pendientes
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div className="m-auto text-center text-xs text-muted-foreground py-16">
                      <Mail className="h-10 w-10 mx-auto mb-2 opacity-25" />
                      Selecciona un correo de la lista para ver su contenido y adjuntos.
                    </div>
                  )
                ) : activeLogItem ? (
                  <div className="space-y-4">
                    <div className="border-b border-border pb-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-black ${
                            activeLogItem.status === 'SENT'
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700'
                              : activeLogItem.status === 'FAILED'
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700'
                              : 'border-indigo-500/40 bg-indigo-500/10 text-indigo-700'
                          }`}
                        >
                          {activeLogItem.status} · {activeLogItem.mode.toUpperCase()}
                        </Badge>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {new Date(activeLogItem.created_at).toLocaleString('es-SV')}
                        </span>
                      </div>
                      <h3 className="text-base font-black text-foreground">
                        {activeLogItem.subject || activeLogItem.doc_ref || activeLogItem.doc_category}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Destinatario: <strong className="text-foreground">{activeLogItem.to_email}</strong>
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-card border border-border">
                        <div className="text-[10px] uppercase font-bold text-muted-foreground">Referencia Documento</div>
                        <div className="font-mono font-bold mt-0.5">{activeLogItem.doc_ref || '—'}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-card border border-border">
                        <div className="text-[10px] uppercase font-bold text-muted-foreground">Adjuntos Enviados</div>
                        <div className="flex items-center gap-1.5 mt-1">
                          {activeLogItem.has_pdf && <Badge variant="secondary" className="text-[10px]">PDF</Badge>}
                          {activeLogItem.has_json && <Badge variant="secondary" className="text-[10px]">JSON (.zip)</Badge>}
                          {!activeLogItem.has_pdf && !activeLogItem.has_json && <span className="text-muted-foreground">Solo cuerpo HTML</span>}
                        </div>
                      </div>
                    </div>

                    {activeLogItem.error_message && (
                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                        <strong>Detalle del error:</strong> {activeLogItem.error_message}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="m-auto text-center text-xs text-muted-foreground py-16">
                    <Send className="h-10 w-10 mx-auto mb-2 opacity-25" />
                    Selecciona un correo enviado para ver su auditoría y adjuntos.
                  </div>
                )}
              </div>
            </div>
          </Card>
        );
      })()}
    </div>
  );
}
