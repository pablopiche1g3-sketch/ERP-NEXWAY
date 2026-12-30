'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Loader2,
  Lock,
  Mail,
  Printer,
  Receipt,
  Search,
  Send,
  Truck,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  buildInvoiceDocumentHtml,
  loadPrintBranding,
  printHtmlDocument,
} from '@/lib/print-engine';
import { sendDocumentEmailClient } from '@/lib/mail/client-mail';
import { sanitizeVisibleEmail } from '@/lib/session-operator';
import { verifySecurityPin } from '@/lib/credit-authorization';
import { logAuditEvent } from '@/lib/audit-trail';
import {
  loadInstitutionalInvoiceMeta,
  voidInstitutionalInvoice,
  type InstitutionalInvoiceMeta,
  type InstitutionalProjectRecord,
  type InstitutionalRemissionRecord,
} from '@/lib/institutional-flow';

interface InstitutionalInvoicesTabProps {
  projects: InstitutionalProjectRecord[];
  allSales: any[];
  remissions: InstitutionalRemissionRecord[];
  customers: any[];
  onRefresh?: () => Promise<void> | void;
  toast: (opts: any) => void;
}

export default function InstitutionalInvoicesTab({
  projects,
  allSales,
  remissions,
  customers,
  onRefresh,
  toast,
}: InstitutionalInvoicesTabProps) {
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [metaMap, setMetaMap] = useState<Record<string, InstitutionalInvoiceMeta>>({});
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);

  // Modal de Invalidación de Factura Institucional (con PIN + Motivo + Bitácora)
  const [voidingInvoice, setVoidingInvoice] = useState<any | null>(null);
  const [voidReasonType, setVoidReasonType] = useState('Error en información del DTE');
  const [voidReasonDetail, setVoidReasonDetail] = useState('');
  const [voidPin, setVoidPin] = useState('');
  const [voidNotifyCustomer, setVoidNotifyCustomer] = useState(true);
  const [voidNotifyEmail, setVoidNotifyEmail] = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);

  const handleConfirmVoidInvoice = async () => {
    if (!voidingInvoice) return;
    const cleanReason = voidReasonDetail.trim();
    if (cleanReason.length < 5) {
      toast({
        variant: 'destructive',
        title: 'Motivo requerido',
        description: 'Escribe una justificación breve (mínimo 5 caracteres) para la invalidación.',
      });
      return;
    }
    if (voidPin.trim().length < 4) {
      toast({
        variant: 'destructive',
        title: 'PIN requerido',
        description: 'Ingresa tu PIN de Seguridad Interno para autorizar la invalidación.',
      });
      return;
    }

    setVoidSubmitting(true);
    try {
      const pinCheck = await verifySecurityPin(voidPin);
      if (!pinCheck.valid) {
        toast({
          variant: 'destructive',
          title: 'PIN inválido',
          description: pinCheck.error || 'El PIN de autorización no es válido.',
        });
        return;
      }

      const approver = pinCheck.authorizedByName || pinCheck.authorizedByEmail || 'Autorizador PIN';
      const res = await voidInstitutionalInvoice({
        saleId: voidingInvoice.id,
        docNumber: voidingInvoice.docNumber || voidingInvoice.id,
        remissionCorrelative: voidingInvoice.remissionCorrelative || undefined,
        reasonType: voidReasonType,
        reasonDetail: cleanReason,
        approvedBy: approver,
      });

      if (!res.ok) {
        toast({
          variant: 'destructive',
          title: 'No se pudo invalidar',
          description: res.error || 'Error actualizando la factura institucional.',
        });
        return;
      }

      await logAuditEvent({
        module: 'INSTITUCIONAL',
        action: 'INVALIDACION_FACTURA',
        entity: voidingInvoice.docNumber || voidingInvoice.id,
        summary: `Factura institucional ${voidingInvoice.docNumber || ''} (${voidingInvoice.customerName}) INVALIDADA por ${approver}. Tipo: ${voidReasonType}. Motivo: ${cleanReason}${res.releasedRemission ? ` · Remisión liberada: ${res.releasedRemission}` : ''}`,
        userEmail: pinCheck.authorizedByEmail || approver,
        severity: 'WARNING',
        metadata: {
          saleId: voidingInvoice.id,
          docNumber: voidingInvoice.docNumber,
          projectName: voidingInvoice.projectName,
          total: Number(voidingInvoice.total || 0),
          reasonType: voidReasonType,
          reasonDetail: cleanReason,
          releasedRemission: res.releasedRemission || null,
        },
      }).catch(() => {});

      let mailNote = '';
      const targetEmail = voidNotifyEmail.trim();
      if (voidNotifyCustomer && targetEmail.includes('@')) {
        try {
          const mailItems =
            Array.isArray(voidingInvoice.cartItems) && voidingInvoice.cartItems.length > 0
              ? voidingInvoice.cartItems.map((it: any) => ({
                  sku: it.sku || 'INST',
                  name: it.name || it.description || it.sku || 'Ítem Institucional',
                  quantity: Number(it.quantity || it.qty || 1),
                  price: Number(it.price || it.unitPrice || 0),
                }))
              : [
                  {
                    sku: voidingInvoice.docNumber || 'INST',
                    name: voidingInvoice.concept || voidingInvoice.projectName || 'Factura Institucional',
                    quantity: 1,
                    price: Number(voidingInvoice.total || 0),
                  },
                ];
          const mailRes = await sendDocumentEmailClient({
            to: targetEmail,
            docCategory: 'DTE_VENTA',
            docType: 'INVALIDACION',
            docTypeLabel: 'Evento de Invalidación DTE Institucional (MH v2.0)',
            correlative: voidingInvoice.docNumber || voidingInvoice.id,
            customerName: voidingInvoice.customerName || 'Entidad Institucional',
            customerNit: voidingInvoice.customerNit || undefined,
            customerNrc: voidingInvoice.customerNrc || undefined,
            total: Number(voidingInvoice.total || 0),
            invalidationReason: `${voidReasonType} — ${cleanReason}`,
            customNote: `Invalidación de factura institucional ${voidingInvoice.docNumber || ''} (${voidingInvoice.projectName || ''}). Motivo: ${voidReasonType} — ${cleanReason}. Autorizado por: ${approver}.`,
            items: mailItems,
          });
          if (mailRes.ok && !mailRes.skipped) {
            mailNote = ` · Aviso enviado a ${targetEmail}`;
          }
        } catch {
          // No bloquea la invalidación si el correo falla
        }
      }

      toast({
        title: `Factura ${voidingInvoice.docNumber || ''} INVALIDADA ✓`,
        description: res.releasedRemission
          ? `Anulada correctamente y se liberó la remisión ${res.releasedRemission} para re-facturar si aplica.${mailNote}`
          : `Factura marcada como ANULADA y registrada en Bitácora.${mailNote}`,
      });

      setVoidingInvoice(null);
      setVoidReasonDetail('');
      setVoidPin('');
      setVoidNotifyEmail('');
      setSelectedInvoice(null);
      await loadInstitutionalInvoiceMeta().then(setMetaMap);
      await onRefresh?.();
    } finally {
      setVoidSubmitting(false);
    }
  };

  useEffect(() => {
    void loadInstitutionalInvoiceMeta().then(setMetaMap);
  }, [allSales.length]);

  const projectById = useMemo(() => {
    const map = new Map<string, InstitutionalProjectRecord>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const remissionByDoc = useMemo(() => {
    const map = new Map<string, InstitutionalRemissionRecord>();
    remissions.forEach((r) => {
      if (r.invoicedDocNumber) map.set(r.invoicedDocNumber.trim().toUpperCase(), r);
    });
    return map;
  }, [remissions]);

  const enrichedSales = useMemo(() => {
    return (allSales || []).map((s) => {
      const proj = projectById.get(s.projectId);
      const meta = metaMap[s.id] || metaMap[s.docNumber] || null;
      const linkedRem = s.docNumber
        ? remissionByDoc.get(String(s.docNumber).trim().toUpperCase())
        : undefined;
      const matchedCustomer = (customers || []).find(
        (c: any) =>
          String(c.name || '').trim().toLowerCase() ===
          String(s.customerName || proj?.customerName || '').trim().toLowerCase()
      );
      const cartItems = Array.isArray(s.cartItems) ? s.cartItems : [];
      return {
        ...s,
        projectName: proj?.name || 'Proyecto Institucional',
        purchaseOrder: proj?.purchaseOrder || '',
        customerName: s.customerName || proj?.customerName || 'Entidad Institucional',
        customerEmail: sanitizeVisibleEmail(s.customerEmail || matchedCustomer?.email),
        customerNit: meta?.customerNit || matchedCustomer?.nit || '',
        customerNrc: meta?.customerNrc || matchedCustomer?.nrc || '',
        customerAddress: meta?.customerAddress || matchedCustomer?.address || '',
        docType: meta?.docType || (matchedCustomer?.nrc ? 'CCF' : 'CF'),
        paymentMethod: meta?.paymentMethod || 'Credito',
        creditDays: meta?.creditDays || 30,
        ivaRetention1: Number(meta?.ivaRetention1 || 0),
        remissionCorrelative: meta?.remissionCorrelative || linkedRem?.correlative || '',
        voidedAt: meta?.voidedAt || null,
        voidedBy: meta?.voidedBy || null,
        voidReasonType: meta?.voidReasonType || null,
        voidReason: meta?.voidReason || null,
        cartItems,
      };
    });
  }, [allSales, projectById, metaMap, remissionByDoc, customers]);

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedSales.filter((s) => {
      if (projectFilter !== 'ALL' && s.projectId !== projectFilter) return false;
      if (statusFilter !== 'ALL' && String(s.status || 'COMPLETADA').toUpperCase() !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        String(s.docNumber || '').toLowerCase().includes(q) ||
        String(s.projectName || '').toLowerCase().includes(q) ||
        String(s.customerName || '').toLowerCase().includes(q) ||
        String(s.concept || '').toLowerCase().includes(q) ||
        String(s.remissionCorrelative || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedSales, search, projectFilter, statusFilter]);

  const kpis = useMemo(() => {
    const activeSales = filteredSales.filter(
      (s) => !['ANULADA', 'CANCELADA', 'INVALIDADA'].includes(String(s.status || '').toUpperCase())
    );
    const totalAmount = activeSales.reduce((acc, s) => acc + Number(s.total || 0), 0);
    const totalRetention = activeSales.reduce((acc, s) => acc + Number(s.ivaRetention1 || 0), 0);
    const distinctProjects = new Set(activeSales.map((s) => s.projectId).filter(Boolean)).size;
    return {
      count: activeSales.length,
      totalAmount,
      totalRetention,
      distinctProjects,
    };
  }, [filteredSales]);

  const handlePrintInvoice = async (inv: any, paperSize: 'letter' | '80mm') => {
    try {
      const branding = await loadPrintBranding('billing');
      const items =
        inv.cartItems.length > 0
          ? inv.cartItems.map((it: any) => ({
              sku: it.sku || 'INST',
              name: it.name || it.description || it.sku || 'Ítem Institucional',
              quantity: Number(it.quantity || it.qty || 1),
              price: Number(it.price || it.unitPrice || 0),
              unit: it.unit || 'UNID',
            }))
          : [
              {
                sku: inv.docNumber || 'INST',
                name: inv.concept || inv.items || inv.projectName,
                quantity: 1,
                price: Number(inv.total || 0),
              },
            ];

      const html = buildInvoiceDocumentHtml({
        branding,
        paperSize,
        correlative: inv.docNumber || 'INST-DOC',
        docType: inv.docType,
        customerName: inv.customerName,
        customerNit: inv.customerNit || undefined,
        customerNrc: inv.customerNrc || undefined,
        customerAddress: inv.customerAddress || undefined,
        customerEmail: inv.customerEmail || undefined,
        paymentMethod: inv.paymentMethod,
        creditDays: inv.paymentMethod === 'Credito' ? inv.creditDays : undefined,
        creditAmount: inv.paymentMethod === 'Credito' ? Math.max(0, Number(inv.total || 0) - Number(inv.ivaRetention1 || 0)) : 0,
        creditAuthReason: inv.concept || inv.projectName,
        ivaRetention1: Number(inv.ivaRetention1 || 0),
        total: Number(inv.total || 0),
        dateStr: inv.date || (inv.createdAt ? new Date(inv.createdAt).toLocaleDateString('es-SV') : undefined),
        items,
      });
      printHtmlDocument(html, `Factura_Institucional_${inv.docNumber || 'DTE'}`);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error imprimiendo factura',
        description: err?.message || 'No se pudo generar el documento.',
      });
    }
  };

  const handleResendEmail = async (inv: any) => {
    const email = sanitizeVisibleEmail(inv.customerEmail);
    if (!email || !email.includes('@')) {
      toast({
        variant: 'destructive',
        title: 'Cliente sin correo registrado',
        description: 'Registra el correo institucional del cliente en Directorio para enviar el DTE.',
      });
      return;
    }
    setSendingEmailId(inv.id);
    try {
      const items =
        inv.cartItems.length > 0
          ? inv.cartItems.map((it: any) => ({
              sku: it.sku || 'INST',
              name: it.name || it.description || it.sku || 'Ítem Institucional',
              quantity: Number(it.quantity || it.qty || 1),
              price: Number(it.price || it.unitPrice || 0),
            }))
          : [{ sku: inv.docNumber || 'INST', name: inv.concept || inv.projectName, quantity: 1, price: Number(inv.total || 0) }];

      await sendDocumentEmailClient({
        to: email,
        docCategory: 'DTE_VENTA',
        docType: inv.docType,
        docTypeLabel: inv.docType === 'CCF' ? 'Crédito Fiscal Institucional (DTE-03)' : 'Factura Institucional (DTE-01)',
        correlative: inv.docNumber || inv.id,
        customerName: inv.customerName,
        total: Number(inv.total || 0),
        items,
      });
      toast({
        title: 'Correo DTE enviado ✓',
        description: `Factura ${inv.docNumber} enviada a ${email}.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error enviando correo',
        description: err?.message || 'No se pudo despachar el correo.',
      });
    } finally {
      setSendingEmailId(null);
    }
  };

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = filteredSales.map((s) => ({
      Fecha: s.date || (s.createdAt ? String(s.createdAt).slice(0, 10) : ''),
      Documento: s.docNumber || '',
      Tipo: s.docType,
      Proyecto: s.projectName,
      OC: s.purchaseOrder,
      Cliente: s.customerName,
      Remision: s.remissionCorrelative,
      FormaPago: s.paymentMethod,
      Retencion1Pct: Number(s.ivaRetention1 || 0),
      TotalUSD: Number(s.total || 0),
      Estado: s.status || 'COMPLETADA',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Facturas_Institucionales');
    XLSX.writeFile(wb, `Facturas_Institucionales_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="rounded-2xl border-border bg-card p-4 shadow-sm">
          <span className="text-[10px] font-black uppercase text-muted-foreground">Facturas Emitidas</span>
          <p className="text-2xl font-black font-mono text-foreground mt-1">{kpis.count}</p>
        </Card>
        <Card className="rounded-2xl border-border bg-card p-4 shadow-sm">
          <span className="text-[10px] font-black uppercase text-muted-foreground">Total Facturado</span>
          <p className="text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
            ${kpis.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </Card>
        <Card className="rounded-2xl border-border bg-card p-4 shadow-sm">
          <span className="text-[10px] font-black uppercase text-muted-foreground">Retención IVA 1%</span>
          <p className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
            ${kpis.totalRetention.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </Card>
        <Card className="rounded-2xl border-border bg-card p-4 shadow-sm">
          <span className="text-[10px] font-black uppercase text-muted-foreground">Proyectos Facturados</span>
          <p className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">{kpis.distinctProjects}</p>
        </Card>
      </div>

      {/* Filtros y tabla */}
      <Card className="rounded-2xl border-border bg-card shadow-sm overflow-hidden">
        <CardHeader className="pb-3 border-b border-border/60">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-black flex items-center gap-2">
                <Receipt size={17} className="text-indigo-500" />
                Facturas Institucionales Realizadas
              </CardTitle>
              <CardDescription className="text-xs">
                Consulta, audita, reimprime en formato oficial (Ver. 3 / 80mm) y reenvía por correo todas las facturas emitidas por licitación.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              disabled={filteredSales.length === 0}
              className="h-9 rounded-xl text-xs font-bold gap-1.5"
            >
              <FileSpreadsheet size={14} className="text-emerald-600" /> Exportar Excel
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar documento, cliente, remisión o proyecto..."
                className="pl-9 h-9 text-xs rounded-xl"
              />
            </div>
            <Select value={projectFilter} onValueChange={setProjectFilter}>
              <SelectTrigger className="h-9 text-xs rounded-xl">
                <SelectValue placeholder="Filtrar por proyecto" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los proyectos ({projects.length})</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} {p.purchaseOrder ? `(${p.purchaseOrder})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 text-xs rounded-xl">
                <SelectValue placeholder="Estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los estados</SelectItem>
                <SelectItem value="COMPLETADA">Completadas</SelectItem>
                <SelectItem value="PENDIENTE">Pendientes</SelectItem>
                <SelectItem value="ANULADA">Anuladas</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredSales.length === 0 ? (
            <div className="py-16 text-center text-xs text-muted-foreground">
              No hay facturas institucionales que coincidan con los filtros seleccionados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead className="text-[10.5px] font-black uppercase">Fecha</TableHead>
                    <TableHead className="text-[10.5px] font-black uppercase">Documento</TableHead>
                    <TableHead className="text-[10.5px] font-black uppercase">Proyecto / Cliente</TableHead>
                    <TableHead className="text-[10.5px] font-black uppercase">Remisión</TableHead>
                    <TableHead className="text-right text-[10.5px] font-black uppercase">Total</TableHead>
                    <TableHead className="text-center text-[10.5px] font-black uppercase">Estado</TableHead>
                    <TableHead className="text-right text-[10.5px] font-black uppercase">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSales.map((inv) => {
                    const isVoided = ['ANULADA', 'CANCELADA', 'INVALIDADA'].includes(
                      String(inv.status || '').toUpperCase()
                    );
                    return (
                    <TableRow key={inv.id} className={`text-xs ${isVoided ? 'opacity-65 bg-rose-500/[0.03]' : ''}`}>
                      <TableCell className="font-mono text-[11px] whitespace-nowrap">
                        {inv.date || (inv.createdAt ? String(inv.createdAt).slice(0, 10) : '—')}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className={`font-mono font-black ${isVoided ? 'line-through text-rose-600 dark:text-rose-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
                          {inv.docNumber || 'S/N'}
                        </div>
                        <Badge variant="outline" className="text-[9px] mt-0.5">
                          {inv.docType} · {inv.paymentMethod}
                        </Badge>
                      </TableCell>
                      <TableCell className="min-w-[210px]">
                        <div className="font-bold text-foreground">{inv.customerName}</div>
                        <div className="text-[11px] text-muted-foreground truncate max-w-[280px]">
                          {inv.projectName}
                          {inv.purchaseOrder ? ` · OC ${inv.purchaseOrder}` : ''}
                        </div>
                        {isVoided && inv.voidReason && (
                          <div className="text-[10px] text-rose-600 dark:text-rose-400 truncate max-w-[280px] mt-0.5">
                            Motivo: {inv.voidReason} {inv.voidedBy ? `(${inv.voidedBy})` : ''}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {inv.remissionCorrelative ? (
                          <Badge variant="outline" className="font-mono text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 gap-1">
                            <Truck size={10} /> {inv.remissionCorrelative}
                          </Badge>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">Directa</span>
                        )}
                      </TableCell>
                      <TableCell className={`text-right font-mono font-black whitespace-nowrap ${isVoided ? 'line-through text-muted-foreground' : ''}`}>
                        ${Number(inv.total || 0).toFixed(2)}
                        {inv.ivaRetention1 > 0 && !isVoided && (
                          <div className="text-[9.5px] font-normal text-amber-600 dark:text-amber-400">
                            Ret. 1%: -${inv.ivaRetention1.toFixed(2)}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        {isVoided ? (
                          <Badge
                            variant="outline"
                            className="text-[9.5px] font-black border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-400 gap-1"
                          >
                            <Ban size={10} /> ANULADA
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-[9.5px] font-black border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 gap-1"
                          >
                            <CheckCircle2 size={10} /> {inv.status || 'COMPLETADA'}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedInvoice(inv)}
                            className="h-7 px-2 rounded-lg text-[10.5px] font-bold gap-1"
                          >
                            <Eye size={11} /> Ver
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handlePrintInvoice(inv, 'letter')}
                            className="h-7 px-2 rounded-lg text-[10.5px] font-bold gap-1"
                            title="Imprimir en hoja Carta Ver. 3"
                          >
                            <Printer size={11} /> Carta
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleResendEmail(inv)}
                            disabled={sendingEmailId === inv.id || isVoided}
                            className="h-7 px-2 rounded-lg text-[10.5px] font-bold gap-1"
                            title="Reenviar DTE por correo"
                          >
                            {sendingEmailId === inv.id ? <Send size={11} className="animate-pulse" /> : <Mail size={11} />}
                            DTE
                          </Button>
                          {!isVoided && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setVoidingInvoice(inv);
                                setVoidReasonType('Error en información del DTE');
                                setVoidReasonDetail('');
                                setVoidPin('');
                                const cleanEmail = sanitizeVisibleEmail(inv.customerEmail);
                                setVoidNotifyEmail(cleanEmail);
                                setVoidNotifyCustomer(Boolean(cleanEmail && cleanEmail.includes('@')));
                              }}
                              className="h-7 px-2 rounded-lg text-[10.5px] font-bold gap-1 border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                              title="Invalidar / Anular factura institucional con PIN"
                            >
                              <Ban size={11} /> Invalidar
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal de detalle de factura */}
      <Dialog open={Boolean(selectedInvoice)} onOpenChange={(o) => !o && setSelectedInvoice(null)}>
        <DialogContent className="max-w-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Receipt size={16} className="text-indigo-500" />
              Factura Institucional {selectedInvoice?.docNumber}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {selectedInvoice?.projectName} · {selectedInvoice?.customerName}
            </DialogDescription>
          </DialogHeader>

          {selectedInvoice && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-xl bg-muted/30 border border-border">
                <div>
                  <span className="text-[10px] text-muted-foreground block">Fecha</span>
                  <span className="font-mono font-bold">{selectedInvoice.date || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block">Tipo / Pago</span>
                  <span className="font-bold">{selectedInvoice.docType} · {selectedInvoice.paymentMethod}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block">Remisión Vinculada</span>
                  <span className="font-mono font-bold">{selectedInvoice.remissionCorrelative || 'Facturación directa'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block">NIT / NRC</span>
                  <span className="font-mono">{selectedInvoice.customerNit || '—'} / {selectedInvoice.customerNrc || '—'}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-[10px] text-muted-foreground block">Correo Receptor</span>
                  <span>{selectedInvoice.customerEmail || 'Sin correo registrado'}</span>
                </div>
              </div>

              <div className="border border-border rounded-xl overflow-hidden max-h-[260px] overflow-y-auto">
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="text-[10px] font-black">SKU</TableHead>
                      <TableHead className="text-[10px] font-black">Descripción</TableHead>
                      <TableHead className="text-right text-[10px] font-black">Cant.</TableHead>
                      <TableHead className="text-right text-[10px] font-black">P. Unit.</TableHead>
                      <TableHead className="text-right text-[10px] font-black">Subtotal</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedInvoice.cartItems.length > 0 ? (
                      selectedInvoice.cartItems.map((it: any, idx: number) => (
                        <TableRow key={it.id || idx} className="text-xs">
                          <TableCell className="font-mono text-[10.5px]">{it.sku || '—'}</TableCell>
                          <TableCell className="font-medium">{it.name || it.description || 'Ítem'}</TableCell>
                          <TableCell className="text-right font-mono">{Number(it.quantity || it.qty || 0)}</TableCell>
                          <TableCell className="text-right font-mono">${Number(it.price || it.unitPrice || 0).toFixed(2)}</TableCell>
                          <TableCell className="text-right font-mono font-bold">
                            ${(Number(it.quantity || it.qty || 0) * Number(it.price || it.unitPrice || 0)).toFixed(2)}
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={5} className="text-muted-foreground py-3">
                          {selectedInvoice.items || selectedInvoice.concept || 'Sin detalle desglosado'}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                <span className="font-bold text-foreground">Total Facturado (USD)</span>
                <span className="text-lg font-black font-mono text-indigo-600 dark:text-indigo-400">
                  ${Number(selectedInvoice.total || 0).toFixed(2)}
                </span>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setSelectedInvoice(null)}>
              Cerrar
            </Button>
            {selectedInvoice && (
              <>
                {!['ANULADA', 'CANCELADA', 'INVALIDADA'].includes(String(selectedInvoice.status || '').toUpperCase()) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setVoidingInvoice(selectedInvoice);
                      setVoidReasonType('Error en información del DTE');
                      setVoidReasonDetail('');
                      setVoidPin('');
                      const cleanEmail = sanitizeVisibleEmail(selectedInvoice.customerEmail);
                      setVoidNotifyEmail(cleanEmail);
                      setVoidNotifyCustomer(Boolean(cleanEmail && cleanEmail.includes('@')));
                    }}
                    className="border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 gap-1.5"
                  >
                    <Ban size={13} /> Invalidar Factura
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => handlePrintInvoice(selectedInvoice, '80mm')} className="gap-1.5">
                  <Printer size={13} /> Ticket 80mm
                </Button>
                <Button size="sm" onClick={() => handlePrintInvoice(selectedInvoice, 'letter')} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5">
                  <Printer size={13} /> Imprimir Carta Ver. 3
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Invalidación de Factura Institucional (con PIN y motivo obligatorio) */}
      <Dialog open={Boolean(voidingInvoice)} onOpenChange={(o) => !o && setVoidingInvoice(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <Ban size={17} /> Invalidar Factura {voidingInvoice?.docNumber}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Cliente: <strong>{voidingInvoice?.customerName}</strong> · Monto:{' '}
              <strong>${Number(voidingInvoice?.total || 0).toFixed(2)}</strong>. Quedará marcada como <strong>ANULADA</strong> y registrada en Bitácora.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div>
              <Label className="text-[10.5px] font-bold uppercase text-muted-foreground">Tipo de Invalidación (MH)</Label>
              <select
                value={voidReasonType}
                onChange={(e) => setVoidReasonType(e.target.value)}
                className="w-full mt-1 h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
              >
                <option value="Error en información del DTE">1. Error en información del DTE</option>
                <option value="Rescisión de la operación">2. Rescisión total de la operación</option>
                <option value="Devolución o cambio de ítems">3. Devolución / cambio de ítems</option>
                <option value="Otro">4. Otro motivo administrativo</option>
              </select>
            </div>
            <div>
              <Label className="text-[10.5px] font-bold uppercase text-muted-foreground">Justificación Obligatoria *</Label>
              <Input
                value={voidReasonDetail}
                onChange={(e) => setVoidReasonDetail(e.target.value)}
                placeholder="Ej. Error en número de OC o cantidad facturada..."
                className="h-9 mt-1 text-xs"
              />
            </div>
            <div className="p-2.5 rounded-xl bg-muted/35 border border-border space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-foreground">Notificar invalidación por correo al cliente</p>
                  <p className="text-[10px] text-muted-foreground">
                    Envía el aviso oficial con el comprobante PDF y el JSON del Evento de Invalidación (MH v2.0).
                  </p>
                </div>
                <Switch checked={voidNotifyCustomer} onCheckedChange={setVoidNotifyCustomer} />
              </div>
              {voidNotifyCustomer && (
                <Input
                  type="email"
                  value={voidNotifyEmail}
                  onChange={(e) => setVoidNotifyEmail(e.target.value)}
                  placeholder="correo@institucion.gob.sv"
                  className="h-8 text-xs rounded-lg"
                />
              )}
            </div>
            <div>
              <Label className="text-[10.5px] font-bold uppercase text-muted-foreground">PIN de Seguridad Interno *</Label>
              <Input
                type="password"
                value={voidPin}
                onChange={(e) => setVoidPin(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleConfirmVoidInvoice();
                }}
                placeholder="Ingrese PIN de autorización..."
                className="h-10 mt-1 font-mono tracking-widest"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setVoidingInvoice(null)} className="rounded-xl">
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={voidSubmitting || voidReasonDetail.trim().length < 5 || voidPin.trim().length < 4}
              onClick={handleConfirmVoidInvoice}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black gap-1.5"
            >
              {voidSubmitting ? <Loader2 size={13} className="animate-spin" /> : <Lock size={13} />}
              Confirmar Invalidación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
