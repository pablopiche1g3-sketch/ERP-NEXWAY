'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Printer, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { loadPrintBranding, printHtmlDocument } from '@/lib/print-engine';
import {
  SV_2026_LEGAL_PARAMS,
  calculateSeveranceSv2026,
  type HrEmployeeRecord,
  type MinimumWageSector,
  type TerminationTypeSv,
} from '@/lib/hr-sv-2026';

interface SeveranceCalculatorTabProps {
  employees: HrEmployeeRecord[];
}

export default function SeveranceCalculatorTab({ employees }: SeveranceCalculatorTabProps) {
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [monthlySalary, setMonthlySalary] = useState('0');
  const [hireDate, setHireDate] = useState('');
  const [terminationDate, setTerminationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [terminationType, setTerminationType] = useState<TerminationTypeSv>('DESPIDO_SIN_CAUSA');
  const [wageSector, setWageSector] = useState<MinimumWageSector>('COMERCIO_SERVICIOS');
  const [pendingWorkedDays, setPendingWorkedDays] = useState('0');
  const [loansDeduction, setLoansDeduction] = useState('0');
  const [loansMapByEmp, setLoansMapByEmp] = useState<Record<string, number>>({});

  useEffect(() => {
    supabase
      .from('system_config')
      .select('value')
      .eq('key', 'payroll_hr_registry')
      .maybeSingle()
      .then(({ data }) => {
        const loans: any[] = Array.isArray((data?.value as any)?.loans) ? (data?.value as any).loans : [];
        const map: Record<string, number> = {};
        loans.forEach((l) => {
          const bal = Number(l.remaining_balance ?? l.balance ?? 0);
          if (l.profile_id && bal > 0 && String(l.status || '').toUpperCase() !== 'PAGADO') {
            map[l.profile_id] = (map[l.profile_id] || 0) + bal;
          }
        });
        setLoansMapByEmp(map);
      });
  }, []);

  useEffect(() => {
    if (!selectedEmpId && employees.length > 0) {
      const first = employees[0];
      setSelectedEmpId(first.id);
      setMonthlySalary(String(first.baseSalary || 0));
      setHireDate(first.hireDate || '');
      setWageSector(first.wageSector || 'COMERCIO_SERVICIOS');
      setLoansDeduction(String(Number(loansMapByEmp[first.id] || 0).toFixed(2)));
    } else if (selectedEmpId && employees.length > 0) {
      const current = employees.find((e) => e.id === selectedEmpId);
      if (current && (parseFloat(monthlySalary) || 0) <= 0 && Number(current.baseSalary || 0) > 0) {
        setMonthlySalary(String(current.baseSalary));
      }
    }
  }, [employees, selectedEmpId, loansMapByEmp]);

  const handleSelectEmployee = (id: string) => {
    setSelectedEmpId(id);
    const emp = employees.find((e) => e.id === id);
    if (emp) {
      setMonthlySalary(String(emp.baseSalary || 0));
      setHireDate(emp.hireDate || '');
      setWageSector(emp.wageSector || 'COMERCIO_SERVICIOS');
      setLoansDeduction(String(Number(loansMapByEmp[emp.id] || 0).toFixed(2)));
    }
  };

  const selectedEmp = employees.find((e) => e.id === selectedEmpId) || null;

  const result = useMemo(
    () =>
      calculateSeveranceSv2026({
        monthlySalary: parseFloat(monthlySalary) || 0,
        hireDate,
        terminationDate,
        terminationType,
        wageSector,
        pendingWorkedDays: parseFloat(pendingWorkedDays) || 0,
        pendingLoansDeduction: parseFloat(loansDeduction) || 0,
      }),
    [monthlySalary, hireDate, terminationDate, terminationType, wageSector, pendingWorkedDays, loansDeduction]
  );

  const handlePrintSettlement = async () => {
    const branding = await loadPrintBranding('billing');
    const companyName = branding?.companyName || 'EMPRESA';
    const typeLabel =
      terminationType === 'DESPIDO_SIN_CAUSA'
        ? 'Despido sin Causa Justificada (Art. 58 Código de Trabajo)'
        : terminationType === 'RENUNCIA_VOLUNTARIA'
        ? 'Renuncia Voluntaria con Preaviso (Ley de Prestación Económica)'
        : 'Renuncia Ordinaria / Liquidación Proporcional';

    const html = `
      <!doctype html>
      <html>
      <head>
        <meta charset="utf-8" />
        <title>Hoja de Liquidación y Finiquito</title>
        <style>
          body { font-family: Arial, sans-serif; color: #111827; margin: 28px; font-size: 12px; }
          .hdr { border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; }
          .title { font-size: 16px; font-weight: 900; text-transform: uppercase; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 16px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
          th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
          th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
          .num { text-align: right; font-family: monospace; font-weight: bold; }
          .total-row td { background: #ecfdf5; font-size: 14px; font-weight: 900; }
          .sigs { margin-top: 48px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px; text-align: center; }
          .sig-line { border-top: 1px solid #334155; padding-top: 6px; font-size: 11px; }
        </style>
      </head>
      <body>
        <div class="hdr">
          <div>
            <div class="title">${companyName}</div>
            <div>NIT: ${branding?.nit || '—'} · NRC: ${branding?.nrc || '—'}</div>
          </div>
          <div style="text-align:right">
            <div class="title">HOJA DE LIQUIDACIÓN / FINIQUITO</div>
            <div>Fecha de cálculo: ${terminationDate}</div>
          </div>
        </div>
        <div class="grid">
          <div><strong>Colaborador:</strong> ${selectedEmp?.fullName || 'Colaborador'}</div>
          <div><strong>DUI:</strong> ${selectedEmp?.dui || '—'}</div>
          <div><strong>Puesto / Sucursal:</strong> ${selectedEmp?.position || '—'} (${selectedEmp?.branchName || '—'})</div>
          <div><strong>Tipo de Terminación:</strong> ${typeLabel}</div>
          <div><strong>Fecha Ingreso:</strong> ${hireDate || '—'}</div>
          <div><strong>Antigüedad:</strong> ${result.yearsOfService} años (${result.totalDaysWorked} días)</div>
          <div><strong>Salario Mensual Base:</strong> $${(parseFloat(monthlySalary) || 0).toFixed(2)}</div>
          <div><strong>Salario Diario:</strong> $${result.dailySalary.toFixed(2)}</div>
        </div>
        <table>
          <thead>
            <tr><th>Concepto Legal (El Salvador 2026)</th><th>Base / Referencia</th><th class="num">Monto (USD)</th></tr>
          </thead>
          <tbody>
            <tr><td>Salario pendiente de días trabajados</td><td>${pendingWorkedDays} día(s)</td><td class="num">$${result.pendingSalaryAmount.toFixed(2)}</td></tr>
            <tr><td>Indemnización / Prestación de Ley</td><td>${result.indemnityCapApplied ? `Con tope legal ($${result.indemnityCappedDailySalary.toFixed(2)}/día)` : 'Sin tope aplicado'}</td><td class="num">$${result.indemnityAmount.toFixed(2)}</td></tr>
            <tr><td>Vacación Proporcional (+30% recargo)</td><td>${result.proportionalVacationDays} día(s)</td><td class="num">$${result.proportionalVacationAmount.toFixed(2)}</td></tr>
            <tr><td>Aguinaldo Proporcional (Decreto 669)</td><td>${result.proportionalAguinaldoDays} día(s) · Exento ISR ≤ $1,500</td><td class="num">$${result.proportionalAguinaldoAmount.toFixed(2)}</td></tr>
            <tr><td><strong>SUBTOTAL BRUTO LIQUIDACIÓN</strong></td><td></td><td class="num">$${result.grossTotal.toFixed(2)}</td></tr>
            <tr><td>(-) Deducción de Préstamos / Anticipos Pendientes</td><td>Saldo a liquidar</td><td class="num">-$${result.loansDeduction.toFixed(2)}</td></tr>
            <tr class="total-row"><td colspan="2">TOTAL NETO A RECIBIR EN FINIQUITO (USD)</td><td class="num">$${result.netTotal.toFixed(2)}</td></tr>
          </tbody>
        </table>
        <p style="font-size:11px;color:#475569;">
          El colaborador declara recibir a su entera satisfacción el monto neto detallado en el presente documento en concepto de liquidación laboral conforme al Código de Trabajo vigente de la República de El Salvador.
        </p>
        <div class="sigs">
          <div class="sig-line"><strong>Firma Empleador / Representante Legal</strong><br/>${companyName}</div>
          <div class="sig-line"><strong>Firma Colaborador</strong><br/>${selectedEmp?.fullName || ''}<br/>DUI: ${selectedEmp?.dui || '________________'}</div>
        </div>
      </body>
      </html>
    `;
    printHtmlDocument(html, `Finiquito_${(selectedEmp?.fullName || 'Colaborador').replace(/\s+/g, '_')}`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <Card className="lg:col-span-5 rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="p-4 border-b border-border">
          <CardTitle className="text-sm font-black flex items-center gap-2">
            <Calculator size={16} className="text-indigo-500" /> Simulador de Liquidación y Finiquito
          </CardTitle>
          <CardDescription className="text-xs">
            Cálculo conforme al Código de Trabajo vigente (Art. 58, Ley de Renuncia Voluntaria y prestaciones proporcionales).
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 space-y-3 text-xs">
          <div>
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Colaborador</Label>
            <select
              value={selectedEmpId}
              onChange={(e) => handleSelectEmployee(e.target.value)}
              className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
            >
              {employees.length === 0 && <option value="">Sin colaboradores registrados</option>}
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} — ${Number(e.baseSalary || 0).toFixed(2)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Tipo de Terminación</Label>
            <select
              value={terminationType}
              onChange={(e) => setTerminationType(e.target.value as TerminationTypeSv)}
              className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
            >
              <option value="DESPIDO_SIN_CAUSA">Despido sin Causa (30d/año · Tope 4 sal. mín.)</option>
              <option value="RENUNCIA_VOLUNTARIA">Renuncia Voluntaria ≥2 años (15d/año · Tope 2 sal. mín.)</option>
              <option value="RENUNCIA_ORDINARIA">Renuncia Ordinaria (Solo proporcionales)</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha de Ingreso</Label>
              <Input type="date" value={hireDate} onChange={(e) => setHireDate(e.target.value)} className="h-9 mt-1 font-mono text-xs" />
            </div>
            <div>
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha de Retiro</Label>
              <Input type="date" value={terminationDate} onChange={(e) => setTerminationDate(e.target.value)} className="h-9 mt-1 font-mono text-xs" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Salario según Planilla ($)</Label>
              <Input type="number" step="0.01" min={0} value={monthlySalary} onChange={(e) => setMonthlySalary(e.target.value)} className="h-9 mt-1 font-mono font-bold text-xs" />
              <p className="text-[10px] text-muted-foreground mt-1">
                {selectedEmp && Number(selectedEmp.baseSalary || 0) > 0
                  ? `Sincronizado de Planilla ($${Number(selectedEmp.baseSalary).toFixed(2)}/mes). Editable para simular.`
                  : 'Sin salario asignado en Planilla aún.'}
              </p>
            </div>
            <div>
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Sector Salario Mín. MTPS</Label>
              <select
                value={wageSector}
                onChange={(e) => setWageSector(e.target.value as MinimumWageSector)}
                className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold"
              >
                {Object.entries(SV_2026_LEGAL_PARAMS.minimumWages).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label} (${v.monthly.toFixed(2)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Días Trabajados Pendientes</Label>
              <Input type="number" min={0} max={31} value={pendingWorkedDays} onChange={(e) => setPendingWorkedDays(e.target.value)} className="h-9 mt-1 font-mono text-xs" />
            </div>
            <div>
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">(-) Préstamos Pendientes ($)</Label>
              <Input type="number" step="0.01" min={0} value={loansDeduction} onChange={(e) => setLoansDeduction(e.target.value)} className="h-9 mt-1 font-mono text-xs" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-7 rounded-2xl border-border bg-card shadow-sm flex flex-col justify-between">
        <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black">Desglose de Liquidación</CardTitle>
            <CardDescription className="text-xs">
              Antigüedad calculada: <strong>{result.yearsOfService} años</strong> ({result.totalDaysWorked} días) · Salario diario: <strong>${result.dailySalary.toFixed(2)}</strong>
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={!hireDate || (parseFloat(monthlySalary) || 0) <= 0}
            onClick={handlePrintSettlement}
            className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
          >
            <Printer size={13} /> Imprimir Finiquito (Carta)
          </Button>
        </CardHeader>

        <CardContent className="p-4 space-y-3 text-xs flex-1">
          <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
            <div className="p-3 flex items-center justify-between">
              <div>
                <div className="font-bold">1. Salario Pendiente de Días Trabajados</div>
                <div className="text-[10.5px] text-muted-foreground">{pendingWorkedDays} día(s) × ${result.dailySalary.toFixed(2)}</div>
              </div>
              <span className="font-mono font-bold text-sm">${result.pendingSalaryAmount.toFixed(2)}</span>
            </div>

            <div className="p-3 flex items-center justify-between">
              <div>
                <div className="font-bold flex items-center gap-1.5">
                  2. Indemnización / Prestación de Ley
                  {result.indemnityCapApplied && (
                    <Badge variant="outline" className="text-[9px] border-amber-500/40 bg-amber-500/10 text-amber-700">
                      Tope legal aplicado
                    </Badge>
                  )}
                </div>
                <div className="text-[10.5px] text-muted-foreground">
                  Base diaria usada: ${result.indemnityCappedDailySalary.toFixed(2)}/día
                </div>
              </div>
              <span className="font-mono font-bold text-sm text-indigo-600 dark:text-indigo-400">
                ${result.indemnityAmount.toFixed(2)}
              </span>
            </div>

            <div className="p-3 flex items-center justify-between">
              <div>
                <div className="font-bold">3. Vacación Proporcional (+30% recargo)</div>
                <div className="text-[10.5px] text-muted-foreground">{result.proportionalVacationDays} día(s) proporcionales</div>
              </div>
              <span className="font-mono font-bold text-sm">${result.proportionalVacationAmount.toFixed(2)}</span>
            </div>

            <div className="p-3 flex items-center justify-between">
              <div>
                <div className="font-bold">4. Aguinaldo Proporcional (Decreto 669)</div>
                <div className="text-[10.5px] text-muted-foreground">
                  {result.proportionalAguinaldoDays} día(s) · Exento ISR: ${result.aguinaldoExemptAmount.toFixed(2)}
                  {result.aguinaldoTaxableExcess > 0 ? ` · Gravado: $${result.aguinaldoTaxableExcess.toFixed(2)}` : ''}
                </div>
              </div>
              <span className="font-mono font-bold text-sm">${result.proportionalAguinaldoAmount.toFixed(2)}</span>
            </div>

            {result.loansDeduction > 0 && (
              <div className="p-3 flex items-center justify-between bg-rose-500/[0.04]">
                <div className="font-bold text-rose-700 dark:text-rose-400">(-) Saldo Préstamos / Anticipos Pendientes</div>
                <span className="font-mono font-bold text-sm text-rose-600">-${result.loansDeduction.toFixed(2)}</span>
              </div>
            )}

            <div className="p-4 flex items-center justify-between bg-emerald-500/10">
              <div className="font-black text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck size={16} /> TOTAL NETO FINIQUITO (USD)
              </div>
              <span className="font-mono font-black text-xl text-emerald-700 dark:text-emerald-400">
                ${result.netTotal.toFixed(2)}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
