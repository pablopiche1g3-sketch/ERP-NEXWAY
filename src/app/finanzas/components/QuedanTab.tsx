'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  DollarSign,
  Eye,
  FileText,
  Landmark,
  ListPlus,
  Loader2,
  Plus,
  Printer,
  Receipt,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { supabase } from '@/supabase/client';
import { useUser } from '@/supabase/use-user';
import { getSafeOperatorLabel } from '@/lib/session-operator';
import { useToast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { printHtmlDocument } from '@/lib/print-engine';

interface InvoiceItem {
  number: string;
  docType?: 'CCF' | 'FCF' | 'NC' | 'FSE';
  invoiceDate?: string;
  amount: number;
}

interface QuedanExtendedMeta {
  quedanNumber: string;
  supplierNit?: string;
  supplierNrc?: string;
  supplierPhone?: string;
  receptionDate: string;
  creditDays?: number;
  paymentMethod: string;
  bankAccount?: string;
  applyRetention1: boolean;
  retentionAmount: number;
  netPayable: number;
  receivedBy?: string;
  deliveredBy?: string;
  notes?: string;
  paidAt?: string;
  paymentReference?: string;
}

interface QuedanRecord {
  id: string;
  supplier: string;
  dueDate: string;
  invoices: InvoiceItem[];
  totalAmount: number;
  status: 'PENDIENTE' | 'PAGADO';
  createdAt: string;
  meta: QuedanExtendedMeta;
}

const META_CONFIG_KEY = 'quedan_extended_metadata';
const LOCAL_META_KEY = 'nexway_quedan_extended_meta';

function addDaysToIso(baseIso: string, days: number): string {
  const d = baseIso ? new Date(`${baseIso}T12:00:00`) : new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function getDaysUntilDue(dueDate: string): number {
  if (!dueDate) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDate}T00:00:00`);
  return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatSpanishLongDate(iso?: string): string {
  const raw = iso || new Date().toISOString().slice(0, 10);
  const d = raw.length === 10 ? new Date(`${raw}T12:00:00`) : new Date(raw);
  if (isNaN(d.getTime())) return raw;
  const months = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];
  return `${String(d.getDate()).padStart(2, '0')} de ${months[d.getMonth()]} de ${d.getFullYear()}`;
}

function formatStarAmount(amount: number): string {
  const numStr = Number(amount || 0).toFixed(2);
  const stars = '*'.repeat(Math.max(4, 14 - numStr.length));
  return `${stars}${numStr}`;
}

interface QuedanEntryRow {
  accountCode: string;
  accountName: string;
  concept: string;
  debit: number;
  credit: number;
}

async function resolveQuedanAccountingEntry(q: QuedanRecord): Promise<{
  partidaNumber: string;
  rows: QuedanEntryRow[];
}> {
  const firstInv = q.invoices?.[0];
  const rawDate = q.meta.receptionDate || new Date().toISOString().slice(0, 10);
  const monthPrefix = rawDate.slice(5, 7) || '01';
  const cleanNum = (q.meta.quedanNumber || '000001').replace(/\D/g, '').slice(-4).padStart(4, '0');
  let partidaNumber = `${monthPrefix}${cleanNum}`;

  const docRefs = (q.invoices || []).map((i) => i.number).filter(Boolean);
  const docSummary = docRefs.length > 0 ? docRefs.join(', ') : q.meta.quedanNumber;
  const docTypeLabel = firstInv?.docType || 'CCF';
  const dateDisplay = rawDate.split('-').reverse().join('/');
  const conceptBase = `Provisión ${docTypeLabel} - ${docSummary}; ${q.supplier}; ${dateDisplay}`;

  // Intentar buscar partida real vinculada en Libro Diario (`journal` + `journal_lines`)
  try {
    const searchTerm = firstInv?.number || q.meta.quedanNumber;
    if (searchTerm) {
      const { data: jRows } = await supabase
        .from('journal')
        .select('id, description, created_at')
        .ilike('description', `%${searchTerm}%`)
        .order('created_at', { ascending: false })
        .limit(1);

      const foundJournal = jRows?.[0];
      if (foundJournal?.id) {
        const { data: lines } = await supabase
          .from('journal_lines')
          .select('account_code, debit, credit')
          .eq('journal_id', foundJournal.id);

        if (lines && lines.length >= 2) {
          const { data: accounts } = await supabase
            .from('accounts')
            .select('code, name');
          const accMap = new Map<string, string>();
          for (const a of accounts || []) {
            if (a.code) accMap.set(String(a.code), String(a.name || a.code));
          }
          const mapped: QuedanEntryRow[] = lines.map((l: any) => ({
            accountCode: String(l.account_code || ''),
            accountName: accMap.get(String(l.account_code || '')) || `Cuenta ${l.account_code}`,
            concept: foundJournal.description || conceptBase,
            debit: Number(l.debit || 0),
            credit: Number(l.credit || 0),
          }));
          const sumD = mapped.reduce((s, r) => s + r.debit, 0);
          const sumC = mapped.reduce((s, r) => s + r.credit, 0);
          if (sumD > 0 && Math.abs(sumD - sumC) < 0.05) {
            return {
              partidaNumber: String(foundJournal.id).slice(-6).toUpperCase(),
              rows: mapped,
            };
          }
        }
      }
    }
  } catch {
    // Fallback a asiento automático estándar
  }

  // Asiento contable automático estándar El Salvador (cuadrado al centavo)
  const total = Number(q.totalAmount || 0);
  const retention = Number(q.meta.retentionAmount || 0);
  const netPayable = Number(q.meta.netPayable || Math.max(0, total - retention));
  const hasTaxDoc = (q.invoices || []).some((i) => !i.docType || i.docType === 'CCF');
  const netBase = hasTaxDoc ? Number((total / 1.13).toFixed(2)) : Number(total.toFixed(2));
  const ivaAmount = hasTaxDoc ? Number((total - netBase).toFixed(2)) : 0;

  const autoRows: QuedanEntryRow[] = [
    {
      accountCode: '2101',
      accountName: `Proveedores (${q.supplier})`,
      concept: conceptBase,
      debit: 0,
      credit: Number(netPayable.toFixed(2)),
    },
  ];

  if (retention > 0) {
    autoRows.push({
      accountCode: '2105',
      accountName: 'Retención 1% IVA por Pagar',
      concept: conceptBase,
      debit: 0,
      credit: Number(retention.toFixed(2)),
    });
  }

  autoRows.push({
    accountCode: '1105',
    accountName: 'Inventario / Compra de Materiales y Suministros',
    concept: conceptBase,
    debit: netBase,
    credit: 0,
  });

  if (ivaAmount > 0) {
    autoRows.push({
      accountCode: '1104',
      accountName: 'IVA Crédito Fiscal (13%)',
      concept: conceptBase,
      debit: ivaAmount,
      credit: 0,
    });
  }

  return { partidaNumber, rows: autoRows };
}

async function printOfficialQuedan(q: QuedanRecord, companyProfile: any) {
  const { partidaNumber, rows: entryRows } = await resolveQuedanAccountingEntry(q);
  const companyName = companyProfile?.nombreComercial || companyProfile?.razonSocial || 'ERP NEXWAY';
  const companyCity = (companyProfile?.municipality || companyProfile?.municipio || companyProfile?.city || 'SAN SALVADOR').toUpperCase();
  const logoUrl = companyProfile?.logoUrl || companyProfile?.logo_url || '';
  const receptionLong = formatSpanishLongDate(q.meta.receptionDate);
  const dueLong = formatSpanishLongDate(q.dueDate);
  const printedStamp = new Date().toLocaleString('es-SV', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const elaboratedBy = q.meta.receivedBy || 'Administración';
  const netAmount = Number(q.meta.netPayable || q.totalAmount || 0);
  const starTotal = formatStarAmount(netAmount);
  const isPaid = q.status === 'PAGADO';

  const invoicePillsHtml = (q.invoices || [])
    .map(
      (inv) => `
      <div class="inv-pill">
        <span class="inv-type">${inv.docType || 'CCF'}</span>
        <span class="inv-num"># ${inv.number}</span>
        <span class="inv-amt">$${Number(inv.amount || 0).toFixed(2)}</span>
      </div>`
    )
    .join('');

  const totalDebit = entryRows.reduce((s, r) => s + r.debit, 0);
  const totalCredit = entryRows.reduce((s, r) => s + r.credit, 0);
  const isBalancedEntry = Math.abs(totalDebit - totalCredit) < 0.02;

  const entryRowsHtml = entryRows
    .map(
      (r) => `
      <tr>
        <td style="width:68px;"><span class="acct-chip">${r.accountCode}</span></td>
        <td style="width:27%;font-weight:700;color:#0f172a;">${r.accountName}</td>
        <td style="font-size:8.6px;color:#475569;">${r.concept}</td>
        <td style="text-align:right;font-family:ui-monospace,Consolas,monospace;width:74px;font-weight:${r.debit > 0 ? '800' : '400'};color:${r.debit > 0 ? '#0f172a' : '#94a3b8'};">${r.debit > 0 ? `$${r.debit.toFixed(2)}` : '—'}</td>
        <td style="text-align:right;font-family:ui-monospace,Consolas,monospace;width:74px;font-weight:${r.credit > 0 ? '800' : '400'};color:${r.credit > 0 ? '#4338ca' : '#94a3b8'};">${r.credit > 0 ? `$${r.credit.toFixed(2)}` : '—'}</td>
      </tr>`
    )
    .join('');

  const accent = companyProfile?.accentColor || companyProfile?.accent_color || '#1b365d';
  const html = `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Quedan ${q.meta.quedanNumber}</title>
    <style>
      @page { size: letter portrait; margin: 9mm 10mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 9.5px; line-height: 1.35; background: #fff; }
      .slip-card { border: 1.2px solid #334155; border-top: 3.5px solid ${accent}; border-radius: 9px; overflow: hidden; background: #fff; }
      .hero { background: #f8fafc; border-bottom: 1.2px solid #cbd5e1; color: #0f172a; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
      .hero-eyebrow { font-size: 8px; text-transform: uppercase; letter-spacing: 0.8px; color: #475569; font-weight: 800; }
      .hero-title { font-size: 15px; font-weight: 900; color: ${accent}; margin: 1px 0; text-transform: uppercase; }
      .brand-logo { max-height: 38px; max-width: 175px; object-fit: contain; display: block; margin-bottom: 3px; }
      .hero-sub { font-size: 8.4px; color: #475569; }
      .hero-amt-box { background: ${accent}; border-radius: 8px; padding: 7px 12px; text-align: right; min-width: 175px; color: #fff; }
      .amt-lbl { font-size: 7.5px; text-transform: uppercase; color: rgba(255,255,255,0.82); font-weight: 800; letter-spacing: 0.5px; }
      .amt-big { font-family: Consolas, monospace; font-size: 16px; font-weight: 900; color: #fff; margin: 1px 0; }
      .amt-star { font-family: Consolas, monospace; font-size: 8px; color: rgba(255,255,255,0.88); }
      .slip-body { padding: 10px 14px 11px 14px; }
      .meta-row { display: grid; grid-template-columns: 1.35fr 1fr; gap: 8px; margin-bottom: 8px; }
      .info-tile { background: #fff; border: 1.1px solid #cbd5e1; border-top: 2.5px solid ${accent}; border-radius: 8px; padding: 7px 10px; }
      .tile-lbl { font-size: 7.5px; font-weight: 900; text-transform: uppercase; color: #334155; letter-spacing: 0.4px; margin-bottom: 3px; }
      .tile-main { font-size: 11px; font-weight: 900; color: #0f172a; }
      .tile-sub { font-size: 8.3px; color: #475569; margin-top: 2px; }
      .pill-bar { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
      .badge { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 7.8px; font-weight: 800; font-family: Consolas, monospace; }
      .b-indigo { background: #e2e8f0; color: #0f172a; }
      .b-slate { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }
      .b-amber { background: #fef3c7; color: #92400e; }
      .b-emerald { background: #d1fae5; color: #065f46; }
      .clause-bar { font-size: 8.6px; font-weight: 700; color: #334155; margin-bottom: 5px; }
      .inv-list { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 10px; }
      .inv-pill { display: inline-flex; align-items: center; gap: 6px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 7px; padding: 4px 8px; }
      .inv-type { background: ${accent}; color: #fff; font-size: 7.2px; font-weight: 900; padding: 1px 5px; border-radius: 4px; }
      .inv-num { font-family: Consolas, monospace; font-size: 8.8px; font-weight: 800; color: #0f172a; }
      .inv-amt { font-family: Consolas, monospace; font-size: 8.5px; font-weight: 800; color: #047857; }
      .sig-dual { display: grid; grid-template-columns: 1.2fr 1fr; gap: 14px; margin-top: 10px; }
      .sig-box { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 8px; padding: 6px 10px; }
      .sig-space { height: 22px; border-bottom: 1px dashed #64748b; margin-bottom: 3px; display: flex; align-items: flex-end; font-weight: 700; font-size: 9px; color: #0f172a; }
      .sig-lbl { font-size: 7.8px; font-weight: 800; color: #475569; text-transform: uppercase; }
      .cut-line { border-top: 1.5px dashed #94a3b8; margin: 13px 0; position: relative; text-align: center; }
      .cut-line span { background: #fff; padding: 0 10px; font-size: 7.8px; font-weight: 800; color: #64748b; position: relative; top: -6px; letter-spacing: 1px; }
      .acct-head { background: #f1f5f9; border-bottom: 1px solid #cbd5e1; padding: 7px 14px; display: flex; justify-content: space-between; align-items: center; }
      .acct-title { font-size: 10.5px; font-weight: 900; color: #0f172a; text-transform: uppercase; }
      .acct-chip { display: inline-block; font-family: Consolas, monospace; font-size: 8px; font-weight: 900; background: #f1f5f9; color: ${accent}; border: 1px solid #cbd5e1; padding: 1.5px 6px; border-radius: 5px; }
      table.journal { width: 100%; border-collapse: collapse; margin-top: 6px; font-variant-numeric: tabular-nums; border: 1px solid #cbd5e1; }
      table.journal thead th { background: ${accent}; color: #fff; padding: 5px 6px; font-size: 7.9px; text-transform: uppercase; letter-spacing: 0.4px; text-align: left; }
      table.journal tbody td { padding: 4.5px 6px; border-bottom: 1px solid #e2e8f0; font-size: 8.6px; vertical-align: top; }
      table.journal tbody tr:nth-child(even) td { background: #f8fafc; }
      .totals-row td { background: #eef2ff; border-top: 1.5px solid #6366f1; font-weight: 900; font-family: ui-monospace, Consolas, monospace; font-size: 9.2px; padding: 5px 6px; }
      .sig-triple { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
      .footer-mini { display: flex; justify-content: space-between; font-size: 7.5px; color: #94a3b8; margin-top: 6px; }
    </style>
  </head>
  <body>
    <!-- MITAD SUPERIOR: TALÓN MODERNO PARA EL PROVEEDOR -->
    <div class="slip-card">
      <div class="hero">
        <div>
          ${logoUrl ? `<img src="${logoUrl}" class="brand-logo" alt="Logo" />` : `<div class="hero-eyebrow">${companyName} · ERP NEXWAY</div>`}
          <div class="hero-title">COMPROBANTE DE QUEDAN</div>
          <div class="hero-sub">${companyCity}, ${receptionLong} &nbsp;·&nbsp; Talón para el Proveedor</div>
        </div>
        <div class="hero-amt-box">
          <div class="amt-lbl">Neto Programado a Pagar</div>
          <div class="amt-big">$${netAmount.toFixed(2)}</div>
          <div class="amt-star">POR: ${starTotal}</div>
        </div>
      </div>

      <div class="slip-body">
        <div class="meta-row">
          <div class="info-tile">
            <div class="tile-lbl">Proveedor / Beneficiario</div>
            <div class="tile-main">${q.supplier}</div>
            <div class="tile-sub">
              ${q.meta.supplierNit ? `NIT: ${q.meta.supplierNit}` : ''}${q.meta.supplierNrc ? ` · NRC: ${q.meta.supplierNrc}` : ''}
              ${q.meta.paymentMethod ? ` · ${q.meta.paymentMethod}` : ''}${q.meta.bankAccount ? ` (${q.meta.bankAccount})` : ''}
            </div>
          </div>
          <div class="info-tile">
            <div class="tile-lbl">Control y Vencimiento</div>
            <div class="pill-bar">
              <span class="badge b-indigo">QUEDAN: ${q.meta.quedanNumber}</span>
              <span class="badge b-slate">PARTIDA: ${partidaNumber}</span>
              <span class="badge ${isPaid ? 'b-emerald' : 'b-amber'}">${q.status}</span>
            </div>
            <div class="tile-sub" style="margin-top:5px;">
              <strong>Fecha de Pago:</strong> ${dueLong}
              ${q.meta.retentionAmount > 0 ? `<br/><span style="color:#b45309;font-weight:700;">Bruto $${q.totalAmount.toFixed(2)} · Ret. 1% -$${q.meta.retentionAmount.toFixed(2)}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="clause-bar">Para su revisión y pago <strong>QUEDAN</strong> en nuestro poder la(s) siguiente(s) Factura(s) / DTE:</div>
        <div class="inv-list">${invoicePillsHtml}</div>

        <div class="sig-dual">
          <div class="sig-box">
            <div class="sig-space"></div>
            <div class="sig-lbl">Firma de Recibido / Proveedor</div>
          </div>
          <div class="sig-box">
            <div class="sig-space">${elaboratedBy}</div>
            <div class="sig-lbl">Elaboró (Tesorería / Compras)</div>
          </div>
        </div>

        <div class="footer-mini">
          <span>ERP NEXWAY · ${companyName}</span>
          <span>Emitido: ${printedStamp}</span>
        </div>
      </div>
    </div>

    <div class="cut-line"><span>✂ CORTE AQUÍ — COPIA CONTABILIDAD Y ARCHIVO DE PÓLIZA</span></div>

    <!-- MITAD INFERIOR: COPIA CONTABLE MODERNA CON PARTIDA INTEGRADA -->
    <div class="slip-card">
      <div class="acct-head">
        <div>
          <div class="acct-title">${companyName} · Póliza Contable de Quedan</div>
          <div style="font-size:8px;color:#475569;">${companyCity}, ${receptionLong} &nbsp;·&nbsp; Proveedor: <strong>${q.supplier}</strong></div>
        </div>
        <div style="text-align:right;">
          <span class="badge b-indigo">QUEDAN ${q.meta.quedanNumber}</span>
          <span class="badge b-slate">PARTIDA ${partidaNumber}</span>
          <span class="badge ${isBalancedEntry ? 'b-emerald' : 'b-amber'}">${isBalancedEntry ? '✓ CUADRADA' : 'REVISAR'}</span>
        </div>
      </div>

      <div class="slip-body">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:8.5px;color:#334155;">
          <span><strong>Documentos amparados:</strong> ${(q.invoices || []).map((i) => `#${i.number}`).join(', ')}</span>
          <span><strong>Pagar el:</strong> ${dueLong} &nbsp;·&nbsp; <strong style="font-family:monospace;">$${netAmount.toFixed(2)}</strong></span>
        </div>

        <table class="journal">
          <thead>
            <tr>
              <th>Cuenta</th>
              <th>Nombre de Cuenta</th>
              <th>Concepto / Referencia</th>
              <th style="text-align:right;">Debe</th>
              <th style="text-align:right;">Haber</th>
            </tr>
          </thead>
          <tbody>
            ${entryRowsHtml}
            <tr class="totals-row">
              <td colspan="3" style="text-align:right;padding-right:10px;">TOTALES PARTIDA:</td>
              <td style="text-align:right;">$${totalDebit.toFixed(2)}</td>
              <td style="text-align:right;color:#3730a3;">$${totalCredit.toFixed(2)}</td>
            </tr>
          </tbody>
        </table>

        ${q.meta.notes ? `<div style="margin-top:6px;padding:4px 8px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:8.2px;color:#92400e;"><strong>Observaciones:</strong> ${q.meta.notes}</div>` : ''}

        <div class="sig-triple">
          <div class="sig-box">
            <div class="sig-space">${elaboratedBy}</div>
            <div class="sig-lbl">Elaborado por</div>
          </div>
          <div class="sig-box">
            <div class="sig-space"></div>
            <div class="sig-lbl">Revisado por</div>
          </div>
          <div class="sig-box">
            <div class="sig-space"></div>
            <div class="sig-lbl">Autorizado por</div>
          </div>
        </div>
      </div>
    </div>
  </body>
  </html>`;

  printHtmlDocument(html, `Quedan ${q.meta.quedanNumber}`);
}

export default function QuedanTab() {
  const { toast } = useToast();
  const { user } = useUser();

  const todayIso = new Date().toISOString().slice(0, 10);

  // Listas cargadas
  const [quedans, setQuedans] = useState<QuedanRecord[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [companyProfile, setCompanyProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Filtros historial
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'PENDIENTE' | 'VENCIDO' | 'PAGADO'>('all');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [supplierPopoverOpen, setSupplierPopoverOpen] = useState(false);

  // Modal de detalle y pago
  const [selectedQuedan, setSelectedQuedan] = useState<QuedanRecord | null>(null);
  const [paymentRefInput, setPaymentRefInput] = useState('');

  // Formulario de Emisión Completo
  const [quedanNumber, setQuedanNumber] = useState('');
  const [supplier, setSupplier] = useState('');
  const [supplierNit, setSupplierNit] = useState('');
  const [supplierNrc, setSupplierNrc] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [receptionDate, setReceptionDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(addDaysToIso(todayIso, 30));
  const [paymentMethod, setPaymentMethod] = useState('Transferencia Bancaria');
  const [bankAccount, setBankAccount] = useState('');
  const [applyRetention1, setApplyRetention1] = useState(false);
  const [receivedBy, setReceivedBy] = useState('');
  const [deliveredBy, setDeliveredBy] = useState('');
  const [notes, setNotes] = useState('');

  // Facturas dentro del Quedan
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [supplierPurchases, setSupplierPurchases] = useState<any[]>([]);
  const [currentDocType, setCurrentDocType] = useState<'CCF' | 'FCF' | 'NC' | 'FSE'>('CCF');
  const [currentInvoiceNum, setCurrentInvoiceNum] = useState('');
  const [currentInvoiceDate, setCurrentInvoiceDate] = useState(todayIso);
  const [currentInvoiceAmount, setCurrentInvoiceAmount] = useState<string>('');

  useEffect(() => {
    if (user?.email && !receivedBy) {
      setReceivedBy(getSafeOperatorLabel(user.email, 'Tesorería / Administración'));
    }
  }, [user]);

  const loadMetaMap = async (): Promise<Record<string, QuedanExtendedMeta>> => {
    let localMeta: Record<string, QuedanExtendedMeta> = {};
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(LOCAL_META_KEY);
        if (raw) localMeta = JSON.parse(raw);
      } catch {}
    }
    try {
      const { data } = await supabase.from('system_config').select('value').eq('key', META_CONFIG_KEY).maybeSingle();
      const remoteMeta = data?.value && typeof data.value === 'object' ? (data.value as Record<string, QuedanExtendedMeta>) : {};
      return { ...localMeta, ...remoteMeta };
    } catch {
      return localMeta;
    }
  };

  const saveMetaEntry = async (id: string, entry: QuedanExtendedMeta) => {
    const current = await loadMetaMap();
    const updated = { ...current, [id]: entry };
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(LOCAL_META_KEY, JSON.stringify(updated));
      } catch {}
    }
    await supabase
      .from('system_config')
      .upsert({ key: META_CONFIG_KEY, value: updated}, { onConflict: 'key' });
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [qRes, supRes, purchRes, compRes, metaMap] = await Promise.all([
        supabase.from('quedan').select('*').order('created_at', { ascending: false }),
        supabase.from('suppliers').select('*').order('name').limit(200),
        supabase.from('purchases').select('*').order('created_at', { ascending: false }).limit(300),
        supabase.from('system_config').select('value').eq('key', 'company_profile').maybeSingle(),
        loadMetaMap()
      ]);

      if (qRes.error) throw qRes.error;
      const supList = supRes.data || [];
      setSuppliers(supList);
      const supNameById: Record<string, string> = {};
      supList.forEach((s: any) => {
        if (s?.id && s?.name) supNameById[s.id] = s.name;
      });
      if (purchRes.data) {
        setSupplierPurchases(
          purchRes.data.map((p: any) => ({
            ...p,
            supplier_name:
              p.supplier_name ||
              p.supplier ||
              (p.supplier_id ? supNameById[p.supplier_id] : '') ||
              '',
          }))
        );
      }
      if (compRes.data?.value) setCompanyProfile(compRes.data.value);

      const list: QuedanRecord[] = (qRes.data || []).map((q: any, idx: number) => {
        const total = parseFloat(q.total_amount) || 0;
        const storedMeta = metaMap[q.id];
        const fallbackNum = `QDN-${new Date(q.created_at || Date.now()).getFullYear()}-${String((qRes.data?.length || 1) - idx).padStart(4, '0')}`;
        const meta: QuedanExtendedMeta = storedMeta || {
          quedanNumber: fallbackNum,
          receptionDate: q.created_at ? String(q.created_at).slice(0, 10) : todayIso,
          paymentMethod: 'Transferencia Bancaria',
          applyRetention1: false,
          retentionAmount: 0,
          netPayable: total
        };

        return {
          id: q.id,
          supplier: q.supplier || 'Sin proveedor',
          dueDate: q.due_date || '',
          invoices: Array.isArray(q.invoices) ? q.invoices : [],
          totalAmount: total,
          status: q.status === 'PAGADO' ? 'PAGADO' : 'PENDIENTE',
          createdAt: q.created_at,
          meta
        };
      });

      setQuedans(list);

      // Sugerir siguiente correlativo
      const nextNum = `QDN-${new Date().getFullYear()}-${String(list.length + 1).padStart(4, '0')}`;
      setQuedanNumber((prev) => prev || nextNum);
    } catch (e) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo sincronizar el historial de Quedan.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const addInvoiceToList = () => {
    const amount = parseFloat(currentInvoiceAmount) || 0;
    if (!currentInvoiceNum.trim() || amount <= 0) {
      toast({ variant: 'destructive', title: 'Datos incompletos', description: 'Ingrese número de documento y monto mayor a $0.' });
      return;
    }

    setInvoices((prev) => [
      ...prev,
      {
        number: currentInvoiceNum.trim(),
        docType: currentDocType,
        invoiceDate: currentInvoiceDate || todayIso,
        amount
      }
    ]);
    setCurrentInvoiceNum('');
    setCurrentInvoiceAmount('');
  };

  const removeInvoiceFromList = (index: number) => {
    setInvoices((prev) => prev.filter((_, i) => i !== index));
  };

  const totalAmount = useMemo(() => invoices.reduce((acc, inv) => acc + inv.amount, 0), [invoices]);

  const retentionAmount = useMemo(() => {
    if (!applyRetention1) return 0;
    const gravado = totalAmount / 1.13;
    if (gravado < 100) return 0;
    return Number((gravado * 0.01).toFixed(2));
  }, [applyRetention1, totalAmount]);

  const netPayable = useMemo(() => Math.max(0, Number((totalAmount - retentionAmount).toFixed(2))), [totalAmount, retentionAmount]);

  const handleCreateQuedan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplier.trim() || !dueDate || invoices.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Faltan datos',
        description: 'Debe ingresar proveedor, fecha de pago programada y al menos una factura.'
      });
      return;
    }

    setIsSaving(true);
    try {
      const dbPayload = {
        supplier: supplier.trim(),
        due_date: dueDate,
        invoices,
        total_amount: Number(totalAmount.toFixed(2)),
        status: 'PENDIENTE'
      };

      const { data: inserted, error } = await supabase.from('quedan').insert(dbPayload).select('id').single();
      if (error) throw error;

      const finalNumber = quedanNumber.trim() || `QDN-${new Date().getFullYear()}-${String(quedans.length + 1).padStart(4, '0')}`;
      if (inserted?.id) {
        await saveMetaEntry(inserted.id, {
          quedanNumber: finalNumber,
          supplierNit: supplierNit.trim() || undefined,
          supplierNrc: supplierNrc.trim() || undefined,
          supplierPhone: supplierPhone.trim() || undefined,
          receptionDate: receptionDate || todayIso,
          paymentMethod,
          bankAccount: bankAccount.trim() || undefined,
          applyRetention1,
          retentionAmount,
          netPayable,
          receivedBy: receivedBy.trim() || undefined,
          deliveredBy: deliveredBy.trim() || undefined,
          notes: notes.trim() || undefined
        });
      }

      toast({
        title: `Quedan ${finalNumber} Emitido`,
        description: `Neto a pagar: $${netPayable.toFixed(2)} programado para el ${dueDate}.`
      });

      setSupplier('');
      setSupplierNit('');
      setSupplierNrc('');
      setSupplierPhone('');
      setBankAccount('');
      setDeliveredBy('');
      setNotes('');
      setApplyRetention1(false);
      setInvoices([]);
      setQuedanNumber(`QDN-${new Date().getFullYear()}-${String(quedans.length + 2).padStart(4, '0')}`);

      await loadData();
    } catch (error: any) {
      console.error(error);
      toast({ variant: 'destructive', title: 'Error', description: error?.message || 'No se pudo registrar el Quedan.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleMarkPaidOrPending = async (q: QuedanRecord, refPago?: string) => {
    const nextStatus = q.status === 'PENDIENTE' ? 'PAGADO' : 'PENDIENTE';
    try {
      const { error } = await supabase.from('quedan').update({ status: nextStatus }).eq('id', q.id);
      if (error) throw error;

      await saveMetaEntry(q.id, {
        ...q.meta,
        paidAt: nextStatus === 'PAGADO' ? new Date().toISOString() : undefined,
        paymentReference: nextStatus === 'PAGADO' ? refPago?.trim() || q.meta.paymentReference : undefined
      });

      if (nextStatus === 'PAGADO') {
        const payAmt = Number(q.meta?.netPayable || q.totalAmount || 0);
        if (payAmt > 0) {
          try {
            await postDoubleEntryJournal({
              description: `Liquidación Quedan [${q.meta.quedanNumber}] · ${q.supplier}${refPago?.trim() ? ` | Ref: ${refPago.trim()}` : ''}`,
              amount: payAmt,
              type: 'Avanzado',
              lines: [
                { account_code: '2101', account_name: `Proveedores (${q.supplier})`, debit: payAmt, credit: 0 },
                { account_code: '1102', account_name: 'Bancos e Instituciones Financieras', debit: 0, credit: payAmt },
              ],
            });
          } catch {
            // non-blocking
          }
        }
      }

      toast({
        title: nextStatus === 'PAGADO' ? 'Quedan Liquidado / Pagado' : 'Quedan Reabierto como Pendiente',
        description: `${q.meta.quedanNumber} — ${q.supplier}`
      });

      setSelectedQuedan(null);
      setPaymentRefInput('');
      await loadData();
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo actualizar el estado del Quedan.' });
    }
  };

  const handleDeleteQuedan = async (q: QuedanRecord) => {
    if (!window.confirm(`¿Eliminar el Quedan ${q.meta.quedanNumber} de ${q.supplier}?`)) return;
    try {
      const { error } = await supabase.from('quedan').delete().eq('id', q.id);
      if (error) throw error;
      toast({ title: 'Quedan Eliminado' });
      if (selectedQuedan?.id === q.id) setSelectedQuedan(null);
      await loadData();
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo eliminar el Quedan.' });
    }
  };

  // KPIs
  const kpis = useMemo(() => {
    let pendingTotal = 0;
    let overdueTotal = 0;
    let dueSoonTotal = 0;
    let paidTotal = 0;
    let overdueCount = 0;

    quedans.forEach((q) => {
      const net = q.meta.netPayable ?? q.totalAmount;
      if (q.status === 'PAGADO') {
        paidTotal += net;
      } else {
        pendingTotal += net;
        const days = getDaysUntilDue(q.dueDate);
        if (days < 0) {
          overdueTotal += net;
          overdueCount++;
        } else if (days <= 7) {
          dueSoonTotal += net;
        }
      }
    });

    return { pendingTotal, overdueTotal, dueSoonTotal, paidTotal, overdueCount };
  }, [quedans]);

  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    if (!q) return suppliers.slice(0, 25);
    return suppliers
      .filter((s) => (s.name || '').toLowerCase().includes(q) || (s.nit || '').toLowerCase().includes(q))
      .slice(0, 25);
  }, [suppliers, supplierSearch]);

  const filteredQuedans = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return quedans.filter((item) => {
      if (statusFilter === 'PENDIENTE' && item.status !== 'PENDIENTE') return false;
      if (statusFilter === 'PAGADO' && item.status !== 'PAGADO') return false;
      if (statusFilter === 'VENCIDO' && !(item.status === 'PENDIENTE' && getDaysUntilDue(item.dueDate) < 0)) return false;

      if (!q) return true;
      return (
        item.supplier.toLowerCase().includes(q) ||
        item.meta.quedanNumber.toLowerCase().includes(q) ||
        (item.meta.supplierNit || '').toLowerCase().includes(q) ||
        item.invoices.some((inv) => (inv.number || '').toLowerCase().includes(q))
      );
    });
  }, [quedans, searchTerm, statusFilter]);

  return (
    <div className="space-y-6">
      {/* KPIs DE TESORERÍA QUEDAN */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bg-card border-border rounded-2xl shadow-sm">
          <CardContent className="p-4">
            <div className="text-[10px] font-bold uppercase text-muted-foreground">Pendiente por Pagar</div>
            <div className="text-xl font-black text-foreground font-mono mt-1">${kpis.pendingTotal.toFixed(2)}</div>
          </CardContent>
        </Card>
        <Card className="bg-card border-rose-500/30 rounded-2xl shadow-sm">
          <CardContent className="p-4">
            <div className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400 flex items-center gap-1">
              <AlertTriangle size={12} /> Vencidos ({kpis.overdueCount})
            </div>
            <div className="text-xl font-black text-rose-600 dark:text-rose-400 font-mono mt-1">${kpis.overdueTotal.toFixed(2)}</div>
          </CardContent>
        </Card>
        <Card className="bg-card border-amber-500/30 rounded-2xl shadow-sm">
          <CardContent className="p-4">
            <div className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">Por Vencer (≤ 7 días)</div>
            <div className="text-xl font-black text-amber-600 dark:text-amber-400 font-mono mt-1">${kpis.dueSoonTotal.toFixed(2)}</div>
          </CardContent>
        </Card>
        <Card className="bg-card border-emerald-500/30 rounded-2xl shadow-sm">
          <CardContent className="p-4">
            <div className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">Liquidados / Pagados</div>
            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">${kpis.paidTotal.toFixed(2)}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* PANEL IZQUIERDO: EMISIÓN COMPLETA DE QUEDAN */}
        <div className="lg:col-span-5">
          <Card className="bg-card border-border rounded-2xl overflow-hidden shadow-sm">
            <CardHeader className="bg-purple-700 text-white p-5">
              <div className="flex justify-between items-center gap-2">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Plus size={18} className="text-purple-200" />
                  Emisión de Quedan
                </CardTitle>
                <Badge className="bg-purple-500/80 text-white border-purple-300/40 font-mono text-[11px]">
                  {quedanNumber}
                </Badge>
              </div>
              <CardDescription className="text-purple-100 text-xs">
                Agrupa facturas CCF/FCF de un proveedor con plazo, retención 1% IVA y comprobante imprimible.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5 space-y-4">
              <form onSubmit={handleCreateQuedan} className="space-y-4">
                {/* Correlativo + Proveedor */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-4 space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">No. Quedan</Label>
                    <Input
                      value={quedanNumber}
                      onChange={(e) => setQuedanNumber(e.target.value)}
                      className="h-9 text-xs font-mono font-bold"
                    />
                  </div>

                  <div className="sm:col-span-8 space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Proveedor *</Label>
                    <div className="flex gap-1.5">
                      <Input
                        placeholder="Razón social del proveedor..."
                        value={supplier}
                        onChange={(e) => setSupplier(e.target.value)}
                        className="h-9 text-xs font-semibold"
                      />
                      <Popover open={supplierPopoverOpen} onOpenChange={setSupplierPopoverOpen}>
                        <PopoverTrigger asChild>
                          <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" title="Elegir proveedor del directorio">
                            <Building2 size={14} />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-72 p-0 bg-popover border-border" align="end">
                          <div className="p-2 border-b border-border">
                            <Input
                              placeholder="Buscar proveedor..."
                              value={supplierSearch}
                              onChange={(e) => setSupplierSearch(e.target.value)}
                              className="h-8 text-xs"
                            />
                          </div>
                          <ScrollArea className="h-44">
                            {filteredSuppliers.length === 0 ? (
                              <div className="p-4 text-center text-xs text-muted-foreground">Sin proveedores registrados</div>
                            ) : (
                              filteredSuppliers.map((sup) => (
                                <button
                                  key={sup.id}
                                  type="button"
                                  onClick={() => {
                                    setSupplier(sup.name || '');
                                    setSupplierNit(sup.nit || '');
                                    setSupplierNrc(sup.nrc || '');
                                    setSupplierPhone(sup.phone || '');
                                    setSupplierPopoverOpen(false);
                                  }}
                                  className="w-full text-left px-3 py-2 hover:bg-muted/60 border-b border-border/50 text-xs"
                                >
                                  <div className="font-bold text-foreground truncate">{sup.name}</div>
                                  <div className="text-[10px] text-muted-foreground font-mono">
                                    {sup.nit ? `NIT: ${sup.nit}` : 'Proveedor'} {sup.nrc ? `• NRC: ${sup.nrc}` : ''}
                                  </div>
                                </button>
                              ))
                            )}
                          </ScrollArea>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>
                </div>

                {/* NIT, NRC, Teléfono */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">NIT</Label>
                    <Input placeholder="Opcional" value={supplierNit} onChange={(e) => setSupplierNit(e.target.value)} className="h-8 text-xs font-mono" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">NRC</Label>
                    <Input placeholder="Opcional" value={supplierNrc} onChange={(e) => setSupplierNrc(e.target.value)} className="h-8 text-xs font-mono" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Teléfono</Label>
                    <Input placeholder="Opcional" value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} className="h-8 text-xs" />
                  </div>
                </div>

                {/* Fechas y Plazo Rápido */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha Recepción</Label>
                    <Input
                      type="date"
                      value={receptionDate}
                      onChange={(e) => setReceptionDate(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha de Pago *</Label>
                    <Input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="h-9 text-xs font-semibold"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground mr-1">Plazo rápido:</span>
                  {[15, 30, 45, 60].map((d) => (
                    <Button
                      key={d}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDueDate(addDaysToIso(receptionDate, d))}
                      className="h-6 text-[10px] px-2 rounded-lg"
                    >
                      +{d} días
                    </Button>
                  ))}
                </div>

                {/* Forma de Pago y Banco */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Forma de Pago</Label>
                    <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Transferencia Bancaria" className="text-xs">Transferencia Bancaria</SelectItem>
                        <SelectItem value="Cheque" className="text-xs">Cheque</SelectItem>
                        <SelectItem value="Depósito en Cuenta" className="text-xs">Depósito en Cuenta</SelectItem>
                        <SelectItem value="Efectivo" className="text-xs">Efectivo</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Banco / Cuenta</Label>
                    <Input
                      placeholder="Ej. Agrícola #00123..."
                      value={bankAccount}
                      onChange={(e) => setBankAccount(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                {/* Facturas incluidas */}
                <div className="p-3.5 rounded-xl bg-muted/30 border border-border space-y-3">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground block">
                    Facturas / Documentos a Incluir ({invoices.length})
                  </Label>

                  {/* Selector rápido de facturas registradas SOLO cuando ya se eligió proveedor */}
                  {(() => {
                    const supNorm = supplier.trim().toLowerCase();
                    if (!supNorm) {
                      return (
                        <div className="p-2.5 rounded-lg bg-background/60 border border-dashed border-border text-[11px] text-muted-foreground">
                          Selecciona o escribe un proveedor arriba para cargar únicamente sus facturas registradas.
                        </div>
                      );
                    }
                    const matchingPurchases = supplierPurchases.filter((p) => {
                      const pName = String(p.supplier_name || p.supplier || '').toLowerCase();
                      return pName && (pName.includes(supNorm) || supNorm.includes(pName));
                    });

                    if (matchingPurchases.length === 0) return null;
                    return (
                      <div className="p-2.5 rounded-lg bg-background border border-indigo-500/25 space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                          <span>
                            Facturas registradas de {supplier} ({matchingPurchases.length})
                          </span>
                          <span className="font-normal normal-case text-muted-foreground">Clic para incluir</span>
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                          {matchingPurchases.slice(0, 20).map((p: any) => {
                            const docNum = String(p.invoice_number || p.document_number || p.correlative || p.id).slice(0, 32);
                            const docAmount = Number(p.total || p.amount || 0);
                            const docDate = String(p.purchase_date || p.created_at || todayIso).slice(0, 10);
                            const alreadyAdded = invoices.some((inv) => inv.number === docNum);
                            return (
                              <div
                                key={p.id}
                                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-muted/40 hover:bg-muted text-[11px]"
                              >
                                <div className="min-w-0 flex-1">
                                  <span className="font-mono font-bold text-foreground">{docNum}</span>
                                  <span className="text-muted-foreground ml-1.5 text-[10px]">
                                    {!supNorm && (p.supplier_name || p.supplier) ? `${p.supplier_name || p.supplier} · ` : ''}
                                    {docDate}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                    ${docAmount.toFixed(2)}
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={alreadyAdded ? 'secondary' : 'default'}
                                    disabled={alreadyAdded}
                                    onClick={() => {
                                      if (!supplier.trim() && (p.supplier_name || p.supplier)) {
                                        setSupplier(p.supplier_name || p.supplier);
                                      }
                                      setInvoices((prev) => [
                                        ...prev,
                                        {
                                          number: docNum,
                                          docType: (p.doc_type === 'FCF' || p.doc_type === 'FSE' || p.doc_type === 'NC' ? p.doc_type : 'CCF'),
                                          date: docDate,
                                          amount: docAmount,
                                        },
                                      ]);
                                    }}
                                    className="h-6 px-2 text-[10px] font-bold"
                                  >
                                    {alreadyAdded ? '✓ Incluida' : '+ Incluir'}
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                  <div className="grid grid-cols-12 gap-1.5">
                    <div className="col-span-3">
                      <Select value={currentDocType} onValueChange={(v: any) => setCurrentDocType(v)}>
                        <SelectTrigger className="h-8 text-[11px] bg-background">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="CCF" className="text-xs">CCF</SelectItem>
                          <SelectItem value="FCF" className="text-xs">FCF</SelectItem>
                          <SelectItem value="FSE" className="text-xs">FSE</SelectItem>
                          <SelectItem value="NC" className="text-xs">NC</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-5">
                      <Input
                        placeholder="No. Doc / Control"
                        value={currentInvoiceNum}
                        onChange={(e) => setCurrentInvoiceNum(e.target.value)}
                        className="h-8 text-xs font-mono bg-background"
                      />
                    </div>
                    <div className="col-span-4">
                      <Input
                        type="date"
                        value={currentInvoiceDate}
                        onChange={(e) => setCurrentInvoiceDate(e.target.value)}
                        className="h-8 text-[11px] bg-background"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={13} />
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="Monto factura ($)"
                        value={currentInvoiceAmount}
                        onChange={(e) => setCurrentInvoiceAmount(e.target.value)}
                        className="h-8 pl-7 text-xs font-bold font-mono bg-background"
                      />
                    </div>
                    <Button type="button" size="sm" variant="secondary" onClick={addInvoiceToList} className="h-8 text-xs gap-1 px-3">
                      <ListPlus size={14} /> Agregar
                    </Button>
                  </div>

                  {invoices.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-border">
                      {invoices.map((inv, index) => (
                        <div key={`${inv.number}-${index}`} className="flex justify-between items-center bg-card px-2.5 py-1.5 rounded-lg border border-border text-xs">
                          <div className="min-w-0">
                            <span className="font-bold text-purple-600 dark:text-purple-400 mr-1.5">[{inv.docType || 'CCF'}]</span>
                            <span className="font-mono font-semibold">{inv.number}</span>
                            {inv.invoiceDate && <span className="text-[10px] text-muted-foreground ml-2">{inv.invoiceDate}</span>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono font-bold">${inv.amount.toFixed(2)}</span>
                            <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-rose-500" onClick={() => removeInvoiceFromList(index)}>
                              <Trash2 size={12} />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Retención 1% IVA + Responsables */}
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <ShieldCheck size={14} /> Aplicar Retención 1% IVA
                    </div>
                    <p className="text-[10px] text-amber-800/80 dark:text-amber-200/80">
                      Descuenta 1% sobre subtotal gravado (≥ $100)
                    </p>
                  </div>
                  <Switch checked={applyRetention1} onCheckedChange={setApplyRetention1} />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Recibido por</Label>
                    <Input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="Contabilidad / Caja" className="h-8 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Entregado por</Label>
                    <Input value={deliveredBy} onChange={(e) => setDeliveredBy(e.target.value)} placeholder="Mensajero / Vendedor" className="h-8 text-xs" />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Observaciones</Label>
                  <Input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Pagar los viernes en horario de 2:00 PM a 4:00 PM..."
                    className="h-8 text-xs"
                  />
                </div>

                {/* Resumen de Totales */}
                {invoices.length > 0 && (
                  <div className="p-3 rounded-xl bg-muted/40 border border-border text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Total Facturas:</span>
                      <span className="font-mono font-semibold">${totalAmount.toFixed(2)}</span>
                    </div>
                    {retentionAmount > 0 && (
                      <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold">
                        <span>Retención 1% IVA:</span>
                        <span className="font-mono">-${retentionAmount.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1 border-t border-border font-black text-sm text-purple-700 dark:text-purple-400">
                      <span>NETO A PAGAR:</span>
                      <span className="font-mono">${netPayable.toFixed(2)}</span>
                    </div>
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full h-11 bg-purple-600 hover:bg-purple-700 rounded-xl font-bold text-white shadow-sm text-xs gap-2"
                  disabled={isSaving || invoices.length === 0}
                >
                  {isSaving ? <Loader2 className="animate-spin h-4 w-4" /> : <CalendarClock size={16} />}
                  Generar Quedan Consolidado
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* PANEL DERECHO: HISTORIAL Y CONTROL DE VENCIMIENTOS */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-card border border-border rounded-2xl p-3 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between shadow-sm">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
              <Input
                placeholder="Buscar por No. Quedan, proveedor, NIT o No. Factura..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-9 text-xs bg-background"
              />
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'PENDIENTE', label: 'Pendientes' },
                  { id: 'VENCIDO', label: 'Vencidos' },
                  { id: 'PAGADO', label: 'Pagados' }
                ] as const
              ).map((f) => (
                <Button
                  key={f.id}
                  size="sm"
                  variant={statusFilter === f.id ? 'default' : 'outline'}
                  onClick={() => setStatusFilter(f.id)}
                  className="h-8 text-[11px] px-2.5 rounded-lg"
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </div>

          <Card className="bg-card border-border rounded-2xl overflow-hidden shadow-sm">
            <ScrollArea className="h-[640px]">
              <Table>
                <TableHeader className="bg-muted/40 sticky top-0 z-10 border-b border-border">
                  <TableRow>
                    <TableHead className="text-[10px] font-bold uppercase px-4">Quedan & Proveedor</TableHead>
                    <TableHead className="text-[10px] font-bold uppercase text-center">Vencimiento</TableHead>
                    <TableHead className="text-[10px] font-bold uppercase text-right">Neto a Pagar</TableHead>
                    <TableHead className="text-[10px] font-bold uppercase text-center">Estado</TableHead>
                    <TableHead className="text-[10px] font-bold uppercase text-right px-4">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-20 text-xs text-muted-foreground">
                        <Loader2 className="animate-spin mx-auto mb-2 text-purple-600 h-5 w-5" />
                        Sincronizando historial de Quedan...
                      </TableCell>
                    </TableRow>
                  ) : filteredQuedans.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-20 text-muted-foreground italic text-xs">
                        No hay Quedan que coincidan con los filtros.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredQuedans.map((q) => {
                      const days = getDaysUntilDue(q.dueDate);
                      const isOverdue = q.status === 'PENDIENTE' && days < 0;
                      const isSoon = q.status === 'PENDIENTE' && days >= 0 && days <= 7;

                      return (
                        <TableRow
                          key={q.id}
                          onClick={() => {
                            setSelectedQuedan(q);
                            setPaymentRefInput(q.meta.paymentReference || '');
                          }}
                          className="hover:bg-muted/30 border-b border-border/60 cursor-pointer"
                        >
                          <TableCell className="px-4 py-3.5">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono font-black text-[10px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20">
                                  {q.meta.quedanNumber}
                                </span>
                                <span className="font-bold text-foreground text-xs">{q.supplier}</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
                                <span>{q.meta.paymentMethod}</span>
                                <span>•</span>
                                <span>{q.invoices.length} doc(s):</span>
                                {q.invoices.slice(0, 3).map((inv, idx) => (
                                  <Badge key={`${inv.number}-${idx}`} variant="outline" className="text-[9px] font-mono h-4 px-1">
                                    {inv.number}
                                  </Badge>
                                ))}
                                {q.invoices.length > 3 && <span className="text-[9px]">+{q.invoices.length - 3}</span>}
                              </div>
                            </div>
                          </TableCell>

                          <TableCell className="text-center">
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="text-xs font-mono font-bold text-foreground">{q.dueDate}</span>
                              {q.status === 'PENDIENTE' && (
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                    isOverdue
                                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                      : isSoon
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                      : 'bg-muted text-muted-foreground'
                                  }`}
                                >
                                  {isOverdue ? `Vencido (${Math.abs(days)}d)` : days === 0 ? 'Vence hoy' : `En ${days} días`}
                                </span>
                              )}
                            </div>
                          </TableCell>

                          <TableCell className="text-right">
                            <div className="font-mono font-black text-sm text-foreground">${q.meta.netPayable.toFixed(2)}</div>
                            {q.meta.retentionAmount > 0 && (
                              <div className="text-[9px] text-amber-600 dark:text-amber-400 font-mono">
                                Ret. 1%: -${q.meta.retentionAmount.toFixed(2)}
                              </div>
                            )}
                          </TableCell>

                          <TableCell className="text-center">
                            <Badge
                              variant="outline"
                              className={`text-[9px] font-bold px-2.5 py-0.5 rounded-full ${
                                q.status === 'PAGADO'
                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                                  : isOverdue
                                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                              }`}
                            >
                              {q.status === 'PAGADO' ? <CheckCircle2 size={10} className="mr-1" /> : <Clock size={10} className="mr-1" />}
                              {q.status}
                            </Badge>
                          </TableCell>

                          <TableCell className="px-4 text-right">
                            <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Ver detalle"
                                onClick={() => {
                                  setSelectedQuedan(q);
                                  setPaymentRefInput(q.meta.paymentReference || '');
                                }}
                                className="h-7 w-7 text-indigo-500"
                              >
                                <Eye size={13} />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Imprimir Comprobante Quedan"
                                onClick={() => printOfficialQuedan(q, companyProfile)}
                                className="h-7 w-7 text-purple-600 dark:text-purple-400"
                              >
                                <Printer size={13} />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Eliminar"
                                onClick={() => handleDeleteQuedan(q)}
                                className="h-7 w-7 text-rose-500 hover:bg-rose-500/10"
                              >
                                <Trash2 size={13} />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </ScrollArea>
          </Card>
        </div>
      </div>

      {/* MODAL DETALLE 360° DEL QUEDAN + LIQUIDACIÓN */}
      <Dialog open={!!selectedQuedan} onOpenChange={(open) => !open && setSelectedQuedan(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-card border-border">
          {selectedQuedan && (
            <>
              <DialogHeader className="border-b border-border pb-3">
                <div className="flex items-center justify-between pr-6">
                  <DialogTitle className="text-base font-bold flex items-center gap-2">
                    <FileText size={17} className="text-purple-500" />
                    Quedan {selectedQuedan.meta.quedanNumber}
                  </DialogTitle>
                  <Badge
                    className={
                      selectedQuedan.status === 'PAGADO'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-500 text-white'
                    }
                  >
                    {selectedQuedan.status}
                  </Badge>
                </div>
                <DialogDescription className="text-xs">
                  {selectedQuedan.supplier} • Recepción: {selectedQuedan.meta.receptionDate} • Pago programado: {selectedQuedan.dueDate}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-muted/30 border border-border">
                  <div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">NIT / NRC</div>
                    <div className="font-mono font-semibold mt-0.5">
                      {selectedQuedan.meta.supplierNit || '—'} / {selectedQuedan.meta.supplierNrc || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">Forma de Pago</div>
                    <div className="font-semibold mt-0.5">{selectedQuedan.meta.paymentMethod}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">Banco / Cuenta</div>
                    <div className="font-semibold mt-0.5">{selectedQuedan.meta.bankAccount || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">Recibido por</div>
                    <div className="font-semibold mt-0.5 truncate">{selectedQuedan.meta.receivedBy || '—'}</div>
                  </div>
                </div>

                {/* Tabla de facturas */}
                <div className="border border-border rounded-xl overflow-hidden">
                  <Table>
                    <TableHeader className="bg-muted/40 text-[10px]">
                      <TableRow>
                        <TableHead className="w-16 text-center">Tipo</TableHead>
                        <TableHead>No. Documento</TableHead>
                        <TableHead className="text-center">Fecha Doc.</TableHead>
                        <TableHead className="text-right">Monto</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedQuedan.invoices.map((inv, idx) => (
                        <TableRow key={`${inv.number}-${idx}`} className="text-xs">
                          <TableCell className="text-center font-bold">{inv.docType || 'CCF'}</TableCell>
                          <TableCell className="font-mono">{inv.number}</TableCell>
                          <TableCell className="text-center">{inv.invoiceDate || '—'}</TableCell>
                          <TableCell className="text-right font-mono font-bold">${Number(inv.amount || 0).toFixed(2)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Totales */}
                <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-1 max-w-xs ml-auto">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total Facturas:</span>
                    <span className="font-mono">${selectedQuedan.totalAmount.toFixed(2)}</span>
                  </div>
                  {selectedQuedan.meta.retentionAmount > 0 && (
                    <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold">
                      <span>Retención 1% IVA:</span>
                      <span className="font-mono">-${selectedQuedan.meta.retentionAmount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-1 border-t border-border font-black text-sm text-purple-700 dark:text-purple-400">
                    <span>Neto a Pagar:</span>
                    <span className="font-mono">${selectedQuedan.meta.netPayable.toFixed(2)}</span>
                  </div>
                </div>

                {selectedQuedan.meta.notes && (
                  <div className="p-3 rounded-xl bg-muted/20 border border-border">
                    <strong>Observaciones:</strong> {selectedQuedan.meta.notes}
                  </div>
                )}

                {selectedQuedan.status === 'PENDIENTE' && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                    <Label className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                      Referencia de Pago (No. Cheque / Transferencia) para Liquidar
                    </Label>
                    <Input
                      placeholder="Ej. Transferencia BAC #998821 o Cheque #00412"
                      value={paymentRefInput}
                      onChange={(e) => setPaymentRefInput(e.target.value)}
                      className="h-9 text-xs bg-background"
                    />
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => printOfficialQuedan(selectedQuedan, companyProfile)}
                  className="gap-1.5 text-xs"
                >
                  <Printer size={14} /> Imprimir Comprobante
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleMarkPaidOrPending(selectedQuedan, paymentRefInput)}
                  className={`gap-1.5 text-xs font-bold text-white ${
                    selectedQuedan.status === 'PENDIENTE'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  <CheckCircle2 size={14} />
                  {selectedQuedan.status === 'PENDIENTE' ? 'Marcar como Pagado' : 'Reabrir como Pendiente'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
