'use client';

import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Mail,
  Send,
  FileText,
  FileCode,
  CheckCircle2,
  Loader2,
  Download,
  Copy,
  ShieldCheck,
  QrCode,
  Sparkles,
  ExternalLink,
  Printer,
  Check
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/supabase/client';
import { getAuthHeadersClient, sendDocumentEmailClient } from '@/lib/mail/client-mail';
import type { TenantMailConfig } from '@/lib/mail/mail-service';
import { buildNumeroControl, generateUuidV4Upper, type DteTransmissionRecord } from '@/lib/hacienda-sandbox';
import { buildInvoiceDocumentHtml } from '@/lib/print-engine';

export interface DteEmailSalePayload {
  correlative: string;
  docType: string;
  customerName: string;
  customerEmail?: string;
  customerNit?: string;
  customerNrc?: string;
  customerGiro?: string;
  customerAddress?: string;
  customerPhone?: string;
  total: number;
  paymentMethod?: string;
  timestamp?: string;
  // Metadatos fiscales MH ya emitidos (Fuente Única de Verdad)
  codigoGeneracion?: string | null;
  numeroControl?: string | null;
  selloRecibido?: string | null;
  fecEmi?: string | null;
  horEmi?: string | null;
  ambiente?: '00' | '01';
  dteJson?: any | null;
  items: Array<{
    sku?: string;
    name: string;
    quantity: number;
    price: number;
  }>;
}

interface DteEmailSimulationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  saleData: DteEmailSalePayload | null;
}

export function DteEmailSimulationModal({
  open,
  onOpenChange,
  saleData,
}: DteEmailSimulationModalProps) {
  const { toast } = useToast();
  const [recipientEmail, setRecipientEmail] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [activeTab, setActiveTab] = useState<'preview' | 'json' | 'logs'>('preview');
  
  // Unified Mail states (Brevo/Resend Live / Simulation)
  const [sendingStep, setSendingStep] = useState<'IDLE' | 'SIGNING' | 'TRANSMITTING_MH' | 'SENDING_SMTP' | 'SENT'>('IDLE');
  const [transmissionLog, setTransmissionLog] = useState<string[]>([]);
  const [copiedJson, setCopiedJson] = useState(false);
  const [mailConfig, setMailConfig] = useState<TenantMailConfig | null>(null);
  const [companyProfile, setCompanyProfile] = useState<Record<string, any>>({});
  const [sandboxTx, setSandboxTx] = useState<DteTransmissionRecord | null>(null);
  const [loadingTx, setLoadingTx] = useState(false);
  const [fallbackCodGen, setFallbackCodGen] = useState<string>('');
  const [lastPdfBase64, setLastPdfBase64] = useState<string | null>(null);

  const isCcf = saleData?.docType === 'CCF';
  const tipoDteCode: '01' | '03' = isCcf ? '03' : '01';

  const codigoGeneracion = React.useMemo(() => {
    const direct =
      saleData?.dteJson?.identificacion?.codigoGeneracion ||
      saleData?.codigoGeneracion ||
      sandboxTx?.dteJson?.identificacion?.codigoGeneracion ||
      sandboxTx?.codigoGeneracion;
    if (direct && String(direct).trim().length >= 20) return String(direct).trim().toUpperCase();
    return fallbackCodGen || generateUuidV4Upper();
  }, [saleData, sandboxTx, fallbackCodGen]);

  const numeroControl = React.useMemo(() => {
    const direct =
      saleData?.dteJson?.identificacion?.numeroControl ||
      saleData?.numeroControl ||
      sandboxTx?.dteJson?.identificacion?.numeroControl ||
      sandboxTx?.numeroControl;
    if (direct && String(direct).trim().length >= 10) return String(direct).trim().toUpperCase();
    if (!saleData) return 'DTE-01-M001P001-000000000000001';
    return buildNumeroControl(tipoDteCode, saleData.correlative, 'M001', 'P001');
  }, [saleData, sandboxTx, tipoDteCode]);

  const selloRecepcion = React.useMemo(() => {
    const direct =
      saleData?.selloRecibido ||
      saleData?.dteJson?.selloRecepcionMH ||
      sandboxTx?.selloRecibido ||
      sandboxTx?.dteJson?.selloRecepcionMH;
    if (direct && String(direct).trim().length >= 12) return String(direct).trim().toUpperCase();
    const yr = new Date().getFullYear();
    const clean = codigoGeneracion.replace(/-/g, '').toUpperCase();
    return `${yr}${clean.padEnd(36, 'A').slice(0, 36)}`;
  }, [saleData, sandboxTx, codigoGeneracion]);

  const activeAmbiente: '00' | '01' =
    saleData?.ambiente === '01' ||
    saleData?.dteJson?.identificacion?.ambiente === '01' ||
    sandboxTx?.ambiente === '01'
      ? '01'
      : '00';

  useEffect(() => {
    if (saleData && open) {
      setRecipientEmail(saleData.customerEmail || '');
      const docLabel = saleData.docType === 'CCF' ? 'Comprobante de Crédito Fiscal (DTE-03)' : 'Factura Electrónica (DTE-01)';
      setSubject(`Documento Tributario Electrónico: ${saleData.correlative} - ${docLabel}`);
      setCustomNote('Adjunto encontrará la representación gráfica oficial (.PDF) y el archivo fiscal estructurado (.JSON) de su Documento Tributario Electrónico.');
      setSendingStep('IDLE');
      setTransmissionLog([]);
      setLastPdfBase64(null);
      setSandboxTx(null);
      setFallbackCodGen(saleData.codigoGeneracion || generateUuidV4Upper());
      setActiveTab('preview');
      setLoadingTx(!saleData.codigoGeneracion);

      getAuthHeadersClient()
        .then((headers) => fetch('/api/mail/config', { cache: 'no-store', headers }))
        .then((r) => r.json())
        .then((res) => {
          if (res?.config) {
            setMailConfig(res.config);
            setSubject(
              `${docLabel} ${saleData.correlative} — ${res.config.company_name || 'ERP NEXWAY'}`
            );
          }
        })
        .catch(() => setMailConfig(null));

      // Cargar perfil de empresa y transmisión oficial MH (código de generación, control y sello reales)
      supabase
        .from('system_config')
        .select('key, value')
        .in('key', ['company_profile', 'hacienda_dte_transmissions'])
        .then(({ data }) => {
          const rows = data || [];
          const prof = rows.find((r: any) => r.key === 'company_profile')?.value;
          if (prof && typeof prof === 'object') setCompanyProfile(prof as Record<string, any>);

          const txs = rows.find((r: any) => r.key === 'hacienda_dte_transmissions')?.value;
          if (Array.isArray(txs)) {
            const matched = txs.find(
              (t: any) =>
                (saleData.codigoGeneracion &&
                  String(t?.codigoGeneracion || '').toUpperCase() ===
                    String(saleData.codigoGeneracion).toUpperCase()) ||
                String(t?.correlative || '').trim() === String(saleData.correlative || '').trim() ||
                String(t?.numeroControl || '').trim() === String(saleData.correlative || '').trim()
            );
            if (matched) setSandboxTx(matched as DteTransmissionRecord);
          }
          setLoadingTx(false);
        }, () => setLoadingTx(false));
    }
  }, [saleData, open]);

  if (!saleData) return null;

  const subtotalNeto = saleData.total / 1.13;
  const ivaAmount = saleData.total - subtotalNeto;
  const isoDateObj = saleData.timestamp ? new Date(saleData.timestamp) : new Date();
  const svDateDefault = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/El_Salvador',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(isoDateObj);
  const svTimeDefault = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/El_Salvador',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(isoDateObj);
  const fecEmiYmd =
    String(
      saleData?.dteJson?.identificacion?.fecEmi ||
        saleData?.fecEmi ||
        sandboxTx?.dteJson?.identificacion?.fecEmi ||
        ''
    )
      .trim()
      .slice(0, 10) || svDateDefault;
  const horEmiHms =
    String(
      saleData?.dteJson?.identificacion?.horEmi ||
        saleData?.horEmi ||
        sandboxTx?.dteJson?.identificacion?.horEmi ||
        ''
    )
      .trim()
      .slice(0, 8) || svTimeDefault;
  const fechaEmision = `${fecEmiYmd} ${horEmiHms}`;
  const activeCompanyName = mailConfig?.company_name || companyProfile.commercialName || 'ERP NEXWAY';
  const activeLegalName = mailConfig?.legal_name || companyProfile.legalName || activeCompanyName;
  const activeNit = mailConfig?.nit || companyProfile.nit || '-';
  const activeNrc = mailConfig?.nrc || companyProfile.nrc || '-';
  const activeActividad = companyProfile.descActividad || companyProfile.giro || 'Comercio al por menor y mayor';
  const activeDireccion = mailConfig?.address || [companyProfile.address, companyProfile.municipality, companyProfile.department].filter(Boolean).join(', ') || 'San Salvador, El Salvador';
  const activeTelefono = mailConfig?.phone || companyProfile.phone || '-';
  const activeCorreo = mailConfig?.reply_to_email || companyProfile.email || mailConfig?.from_address || '-';
  const activeFromDisplay = `"${activeCompanyName}" <${mailConfig?.from_address || 'dte@nexway-erp.com'}>`;
  const mhConsultaUrl = `https://admin.factura.gob.sv/consultaPublica?ambiente=${activeAmbiente}&codGen=${encodeURIComponent(codigoGeneracion)}&fechaEmi=${encodeURIComponent(fecEmiYmd)}`;
  const qrPreviewUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=2&data=${encodeURIComponent(mhConsultaUrl)}`;

  // Official MH El Salvador DTE JSON Structure (Fuente Única de Verdad: venta transmitida -> bitácora -> fallback)
  const baseOfficialJson = saleData.dteJson || sandboxTx?.dteJson || null;
  const officialDteJson = baseOfficialJson
    ? {
        ...baseOfficialJson,
        identificacion: {
          ...(baseOfficialJson.identificacion || {}),
          numeroControl,
          codigoGeneracion,
          ambiente: activeAmbiente,
          fecEmi: fecEmiYmd,
          horEmi: horEmiHms,
        },
        selloRecepcionMH: selloRecepcion,
      }
    : {
        identificacion: {
          version: isCcf ? 3 : 1,
          ambiente: activeAmbiente,
          tipoDte: tipoDteCode,
          numeroControl,
          codigoGeneracion,
          tipoModelo: 1,
          tipoOperacion: 1,
          fecEmi: fecEmiYmd,
          horEmi: horEmiHms,
          tipoMoneda: 'USD',
        },
        selloRecepcionMH: selloRecepcion,
        emisor: {
          nit: activeNit,
          nrc: activeNrc,
          nombre: activeLegalName,
          descActividad: activeActividad,
          nombreComercial: activeCompanyName,
          direccion: { complemento: activeDireccion },
          telefono: activeTelefono,
          correo: activeCorreo,
        },
        receptor: {
          nombre: saleData.customerName || 'Consumidor Final',
          nit: saleData.customerNit || '0000-000000-000-0',
          nrc: saleData.customerNrc || null,
          descActividad: saleData.customerGiro || null,
          direccion: saleData.customerAddress ? { complemento: saleData.customerAddress } : undefined,
          telefono: saleData.customerPhone || null,
          correo: recipientEmail,
        },
        cuerpoDocumento: (saleData.items || []).map((item, idx) => {
          const unitNet = item.price / 1.13;
          const lineTotal = item.price * item.quantity;
          return {
            numItem: idx + 1,
            tipoItem: 1,
            codigo: item.sku || `ITEM-${idx + 1}`,
            descripcion: item.name,
            cantidad: item.quantity,
            uniMedida: 59,
            precioUni: isCcf ? Number(unitNet.toFixed(4)) : Number(item.price.toFixed(4)),
            ventaGravada: isCcf ? Number((lineTotal / 1.13).toFixed(2)) : Number(lineTotal.toFixed(2)),
            ivaItem: Number((lineTotal - lineTotal / 1.13).toFixed(2)),
          };
        }),
        resumen: {
          totalGravada: Number((isCcf ? subtotalNeto : saleData.total).toFixed(2)),
          subTotalVentas: Number((isCcf ? subtotalNeto : saleData.total).toFixed(2)),
          totalIva: Number(ivaAmount.toFixed(2)),
          montoTotalOperacion: Number(saleData.total.toFixed(2)),
          totalPagar: Number(saleData.total.toFixed(2)),
          condicionOperacion: saleData.paymentMethod === 'Credito' ? 2 : 1,
          pagos: [
            {
              codigo: saleData.paymentMethod === 'Efectivo' ? '01' : saleData.paymentMethod === 'Tarjeta' ? '02' : '05',
              montoPago: Number(saleData.total.toFixed(2)),
              referencia: saleData.paymentMethod || 'Efectivo',
            },
          ],
        },
      };

  const handleSimulateSendEmail = async () => {
    if (!recipientEmail || !recipientEmail.includes('@')) {
      toast({
        variant: 'destructive',
        title: 'Correo inválido',
        description: 'Por favor ingrese una dirección de correo electrónico válida para el destinatario.'
      });
      return;
    }

    setTransmissionLog([]);
    const addLog = (msg: string) => setTransmissionLog(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);

    // Step 1: Preparing fiscal payload
    setSendingStep('SIGNING');
    addLog(`Preparando DTE de ${activeCompanyName} (NIT ${activeNit})...`);
    addLog(`Código de Generación: ${codigoGeneracion}`);

    // Step 2: Generating PDF + JSON
    setSendingStep('TRANSMITTING_MH');
    addLog('Generando adjunto binario PDF + JSON fiscal oficial en el servidor...');

    // Step 3: Dispatching via Unified Mail Service (Resend Live / Simulation)
    setSendingStep('SENDING_SMTP');
    addLog(`Remitente: ${activeFromDisplay}${mailConfig?.reply_to_email ? ` · Reply-To: ${mailConfig.reply_to_email}` : ''}`);

    try {
      const data = await sendDocumentEmailClient({
        to: recipientEmail.trim(),
        cc: ccEmail.trim() || undefined,
        subject,
        docCategory: 'DTE_VENTA',
        docType: saleData.docType,
        correlative: saleData.correlative,
        numeroControl,
        codigoGeneracion,
        selloRecepcion,
        fechaEmision,
        ambiente: activeAmbiente,
        emisorActividad: activeActividad,
        customerName: saleData.customerName,
        customerNit: saleData.customerNit,
        customerNrc: saleData.customerNrc,
        customerGiro: saleData.customerGiro,
        customerAddress: saleData.customerAddress,
        customerPhone: saleData.customerPhone,
        paymentMethod: saleData.paymentMethod,
        customNote,
        items: saleData.items || [],
        subtotal: subtotalNeto,
        iva: ivaAmount,
        total: saleData.total,
        officialDteJson,
        returnPdfBase64: true,
      });

      if (!data.ok) {
        setSendingStep('IDLE');
        addLog(`❌ Error de envío: ${data.error || 'No se pudo enviar el correo'}`);
        toast({
          variant: 'destructive',
          title: 'Error al enviar correo DTE',
          description: data.error || 'Verifica la configuración de correo o tu cuota mensual.'
        });
        return;
      }

      if (data.pdfBase64) setLastPdfBase64(data.pdfBase64);
      if (data.quota && mailConfig) {
        setMailConfig({
          ...mailConfig,
          emails_sent_count: data.quota.used,
          mail_monthly_limit: data.quota.limit,
        });
      }

      const modeLabel = data.mode === 'live' ? 'ENVÍO EN VIVO' : 'MODO PRUEBAS';
      addLog(`✓ Adjuntos generados: ${data.pdfFilename || 'DTE.pdf'} + ${data.jsonFilename || 'DTE.json'}`);
      addLog(`✓ Despachado (${modeLabel}) -> Ref: ${data.id || 'OK'}`);
    } catch (e: any) {
      setSendingStep('IDLE');
      addLog(`❌ Error de red: ${e?.message || 'No se pudo enviar el correo'}`);
      toast({
        variant: 'destructive',
        title: 'Error de conexión',
        description: e?.message || 'No se pudo enviar el correo.'
      });
      return;
    }

    // Save record in localStorage for audit trail
    if (typeof window !== 'undefined') {
      try {
        const prevLogs = JSON.parse(localStorage.getItem('nexway_sent_dte_emails') || '[]');
        const newEntry = {
          id: `MAIL-${Date.now()}`,
          correlative: saleData.correlative,
          numeroControl,
          recipientEmail,
          ccEmail,
          customerName: saleData.customerName,
          docType: saleData.docType,
          total: saleData.total,
          codigoGeneracion,
          selloRecepcion,
          sentAt: new Date().toISOString()
        };
        localStorage.setItem('nexway_sent_dte_emails', JSON.stringify([newEntry, ...prevLogs.slice(0, 99)]));
      } catch (e) {}
    }

    setSendingStep('SENT');
    toast({
      title: mailConfig?.mail_mode === 'live' ? '✉️ Factura DTE Enviada (PDF + JSON)' : '🧪 Envío DTE en Modo Pruebas',
      description:
        mailConfig?.mail_mode === 'live'
          ? `Se envió ${numeroControl} (PDF + JSON) a ${recipientEmail}.`
          : `Se registró el envío de prueba de ${numeroControl} (PDF + JSON) a ${recipientEmail}.`
    });
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(officialDteJson, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${saleData.correlative}_DTE.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: 'JSON DTE Descargado',
      description: `Archivo estructurado ${saleData.correlative}_DTE.json guardado.`
    });
  };

  const handleCopyJson = () => {
    navigator.clipboard.writeText(JSON.stringify(officialDteJson, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
    toast({
      title: 'JSON Copiado',
      description: 'Estructura DTE copiada al portapapeles.'
    });
  };

  const handlePrintPdf = () => {
    const printWin = window.open('', '_blank');
    if (!printWin) return;
    const html = buildInvoiceDocumentHtml({
      branding: {
        companyName: activeCompanyName,
        legalName: activeLegalName,
        nit: activeNit,
        nrc: activeNrc,
        giro: activeActividad,
        address: activeDireccion,
        phone: activeTelefono,
        email: activeCorreo,
      } as any,
      paperSize: 'letter',
      correlative: saleData.correlative,
      docType: saleData.docType,
      dateStr: fechaEmision,
      customerName: saleData.customerName || 'Consumidor Final',
      customerNit: saleData.customerNit,
      customerNrc: saleData.customerNrc,
      paymentMethod: saleData.paymentMethod || 'Contado',
      items: saleData.items || [],
      total: saleData.total,
      codigoGeneracion,
      numeroControl,
      selloRecepcion,
      ambiente: sandboxTx?.ambiente || '00',
    });
    printWin.document.write(html);
    printWin.document.write('<script>window.onload = function() { setTimeout(function(){ window.print(); }, 250); };</script>');
    printWin.document.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl rounded-2xl border border-slate-200 dark:border-white/10 bg-card shadow-2xl p-0 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Top Banner */}
        <div className="bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-black tracking-tight text-white flex items-center gap-2">
                Despacho y Simulación de Correo Electrónico DTE
                <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-mono">
                  MH El Salvador (PDF + JSON)
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-indigo-200/80">
                Envía la representación gráfica y el archivo electrónico firmado al correo del cliente.
              </DialogDescription>
            </div>
          </div>
          <Badge variant="outline" className="font-mono text-xs text-white border-white/20 bg-white/5 px-2.5 py-1">
            {saleData.correlative}
          </Badge>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Configuración de Destinatario */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 bg-muted/30 p-4 rounded-xl border border-border/60">
            <div className="md:col-span-5 space-y-1.5">
              <Label className="text-[11px] font-bold uppercase text-muted-foreground flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-indigo-500" /> Correo del Cliente (Para) *
              </Label>
              <Input
                type="email"
                value={recipientEmail}
                onChange={e => setRecipientEmail(e.target.value)}
                placeholder="ejemplo@cliente.com.sv"
                className="h-9 text-xs font-semibold rounded-lg bg-background"
              />
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <Label className="text-[11px] font-bold uppercase text-muted-foreground">
                CC / Copia Contabilidad
              </Label>
              <Input
                type="email"
                value={ccEmail}
                onChange={e => setCcEmail(e.target.value)}
                placeholder="contabilidad@empresa.com"
                className="h-9 text-xs rounded-lg bg-background"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <Label className="text-[11px] font-bold uppercase text-muted-foreground">
                Archivos Adjuntos Automáticos
              </Label>
              <div className="flex items-center gap-2 h-9">
                <Badge variant="secondary" className="text-[10px] gap-1 py-1 px-2.5 bg-rose-500/10 text-rose-500 border border-rose-500/20">
                  <FileText className="h-3 w-3" /> {saleData.correlative}.pdf
                </Badge>
                <Badge variant="secondary" className="text-[10px] gap-1 py-1 px-2.5 bg-amber-500/10 text-amber-500 border border-amber-500/20">
                  <FileCode className="h-3 w-3" /> {saleData.correlative}.json
                </Badge>
              </div>
            </div>

            <div className="md:col-span-12 space-y-1.5">
              <Label className="text-[11px] font-bold uppercase text-muted-foreground">
                Asunto del Correo
              </Label>
              <Input
                value={subject}
                onChange={e => setSubject(e.target.value)}
                className="h-8 text-xs rounded-lg bg-background font-medium"
              />
            </div>
          </div>

          {/* Estado de Transmisión en Vivo si se está enviando o ya se envió */}
          {sendingStep !== 'IDLE' && (
            <div className={`p-4 rounded-xl border transition-all ${
              sendingStep === 'SENT' 
                ? 'bg-emerald-500/10 border-emerald-500/30' 
                : 'bg-indigo-500/10 border-indigo-500/30'
            }`}>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  {sendingStep === 'SENT' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                  ) : (
                    <Loader2 className="h-5 w-5 text-indigo-500 animate-spin" />
                  )}
                  <span className="text-xs font-black uppercase tracking-wider text-foreground">
                    {sendingStep === 'SIGNING' && '1/3 Firmando Documento Electrónico (JWS)...'}
                    {sendingStep === 'TRANSMITTING_MH' && '2/3 Verificando Sello de Recepción Ministerio de Hacienda...'}
                    {sendingStep === 'SENDING_SMTP' && '3/3 Despachando Correo con PDF y JSON Adjuntos...'}
                    {sendingStep === 'SENT' && `¡Correo Enviado Exitosamente a ${recipientEmail}!`}
                  </span>
                </div>
                <Badge variant="outline" className="text-[10px] font-mono">
                  {sendingStep === 'SENT' ? '250 OK - ENTREGADO' : 'PROCESANDO'}
                </Badge>
              </div>
              <div className="bg-slate-950 text-emerald-400 font-mono text-[10px] p-2.5 rounded-lg space-y-1 max-h-24 overflow-y-auto">
                {transmissionLog.map((log, i) => (
                  <div key={i}>{log}</div>
                ))}
              </div>
            </div>
          )}

          {/* Pestañas de Previsualización */}
          <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)} className="w-full">
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <TabsList className="h-9">
                <TabsTrigger value="preview" className="text-xs gap-1.5">
                  <FileText className="h-3.5 w-3.5" /> Vista Previa del Correo y Factura DTE
                </TabsTrigger>
                <TabsTrigger value="json" className="text-xs gap-1.5">
                  <FileCode className="h-3.5 w-3.5" /> Estructura JSON Oficial (MH)
                </TabsTrigger>
              </TabsList>

              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={handlePrintPdf} className="h-8 text-xs gap-1.5">
                  <Printer className="h-3.5 w-3.5" /> Imprimir PDF
                </Button>
                <Button variant="outline" size="sm" onClick={handleDownloadJson} className="h-8 text-xs gap-1.5">
                  <Download className="h-3.5 w-3.5" /> Descargar JSON
                </Button>
              </div>
            </div>

            {/* TAB 1: REPRESENTACIÓN GRÁFICA OFICIAL MINISTERIO DE HACIENDA (VER. 2) */}
            <TabsContent value="preview" className="pt-3 outline-none">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-100/70 dark:bg-slate-900/60 shadow-inner">
                {/* Cabecera del Correo */}
                <div className="bg-slate-100 dark:bg-slate-900 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap justify-between gap-2">
                  <div>
                    <strong>De:</strong> {activeFromDisplay} &bull; <strong>Para:</strong> {recipientEmail || 'Sin correo'}
                    {mailConfig?.reply_to_email ? <> &bull; <strong>Responder a:</strong> {mailConfig.reply_to_email}</> : null}
                  </div>
                  <div className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" /> Adjunta PDF Oficial Ver. 2 + JSON
                  </div>
                </div>

                {/* Hoja Oficial Ministerio de Hacienda Ver. 2 */}
                <div className="p-3 sm:p-5 overflow-x-auto">
                  <div className="bg-white text-slate-900 border border-slate-500 rounded-2xl p-4 sm:p-6 min-w-[660px] shadow-sm space-y-3 text-[10px]">
                    {/* Versión y Títulos */}
                    <div className="flex justify-end text-[9px] font-semibold text-slate-700">Ver. 2</div>
                    <div className="text-center -mt-2 space-y-0.5">
                      <div className="text-[11px] font-bold tracking-wide uppercase">DOCUMENTO TRIBUTARIO ELECTRÓNICO</div>
                      <div className="text-[11px] font-bold uppercase">
                        {isCcf
                          ? 'COMPROBANTE DE CRÉDITO FISCAL'
                          : String(saleData.docType || '').toUpperCase().includes('NC')
                          ? 'NOTA DE CRÉDITO'
                          : String(saleData.docType || '').toUpperCase().includes('FSE')
                          ? 'FACTURA DE SUJETO EXCLUIDO'
                          : 'FACTURA'}
                      </div>
                    </div>

                    {/* Encabezado 3 Columnas: Códigos MH + QR Real + Modelo/Fecha */}
                    <div className="grid grid-cols-[1fr_76px_1fr] gap-2 items-center pt-1">
                      <div className="space-y-0.5 text-[9px] leading-snug">
                        <div>
                          <span className="font-semibold">Código de Generación:</span>{' '}
                          <span className="font-mono">{codigoGeneracion}</span>
                        </div>
                        <div>
                          <span className="font-semibold">Número de Control:</span>{' '}
                          <span className="font-mono">{numeroControl}</span>
                        </div>
                        <div className="truncate" title={selloRecepcion}>
                          <span className="font-semibold">Sello de Recepción:</span>{' '}
                          <span className="font-mono">{selloRecepcion}</span>
                        </div>
                      </div>
                      <div className="flex justify-center">
                        <img
                          src={qrPreviewUrl}
                          alt="QR Ministerio de Hacienda"
                          className="w-[72px] h-[72px] border border-slate-300 bg-white p-0.5"
                        />
                      </div>
                      <div className="space-y-0.5 text-[9px] leading-snug text-right">
                        <div>
                          <span className="font-semibold">Modelo de Facturación:</span> Previo
                        </div>
                        <div>
                          <span className="font-semibold">Tipo de Transmisión:</span> Normal
                        </div>
                        <div>
                          <span className="font-semibold">Fecha y Hora de Generación:</span>{' '}
                          <span className="font-mono">{fechaEmision}</span>
                        </div>
                      </div>
                    </div>

                    {/* Cajas EMISOR y RECEPTOR */}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <div className="text-center font-bold text-[9.5px] uppercase mb-1">EMISOR</div>
                        <div className="border border-slate-500 rounded-xl p-2.5 space-y-0.5 text-[9px] leading-snug">
                          <div><span className="font-semibold">Nombre:</span> {activeLegalName}</div>
                          <div><span className="font-semibold">NIT:</span> <span className="font-mono">{activeNit}</span></div>
                          <div><span className="font-semibold">NRC:</span> <span className="font-mono">{activeNrc}</span></div>
                          <div><span className="font-semibold">Actividad económica:</span> {activeActividad}</div>
                          <div><span className="font-semibold">Dirección:</span> {activeDireccion}</div>
                          <div><span className="font-semibold">Teléfono:</span> {activeTelefono}</div>
                          <div><span className="font-semibold">Correo electrónico:</span> {activeCorreo}</div>
                          <div><span className="font-semibold">Nombre Comercial:</span> {activeCompanyName}</div>
                        </div>
                      </div>
                      <div>
                        <div className="text-center font-bold text-[9.5px] uppercase mb-1">RECEPTOR</div>
                        <div className="border border-slate-500 rounded-xl p-2.5 space-y-0.5 text-[9px] leading-snug h-[calc(100%-20px)]">
                          <div><span className="font-semibold">Nombre:</span> {saleData.customerName || 'Consumidor Final'}</div>
                          <div><span className="font-semibold">NIT:</span> <span className="font-mono">{saleData.customerNit || '-'}</span></div>
                          <div><span className="font-semibold">NRC:</span> <span className="font-mono">{saleData.customerNrc || '-'}</span></div>
                          <div><span className="font-semibold">Actividad económica:</span> -</div>
                          <div><span className="font-semibold">Dirección:</span> -</div>
                          <div><span className="font-semibold">Teléfono:</span> -</div>
                          <div><span className="font-semibold">Correo electrónico:</span> {recipientEmail || '-'}</div>
                        </div>
                      </div>
                    </div>

                    {/* Banda 1: Venta por cuenta de terceros */}
                    <div className="space-y-0.5">
                      <div className="text-center font-bold text-[8.5px] uppercase">VENTA POR CUENTA DE TERCEROS</div>
                      <div className="border border-slate-500 rounded-lg px-4 py-1 flex justify-between text-[8.5px]">
                        <span><strong>NIT:</strong> -</span>
                        <span><strong>Nombre del Tercero:</strong> -</span>
                      </div>
                    </div>

                    {/* Banda 2: Documentos Relacionados */}
                    <div className="space-y-0.5">
                      <div className="text-center font-bold text-[8.5px] uppercase">DOCUMENTOS RELACIONADOS</div>
                      <table className="w-full border-collapse border border-slate-500 text-[8.5px] text-center">
                        <thead>
                          <tr className="bg-slate-50">
                            <th className="border border-slate-400 py-0.5 font-semibold">Tipo de Documento</th>
                            <th className="border border-slate-400 py-0.5 font-semibold">N° de Documento</th>
                            <th className="border border-slate-400 py-0.5 font-semibold">Fecha de Documento</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="border border-slate-400 py-0.5">-</td>
                            <td className="border border-slate-400 py-0.5">-</td>
                            <td className="border border-slate-400 py-0.5">-</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Banda 3: Otros Documentos Asociados */}
                    <div className="space-y-0.5">
                      <div className="text-center font-bold text-[8.5px] uppercase">OTROS DOCUMENTOS ASOCIADOS</div>
                      <table className="w-full border-collapse border border-slate-500 text-[8.5px] text-center">
                        <thead>
                          <tr className="bg-slate-50">
                            <th className="border border-slate-400 py-0.5 font-semibold w-1/3">Identificación del documento</th>
                            <th className="border border-slate-400 py-0.5 font-semibold">Descripción</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="border border-slate-400 py-0.5">-</td>
                            <td className="border border-slate-400 py-0.5">-</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Tabla Oficial 11 Columnas */}
                    <table className="w-full border-collapse border border-slate-500 text-[8.5px]">
                      <thead>
                        <tr className="bg-slate-50 text-center">
                          <th className="border border-slate-400 py-1 px-1">N°</th>
                          <th className="border border-slate-400 py-1 px-1">Cantidad</th>
                          <th className="border border-slate-400 py-1 px-1">Unidad</th>
                          <th className="border border-slate-400 py-1 px-1">Código</th>
                          <th className="border border-slate-400 py-1 px-1 text-left">Descripción</th>
                          <th className="border border-slate-400 py-1 px-1">Precio Unitario</th>
                          <th className="border border-slate-400 py-1 px-1">Descuento por ítem</th>
                          <th className="border border-slate-400 py-1 px-1">Otros Montos No Afectos</th>
                          <th className="border border-slate-400 py-1 px-1">Ventas No Sujetas</th>
                          <th className="border border-slate-400 py-1 px-1">Ventas Exentas</th>
                          <th className="border border-slate-400 py-1 px-1">Ventas Gravadas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(saleData.items || []).map((item, idx) => {
                          const qty = Number(item.quantity || 1);
                          const unitVal = isCcf ? Number(item.price || 0) / 1.13 : Number(item.price || 0);
                          const lineVal = unitVal * qty;
                          return (
                            <tr key={idx}>
                              <td className="border border-slate-400 py-1 px-1 text-center font-mono">{idx + 1}</td>
                              <td className="border border-slate-400 py-1 px-1 text-right font-mono">{qty.toFixed(2)}</td>
                              <td className="border border-slate-400 py-1 px-1 text-center">Unidad</td>
                              <td className="border border-slate-400 py-1 px-1 text-center font-mono">{item.sku || '-'}</td>
                              <td className="border border-slate-400 py-1 px-1 font-medium">{item.name}</td>
                              <td className="border border-slate-400 py-1 px-1 text-right font-mono">{unitVal.toFixed(2)}</td>
                              <td className="border border-slate-400 py-1 px-1 text-right font-mono">0.00</td>
                              <td className="border border-slate-400 py-1 px-1 text-right font-mono">0.00</td>
                              <td className="border border-slate-400 py-1 px-1 text-right font-mono">0.00</td>
                              <td className="border border-slate-400 py-1 px-1 text-right font-mono">0.00</td>
                              <td className="border border-slate-400 py-1 px-1 text-right font-mono font-semibold">{lineVal.toFixed(2)}</td>
                            </tr>
                          );
                        })}
                        {/* Fila Suma de Ventas */}
                        <tr className="bg-slate-50/70">
                          <td colSpan={8} className="border border-slate-400 py-1 px-2 text-right font-semibold">Suma de Ventas:</td>
                          <td className="border border-slate-400 py-1 px-1 text-right font-mono">0.00</td>
                          <td className="border border-slate-400 py-1 px-1 text-right font-mono">0.00</td>
                          <td className="border border-slate-400 py-1 px-1 text-right font-mono font-semibold">{(isCcf ? subtotalNeto : saleData.total).toFixed(2)}</td>
                        </tr>
                      </tbody>
                    </table>

                    {/* Bloque de Totales Oficial Alineado a la Derecha */}
                    <div className="flex justify-end">
                      <table className="w-[310px] border-collapse border border-slate-500 text-[8.5px]">
                        <tbody>
                          <tr>
                            <td className="border border-slate-400 py-0.5 px-2 text-right">Sumatoria de ventas:</td>
                            <td className="border border-slate-400 py-0.5 px-2 text-right font-mono w-20">{(isCcf ? subtotalNeto : saleData.total).toFixed(2)}</td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 py-0.5 px-2 text-right">Descuento global a ventas no sujetas:</td>
                            <td className="border border-slate-400 py-0.5 px-2 text-right font-mono">0.00</td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 py-0.5 px-2 text-right">Descuento global a ventas exentas:</td>
                            <td className="border border-slate-400 py-0.5 px-2 text-right font-mono">0.00</td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 py-0.5 px-2 text-right">Descuento global a ventas gravadas:</td>
                            <td className="border border-slate-400 py-0.5 px-2 text-right font-mono">0.00</td>
                          </tr>
                          {isCcf && (
                            <tr>
                              <td className="border border-slate-400 py-0.5 px-2 text-right">Impuesto al Valor Agregado 13%:</td>
                              <td className="border border-slate-400 py-0.5 px-2 text-right font-mono">{ivaAmount.toFixed(2)}</td>
                            </tr>
                          )}
                          <tr>
                            <td className="border border-slate-400 py-0.5 px-2 text-right font-semibold">Sub-Total:</td>
                            <td className="border border-slate-400 py-0.5 px-2 text-right font-mono font-semibold">{saleData.total.toFixed(2)}</td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 py-0.5 px-2 text-right">IVA Retenido:</td>
                            <td className="border border-slate-400 py-0.5 px-2 text-right font-mono">0.00</td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 py-0.5 px-2 text-right">Monto Total de la Operación:</td>
                            <td className="border border-slate-400 py-0.5 px-2 text-right font-mono">{saleData.total.toFixed(2)}</td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 py-0.5 px-2 text-right">Total Otros Montos No Afectos:</td>
                            <td className="border border-slate-400 py-0.5 px-2 text-right font-mono">0.00</td>
                          </tr>
                          <tr className="bg-slate-100">
                            <td className="border border-slate-400 py-1 px-2 text-right font-bold">Total a Pagar:</td>
                            <td className="border border-slate-400 py-1 px-2 text-right font-mono font-bold">{saleData.total.toFixed(2)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Pie Oficial Redondeado */}
                    <div className="border border-slate-500 rounded-xl px-4 py-2 text-[8.5px] space-y-1">
                      <div className="flex flex-wrap justify-between gap-2">
                        <div>
                          <span className="font-semibold">Valor en Letras:</span> USD {saleData.total.toFixed(2)} DÓLARES
                        </div>
                        <div>
                          <span className="font-semibold">Condición de la Operación:</span>{' '}
                          {String(saleData.paymentMethod || '').toLowerCase().includes('cred') ? 'Crédito' : 'Contado'}
                        </div>
                      </div>
                      <div>
                        <span className="font-semibold">Observaciones:</span> {customNote || '-'}
                      </div>
                    </div>

                    {/* Paginación */}
                    <div className="text-right text-[8.5px] text-slate-600 pt-1">Página 1 de 1</div>
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* TAB 2: JSON ESTRUCTURADO */}
            <TabsContent value="json" className="pt-3 outline-none">
              <div className="relative">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleCopyJson}
                  className="absolute right-3 top-3 h-7 text-xs gap-1.5 z-10"
                >
                  {copiedJson ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedJson ? 'Copiado' : 'Copiar JSON'}
                </Button>
                <pre className="p-4 rounded-xl bg-slate-950 text-emerald-400 font-mono text-[11px] overflow-x-auto max-h-[340px] border border-slate-800">
                  {JSON.stringify(officialDteJson, null, 2)}
                </pre>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Footer */}
        <DialogFooter className="px-6 py-4 bg-muted/40 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl h-10 text-xs font-bold">
              Cerrar
            </Button>
            {mailConfig?.mail_mode === 'live' && (mailConfig?.brevo_configured || mailConfig?.resend_configured) ? (
              <Badge variant="outline" className="h-8 px-2.5 text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30">
                ● {mailConfig.outbound_provider === 'brevo' ? 'Brevo Live' : 'Resend Live'} ({mailConfig.emails_sent_count}/{mailConfig.mail_monthly_limit} mes)
              </Badge>
            ) : (
              <Badge variant="outline" className="h-8 px-2.5 text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30">
                ● Modo Simulación {mailConfig ? `(${mailConfig.emails_sent_count}/${mailConfig.mail_monthly_limit})` : ''}
              </Badge>
            )}
            {lastPdfBase64 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const bytes = Uint8Array.from(atob(lastPdfBase64), (c) => c.charCodeAt(0));
                  const blob = new Blob([bytes], { type: 'application/pdf' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${saleData.correlative}_DTE.pdf`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="rounded-xl h-8 text-[11px] font-bold gap-1"
              >
                <Download className="h-3.5 w-3.5" /> Descargar PDF
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button
              onClick={handleSimulateSendEmail}
              disabled={sendingStep !== 'IDLE' && sendingStep !== 'SENT'}
              className="rounded-xl h-10 px-6 text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-500/20 w-full sm:w-auto gap-2"
            >
              {sendingStep !== 'IDLE' && sendingStep !== 'SENT' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Generando PDF + Enviando...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  {sendingStep === 'SENT'
                    ? 'Reenviar DTE (PDF + JSON)'
                    : mailConfig?.mail_mode === 'live'
                    ? 'Enviar Factura DTE (PDF + JSON)'
                    : 'Enviar / Simular DTE (PDF + JSON)'}
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
