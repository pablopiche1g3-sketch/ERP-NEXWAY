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
  const [isrT2Max, setIsrT2Max] = useState(String(SV_2026_LEGAL_PARAMS.isrTramo2MaxMonthly ?? 895.24));
  const [isrT2Fixed, setIsrT2Fixed] = useState(String(SV_2026_LEGAL_PARAMS.isrTramo2FixedMonthly ?? 17.67));
  const [isrT3Max, setIsrT3Max] = useState(String(SV_2026_LEGAL_PARAMS.isrTramo3MaxMonthly ?? 2038.1));
  const [isrT3Fixed, setIsrT3Fixed] = useState(String(SV_2026_LEGAL_PARAMS.isrTramo3FixedMonthly ?? 60.0));
  const [isrT4Fixed, setIsrT4Fixed] = useState(String(SV_2026_LEGAL_PARAMS.isrTramo4FixedMonthly ?? 288.57));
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
        setIsrT2Max(String(p.isrTramo2MaxMonthly ?? 895.24));
        setIsrT2Fixed(String(p.isrTramo2FixedMonthly ?? 17.67));
        setIsrT3Max(String(p.isrTramo3MaxMonthly ?? 2038.1));
        setIsrT3Fixed(String(p.isrTramo3FixedMonthly ?? 60.0));
        setIsrT4Fixed(String(p.isrTramo4FixedMonthly ?? 288.57));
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
    setIsrT2Max('895.24');
    setIsrT2Fixed('17.67');
    setIsrT3Max('2038.1');
    setIsrT3Fixed('60');
    setIsrT4Fixed('288.57');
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
        isrTramo2MaxMonthly: Math.max(0, Number(isrT2Max) || 895.24),
        isrTramo2FixedMonthly: Math.max(0, Number(isrT2Fixed) || 0),
        isrTramo3MaxMonthly: Math.max(0, Number(isrT3Max) || 2038.1),
        isrTramo3FixedMonthly: Math.max(0, Number(isrT3Fixed) || 0),
        isrTramo4FixedMonthly: Math.max(0, Number(isrT4Fixed) || 0),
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
            <div className="sm:col-span-2 pt-2 mt-1 border-t border-border">
              <p className="text-[11px] font-black text-foreground uppercase tracking-wide">
                Tramos Mensuales ISR (Tabla MH El Salvador · Quincenal = ÷2)
              </p>
              <p className="text-[10px] text-muted-foreground mb-2">
                Valida cuotas fijas y límites de cada tramo con tu contador conforme al decreto MH vigente.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold">T2 Hasta ($)</Label>
                  <Input type="number" step="0.01" value={isrT2Max} onChange={(e) => setIsrT2Max(e.target.value)} className="h-8 font-mono text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold">T2 Cuota Fija</Label>
                  <Input type="number" step="0.01" value={isrT2Fixed} onChange={(e) => setIsrT2Fixed(e.target.value)} className="h-8 font-mono text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold">T3 Hasta ($)</Label>
                  <Input type="number" step="0.01" value={isrT3Max} onChange={(e) => setIsrT3Max(e.target.value)} className="h-8 font-mono text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold">T3 Cuota Fija</Label>
                  <Input type="number" step="0.01" value={isrT3Fixed} onChange={(e) => setIsrT3Fixed(e.target.value)} className="h-8 font-mono text-xs" />
                </div>
                <div className="space-y-1 col-span-2 sm:col-span-1">
                  <Label className="text-[10px] font-bold">T4 Cuota Fija</Label>
                  <Input type="number" step="0.01" value={isrT4Fixed} onChange={(e) => setIsrT4Fixed(e.target.value)} className="h-8 font-mono text-xs" />
                </div>
              </div>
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
