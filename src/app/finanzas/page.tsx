'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import CxcTab from './components/CxcTab';
import CxpTab from './components/CxpTab';
import QuedanTab from './components/QuedanTab';
import CashFlowTab from './components/CashFlowTab';
import BudgetVsActualTab from './components/BudgetVsActualTab';
import BankingTab from './components/BankingTab';
import CreditScoringTab from './components/CreditScoringTab';
import BulkPaymentsTab from './components/BulkPaymentsTab';
import InvoiceCrossTab from './components/InvoiceCrossTab';
import BankReconciliationTab from './components/BankReconciliationTab';
import CashRemittancesTab from './components/CashRemittancesTab';
import {
  CalendarClock,
  TrendingUp,
  Building2,
  ShieldCheck,
  FileText,
  Users,
  DollarSign,
  Receipt,
  Loader2,
  ArrowLeftRight,
  Scale,
  Wallet,
  Landmark,
} from 'lucide-react';
import { ModeToggle } from '@/components/mode-toggle';
import { ModuleManualButton } from '@/components/ModuleManualButton';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { loadBankAccountsForTreasury } from '@/lib/treasury-documents';
import { useTenantPlan } from '@/contexts/TenantPlanContext';

function FinanzasContent() {
  const { payrollEnabled, isTabVisible, isSubTabVisible } = useTenantPlan();
  const showCxc = isTabVisible('finanzas_cxc');
  const showCxp = isTabVisible('finanzas_cxp');
  const showQuedan = isTabVisible('quedan');
  const showBancos = isTabVisible('bancos');
  const showNomina = payrollEnabled && (isTabVisible('nomina') || isTabVisible('anticipos'));
  const showRemesas = isSubTabVisible('finanzas_remesas');

  const firstAllowedTab = showCxc
    ? 'cxc'
    : showCxp
    ? 'cxp'
    : showQuedan
    ? 'quedan'
    : showBancos
    ? 'banking'
    : 'cashflow';

  const searchParams = useSearchParams();
  const queryTab = searchParams?.get('tab');
  const [activeTab, setActiveTab] = useState(queryTab || firstAllowedTab);
  const [cxcSubView, setCxcSubView] = useState<'cartera' | 'scoring'>('cartera');
  const [cxpSubView, setCxpSubView] = useState<'facturas' | 'cruce'>('facturas');
  const [bankingSubView, setBankingSubView] = useState<'cuentas' | 'remesas' | 'conciliacion' | 'txt'>('cuentas');
  const [cashFlowSubView, setCashFlowSubView] = useState<'forecast' | 'budget'>('forecast');
  const [treasuryBar, setTreasuryBar] = useState({
    banksTotal: 0,
    expectedIn7d: 0,
    committedOut7d: 0,
    loaded: false,
  });

  useEffect(() => {
    const loadTreasuryStrip = async () => {
      try {
        const [banks, salesRows, purchasesRows, cfgRes] = await Promise.all([
          loadBankAccountsForTreasury(),
          fetchAllSupabaseRows<any>('sales', 'id, total, created_at, status, payment_method'),
          fetchAllSupabaseRows<any>('purchases', 'id, total, created_at, status, payment_status, payment_method, credit_days'),
          supabase
            .from('system_config')
            .select('key, value')
            .in('key', ['cxc_payments_registry', 'cxp_payments_registry', 'cxp_payment_authorizations']),
        ]);

        const banksTotal = banks.reduce((s, b) => s + (Number(b.current_balance) || 0), 0);
        const cfgRows = cfgRes.data || [];
        const cxcPays: any[] = cfgRows.find((r: any) => r.key === 'cxc_payments_registry')?.value || [];
        const cxpPays: any[] = cfgRows.find((r: any) => r.key === 'cxp_payments_registry')?.value || [];
        const authMap: Record<string, any> = cfgRows.find((r: any) => r.key === 'cxp_payment_authorizations')?.value || {};

        const nowMs = Date.now();
        const horizonMs = nowMs + 7 * 24 * 60 * 60 * 1000;

        const cxcPaidBySale: Record<string, number> = {};
        cxcPays.forEach((p: any) => {
          if (p?.sale_id) cxcPaidBySale[p.sale_id] = (cxcPaidBySale[p.sale_id] || 0) + (Number(p.amount) || 0);
        });

        let expectedIn7d = 0;
        (salesRows || []).forEach((s: any) => {
          if (s.status === 'CANCELADA') return;
          const pm = String(s.payment_method || '').toLowerCase();
          if (!pm.includes('credito') && !pm.includes('crédito') && s.status !== 'PENDIENTE') return;
          const bal = Math.max(0, (Number(s.total) || 0) - (cxcPaidBySale[s.id] || 0));
          if (bal <= 0.01) return;
          const dueMs = new Date(s.created_at || nowMs).getTime() + 30 * 24 * 60 * 60 * 1000;
          if (dueMs <= horizonMs) expectedIn7d += bal;
        });

        const cxpPaidByPurchase: Record<string, number> = {};
        cxpPays.forEach((p: any) => {
          if (p?.purchase_id) cxpPaidByPurchase[p.purchase_id] = (cxpPaidByPurchase[p.purchase_id] || 0) + (Number(p.amount) || 0);
        });

        let committedOut7d = 0;
        (purchasesRows || []).forEach((p: any) => {
          if (p.payment_status === 'PAGADO') return;
          const pm = String(p.payment_method || '').toLowerCase();
          if (!pm.includes('credito') && !pm.includes('crédito') && p.payment_status !== 'PENDIENTE' && p.status !== 'PENDIENTE') return;
          const bal = Math.max(0, (Number(p.total) || 0) - (cxpPaidByPurchase[p.id] || 0));
          if (bal <= 0.01) return;
          const days = Number(p.credit_days) || 30;
          const dueMs = new Date(p.created_at || nowMs).getTime() + days * 24 * 60 * 60 * 1000;
          if (authMap[p.id]?.authorized || dueMs <= horizonMs) {
            committedOut7d += bal;
          }
        });

        setTreasuryBar({
          banksTotal: Number(banksTotal.toFixed(2)),
          expectedIn7d: Number(expectedIn7d.toFixed(2)),
          committedOut7d: Number(committedOut7d.toFixed(2)),
          loaded: true,
        });
      } catch {
        setTreasuryBar((prev) => ({ ...prev, loaded: true }));
      }
    };
    loadTreasuryStrip();
    window.addEventListener('nexway:bms-sync', loadTreasuryStrip);
    return () => window.removeEventListener('nexway:bms-sync', loadTreasuryStrip);
  }, []);

  useEffect(() => {
    const paramTab = searchParams?.get('tab');
    const paramSub = searchParams?.get('sub');
    if (!paramTab) return;
    if (paramTab === 'scoring') {
      setActiveTab('cxc');
      setCxcSubView('scoring');
    } else if (paramTab === 'bulk') {
      setActiveTab('banking');
      setBankingSubView('txt');
    } else if (paramTab === 'remesas') {
      setActiveTab('banking');
      setBankingSubView('remesas');
    } else if (paramTab === 'advances') {
      setActiveTab('payroll');
    } else {
      setActiveTab(paramTab);
      if (paramTab === 'banking' && (paramSub === 'remesas' || paramSub === 'conciliacion' || paramSub === 'txt' || paramSub === 'cuentas')) {
        setBankingSubView(paramSub);
      }
    }
  }, [searchParams]);

  return (
    <div className="flex-1 space-y-5 p-4 md:p-8 pt-6 animate-in fade-in duration-300">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-600 dark:text-indigo-400 shadow-sm">
            <CalendarClock className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-2xl font-black tracking-tight text-foreground">Finanzas y Créditos</h2>
            <p className="text-xs text-muted-foreground font-medium">
              Control de Cuentas por Cobrar (CXC), Cuentas por Pagar (CXP), Quedan, Tesorería Bancaria, Flujo de Caja y Planilla RH.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ModuleManualButton moduleKey="finanzas" />
          <ModeToggle />
        </div>
      </div>

      {/* Barra Ejecutiva de Tesorería y Liquidez Semanal (Estilo Dynamics 365) */}
      {treasuryBar.loaded && (() => {
        const projectedNet = treasuryBar.banksTotal + treasuryBar.expectedIn7d - treasuryBar.committedOut7d;
        return (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl border border-emerald-500/25 bg-card shadow-sm flex items-center justify-between gap-2">
              <div>
                <div className="text-[9.5px] font-black uppercase tracking-wider text-muted-foreground">Saldo en Bancos</div>
                <div className="text-lg font-mono font-black text-emerald-600 dark:text-emerald-400">
                  ${treasuryBar.banksTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <Wallet size={18} className="text-emerald-500/70 shrink-0" />
            </div>

            <div className="p-3.5 rounded-2xl border border-indigo-500/25 bg-card shadow-sm flex items-center justify-between gap-2">
              <div>
                <div className="text-[9.5px] font-black uppercase tracking-wider text-muted-foreground">Cobros Esperados (7d)</div>
                <div className="text-lg font-mono font-black text-indigo-600 dark:text-indigo-400">
                  +${treasuryBar.expectedIn7d.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <TrendingUp size={18} className="text-indigo-500/70 shrink-0" />
            </div>

            <div className="p-3.5 rounded-2xl border border-amber-500/25 bg-card shadow-sm flex items-center justify-between gap-2">
              <div>
                <div className="text-[9.5px] font-black uppercase tracking-wider text-muted-foreground">Pagos Autoriz. / 7d</div>
                <div className="text-lg font-mono font-black text-amber-600 dark:text-amber-400">
                  -${treasuryBar.committedOut7d.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <Receipt size={18} className="text-amber-500/70 shrink-0" />
            </div>

            <div className={`p-3.5 rounded-2xl border bg-card shadow-sm flex items-center justify-between gap-2 ${projectedNet >= 0 ? 'border-emerald-500/35' : 'border-rose-500/45 bg-rose-500/[0.04]'}`}>
              <div>
                <div className="text-[9.5px] font-black uppercase tracking-wider text-muted-foreground">Liquidez Neta Proyectada</div>
                <div className={`text-lg font-mono font-black ${projectedNet >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  ${projectedNet.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <Scale size={18} className={projectedNet >= 0 ? 'text-emerald-500/70 shrink-0' : 'text-rose-500 shrink-0'} />
            </div>
          </div>
        );
      })()}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5 w-full">
        <TabsList className="bg-muted/50 dark:bg-white/5 border border-border dark:border-white/10 p-1 h-auto rounded-[22px] flex flex-wrap w-fit max-w-full justify-start gap-1">
          {showCxc && (
            <TabsTrigger
              value="cxc"
              className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
            >
              <DollarSign size={14} /> 1. Cuentas por Cobrar (CXC)
            </TabsTrigger>
          )}
          {showCxp && (
            <TabsTrigger
              value="cxp"
              className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
            >
              <Receipt size={14} /> 2. Cuentas por Pagar (CXP)
            </TabsTrigger>
          )}
          {showQuedan && (
            <TabsTrigger
              value="quedan"
              className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
            >
              <FileText size={14} /> 3. Gestión de Quedan
            </TabsTrigger>
          )}
          {showBancos && (
            <TabsTrigger
              value="banking"
              className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
            >
              <Building2 size={14} /> 4. Bancos & Pagos TXT
            </TabsTrigger>
          )}
          <TabsTrigger
            value="cashflow"
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <TrendingUp size={14} /> 5. Flujo de Caja (Cash Flow)
          </TabsTrigger>
          {showNomina && (
            <TabsTrigger
              value="payroll"
              className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
            >
              <Users size={14} /> 6. Nómina, Bonos & Anticipos
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="cxc" className="space-y-4 outline-none">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border/70 p-1.5 rounded-2xl w-fit shadow-sm">
            <Button
              size="sm"
              variant={cxcSubView === 'cartera' ? 'default' : 'ghost'}
              onClick={() => setCxcSubView('cartera')}
              className="rounded-xl text-xs h-8 font-bold gap-1.5"
            >
              <DollarSign size={14} /> Cartera de Créditos y Abonos
            </Button>
            <Button
              size="sm"
              variant={cxcSubView === 'scoring' ? 'default' : 'ghost'}
              onClick={() => setCxcSubView('scoring')}
              className="rounded-xl text-xs h-8 font-bold gap-1.5"
            >
              <ShieldCheck size={14} /> Evaluador Credit Scoring (Riesgo)
            </Button>
          </div>
          {cxcSubView === 'cartera' ? <CxcTab /> : <CreditScoringTab />}
        </TabsContent>

        <TabsContent value="cxp" className="space-y-4 outline-none">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border/70 p-1.5 rounded-2xl w-fit shadow-sm">
            <Button
              size="sm"
              variant={cxpSubView === 'facturas' ? 'default' : 'ghost'}
              onClick={() => setCxpSubView('facturas')}
              className="rounded-xl text-xs h-8 font-bold gap-1.5"
            >
              <ShieldCheck size={14} /> Facturas por Pagar y Autorización
            </Button>
            <Button
              size="sm"
              variant={cxpSubView === 'cruce' ? 'default' : 'ghost'}
              onClick={() => setCxpSubView('cruce')}
              className="rounded-xl text-xs h-8 font-bold gap-1.5"
            >
              <ArrowLeftRight size={14} /> Compensación Cliente / Proveedor
            </Button>
          </div>
          {cxpSubView === 'facturas' ? (
            <CxpTab />
          ) : (
            <InvoiceCrossTab mode="cruce" />
          )}
        </TabsContent>

        <TabsContent value="quedan" className="outline-none">
          <QuedanTab />
        </TabsContent>

        <TabsContent value="banking" className="space-y-4 outline-none">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border/70 p-1.5 rounded-2xl w-fit shadow-sm">
            <Button
              size="sm"
              variant={bankingSubView === 'cuentas' ? 'default' : 'ghost'}
              onClick={() => setBankingSubView('cuentas')}
              className="rounded-xl text-xs h-8 font-bold gap-1.5"
            >
              <Building2 size={14} /> Cuentas Bancarias
            </Button>
            {showRemesas && (
              <Button
                size="sm"
                variant={bankingSubView === 'remesas' ? 'default' : 'ghost'}
                onClick={() => setBankingSubView('remesas')}
                className="rounded-xl text-xs h-8 font-bold gap-1.5"
              >
                <Landmark size={14} /> Remesas de Caja
              </Button>
            )}
            <Button
              size="sm"
              variant={bankingSubView === 'conciliacion' ? 'default' : 'ghost'}
              onClick={() => setBankingSubView('conciliacion')}
              className="rounded-xl text-xs h-8 font-bold gap-1.5"
            >
              <Scale size={14} /> Conciliación Bancaria (1102)
            </Button>
            <Button
              size="sm"
              variant={bankingSubView === 'txt' ? 'default' : 'ghost'}
              onClick={() => setBankingSubView('txt')}
              className="rounded-xl text-xs h-8 font-bold gap-1.5"
            >
              <FileText size={14} /> Pagos Masivos TXT (Planilla / Proveedores)
            </Button>
          </div>
          {bankingSubView === 'cuentas' ? (
            <BankingTab />
          ) : bankingSubView === 'remesas' ? (
            <CashRemittancesTab />
          ) : bankingSubView === 'conciliacion' ? (
            <BankReconciliationTab />
          ) : (
            <BulkPaymentsTab />
          )}
        </TabsContent>

        <TabsContent value="cashflow" className="outline-none space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 bg-card border border-border p-1.5 rounded-2xl w-fit shadow-sm">
            <Button
              type="button"
              size="sm"
              variant={cashFlowSubView === 'forecast' ? 'default' : 'ghost'}
              onClick={() => setCashFlowSubView('forecast')}
              className="rounded-xl h-8 text-xs font-bold gap-1.5"
            >
              <TrendingUp size={13} /> Proyección 13 Semanas
            </Button>
            <Button
              type="button"
              size="sm"
              variant={cashFlowSubView === 'budget' ? 'default' : 'ghost'}
              onClick={() => setCashFlowSubView('budget')}
              className="rounded-xl h-8 text-xs font-bold gap-1.5"
            >
              <Scale size={13} /> Presupuesto vs. Real
            </Button>
          </div>
          {cashFlowSubView === 'forecast' ? <CashFlowTab /> : <BudgetVsActualTab />}
        </TabsContent>

        <TabsContent value="payroll" className="outline-none">
          <div className="p-8 rounded-2xl border border-border bg-card text-center space-y-3 max-w-xl mx-auto my-6">
            <Users className="h-10 w-10 mx-auto text-emerald-500" />
            <h3 className="text-base font-black text-foreground">
              Planilla y Talento Humano ahora viven unificados en Recursos Humanos (/rrhh)
            </h3>
            <p className="text-xs text-muted-foreground">
              Para evitar trabajar en dos pantallas distintas, toda la gestión de Expedientes 360°, Planilla SV 2026, Anticipos, Asistencia, Liquidaciones y Tablero Ejecutivo se centralizó en el módulo de Recursos Humanos.
            </p>
            <Button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') window.location.href = '/rrhh?tab=planilla';
              }}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs h-10 px-5"
            >
              Ir a Recursos Humanos → Planilla SV
            </Button>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function FinanzasPage() {
  return (
    <Suspense fallback={<div className="p-8 flex justify-center"><Loader2 className="animate-spin text-indigo-500" /></div>}>
      <FinanzasContent />
    </Suspense>
  );
}
