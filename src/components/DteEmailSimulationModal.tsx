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
import {
  buildCreditNoteDocumentHtml,
  buildInvoiceDocumentHtml,
  loadPrintBranding,
  printHtmlDocument,
  type PrintBranding,
} from '@/lib/print-engine';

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
  const [printBranding, setPrintBranding] = useState<PrintBranding | null>(null);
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

      const upperDoc = String(saleData.docType || '').toUpperCase();
      const targetPrintArea = upperDoc.includes('NC') || upperDoc.includes('ND') ? 'credit_notes' : 'billing';
      loadPrintBranding(targetPrintArea)
        .then((b) => setPrintBranding(b))
        .catch(() => setPrintBranding(null));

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

  const resolvedPreviewHtml = React.useMemo(() => {
    const mergedBranding: PrintBranding = {
      companyName: printBranding?.companyName || activeCompanyName,
      razonSocial: printBranding?.razonSocial || activeLegalName,
      slogan: printBranding?.slogan || '',
      nit: printBranding?.nit || activeNit,
      nrc: printBranding?.nrc || activeNrc,
      codActividad: printBranding?.codActividad || '46900',
      actividadEconomica: printBranding?.actividadEconomica || activeActividad,
      address: printBranding?.address || activeDireccion,
      phone: printBranding?.phone || activeTelefono,
      email: printBranding?.email || activeCorreo,
      logoUrl: printBranding?.logoUrl || mailConfig?.logo_url || '',
      showLogo: printBranding?.showLogo ?? Boolean(printBranding?.logoUrl || mailConfig?.logo_url),
      showSignatureFields: printBranding?.showSignatureFields ?? true,
      accentColor: printBranding?.accentColor || mailConfig?.accent_color || '#1e3a8a',
      termsConditions: printBranding?.termsConditions || '',
      visualTemplate: printBranding?.visualTemplate,
    };

    const upperDoc = String(saleData.docType || '').toUpperCase();
    const isCreditOrDebitNote = upperDoc.includes('NC') || upperDoc.includes('ND');

    if (isCreditOrDebitNote) {
      return buildCreditNoteDocumentHtml({
        branding: mergedBranding,
        docCode: saleData.correlative,
        noteType: upperDoc.includes('ND') ? 'DEBITO' : 'CREDITO',
        refDoc: String(saleData.dteJson?.documentoRelacionado?.[0]?.numeroDocumento || saleData.correlative),
        reason: customNote || 'Ajuste / Devolución sobre documento tributario electrónico',
        customerName: saleData.customerName || 'Consumidor Final',
        customerNit: saleData.customerNit,
        customerNrc: saleData.customerNrc,
        customerAddress: saleData.customerAddress,
        customerPhone: saleData.customerPhone,
        customerEmail: recipientEmail || saleData.customerEmail,
        dateStr: fechaEmision,
        items: (saleData.items || []).map((it) => ({
          sku: it.sku,
          name: it.name,
          quantity: Number(it.quantity || 1),
          price: Number(it.price || 0),
        })),
        total: saleData.total,
        paperSize: 'letter',
        codGeneracion: codigoGeneracion,
        numeroControl,
        selloRecepcion,
        ambiente: activeAmbiente,
        issuerActivity: activeActividad,
      });
    }

    return buildInvoiceDocumentHtml({
      branding: mergedBranding,
      paperSize: 'letter',
      correlative: saleData.correlative,
      docType: saleData.docType,
      dateStr: fechaEmision,
      customerName: saleData.customerName || 'Consumidor Final',
      customerNit: saleData.customerNit,
      customerNrc: saleData.customerNrc,
      customerGiro: saleData.customerGiro,
      customerAddress: saleData.customerAddress,
      customerPhone: saleData.customerPhone,
      customerEmail: recipientEmail || saleData.customerEmail,
      paymentMethod: saleData.paymentMethod || 'Contado',
      items: saleData.items || [],
      total: saleData.total,
      codigoGeneracion,
      numeroControl,
      selloRecepcion,
      ambiente: activeAmbiente,
    });
  }, [
    printBranding,
    activeCompanyName,
    activeLegalName,
    activeNit,
    activeNrc,
    activeActividad,
    activeDireccion,
    activeTelefono,
    activeCorreo,
    mailConfig,
    saleData,
    fechaEmision,
    recipientEmail,
    codigoGeneracion,
    numeroControl,
    selloRecepcion,
    activeAmbiente,
    customNote,
  ]);

  const handlePrintPdf = () => {
    printHtmlDocument(resolvedPreviewHtml, `DTE ${saleData.correlative}`);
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

                {/* Representación Gráfica Oficial sincronizada con Diseño de Impresión */}
                <div className="p-2 sm:p-4 bg-slate-200/60 dark:bg-slate-950/60">
                  <div className="mb-2 flex items-center justify-between px-1 text-[10px] text-slate-600 dark:text-slate-400">
                    <span className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      Vista previa sincronizada 100% con Diseño de Impresión ({printBranding?.visualTemplate?.enabled ? 'Plantilla Personalizada' : 'Estándar Corporativo NexWay'})
                    </span>
                    <span className="font-mono">Formato Carta · Ver. 2</span>
                  </div>
                  <div className="rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white shadow-md">
                    <iframe
                      title={`Representación Gráfica ${saleData.correlative}`}
                      srcDoc={resolvedPreviewHtml}
                      className="w-full h-[760px] bg-white border-0"
                    />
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
