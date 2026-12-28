'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/supabase/use-user';
import { verifySecurityPin } from '@/lib/credit-authorization';
import { logAuditEvent } from '@/lib/audit-trail';
import {
  buildCreditApplicationContractHtml,
  DEFAULT_CREDIT_DOSSIER,
  GUARANTEE_TYPE_LABELS,
  type CreditGuaranteeType,
  type CustomerCreditDossier,
} from '@/lib/credit-dossier';
import { loadPrintBranding, printHtmlDocument } from '@/lib/print-engine';
import {
  CheckCircle2,
  CreditCard,
  FileCheck2,
  KeyRound,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';

interface CustomerRow {
  id: string;
  name: string;
  commercial_name?: string | null;
  nit?: string | null;
  nrc?: string | null;
  giro?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  is_authorized_credit?: boolean;
  credit_limit?: number;
  credit_days?: number;
}

interface CustomerCreditRegistryTabProps {
  initialCustomerId?: string | null;
  onConsumeInitialCustomer?: () => void;
}

export default function CustomerCreditRegistryTab({
  initialCustomerId,
  onConsumeInitialCustomer,
}: CustomerCreditRegistryTabProps) {
  const { toast } = useToast();
  const { user } = useUser();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [extendedMeta, setExtendedMeta] = useState<Record<string, any>>({});

  // Buscador-selector unificado de cliente para autorrelleno
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPickerOpen(false);
      }
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [pickerOpen]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [creditListSearch, setCreditListSearch] = useState('');

  // Campos del cliente (se autorrellenan al seleccionarlo y permiten completar faltantes)
  const [custForm, setCustForm] = useState({
    name: '',
    commercial_name: '',
    nit: '',
    nrc: '',
    giro: '',
    phone: '',
    email: '',
    address: '',
    is_authorized_credit: true,
    credit_limit: '500.00',
    credit_days: '30',
  });
  const [dossier, setDossier] = useState<CustomerCreditDossier>({ ...DEFAULT_CREDIT_DOSSIER });

  // PIN de autorización
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [verifyingPin, setVerifyingPin] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, metaRes] = await Promise.all([
        fetchAllSupabaseRows<any>('customers', '*', {
          orderBy: 'name',
          ascending: true,
          maxPages: 20,
        }),
        supabase
          .from('system_config')
          .select('value')
          .eq('key', 'customers_extended_metadata')
          .maybeSingle(),
      ]);

      let localMeta: Record<string, any> = {};
      if (typeof window !== 'undefined') {
        try {
          const rawLocal = localStorage.getItem('nexway_customers_extended_meta');
          if (rawLocal) localMeta = JSON.parse(rawLocal);
        } catch {
          // ignore
        }
      }
      const remoteMeta: Record<string, any> =
        metaRes.data?.value && typeof metaRes.data.value === 'object'
          ? (metaRes.data.value as Record<string, any>)
          : {};
      const combinedMeta: Record<string, any> = { ...localMeta, ...remoteMeta };

      const enriched: CustomerRow[] = (rows || []).map((c: any) => ({
        ...c,
        ...(combinedMeta[c.id] || {}),
      }));

      setCustomers(enriched);
      setExtendedMeta(combinedMeta);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error cargando clientes',
        description: err?.message || 'No se pudo consultar el directorio de clientes.',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const populateFromCustomer = useCallback(
    (cust: CustomerRow, metaSource: Record<string, any>) => {
      const meta = metaSource[cust.id] || {};
      setSelectedCustomerId(cust.id);
      setPickerSearch(cust.name || '');
      setPickerOpen(false);
      setCustForm({
        name: cust.name || '',
        commercial_name: cust.commercial_name || meta.commercial_name || '',
        nit: cust.nit || '',
        nrc: cust.nrc || '',
        giro: cust.giro || '',
        phone: cust.phone || '',
        email: cust.email || '',
        address: cust.address || '',
        is_authorized_credit: Boolean(cust.is_authorized_credit),
        credit_limit: Number(cust.credit_limit || 0).toFixed(2),
        credit_days: String(cust.credit_days || 30),
      });
      const existingDossier = meta.credit_dossier || {};
      setDossier({
        ...DEFAULT_CREDIT_DOSSIER,
        ...existingDossier,
      });
    },
    []
  );

  // Preselección si llega desde "Gestionar Crédito →" en Registro de Cliente o query param
  useEffect(() => {
    if (!initialCustomerId || customers.length === 0) return;
    const found = customers.find((c) => c.id === initialCustomerId);
    if (found) {
      populateFromCustomer(found, extendedMeta);
      onConsumeInitialCustomer?.();
    }
  }, [initialCustomerId, customers, extendedMeta, populateFromCustomer, onConsumeInitialCustomer]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const pickerMatches = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 60);
    return customers
      .filter((c) => {
        const hay = `${c.name || ''} ${c.commercial_name || ''} ${c.nit || ''} ${c.nrc || ''} ${c.phone || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 60);
  }, [customers, pickerSearch]);

  const authorizedCreditCustomers = useMemo(() => {
    const q = creditListSearch.trim().toLowerCase();
    return customers
      .filter((c) => Boolean(c.is_authorized_credit))
      .filter((c) => {
        if (!q) return true;
        return `${c.name || ''} ${c.commercial_name || ''} ${c.nit || ''} ${c.phone || ''}`
          .toLowerCase()
          .includes(q);
      });
  }, [customers, creditListSearch]);

  const totalAuthorizedLimit = useMemo(
    () =>
      customers
        .filter((c) => Boolean(c.is_authorized_credit))
        .reduce((acc, c) => acc + (Number(c.credit_limit) || 0), 0),
    [customers]
  );

  const completedReqsCount = useMemo(() => {
    return [dossier.reqDuiNit, dossier.reqNrcIva, dossier.reqAddressProof, dossier.reqFinancials].filter(Boolean)
      .length;
  }, [dossier]);

  const executeSaveCreditRecord = async (authorizedByPin?: string) => {
    if (!selectedCustomer) return;
    setSaving(true);
    try {
      const parsedLimit = Math.max(0, parseFloat(custForm.credit_limit) || 0);
      const parsedDays = Math.max(1, parseInt(custForm.credit_days, 10) || 30);

      // 1. Actualizar solo columnas existentes en public.customers (commercial_name va en metadata)
      const { error: custErr } = await supabase
        .from('customers')
        .update({
          name: custForm.name.trim() || selectedCustomer.name,
          nit: custForm.nit.trim() || null,
          nrc: custForm.nrc.trim() || null,
          giro: custForm.giro.trim() || null,
          phone: custForm.phone.trim() || null,
          email: custForm.email.trim() || null,
          address: custForm.address.trim() || null,
          is_authorized_credit: custForm.is_authorized_credit,
          credit_limit: custForm.is_authorized_credit ? parsedLimit : 0,
          credit_days: parsedDays,
        })
        .eq('id', selectedCustomer.id);

      if (custErr) throw custErr;

      // 2. Guardar nombre comercial y expediente de crédito en customers_extended_metadata
      const nextMeta: Record<string, any> = {
        ...extendedMeta,
        [selectedCustomer.id]: {
          ...(extendedMeta[selectedCustomer.id] || {}),
          commercial_name: custForm.commercial_name.trim() || null,
          credit_dossier: {
            ...dossier,
            updatedAt: new Date().toISOString(),
          },
        },
      };

      const { error: metaErr } = await supabase
        .from('system_config')
        .upsert({ key: 'customers_extended_metadata', value: nextMeta }, { onConflict: 'key' });

      if (metaErr) throw metaErr;

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('nexway_customers_extended_meta', JSON.stringify(nextMeta));
        } catch {}
        window.dispatchEvent(new Event('nexway:bms-sync'));
      }

      setExtendedMeta(nextMeta);
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === selectedCustomer.id
            ? {
                ...c,
                name: custForm.name.trim() || c.name,
                commercial_name: custForm.commercial_name.trim() || null,
                nit: custForm.nit.trim() || null,
                nrc: custForm.nrc.trim() || null,
                giro: custForm.giro.trim() || null,
                phone: custForm.phone.trim() || null,
                email: custForm.email.trim() || null,
                address: custForm.address.trim() || null,
                is_authorized_credit: custForm.is_authorized_credit,
                credit_limit: custForm.is_authorized_credit ? parsedLimit : 0,
                credit_days: parsedDays,
              }
            : c
        )
      );

      await logAuditEvent({
        action: 'CREDIT_REGISTRY_UPDATED',
        module: 'FINANZAS',
        entity: selectedCustomer.id,
        summary: `Expediente de crédito actualizado para ${custForm.name.trim() || selectedCustomer.name}: ${
          custForm.is_authorized_credit ? `Autorizado ($${parsedLimit.toFixed(2)} · ${parsedDays}d)` : 'Desactivado'
        }`,
        userEmail: user?.email || 'admin',
        metadata: {
          customerName: custForm.name.trim() || selectedCustomer.name,
          isAuthorized: custForm.is_authorized_credit,
          creditLimit: custForm.is_authorized_credit ? parsedLimit : 0,
          creditDays: parsedDays,
          guaranteeType: dossier.guaranteeType,
          authorizedBy: authorizedByPin || user?.email || 'sistema',
        },
      });

      toast({
        title: 'Expediente de crédito guardado',
        description: custForm.is_authorized_credit
          ? `${custForm.name || selectedCustomer.name} autorizado con límite de $${parsedLimit.toFixed(2)} a ${parsedDays} días (enlazado a Finanzas y POS).`
          : `Se actualizó el expediente de ${custForm.name || selectedCustomer.name} (crédito desactivado).`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error guardando expediente',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRequestSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) {
      toast({
        variant: 'destructive',
        title: 'Selecciona un cliente',
        description: 'Primero elige el cliente al que deseas registrar o actualizar el crédito.',
      });
      return;
    }

    const prevAuth = Boolean(selectedCustomer.is_authorized_credit);
    const prevLimit = Number(selectedCustomer.credit_limit || 0);
    const nextLimit = Math.max(0, parseFloat(custForm.credit_limit) || 0);
    const requiresPin =
      (custForm.is_authorized_credit && !prevAuth) ||
      (custForm.is_authorized_credit && nextLimit > prevLimit);

    if (requiresPin) {
      setPinInput('');
      setPinModalOpen(true);
      return;
    }

    void executeSaveCreditRecord();
  };

  const handleVerifyPinAndSave = async () => {
    if (!pinInput.trim()) return;
    setVerifyingPin(true);
    try {
      const check = await verifySecurityPin(pinInput.trim());
      if (!check.valid) {
        toast({
          variant: 'destructive',
          title: 'PIN inválido',
          description: check.error || 'Se requiere un PIN de autorización válido para aprobar o ampliar créditos.',
        });
        return;
      }
      setPinModalOpen(false);
      setPinInput('');
      await executeSaveCreditRecord(check.authorizedByName || check.authorizedByEmail || 'PIN Autorizado');
    } finally {
      setVerifyingPin(false);
    }
  };

  const handlePrintContract = async (targetCustomer?: CustomerRow) => {
    const cust = targetCustomer || selectedCustomer;
    if (!cust) {
      toast({
        variant: 'destructive',
        title: 'Sin cliente seleccionado',
        description: 'Selecciona un cliente antes de imprimir la solicitud de crédito.',
      });
      return;
    }
    const useCurrentForm = !targetCustomer || targetCustomer.id === selectedCustomerId;
    const targetDossier: CustomerCreditDossier = useCurrentForm
      ? dossier
      : { ...DEFAULT_CREDIT_DOSSIER, ...(extendedMeta[cust.id]?.credit_dossier || {}) };

    const branding = await loadPrintBranding('billing');
    const html = buildCreditApplicationContractHtml({
      branding,
      customer: {
        name: useCurrentForm ? custForm.name || cust.name : cust.name,
        commercial_name: useCurrentForm ? custForm.commercial_name : cust.commercial_name || '',
        nit: useCurrentForm ? custForm.nit : cust.nit || '',
        nrc: useCurrentForm ? custForm.nrc : cust.nrc || '',
        giro: useCurrentForm ? custForm.giro : cust.giro || '',
        phone: useCurrentForm ? custForm.phone : cust.phone || '',
        email: useCurrentForm ? custForm.email : cust.email || '',
        address: useCurrentForm ? custForm.address : cust.address || '',
        credit_limit: useCurrentForm ? parseFloat(custForm.credit_limit) || 0 : Number(cust.credit_limit || 0),
        credit_days: useCurrentForm ? parseInt(custForm.credit_days, 10) || 30 : Number(cust.credit_days || 30),
      },
      dossier: targetDossier,
    });
    printHtmlDocument(
      html,
      `Solicitud_Credito_${(cust.name || 'Cliente').replace(/\s+/g, '_')}`
    );
  };

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-500" /> Cargando registro de créditos...
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* KPIs rápidos de cartera de crédito */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Card className="rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Clientes con Crédito Activo
            </p>
            <p className="text-2xl font-black text-foreground tabular-nums mt-0.5">
              {authorizedCreditCustomers.length}
            </p>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <UserCheck size={18} />
          </div>
        </Card>

        <Card className="rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Cupo Total Autorizado
            </p>
            <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-0.5">
              ${totalAuthorizedLimit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <CreditCard size={18} />
          </div>
        </Card>

        <Card className="rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Enlace Operativo
            </p>
            <p className="text-xs font-bold text-foreground mt-1">
              Sincronizado con Finanzas (CXC) y Caja POS
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void loadData()}
            className="h-8 rounded-full text-xs gap-1 shrink-0"
          >
            <RefreshCw size={12} /> Actualizar
          </Button>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* COLUMNA PRINCIPAL (7/12): Selector de cliente + Formulario completo de solicitud y requisitos */}
        <Card className="xl:col-span-7 exec-glass-shell border-0 rounded-3xl overflow-visible">
          <CardHeader className="p-5 pb-3 border-b border-slate-200/70 dark:border-white/10 bg-white/40 dark:bg-slate-900/35 rounded-t-3xl">
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <FileCheck2 size={16} className="text-indigo-500" />
              Solicitud y Expediente de Crédito de Cliente
            </CardTitle>
            <CardDescription className="text-xs">
              Selecciona al cliente para autorrellenar su información registrada, completa los datos o requisitos faltantes, guarda y genera el documento físico para firma.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-5 space-y-5">
            {/* Paso 1: Buscador y selector unificado (1 solo campo conectado al Directorio) */}
            <div className="exec-glass-card rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-[11px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                  1. Buscar y Seleccionar Cliente ({customers.length} en directorio)
                </Label>
                {selectedCustomer && (
                  <Badge
                    variant="outline"
                    className={
                      selectedCustomer.is_authorized_credit
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-bold'
                    }
                  >
                    {selectedCustomer.is_authorized_credit
                      ? `Crédito actual: $${Number(selectedCustomer.credit_limit || 0).toFixed(2)} · ${selectedCustomer.credit_days || 30}d`
                      : 'Actualmente sin crédito autorizado'}
                  </Badge>
                )}
              </div>

              <div ref={pickerRef} className="relative z-30">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input
                  value={pickerSearch}
                  onFocus={() => setPickerOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setPickerOpen(false);
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  onChange={(e) => {
                    setPickerSearch(e.target.value);
                    setPickerOpen(true);
                  }}
                  placeholder="Escribe nombre, DUI/NIT, NRC o teléfono del cliente y selecciónalo..."
                  className="h-10 pl-9 pr-28 text-xs font-semibold rounded-xl bg-background"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {pickerSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setPickerSearch('');
                        setSelectedCustomerId('');
                        setPickerOpen(true);
                      }}
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Cambiar
                    </button>
                  )}
                  {pickerOpen && (
                    <button
                      type="button"
                      onClick={() => setPickerOpen(false)}
                      title="Cerrar lista (Esc)"
                      className="h-6 w-6 rounded-full flex items-center justify-center bg-muted/80 hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {pickerOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-muted/60 border-b border-border text-[10px] font-bold text-muted-foreground">
                      <span>{pickerMatches.length} cliente(s) encontrados</span>
                      <button
                        type="button"
                        onClick={() => setPickerOpen(false)}
                        className="inline-flex items-center gap-1 text-foreground hover:text-indigo-500 transition-colors"
                      >
                        Cerrar (Esc) <X size={11} />
                      </button>
                    </div>
                    <div className="max-h-60 overflow-y-auto divide-y divide-border/50 bg-popover">
                      {pickerMatches.length === 0 ? (
                        <div className="p-4 text-center text-xs text-muted-foreground">
                          {customers.length === 0
                            ? 'No hay clientes registrados aún en el Directorio.'
                            : `No se encontraron clientes con "${pickerSearch}".`}
                        </div>
                      ) : (
                        pickerMatches.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => populateFromCustomer(c, extendedMeta)}
                            className={`w-full text-left px-3.5 py-2.5 hover:bg-accent transition-colors flex items-center justify-between gap-2 ${
                              c.id === selectedCustomerId ? 'bg-indigo-500/10' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-foreground truncate">{c.name}</p>
                              <p className="text-[10.5px] text-muted-foreground truncate">
                                {[c.commercial_name, c.nit ? `DUI/NIT: ${c.nit}` : null, c.nrc ? `NRC: ${c.nrc}` : null, c.phone]
                                  .filter(Boolean)
                                  .join(' · ') || 'Sin datos fiscales adicionales'}
                              </p>
                            </div>
                            {c.is_authorized_credit ? (
                              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[9.5px] font-bold shrink-0">
                                ${Number(c.credit_limit || 0).toFixed(0)}
                              </Badge>
                            ) : (
                              <span className="text-[10px] text-muted-foreground shrink-0">Contado</span>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {!selectedCustomer ? (
              <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-border bg-muted/15 space-y-2">
                <CreditCard size={28} className="mx-auto text-muted-foreground/50" />
                <p className="text-xs font-bold text-foreground">Selecciona un cliente arriba para comenzar</p>
                <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                  Los campos que ya tenga registrados en Directorio se llenarán automáticamente y podrás completar aquí los que falten junto a sus requisitos y garantía.
                </p>
              </div>
            ) : (
              <form onSubmit={handleRequestSave} className="space-y-4">
                {/* Paso 2: Datos del solicitante (autorrellenados y editables para completar faltantes) */}
                <div className="exec-glass-card rounded-2xl p-4 space-y-3">
                  <Label className="text-[11px] font-black uppercase tracking-wider text-muted-foreground block">
                    2. Datos del Cliente (Autorrellenados — completa lo que falte)
                  </Label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">Nombre / Razón Social *</Label>
                      <Input
                        required
                        value={custForm.name}
                        onChange={(e) => setCustForm((p) => ({ ...p, name: e.target.value }))}
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">Nombre Comercial</Label>
                      <Input
                        value={custForm.commercial_name}
                        onChange={(e) => setCustForm((p) => ({ ...p, commercial_name: e.target.value }))}
                        placeholder="Opcional"
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">DUI / NIT</Label>
                      <Input
                        value={custForm.nit}
                        onChange={(e) => setCustForm((p) => ({ ...p, nit: e.target.value }))}
                        placeholder="Ej. 01234567-8"
                        className="h-8 text-xs font-mono bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">NRC (si aplica)</Label>
                      <Input
                        value={custForm.nrc}
                        onChange={(e) => setCustForm((p) => ({ ...p, nrc: e.target.value }))}
                        placeholder="Ej. 123456-7"
                        className="h-8 text-xs font-mono bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">Teléfono</Label>
                      <Input
                        value={custForm.phone}
                        onChange={(e) => setCustForm((p) => ({ ...p, phone: e.target.value }))}
                        placeholder="Ej. 7000-0000"
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">Correo Electrónico</Label>
                      <Input
                        type="email"
                        value={custForm.email}
                        onChange={(e) => setCustForm((p) => ({ ...p, email: e.target.value }))}
                        placeholder="cliente@correo.com"
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">Actividad / Giro</Label>
                      <Input
                        value={custForm.giro}
                        onChange={(e) => setCustForm((p) => ({ ...p, giro: e.target.value }))}
                        placeholder="Actividad económica o trabajo"
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">Dirección Completa</Label>
                      <Input
                        value={custForm.address}
                        onChange={(e) => setCustForm((p) => ({ ...p, address: e.target.value }))}
                        placeholder="Dirección domiciliar o comercial"
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                  </div>
                </div>

                {/* Paso 3: Condiciones de Crédito, Requisitos y Garantía */}
                <div className="exec-glass-card rounded-2xl p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                    <div>
                      <p className="text-xs font-black text-foreground flex items-center gap-1.5">
                        <ShieldCheck size={14} className="text-indigo-500" />
                        3. Condiciones, Requisitos y Garantía de Crédito
                      </p>
                      <p className="text-[10.5px] text-muted-foreground">
                        Autorizar o ampliar el límite exige PIN de supervisor.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-foreground">
                        {custForm.is_authorized_credit ? 'Crédito Autorizado' : 'Sin Crédito'}
                      </span>
                      <Switch
                        checked={custForm.is_authorized_credit}
                        onCheckedChange={(val) => setCustForm((p) => ({ ...p, is_authorized_credit: val }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">Límite de Crédito ($)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={custForm.credit_limit}
                        onChange={(e) => setCustForm((p) => ({ ...p, credit_limit: e.target.value }))}
                        className="h-9 text-sm font-mono font-black text-emerald-600 dark:text-emerald-400 bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">Plazo (Días)</Label>
                      <Input
                        type="number"
                        min="1"
                        max="365"
                        value={custForm.credit_days}
                        onChange={(e) => setCustForm((p) => ({ ...p, credit_days: e.target.value }))}
                        className="h-9 text-sm font-mono font-bold bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">Interés Mora (% mensual)</Label>
                      <Input
                        type="number"
                        step="0.1"
                        min="0"
                        value={dossier.lateFeeRatePct ?? 0}
                        onChange={(e) =>
                          setDossier((prev) => ({
                            ...prev,
                            lateFeeRatePct: parseFloat(e.target.value) || 0,
                          }))
                        }
                        className="h-9 text-sm font-mono bg-background"
                      />
                    </div>
                  </div>

                  {/* Checklist de requisitos físicos */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground">
                        Requisitos Físicos Entregados
                      </Label>
                      <Badge variant="outline" className="text-[10px] font-mono">
                        {completedReqsCount}/4 completos
                      </Badge>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {[
                        { key: 'reqDuiNit', label: 'Copia de DUI / NIT' },
                        { key: 'reqNrcIva', label: 'Tarjeta NRC / IVA (si aplica)' },
                        { key: 'reqAddressProof', label: 'Comprobante de domicilio' },
                        { key: 'reqFinancials', label: 'Constancia / Estados financieros' },
                      ].map((req) => (
                        <label
                          key={req.key}
                          className="flex items-center gap-2 px-3 py-2 rounded-xl bg-background/80 border border-border/70 cursor-pointer hover:border-indigo-400/50 transition-colors"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean((dossier as any)[req.key])}
                            onChange={(e) =>
                              setDossier((prev) => ({ ...prev, [req.key]: e.target.checked }))
                            }
                            className="rounded"
                          />
                          <span className="font-medium">{req.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Referencias comerciales */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                        Referencia Comercial 1
                      </Label>
                      <Input
                        value={dossier.commercialRef1 || ''}
                        onChange={(e) => setDossier((p) => ({ ...p, commercialRef1: e.target.value }))}
                        placeholder="Empresa / Nombre y Teléfono"
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                        Referencia Comercial 2
                      </Label>
                      <Input
                        value={dossier.commercialRef2 || ''}
                        onChange={(e) => setDossier((p) => ({ ...p, commercialRef2: e.target.value }))}
                        placeholder="Empresa / Nombre y Teléfono"
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                  </div>

                  {/* Garantía por incumplimiento de pago */}
                  <div className="space-y-2.5 rounded-2xl bg-indigo-500/[0.06] border border-indigo-500/25 p-3.5">
                    <Label className="text-[10.5px] font-black uppercase text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                      <ShieldCheck size={13} /> Garantía por Incumplimiento de Pago
                    </Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <Select
                        value={dossier.guaranteeType || 'NINGUNA'}
                        onValueChange={(val) =>
                          setDossier((prev) => ({ ...prev, guaranteeType: val as CreditGuaranteeType }))
                        }
                      >
                        <SelectTrigger className="h-9 text-xs font-semibold bg-background rounded-xl">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(GUARANTEE_TYPE_LABELS).map(([k, lbl]) => (
                            <SelectItem key={k} value={k} className="text-xs">
                              {lbl}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        value={dossier.guaranteeDetail || ''}
                        onChange={(e) => setDossier((p) => ({ ...p, guaranteeDetail: e.target.value }))}
                        placeholder="N.° pagaré, cheque, banco o detalle..."
                        className="h-9 text-xs bg-background rounded-xl"
                      />
                    </div>

                    {dossier.guaranteeType === 'FIADOR' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        <Input
                          value={dossier.guarantorName || ''}
                          onChange={(e) => setDossier((p) => ({ ...p, guarantorName: e.target.value }))}
                          placeholder="Nombre completo del fiador"
                          className="h-8 text-xs bg-background"
                        />
                        <Input
                          value={dossier.guarantorDui || ''}
                          onChange={(e) => setDossier((p) => ({ ...p, guarantorDui: e.target.value }))}
                          placeholder="DUI del fiador"
                          className="h-8 text-xs font-mono bg-background"
                        />
                        <Input
                          value={dossier.guarantorPhone || ''}
                          onChange={(e) => setDossier((p) => ({ ...p, guarantorPhone: e.target.value }))}
                          placeholder="Teléfono del fiador"
                          className="h-8 text-xs bg-background"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Botones de acción: Guardar e Imprimir */}
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handlePrintContract()}
                    className="h-10 px-4 rounded-full text-xs font-bold border-indigo-500/40 text-indigo-700 dark:text-indigo-300 gap-1.5"
                  >
                    <Printer size={14} /> Imprimir Solicitud y Contrato (Para Firma)
                  </Button>
                  <Button
                    type="submit"
                    disabled={saving}
                    className="h-10 px-5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5 shadow-sm"
                  >
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    Guardar Expediente de Crédito
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        {/* COLUMNA DERECHA (5/12): Cartera de Clientes con Crédito Autorizado */}
        <Card className="xl:col-span-5 exec-glass-shell border-0 rounded-3xl overflow-hidden">
          <CardHeader className="p-5 pb-3 border-b border-slate-200/70 dark:border-white/10 bg-white/40 dark:bg-slate-900/35 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-black">Clientes con Crédito Autorizado</CardTitle>
                <CardDescription className="text-xs">
                  Haz clic en un cliente para editar su expediente o reimprimir su contrato.
                </CardDescription>
              </div>
              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-mono text-xs">
                {authorizedCreditCustomers.length}
              </Badge>
            </div>
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={creditListSearch}
                onChange={(e) => setCreditListSearch(e.target.value)}
                placeholder="Filtrar clientes con crédito..."
                className="h-8 pl-8 text-xs rounded-full bg-background/85"
              />
            </div>
          </CardHeader>

          <CardContent className="p-4 space-y-2.5 max-h-[680px] overflow-y-auto">
            {authorizedCreditCustomers.length === 0 ? (
              <p className="py-12 text-center text-xs text-muted-foreground">
                Aún no hay clientes con línea de crédito autorizada.
              </p>
            ) : (
              authorizedCreditCustomers.map((c) => {
                const cDossier: CustomerCreditDossier = {
                  ...DEFAULT_CREDIT_DOSSIER,
                  ...(extendedMeta[c.id]?.credit_dossier || {}),
                };
                const reqs = [
                  cDossier.reqDuiNit,
                  cDossier.reqNrcIva,
                  cDossier.reqAddressProof,
                  cDossier.reqFinancials,
                ].filter(Boolean).length;
                const isSelected = c.id === selectedCustomerId;

                return (
                  <div
                    key={c.id}
                    onClick={() => populateFromCustomer(c, extendedMeta)}
                    className={`exec-glass-card rounded-2xl p-3.5 cursor-pointer transition-all hover:-translate-y-0.5 space-y-2 ${
                      isSelected ? 'ring-2 ring-indigo-500/60' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-black text-foreground truncate flex items-center gap-1.5">
                          <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                          {c.name}
                        </p>
                        <p className="text-[10.5px] text-muted-foreground truncate mt-0.5">
                          {c.nit || 'Sin DUI/NIT'} · {c.phone || 'Sin teléfono'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-mono font-black text-emerald-600 dark:text-emerald-400">
                          ${Number(c.credit_limit || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </p>
                        <p className="text-[10px] text-muted-foreground font-semibold">
                          {c.credit_days || 30} días
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/50">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[9.5px] font-bold">
                          {GUARANTEE_TYPE_LABELS[cDossier.guaranteeType] || 'Sin garantía'}
                        </Badge>
                        <Badge variant="outline" className="text-[9.5px] font-mono">
                          Req: {reqs}/4
                        </Badge>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handlePrintContract(c);
                        }}
                        className="h-7 px-2.5 rounded-full text-[10.5px] font-bold text-indigo-600 dark:text-indigo-300 gap-1"
                      >
                        <Printer size={11} /> Imprimir
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Modal PIN de Autorización de Crédito */}
      <Dialog open={pinModalOpen} onOpenChange={setPinModalOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-black flex items-center gap-2">
              <KeyRound size={16} className="text-indigo-500" /> Autorizar Línea de Crédito
            </DialogTitle>
            <DialogDescription className="text-xs">
              Ingresa un PIN de autorización (Gerencia / Encargado) para aprobar o ampliar el límite de crédito de{' '}
              <strong>{custForm.name || selectedCustomer?.name}</strong> a{' '}
              <strong>${(parseFloat(custForm.credit_limit) || 0).toFixed(2)}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs font-bold">PIN de Autorización</Label>
            <Input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleVerifyPinAndSave();
                }
              }}
              placeholder="••••"
              className="h-10 text-center text-lg tracking-[0.4em] font-mono"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPinModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={verifyingPin || !pinInput.trim()}
              onClick={() => void handleVerifyPinAndSave()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              {verifyingPin ? <Loader2 size={14} className="animate-spin" /> : 'Confirmar y Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
