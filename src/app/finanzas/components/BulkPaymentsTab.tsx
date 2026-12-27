'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { loadUnifiedHrEmployees } from '@/lib/hr-sv-2026';
import { useToast } from '@/hooks/use-toast';
import { Download, FileText, Loader2, RefreshCw } from 'lucide-react';

interface BulkPaymentLine {
  id: string;
  beneficiary: string;
  accountNumber: string;
  bankName: string;
  amount: number;
  reference: string;
}

export default function BulkPaymentsTab() {
  const { toast } = useToast();
  const [bankFormat, setBankFormat] = useState('BAC');
  const [paymentType, setPaymentType] = useState<'Nómina' | 'Proveedores'>('Nómina');
  const [loading, setLoading] = useState(true);
  const [companyName, setCompanyName] = useState('EMPRESA');
  const [payrollLines, setPayrollLines] = useState<BulkPaymentLine[]>([]);
  const [supplierLines, setSupplierLines] = useState<BulkPaymentLine[]>([]);

  const loadRealData = async () => {
    setLoading(true);
    try {
      const [employees, purchRes, suppRes, compRes] = await Promise.all([
        loadUnifiedHrEmployees(),
        supabase
          .from('purchases')
          .select('id, supplier_id, supplier_name, invoice_number, total, payment_status, payment_method')
          .neq('payment_status', 'PAGADO')
          .limit(300),
        supabase.from('suppliers').select('id, name, bank_account, bank_name').limit(300),
        supabase.from('system_config').select('value').eq('key', 'company_profile').maybeSingle(),
      ]);

      const comp = (compRes.data?.value || {}) as any;
      setCompanyName(String(comp.nombreComercial || comp.razonSocial || 'NEXWAY ERP').toUpperCase().slice(0, 36));

      const pLines: BulkPaymentLine[] = employees
        .filter((e) => e.status === 'ACTIVO' && Number(e.baseSalary || 0) > 0)
        .map((e) => ({
          id: e.id,
          beneficiary: e.fullName,
          accountNumber: String(e.bankAccount || 'SIN-CUENTA').trim(),
          bankName: String(e.bankName || e.paymentMethod || 'TRANSFERENCIA'),
          amount: Number(e.baseSalary || 0),
          reference: `PLANILLA-${new Date().toISOString().slice(0, 7)}`,
        }));
      setPayrollLines(pLines);

      const suppById = new Map<string, any>();
      (suppRes.data || []).forEach((s: any) => suppById.set(s.id, s));

      const sLines: BulkPaymentLine[] = (purchRes.data || [])
        .filter((p: any) => Number(p.total || 0) > 0)
        .map((p: any) => {
          const sup = suppById.get(p.supplier_id);
          return {
            id: String(p.id),
            beneficiary: String(p.supplier_name || sup?.name || 'Proveedor'),
            accountNumber: String(sup?.bank_account || 'SIN-CUENTA').trim(),
            bankName: String(sup?.bank_name || 'TRANSFERENCIA'),
            amount: Number(p.total || 0),
            reference: String(p.invoice_number || `CXP-${String(p.id).slice(0, 6)}`),
          };
        });
      setSupplierLines(sLines);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error cargando pagos', description: err?.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRealData();
  }, []);

  const activeLines = useMemo(
    () => (paymentType === 'Nómina' ? payrollLines : supplierLines),
    [paymentType, payrollLines, supplierLines]
  );

  const totalAmount = useMemo(
    () => activeLines.reduce((acc, l) => acc + l.amount, 0),
    [activeLines]
  );

  const handleDownloadTxt = () => {
    if (activeLines.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin registros reales para exportar',
        description:
          paymentType === 'Nómina'
            ? 'No hay colaboradores activos con salario base configurado en RRHH.'
            : 'No hay facturas de proveedores pendientes de pago.',
      });
      return;
    }

    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const header = `01${companyName.padEnd(36, ' ')}${ymd}`;
    const detailLines = activeLines.map((line) => {
      const acc = line.accountNumber.replace(/[^A-Za-z0-9]/g, '').slice(0, 16).padEnd(16, ' ');
      const ben = line.beneficiary.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 24).padEnd(24, ' ');
      const cents = String(Math.round(line.amount * 100)).padStart(12, '0');
      return `02${acc}${ben}${cents}`;
    });
    const footerCount = String(activeLines.length).padStart(8, '0');
    const footerCents = String(Math.round(totalAmount * 100)).padStart(14, '0');
    const footer = `99${footerCount}${footerCents}`;

    const content = [header, ...detailLines, footer].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PAGO_MASIVO_${bankFormat}_${paymentType.toUpperCase()}_${new Date().toISOString().slice(0, 10)}.txt`;
    link.click();
    URL.revokeObjectURL(url);

    toast({
      title: 'Archivo TXT Bancario Generado',
      description: `${activeLines.length} beneficiarios reales exportados por $${totalAmount.toFixed(2)} (${bankFormat}).`,
    });
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      <Card className="border shadow-sm rounded-2xl bg-card overflow-hidden">
        <CardHeader className="bg-card text-card-foreground p-5 border-b border-border flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-black uppercase tracking-tight flex items-center gap-2">
              <FileText className="text-indigo-500" size={18} />
              Generador de Pagos Masivos Bancarios (.TXT)
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs mt-1">
              Genera lotes de transferencia con datos reales desde RRHH (colaboradores activos) o Cuentas por Pagar pendientes.
            </CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={loadRealData} disabled={loading} className="h-8 text-xs gap-1.5">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Actualizar
          </Button>
        </CardHeader>

        <CardContent className="p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-muted/30 p-4 rounded-xl border border-border">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase text-foreground">Formato Bancario</label>
              <Select value={bankFormat} onValueChange={setBankFormat}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="BAC">BAC Credomatic (Banca Empresarial)</SelectItem>
                  <SelectItem value="AGRICOLA">Banco Agrícola (E-Banca Empresarial)</SelectItem>
                  <SelectItem value="CUSCATLAN">Banco Cuscatlán (NetBanking)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase text-foreground">Origen de Pagos</label>
              <Select value={paymentType} onValueChange={(v) => setPaymentType(v as 'Nómina' | 'Proveedores')}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Nómina">Nómina / Salarios Activos ({payrollLines.length})</SelectItem>
                  <SelectItem value="Proveedores">Proveedores Pendientes CxP ({supplierLines.length})</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-end">
              <Button
                onClick={handleDownloadTxt}
                disabled={loading || activeLines.length === 0}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-9 rounded-xl"
              >
                <Download size={14} className="mr-1.5" /> Descargar TXT ({activeLines.length})
              </Button>
            </div>
          </div>

          {loading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="animate-spin text-indigo-500" size={24} />
            </div>
          ) : activeLines.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
              No se encontraron pagos pendientes reales para la categoría seleccionada.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs px-1">
                <span className="font-bold text-muted-foreground">Vista previa del lote ({activeLines.length} líneas)</span>
                <Badge variant="outline" className="font-mono font-black">
                  Total Lote: ${totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Badge>
              </div>
              <div className="max-h-72 overflow-y-auto rounded-xl border border-border divide-y divide-border/60">
                {activeLines.map((line) => (
                  <div key={line.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground truncate">{line.beneficiary}</p>
                      <p className="text-[10.5px] text-muted-foreground font-mono">
                        Cuenta: {line.accountNumber} · {line.bankName} · Ref: {line.reference}
                      </p>
                    </div>
                    <span className="font-mono font-black text-foreground shrink-0">
                      ${line.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
