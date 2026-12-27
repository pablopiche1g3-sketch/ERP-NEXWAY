'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Globe,
  Loader2,
  Percent,
  Plus,
  Printer,
  Send,
  Trash2,
  UserCheck,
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
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/supabase/client';
import { buildDteV2Document } from '@/lib/dte/schemas-v2';
import {
  buildExcludedSubjectDocumentHtml,
  buildExportInvoiceDocumentHtml,
  buildRetentionReceiptDocumentHtml,
  loadPrintBranding,
  printHtmlDocument,
} from '@/lib/print-engine';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';

interface SpecialDteRecord {
  id: string;
  tipoDte: '14' | '07' | '11';
  numeroControl: string;
  codigoGeneracion: string;
  selloRecibido: string | null;
  estado: string;
  entityName: string;
  entityDoc: string;
  total: number;
  retention: number;
  createdAt: string;
  payload: any;
}

const SPECIAL_DTE_HISTORY_KEY = 'special_dte_documents_history';

export default function FiscalSpecialDocsTab() {
  const { toast } = useToast();
  const [subTab, setSubTab] = useState<'fse' | 'retencion' | 'exportacion'>('fse');
  const [history, setHistory] = useState<SpecialDteRecord[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [companyMeta, setCompanyMeta] = useState<any>({});
  const [submitting, setSubmitting] = useState(false);

  // --- Estado DTE-14 Sujeto Excluido ---
  const [fseName, setFseName] = useState('');
  const [fseDocType, setFseDocType] = useState<'DUI' | 'NIT'>('DUI');
  const [fseDocNum, setFseDocNum] = useState('');
  const [fseActivity, setFseActivity] = useState('Servicios técnicos / varios');
  const [fseAddress, setFseAddress] = useState('San Salvador, El Salvador');
  const [fsePhone, setFsePhone] = useState('');
  const [fseEmail, setFseEmail] = useState('');
  const [fsePayment, setFsePayment] = useState('Efectivo');
  const [fseApplyRenta10, setFseApplyRenta10] = useState(true);
  const [fseNotes, setFseNotes] = useState('');
  const [fseItems, setFseItems] = useState([
    { sku: 'SRV-01', description: '', quantity: 1, unitPrice: 0 },
  ]);

  // --- Estado DTE-07 Comprobante de Retención 1% ---
  const [retSupplierId, setRetSupplierId] = useState('');
  const [retSupplierName, setRetSupplierName] = useState('');
  const [retSupplierNit, setRetSupplierNit] = useState('');
  const [retSupplierNrc, setRetSupplierNrc] = useState('');
  const [retSupplierEmail, setRetSupplierEmail] = useState('');
  const [retDocNum, setRetDocNum] = useState('');
  const [retDocDate, setRetDocDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [retBaseAmount, setRetBaseAmount] = useState('');
  const [retDescription, setRetDescription] = useState('Retención 1% IVA sobre CCF de compra');
  const [retNotes, setRetNotes] = useState('');

  // --- Estado DTE-11 Exportación (0% IVA) ---
  const [expName, setExpName] = useState('');
  const [expDoc, setExpDoc] = useState('');
  const [expCountry, setExpCountry] = useState('ESTADOS UNIDOS');
  const [expAddress, setExpAddress] = useState('');
  const [expIncoterm, setExpIncoterm] = useState('EXW - En fábrica');
  const [expPayment, setExpPayment] = useState('Transferencia Internacional');
  const [expNotes, setExpNotes] = useState('');
  const [expItems, setExpItems] = useState([
    { sku: 'EXP-01', description: '', quantity: 1, unitPrice: 0 },
  ]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [histRes, supRes, compRes] = await Promise.all([
          supabase.from('system_config').select('value').eq('key', SPECIAL_DTE_HISTORY_KEY).maybeSingle(),
          supabase.from('suppliers').select('id, name, nit, nrc, email').order('name').limit(200),
          supabase.from('system_config').select('value').eq('key', 'company_profile').maybeSingle(),
        ]);
        if (Array.isArray(histRes.data?.value)) setHistory(histRes.data.value);
        if (Array.isArray(supRes.data)) setSuppliers(supRes.data);
        if (compRes.data?.value) setCompanyMeta(compRes.data.value);
      } catch (err) {
        console.error(err);
      }
    };
    loadData();
  }, []);

  const saveHistoryRecord = async (rec: SpecialDteRecord) => {
    const next = [rec, ...history].slice(0, 100);
    setHistory(next);
    await supabase
      .from('system_config')
      .upsert({ key: SPECIAL_DTE_HISTORY_KEY, value: next }, { onConflict: 'key' });
  };

  const getTenantFromCompany = () => ({
    companyName: companyMeta.razonSocial || companyMeta.company_name || 'EMPRESA EMISORA',
    commercialName: companyMeta.nombreComercial || companyMeta.commercial_name || 'ERP NEXWAY',
    nit: companyMeta.nit || '',
    nrc: companyMeta.nrc || '',
    codActividad: companyMeta.codActividad || companyMeta.cod_actividad || '46630',
    descActividad: companyMeta.actividadEconomica || companyMeta.giro || 'Comercio general',
    address: companyMeta.address || 'San Salvador, El Salvador',
    phone: companyMeta.phone || '22000000',
    email: companyMeta.email || 'facturacion@empresa.sv',
    codEstableMH: 'M001',
    codPuntoVentaMH: 'P001',
  });

  // --- Emitir DTE-14 Sujeto Excluido ---
  const fseSubtotal = fseItems.reduce(
    (s, it) => s + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
    0
  );
  const fseRenta = fseApplyRenta10 ? Number((fseSubtotal * 0.1).toFixed(2)) : 0;
  const fseTotalPay = Number((fseSubtotal - fseRenta).toFixed(2));

  const handleEmitFse = async () => {
    const validItems = fseItems.filter((it) => it.description.trim() && Number(it.unitPrice) > 0);
    if (!fseName.trim() || !fseDocNum.trim() || validItems.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Datos incompletos',
        description: 'Completa nombre, DUI/NIT y al menos un ítem/servicio con precio mayor a $0.',
      });
      return;
    }
    setSubmitting(true);
    try {
      const corr = `FSE-${Date.now().toString().slice(-6)}`;
      const dteJson = buildDteV2Document({
        tipoDte: '14',
        correlative: corr,
        ambiente: '00',
        tenant: getTenantFromCompany(),
        applyRenta10: fseApplyRenta10,
        paymentMethod: fsePayment,
        items: validItems.map((it) => ({
          sku: it.sku || 'SRV',
          name: it.description.trim(),
          quantity: Number(it.quantity) || 1,
          unitPrice: Number(it.unitPrice) || 0,
        })),
        receiver: {
          name: fseName.trim(),
          dui: fseDocType === 'DUI' ? fseDocNum.trim() : undefined,
          nit: fseDocType === 'NIT' ? fseDocNum.trim() : undefined,
          descActividad: fseActivity.trim(),
          address: fseAddress.trim(),
          phone: fsePhone.trim(),
          email: fseEmail.trim(),
        },
        observaciones: fseNotes.trim() || undefined,
      });

      const txRes = await fetch('/api/hacienda/transmit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dteJson }),
      });
      const txData = await txRes.json().catch(() => ({}));

      // Partida contable automática (Gasto vs Caja/Banco + 2105 Retención Renta 10%)
      try {
        const payAcct = fsePayment.toLowerCase().includes('efectivo')
          ? { code: '1101', name: 'Efectivo y Equivalentes de Efectivo' }
          : { code: '1102', name: 'Bancos e Instituciones Financieras' };
        const lines: Array<{ account_code: string; account_name: string; debit: number; credit: number }> = [
          { account_code: '6101', account_name: 'Gastos de Administración (Sujeto Excluido)', debit: Number(fseSubtotal.toFixed(2)), credit: 0 },
          { account_code: payAcct.code, account_name: payAcct.name, debit: 0, credit: fseTotalPay },
        ];
        if (fseRenta > 0) {
          lines.push({
            account_code: '2105',
            account_name: 'Retención Renta por Pagar (10% FSE)',
            debit: 0,
            credit: fseRenta,
          });
        }
        await postDoubleEntryJournal({
          description: `Factura Sujeto Excluido DTE-14 [${dteJson.identificacion.numeroControl}] — ${fseName.trim()}`,
          amount: Number(fseSubtotal.toFixed(2)),
          lines,
        });
      } catch {
        // non-blocking
      }

      const branding = await loadPrintBranding('excluded_subject');
      const payload = {
        numeroControl: dteJson.identificacion.numeroControl,
        codigoGeneracion: dteJson.identificacion.codigoGeneracion,
        selloRecibido: txData?.selloRecibido || null,
        dateIso: new Date().toISOString(),
        subjectName: fseName.trim(),
        subjectDocType: fseDocType,
        subjectDocNumber: fseDocNum.trim(),
        subjectActivity: fseActivity.trim(),
        subjectAddress: fseAddress.trim(),
        subjectPhone: fsePhone.trim(),
        subjectEmail: fseEmail.trim(),
        paymentMethod: fsePayment,
        applyRenta10: fseApplyRenta10,
        notes: fseNotes.trim(),
        items: validItems,
      };

      const record: SpecialDteRecord = {
        id: `fse-${Date.now()}`,
        tipoDte: '14',
        numeroControl: payload.numeroControl,
        codigoGeneracion: payload.codigoGeneracion,
        selloRecibido: payload.selloRecibido,
        estado: txData?.estado || 'EMITIDO',
        entityName: payload.subjectName,
        entityDoc: `${fseDocType} ${payload.subjectDocNumber}`,
        total: fseTotalPay,
        retention: fseRenta,
        createdAt: payload.dateIso,
        payload,
      };
      await saveHistoryRecord(record);

      const html = buildExcludedSubjectDocumentHtml({ branding, ...payload });
      printHtmlDocument(html, `FSE ${payload.numeroControl}`);

      toast({
        title: 'Factura de Sujeto Excluido (DTE-14) emitida ✓',
        description: `Total a pagar $${fseTotalPay.toFixed(2)} (Retención ISR 10%: $${fseRenta.toFixed(2)}).`,
      });
      setFseName('');
      setFseDocNum('');
      setFseNotes('');
      setFseItems([{ sku: 'SRV-01', description: '', quantity: 1, unitPrice: 0 }]);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error emitiendo DTE-14', description: err?.message });
    } finally {
      setSubmitting(false);
    }
  };

  // --- Emitir DTE-07 Comprobante de Retención 1% IVA ---
  const retBaseNum = Math.max(0, Number(retBaseAmount) || 0);
  const retIva1 = Number((retBaseNum * 0.01).toFixed(2));

  const handleEmitRetention = async () => {
    if (!retSupplierName.trim() || !retDocNum.trim() || retBaseNum <= 0) {
      toast({
        variant: 'destructive',
        title: 'Datos incompletos',
        description: 'Completa proveedor, número de CCF y monto sujeto gravado mayor a $0.',
      });
      return;
    }
    setSubmitting(true);
    try {
      const corr = `CRE-${Date.now().toString().slice(-6)}`;
      const dteJson = buildDteV2Document({
        tipoDte: '07',
        correlative: corr,
        ambiente: '00',
        tenant: getTenantFromCompany(),
        items: [],
        receiver: {
          name: retSupplierName.trim(),
          nit: retSupplierNit.trim(),
          nrc: retSupplierNrc.trim(),
          email: retSupplierEmail.trim(),
        },
        retentionDocs: [
          {
            tipoDte: '03',
            tipoDoc: 2,
            numDocumento: retDocNum.trim(),
            fechaEmision: retDocDate,
            montoSujetoGrav: retBaseNum,
            ivaRetenido: retIva1,
            descripcion: retDescription.trim() || 'Retención 1% IVA',
          },
        ],
        observaciones: retNotes.trim() || undefined,
      });

      const txRes = await fetch('/api/hacienda/transmit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dteJson }),
      });
      const txData = await txRes.json().catch(() => ({}));

      const branding = await loadPrintBranding('retention_receipt');
      const payload = {
        numeroControl: dteJson.identificacion.numeroControl,
        codigoGeneracion: dteJson.identificacion.codigoGeneracion,
        selloRecibido: txData?.selloRecibido || null,
        dateIso: new Date().toISOString(),
        supplierName: retSupplierName.trim(),
        supplierNit: retSupplierNit.trim() || '—',
        supplierNrc: retSupplierNrc.trim() || '—',
        supplierEmail: retSupplierEmail.trim(),
        notes: retNotes.trim(),
        retainedDocs: [
          {
            docNumber: retDocNum.trim(),
            docDate: retDocDate,
            montoSujetoGrav: retBaseNum,
            ivaRetenido: retIva1,
            description: retDescription.trim() || 'Retención 1% IVA',
          },
        ],
      };

      const record: SpecialDteRecord = {
        id: `cre-${Date.now()}`,
        tipoDte: '07',
        numeroControl: payload.numeroControl,
        codigoGeneracion: payload.codigoGeneracion,
        selloRecibido: payload.selloRecibido,
        estado: txData?.estado || 'EMITIDO',
        entityName: payload.supplierName,
        entityDoc: `NIT ${payload.supplierNit}`,
        total: retIva1,
        retention: retIva1,
        createdAt: payload.dateIso,
        payload,
      };
      await saveHistoryRecord(record);

      // Asiento contable automático Retención 1% IVA (2101 Proveedores vs 2103 Retenciones IVA por Pagar)
      if (retIva1 > 0) {
        try {
          await postDoubleEntryJournal({
            description: `Retención 1% IVA DTE-07 [${payload.numeroControl}] · ${payload.supplierName}`,
            amount: retIva1,
            type: 'Avanzado',
            lines: [
              { account_code: '2101', account_name: 'Proveedores Locales C/P', debit: retIva1, credit: 0 },
              { account_code: '2103', account_name: 'Retenciones de IVA por Pagar (1%)', debit: 0, credit: retIva1 },
            ],
          });
        } catch {
          // non-blocking
        }
      }

      const html = buildRetentionReceiptDocumentHtml({ branding, ...payload });
      printHtmlDocument(html, `CRE ${payload.numeroControl}`);

      toast({
        title: 'Comprobante de Retención 1% (DTE-07) emitido ✓',
        description: `IVA Retenido 1%: $${retIva1.toFixed(2)} sobre base $${retBaseNum.toFixed(2)}.`,
      });
      setRetDocNum('');
      setRetBaseAmount('');
      setRetNotes('');
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error emitiendo DTE-07', description: err?.message });
    } finally {
      setSubmitting(false);
    }
  };

  // --- Emitir DTE-11 Factura de Exportación (0% IVA) ---
  const expTotal = Number(
    expItems.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), 0).toFixed(2)
  );

  const handleEmitExport = async () => {
    const validItems = expItems.filter((it) => it.description.trim() && Number(it.unitPrice) > 0);
    if (!expName.trim() || validItems.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Datos incompletos',
        description: 'Completa nombre del importador/cliente exterior y al menos un ítem.',
      });
      return;
    }
    setSubmitting(true);
    try {
      const corr = `FEX-${Date.now().toString().slice(-6)}`;
      const dteJson = buildDteV2Document({
        tipoDte: '11',
        correlative: corr,
        ambiente: '00',
        tenant: getTenantFromCompany(),
        paymentMethod: expPayment,
        items: validItems.map((it) => ({
          sku: it.sku || 'EXP',
          name: it.description.trim(),
          quantity: Number(it.quantity) || 1,
          unitPrice: Number(it.unitPrice) || 0,
        })),
        receiver: {
          name: expName.trim(),
          nit: expDoc.trim(),
          address: expAddress.trim(),
        },
        exportMeta: {
          nombrePais: expCountry.trim().toUpperCase() || 'ESTADOS UNIDOS',
          descIncoterms: expIncoterm,
        },
        observaciones: expNotes.trim() || undefined,
      });

      const txRes = await fetch('/api/hacienda/transmit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dteJson }),
      });
      const txData = await txRes.json().catch(() => ({}));

      const branding = await loadPrintBranding('export_invoice');
      const payload = {
        numeroControl: dteJson.identificacion.numeroControl,
        codigoGeneracion: dteJson.identificacion.codigoGeneracion,
        selloRecibido: txData?.selloRecibido || null,
        dateIso: new Date().toISOString(),
        customerName: expName.trim(),
        customerDoc: expDoc.trim() || 'EXTRANJERO',
        countryName: expCountry.trim().toUpperCase(),
        customerAddress: expAddress.trim(),
        incoterms: expIncoterm,
        paymentMethod: expPayment,
        notes: expNotes.trim(),
        items: validItems,
      };

      const record: SpecialDteRecord = {
        id: `fex-${Date.now()}`,
        tipoDte: '11',
        numeroControl: payload.numeroControl,
        codigoGeneracion: payload.codigoGeneracion,
        selloRecibido: payload.selloRecibido,
        estado: txData?.estado || 'EMITIDO',
        entityName: payload.customerName,
        entityDoc: payload.countryName,
        total: expTotal,
        retention: 0,
        createdAt: payload.dateIso,
        payload,
      };
      await saveHistoryRecord(record);

      // Asiento contable automático Factura de Exportación DTE-11 (0% IVA)
      if (expTotal > 0) {
        try {
          await postDoubleEntryJournal({
            description: `Factura Exportación DTE-11 [${payload.numeroControl}] · ${payload.customerName} (${payload.countryName})`,
            amount: expTotal,
            type: 'Avanzado',
            lines: [
              { account_code: '1103', account_name: 'Cuentas por Cobrar Clientes (Exportación)', debit: expTotal, credit: 0 },
              { account_code: '4102', account_name: 'Ventas de Mercadería Exentas / Exportación', debit: 0, credit: expTotal },
            ],
          });
        } catch {
          // non-blocking
        }
      }

      const html = buildExportInvoiceDocumentHtml({ branding, ...payload });
      printHtmlDocument(html, `FEX ${payload.numeroControl}`);

      toast({
        title: 'Factura de Exportación (DTE-11) emitida ✓',
        description: `Total 0% IVA: $${expTotal.toFixed(2)} USD.`,
      });
      setExpName('');
      setExpDoc('');
      setExpNotes('');
      setExpItems([{ sku: 'EXP-01', description: '', quantity: 1, unitPrice: 0 }]);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error emitiendo DTE-11', description: err?.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReprintRecord = async (rec: SpecialDteRecord) => {
    if (rec.tipoDte === '14') {
      const branding = await loadPrintBranding('excluded_subject');
      printHtmlDocument(buildExcludedSubjectDocumentHtml({ branding, ...rec.payload }), `FSE ${rec.numeroControl}`);
    } else if (rec.tipoDte === '07') {
      const branding = await loadPrintBranding('retention_receipt');
      printHtmlDocument(buildRetentionReceiptDocumentHtml({ branding, ...rec.payload }), `CRE ${rec.numeroControl}`);
    } else if (rec.tipoDte === '11') {
      const branding = await loadPrintBranding('export_invoice');
      printHtmlDocument(buildExportInvoiceDocumentHtml({ branding, ...rec.payload }), `FEX ${rec.numeroControl}`);
    }
  };

  return (
    <div className="space-y-4">
      <Tabs value={subTab} onValueChange={(v: any) => setSubTab(v)}>
        <TabsList className="bg-muted/60 p-1 rounded-xl gap-1 flex-wrap h-auto">
          <TabsTrigger value="fse" className="text-xs font-bold rounded-lg data-[state=active]:bg-amber-600 data-[state=active]:text-white">
            <UserCheck className="h-3.5 w-3.5 mr-1.5" />
            Sujeto Excluido (DTE-14)
          </TabsTrigger>
          <TabsTrigger value="retencion" className="text-xs font-bold rounded-lg data-[state=active]:bg-teal-600 data-[state=active]:text-white">
            <Percent className="h-3.5 w-3.5 mr-1.5" />
            Retención 1% IVA (DTE-07)
          </TabsTrigger>
          <TabsTrigger value="exportacion" className="text-xs font-bold rounded-lg data-[state=active]:bg-sky-600 data-[state=active]:text-white">
            <Globe className="h-3.5 w-3.5 mr-1.5" />
            Exportación 0% (DTE-11)
          </TabsTrigger>
        </TabsList>

        {/* SUB-PESTAÑA 1: DTE-14 SUJETO EXCLUIDO */}
        <TabsContent value="fse" className="mt-4">
          <Card className="border-amber-500/25">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-amber-600" />
                Emisión de Factura de Sujeto Excluido (DTE-14)
              </CardTitle>
              <CardDescription>
                Para compras de bienes o servicios a personas sin NRC (con retención ISR 10% automática y respaldo PDF/DTE v2.0).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Nombre Completo del Sujeto Excluido *</Label>
                  <Input value={fseName} onChange={(e) => setFseName(e.target.value)} placeholder="Ej. Carlos Méndez" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Tipo Documento</Label>
                  <Select value={fseDocType} onValueChange={(v: any) => setFseDocType(v)}>
                    <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DUI">DUI (13)</SelectItem>
                      <SelectItem value="NIT">NIT (36)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Número DUI / NIT *</Label>
                  <Input value={fseDocNum} onChange={(e) => setFseDocNum(e.target.value)} placeholder="01234567-8" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Actividad / Servicio</Label>
                  <Input value={fseActivity} onChange={(e) => setFseActivity(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Dirección</Label>
                  <Input value={fseAddress} onChange={(e) => setFseAddress(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Correo Electrónico</Label>
                  <Input type="email" value={fseEmail} onChange={(e) => setFseEmail(e.target.value)} placeholder="opcional@correo.sv" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Forma de Pago</Label>
                  <Select value={fsePayment} onValueChange={setFsePayment}>
                    <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Efectivo">Efectivo</SelectItem>
                      <SelectItem value="Transferencia">Transferencia Bancaria</SelectItem>
                      <SelectItem value="Cheque">Cheque</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Ítems FSE */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold uppercase text-muted-foreground">Detalle de Bienes o Servicios</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setFseItems((prev) => [...prev, { sku: `SRV-0${prev.length + 1}`, description: '', quantity: 1, unitPrice: 0 }])}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" /> Agregar Línea
                  </Button>
                </div>
                {fseItems.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <Input
                      className="col-span-2 h-9 text-xs font-mono"
                      placeholder="Código"
                      value={it.sku}
                      onChange={(e) => setFseItems((prev) => prev.map((r, i) => (i === idx ? { ...r, sku: e.target.value } : r)))}
                    />
                    <Input
                      className="col-span-5 h-9 text-xs"
                      placeholder="Descripción del bien o servicio..."
                      value={it.description}
                      onChange={(e) => setFseItems((prev) => prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r)))}
                    />
                    <Input
                      type="number"
                      min={1}
                      className="col-span-2 h-9 text-xs text-center"
                      placeholder="Cant."
                      value={it.quantity}
                      onChange={(e) => setFseItems((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: Number(e.target.value) || 1 } : r)))}
                    />
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      className="col-span-2 h-9 text-xs text-right font-mono"
                      placeholder="Precio $"
                      value={it.unitPrice || ''}
                      onChange={(e) => setFseItems((prev) => prev.map((r, i) => (i === idx ? { ...r, unitPrice: Number(e.target.value) || 0 } : r)))}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={fseItems.length <= 1}
                      onClick={() => setFseItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 h-9 text-rose-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t">
                <div className="flex items-center gap-2">
                  <Switch checked={fseApplyRenta10} onCheckedChange={setFseApplyRenta10} />
                  <Label className="text-xs font-semibold">Aplicar Retención ISR 10% (Art. 156 Código Tributario)</Label>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="text-right text-xs space-y-0.5">
                    <div>Compra: <strong className="font-mono">${fseSubtotal.toFixed(2)}</strong></div>
                    <div className="text-amber-600">(-) ISR 10%: <strong className="font-mono">-${fseRenta.toFixed(2)}</strong></div>
                    <div className="text-sm font-black text-emerald-600">Neto a Pagar: <span className="font-mono">${fseTotalPay.toFixed(2)}</span></div>
                  </div>
                  <Button onClick={handleEmitFse} disabled={submitting} className="bg-amber-600 hover:bg-amber-700 text-white">
                    {submitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                    Emitir DTE-14 e Imprimir PDF
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* SUB-PESTAÑA 2: DTE-07 RETENCIÓN 1% IVA */}
        <TabsContent value="retencion" className="mt-4">
          <Card className="border-teal-500/25">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Percent className="h-5 w-5 text-teal-600" />
                Comprobante de Retención 1% IVA (DTE-07)
              </CardTitle>
              <CardDescription>
                Emite y transmite el comprobante oficial de retención 1% IVA a proveedores (Grandes Contribuyentes).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Proveedor Registrado (opcional)</Label>
                  <Select
                    value={retSupplierId}
                    onValueChange={(id) => {
                      setRetSupplierId(id);
                      const s = suppliers.find((x) => x.id === id);
                      if (s) {
                        setRetSupplierName(s.name || '');
                        setRetSupplierNit(s.nit || '');
                        setRetSupplierNrc(s.nrc || '');
                        setRetSupplierEmail(s.email || '');
                      }
                    }}
                  >
                    <SelectTrigger className="h-10"><SelectValue placeholder="Elegir del directorio..." /></SelectTrigger>
                    <SelectContent>
                      {suppliers.map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Razón Social Proveedor *</Label>
                  <Input value={retSupplierName} onChange={(e) => setRetSupplierName(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">NIT</Label>
                    <Input value={retSupplierNit} onChange={(e) => setRetSupplierNit(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">NRC</Label>
                    <Input value={retSupplierNrc} onChange={(e) => setRetSupplierNrc(e.target.value)} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">No. CCF / Documento Retenido *</Label>
                  <Input value={retDocNum} onChange={(e) => setRetDocNum(e.target.value)} placeholder="DTE-03-..." />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Fecha del CCF</Label>
                  <Input type="date" value={retDocDate} onChange={(e) => setRetDocDate(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Monto Sujeto Gravado ($) *</Label>
                  <Input type="number" step="0.01" value={retBaseAmount} onChange={(e) => setRetBaseAmount(e.target.value)} placeholder="0.00" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">IVA Retenido 1% (Automático)</Label>
                  <div className="h-10 px-3 rounded-md border bg-teal-50/60 dark:bg-teal-950/30 flex items-center font-mono font-black text-teal-700 dark:text-teal-300">
                    ${retIva1.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t">
                <Button onClick={handleEmitRetention} disabled={submitting} className="bg-teal-600 hover:bg-teal-700 text-white">
                  {submitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                  Emitir DTE-07 e Imprimir PDF
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* SUB-PESTAÑA 3: DTE-11 EXPORTACIÓN (0% IVA) */}
        <TabsContent value="exportacion" className="mt-4">
          <Card className="border-sky-500/25">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Globe className="h-5 w-5 text-sky-600" />
                Factura de Exportación (DTE-11 · 0% IVA)
              </CardTitle>
              <CardDescription>
                Emisión opcional para clientes o exportaciones al exterior gravadas con 0% IVA (Código C3).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Importador / Cliente Extranjero *</Label>
                  <Input value={expName} onChange={(e) => setExpName(e.target.value)} placeholder="Nombre empresa extranjera" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Tax ID / Documento</Label>
                  <Input value={expDoc} onChange={(e) => setExpDoc(e.target.value)} placeholder="EXT-..." />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">País Destino</Label>
                  <Input value={expCountry} onChange={(e) => setExpCountry(e.target.value)} />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Dirección Exterior</Label>
                  <Input value={expAddress} onChange={(e) => setExpAddress(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Incoterm</Label>
                  <Select value={expIncoterm} onValueChange={setExpIncoterm}>
                    <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EXW - En fábrica">EXW - En fábrica</SelectItem>
                      <SelectItem value="FOB - Franco a bordo">FOB - Franco a bordo</SelectItem>
                      <SelectItem value="CIF - Costo, seguro y flete">CIF - Costo, seguro y flete</SelectItem>
                      <SelectItem value="FCA - Franco transportista">FCA - Franco transportista</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Forma de Pago</Label>
                  <Input value={expPayment} onChange={(e) => setExpPayment(e.target.value)} />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold uppercase text-muted-foreground">Ítems de Exportación (0% IVA)</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setExpItems((prev) => [...prev, { sku: `EXP-0${prev.length + 1}`, description: '', quantity: 1, unitPrice: 0 }])}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" /> Agregar Línea
                  </Button>
                </div>
                {expItems.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <Input className="col-span-2 h-9 text-xs font-mono" value={it.sku} onChange={(e) => setExpItems((p) => p.map((r, i) => (i === idx ? { ...r, sku: e.target.value } : r)))} />
                    <Input className="col-span-5 h-9 text-xs" placeholder="Descripción..." value={it.description} onChange={(e) => setExpItems((p) => p.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r)))} />
                    <Input type="number" min={1} className="col-span-2 h-9 text-xs text-center" value={it.quantity} onChange={(e) => setExpItems((p) => p.map((r, i) => (i === idx ? { ...r, quantity: Number(e.target.value) || 1 } : r)))} />
                    <Input type="number" step="0.01" min={0} className="col-span-2 h-9 text-xs text-right font-mono" placeholder="USD" value={it.unitPrice || ''} onChange={(e) => setExpItems((p) => p.map((r, i) => (i === idx ? { ...r, unitPrice: Number(e.target.value) || 0 } : r)))} />
                    <Button type="button" variant="ghost" size="icon" disabled={expItems.length <= 1} onClick={() => setExpItems((p) => p.filter((_, i) => i !== idx))} className="col-span-1 h-9 text-rose-500">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-3 border-t">
                <div className="text-sm font-black text-sky-700 dark:text-sky-300">
                  Total Exportación (0% IVA): <span className="font-mono">${expTotal.toFixed(2)} USD</span>
                </div>
                <Button onClick={handleEmitExport} disabled={submitting} className="bg-sky-600 hover:bg-sky-700 text-white">
                  {submitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                  Emitir DTE-11 e Imprimir PDF
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Historial de Documentos Especiales Emitidos */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <FileText className="h-4 w-4 text-indigo-600" />
            Historial de DTE Especiales Emitidos ({history.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">
              Aún no se han emitido Facturas de Sujeto Excluido (DTE-14), Retenciones (DTE-07) ni Exportaciones (DTE-11).
            </p>
          ) : (
            <div className="overflow-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>No. Control</TableHead>
                    <TableHead>Tercero / Receptor</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">PDF</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((rec) => (
                    <TableRow key={rec.id}>
                      <TableCell className="text-xs whitespace-nowrap">
                        {new Date(rec.createdAt).toLocaleDateString('es-SV')}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] font-bold">
                          {rec.tipoDte === '14'
                            ? 'DTE-14 FSE'
                            : rec.tipoDte === '07'
                            ? 'DTE-07 Ret. 1%'
                            : 'DTE-11 FEX'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-[11px] font-mono">{rec.numeroControl}</TableCell>
                      <TableCell className="text-xs font-medium">
                        <div>{rec.entityName}</div>
                        <div className="text-[10px] text-muted-foreground">{rec.entityDoc}</div>
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono font-bold">
                        ${Number(rec.total || 0).toFixed(2)}
                      </TableCell>
                      <TableCell>
                        <Badge className="bg-emerald-600 text-white text-[10px]">
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          {rec.estado}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => handleReprintRecord(rec)} className="h-7 text-xs">
                          <Printer className="h-3.5 w-3.5 mr-1" />
                          PDF
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
