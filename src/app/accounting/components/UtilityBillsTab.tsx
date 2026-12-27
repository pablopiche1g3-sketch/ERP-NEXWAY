'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Zap,
  Droplets,
  Wifi,
  Building2,
  Fuel,
  Receipt,
  Upload,
  Plus,
  Trash2,
  FileJson,
  CheckCircle2,
  Lock,
  Search,
  Sparkles,
  FileText,
  AlertTriangle,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/supabase/client';
import {
  MH_TIPO_OPERACION_RENTA,
  MH_CLASIFICACION_RENTA,
  MH_SECTOR_RENTA,
  MH_TIPO_COSTO_GASTO_RENTA,
  inferDefaultRentClassification,
  type MhRentClassification,
} from '@/lib/hacienda-tax-2026';
import {
  postDoubleEntryJournal,
  reverseDoubleEntryJournal,
} from '@/lib/accounting-journal';

export const UTILITY_BILLS_CONFIG_KEY = 'erp_accounting_utility_bills';

export type UtilityCategory = 'LUZ' | 'AGUA' | 'INTERNET' | 'ALQUILER' | 'COMBUSTIBLE' | 'OTROS';
export type UtilityPaymentMethod = 'EFECTIVO' | 'BANCO' | 'PENDIENTE';

export interface UtilityBillRecord {
  id: string;
  category: UtilityCategory;
  providerName: string;
  providerNit?: string;
  providerNrc?: string;
  documentNumber: string;
  codigoGeneracion?: string;
  tipoDte?: string;
  issueDate: string; // YYYY-MM-DD
  description: string;
  netAmount: number;
  exemptAmount: number;
  ivaAmount: number;
  totalAmount: number;
  isCcf: boolean;
  paymentMethod: UtilityPaymentMethod;
  source: 'JSON' | 'MANUAL';
  journalId?: string | null;
  branchId?: string | null;
  mhClassification?: MhRentClassification;
  createdAt: string;
}

const CATEGORY_META: Record<
  UtilityCategory,
  { label: string; accountCode: string; accountName: string; color: string; icon: React.ComponentType<any> }
> = {
  LUZ: {
    label: 'Energía Eléctrica (Luz)',
    accountCode: '6104',
    accountName: 'Servicios Básicos',
    color: 'text-amber-600 bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-900/50',
    icon: Zap,
  },
  AGUA: {
    label: 'Agua Potable',
    accountCode: '6104',
    accountName: 'Servicios Básicos',
    color: 'text-sky-600 bg-sky-50 border-sky-200 dark:bg-sky-950/30 dark:text-sky-400 dark:border-sky-900/50',
    icon: Droplets,
  },
  INTERNET: {
    label: 'Internet / Telefonía',
    accountCode: '6104',
    accountName: 'Servicios Básicos',
    color: 'text-indigo-600 bg-indigo-50 border-indigo-200 dark:bg-indigo-950/30 dark:text-indigo-400 dark:border-indigo-900/50',
    icon: Wifi,
  },
  ALQUILER: {
    label: 'Alquiler / Local',
    accountCode: '6105',
    accountName: 'Arrendamientos y Alquileres',
    color: 'text-violet-600 bg-violet-50 border-violet-200 dark:bg-violet-950/30 dark:text-violet-400 dark:border-violet-900/50',
    icon: Building2,
  },
  COMBUSTIBLE: {
    label: 'Combustible / Flota',
    accountCode: '6102',
    accountName: 'Gastos de Venta y Distribución',
    color: 'text-orange-600 bg-orange-50 border-orange-200 dark:bg-orange-950/30 dark:text-orange-400 dark:border-orange-900/50',
    icon: Fuel,
  },
  OTROS: {
    label: 'Otros Servicios',
    accountCode: '6101',
    accountName: 'Gastos de Administración',
    color: 'text-slate-600 bg-slate-100 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    icon: Receipt,
  },
};

function detectUtilityCategory(text: string): UtilityCategory {
  const s = text.toUpperCase();
  if (/(CAESS|DELSUR|CLESA|EEO|DEUSEM|AES|ENERGIA|ELECTRIC|LUZ|KWH)/.test(s)) return 'LUZ';
  if (/(ANDA|AGUA|ACUEDUCTO|ALCANTARILLADO|POTABLE)/.test(s)) return 'AGUA';
  if (/(CLARO|TIGO|MOVISTAR|DIGICEL|STARLINK|TELECOM|INTERNET|FIBRA|TELEFON)/.test(s)) return 'INTERNET';
  if (/(ALQUILER|ARRENDAM|LOCAL COMERCIAL|BODEGA|RENTA DE LOCAL)/.test(s)) return 'ALQUILER';
  if (/(PUMA|TEXACO|UNO |DLC|GASOLIN|DIESEL|COMBUSTIBLE|ESTACION DE SERVICIO)/.test(s)) return 'COMBUSTIBLE';
  return 'OTROS';
}

function parseDteUtilityJson(rawJson: any, ivaRate: number) {
  const doc = rawJson?.dteJson || rawJson?.documento || rawJson;
  const identificacion = doc?.identificacion || {};
  const emisor = doc?.emisor || {};
  const resumen = doc?.resumen || {};
  const cuerpo = Array.isArray(doc?.cuerpoDocumento) ? doc.cuerpoDocumento : [];

  const tipoDte = String(identificacion.tipoDte || '').padStart(2, '0');
  const isCcf = tipoDte === '03';
  const providerName = String(emisor.nombreComercial || emisor.nombre || 'PROVEEDOR DE SERVICIO').trim();
  const providerNit = String(emisor.nit || '').trim();
  const providerNrc = String(emisor.nrc || '').trim();
  const documentNumber = String(
    identificacion.numeroControl || identificacion.codigoGeneracion || `DTE-${Date.now().toString().slice(-6)}`
  ).trim();
  const codigoGeneracion = String(identificacion.codigoGeneracion || '').trim();
  const issueDate = String(identificacion.fecEmi || new Date().toISOString().slice(0, 10)).slice(0, 10);

  const firstItemsDesc = cuerpo
    .slice(0, 3)
    .map((item: any) => String(item?.descripcion || '').trim())
    .filter(Boolean)
    .join(' · ');

  const totalGravada = Number(resumen.totalGravada || 0);
  const totalExenta = Number(resumen.totalExenta || 0) + Number(resumen.totalNoSuj || 0);
  const tributoIva = Array.isArray(resumen.tributos)
    ? resumen.tributos.find((t: any) => String(t?.codigo) === '20')
    : null;

  let totalAmount = Number(
    resumen.montoTotalOperacion || resumen.totalPagar || resumen.subTotal || totalGravada + totalExenta || 0
  );
  let ivaAmount = Number(tributoIva?.valor ?? resumen.totalIva ?? 0);
  let netAmount = totalGravada;

  if (isCcf) {
    if (ivaAmount <= 0 && totalGravada > 0) {
      ivaAmount = Number((totalGravada * (ivaRate / 100)).toFixed(2));
    }
    if (totalAmount <= 0) {
      totalAmount = Number((totalGravada + totalExenta + ivaAmount).toFixed(2));
    }
  } else {
    // En DTE-01 (Consumidor Final), totalGravada ya incluye IVA
    if (totalAmount <= 0) totalAmount = Number((totalGravada + totalExenta).toFixed(2));
    if (ivaAmount <= 0 && totalGravada > 0) {
      ivaAmount = Number((totalGravada - totalGravada / (1 + ivaRate / 100)).toFixed(2));
    }
    netAmount = Number(Math.max(0, totalAmount - ivaAmount - totalExenta).toFixed(2));
  }

  const detectedCategory = detectUtilityCategory(`${providerName} ${firstItemsDesc}`);

  return {
    category: detectedCategory,
    providerName,
    providerNit,
    providerNrc,
    documentNumber,
    codigoGeneracion,
    tipoDte: tipoDte === '00' ? '' : tipoDte,
    issueDate,
    description: firstItemsDesc || `Factura de servicio - ${providerName}`,
    netAmount: Number(netAmount.toFixed(2)),
    exemptAmount: Number(totalExenta.toFixed(2)),
    ivaAmount: Number(ivaAmount.toFixed(2)),
    totalAmount: Number(totalAmount.toFixed(2)),
    isCcf,
  };
}

interface UtilityBillsTabProps {
  bills: UtilityBillRecord[];
  onBillsChange: (next: UtilityBillRecord[]) => void;
  onRefreshAccounting: () => Promise<void>;
  filterMonth: string;
  filterYear: string;
  closedPeriods: Record<string, any>;
  ivaRate: number;
  branches: any[];
  toast: any;
}

export default function UtilityBillsTab({
  bills,
  onBillsChange,
  onRefreshAccounting,
  filterMonth,
  filterYear,
  closedPeriods,
  ivaRate,
  branches,
  toast,
}: UtilityBillsTabProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [category, setCategory] = useState<UtilityCategory>('LUZ');
  const [providerName, setProviderName] = useState('');
  const [providerNit, setProviderNit] = useState('');
  const [providerNrc, setProviderNrc] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [codigoGeneracion, setCodigoGeneracion] = useState('');
  const [tipoDte, setTipoDte] = useState('');
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [ivaOverride, setIvaOverride] = useState('');
  const [exemptAmount, setExemptAmount] = useState('0');
  const [isCcf, setIsCcf] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<UtilityPaymentMethod>('BANCO');
  const [source, setSource] = useState<'JSON' | 'MANUAL'>('MANUAL');
  const [branchId, setBranchId] = useState<string>('');
  const [mhClassification, setMhClassification] = useState<MhRentClassification>(() =>
    inferDefaultRentClassification({ sourceType: 'CONSUMO_SERVICIO', category: 'LUZ' })
  );
  const [showMhCodes, setShowMhCodes] = useState(false);
  const [saving, setSaving] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [onlySelectedMonth, setOnlySelectedMonth] = useState(true);

  const parsedTotal = parseFloat(totalAmount) || 0;
  const parsedExempt = parseFloat(exemptAmount) || 0;

  const computedTax = useMemo(() => {
    const manualIva = parseFloat(ivaOverride);
    if (!isNaN(manualIva) && ivaOverride.trim() !== '') {
      const iva = Math.max(0, manualIva);
      const net = Math.max(0, parsedTotal - iva - parsedExempt);
      return { net: Number(net.toFixed(2)), iva: Number(iva.toFixed(2)) };
    }
    const taxableTotal = Math.max(0, parsedTotal - parsedExempt);
    if (isCcf && taxableTotal > 0) {
      const net = taxableTotal / (1 + ivaRate / 100);
      const iva = taxableTotal - net;
      return { net: Number(net.toFixed(2)), iva: Number(iva.toFixed(2)) };
    }
    return { net: Number(taxableTotal.toFixed(2)), iva: 0 };
  }, [parsedTotal, parsedExempt, ivaOverride, isCcf, ivaRate]);

  const issuePeriodKey = issueDate ? issueDate.slice(0, 7) : `${filterYear}-${filterMonth}`;
  const isTargetPeriodClosed = Boolean(closedPeriods[issuePeriodKey]);

  const handleJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text);
      const parsed = parseDteUtilityJson(raw, ivaRate);

      setCategory(parsed.category);
      setMhClassification(
        inferDefaultRentClassification({ sourceType: 'CONSUMO_SERVICIO', category: parsed.category })
      );
      setProviderName(parsed.providerName);
      setProviderNit(parsed.providerNit);
      setProviderNrc(parsed.providerNrc);
      setDocumentNumber(parsed.documentNumber);
      setCodigoGeneracion(parsed.codigoGeneracion);
      setTipoDte(parsed.tipoDte);
      setIssueDate(parsed.issueDate);
      setDescription(parsed.description);
      setTotalAmount(parsed.totalAmount.toFixed(2));
      setExemptAmount(parsed.exemptAmount.toFixed(2));
      setIvaOverride(parsed.isCcf ? parsed.ivaAmount.toFixed(2) : '0.00');
      setIsCcf(parsed.isCcf);
      setSource('JSON');

      toast({
        title: 'JSON DTE leído correctamente',
        description: `${parsed.providerName} · ${parsed.isCcf ? 'CCF (Crédito Fiscal 13%)' : 'Factura Consumo'} · $${parsed.totalAmount.toFixed(2)}`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Archivo JSON inválido',
        description: err?.message || 'No se pudo leer la estructura del DTE JSON.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const resetForm = () => {
    setProviderName('');
    setProviderNit('');
    setProviderNrc('');
    setDocumentNumber('');
    setCodigoGeneracion('');
    setTipoDte('');
    setDescription('');
    setTotalAmount('');
    setIvaOverride('');
    setExemptAmount('0');
    setSource('MANUAL');
  };

  const handleSaveBill = async () => {
    if (!providerName.trim() || parsedTotal <= 0) {
      toast({
        variant: 'destructive',
        title: 'Datos incompletos',
        description: 'Ingresa el proveedor y un monto total mayor a $0.00.',
      });
      return;
    }

    if (isTargetPeriodClosed) {
      toast({
        variant: 'destructive',
        title: `Período ${issuePeriodKey} Cerrado 🔒`,
        description: 'Este mes tributario ya fue cerrado. Reábrelo en Balance de Comprobación si necesitas registrar un ajuste.',
      });
      return;
    }

    // Evitar duplicados por Código de Generación o Número de Control
    if (
      codigoGeneracion &&
      bills.some((b) => b.codigoGeneracion && b.codigoGeneracion === codigoGeneracion)
    ) {
      toast({
        variant: 'destructive',
        title: 'DTE duplicado',
        description: 'Esta factura JSON ya fue registrada anteriormente.',
      });
      return;
    }

    setSaving(true);
    try {
      const meta = CATEGORY_META[category];
      const creditAccount =
        paymentMethod === 'EFECTIVO' ? '1101' : paymentMethod === 'BANCO' ? '1102' : '2101';

      const docRef = documentNumber.trim() || `CONS-${Date.now().toString().slice(-6)}`;
      const entryDateIso = new Date(`${issueDate}T12:00:00`).toISOString();
      const journalDescription = `Consumo ${meta.label} · ${providerName.trim()} (${docRef})${
        source === 'JSON' ? ' [JSON DTE]' : ''
      }`;

      // 1. Insertar asiento en Libro Diario de forma atómica (Partida Doble real + bloqueo de período)
      const expenseDebit = Number((parsedTotal - (isCcf ? computedTax.iva : 0)).toFixed(2));
      const journalLines = [
        {
          account_code: meta.accountCode,
          account_name: meta.label,
          debit: expenseDebit,
          credit: 0,
        },
        ...(isCcf && computedTax.iva > 0
          ? [
              {
                account_code: '1104',
                account_name: 'IVA Crédito Fiscal (13%)',
                debit: computedTax.iva,
                credit: 0,
              },
            ]
          : []),
        {
          account_code: creditAccount,
          account_name: paymentMethod === 'BANCO' ? 'Bancos' : paymentMethod === 'EFECTIVO' ? 'Efectivo' : 'Cuentas por Pagar',
          debit: 0,
          credit: Number(parsedTotal.toFixed(2)),
        },
      ];

      const jRes = await postDoubleEntryJournal({
        description: journalDescription,
        amount: parsedTotal,
        type: 'Avanzado',
        branchId: branchId || null,
        createdAt: entryDateIso,
        lines: journalLines,
      });

      if (!jRes.success || !jRes.journalId) {
        throw (jRes.error as any) || new Error('No se pudo registrar la partida contable de consumo.');
      }

      // 2. Guardar registro estructurado en system_config (solo { key, value })
      const newRecord: UtilityBillRecord = {
        id: `UTIL-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        category,
        providerName: providerName.trim(),
        providerNit: providerNit.trim() || undefined,
        providerNrc: providerNrc.trim() || undefined,
        documentNumber: docRef,
        codigoGeneracion: codigoGeneracion.trim() || undefined,
        tipoDte: tipoDte || (isCcf ? '03' : '01'),
        issueDate,
        description: description.trim() || meta.label,
        netAmount: computedTax.net,
        exemptAmount: parsedExempt,
        ivaAmount: isCcf ? computedTax.iva : 0,
        totalAmount: Number(parsedTotal.toFixed(2)),
        isCcf,
        paymentMethod,
        source,
        journalId: jRes.journalId,
        branchId: branchId || null,
        mhClassification,
        createdAt: new Date().toISOString(),
      };

      const updatedBills = [newRecord, ...bills];
      const { error: cfgErr } = await supabase
        .from('system_config')
        .upsert({ key: UTILITY_BILLS_CONFIG_KEY, value: updatedBills }, { onConflict: 'key' });

      if (cfgErr) throw cfgErr;

      onBillsChange(updatedBills);
      resetForm();
      await onRefreshAccounting();

      toast({
        title: 'Factura de Consumo Registrada ✓',
        description: `Asiento contable creado${isCcf && computedTax.iva > 0 ? ` con $${computedTax.iva.toFixed(2)} de IVA Crédito Fiscal` : ''} y sincronizado con Auditoría y Libros de IVA.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al registrar consumo',
        description: err?.message || 'No se pudo guardar la factura de consumo.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBill = async (bill: UtilityBillRecord) => {
    const billPeriod = (bill.issueDate || '').slice(0, 7);
    if (billPeriod && closedPeriods[billPeriod]) {
      toast({
        variant: 'destructive',
        title: `Período ${billPeriod} Cerrado 🔒`,
        description: 'No se puede eliminar una factura perteneciente a un mes tributario cerrado.',
      });
      return;
    }

    try {
      if (bill.journalId) {
        const rev = await reverseDoubleEntryJournal({
          journalId: bill.journalId,
          reason: `Anulación de factura de consumo ${bill.documentNumber} (${bill.providerName})`,
        });
        if (!rev.success) {
          throw new Error(rev.error || 'No se pudo generar contra-asiento de reversa.');
        }
      }
      const updatedBills = bills.filter((b) => b.id !== bill.id);
      const { error } = await supabase
        .from('system_config')
        .upsert({ key: UTILITY_BILLS_CONFIG_KEY, value: updatedBills }, { onConflict: 'key' });
      if (error) throw error;

      onBillsChange(updatedBills);
      await onRefreshAccounting();
      toast({ title: 'Factura eliminada', description: 'Se revirtió la factura de consumo y su partida contable.' });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al eliminar',
        description: err?.message || 'No se pudo eliminar el registro.',
      });
    }
  };

  const filteredBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bills.filter((b) => {
      if (onlySelectedMonth) {
        const y = (b.issueDate || '').slice(0, 4);
        const m = (b.issueDate || '').slice(5, 7);
        if (y !== filterYear || m !== filterMonth) return false;
      }
      if (filterCat !== 'ALL' && b.category !== filterCat) return false;
      if (q) {
        const hay = `${b.providerName} ${b.documentNumber} ${b.description} ${b.providerNrc || ''} ${b.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bills, onlySelectedMonth, filterYear, filterMonth, filterCat, searchQuery]);

  const summary = useMemo(() => {
    const total = filteredBills.reduce((s, b) => s + Number(b.totalAmount || 0), 0);
    const ivaCredito = filteredBills.reduce((s, b) => s + (b.isCcf ? Number(b.ivaAmount || 0) : 0), 0);
    const jsonCount = filteredBills.filter((b) => b.source === 'JSON').length;
    return { total, ivaCredito, jsonCount, count: filteredBills.length };
  }, [filteredBills]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* KPIs de Consumos del Mes */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="bg-card border-border shadow-sm rounded-2xl p-4">
          <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
            Total Consumos ({onlySelectedMonth ? `${filterMonth}/${filterYear}` : 'Histórico'})
          </p>
          <p className="text-2xl font-black text-foreground mt-1">${summary.total.toFixed(2)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">{summary.count} factura(s) registrada(s)</p>
        </Card>
        <Card className="bg-card border-border shadow-sm rounded-2xl p-4 border-l-4 border-l-rose-500">
          <p className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-400 tracking-wider">
            IVA Crédito Fiscal Deducible (13%)
          </p>
          <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">${summary.ivaCredito.toFixed(2)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Se suma automáticamente al Libro de Compras y F-07</p>
        </Card>
        <Card className="bg-card border-border shadow-sm rounded-2xl p-4 border-l-4 border-l-indigo-500">
          <p className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400 tracking-wider">
            Respaldo Electrónico JSON DTE
          </p>
          <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {summary.jsonCount} <span className="text-xs font-bold text-slate-400">/ {summary.count}</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Lectura directa de luz, agua, internet y servicios</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Formulario de Carga JSON o Registro Manual */}
        <div className="lg:col-span-5 space-y-4">
          <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
            <CardHeader className="p-5 border-b border-border bg-gradient-to-r from-indigo-50/60 to-blue-50/40 dark:from-indigo-950/20 dark:to-blue-950/10">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-black flex items-center gap-2 text-foreground">
                    <FileJson className="text-indigo-600 dark:text-indigo-400" size={18} />
                    Ingresar Factura de Consumo
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Sube el archivo JSON DTE (Luz, Agua, Internet, Alquiler) o regístrala manualmente.
                  </CardDescription>
                </div>
                {source === 'JSON' && (
                  <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-0 text-[10px] font-bold">
                    <Sparkles size={11} className="mr-1" /> JSON Cargado
                  </Badge>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-5 space-y-4">
              {isTargetPeriodClosed && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-300 text-xs">
                  <Lock size={15} className="shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Período {issuePeriodKey} cerrado tributariamente</p>
                    <p className="text-[11px] opacity-90">
                      Cambia la fecha a un mes abierto o reabre el período en Balance de Comprobación.
                    </p>
                  </div>
                </div>
              )}

              {/* Zona de carga rápida de JSON DTE */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleJsonUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full p-4 rounded-xl border-2 border-dashed border-indigo-300 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-all flex items-center justify-center gap-3 text-left group"
              >
                <div className="p-2.5 rounded-xl bg-indigo-600 text-white shadow-sm group-hover:scale-105 transition-transform">
                  <Upload size={18} />
                </div>
                <div>
                  <p className="text-xs font-black text-indigo-900 dark:text-indigo-200">
                    Cargar archivo JSON DTE del proveedor
                  </p>
                  <p className="text-[11px] text-indigo-700/75 dark:text-indigo-300/75">
                    Detecta automáticamente proveedor, NRC, fecha, categoría e IVA 13%
                  </p>
                </div>
              </button>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-400">Servicio / Rubro</Label>
                  <Select
                    value={category}
                    onValueChange={(v) => {
                      const nextCat = v as UtilityCategory;
                      setCategory(nextCat);
                      setMhClassification(
                        inferDefaultRentClassification({ sourceType: 'CONSUMO_SERVICIO', category: nextCat })
                      );
                    }}
                  >
                    <SelectTrigger className="h-10 rounded-xl text-xs font-bold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(CATEGORY_META) as UtilityCategory[]).map((key) => (
                        <SelectItem key={key} value={key} className="text-xs font-semibold">
                          {CATEGORY_META[key].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-400">Fecha de Emisión</Label>
                  <Input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="h-10 rounded-xl text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-400">Proveedor (Emisor)</Label>
                <Input
                  placeholder="Ej. CAESS, ANDA, CLARO, TIGO..."
                  value={providerName}
                  onChange={(e) => setProviderName(e.target.value.toUpperCase())}
                  className="h-10 rounded-xl text-xs font-semibold uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-400">No. Control / Factura</Label>
                  <Input
                    placeholder="DTE-03-..."
                    value={documentNumber}
                    onChange={(e) => setDocumentNumber(e.target.value.toUpperCase())}
                    className="h-10 rounded-xl text-xs font-mono uppercase"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-400">NRC Proveedor</Label>
                  <Input
                    placeholder="Opcional"
                    value={providerNrc}
                    onChange={(e) => setProviderNrc(e.target.value)}
                    className="h-10 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-400">Concepto / Período Facturado</Label>
                <Input
                  placeholder="Ej. Servicio de energía eléctrica mes actual"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="h-10 rounded-xl text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-400">Total Factura ($)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={totalAmount}
                    onChange={(e) => {
                      setTotalAmount(e.target.value);
                      setIvaOverride('');
                    }}
                    className="h-10 rounded-xl text-sm font-black text-rose-600 dark:text-rose-400"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-400">Forma de Pago</Label>
                  <Select value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as UtilityPaymentMethod)}>
                    <SelectTrigger className="h-10 rounded-xl text-xs font-bold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BANCO" className="text-xs">Banco / Transferencia (1102)</SelectItem>
                      <SelectItem value="EFECTIVO" className="text-xs">Caja Chica / Efectivo (1101)</SelectItem>
                      <SelectItem value="PENDIENTE" className="text-xs">Por Pagar / Provisión (2101)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Switch CCF (Deducción IVA 13%) */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-muted/30 border border-border">
                <div>
                  <p className="text-xs font-bold text-foreground">Comprobante de Crédito Fiscal (CCF)</p>
                  <p className="text-[10px] text-slate-500">
                    Desglosa IVA {ivaRate}% en cuenta 1104 y lo suma al Libro de Compras
                  </p>
                </div>
                <Switch
                  checked={isCcf}
                  onCheckedChange={(checked) => {
                    setIsCcf(checked);
                    setIvaOverride('');
                  }}
                />
              </div>

              {/* Clasificación Renta MH 2026 (4 códigos obligatorios F-07 / F-11) */}
              <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/30 dark:bg-indigo-950/15 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-black text-indigo-800 dark:text-indigo-300">
                      Clasificación Renta MH (4 Códigos · Anexo 3)
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Op.{mhClassification.tipoOperacion} · Clas.{mhClassification.clasificacion} · Sec.{mhClassification.sector} · Tipo.{mhClassification.tipoCostoGasto} (auto-sugerido)
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowMhCodes((v) => !v)}
                    className="h-7 px-2 text-[10px] font-bold text-indigo-700 dark:text-indigo-300"
                  >
                    {showMhCodes ? 'Ocultar' : 'Editar códigos'}
                  </Button>
                </div>

                {showMhCodes && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div className="space-y-1">
                      <Label className="text-[9px] font-black uppercase text-slate-400">Tipo Operación</Label>
                      <Select
                        value={mhClassification.tipoOperacion}
                        onValueChange={(v) =>
                          setMhClassification((prev) => ({ ...prev, tipoOperacion: v as MhRentClassification['tipoOperacion'] }))
                        }
                      >
                        <SelectTrigger className="h-8 rounded-lg text-[11px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {MH_TIPO_OPERACION_RENTA.map((o) => (
                            <SelectItem key={o.code} value={o.code} className="text-xs">{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] font-black uppercase text-slate-400">Clasificación</Label>
                      <Select
                        value={mhClassification.clasificacion}
                        onValueChange={(v) =>
                          setMhClassification((prev) => ({ ...prev, clasificacion: v as MhRentClassification['clasificacion'] }))
                        }
                      >
                        <SelectTrigger className="h-8 rounded-lg text-[11px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {MH_CLASIFICACION_RENTA.map((o) => (
                            <SelectItem key={o.code} value={o.code} className="text-xs">{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] font-black uppercase text-slate-400">Sector</Label>
                      <Select
                        value={mhClassification.sector}
                        onValueChange={(v) =>
                          setMhClassification((prev) => ({ ...prev, sector: v as MhRentClassification['sector'] }))
                        }
                      >
                        <SelectTrigger className="h-8 rounded-lg text-[11px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {MH_SECTOR_RENTA.map((o) => (
                            <SelectItem key={o.code} value={o.code} className="text-xs">{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] font-black uppercase text-slate-400">Tipo Costo / Gasto</Label>
                      <Select
                        value={mhClassification.tipoCostoGasto}
                        onValueChange={(v) =>
                          setMhClassification((prev) => ({ ...prev, tipoCostoGasto: v as MhRentClassification['tipoCostoGasto'] }))
                        }
                      >
                        <SelectTrigger className="h-8 rounded-lg text-[11px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {MH_TIPO_COSTO_GASTO_RENTA.map((o) => (
                            <SelectItem key={o.code} value={o.code} className="text-xs">{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </div>

              {/* Vista previa contable del desglose */}
              <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-900 text-white text-center">
                <div>
                  <p className="text-[9px] uppercase text-slate-400 font-bold">Gasto Neto</p>
                  <p className="text-xs font-black">${computedTax.net.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-[9px] uppercase text-rose-300 font-bold">IVA Crédito {ivaRate}%</p>
                  <p className="text-xs font-black text-rose-300">
                    ${(isCcf ? computedTax.iva : 0).toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-[9px] uppercase text-emerald-300 font-bold">Total Partida</p>
                  <p className="text-xs font-black text-emerald-300">${parsedTotal.toFixed(2)}</p>
                </div>
              </div>

              {branches.length > 0 && (
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-400">Sucursal / Bodega (Opcional)</Label>
                  <Select value={branchId || 'ALL'} onValueChange={(v) => setBranchId(v === 'ALL' ? '' : v)}>
                    <SelectTrigger className="h-9 rounded-xl text-xs">
                      <SelectValue placeholder="General / Todas" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL" className="text-xs">General / Oficina Central</SelectItem>
                      {branches.map((b) => (
                        <SelectItem key={b.id} value={b.id} className="text-xs">
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <Button
                type="button"
                disabled={saving || isTargetPeriodClosed || !providerName.trim() || parsedTotal <= 0}
                onClick={handleSaveBill}
                className="w-full h-11 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md"
              >
                <Plus size={16} className="mr-1.5" />
                {saving ? 'Contabilizando...' : 'Registrar Factura de Consumo y Asentar'}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Historial de Facturas de Consumo */}
        <div className="lg:col-span-7 space-y-4">
          <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
            <CardHeader className="p-5 border-b border-border space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-black flex items-center gap-2 text-foreground">
                    <FileText className="text-indigo-600 dark:text-indigo-400" size={18} />
                    Control de Facturas de Consumo y Servicios
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Luz, agua, internet, alquileres y combustible con respaldo JSON y crédito fiscal.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={onlySelectedMonth ? 'default' : 'outline'}
                  onClick={() => setOnlySelectedMonth((v) => !v)}
                  className="rounded-xl h-8 text-xs font-bold"
                >
                  {onlySelectedMonth ? `Mes ${filterMonth}/${filterYear}` : 'Ver Todo el Historial'}
                </Button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    placeholder="Buscar proveedor, documento o concepto..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
                    className="pl-9 h-9 rounded-xl text-xs uppercase"
                  />
                </div>
                <Select value={filterCat} onValueChange={setFilterCat}>
                  <SelectTrigger className="w-full sm:w-44 h-9 rounded-xl text-xs font-bold">
                    <SelectValue placeholder="Categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL" className="text-xs">Todas las categorías</SelectItem>
                    {(Object.keys(CATEGORY_META) as UtilityCategory[]).map((key) => (
                      <SelectItem key={key} value={key} className="text-xs">
                        {CATEGORY_META[key].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-slate-50/70 dark:bg-muted/30">
                    <TableRow>
                      <TableHead className="text-[10px] font-black uppercase px-4">Fecha / Servicio</TableHead>
                      <TableHead className="text-[10px] font-black uppercase">Proveedor / Doc</TableHead>
                      <TableHead className="text-right text-[10px] font-black uppercase">IVA 13%</TableHead>
                      <TableHead className="text-right text-[10px] font-black uppercase">Total</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredBills.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-14 text-xs text-slate-400 italic">
                          No hay facturas de consumo registradas en este filtro. Sube un JSON DTE o regístrala manualmente.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredBills.map((bill) => {
                        const meta = CATEGORY_META[bill.category] || CATEGORY_META.OTROS;
                        const Icon = meta.icon;
                        const locked = Boolean(closedPeriods[(bill.issueDate || '').slice(0, 7)]);
                        return (
                          <TableRow key={bill.id} className="hover:bg-slate-50/60 dark:hover:bg-muted/20">
                            <TableCell className="px-4 py-3 align-top">
                              <div className="flex items-center gap-2">
                                <span className={`p-1.5 rounded-lg border ${meta.color}`}>
                                  <Icon size={13} />
                                </span>
                                <div>
                                  <p className="text-xs font-bold text-foreground">{bill.category}</p>
                                  <p className="text-[10px] font-mono text-slate-400">{bill.issueDate}</p>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="py-3 align-top">
                              <p className="text-xs font-bold text-foreground leading-tight">{bill.providerName}</p>
                              <p className="text-[10px] text-slate-500 line-clamp-1">{bill.description}</p>
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4">
                                  {bill.documentNumber}
                                </Badge>
                                <Badge
                                  variant="secondary"
                                  className={`text-[9px] px-1.5 h-4 ${
                                    bill.source === 'JSON'
                                      ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {bill.source === 'JSON' ? 'JSON DTE' : 'Manual'}
                                </Badge>
                                {bill.isCcf && (
                                  <Badge className="bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 border-0 text-[9px] px-1.5 h-4">
                                    CCF
                                  </Badge>
                                )}
                                {(() => {
                                  const cls =
                                    bill.mhClassification ||
                                    inferDefaultRentClassification({ sourceType: 'CONSUMO_SERVICIO', category: bill.category });
                                  return (
                                    <Badge variant="outline" className="text-[8px] font-mono px-1.5 h-4 border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-300">
                                      MH {cls.tipoOperacion}-{cls.clasificacion}-{cls.sector}-{cls.tipoCostoGasto}
                                    </Badge>
                                  );
                                })()}
                              </div>
                            </TableCell>
                            <TableCell className="py-3 text-right align-top">
                              {bill.isCcf && bill.ivaAmount > 0 ? (
                                <span className="text-xs font-black text-rose-600 dark:text-rose-400">
                                  ${bill.ivaAmount.toFixed(2)}
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400">$0.00</span>
                              )}
                              <span className="block text-[9px] text-slate-400">
                                Neto ${bill.netAmount.toFixed(2)}
                              </span>
                            </TableCell>
                            <TableCell className="py-3 text-right align-top">
                              <span className="text-xs font-black text-foreground">
                                ${bill.totalAmount.toFixed(2)}
                              </span>
                              <span className="block text-[9px] text-slate-400">{bill.paymentMethod}</span>
                            </TableCell>
                            <TableCell className="py-3 pr-3 text-right align-top">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={locked}
                                title={locked ? 'Mes tributario cerrado' : 'Eliminar factura y revertir asiento'}
                                onClick={() => handleDeleteBill(bill)}
                                className="h-7 w-7 text-slate-400 hover:text-rose-600 disabled:opacity-40"
                              >
                                {locked ? <Lock size={13} /> : <Trash2 size={13} />}
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
