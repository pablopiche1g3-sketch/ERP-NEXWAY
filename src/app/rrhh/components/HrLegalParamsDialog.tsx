'use client';

import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import {
  SV_2026_LEGAL_PARAMS,
  loadEditableHrLegalParams,
  saveEditableHrLegalParams,
} from '@/lib/hr-sv-2026';
import { Loader2, RotateCcw, Save, SlidersHorizontal } from 'lucide-react';

export default function HrLegalParamsDialog() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [wageComercio, setWageComercio] = useState(String(SV_2026_LEGAL_PARAMS.minimumWages.COMERCIO_SERVICIOS.monthly));
  const [wageMaquila, setWageMaquila] = useState(String(SV_2026_LEGAL_PARAMS.minimumWages.MAQUILA.monthly));
  const [isssEmpPct, setIsssEmpPct] = useState(String(SV_2026_LEGAL_PARAMS.isssEmployeeRate * 100));
  const [isssPatPct, setIsssPatPct] = useState(String(SV_2026_LEGAL_PARAMS.isssEmployerRate * 100));
  const [isssCap, setIsssCap] = useState(String(SV_2026_LEGAL_PARAMS.isssMonthlyCapSalary));
  const [afpEmpPct, setAfpEmpPct] = useState(String(SV_2026_LEGAL_PARAMS.afpEmployeeRate * 100));
  const [afpPatPct, setAfpPatPct] = useState(String(SV_2026_LEGAL_PARAMS.afpEmployerRate * 100));
  const [incafPct, setIncafPct] = useState(String(SV_2026_LEGAL_PARAMS.incafEmployerRate * 100));
  const [incafMinEmp, setIncafMinEmp] = useState(String(SV_2026_LEGAL_PARAMS.incafMinEmployeesThreshold));
  const [isrExempt, setIsrExempt] = useState(String(SV_2026_LEGAL_PARAMS.isrMonthlyExemptThreshold));
  const [aguinaldoCap, setAguinaldoCap] = useState(String(SV_2026_LEGAL_PARAMS.aguinaldoIsrExemptCap));

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    loadEditableHrLegalParams()
      .then((p) => {
        setWageComercio(String(p.minimumWages?.COMERCIO_SERVICIOS?.monthly ?? SV_2026_LEGAL_PARAMS.minimumWages.COMERCIO_SERVICIOS.monthly));
        setWageMaquila(String(p.minimumWages?.MAQUILA?.monthly ?? SV_2026_LEGAL_PARAMS.minimumWages.MAQUILA.monthly));
        setIsssEmpPct(String(Number(((p.isssEmployeeRate ?? 0.03) * 100).toFixed(4))));
        setIsssPatPct(String(Number(((p.isssEmployerRate ?? 0.075) * 100).toFixed(4))));
        setIsssCap(String(p.isssMonthlyCapSalary ?? 1000));
        setAfpEmpPct(String(Number(((p.afpEmployeeRate ?? 0.0725) * 100).toFixed(4))));
        setAfpPatPct(String(Number(((p.afpEmployerRate ?? 0.0875) * 100).toFixed(4))));
        setIncafPct(String(Number(((p.incafEmployerRate ?? 0.01) * 100).toFixed(4))));
        setIncafMinEmp(String(p.incafMinEmployeesThreshold ?? 10));
        setIsrExempt(String(p.isrMonthlyExemptThreshold ?? 550));
        setAguinaldoCap(String(p.aguinaldoIsrExemptCap ?? 1500));
      })
      .finally(() => setLoading(false));
  }, [open]);

  const handleResetDefaults = () => {
    setWageComercio(String(SV_2026_LEGAL_PARAMS.minimumWages.COMERCIO_SERVICIOS.monthly));
    setWageMaquila(String(SV_2026_LEGAL_PARAMS.minimumWages.MAQUILA.monthly));
    setIsssEmpPct('3');
    setIsssPatPct('7.5');
    setIsssCap('1000');
    setAfpEmpPct('7.25');
    setAfpPatPct('8.75');
    setIncafPct('1');
    setIncafMinEmp('10');
    setIsrExempt('550');
    setAguinaldoCap('1500');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const mCom = Math.max(0, Number(wageComercio) || 408.8);
      const mMaq = Math.max(0, Number(wageMaquila) || 402.32);
      const cap = Math.max(0, Number(isssCap) || 1000);
      const isssEmp = Math.max(0, (Number(isssEmpPct) || 3) / 100);
      const isssPat = Math.max(0, (Number(isssPatPct) || 7.5) / 100);

      const payload = {
        minimumWages: {
          ...SV_2026_LEGAL_PARAMS.minimumWages,
          COMERCIO_SERVICIOS: {
            label: 'Comercio, Servicios e Industria',
            monthly: mCom,
            daily: Number((mCom / 30).toFixed(2)),
          },
          MAQUILA: {
            label: 'Maquila Textil y Confección',
            monthly: mMaq,
            daily: Number((mMaq / 30).toFixed(2)),
          },
        },
        isssEmployeeRate: isssEmp,
        isssEmployerRate: isssPat,
        isssMonthlyCapSalary: cap,
        isssMaxEmployeeMonthly: Number((cap * isssEmp).toFixed(2)),
        isssMaxEmployerMonthly: Number((cap * isssPat).toFixed(2)),
        afpEmployeeRate: Math.max(0, (Number(afpEmpPct) || 7.25) / 100),
        afpEmployerRate: Math.max(0, (Number(afpPatPct) || 8.75) / 100),
        incafEmployerRate: Math.max(0, (Number(incafPct) || 1) / 100),
        incafMinEmployeesThreshold: Math.max(1, Math.round(Number(incafMinEmp) || 10)),
        isrMonthlyExemptThreshold: Math.max(0, Number(isrExempt) || 550),
        aguinaldoIsrExemptCap: Math.max(0, Number(aguinaldoCap) || 1500),
      };

      const res = await saveEditableHrLegalParams(payload);
      if (!res.ok) throw new Error(res.error);
      toast({
        title: 'Parámetros laborales actualizados',
        description: 'Las tasas y topes vigentes quedaron guardados en la configuración del sistema.',
      });
      setOpen(false);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar',
        description: err?.message || 'Error al actualizar parámetros laborales.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl text-xs font-bold gap-1.5">
          <SlidersHorizontal size={13} /> Parámetros de Ley
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl bg-card border-border">
        <DialogHeader>
          <DialogTitle className="text-base font-black text-foreground">
            Parámetros Laborales y Previsionales
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Ajusta salarios mínimos, porcentajes de ISSS, AFP, INCAF y topes exentos sin modificar el código ante cambios de decreto.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="animate-spin text-indigo-500" size={24} />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Salario Mín. Comercio/Servicios ($)</Label>
              <Input type="number" step="0.01" value={wageComercio} onChange={(e) => setWageComercio(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Salario Mín. Maquila ($)</Label>
              <Input type="number" step="0.01" value={wageMaquila} onChange={(e) => setWageMaquila(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">ISSS Empleado (%)</Label>
              <Input type="number" step="0.01" value={isssEmpPct} onChange={(e) => setIsssEmpPct(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">ISSS Patrono (%)</Label>
              <Input type="number" step="0.01" value={isssPatPct} onChange={(e) => setIsssPatPct(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Techo Salarial ISSS Mensual ($)</Label>
              <Input type="number" step="1" value={isssCap} onChange={(e) => setIsssCap(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Tramo Exento ISR Mensual ($)</Label>
              <Input type="number" step="0.01" value={isrExempt} onChange={(e) => setIsrExempt(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">AFP Empleado (%)</Label>
              <Input type="number" step="0.01" value={afpEmpPct} onChange={(e) => setAfpEmpPct(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">AFP Patrono (%)</Label>
              <Input type="number" step="0.01" value={afpPatPct} onChange={(e) => setAfpPatPct(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">INCAF Patrono (%)</Label>
              <Input type="number" step="0.01" value={incafPct} onChange={(e) => setIncafPct(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Mín. Empleados para INCAF</Label>
              <Input type="number" step="1" value={incafMinEmp} onChange={(e) => setIncafMinEmp(e.target.value)} className="h-9 font-mono" />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-[11px] font-bold">Tope Exento de ISR en Aguinaldo ($)</Label>
              <Input type="number" step="1" value={aguinaldoCap} onChange={(e) => setAguinaldoCap(e.target.value)} className="h-9 font-mono" />
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={handleResetDefaults} className="text-xs gap-1.5">
            <RotateCcw size={13} /> Restaurar valores oficiales
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" size="sm" onClick={handleSave} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5">
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              Guardar Parámetros
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
