'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/supabase/client';
import { fetchSystemAppUsers, getSafeOperatorLabel, isPlatformOwnerHiddenEmail } from '@/lib/session-operator';
import { useUser } from '@/supabase/use-user';
import {
  buildPayrollSlipDocumentHtml,
  buildCompactPayrollSlipsGridHtml,
  buildPayrollSignatureSheetHtml,
  loadPrintBranding,
  printHtmlDocument,
} from '@/lib/print-engine';
import {
  buildLoanSchedule,
  calculateElSalvadorEmployerCost,
  calculateElSalvadorStatutory,
  formatFriendlyDateEs,
  getNextQuincenaDate,
  isAccountingPeriodClosedForDate,
  postCommissionDirectAccountingEntry,
  postLoanDisbursementAccountingEntry,
  postLoanExtraPaymentAccountingEntry,
  postPayrollAccountingEntry,
  type CommissionGoalConfig,
  type PayrollFrequency,
  type PayrollPaymentAccount,
  type PayrollRunEmployeeDetail,
  type PayrollRunRecord,
} from '@/lib/payroll-helpers';
import {
  getActiveHrLegalParams,
  loadEditableHrLegalParams,
  loadUnifiedHrEmployees,
  loadHrOvertimeAndLeaves,
  type HrOvertimeOrLeaveRecord,
} from '@/lib/hr-sv-2026';
import { reverseDoubleEntryJournal } from '@/lib/accounting-journal';
import { useToast } from '@/hooks/use-toast';
import {
  Banknote,
  Landmark,
  Gift,
  Users,
  Save,
  Loader2,
  PlusCircle,
  CheckCircle2,
  Calculator,
  Printer,
  ClipboardList,
  History,
  Target,
  Calendar,
  Download,
  Eye,
  RotateCcw,
  BookOpen,
  DollarSign,
  TrendingUp,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';

export default function PayrollTab() {
  const { toast } = useToast();
  const { user, loading: authLoading } = useUser();
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'salaries' | 'loans' | 'bonuses' | 'history'>('salaries');

  // Datos maestros persistidos en system_config('payroll_hr_registry')
  const [employees, setEmployees] = useState<any[]>([]);
  const [loans, setLoans] = useState<any[]>([]);
  const [bonuses, setBonuses] = useState<any[]>([]);
  const [payrollHistory, setPayrollHistory] = useState<PayrollRunRecord[]>([]);
  const [commissionGoals, setCommissionGoals] = useState<Record<string, CommissionGoalConfig>>({});
  const [salesRecords, setSalesRecords] = useState<any[]>([]);

  // Configuración de la corrida actual de planilla
  const [payrollPeriod, setPayrollPeriod] = useState(
    `${new Date().getFullYear()}-${(new Date().getMonth() + 1).toString().padStart(2, '0')}`
  );
  const [payrollFrequency, setPayrollFrequency] = useState<PayrollFrequency>('MENSUAL');
  const [paymentAccount, setPaymentAccount] = useState<PayrollPaymentAccount>('1102');
  const [postToAccounting, setPostToAccounting] = useState(true);
  const [showIsrTable, setShowIsrTable] = useState(false);

  // Salarios editables y novedades de la corrida actual
  const [baseSalaries, setBaseSalaries] = useState<Record<string, number>>({});
  const [overtimeMap, setOvertimeMap] = useState<Record<string, number>>({});
  const [otherDedMap, setOtherDedMap] = useState<Record<string, number>>({});
  const [hrOvertimeLeaves, setHrOvertimeLeaves] = useState<HrOvertimeOrLeaveRecord[]>([]);
  const [includeHrExtrasAuto, setIncludeHrExtrasAuto] = useState<boolean>(true);
  const [isProcessingPayroll, setIsProcessingPayroll] = useState(false);
  const [savingSalaries, setSavingSalaries] = useState(false);

  // Modal: Otorgar Préstamo explícito por quincena
  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false);
  const [loanEmployeeId, setLoanEmployeeId] = useState('');
  const [loanAmount, setLoanAmount] = useState('');
  const [loanInstallment, setLoanInstallment] = useState('');
  const [loanFrequency, setLoanFrequency] = useState<PayrollFrequency>('QUINCENAL');
  const [loanStartDate, setLoanStartDate] = useState<string>(() => getNextQuincenaDate());
  const [loanPaymentAccount, setLoanPaymentAccount] = useState<PayrollPaymentAccount>('1102');
  const [loanPostAccounting, setLoanPostAccounting] = useState(true);
  const [loanReason, setLoanReason] = useState('');
  const [isSavingLoan, setIsSavingLoan] = useState(false);

  // Modal: Ver cronograma de préstamo / Abono extra
  const [viewingLoan, setViewingLoan] = useState<any | null>(null);
  const [extraPaymentLoan, setExtraPaymentLoan] = useState<any | null>(null);
  const [extraPaymentAmount, setExtraPaymentAmount] = useState('');
  const [extraPaymentAccount, setExtraPaymentAccount] = useState<PayrollPaymentAccount>('1101');
  const [savingExtraPayment, setSavingExtraPayment] = useState(false);

  // Modal: Bono Manual + Metas de Comisiones
  const [isBonusModalOpen, setIsBonusModalOpen] = useState(false);
  const [bonusEmployeeId, setBonusEmployeeId] = useState('');
  const [bonusAmount, setBonusAmount] = useState('');
  const [bonusReason, setBonusReason] = useState('');
  const [bonusPayMode, setBonusPayMode] = useState<'PAYROLL' | 'DIRECT'>('PAYROLL');
  const [bonusPayAccount, setBonusPayAccount] = useState<PayrollPaymentAccount>('1102');
  const [isSavingBonus, setIsSavingBonus] = useState(false);

  // Filtro de mes para evaluación de metas de comisiones
  const [commissionMonth, setCommissionMonth] = useState<string>(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
  );
  const [editingGoalEmp, setEditingGoalEmp] = useState<any | null>(null);
  const [goalAmountInput, setGoalAmountInput] = useState('');
  const [goalPctInput, setGoalPctInput] = useState('3');
  const [goalRequireFull, setGoalRequireFull] = useState(true);
  const [savingGoal, setSavingGoal] = useState(false);

  // Modal: Detalle de planilla histórica
  const [viewingRun, setViewingRun] = useState<PayrollRunRecord | null>(null);
  // Método de pago compacto por colaborador (Efectivo vs Transferencia) y régimen de comisiones (Planilla vs Sujeto Excluido DTE-14)
  const [employeePayMethods, setEmployeePayMethods] = useState<Record<string, 'EFECTIVO' | 'TRANSFERENCIA'>>({});
  const [employeeFiscalRegime, setEmployeeFiscalRegime] = useState<Record<string, 'PLANILLA' | 'SUJETO_EXCLUIDO'>>({});
  const [hrDuiMap, setHrDuiMap] = useState<Record<string, string>>({});

  const getEmployeeName = (emp: any) =>
    emp?.full_name || emp?.permissions?.full_name || emp?.email?.split('@')[0] || 'Colaborador';

  const loadData = async () => {
    setLoading(true);
    try {
      const [appUsers, unifiedHr, hrNovelties, cfgRes, salesRes] = await Promise.all([
        fetchSystemAppUsers(),
        loadUnifiedHrEmployees().catch(() => []),
        loadHrOvertimeAndLeaves().catch(() => []),
        supabase.from('system_config').select('value').eq('key', 'payroll_hr_registry').maybeSingle(),
        supabase.from('sales').select('id, total, status, created_at, seller_email').order('created_at', { ascending: false }).limit(800),
      ]);
      setHrOvertimeLeaves(hrNovelties || []);

      const erpProfs = (appUsers || []).filter((p: any) => !isPlatformOwnerHiddenEmail(p?.email));
      const erpIds = new Set(erpProfs.map((p: any) => String(p.id)));
      const hrOnlyProfs = (unifiedHr || [])
        .filter((e) => !e.hasErpAccount && e.status === 'ACTIVO' && !erpIds.has(e.id))
        .map((e) => ({
          id: e.id,
          email: e.email || `${e.id}@rrhh.local`,
          full_name: e.fullName,
          role: e.position || 'Colaborador RRHH',
          base_salary: Number(e.baseSalary || 0),
          isHrOnly: true,
        }));
      const profs = [...erpProfs, ...hrOnlyProfs];
      const nextDuiMap: Record<string, string> = {};
      (unifiedHr || []).forEach((e: any) => {
        if (!e?.dui) return;
        const cleanDui = String(e.dui).trim();
        if (!cleanDui) return;
        if (e.id) nextDuiMap[String(e.id)] = cleanDui;
        if (e.email) nextDuiMap[String(e.email).toLowerCase().trim()] = cleanDui;
      });
      setHrDuiMap(nextDuiMap);
      setEmployees(profs);
      setSalesRecords(salesRes.data || []);

      const hrData = cfgRes.data?.value && typeof cfgRes.data.value === 'object' ? (cfgRes.data.value as any) : {};
      const savedLoans: any[] = Array.isArray(hrData.loans) ? hrData.loans : [];
      const savedBonuses: any[] = Array.isArray(hrData.bonuses) ? hrData.bonuses : [];
      const savedSalaries: Record<string, number> =
        hrData.baseSalaries && typeof hrData.baseSalaries === 'object' ? hrData.baseSalaries : {};
      const savedHistory: PayrollRunRecord[] = Array.isArray(hrData.history) ? hrData.history : [];
      const savedGoals: Record<string, CommissionGoalConfig> =
        hrData.commissionGoals && typeof hrData.commissionGoals === 'object' ? hrData.commissionGoals : {};
      const savedPayMethods: Record<string, 'EFECTIVO' | 'TRANSFERENCIA'> =
        hrData.paymentMethods && typeof hrData.paymentMethods === 'object' ? hrData.paymentMethods : {};
      const savedRegimes: Record<string, 'PLANILLA' | 'SUJETO_EXCLUIDO'> =
        hrData.fiscalRegimes && typeof hrData.fiscalRegimes === 'object' ? hrData.fiscalRegimes : {};
      setEmployeePayMethods(savedPayMethods);
      setEmployeeFiscalRegime(savedRegimes);
      void loadEditableHrLegalParams();

      const profMap: Record<string, any> = {};
      profs.forEach((p: any) => {
        profMap[p.id] = p;
      });

      setLoans(
        savedLoans.map((l) => ({
          ...l,
          profiles: {
            email: profMap[l.profile_id]?.email || l.employee_email || 'Colaborador',
            name: profMap[l.profile_id] ? getEmployeeName(profMap[l.profile_id]) : l.employee_name || l.employee_email || 'Colaborador',
          },
        }))
      );
      setBonuses(
        savedBonuses.map((b) => ({
          ...b,
          profiles: {
            email: profMap[b.profile_id]?.email || b.employee_email || 'Colaborador',
            name: profMap[b.profile_id] ? getEmployeeName(profMap[b.profile_id]) : b.employee_name || b.employee_email || 'Colaborador',
          },
        }))
      );
      setBaseSalaries(savedSalaries);
      setPayrollHistory(savedHistory);
      setCommissionGoals(savedGoals);
    } catch (e: any) {
      console.error('Error cargando Nómina:', e);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudieron cargar los datos de Nómina.' });
    } finally {
      setLoading(false);
    }
  };

  const persistHrData = async (overrides?: {
    nextLoans?: any[];
    nextBonuses?: any[];
    nextSalaries?: Record<string, number>;
    nextHistory?: PayrollRunRecord[];
    nextGoals?: Record<string, CommissionGoalConfig>;
    nextPayMethods?: Record<string, 'EFECTIVO' | 'TRANSFERENCIA'>;
    nextRegimes?: Record<string, 'PLANILLA' | 'SUJETO_EXCLUIDO'>;
  }) => {
    const cleanLoans = (overrides?.nextLoans ?? loans).map(({ profiles, ...rest }) => rest);
    const cleanBonuses = (overrides?.nextBonuses ?? bonuses).map(({ profiles, ...rest }) => rest);
    const { error } = await supabase.from('system_config').upsert(
      {
        key: 'payroll_hr_registry',
        value: {
          loans: cleanLoans,
          bonuses: cleanBonuses,
          baseSalaries: overrides?.nextSalaries ?? baseSalaries,
          history: overrides?.nextHistory ?? payrollHistory,
          commissionGoals: overrides?.nextGoals ?? commissionGoals,
          paymentMethods: overrides?.nextPayMethods ?? employeePayMethods,
          fiscalRegimes: overrides?.nextRegimes ?? employeeFiscalRegime,
        },
      },
      { onConflict: 'key' }
    );
    if (error) throw error;
  };

  const handleToggleEmployeePayMethod = async (empId: string) => {
    const current = employeePayMethods[empId] || (paymentAccount === '1101' ? 'EFECTIVO' : 'TRANSFERENCIA');
    const nextVal: 'EFECTIVO' | 'TRANSFERENCIA' = current === 'EFECTIVO' ? 'TRANSFERENCIA' : 'EFECTIVO';
    const nextMap = { ...employeePayMethods, [empId]: nextVal };
    setEmployeePayMethods(nextMap);
    try {
      await persistHrData({ nextPayMethods: nextMap });
    } catch {
      // ignore background save error
    }
  };

  const handleToggleEmployeeRegime = async (empId: string) => {
    const current = employeeFiscalRegime[empId] || 'PLANILLA';
    const nextVal: 'PLANILLA' | 'SUJETO_EXCLUIDO' = current === 'PLANILLA' ? 'SUJETO_EXCLUIDO' : 'PLANILLA';
    const nextMap = { ...employeeFiscalRegime, [empId]: nextVal };
    setEmployeeFiscalRegime(nextMap);
    try {
      await persistHrData({ nextRegimes: nextMap });
    } catch {
      // ignore
    }
  };

  const handlePrintAllCompactSlips = async () => {
    if (employees.length === 0) return;
    const branding = await loadPrintBranding('payroll_slip');
    const now = new Date();
    const slips = employees.map((emp, idx) => {
      const base = Number(baseSalaries[emp.id] || 0);
      const calc = calculatePayrollRow(emp.id, base);
      const pm = employeePayMethods[emp.id] || (paymentAccount === '1101' ? 'EFECTIVO' : 'TRANSFERENCIA');
      return {
        slipNumber: `NOM-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-${String(idx + 1).padStart(3, '0')}`,
        employeeName: getEmployeeName(emp),
        employeeRole: emp.role || 'Empleado',
        periodLabel: `${payrollPeriod} (${payrollFrequency})`,
        paymentMethodLabel: pm === 'EFECTIVO' ? 'Efectivo' : 'Transferencia',
        baseSalary: calc.periodBase + calc.overtime,
        bonusTotal: calc.bonusTotal,
        isss: calc.isss,
        afp: calc.afp,
        renta: calc.renta,
        loanDeduction: calc.loanDeduction + calc.otherDeductions,
        netPaid: calc.netPaid,
      };
    });
    const html = buildCompactPayrollSlipsGridHtml(slips, branding);
    printHtmlDocument(html, `Boletas_Compactas_6xHoja_${payrollPeriod}`);
  };

  const handlePrintPayrollSignatureSheet = async () => {
    if (employees.length === 0) return;
    const branding = await loadPrintBranding('payroll_slip');
    const now = new Date();
    const folio = `PLN-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      payrollHistory.length + 1
    ).padStart(3, '0')}`;
    const rows = employees.map((emp) => {
      const base = Number(baseSalaries[emp.id] || 0);
      const calc = calculatePayrollRow(emp.id, base);
      const pm = employeePayMethods[emp.id] || (paymentAccount === '1101' ? 'EFECTIVO' : 'TRANSFERENCIA');
      const regime = employeeFiscalRegime[emp.id] || 'PLANILLA';
      const empEmailKey = String(emp.email || '').toLowerCase().trim();
      const dui = hrDuiMap[String(emp.id)] || (empEmailKey ? hrDuiMap[empEmailKey] : '') || emp.dui || '';
      return {
        employeeName: getEmployeeName(emp),
        employeeRole: emp.role || 'Colaborador',
        fiscalRegime: regime === 'SUJETO_EXCLUIDO' ? 'Sujeto Excluido' : 'Planilla',
        dui,
        paymentMethodLabel: pm === 'EFECTIVO' ? 'EFEC.' : 'TRANSF.',
        baseSalary: calc.periodBase,
        overtimeBonus: calc.overtime,
        commissionsBonus: calc.bonusTotal,
        isss: calc.isss,
        afp: calc.afp,
        renta: calc.renta,
        loanDeduction: calc.loanDeduction,
        otherDeductions: calc.otherDeductions,
        netPaid: calc.netPaid,
      };
    });
    const html = buildPayrollSignatureSheetHtml({
      branding,
      periodLabel: `${payrollPeriod} (${payrollFrequency})`,
      folio,
      paymentAccountLabel: paymentAccount === '1101' ? '1101 · Efectivo / Caja' : '1102 · Bancos / Transf.',
      generatedBy: getSafeOperatorLabel(user?.email, 'Administración'),
      rows,
    });
    printHtmlDocument(html, `Planilla_General_Firmas_${payrollPeriod}`);
  };

  const handlePrintHistoricalSignatureSheet = async (run: PayrollRunRecord) => {
    const branding = await loadPrintBranding('payroll_slip');
    const rows = (run.details || []).map((d) => {
      const pm = employeePayMethods[d.profile_id] || (run.paymentAccount === '1101' ? 'EFECTIVO' : 'TRANSFERENCIA');
      const regime = employeeFiscalRegime[d.profile_id] || 'PLANILLA';
      const empEmailKey = String(d.employee_email || '').toLowerCase().trim();
      const dui = hrDuiMap[String(d.profile_id)] || (empEmailKey ? hrDuiMap[empEmailKey] : '') || '';
      return {
        employeeName: d.employee_name,
        employeeRole: d.role || 'Colaborador',
        fiscalRegime: regime === 'SUJETO_EXCLUIDO' ? 'Sujeto Excluido' : 'Planilla',
        dui,
        paymentMethodLabel: pm === 'EFECTIVO' ? 'EFEC.' : 'TRANSF.',
        baseSalary: Number(d.baseSalary || 0),
        overtimeBonus: Number(d.overtimeBonus || 0),
        commissionsBonus: Number(d.commissionsBonus || 0),
        isss: Number(d.isss || 0),
        afp: Number(d.afp || 0),
        renta: Number(d.renta || 0),
        loanDeduction: Number(d.loanDeduction || 0),
        otherDeductions: Number(d.otherDeductions || 0),
        netPaid: Number(d.netPaid || 0),
      };
    });
    const html = buildPayrollSignatureSheetHtml({
      branding,
      periodLabel: `${run.period} (${run.frequency})`,
      folio: run.folio,
      paymentAccountLabel: run.paymentAccount === '1101' ? '1101 · Efectivo / Caja' : '1102 · Bancos / Transf.',
      issuedDateLabel: new Date(run.processedAt).toLocaleDateString('es-SV'),
      generatedBy: run.processedBy,
      rows,
    });
    printHtmlDocument(html, `Planilla_General_Firmas_${run.folio}`);
  };

  useEffect(() => {
    if (authLoading) return;
    loadData();
  }, [authLoading, user?.id]);

  // Resumen automático de Horas Extras y Permisos sin Goce registrados en RRHH para el período activo
  const hrPeriodSummary = useMemo(() => {
    const periodPrefix = String(payrollPeriod || '').trim().slice(0, 7);
    const alreadyImportedIds = new Set(bonuses.map((b: any) => b?.hr_source_id).filter(Boolean));
    const overtimeByEmp: Record<string, number> = {};
    const deductionByEmp: Record<string, number> = {};
    let totalOvertimeUsd = 0;
    let totalDeductionUsd = 0;
    let count = 0;

    (hrOvertimeLeaves || []).forEach((r) => {
      if (!r || !r.employeeId) return;
      if (periodPrefix && !String(r.date || '').startsWith(periodPrefix)) return;
      if (alreadyImportedIds.has(r.id)) return;
      if (r.kind === 'OVERTIME' && Number(r.amountUsd || 0) > 0) {
        const amt = Number(Number(r.amountUsd).toFixed(2));
        overtimeByEmp[r.employeeId] = Number(((overtimeByEmp[r.employeeId] || 0) + amt).toFixed(2));
        totalOvertimeUsd = Number((totalOvertimeUsd + amt).toFixed(2));
        count += 1;
      } else if (r.kind === 'LEAVE' && r.leaveType === 'PERMISO_SIN_GOCE' && Number(r.deductionUsd || 0) > 0) {
        const ded = Number(Number(r.deductionUsd).toFixed(2));
        deductionByEmp[r.employeeId] = Number(((deductionByEmp[r.employeeId] || 0) + ded).toFixed(2));
        totalDeductionUsd = Number((totalDeductionUsd + ded).toFixed(2));
        count += 1;
      } else if (r.kind === 'LEAVE' && r.leaveType === 'INCAPACIDAD_ISSS') {
        // Ajuste patronal en incapacidad ISSS: descontar porción cubierta por ISSS / 25% días 1-3
        const rawDed = Number(r.deductionUsd || 0);
        const computedDed =
          rawDed > 0
            ? rawDed
            : (() => {
                const baseMonthlyEmp = Number(baseSalaries[r.employeeId] || 0);
                const daily = baseMonthlyEmp / 30;
                const days = Math.max(1, Number(r.days || 1));
                const empPaid = Number(r.employerCostUsd || 0);
                return Math.max(0, Number((daily * days - empPaid).toFixed(2)));
              })();
        if (computedDed > 0) {
          deductionByEmp[r.employeeId] = Number(((deductionByEmp[r.employeeId] || 0) + computedDed).toFixed(2));
          totalDeductionUsd = Number((totalDeductionUsd + computedDed).toFixed(2));
          count += 1;
        }
      }
    });

    return { overtimeByEmp, deductionByEmp, totalOvertimeUsd, totalDeductionUsd, count };
  }, [hrOvertimeLeaves, payrollPeriod, bonuses, baseSalaries]);

  const planillaActiveCountForIncaf = useMemo(() => {
    return employees.filter((emp) => {
      const reg = employeeFiscalRegime[emp.id] || 'PLANILLA';
      const base = Number(baseSalaries[emp.id] || 0);
      return reg === 'PLANILLA' && base > 0;
    }).length;
  }, [employees, employeeFiscalRegime, baseSalaries]);

  // Cálculo por colaborador para la corrida actual (baseSalaries almacena salario base MENSUAL)
  const calculatePayrollRow = (empId: string, baseMonthly: number) => {
    const autoOvertime = includeHrExtrasAuto ? Number(hrPeriodSummary.overtimeByEmp[empId] || 0) : 0;
    const autoLeaveDed = includeHrExtrasAuto ? Number(hrPeriodSummary.deductionByEmp[empId] || 0) : 0;
    const overtime = Number((Number(overtimeMap[empId] || 0) + autoOvertime).toFixed(2));
    const otherDeductions = Number((Number(otherDedMap[empId] || 0) + autoLeaveDed).toFixed(2));

    // Buscar bonos/comisiones pendientes del empleado
    const empBonuses = bonuses.filter((b) => b.profile_id === empId && b.status === 'PENDIENTE');
    const bonusTotal = empBonuses.reduce((acc, b) => acc + (parseFloat(b.amount) || 0), 0);

    const periodBase =
      payrollFrequency === 'QUINCENAL'
        ? Number((baseMonthly / 2).toFixed(2))
        : Number(baseMonthly.toFixed(2));
    // Comisiones/bonificaciones habituales en planilla forman parte del salario cotizable y gravable SV
    const grossTaxable = Math.max(0, Number((periodBase + overtime + bonusTotal).toFixed(2)));
    const fiscalRegime = employeeFiscalRegime[empId] || 'PLANILLA';

    let isss = 0;
    let afp = 0;
    let renta = 0;
    let employerIsss = 0;
    let employerAfp = 0;
    let employerIncaf = 0;

    if (fiscalRegime === 'SUJETO_EXCLUIDO') {
      // Sujeto Excluido (DTE-14 · Art. 156 CT): retención fija 10% ISR, sin ISSS/AFP ni cuotas patronales
      renta = Number((grossTaxable * 0.1).toFixed(2));
    } else {
      const stat = calculateElSalvadorStatutory(grossTaxable, payrollFrequency);
      isss = stat.isss;
      afp = stat.afp;
      renta = stat.renta;
      const cfg = getActiveHrLegalParams();
      const applyIncaf = planillaActiveCountForIncaf >= Number(cfg.incafMinEmployeesThreshold || 10);
      const empCost = calculateElSalvadorEmployerCost(grossTaxable, payrollFrequency, applyIncaf);
      employerIsss = empCost.isssEmployer;
      employerAfp = empCost.afpEmployer;
      employerIncaf = empCost.incafEmployer;
    }

    // Buscar todos los préstamos activos del empleado
    const empLoans = loans.filter((l) => l.profile_id === empId && l.status === 'ACTIVO' && Number(l.balance) > 0);
    const loanDeduction = empLoans.reduce(
      (acc, l) => acc + Math.min(Number(l.installment_amount || 0), Number(l.balance || 0)),
      0
    );

    const grossTotal = grossTaxable;
    const netPaid = Math.max(0, grossTotal - isss - afp - renta - loanDeduction - otherDeductions);

    return {
      fiscalRegime,
      periodBase,
      overtime,
      autoOvertime,
      otherDeductions,
      autoLeaveDed,
      isss,
      afp,
      renta,
      employerIsss,
      employerAfp,
      employerIncaf,
      employerTotal: Number((employerIsss + employerAfp + employerIncaf).toFixed(2)),
      loanDeduction: Number(loanDeduction.toFixed(2)),
      bonusTotal: Number(bonusTotal.toFixed(2)),
      grossTotal: Number(grossTotal.toFixed(2)),
      netPaid: Number(netPaid.toFixed(2)),
    };
  };

  // Totales de la planilla actual (incluyendo aportes patronales de ley)
  const currentPayrollTotals = useMemo(() => {
    let gross = 0;
    let overtime = 0;
    let commissions = 0;
    let isss = 0;
    let afp = 0;
    let renta = 0;
    let loansDed = 0;
    let otherDed = 0;
    let net = 0;
    let employerIsss = 0;
    let employerAfp = 0;
    let employerIncaf = 0;
    let activeCount = 0;

    employees.forEach((emp) => {
      const base = Number(baseSalaries[emp.id] || 0);
      const calc = calculatePayrollRow(emp.id, base);
      if (base > 0 || calc.bonusTotal > 0 || calc.overtime > 0) {
        activeCount++;
        gross += calc.periodBase + calc.overtime + calc.bonusTotal;
        overtime += calc.overtime;
        commissions += calc.bonusTotal;
        isss += calc.isss;
        afp += calc.afp;
        renta += calc.renta;
        loansDed += calc.loanDeduction;
        otherDed += calc.otherDeductions;
        net += calc.netPaid;
        employerIsss += calc.employerIsss;
        employerAfp += calc.employerAfp;
        employerIncaf += calc.employerIncaf;
      }
    });

    const empTotal = Number((employerIsss + employerAfp + employerIncaf).toFixed(2));
    return {
      gross: Number(gross.toFixed(2)),
      overtime: Number(overtime.toFixed(2)),
      commissions: Number(commissions.toFixed(2)),
      isss: Number(isss.toFixed(2)),
      afp: Number(afp.toFixed(2)),
      renta: Number(renta.toFixed(2)),
      loans: Number(loansDed.toFixed(2)),
      otherDeductions: Number(otherDed.toFixed(2)),
      net: Number(net.toFixed(2)),
      employeesCount: activeCount,
      employerIsss: Number(employerIsss.toFixed(2)),
      employerAfp: Number(employerAfp.toFixed(2)),
      employerIncaf: Number(employerIncaf.toFixed(2)),
      employerTotal: empTotal,
    };
  }, [employees, baseSalaries, overtimeMap, otherDedMap, loans, bonuses, payrollFrequency, includeHrExtrasAuto, hrPeriodSummary, employeeFiscalRegime, planillaActiveCountForIncaf]);

  const totalBaseSalary = employees.reduce((sum, e) => sum + (Number(baseSalaries[e.id]) || 0), 0);
  const totalActiveLoans = loans
    .filter((l) => l.status === 'ACTIVO')
    .reduce((sum, l) => sum + (parseFloat(l.balance) || 0), 0);
  const totalPendingBonuses = bonuses
    .filter((b) => b.status === 'PENDIENTE')
    .reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0);

  // Simulador en vivo para el modal de préstamos por quincena
  const loanPreview = useMemo(() => {
    const amt = parseFloat(loanAmount) || 0;
    const inst = parseFloat(loanInstallment) || 0;
    if (amt <= 0 || inst <= 0) return null;
    return buildLoanSchedule({
      totalAmount: amt,
      installmentAmount: inst,
      frequency: loanFrequency,
      startDate: loanStartDate,
    });
  }, [loanAmount, loanInstallment, loanFrequency, loanStartDate]);

  // Ventas reales del mes por usuario para calcular comisiones por meta
  const commissionPerformanceRows = useMemo(() => {
    const monthSales = salesRecords.filter((s) => {
      if (s.status === 'CANCELADA' || s.status === 'ANULADA') return false;
      const ym = String(s.created_at || '').slice(0, 7);
      return ym === commissionMonth;
    });

    return employees.map((emp) => {
      const empEmail = String(emp.email || '').toLowerCase().trim();
      const empName = getEmployeeName(emp).toLowerCase().trim();
      const matchedSales = monthSales.filter((s) => {
        const sEmail = String(s.seller_email || s.cashier_email || s.created_by || '').toLowerCase().trim();
        const sName = String(s.seller_name || '').toLowerCase().trim();
        return (
          (s.user_id && s.user_id === emp.id) ||
          (sEmail && empEmail && sEmail === empEmail) ||
          (sName && empName && sName.includes(empName))
        );
      });

      const actualSales = Number(
        matchedSales.reduce((acc, s) => acc + (parseFloat(s.total) || 0), 0).toFixed(2)
      );
      const goalCfg = commissionGoals[emp.id];
      const monthlyGoal = Number(goalCfg?.monthlyGoal || 0);
      const commissionPct = Number(goalCfg?.commissionPct || 0);
      const requireFullGoal = goalCfg ? goalCfg.requireFullGoal : true;
      const progressPct = monthlyGoal > 0 ? Math.round((actualSales / monthlyGoal) * 100) : 0;
      const goalMet = monthlyGoal > 0 ? actualSales >= monthlyGoal : actualSales > 0;
      const eligible = requireFullGoal ? goalMet : actualSales > 0;
      const earnedCommission =
        eligible && commissionPct > 0 ? Number(((actualSales * commissionPct) / 100).toFixed(2)) : 0;

      return {
        emp,
        empName: getEmployeeName(emp),
        salesCount: matchedSales.length,
        actualSales,
        monthlyGoal,
        commissionPct,
        requireFullGoal,
        progressPct,
        goalMet,
        earnedCommission,
      };
    });
  }, [employees, salesRecords, commissionMonth, commissionGoals]);

  const handleSalaryChange = (empId: string, value: string) => {
    const num = parseFloat(value) || 0;
    setBaseSalaries((prev) => ({ ...prev, [empId]: num }));
  };

  const handleSaveBaseSalariesOnly = async () => {
    setSavingSalaries(true);
    try {
      await persistHrData({ nextSalaries: baseSalaries });
      toast({ title: 'Salarios guardados ✓', description: 'Los salarios base fueron actualizados sin procesar planilla.' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'No se pudieron guardar los salarios.' });
    } finally {
      setSavingSalaries(false);
    }
  };

  const handleProcessPayroll = async () => {
    if (currentPayrollTotals.employeesCount === 0 || currentPayrollTotals.gross <= 0) {
      toast({
        variant: 'destructive',
        title: 'Planilla vacía',
        description: 'Ingresa al menos un salario base mayor a $0.00 para procesar la planilla.',
      });
      return;
    }

    if (postToAccounting) {
      const periodCheck = await isAccountingPeriodClosedForDate(new Date());
      if (periodCheck.closed) {
        toast({
          variant: 'destructive',
          title: `Mes Tributario ${periodCheck.periodKey} Cerrado 🔒`,
          description: 'No se puede asentar la planilla en un mes contable cerrado. Reábrelo en Contabilidad o desactiva el asiento.',
        });
        return;
      }
    }

    setIsProcessingPayroll(true);
    try {
      const folio = `PLN-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(
        payrollHistory.length + 1
      ).padStart(3, '0')}`;

      const details: PayrollRunEmployeeDetail[] = [];
      const loanDeductionsApplied: Array<{ loanId: string; amount: number }> = [];
      const bonusIdsPaid: string[] = [];

      // Construir detalle de empleados pagados
      employees.forEach((emp) => {
        const base = Number(baseSalaries[emp.id] || 0);
        const calc = calculatePayrollRow(emp.id, base);
        if (base <= 0 && calc.bonusTotal <= 0 && calc.overtime <= 0) return;

        details.push({
          profile_id: emp.id,
          employee_email: emp.email || 'Colaborador',
          employee_name: getEmployeeName(emp),
          role: emp.role || 'Empleado',
          baseSalary: calc.periodBase,
          overtimeBonus: calc.overtime,
          commissionsBonus: calc.bonusTotal,
          otherDeductions: calc.otherDeductions,
          isss: calc.isss,
          afp: calc.afp,
          renta: calc.renta,
          loanDeduction: calc.loanDeduction,
          netPaid: calc.netPaid,
        });
      });

      const paidEmpIds = new Set(details.map((d) => d.profile_id));
      const nowIso = new Date().toISOString();

      // Descontar cuotas de préstamos activos
      const nextLoans = loans.map((l) => {
        if (l.status !== 'ACTIVO' || Number(l.balance) <= 0 || !paidEmpIds.has(l.profile_id)) return l;
        const deduction = Number(Math.min(Number(l.installment_amount || 0), Number(l.balance || 0)).toFixed(2));
        if (deduction <= 0) return l;
        loanDeductionsApplied.push({ loanId: l.id, amount: deduction });
        const newBal = Number(Math.max(0, Number(l.balance) - deduction).toFixed(2));
        const prevPayments = Array.isArray(l.payments) ? l.payments : [];
        return {
          ...l,
          balance: newBal,
          paid_installments: (Number(l.paid_installments) || 0) + 1,
          status: newBal <= 0.01 ? 'PAGADO' : 'ACTIVO',
          payments: [
            ...prevPayments,
            {
              date: nowIso,
              amount: deduction,
              source: `Planilla ${folio} (${payrollPeriod})`,
              remainingBalance: newBal,
            },
          ],
        };
      });

      // Marcar bonos/comisiones pendientes como PAGADO
      const nextBonuses = bonuses.map((b) => {
        if (b.status !== 'PENDIENTE' || !paidEmpIds.has(b.profile_id)) return b;
        bonusIdsPaid.push(b.id);
        return {
          ...b,
          status: 'PAGADO',
          paid_at: nowIso,
          payroll_folio: folio,
        };
      });

      // Asiento contable en partida doble (6103 Sueldos + 6104 Cuotas Patronales vs 2105 + 1103 + 1102/1101)
      let journalId: string | null = null;
      if (postToAccounting) {
        journalId = await postPayrollAccountingEntry({
          folio,
          period: payrollPeriod,
          frequency: payrollFrequency,
          paymentAccount,
          grossTotal: currentPayrollTotals.gross,
          retentionsTotal: currentPayrollTotals.isss + currentPayrollTotals.afp + currentPayrollTotals.renta,
          loansTotal: currentPayrollTotals.loans,
          otherDeductionsTotal: currentPayrollTotals.otherDeductions,
          netPaidTotal: currentPayrollTotals.net,
          employerIsssTotal: currentPayrollTotals.employerIsss,
          employerAfpTotal: currentPayrollTotals.employerAfp,
          employerIncafTotal: currentPayrollTotals.employerIncaf,
        });
      }

      const newRun: PayrollRunRecord = {
        id: `run_${Date.now()}`,
        folio,
        period: payrollPeriod,
        frequency: payrollFrequency,
        paymentAccount,
        processedAt: nowIso,
        processedBy: getSafeOperatorLabel(user?.email, 'Administración'),
        journalId,
        status: 'PAGADA',
        totals: { ...currentPayrollTotals },
        loanDeductionsApplied,
        bonusIdsPaid,
        details,
      };

      const nextHistory = [newRun, ...payrollHistory];
      await persistHrData({
        nextLoans,
        nextBonuses,
        nextSalaries: baseSalaries,
        nextHistory,
      });

      setOvertimeMap({});
      setOtherDedMap({});
      toast({
        title: `Planilla ${folio} Procesada ✓`,
        description: journalId
          ? `Pagada ($${currentPayrollTotals.net.toFixed(2)} neto), archivada en Historial y asentada en Contabilidad.`
          : `Pagada ($${currentPayrollTotals.net.toFixed(2)} neto) y archivada en Historial.`,
      });
      await loadData();
    } catch (e: any) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'Ocurrió un error al procesar la planilla.' });
    } finally {
      setIsProcessingPayroll(false);
    }
  };

  const handleRevertPayrollRun = async (run: PayrollRunRecord) => {
    if (run.status === 'ANULADA') return;
    const confirmed =
      typeof window !== 'undefined'
        ? window.confirm(
            `¿Anular la planilla ${run.folio} (${run.period})? Se devolverán los saldos a los préstamos descontados, los bonos volverán a PENDIENTE y se eliminará la partida contable asociada.`
          )
        : true;
    if (!confirmed) return;

    try {
      if (run.journalId) {
        const periodCheck = await isAccountingPeriodClosedForDate(new Date(run.processedAt));
        if (periodCheck.closed) {
          toast({
            variant: 'destructive',
            title: `Mes ${periodCheck.periodKey} Cerrado 🔒`,
            description: 'Reabre el mes tributario en Contabilidad para poder anular esta planilla.',
          });
          return;
        }
        const rev = await reverseDoubleEntryJournal({
          journalId: run.journalId,
          reason: `Anulación de planilla ${run.folio} (${run.period})`,
        });
        if (!rev.success) {
          throw new Error(rev.error || 'No se pudo generar el contra-asiento contable de anulación.');
        }
      }

      const loanRestoreMap = new Map<string, number>();
      (run.loanDeductionsApplied || []).forEach((item) => {
        loanRestoreMap.set(item.loanId, (loanRestoreMap.get(item.loanId) || 0) + item.amount);
      });

      const nextLoans = loans.map((l) => {
        const restoreAmt = loanRestoreMap.get(l.id);
        if (!restoreAmt) return l;
        const newBal = Number(Math.min(Number(l.amount || 0), Number(l.balance || 0) + restoreAmt).toFixed(2));
        return {
          ...l,
          balance: newBal,
          paid_installments: Math.max(0, (Number(l.paid_installments) || 1) - 1),
          status: newBal > 0.01 ? 'ACTIVO' : 'PAGADO',
        };
      });

      const bonusRestoreSet = new Set(run.bonusIdsPaid || []);
      const nextBonuses = bonuses.map((b) =>
        bonusRestoreSet.has(b.id) ? { ...b, status: 'PENDIENTE', paid_at: undefined, payroll_folio: undefined } : b
      );

      const nextHistory = payrollHistory.map((r) =>
        r.id === run.id ? { ...r, status: 'ANULADA' as const, journalId: null } : r
      );

      await persistHrData({ nextLoans, nextBonuses, nextHistory });
      toast({ title: `Planilla ${run.folio} Anulada`, description: 'Se revirtieron préstamos, bonos y el asiento contable.' });
      setViewingRun(null);
      await loadData();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error al anular', description: e?.message || 'No se pudo revertir la planilla.' });
    }
  };

  const handleExportRunCsv = (run: PayrollRunRecord) => {
    const headers = [
      'Folio',
      'Periodo',
      'Empleado',
      'Correo',
      'Rol',
      'Salario Base',
      'Horas Extra',
      'Comisiones/Bonos',
      'ISSS',
      'AFP',
      'ISR',
      'Prestamo',
      'Otros Desc.',
      'Neto Pagado',
    ];
    const rows = run.details.map((d) => [
      run.folio,
      run.period,
      d.employee_name,
      d.employee_email,
      d.role,
      d.baseSalary.toFixed(2),
      d.overtimeBonus.toFixed(2),
      d.commissionsBonus.toFixed(2),
      d.isss.toFixed(2),
      d.afp.toFixed(2),
      d.renta.toFixed(2),
      d.loanDeduction.toFixed(2),
      d.otherDeductions.toFixed(2),
      d.netPaid.toFixed(2),
    ]);
    const csv =
      '\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Planilla_${run.folio}_${run.period.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintHistoricalSlip = async (run: PayrollRunRecord, d: PayrollRunEmployeeDetail, idx: number) => {
    const branding = await loadPrintBranding('payroll_slip');
    const slipNumber = `${run.folio}-${String(idx + 1).padStart(2, '0')}`;
    const html = buildPayrollSlipDocumentHtml({
      branding,
      periodLabel: `${run.period} (${run.frequency})`,
      slipNumber,
      employeeName: d.employee_name,
      employeeEmail: d.employee_email,
      employeeRole: d.role,
      baseSalary: d.baseSalary + d.overtimeBonus,
      bonusTotal: d.commissionsBonus,
      isss: d.isss,
      afp: d.afp,
      renta: d.renta,
      loanDeduction: d.loanDeduction + d.otherDeductions,
      netPaid: d.netPaid,
    });
    printHtmlDocument(html, `Boleta ${slipNumber}`);
  };

  const handleSaveLoan = async () => {
    const amt = parseFloat(loanAmount) || 0;
    const inst = parseFloat(loanInstallment) || 0;
    if (!loanEmployeeId || amt <= 0 || inst <= 0) {
      toast({
        variant: 'destructive',
        title: 'Campos incompletos',
        description: 'Selecciona el empleado, monto a prestar y cuánto se descontará por cuota.',
      });
      return;
    }

    const plan = buildLoanSchedule({
      totalAmount: amt,
      installmentAmount: inst,
      frequency: loanFrequency,
      startDate: loanStartDate,
    });

    setIsSavingLoan(true);
    try {
      const empObj = employees.find((e) => e.id === loanEmployeeId);
      const empLabel = empObj ? getEmployeeName(empObj) : 'Colaborador';

      let journalId: string | null = null;
      if (loanPostAccounting) {
        const periodCheck = await isAccountingPeriodClosedForDate(new Date());
        if (periodCheck.closed) {
          toast({
            variant: 'destructive',
            title: `Mes ${periodCheck.periodKey} Cerrado 🔒`,
            description: 'No se puede registrar el desembolso contable en un mes cerrado.',
          });
          setIsSavingLoan(false);
          return;
        }
        journalId = await postLoanDisbursementAccountingEntry({
          employeeLabel: empLabel,
          amount: amt,
          paymentAccount: loanPaymentAccount,
          reason: loanReason || 'Préstamo interno a colaborador',
          installmentsCount: plan.totalInstallments,
          endDate: plan.endDate,
        });
      }

      const newLoan = {
        id: 'loan_' + Date.now(),
        profile_id: loanEmployeeId,
        employee_email: empObj?.email || 'Colaborador',
        employee_name: empLabel,
        amount: plan.totalAmount,
        balance: plan.totalAmount,
        installment_amount: plan.installmentAmount,
        frequency: plan.frequency,
        start_date: plan.startDate,
        end_date: plan.endDate,
        total_installments: plan.totalInstallments,
        paid_installments: 0,
        schedule: plan.schedule,
        payments: [],
        journal_id: journalId,
        payment_account: loanPaymentAccount,
        reason: loanReason || 'Préstamo / Anticipo Interno de Empresa',
        status: 'ACTIVO',
        created_at: new Date().toISOString(),
      };

      const nextLoans = [newLoan, ...loans];
      await persistHrData({ nextLoans });

      toast({
        title: 'Préstamo Registrado ✓',
        description: `$${amt.toFixed(2)} en ${plan.totalInstallments} ${
          plan.frequency === 'QUINCENAL' ? 'quincena(s)' : 'mes(es)'
        }. Finaliza el ${formatFriendlyDateEs(plan.endDate)}.`,
      });
      setIsLoanModalOpen(false);
      setLoanEmployeeId('');
      setLoanAmount('');
      setLoanInstallment('');
      setLoanReason('');
      await loadData();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'No se pudo guardar el préstamo.' });
    } finally {
      setIsSavingLoan(false);
    }
  };

  const handleSaveExtraLoanPayment = async () => {
    if (!extraPaymentLoan) return;
    const payAmt = parseFloat(extraPaymentAmount) || 0;
    const currentBal = Number(extraPaymentLoan.balance || 0);
    if (payAmt <= 0 || payAmt > currentBal + 0.01) {
      toast({
        variant: 'destructive',
        title: 'Monto inválido',
        description: `Ingresa un abono entre $0.01 y $${currentBal.toFixed(2)}.`,
      });
      return;
    }

    setSavingExtraPayment(true);
    try {
      const empLabel = extraPaymentLoan.profiles?.name || extraPaymentLoan.employee_email || 'Empleado';
      const journalId = await postLoanExtraPaymentAccountingEntry({
        employeeLabel: empLabel,
        amount: payAmt,
        paymentAccount: extraPaymentAccount,
      });

      const newBal = Number(Math.max(0, currentBal - payAmt).toFixed(2));
      const nextLoans = loans.map((l) => {
        if (l.id !== extraPaymentLoan.id) return l;
        const prevPayments = Array.isArray(l.payments) ? l.payments : [];
        return {
          ...l,
          balance: newBal,
          status: newBal <= 0.01 ? 'PAGADO' : 'ACTIVO',
          payments: [
            ...prevPayments,
            {
              date: new Date().toISOString(),
              amount: payAmt,
              source: `Abono directo (${extraPaymentAccount === '1101' ? 'Efectivo' : 'Banco'})`,
              remainingBalance: newBal,
              journalId,
            },
          ],
        };
      });

      await persistHrData({ nextLoans });
      toast({
        title: newBal <= 0.01 ? 'Préstamo Liquidado ✓' : 'Abono Registrado ✓',
        description: `Se abonó $${payAmt.toFixed(2)} y se asentó en Contabilidad.`,
      });
      setExtraPaymentLoan(null);
      setExtraPaymentAmount('');
      await loadData();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'No se pudo registrar el abono.' });
    } finally {
      setSavingExtraPayment(false);
    }
  };

  const handleSaveGoalConfig = async () => {
    if (!editingGoalEmp) return;
    const goalVal = Math.max(0, parseFloat(goalAmountInput) || 0);
    const pctVal = Math.max(0, Math.min(100, parseFloat(goalPctInput) || 0));

    setSavingGoal(true);
    try {
      const nextGoals: Record<string, CommissionGoalConfig> = {
        ...commissionGoals,
        [editingGoalEmp.id]: {
          profile_id: editingGoalEmp.id,
          employee_email: editingGoalEmp.email || '',
          employee_name: getEmployeeName(editingGoalEmp),
          monthlyGoal: goalVal,
          commissionPct: pctVal,
          requireFullGoal: goalRequireFull,
          updatedAt: new Date().toISOString(),
        },
      };
      await persistHrData({ nextGoals });
      setCommissionGoals(nextGoals);
      setEditingGoalEmp(null);
      toast({
        title: 'Meta y % de Comisión guardados ✓',
        description: `${getEmployeeName(editingGoalEmp)}: Meta $${goalVal.toFixed(2)} · Comisión ${pctVal}%.`,
      });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'No se pudo guardar la meta.' });
    } finally {
      setSavingGoal(false);
    }
  };

  const handleCreateCommissionOrBonus = async (params: {
    empObj: any;
    amount: number;
    reason: string;
    period: string;
    payDirect: boolean;
    payAccount: PayrollPaymentAccount;
  }) => {
    const empLabel = getEmployeeName(params.empObj);
    let journalId: string | null = null;

    if (params.payDirect) {
      const periodCheck = await isAccountingPeriodClosedForDate(new Date());
      if (periodCheck.closed) {
        toast({
          variant: 'destructive',
          title: `Mes ${periodCheck.periodKey} Cerrado 🔒`,
          description: 'No se puede asentar el pago directo en un mes tributario cerrado.',
        });
        return;
      }
      journalId = await postCommissionDirectAccountingEntry({
        employeeLabel: empLabel,
        amount: params.amount,
        paymentAccount: params.payAccount,
        reason: params.reason,
        period: params.period,
      });
    }

    const newBonus = {
      id: 'bonus_' + Date.now(),
      profile_id: params.empObj.id,
      employee_email: params.empObj.email || 'Colaborador',
      employee_name: empLabel,
      amount: Number(params.amount.toFixed(2)),
      reason: params.reason,
      month: params.period,
      status: params.payDirect ? 'PAGADO' : 'PENDIENTE',
      journal_id: journalId,
      paid_at: params.payDirect ? new Date().toISOString() : undefined,
      created_at: new Date().toISOString(),
    };

    const nextBonuses = [newBonus, ...bonuses];
    await persistHrData({ nextBonuses });
    toast({
      title: params.payDirect ? 'Comisión Pagada y Asentada en Contabilidad ✓' : 'Comisión Enviada a Planilla ✓',
      description: params.payDirect
        ? `Se pagó $${params.amount.toFixed(2)} a ${empLabel} (Cuenta 6102 Gastos de Venta).`
        : `$${params.amount.toFixed(2)} se sumará al próximo pago de nómina de ${empLabel}.`,
    });
    await loadData();
  };

  const [isImportingHrExtras, setIsImportingHrExtras] = useState(false);

  const handleImportHrOvertimeAndLeaves = async () => {
    setIsImportingHrExtras(true);
    try {
      const currentMonthPrefix = new Date().toISOString().slice(0, 7);
      const records = await loadHrOvertimeAndLeaves();
      const existingSourceIds = new Set(bonuses.map((b: any) => b?.hr_source_id).filter(Boolean));
      const newItems: any[] = [];

      records
        .filter((r) => String(r.date || '').startsWith(currentMonthPrefix) && !existingSourceIds.has(r.id))
        .forEach((r) => {
          const empObj = employees.find((e: any) => e.id === r.employeeId);
          if (!empObj) return;
          if (r.kind === 'OVERTIME' && Number(r.amountUsd || 0) > 0) {
            newItems.push({
              id: `bonus_hr_${r.id}`,
              hr_source_id: r.id,
              profile_id: empObj.id,
              employee_email: empObj.email || 'Colaborador',
              employee_name: getEmployeeName(empObj),
              amount: Number(Number(r.amountUsd).toFixed(2)),
              reason: `Horas Extras (${r.hours}h · ${r.overtimeType || '2x'}) ${r.date}`,
              month: payrollPeriod,
              status: 'PENDIENTE',
              created_at: new Date().toISOString(),
            });
          } else if (r.kind === 'LEAVE' && r.leaveType === 'PERMISO_SIN_GOCE' && Number(r.deductionUsd || 0) > 0) {
            newItems.push({
              id: `bonus_hr_${r.id}`,
              hr_source_id: r.id,
              profile_id: empObj.id,
              employee_email: empObj.email || 'Colaborador',
              employee_name: getEmployeeName(empObj),
              amount: -Number(Number(r.deductionUsd).toFixed(2)),
              reason: `Descuento Permiso sin Goce (${r.days}d) ${r.date}`,
              month: payrollPeriod,
              status: 'PENDIENTE',
              created_at: new Date().toISOString(),
            });
          }
        });

      if (newItems.length === 0) {
        toast({
          title: 'Sin novedades pendientes',
          description: `No hay horas extras ni permisos sin goce nuevos de ${currentMonthPrefix} por importar desde RRHH.`,
        });
        return;
      }

      const nextBonuses = [...newItems, ...bonuses];
      await persistHrData({ nextBonuses });
      toast({
        title: `${newItems.length} novedad(es) importadas de RRHH ✓`,
        description: 'Horas extras y permisos sin goce del mes sumados a la corrida actual.',
      });
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error importando de RRHH', description: err?.message });
    } finally {
      setIsImportingHrExtras(false);
    }
  };

  const handleSaveBonusModal = async () => {
    const amt = parseFloat(bonusAmount) || 0;
    if (!bonusEmployeeId || amt <= 0) {
      toast({ variant: 'destructive', title: 'Campos Incompletos', description: 'Selecciona empleado y un monto válido.' });
      return;
    }
    const empObj = employees.find((e) => e.id === bonusEmployeeId);
    if (!empObj) return;

    setIsSavingBonus(true);
    try {
      await handleCreateCommissionOrBonus({
        empObj,
        amount: amt,
        reason: bonusReason || 'Bonificación / comisión comercial',
        period: payrollPeriod,
        payDirect: bonusPayMode === 'DIRECT',
        payAccount: bonusPayAccount,
      });
      setIsBonusModalOpen(false);
      setBonusEmployeeId('');
      setBonusAmount('');
      setBonusReason('');
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'No se pudo guardar el bono.' });
    } finally {
      setIsSavingBonus(false);
    }
  };

  const handlePayPendingBonusDirectly = async (bonus: any) => {
    try {
      const periodCheck = await isAccountingPeriodClosedForDate(new Date());
      if (periodCheck.closed) {
        toast({
          variant: 'destructive',
          title: `Mes ${periodCheck.periodKey} Cerrado 🔒`,
          description: 'Reabre el período contable para pagar y asentar esta comisión.',
        });
        return;
      }
      const empLabel = bonus.profiles?.name || bonus.employee_email || 'Colaborador';
      const journalId = await postCommissionDirectAccountingEntry({
        employeeLabel: empLabel,
        amount: Number(bonus.amount || 0),
        paymentAccount,
        reason: bonus.reason || 'Comisión comercial',
        period: bonus.month || payrollPeriod,
      });

      const nextBonuses = bonuses.map((b) =>
        b.id === bonus.id
          ? { ...b, status: 'PAGADO', journal_id: journalId, paid_at: new Date().toISOString() }
          : b
      );
      await persistHrData({ nextBonuses });
      toast({
        title: 'Comisión Pagada y Contabilizada ✓',
        description: `Se asentó $${Number(bonus.amount || 0).toFixed(2)} en Contabilidad (6102).`,
      });
      await loadData();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'No se pudo pagar la comisión.' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Tarjetas de Métricas RH & Nómina (adaptables a tema claro y oscuro) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border border-border text-foreground rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Neto Planilla Actual</p>
              <h3 className="text-2xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
                ${currentPayrollTotals.net.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">Base: ${totalBaseSalary.toFixed(2)}</p>
            </div>
            <div className="p-2.5 bg-emerald-500/10 rounded-xl text-emerald-600 dark:text-emerald-400">
              <Banknote size={20} />
            </div>
          </div>
          <div className="h-1 bg-emerald-500 w-full absolute bottom-0 left-0" />
        </Card>

        <Card className="bg-card border border-border text-foreground rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Préstamos Activos</p>
              <h3 className="text-2xl font-black mt-1 text-amber-600 dark:text-amber-400">
                ${totalActiveLoans.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {loans.filter((l) => l.status === 'ACTIVO').length} crédito(s) vigentes
              </p>
            </div>
            <div className="p-2.5 bg-amber-500/10 rounded-xl text-amber-600 dark:text-amber-400">
              <Landmark size={20} />
            </div>
          </div>
          <div className="h-1 bg-amber-500 w-full absolute bottom-0 left-0" />
        </Card>

        <Card className="bg-card border border-border text-foreground rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Comisiones / Bonos Pend.</p>
              <h3 className="text-2xl font-black mt-1 text-blue-600 dark:text-blue-400">
                ${totalPendingBonuses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {Object.keys(commissionGoals).length} meta(s) configurada(s)
              </p>
            </div>
            <div className="p-2.5 bg-blue-500/10 rounded-xl text-blue-600 dark:text-blue-400">
              <Gift size={20} />
            </div>
          </div>
          <div className="h-1 bg-blue-500 w-full absolute bottom-0 left-0" />
        </Card>

        <Card className="bg-card border border-border text-foreground rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Planillas Historial</p>
              <h3 className="text-2xl font-black mt-1 text-purple-600 dark:text-purple-400">
                {payrollHistory.filter((r) => r.status === 'PAGADA').length} Pagadas
              </h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">{employees.length} colaborador(es)</p>
            </div>
            <div className="p-2.5 bg-purple-500/10 rounded-xl text-purple-600 dark:text-purple-400">
              <History size={20} />
            </div>
          </div>
          <div className="h-1 bg-purple-500 w-full absolute bottom-0 left-0" />
        </Card>
      </div>

      {/* Navegación Interna de Nómina */}
      <Card className="border border-border shadow-sm rounded-2xl bg-card">
        <CardHeader className="bg-muted/35 border-b border-border text-foreground p-5 rounded-t-2xl flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div>
            <CardTitle className="text-base font-black uppercase tracking-tight flex items-center gap-2 text-foreground">
              <Banknote className="text-emerald-600 dark:text-emerald-400" size={18} />
              Gestión Integral de Nóminas, Préstamos y Comisiones
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs">
              Deducciones de ley, cronograma de préstamos por quincena, metas de comisión y enlace directo con Contabilidad.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-muted/60 dark:bg-white/5 p-1 rounded-xl border border-border">
            <Button
              variant={subTab === 'salaries' ? 'default' : 'ghost'}
              onClick={() => setSubTab('salaries')}
              className={`h-8 text-xs font-bold rounded-lg ${subTab === 'salaries' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Calculator size={13} className="mr-1.5" /> 1. Planilla
            </Button>
            <Button
              variant={subTab === 'loans' ? 'default' : 'ghost'}
              onClick={() => setSubTab('loans')}
              className={`h-8 text-xs font-bold rounded-lg ${subTab === 'loans' ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Landmark size={13} className="mr-1.5" /> 2. Préstamos
            </Button>
            <Button
              variant={subTab === 'bonuses' ? 'default' : 'ghost'}
              onClick={() => setSubTab('bonuses')}
              className={`h-8 text-xs font-bold rounded-lg ${subTab === 'bonuses' ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Target size={13} className="mr-1.5" /> 3. Comisiones y Metas
            </Button>
            <Button
              variant={subTab === 'history' ? 'default' : 'ghost'}
              onClick={() => setSubTab('history')}
              className={`h-8 text-xs font-bold rounded-lg ${subTab === 'history' ? 'bg-purple-600 hover:bg-purple-700 text-white' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <History size={13} className="mr-1.5" /> 4. Historial ({payrollHistory.length})
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-5 md:p-6">
          {loading ? (
            <div className="flex justify-center p-12">
              <Loader2 className="animate-spin text-emerald-500" size={32} />
            </div>
          ) : subTab === 'salaries' ? (
            <div className="space-y-5">
              {/* Barra de control de corrida */}
              <div className="flex flex-col xl:flex-row justify-between items-stretch xl:items-center gap-4 bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-200 dark:border-white/10">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground block">Período</Label>
                    <Input
                      value={payrollPeriod}
                      onChange={(e) => setPayrollPeriod(e.target.value)}
                      className="w-36 h-9 text-xs font-bold rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground block">Frecuencia</Label>
                    <Select value={payrollFrequency} onValueChange={(v) => setPayrollFrequency(v as PayrollFrequency)}>
                      <SelectTrigger className="w-36 h-9 text-xs font-bold rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="QUINCENAL" className="text-xs font-semibold">Quincenal (15/30)</SelectItem>
                        <SelectItem value="MENSUAL" className="text-xs font-semibold">Mensual</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground block">Novedades RRHH ({payrollPeriod.slice(0, 7)})</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-2 h-9 px-2.5 rounded-xl border border-indigo-500/35 bg-indigo-500/[0.06] cursor-pointer">
                        <Switch checked={includeHrExtrasAuto} onCheckedChange={setIncludeHrExtrasAuto} />
                        <span className="text-[11px] font-bold text-foreground whitespace-nowrap">
                          Incluir extras y permisos
                        </span>
                        {hrPeriodSummary.totalOvertimeUsd > 0 && (
                          <Badge className="bg-emerald-600 text-white text-[10px] px-1.5 h-5 font-mono">
                            +${hrPeriodSummary.totalOvertimeUsd.toFixed(2)}
                          </Badge>
                        )}
                        {hrPeriodSummary.totalDeductionUsd > 0 && (
                          <Badge variant="outline" className="border-rose-500/40 text-rose-600 dark:text-rose-400 text-[10px] px-1.5 h-5 font-mono">
                            -${hrPeriodSummary.totalDeductionUsd.toFixed(2)}
                          </Badge>
                        )}
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isImportingHrExtras}
                        onClick={handleImportHrOvertimeAndLeaves}
                        className="h-9 rounded-xl text-xs font-bold border-indigo-500/40 text-indigo-700 dark:text-indigo-300 gap-1.5"
                        title="Consolidar horas extras y permisos sin goce como bonos/descuentos fijos de la corrida"
                      >
                        {isImportingHrExtras ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                        Consolidar
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground block">Cuenta Pago</Label>
                    <Select value={paymentAccount} onValueChange={(v) => setPaymentAccount(v as PayrollPaymentAccount)}>
                      <SelectTrigger className="w-44 h-9 text-xs font-bold rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1102" className="text-xs font-semibold">1102 · Bancos / Transf.</SelectItem>
                        <SelectItem value="1101" className="text-xs font-semibold">1101 · Efectivo / Caja</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="flex items-center gap-2 pt-4 cursor-pointer">
                    <Switch checked={postToAccounting} onCheckedChange={setPostToAccounting} />
                    <span className="text-xs font-bold text-foreground flex items-center gap-1">
                      <BookOpen size={13} className="text-blue-500" /> Asentar en Contabilidad
                    </span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handlePrintAllCompactSlips}
                    className="h-10 rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                    title="Imprimir todas las boletas en formato compacto (6 por hoja carta)"
                  >
                    <Printer size={14} /> Boletas (6/hoja)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handlePrintPayrollSignatureSheet}
                    className="h-10 rounded-xl text-xs font-bold gap-1.5 border-indigo-500/40 text-indigo-700 dark:text-indigo-300 bg-indigo-500/[0.06] hover:bg-indigo-500/15"
                    title="Imprimir Planilla General con todo el desglose y espacio de firma por colaborador (Carta Horizontal)"
                  >
                    <ClipboardList size={14} /> Planilla General (Firmas)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowIsrTable((v) => !v)}
                    className={`h-10 rounded-xl text-xs font-bold gap-1.5 ${
                      showIsrTable
                        ? 'border-indigo-500/50 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                        : ''
                    }`}
                  >
                    <BookOpen size={14} />
                    {showIsrTable ? 'Ocultar Tabla ISR' : 'Tabla ISR Vigente'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={savingSalaries}
                    onClick={handleSaveBaseSalariesOnly}
                    className="h-10 rounded-xl text-xs font-bold gap-1.5"
                  >
                    {savingSalaries ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    Guardar Salarios
                  </Button>
                  <Button
                    onClick={handleProcessPayroll}
                    disabled={isProcessingPayroll}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs h-10 px-4 rounded-xl shadow-md"
                  >
                    {isProcessingPayroll ? <Loader2 className="animate-spin mr-2" size={16} /> : <CheckCircle2 className="mr-2" size={16} />}
                    PROCESAR Y PAGAR PLANILLA
                  </Button>
                </div>
              </div>

              {showIsrTable && (
                <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/[0.04] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-black text-foreground flex items-center gap-2">
                      Tabla Oficial de Retención de Renta (ISR) — El Salvador (Vigente · Base Exenta $550.00)
                    </div>
                    <Badge variant="outline" className="text-[10px] font-bold border-indigo-500/40 text-indigo-700 dark:text-indigo-300">
                      ISSS 3% (tope $30 mes / $15 quinc.) · AFP 7.25%
                    </Badge>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="border-b border-border/70 text-left text-muted-foreground uppercase text-[10px]">
                          <th className="py-1.5 px-2">Tramo</th>
                          <th className="py-1.5 px-2">Mensual (Renta Gravada)</th>
                          <th className="py-1.5 px-2">Quincenal (Renta Gravada)</th>
                          <th className="py-1.5 px-2 text-right">% sobre exceso</th>
                          <th className="py-1.5 px-2 text-right">Cuota Fija (Mes / Quinc.)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50 font-medium">
                        <tr>
                          <td className="py-1.5 px-2 font-black text-emerald-600 dark:text-emerald-400">Tramo I</td>
                          <td className="py-1.5 px-2 font-mono">$0.01 – $550.00</td>
                          <td className="py-1.5 px-2 font-mono">$0.01 – $275.00</td>
                          <td className="py-1.5 px-2 text-right font-bold text-emerald-600 dark:text-emerald-400">Exento (0%)</td>
                          <td className="py-1.5 px-2 text-right font-mono">$0.00 / $0.00</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-2 font-black">Tramo II</td>
                          <td className="py-1.5 px-2 font-mono">$550.01 – $895.24</td>
                          <td className="py-1.5 px-2 font-mono">$275.01 – $447.62</td>
                          <td className="py-1.5 px-2 text-right font-mono">10%</td>
                          <td className="py-1.5 px-2 text-right font-mono">$17.67 / $8.83</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-2 font-black">Tramo III</td>
                          <td className="py-1.5 px-2 font-mono">$895.25 – $2,038.10</td>
                          <td className="py-1.5 px-2 font-mono">$447.63 – $1,019.05</td>
                          <td className="py-1.5 px-2 text-right font-mono">20%</td>
                          <td className="py-1.5 px-2 text-right font-mono">$60.00 / $30.00</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-2 font-black">Tramo IV</td>
                          <td className="py-1.5 px-2 font-mono">Más de $2,038.10</td>
                          <td className="py-1.5 px-2 font-mono">Más de $1,019.05</td>
                          <td className="py-1.5 px-2 text-right font-mono">30%</td>
                          <td className="py-1.5 px-2 text-right font-mono">$288.57 / $144.28</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Nota: El salario guardado en cada colaborador es <strong>Mensual</strong>. Si eliges frecuencia <strong>Quincenal (15/30)</strong>, el sistema divide automáticamente la base entre 2 antes de aplicar los tramos quincenales.
                  </p>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 dark:bg-white/5 border-b">
                    <tr className="text-left text-slate-500 dark:text-slate-400">
                      <th className="p-3 font-black text-[10px] uppercase">Colaborador</th>
                      <th className="p-3 font-black text-[10px] uppercase">
                        Base Mensual ($)
                        {payrollFrequency === 'QUINCENAL' && (
                          <span className="block text-[9px] font-bold text-indigo-500 normal-case">÷2 en quincena</span>
                        )}
                      </th>
                      <th className="p-3 font-black text-[10px] uppercase">H. Extra (+)</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">ISSS / AFP</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">ISR</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Préstamo</th>
                      <th className="p-3 font-black text-[10px] uppercase">Otros Desc. (-)</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Comis./Bono</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Neto ($)</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Boleta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.length === 0 && !loading && (
                      <tr>
                        <td colSpan={10} className="p-8 text-center">
                          <div className="flex flex-col items-center gap-2 text-muted-foreground">
                            <Users size={22} className="opacity-50" />
                            <p className="text-xs font-bold text-foreground">
                              No se cargaron colaboradores en esta vista.
                            </p>
                            <p className="text-[11px] max-w-md">
                              Pulsa recargar para sincronizar los usuarios activos del ERP y expedientes de RRHH.
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => loadData()}
                              className="mt-1 h-8 rounded-xl text-xs font-bold gap-1.5"
                            >
                              <RotateCcw size={13} /> Recargar colaboradores
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )}
                    {employees.map((emp, idx) => {
                      const base = Number(baseSalaries[emp.id] || 0);
                      const calc = calculatePayrollRow(emp.id, base);
                      const handlePrintSlip = async () => {
                        const branding = await loadPrintBranding('payroll_slip');
                        const now = new Date();
                        const slipNumber = `NOM-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-${String(idx + 1).padStart(3, '0')}`;
                        const html = buildPayrollSlipDocumentHtml({
                          branding,
                          periodLabel: `${payrollPeriod} (${payrollFrequency})`,
                          slipNumber,
                          employeeName: getEmployeeName(emp),
                          employeeEmail: emp.email || '',
                          employeeRole: emp.role || 'Empleado',
                          baseSalary: calc.periodBase + calc.overtime,
                          bonusTotal: calc.bonusTotal,
                          isss: calc.isss,
                          afp: calc.afp,
                          renta: calc.renta,
                          loanDeduction: calc.loanDeduction + calc.otherDeductions,
                          netPaid: calc.netPaid,
                        });
                        printHtmlDocument(html, `Boleta ${slipNumber}`);
                      };

                      return (
                        <tr key={emp.id} className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5">
                          <td className="p-3">
                            <p className="font-bold text-foreground">{getEmployeeName(emp)}</p>
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              <span className="text-[10px] text-muted-foreground">{emp.email}</span>
                              <Badge variant="outline" className="text-[9px] font-black uppercase text-indigo-500 px-1.5 h-4">
                                {emp.role || 'Empleado'}
                              </Badge>
                              <button
                                type="button"
                                onClick={() => handleToggleEmployeePayMethod(emp.id)}
                                title="Clic para alternar pago en Efectivo o Transferencia para este colaborador"
                                className={`text-[9px] font-black uppercase px-1.5 h-4 rounded-full border transition-colors ${
                                  (employeePayMethods[emp.id] || (paymentAccount === '1101' ? 'EFECTIVO' : 'TRANSFERENCIA')) === 'EFECTIVO'
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                                    : 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35'
                                }`}
                              >
                                {(employeePayMethods[emp.id] || (paymentAccount === '1101' ? 'EFECTIVO' : 'TRANSFERENCIA')) === 'EFECTIVO'
                                  ? '💵 Efec.'
                                  : '🏦 Transf.'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleEmployeeRegime(emp.id)}
                                title="Planilla (ISR tabla) vs Comisionista Independiente (DTE-14 Sujeto Excluido 10%)"
                                className={`text-[9px] font-bold px-1.5 h-4 rounded-full border transition-colors ${
                                  employeeFiscalRegime[emp.id] === 'SUJETO_EXCLUIDO'
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                                    : 'bg-muted/60 text-muted-foreground border-border'
                                }`}
                              >
                                {employeeFiscalRegime[emp.id] === 'SUJETO_EXCLUIDO' ? 'DTE-14 (10%)' : 'Planilla'}
                              </button>
                            </div>
                          </td>
                          <td className="p-3">
                            <Input
                              type="number"
                              placeholder="0.00"
                              value={baseSalaries[emp.id] ?? ''}
                              onChange={(e) => handleSalaryChange(emp.id, e.target.value)}
                              className="w-24 h-8 text-xs font-bold rounded-lg"
                            />
                            {payrollFrequency === 'QUINCENAL' && base > 0 && (
                              <span className="block text-[9.5px] font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                                Quinc: ${calc.periodBase.toFixed(2)}
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <Input
                              type="number"
                              placeholder="0.00"
                              value={overtimeMap[emp.id] ?? ''}
                              onChange={(e) =>
                                setOvertimeMap((prev) => ({ ...prev, [emp.id]: parseFloat(e.target.value) || 0 }))
                              }
                              className="w-20 h-8 text-xs font-semibold text-emerald-600 rounded-lg"
                            />
                            {calc.autoOvertime > 0 && (
                              <span className="block text-[9.5px] font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                                +${calc.autoOvertime.toFixed(2)} RRHH
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-right text-rose-500 font-medium">
                            <div>-${(calc.isss + calc.afp).toFixed(2)}</div>
                            <span className="text-[9px] text-muted-foreground">
                              I:{calc.isss.toFixed(2)} A:{calc.afp.toFixed(2)}
                            </span>
                          </td>
                          <td className="p-3 text-right text-rose-500 font-medium">-${calc.renta.toFixed(2)}</td>
                          <td className="p-3 text-right text-amber-500 font-bold">
                            {calc.loanDeduction > 0 ? `-$${calc.loanDeduction.toFixed(2)}` : '-'}
                          </td>
                          <td className="p-3">
                            <Input
                              type="number"
                              placeholder="0.00"
                              value={otherDedMap[emp.id] ?? ''}
                              onChange={(e) =>
                                setOtherDedMap((prev) => ({ ...prev, [emp.id]: parseFloat(e.target.value) || 0 }))
                              }
                              className="w-20 h-8 text-xs font-semibold text-rose-500 rounded-lg"
                            />
                            {calc.autoLeaveDed > 0 && (
                              <span className="block text-[9.5px] font-mono font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                                -${calc.autoLeaveDed.toFixed(2)} Permiso
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-right text-blue-500 font-bold">
                            {calc.bonusTotal > 0 ? `+$${calc.bonusTotal.toFixed(2)}` : '-'}
                          </td>
                          <td className="p-3 text-right font-black text-emerald-600 dark:text-emerald-400 text-sm">
                            ${calc.netPaid.toFixed(2)}
                          </td>
                          <td className="p-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={handlePrintSlip}
                              className="h-8 px-2.5 text-[11px] font-bold rounded-lg gap-1"
                            >
                              <Printer size={13} className="text-emerald-600" /> Boleta
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-100/80 dark:bg-white/5 border-t font-black text-xs">
                    <tr>
                      <td className="p-3 uppercase text-muted-foreground">TOTALES PLANILLA ({currentPayrollTotals.employeesCount})</td>
                      <td className="p-3">${totalBaseSalary.toFixed(2)}</td>
                      <td className="p-3 text-emerald-600">+${currentPayrollTotals.overtime.toFixed(2)}</td>
                      <td className="p-3 text-right text-rose-500">-${(currentPayrollTotals.isss + currentPayrollTotals.afp).toFixed(2)}</td>
                      <td className="p-3 text-right text-rose-500">-${currentPayrollTotals.renta.toFixed(2)}</td>
                      <td className="p-3 text-right text-amber-500">-${currentPayrollTotals.loans.toFixed(2)}</td>
                      <td className="p-3 text-rose-500">-${currentPayrollTotals.otherDeductions.toFixed(2)}</td>
                      <td className="p-3 text-right text-blue-500">+${currentPayrollTotals.commissions.toFixed(2)}</td>
                      <td className="p-3 text-right text-emerald-600 dark:text-emerald-400 text-sm">
                        ${currentPayrollTotals.net.toFixed(2)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : subTab === 'loans' ? (
            <div className="space-y-5">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h4 className="font-black text-sm uppercase text-foreground">Préstamos Internos con Cronograma por Quincena</h4>
                  <p className="text-xs text-muted-foreground">
                    Define cuánto se descuenta por quincena, visualiza la fecha exacta de finalización y lleva el control de cuotas pagadas.
                  </p>
                </div>
                <Button
                  onClick={() => {
                    setLoanStartDate(getNextQuincenaDate());
                    setIsLoanModalOpen(true);
                  }}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold h-9 text-xs rounded-xl"
                >
                  <PlusCircle size={14} className="mr-1.5" /> Otorgar Préstamo
                </Button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 dark:bg-white/5 border-b">
                    <tr className="text-left text-slate-500 dark:text-slate-400">
                      <th className="p-3 font-black text-[10px] uppercase">Empleado / Motivo</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Prestado</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Cuota / Frec.</th>
                      <th className="p-3 font-black text-[10px] uppercase">Avance Cuotas</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Saldo Pend.</th>
                      <th className="p-3 font-black text-[10px] uppercase">Termina de Pagar</th>
                      <th className="p-3 font-black text-[10px] uppercase text-center">Estado</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loans.map((l) => {
                      const amt = parseFloat(l.amount) || 0;
                      const bal = parseFloat(l.balance) || 0;
                      const inst = parseFloat(l.installment_amount) || 1;
                      const totalCuotas = Number(l.total_installments) || Math.max(1, Math.ceil(amt / inst));
                      const paidCuotas = Number(l.paid_installments) || Math.max(0, Math.round((amt - bal) / inst));
                      const pct = amt > 0 ? Math.min(100, Math.round(((amt - bal) / amt) * 100)) : 0;
                      const freqLabel = l.frequency === 'MENSUAL' ? 'Mensual' : 'Quincenal';

                      return (
                        <tr key={l.id} className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5">
                          <td className="p-3">
                            <p className="font-bold text-foreground">{l.profiles?.name || l.profiles?.email}</p>
                            <p className="text-[10px] text-muted-foreground">{l.reason || 'Préstamo interno'}</p>
                          </td>
                          <td className="p-3 text-right font-semibold">${amt.toFixed(2)}</td>
                          <td className="p-3 text-right">
                            <span className="font-black text-amber-600 dark:text-amber-400">${inst.toFixed(2)}</span>
                            <span className="block text-[9px] text-muted-foreground uppercase">{freqLabel}</span>
                          </td>
                          <td className="p-3 min-w-[130px]">
                            <div className="flex justify-between text-[10px] font-bold mb-1">
                              <span>{Math.min(paidCuotas, totalCuotas)} / {totalCuotas} cuotas</span>
                              <span>{pct}%</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                              <div className="h-full bg-amber-500 transition-all" style={{ width: `${pct}%` }} />
                            </div>
                          </td>
                          <td className="p-3 text-right font-black text-rose-500">${bal.toFixed(2)}</td>
                          <td className="p-3">
                            <span className="font-bold text-foreground flex items-center gap-1">
                              <Calendar size={12} className="text-amber-500" />
                              {l.end_date ? formatFriendlyDateEs(l.end_date) : 'Sin fecha'}
                            </span>
                            {l.journal_id && (
                              <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">Contabilidad ✓</span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            <Badge className={`font-black text-[10px] uppercase ${l.status === 'PAGADO' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}>
                              {l.status}
                            </Badge>
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setViewingLoan(l)}
                                className="h-7 px-2 text-[11px] font-bold rounded-lg gap-1"
                              >
                                <Eye size={12} /> Plan
                              </Button>
                              {l.status === 'ACTIVO' && bal > 0 && (
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => {
                                    setExtraPaymentLoan(l);
                                    setExtraPaymentAmount(Math.min(inst, bal).toFixed(2));
                                  }}
                                  className="h-7 px-2 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                                >
                                  Abonar
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {loans.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-10 text-center text-muted-foreground text-xs">
                          No hay préstamos a empleados registrados. Usa &quot;Otorgar Préstamo&quot; para simular cuotas quincenales y fecha de fin.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : subTab === 'bonuses' ? (
            <div className="space-y-6">
              {/* BLOQUE A: METAS Y COMISIONES POR USUARIO */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/50 p-4 rounded-xl">
                  <div>
                    <h4 className="font-black text-sm text-foreground flex items-center gap-2">
                      <Target className="text-blue-600 dark:text-blue-400" size={16} />
                      Metas de Venta y Comisiones por Usuario
                    </h4>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Define una meta y el % de comisión por usuario. El sistema cruza sus ventas reales y permite pagar con asiento contable (6102).
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">Mes Evaluado:</Label>
                    <Input
                      type="month"
                      value={commissionMonth}
                      onChange={(e) => setCommissionMonth(e.target.value)}
                      className="w-40 h-9 text-xs font-bold rounded-xl"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 dark:bg-white/5 border-b">
                      <tr className="text-left text-slate-500 dark:text-slate-400">
                        <th className="p-3 font-black text-[10px] uppercase">Usuario</th>
                        <th className="p-3 font-black text-[10px] uppercase text-right">Meta ($)</th>
                        <th className="p-3 font-black text-[10px] uppercase text-right">Vendido Real</th>
                        <th className="p-3 font-black text-[10px] uppercase">Cumplimiento</th>
                        <th className="p-3 font-black text-[10px] uppercase text-center">% Comis.</th>
                        <th className="p-3 font-black text-[10px] uppercase text-right">Comisión ($)</th>
                        <th className="p-3 font-black text-[10px] uppercase text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {commissionPerformanceRows.map((row) => (
                        <tr key={row.emp.id} className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5">
                          <td className="p-3">
                            <p className="font-bold text-foreground">{row.empName}</p>
                            <span className="text-[10px] text-muted-foreground">{row.emp.email}</span>
                          </td>
                          <td className="p-3 text-right font-bold">
                            {row.monthlyGoal > 0 ? `$${row.monthlyGoal.toFixed(2)}` : <span className="text-muted-foreground">Sin meta</span>}
                          </td>
                          <td className="p-3 text-right font-black text-foreground">
                            ${row.actualSales.toFixed(2)}
                            <span className="block text-[9px] text-muted-foreground font-normal">{row.salesCount} factura(s)</span>
                          </td>
                          <td className="p-3 min-w-[140px]">
                            {row.monthlyGoal > 0 ? (
                              <div>
                                <div className="flex justify-between text-[10px] font-bold mb-1">
                                  <span className={row.goalMet ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}>
                                    {row.goalMet ? 'Meta Cumplida ✓' : 'En progreso'}
                                  </span>
                                  <span>{row.progressPct}%</span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                  <div
                                    className={`h-full transition-all ${row.goalMet ? 'bg-emerald-500' : 'bg-blue-500'}`}
                                    style={{ width: `${Math.min(100, row.progressPct)}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <span className="text-[10px] text-muted-foreground italic">Configurar meta</span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            <Badge variant="outline" className="font-mono font-black text-[11px]">
                              {row.commissionPct}%
                            </Badge>
                            <span className="block text-[9px] text-muted-foreground mt-0.5">
                              {row.requireFullGoal ? 'Al 100% meta' : 'Toda venta'}
                            </span>
                          </td>
                          <td className="p-3 text-right font-black text-blue-600 dark:text-blue-400 text-sm">
                            ${row.earnedCommission.toFixed(2)}
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setEditingGoalEmp(row.emp);
                                  setGoalAmountInput(row.monthlyGoal > 0 ? String(row.monthlyGoal) : '3000');
                                  setGoalPctInput(row.commissionPct > 0 ? String(row.commissionPct) : '3');
                                  setGoalRequireFull(row.requireFullGoal);
                                }}
                                className="h-7 px-2 text-[10px] font-bold rounded-lg"
                              >
                                <Target size={11} className="mr-1" /> Meta
                              </Button>
                              {row.earnedCommission > 0 && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      handleCreateCommissionOrBonus({
                                        empObj: row.emp,
                                        amount: row.earnedCommission,
                                        reason: `Comisión ${row.commissionPct}% sobre ventas ${commissionMonth} ($${row.actualSales.toFixed(2)})`,
                                        period: commissionMonth,
                                        payDirect: false,
                                        payAccount: paymentAccount,
                                      })
                                    }
                                    className="h-7 px-2 text-[10px] font-bold rounded-lg border-blue-400/50 text-blue-600 dark:text-blue-400"
                                  >
                                    + Planilla
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() =>
                                      handleCreateCommissionOrBonus({
                                        empObj: row.emp,
                                        amount: row.earnedCommission,
                                        reason: `Comisión ${row.commissionPct}% sobre ventas ${commissionMonth} ($${row.actualSales.toFixed(2)})`,
                                        period: commissionMonth,
                                        payDirect: true,
                                        payAccount: paymentAccount,
                                      })
                                    }
                                    className="h-7 px-2 text-[10px] font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                                    title="Pagar comisión ahora y crear partida contable en 6102"
                                  >
                                    Pagar & Asentar
                                  </Button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* BLOQUE B: HISTORIAL DE BONOS Y COMISIONES */}
              <div className="space-y-3 pt-2 border-t border-border">
                <div className="flex justify-between items-center">
                  <h4 className="font-black text-sm uppercase text-foreground">Registro de Comisiones y Bonos Asignados</h4>
                  <Button
                    onClick={() => setIsBonusModalOpen(true)}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold h-9 text-xs rounded-xl"
                  >
                    <PlusCircle size={14} className="mr-1.5" /> Asignar Bono / Comisión Manual
                  </Button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 dark:bg-white/5 border-b">
                      <tr className="text-left text-slate-500 dark:text-slate-400">
                        <th className="p-3 font-black text-[10px] uppercase">Empleado</th>
                        <th className="p-3 font-black text-[10px] uppercase">Motivo / Concepto</th>
                        <th className="p-3 font-black text-[10px] uppercase">Período</th>
                        <th className="p-3 font-black text-[10px] uppercase text-right">Monto ($)</th>
                        <th className="p-3 font-black text-[10px] uppercase text-center">Estado / Contabilidad</th>
                        <th className="p-3 font-black text-[10px] uppercase text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bonuses.map((b) => (
                        <tr key={b.id} className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5">
                          <td className="p-3 font-bold">{b.profiles?.name || b.profiles?.email}</td>
                          <td className="p-3 text-muted-foreground">{b.reason}</td>
                          <td className="p-3 font-mono">{b.month}</td>
                          <td className="p-3 text-right font-black text-blue-600 dark:text-blue-400">
                            ${parseFloat(b.amount).toFixed(2)}
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex flex-col items-center gap-0.5">
                              <Badge className={`font-black text-[10px] uppercase ${b.status === 'PAGADO' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-blue-500/15 text-blue-600 dark:text-blue-400'}`}>
                                {b.status}
                              </Badge>
                              {b.journal_id && (
                                <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">Asentado 6102 ✓</span>
                              )}
                              {b.payroll_folio && (
                                <span className="text-[9px] text-muted-foreground font-mono">{b.payroll_folio}</span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-right">
                            {b.status === 'PENDIENTE' && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handlePayPendingBonusDirectly(b)}
                                className="h-7 px-2 text-[10px] font-bold rounded-lg text-emerald-600 border-emerald-500/40"
                              >
                                Pagar & Asentar
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {bonuses.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-muted-foreground text-xs">
                            No hay bonificaciones o comisiones registradas aún.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* SUBPESTAÑA 4: HISTORIAL DE PLANILLAS PROCESADAS */
            <div className="space-y-4">
              <div>
                <h4 className="font-black text-sm uppercase text-foreground">Historial de Planillas Pagadas y Asientos Contables</h4>
                <p className="text-xs text-muted-foreground">
                  Consulta corridas anteriores, reimprime boletas individuales, exporta CSV o revierte una planilla si se cometió un error.
                </p>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 dark:bg-white/5 border-b">
                    <tr className="text-left text-slate-500 dark:text-slate-400">
                      <th className="p-3 font-black text-[10px] uppercase">Folio / Fecha</th>
                      <th className="p-3 font-black text-[10px] uppercase">Período / Frec.</th>
                      <th className="p-3 font-black text-[10px] uppercase text-center">Personal</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Bruto</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Retenciones + Prést.</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Neto Pagado</th>
                      <th className="p-3 font-black text-[10px] uppercase text-center">Contabilidad</th>
                      <th className="p-3 font-black text-[10px] uppercase text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payrollHistory.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-12 text-center text-muted-foreground text-xs italic">
                          Aún no hay planillas procesadas en el historial. Al presionar &quot;PROCESAR Y PAGAR PLANILLA&quot; quedará guardada aquí.
                        </td>
                      </tr>
                    ) : (
                      payrollHistory.map((run) => (
                        <tr key={run.id} className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5">
                          <td className="p-3">
                            <span className="font-mono font-black text-primary block">{run.folio}</span>
                            <span className="text-[10px] text-muted-foreground">
                              {new Date(run.processedAt).toLocaleDateString('es-SV')} ·{' '}
                              {new Date(run.processedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </td>
                          <td className="p-3">
                            <span className="font-bold text-foreground block">{run.period}</span>
                            <span className="text-[10px] text-muted-foreground uppercase">{run.frequency} · Cta {run.paymentAccount}</span>
                          </td>
                          <td className="p-3 text-center font-bold">{run.totals.employeesCount}</td>
                          <td className="p-3 text-right font-semibold">${run.totals.gross.toFixed(2)}</td>
                          <td className="p-3 text-right text-rose-500 font-semibold">
                            -${(run.totals.isss + run.totals.afp + run.totals.renta + run.totals.loans + run.totals.otherDeductions).toFixed(2)}
                          </td>
                          <td className="p-3 text-right font-black text-emerald-600 dark:text-emerald-400 text-sm">
                            ${run.totals.net.toFixed(2)}
                          </td>
                          <td className="p-3 text-center">
                            {run.status === 'ANULADA' ? (
                              <Badge variant="destructive" className="text-[9px] font-black">ANULADA</Badge>
                            ) : run.journalId ? (
                              <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-0 text-[9px] font-black">
                                ASENTADA ✓
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[9px]">Sin asiento</Badge>
                            )}
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setViewingRun(run)}
                                className="h-7 px-2 text-[11px] font-bold rounded-lg gap-1"
                              >
                                <Eye size={12} /> Detalle
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handlePrintHistoricalSignatureSheet(run)}
                                className="h-7 px-2 text-[11px] font-bold rounded-lg gap-1 border-indigo-500/40 text-indigo-700 dark:text-indigo-300"
                                title="Imprimir Planilla General para Firmas"
                              >
                                <ClipboardList size={12} /> Firmas
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleExportRunCsv(run)}
                                className="h-7 px-2 text-[11px] font-bold rounded-lg"
                                title="Exportar CSV"
                              >
                                <Download size={12} />
                              </Button>
                              {run.status === 'PAGADA' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleRevertPayrollRun(run)}
                                  className="h-7 px-2 text-[11px] font-bold rounded-lg text-rose-500 hover:bg-rose-500/10"
                                  title="Anular y revertir planilla"
                                >
                                  <RotateCcw size={12} />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* MODAL 1: OTORGAR PRÉSTAMO EXPLÍCITO CON SIMULADOR POR QUINCENA */}
      <Dialog open={isLoanModalOpen} onOpenChange={setIsLoanModalOpen}>
        <DialogContent className="sm:max-w-xl bg-card rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-black uppercase text-base">
              <Landmark className="text-amber-500" size={18} />
              Otorgar Préstamo con Descuento Programado
            </DialogTitle>
            <DialogDescription className="text-xs">
              Indica el monto y cuánto se descontará por quincena (o mes). El sistema calcula cuántas cuotas son y la fecha exacta en que terminará de pagar.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-black uppercase">Empleado *</Label>
                <Select value={loanEmployeeId} onValueChange={setLoanEmployeeId}>
                  <SelectTrigger className="h-10 rounded-xl text-xs font-semibold">
                    <SelectValue placeholder="Elegir colaborador..." />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.id} className="text-xs">
                        {getEmployeeName(e)} ({e.email})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-black uppercase">Frecuencia de Descuento</Label>
                <Select value={loanFrequency} onValueChange={(v) => setLoanFrequency(v as PayrollFrequency)}>
                  <SelectTrigger className="h-10 rounded-xl text-xs font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="QUINCENAL" className="text-xs font-semibold">Quincenal (15 y fin de mes)</SelectItem>
                    <SelectItem value="MENSUAL" className="text-xs font-semibold">Mensual</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-black uppercase">Monto a Prestar ($)</Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={loanAmount}
                  onChange={(e) => setLoanAmount(e.target.value)}
                  className="h-10 text-sm font-black rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-black uppercase">
                  Descuento por {loanFrequency === 'QUINCENAL' ? 'Quincena' : 'Mes'} ($)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Ej. 50.00"
                  value={loanInstallment}
                  onChange={(e) => setLoanInstallment(e.target.value)}
                  className="h-10 text-sm font-black text-amber-600 rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-black uppercase">Primer Descuento</Label>
                <Input
                  type="date"
                  value={loanStartDate}
                  onChange={(e) => setLoanStartDate(e.target.value)}
                  className="h-10 text-xs font-bold rounded-xl"
                />
              </div>
            </div>

            {/* Botones rápidos de cálculo por plazo */}
            {parseFloat(loanAmount) > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-muted-foreground mr-1">
                  O elegir plazo rápido ({loanFrequency === 'QUINCENAL' ? 'quincenas' : 'meses'}):
                </span>
                {[2, 4, 6, 8, 10, 12].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setLoanInstallment((parseFloat(loanAmount) / n).toFixed(2))}
                    className="px-2.5 py-1 rounded-lg text-[10px] font-bold border border-border bg-muted/40 hover:bg-amber-500/20 hover:border-amber-500/50 transition-colors"
                  >
                    {n} {loanFrequency === 'QUINCENAL' ? 'Q' : 'M'} (${(parseFloat(loanAmount) / n).toFixed(2)})
                  </button>
                ))}
              </div>
            )}

            {/* RESUMEN AUTOMÁTICO EN VIVO: CUÁNTAS QUINCENAS Y HASTA QUÉ FECHA */}
            {loanPreview && loanPreview.totalInstallments > 0 && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 space-y-3">
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-2 rounded-xl bg-background/80 border border-border">
                    <span className="text-[9px] font-black uppercase text-muted-foreground block">Total de Cuotas</span>
                    <span className="text-base font-black text-foreground">
                      {loanPreview.totalInstallments} {loanFrequency === 'QUINCENAL' ? 'quincena(s)' : 'mes(es)'}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-background/80 border border-border">
                    <span className="text-[9px] font-black uppercase text-muted-foreground block">Cuota Fija</span>
                    <span className="text-base font-black text-amber-600 dark:text-amber-400">
                      ${loanPreview.installmentAmount.toFixed(2)}
                    </span>
                    {Math.abs(loanPreview.lastInstallmentAmount - loanPreview.installmentAmount) > 0.01 && (
                      <span className="block text-[9px] text-muted-foreground">
                        Última: ${loanPreview.lastInstallmentAmount.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <div className="p-2 rounded-xl bg-background/80 border border-emerald-500/40">
                    <span className="text-[9px] font-black uppercase text-emerald-600 dark:text-emerald-400 block">
                      Termina de Pagar el
                    </span>
                    <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                      {formatFriendlyDateEs(loanPreview.endDate)}
                    </span>
                  </div>
                </div>

                {/* Vista previa compacta del cronograma */}
                <div className="max-h-36 overflow-y-auto rounded-xl border border-border bg-background/90 divide-y divide-border/50 text-[11px]">
                  {loanPreview.schedule.map((row) => (
                    <div key={row.installmentNumber} className="px-3 py-1.5 flex items-center justify-between">
                      <span className="font-bold">
                        Cuota #{row.installmentNumber} · {formatFriendlyDateEs(row.dueDate)}
                      </span>
                      <div className="flex items-center gap-3 font-mono">
                        <span className="font-bold text-amber-600 dark:text-amber-400">-${row.amount.toFixed(2)}</span>
                        <span className="text-muted-foreground">Saldo: ${row.remainingBalance.toFixed(2)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-[11px] font-black uppercase">Motivo u Observación</Label>
              <Input
                placeholder="Ej. Emergencia médica, anticipo escolar..."
                value={loanReason}
                onChange={(e) => setLoanReason(e.target.value)}
                className="h-9 text-xs rounded-xl"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-muted/40 border border-border">
              <label className="flex items-center gap-2 cursor-pointer">
                <Switch checked={loanPostAccounting} onCheckedChange={setLoanPostAccounting} />
                <span className="text-xs font-bold">Registrar desembolso en Contabilidad (Debe 1103)</span>
              </label>
              {loanPostAccounting && (
                <Select value={loanPaymentAccount} onValueChange={(v) => setLoanPaymentAccount(v as PayrollPaymentAccount)}>
                  <SelectTrigger className="w-40 h-8 text-xs font-bold rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1102" className="text-xs">1102 · Bancos</SelectItem>
                    <SelectItem value="1101" className="text-xs">1101 · Efectivo</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsLoanModalOpen(false)}>Cancelar</Button>
            <Button onClick={handleSaveLoan} disabled={isSavingLoan || !loanPreview} className="bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl">
              {isSavingLoan ? <Loader2 className="animate-spin mr-2" size={16} /> : null}
              REGISTRAR PRÉSTAMO
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: VER CRONOGRAMA E HISTORIAL DE UN PRÉSTAMO */}
      <Dialog open={!!viewingLoan} onOpenChange={(o) => !o && setViewingLoan(null)}>
        <DialogContent className="sm:max-w-lg bg-card rounded-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-black text-base flex items-center gap-2">
              <Calendar className="text-amber-500" size={18} />
              Plan de Pagos — {viewingLoan?.profiles?.name || viewingLoan?.profiles?.email}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Monto original: ${Number(viewingLoan?.amount || 0).toFixed(2)} · Saldo actual: ${Number(viewingLoan?.balance || 0).toFixed(2)} · Fin estimado: {formatFriendlyDateEs(viewingLoan?.end_date)}
            </DialogDescription>
          </DialogHeader>
          {viewingLoan && (
            <div className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <h5 className="font-black uppercase text-[10px] text-muted-foreground">Calendario Programado</h5>
                <div className="max-h-48 overflow-y-auto rounded-xl border divide-y divide-border/50">
                  {(Array.isArray(viewingLoan.schedule) && viewingLoan.schedule.length > 0
                    ? viewingLoan.schedule
                    : buildLoanSchedule({
                        totalAmount: Number(viewingLoan.amount || 0),
                        installmentAmount: Number(viewingLoan.installment_amount || 1),
                        frequency: viewingLoan.frequency || 'QUINCENAL',
                        startDate: viewingLoan.start_date || String(viewingLoan.created_at || '').slice(0, 10),
                      }).schedule
                  ).map((row: any) => {
                    const isPaid = row.installmentNumber <= (Number(viewingLoan.paid_installments) || 0);
                    return (
                      <div key={row.installmentNumber} className={`px-3 py-2 flex items-center justify-between ${isPaid ? 'bg-emerald-500/10' : ''}`}>
                        <span className="font-bold">
                          {isPaid ? '✓ ' : ''}Cuota #{row.installmentNumber} · {formatFriendlyDateEs(row.dueDate)}
                        </span>
                        <span className="font-mono font-bold">
                          ${Number(row.amount).toFixed(2)} <span className="text-muted-foreground font-normal">(Saldo ${Number(row.remainingBalance).toFixed(2)})</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {Array.isArray(viewingLoan.payments) && viewingLoan.payments.length > 0 && (
                <div className="space-y-1.5">
                  <h5 className="font-black uppercase text-[10px] text-muted-foreground">Descuentos y Abonos Aplicados</h5>
                  <div className="rounded-xl border divide-y divide-border/50">
                    {viewingLoan.payments.map((p: any, i: number) => (
                      <div key={i} className="px-3 py-2 flex items-center justify-between">
                        <div>
                          <p className="font-bold text-emerald-600 dark:text-emerald-400">-${Number(p.amount).toFixed(2)}</p>
                          <p className="text-[10px] text-muted-foreground">{p.source}</p>
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {new Date(p.date).toLocaleDateString('es-SV')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL 3: ABONO EXTRA / LIQUIDAR PRÉSTAMO */}
      <Dialog open={!!extraPaymentLoan} onOpenChange={(o) => !o && setExtraPaymentLoan(null)}>
        <DialogContent className="sm:max-w-sm bg-card rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-black text-base">Abonar / Liquidar Préstamo</DialogTitle>
            <DialogDescription className="text-xs">
              Saldo actual de {extraPaymentLoan?.profiles?.name}: ${Number(extraPaymentLoan?.balance || 0).toFixed(2)}. Se registrará asiento contable automático.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Monto del Abono ($)</Label>
              <Input
                type="number"
                step="0.01"
                value={extraPaymentAmount}
                onChange={(e) => setExtraPaymentAmount(e.target.value)}
                className="h-10 font-black rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Cuenta donde ingresa</Label>
              <Select value={extraPaymentAccount} onValueChange={(v) => setExtraPaymentAccount(v as PayrollPaymentAccount)}>
                <SelectTrigger className="h-9 text-xs font-bold rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1101" className="text-xs">1101 · Efectivo / Caja</SelectItem>
                  <SelectItem value="1102" className="text-xs">1102 · Bancos</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setExtraPaymentLoan(null)}>Cancelar</Button>
            <Button onClick={handleSaveExtraLoanPayment} disabled={savingExtraPayment} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl">
              {savingExtraPayment ? <Loader2 className="animate-spin mr-1.5" size={14} /> : null}
              Registrar Abono
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: CONFIGURAR META Y % COMISIÓN POR USUARIO */}
      <Dialog open={!!editingGoalEmp} onOpenChange={(o) => !o && setEditingGoalEmp(null)}>
        <DialogContent className="sm:max-w-md bg-card rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-black text-base flex items-center gap-2">
              <Target className="text-blue-500" size={18} />
              Meta y % Comisión — {editingGoalEmp ? getEmployeeName(editingGoalEmp) : ''}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configura la meta mensual de ventas y el porcentaje de comisión que recibirá este usuario.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase">Meta Mensual ($)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={goalAmountInput}
                  onChange={(e) => setGoalAmountInput(e.target.value)}
                  className="h-10 font-black rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase">% de Comisión</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={goalPctInput}
                  onChange={(e) => setGoalPctInput(e.target.value)}
                  className="h-10 font-black text-blue-600 rounded-xl"
                />
              </div>
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border">
              <div>
                <p className="text-xs font-bold">Exigir 100% de la meta para comisionar</p>
                <p className="text-[10px] text-muted-foreground">
                  Si se apaga, el % aplica sobre todo lo vendido aunque no llegue al 100%.
                </p>
              </div>
              <Switch checked={goalRequireFull} onCheckedChange={setGoalRequireFull} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditingGoalEmp(null)}>Cancelar</Button>
            <Button onClick={handleSaveGoalConfig} disabled={savingGoal} className="bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl">
              {savingGoal ? <Loader2 className="animate-spin mr-1.5" size={14} /> : null}
              Guardar Meta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 5: OTORGAR BONO / COMISIÓN MANUAL */}
      <Dialog open={isBonusModalOpen} onOpenChange={setIsBonusModalOpen}>
        <DialogContent className="sm:max-w-md bg-card rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-black uppercase text-base">
              <Gift className="text-blue-500" size={18} />
              Asignar Bonificación o Comisión
            </DialogTitle>
            <DialogDescription className="text-xs">
              Puedes enviarlo a la siguiente planilla o pagarlo directamente con asiento contable automático (6102).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-bold uppercase">Empleado</Label>
              <Select value={bonusEmployeeId} onValueChange={setBonusEmployeeId}>
                <SelectTrigger className="h-10 rounded-xl text-xs">
                  <SelectValue placeholder="Elegir colaborador..." />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((e) => (
                    <SelectItem key={e.id} value={e.id} className="text-xs">
                      {getEmployeeName(e)} ({e.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase">Monto ($)</Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={bonusAmount}
                  onChange={(e) => setBonusAmount(e.target.value)}
                  className="h-10 text-xs font-black rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase">Forma de Aplicación</Label>
                <Select value={bonusPayMode} onValueChange={(v) => setBonusPayMode(v as 'PAYROLL' | 'DIRECT')}>
                  <SelectTrigger className="h-10 rounded-xl text-xs font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PAYROLL" className="text-xs">Sumar a próxima Planilla</SelectItem>
                    <SelectItem value="DIRECT" className="text-xs">Pagar directo + Asentar 6102</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {bonusPayMode === 'DIRECT' && (
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase">Cuenta de Pago</Label>
                <Select value={bonusPayAccount} onValueChange={(v) => setBonusPayAccount(v as PayrollPaymentAccount)}>
                  <SelectTrigger className="h-9 rounded-xl text-xs font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1102" className="text-xs">1102 · Bancos</SelectItem>
                    <SelectItem value="1101" className="text-xs">1101 · Efectivo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-bold uppercase">Motivo</Label>
              <Input
                placeholder="Ej. Comisión por cumplimiento de meta"
                value={bonusReason}
                onChange={(e) => setBonusReason(e.target.value)}
                className="h-10 text-xs rounded-xl"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsBonusModalOpen(false)}>Cancelar</Button>
            <Button onClick={handleSaveBonusModal} disabled={isSavingBonus} className="bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl">
              {isSavingBonus ? <Loader2 className="animate-spin mr-2" size={16} /> : null}
              {bonusPayMode === 'DIRECT' ? 'PAGAR Y ASENTAR' : 'ASIGNAR A PLANILLA'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 6: DETALLE DE PLANILLA HISTÓRICA Y REIMPRESIÓN DE BOLETAS */}
      <Dialog open={!!viewingRun} onOpenChange={(o) => !o && setViewingRun(null)}>
        <DialogContent className="max-w-4xl w-[95vw] max-h-[88vh] overflow-y-auto bg-card rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-black text-base flex items-center gap-2">
              <History className="text-purple-500" size={18} />
              Planilla {viewingRun?.folio} — {viewingRun?.period} ({viewingRun?.frequency})
            </DialogTitle>
            <DialogDescription className="text-xs">
              Procesada por {viewingRun?.processedBy} el{' '}
              {viewingRun ? new Date(viewingRun.processedAt).toLocaleString('es-SV') : ''} · Neto total: $
              {viewingRun?.totals.net.toFixed(2)}
            </DialogDescription>
          </DialogHeader>
          {viewingRun && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 border-b text-[10px] uppercase font-black">
                    <tr>
                      <th className="p-2.5 text-left">Colaborador</th>
                      <th className="p-2.5 text-right">Base + Extra</th>
                      <th className="p-2.5 text-right">Comis./Bono</th>
                      <th className="p-2.5 text-right">ISSS/AFP/ISR</th>
                      <th className="p-2.5 text-right">Prést./Otros</th>
                      <th className="p-2.5 text-right">Neto</th>
                      <th className="p-2.5 text-right">Boleta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {viewingRun.details.map((d, idx) => (
                      <tr key={d.profile_id}>
                        <td className="p-2.5 font-bold">{d.employee_name}</td>
                        <td className="p-2.5 text-right">${(d.baseSalary + d.overtimeBonus).toFixed(2)}</td>
                        <td className="p-2.5 text-right text-blue-600">+${d.commissionsBonus.toFixed(2)}</td>
                        <td className="p-2.5 text-right text-rose-500">-${(d.isss + d.afp + d.renta).toFixed(2)}</td>
                        <td className="p-2.5 text-right text-amber-600">-${(d.loanDeduction + d.otherDeductions).toFixed(2)}</td>
                        <td className="p-2.5 text-right font-black text-emerald-600">${d.netPaid.toFixed(2)}</td>
                        <td className="p-2.5 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handlePrintHistoricalSlip(viewingRun, d, idx)}
                            className="h-7 px-2 text-[10px] font-bold rounded-lg gap-1"
                          >
                            <Printer size={11} /> Boleta
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => handlePrintHistoricalSignatureSheet(viewingRun)}
                  className="h-9 text-xs font-bold rounded-xl gap-1.5 border-indigo-500/40 text-indigo-700 dark:text-indigo-300"
                >
                  <ClipboardList size={14} /> Imprimir Planilla (Firmas)
                </Button>
                <Button variant="outline" onClick={() => handleExportRunCsv(viewingRun)} className="h-9 text-xs font-bold rounded-xl gap-1.5">
                  <Download size={14} /> Exportar CSV
                </Button>
                <Button onClick={() => setViewingRun(null)} className="h-9 text-xs font-bold rounded-xl">Cerrar</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
