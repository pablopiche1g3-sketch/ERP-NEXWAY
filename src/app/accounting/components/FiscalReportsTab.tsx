'use client';

import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  FileCheck,
  Download,
  Landmark,
  ShieldCheck,
  FileSpreadsheet,
  CheckCircle2,
  Info,
} from 'lucide-react';

export interface FiscalReportsLiveProps {
  periodYm?: string; // YYYY-MM
  salesNetTotal?: number;
  debitFiscal?: number;
  creditFiscal?: number;
  ivaRetained1Pct?: number;
  f07Balance?: number;
  pagoCuentaRate?: number;
  pagoCuentaAmount?: number;
  payrollIsrRetention?: number;
  fseRetention10?: number;
  f14Total?: number;
  counts?: {
    salesCcf: number;
    salesCf: number;
    purchases: number;
    fse: number;
    payrollEmployees: number;
  };
  onDownloadDgiiCsv?: (kind: 'anexo1' | 'anexo2' | 'anexo3' | 'anexo5' | 'f14') => void;
}

export default function FiscalReportsTab({
  periodYm = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
  salesNetTotal = 0,
  debitFiscal = 0,
  creditFiscal = 0,
  ivaRetained1Pct = 0,
  f07Balance = 0,
  pagoCuentaRate = 1.75,
  pagoCuentaAmount = 0,
  payrollIsrRetention = 0,
  fseRetention10 = 0,
  f14Total = 0,
  counts = { salesCcf: 0, salesCf: 0, purchases: 0, fse: 0, payrollEmployees: 0 },
  onDownloadDgiiCsv,
}: FiscalReportsLiveProps) {
  const safeDownload = (kind: 'anexo1' | 'anexo2' | 'anexo3' | 'anexo5' | 'f14') => {
    if (onDownloadDgiiCsv) onDownloadDgiiCsv(kind);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card p-6 rounded-2xl border shadow-sm">
        <div>
          <h3 className="text-lg font-black text-slate-800 dark:text-white flex items-center gap-2">
            <FileCheck className="text-emerald-500" size={22} />
            Anexos Oficiales DGII · F-07 y F-14 (Normativa MH 2026)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Exportación directa en CSV oficial delimitado por punto y coma (<code>;</code>) sin encabezados y con los 4 códigos de clasificación de Renta.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-mono font-black text-xs px-3 py-1.5">
            Período Activo: {periodYm}
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* INFORME F07 IVA */}
        <Card className="border shadow-sm p-6 rounded-2xl bg-card space-y-4">
          <div className="flex items-center justify-between">
            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-0 text-[10px] font-black uppercase">
              F-07 · Impuesto al Valor Agregado (IVA)
            </Badge>
            <Landmark size={20} className="text-emerald-500" />
          </div>

          <div>
            <h4 className="text-base font-black text-slate-800 dark:text-white">
              Anexos F-07 (Ventas, Compras y Sujetos Excluidos)
            </h4>
            <p className="text-xs text-slate-500 mt-1">
              Incluye Débito Fiscal, Crédito Fiscal (mercadería + consumos CCF) y Retención 1% IVA aplicada correctamente a F-07.
            </p>
          </div>

          <div className="p-3.5 bg-muted/40 rounded-xl space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span>Ventas Gravadas Netas (CF + CCF):</span>
              <strong className="font-mono">${salesNetTotal.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Débito Fiscal (13%):</span>
              <strong className="font-mono text-emerald-600 dark:text-emerald-400">${debitFiscal.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Crédito Fiscal Compras + Consumos (13%):</span>
              <strong className="font-mono text-rose-600 dark:text-rose-400">-${creditFiscal.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Retención 1% IVA Sufrida (Acreditable F-07):</span>
              <strong className="font-mono text-blue-600 dark:text-blue-400">-${ivaRetained1Pct.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between border-t border-border pt-1.5 font-black">
              <span>{f07Balance >= 0 ? 'IVA Neto a Pagar F-07:' : 'Remanente Crédito Fiscal:'}</span>
              <strong className={`font-mono ${f07Balance >= 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                ${Math.abs(f07Balance).toFixed(2)}
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button
              type="button"
              onClick={() => safeDownload('anexo1')}
              variant="outline"
              className="font-bold text-[11px] h-9 rounded-xl justify-start border-emerald-200 dark:border-emerald-900/60"
            >
              <FileSpreadsheet size={13} className="mr-1.5 text-emerald-600" />
              Anexo 1 · CCF ({counts.salesCcf})
            </Button>
            <Button
              type="button"
              onClick={() => safeDownload('anexo2')}
              variant="outline"
              className="font-bold text-[11px] h-9 rounded-xl justify-start border-emerald-200 dark:border-emerald-900/60"
            >
              <FileSpreadsheet size={13} className="mr-1.5 text-emerald-600" />
              Anexo 2 · CF ({counts.salesCf})
            </Button>
            <Button
              type="button"
              onClick={() => safeDownload('anexo3')}
              className="bg-emerald-600 hover:bg-emerald-700 font-bold text-[11px] h-9 rounded-xl text-white justify-start"
            >
              <Download size={13} className="mr-1.5" />
              Anexo 3 · Compras ({counts.purchases})
            </Button>
            <Button
              type="button"
              onClick={() => safeDownload('anexo5')}
              className="bg-teal-600 hover:bg-teal-700 font-bold text-[11px] h-9 rounded-xl text-white justify-start"
            >
              <Download size={13} className="mr-1.5" />
              Anexo 5 · FSE ({counts.fse})
            </Button>
          </div>
        </Card>

        {/* INFORME F14 RENTA */}
        <Card className="border shadow-sm p-6 rounded-2xl bg-card space-y-4">
          <div className="flex items-center justify-between">
            <Badge className="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-0 text-[10px] font-black uppercase">
              F-14 · Pago a Cuenta y Retenciones ISR
            </Badge>
            <ShieldCheck size={20} className="text-indigo-500" />
          </div>

          <div>
            <h4 className="text-base font-black text-slate-800 dark:text-white">
              Informe Mensual F-14 (Renta + Planilla + 10% FSE)
            </h4>
            <p className="text-xs text-slate-500 mt-1">
              Consolidado real de Pago a Cuenta ({pagoCuentaRate}%), retenciones ISR de Planilla (Decreto 10 · exento hasta $550) y 10% Sujetos Excluidos.
            </p>
          </div>

          <div className="p-3.5 bg-muted/40 rounded-xl space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span>Pago a Cuenta ({pagoCuentaRate}% s/ ventas netas):</span>
              <strong className="font-mono">${pagoCuentaAmount.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Retención ISR Planilla ({counts.payrollEmployees} pagos):</span>
              <strong className="font-mono text-indigo-600 dark:text-indigo-400">${payrollIsrRetention.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Retención 10% Sujetos Excluidos ({counts.fse} FSE):</span>
              <strong className="font-mono text-violet-600 dark:text-violet-400">${fseRetention10.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between border-t border-border pt-1.5 font-black">
              <span>Total a Enterar F-14:</span>
              <strong className="font-mono text-slate-900 dark:text-white">${f14Total.toFixed(2)}</strong>
            </div>
          </div>

          <Button
            type="button"
            onClick={() => safeDownload('f14')}
            className="w-full bg-indigo-600 hover:bg-indigo-700 font-bold text-xs h-10 rounded-xl text-white"
          >
            <Download size={15} className="mr-1.5" />
            Descargar CSV Oficial F-14 (Retenciones ISR · Planilla + FSE)
          </Button>

          <div className="flex items-start gap-2 text-[10px] text-slate-500 dark:text-slate-400 bg-indigo-50/40 dark:bg-indigo-950/20 border border-indigo-200/50 dark:border-indigo-900/40 rounded-xl p-2.5">
            <Info size={13} className="text-indigo-500 shrink-0 mt-0.5" />
            <span>
              Formato listo para subir al portal DGII sin abrir en Excel (codificación UTF-8, separador <code>;</code>, sin fila de títulos y con los 4 códigos de clasificación de Renta).
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
}
