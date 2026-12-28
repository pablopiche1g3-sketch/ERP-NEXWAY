'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileText,
  History,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Plus,
  ShieldAlert,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { supabase } from '@/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  evaluateCustomerCreditStatus,
  fetchCustomerCurrentDebt,
  type CustomerCreditCheckResult,
} from '@/lib/credit-authorization';
import { sanitizeVisibleEmail } from '@/lib/session-operator';

interface TopProductRow {
  sku: string;
  name: string;
  totalQty: number;
  totalAmount: number;
  lastPrice: number;
  lastDate: string;
}

interface CustomerQuickDrawerProps {
  customer?: any | null;
  customerId?: string | null;
  customerName?: string;
  branchId?: string | null;
  onAddToCart?: (item: { sku: string; name: string; price: number; quantity: number }) => void;
  buttonLabel?: string;
  compact?: boolean;
}

export function CustomerQuickDrawer({
  customer,
  customerId,
  customerName,
  branchId,
  onAddToCart,
  buttonLabel = 'Ficha Cliente',
  compact = false,
}: CustomerQuickDrawerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const [resolvedCust, setResolvedCust] = useState<any | null>(null);
  const [creditInfo, setCreditInfo] = useState<CustomerCreditCheckResult | null>(null);
  const [pendingSales, setPendingSales] = useState<any[]>([]);
  const [openQuotes, setOpenQuotes] = useState<any[]>([]);
  const [topProducts, setTopProducts] = useState<TopProductRow[]>([]);
  const [lastSaleDate, setLastSaleDate] = useState<string | null>(null);
  const [totalLifetime, setTotalLifetime] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [brokenPromises, setBrokenPromises] = useState(0);

  const effectiveId = customer?.id || customerId || null;
  const effectiveName = String(customer?.name || customerName || '').trim();

  const loadCustomer360 = useCallback(async () => {
    if (!effectiveId && !effectiveName) return;
    setLoading(true);
    try {
      // 1. Resolver ficha completa del cliente
      let custObj = customer || null;
      if (!custObj && effectiveId) {
        const { data } = await supabase.from('customers').select('*').eq('id', effectiveId).maybeSingle();
        if (data) custObj = data;
      } else if (!custObj && effectiveName) {
        const { data } = await supabase
          .from('customers')
          .select('*')
          .ilike('name', effectiveName)
          .limit(1)
          .maybeSingle();
        if (data) custObj = data;
      }
      setResolvedCust(custObj);

      const targetId = custObj?.id || effectiveId;
      const targetName = String(custObj?.name || effectiveName || '').trim();

      // 2. Consultar en paralelo ventas, cotizaciones, deuda CXC y promesas de pago (sin interpolar comas en .or())
      let salesQuery = supabase
        .from('sales')
        .select('id, correlative, total, status, payment_method, created_at, branch_id')
        .order('created_at', { ascending: false })
        .limit(200);
      if (branchId) {
        salesQuery = salesQuery.eq('branch_id', branchId);
      }
      if (targetId) {
        salesQuery = salesQuery.eq('customer_id', targetId);
      } else if (targetName) {
        salesQuery = salesQuery.ilike('customer_name', `%${targetName}%`);
      }

      let quotesQuery = supabase
        .from('quotations')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(40);
      if (targetId) {
        quotesQuery = quotesQuery.eq('customer_id', targetId);
      } else if (targetName) {
        quotesQuery = quotesQuery.ilike('customer_name', `%${targetName}%`);
      }

      const [salesResInit, quotesResInit, debtRes, followRes] = await Promise.all([
        salesQuery.then((r) => r.data || [], () => []),
        quotesQuery.then((r) => r.data || [], () => []),
        targetName || targetId
          ? fetchCustomerCurrentDebt(targetId, targetName).catch(() => ({
              outstandingDebt: 0,
              pendingInvoicesCount: 0,
            }))
          : Promise.resolve({ outstandingDebt: 0, pendingInvoicesCount: 0 }),
        supabase
          .from('system_config')
          .select('value')
          .eq('key', 'cxc_collection_followups')
          .maybeSingle()
          .then((r) => r.data?.value, () => null),
      ]);

      let salesRes = salesResInit;
      if (salesRes.length === 0 && targetId && targetName) {
        let fbSales = supabase
          .from('sales')
          .select('id, correlative, total, status, payment_method, created_at, branch_id')
          .ilike('customer_name', targetName)
          .order('created_at', { ascending: false })
          .limit(200);
        if (branchId) fbSales = fbSales.eq('branch_id', branchId);
        salesRes = await fbSales.then((r) => r.data || [], () => []);
      }

      let quotesRes = quotesResInit;
      if (quotesRes.length === 0 && targetId && targetName) {
        quotesRes = await supabase
          .from('quotations')
          .select('*')
          .ilike('customer_name', targetName)
          .order('created_at', { ascending: false })
          .limit(40)
          .then((r) => r.data || [], () => []);
      }

      // Filtrar ventas activas (excluir anuladas, canceladas y pre-facturas sin cobrar)
      const validSales = (salesRes || []).filter((s: any) => {
        const st = String(s.status || '').toUpperCase();
        return st !== 'CANCELADA' && !st.includes('ANUL') && st !== 'PENDIENTE_COBRO';
      });
      setOrderCount(validSales.length);
      setLastSaleDate(validSales[0]?.created_at || null);
      setTotalLifetime(validSales.reduce((acc: number, s: any) => acc + Number(s.total || 0), 0));

      const openCredit = validSales.filter((s: any) => {
        const pm = String(s.payment_method || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return String(s.status || '').toUpperCase() === 'PENDIENTE' && (pm.includes('cred') || pm === 'mixto');
      });
      setPendingSales(openCredit);

      // Cotizaciones abiertas
      const activeQuotes = (quotesRes || []).filter((q: any) => {
        const est = String(q.estado_comercial || q.status || '').toUpperCase();
        return est !== 'FACTURADA' && est !== 'PERDIDA' && est !== 'CANCELADA';
      });
      setOpenQuotes(activeQuotes);

      // Estado de crédito con el helper oficial
      if (custObj) {
        const evalRes = evaluateCustomerCreditStatus({
          customer: custObj,
          outstandingDebt: Number(debtRes?.outstandingDebt || 0),
          pendingInvoicesCount: Number(debtRes?.pendingInvoicesCount || 0),
          saleAmount: 0,
        });
        setCreditInfo(evalRes);
      } else {
        setCreditInfo(null);
      }

      // Promesas de pago incumplidas
      const fList: any[] = Array.isArray(followRes)
        ? followRes
        : followRes && typeof followRes === 'object'
        ? Object.values(followRes)
        : [];
      const nowMs = Date.now();
      const broken = fList.filter((f: any) => {
        const match =
          (targetId && String(f?.customerId || '') === targetId) ||
          (targetName && String(f?.customerName || '').toLowerCase() === targetName.toLowerCase());
        return match && f?.promiseDate && new Date(f.promiseDate).getTime() < nowMs && openCredit.length > 0;
      });
      setBrokenPromises(broken.length);

      // 3. Calcular Top 5 productos más comprados
      if (validSales.length > 0) {
        const saleIds = validSales.slice(0, 25).map((s: any) => s.id);
        const saleDateMap = new Map<string, string>();
        validSales.forEach((s: any) => saleDateMap.set(s.id, s.created_at));

        const { data: items } = await supabase
          .from('sales_items')
          .select('sale_id, sku, quantity, price')
          .in('sale_id', saleIds);

        const rawItems = items || [];
        const skus = Array.from(new Set(rawItems.map((i: any) => String(i.sku || '').trim()).filter(Boolean)));
        const nameMap = new Map<string, string>();
        if (skus.length > 0) {
          const { data: invRows } = await supabase.from('inventory').select('sku, name').in('sku', skus);
          (invRows || []).forEach((r: any) => {
            if (r?.sku && r?.name) nameMap.set(String(r.sku).toUpperCase(), String(r.name));
          });
        }

        const agg = new Map<string, TopProductRow>();
        rawItems.forEach((it: any) => {
          const sku = String(it.sku || '').trim();
          if (!sku) return;
          const k = sku.toUpperCase();
          const qty = Number(it.quantity || 0);
          const price = Number(it.price || 0);
          const dt = saleDateMap.get(it.sale_id) || '';
          const prev = agg.get(k);
          if (!prev) {
            agg.set(k, {
              sku,
              name: nameMap.get(k) || sku,
              totalQty: qty,
              totalAmount: qty * price,
              lastPrice: price,
              lastDate: dt,
            });
          } else {
            prev.totalQty += qty;
            prev.totalAmount += qty * price;
            if (dt && (!prev.lastDate || new Date(dt) > new Date(prev.lastDate))) {
              prev.lastDate = dt;
              if (price > 0) prev.lastPrice = price;
            }
          }
        });

        setTopProducts(
          Array.from(agg.values())
            .sort((a, b) => b.totalQty - a.totalQty)
            .slice(0, 5)
        );
      } else {
        setTopProducts([]);
      }
    } finally {
      setLoading(false);
    }
  }, [customer, effectiveId, effectiveName]);

  useEffect(() => {
    if (open) {
      void loadCustomer360();
    }
  }, [open, loadCustomer360]);

  const displayName = resolvedCust?.name || effectiveName || 'Sin cliente seleccionado';
  const phone = String(resolvedCust?.phone || resolvedCust?.contact_phone || '').trim();
  const phoneDigits = phone.replace(/\D/g, '');
  const waPhone = phoneDigits.length === 8 ? `503${phoneDigits}` : phoneDigits;
  const email = sanitizeVisibleEmail(resolvedCust?.email);
  const fullAddress = [resolvedCust?.address, resolvedCust?.municipality || resolvedCust?.municipio, resolvedCust?.department || resolvedCust?.departamento]
    .filter(Boolean)
    .join(', ');

  // Chips "Qué atender"
  const attentionChips: Array<{ label: string; tone: 'rose' | 'amber' | 'sky' }> = [];
  if (resolvedCust) {
    if (!resolvedCust.nit) attentionChips.push({ label: 'Falta NIT', tone: 'amber' });
    if (!resolvedCust.nrc) attentionChips.push({ label: 'Sin NRC (solo CF)', tone: 'sky' });
    if (!email) attentionChips.push({ label: 'Falta correo DTE', tone: 'amber' });
  }
  if (creditInfo?.isExceeded) attentionChips.push({ label: 'Límite de crédito excedido', tone: 'rose' });
  if (brokenPromises > 0) attentionChips.push({ label: `${brokenPromises} promesa(s) de pago vencida(s)`, tone: 'rose' });
  if (openQuotes.length > 0) attentionChips.push({ label: `${openQuotes.length} cotización(es) abierta(s)`, tone: 'sky' });

  const hasCustomer = Boolean(effectiveId || effectiveName);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!hasCustomer}
        onClick={() => setOpen(true)}
        className={`${compact ? 'h-8 px-2.5 text-[11px]' : 'h-9 px-3 text-xs'} rounded-xl font-bold border-indigo-500/40 text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 gap-1.5 shrink-0`}
        title="Ver Ficha 360° lateral del cliente (ubicación, crédito, pendientes y producto más vendido)"
      >
        <User size={13} />
        <span className="hidden sm:inline">{buttonLabel}</span>
      </Button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label={`Ficha 360 de ${displayName}`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px] animate-in fade-in duration-150"
            onClick={() => setOpen(false)}
          />
          <aside className="relative z-10 h-full w-[92vw] sm:max-w-[440px] flex flex-col exec-surface-dialog border-r rounded-r-3xl shadow-2xl animate-in slide-in-from-left duration-200">
            <div className="p-4 border-b border-slate-200/70 dark:border-white/10 bg-white/45 dark:bg-slate-900/35 text-left flex items-start justify-between gap-2 rounded-tr-3xl">
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-black text-foreground truncate">
                  {displayName}
                </h2>
                <p className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                  <span className="font-mono">NIT: {resolvedCust?.nit || '—'}</span>
                  <span>·</span>
                  <span className="font-mono">NRC: {resolvedCust?.nrc || '—'}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {creditInfo && (
                  <Badge
                    className={`text-[10px] font-black shrink-0 ${
                      creditInfo.statusLevel === 'ok'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
                        : creditInfo.statusLevel === 'warning'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    {creditInfo.statusLevel === 'ok' ? 'Al día' : creditInfo.isExceeded ? 'Excedido' : 'Revisar'}
                  </Badge>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  aria-label="Cerrar ficha"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {loading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <Loader2 size={20} className="animate-spin text-indigo-500" />
                <span>Cargando ficha 360°...</span>
              </div>
            ) : (
              <>
                {/* 1. Qué atender (Alertas en 1 vistazo) */}
                {attentionChips.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <AlertTriangle size={11} className="text-amber-500" /> Qué atender
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {attentionChips.map((ch, idx) => (
                        <Badge
                          key={idx}
                          variant="outline"
                          className={`text-[10px] font-bold ${
                            ch.tone === 'rose'
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                              : ch.tone === 'amber'
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                              : 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          {ch.label}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. Ubicación, Contacto y Acceso Directo al Mapa CRM */}
                <div className="p-3 rounded-2xl border border-border bg-muted/20 space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <MapPin size={12} className="text-indigo-500" /> Ubicación y Contacto
                  </div>
                  <p className="text-xs font-semibold text-foreground">
                    {fullAddress || 'Sin dirección registrada todavía.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><Phone size={11} /> {phone || '—'}</span>
                    <span>·</span>
                    <span className="truncate">{email || 'Sin correo DTE'}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!waPhone}
                      onClick={() => window.open(`https://wa.me/${waPhone}`, '_blank', 'noopener,noreferrer')}
                      className="h-7 text-[10.5px] font-bold gap-1 rounded-lg border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                    >
                      <MessageCircle size={11} /> WhatsApp
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!fullAddress}
                      onClick={() =>
                        window.open(
                          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`,
                          '_blank',
                          'noopener,noreferrer'
                        )
                      }
                      className="h-7 text-[10.5px] font-bold gap-1 rounded-lg"
                    >
                      <ExternalLink size={11} /> Maps
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setOpen(false);
                        router.push('/crm?tab=mapa');
                      }}
                      className="h-7 text-[10.5px] font-bold gap-1 rounded-lg border-indigo-500/40 text-indigo-700 dark:text-indigo-300"
                    >
                      <MapPin size={11} /> Mapa CRM
                    </Button>
                  </div>
                </div>

                {/* 3. Resumen de Crédito y Compras */}
                <div className="p-3 rounded-2xl border border-border bg-muted/20 space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <CreditCard size={12} className="text-emerald-500" /> Crédito y Volumen
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2 rounded-xl bg-background border border-border/70">
                      <span className="text-[9.5px] text-muted-foreground block">Límite</span>
                      <span className="font-mono font-black text-xs text-foreground">
                        ${Number(resolvedCust?.credit_limit || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-background border border-border/70">
                      <span className="text-[9.5px] text-muted-foreground block">Deuda Actual</span>
                      <span className="font-mono font-black text-xs text-rose-600 dark:text-rose-400">
                        ${Number(creditInfo?.outstandingDebt || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-background border border-border/70">
                      <span className="text-[9.5px] text-muted-foreground block">Disponible</span>
                      <span className="font-mono font-black text-xs text-emerald-600 dark:text-emerald-400">
                        ${Number(creditInfo?.availableCredit || 0).toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                    <span>Total histórico: <strong className="font-mono text-foreground">${totalLifetime.toFixed(2)}</strong> ({orderCount} compras)</span>
                    <span>Plazo: <strong className="text-foreground">{resolvedCust?.credit_days || 0}d</strong></span>
                  </div>
                  {lastSaleDate && (
                    <div className="text-[10.5px] text-muted-foreground flex items-center gap-1">
                      <History size={10} /> Última compra: {new Date(lastSaleDate).toLocaleDateString('es-SV')}
                    </div>
                  )}
                </div>

                {/* 4. Producto que más lleva (Top 5) */}
                <div className="space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <TrendingUp size={12} className="text-indigo-500" /> Productos que más lleva
                  </div>
                  {topProducts.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground p-3 rounded-xl border border-dashed border-border text-center">
                      Aún no registra compras detalladas.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {topProducts.map((p, idx) => (
                        <div
                          key={p.sku}
                          className="p-2.5 rounded-xl border border-border bg-background flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-foreground truncate">
                              {idx + 1}. {p.name}
                            </div>
                            <div className="text-[10px] font-mono text-muted-foreground">
                              {p.sku} · <strong>{p.totalQty} u.</strong> llevadas · ${p.lastPrice.toFixed(2)}
                            </div>
                          </div>
                          {onAddToCart && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                onAddToCart({
                                  sku: p.sku,
                                  name: p.name,
                                  price: p.lastPrice,
                                  quantity: 1,
                                })
                              }
                              className="h-7 px-2 rounded-lg text-[10.5px] font-bold gap-0.5 shrink-0"
                            >
                              <Plus size={11} /> Agregar
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5. Pendientes (Facturas al crédito + Cotizaciones abiertas) */}
                <div className="space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <FileText size={12} className="text-amber-500" /> Pendientes ({pendingSales.length} fact. · {openQuotes.length} cot.)
                  </div>
                  {pendingSales.length === 0 && openQuotes.length === 0 ? (
                    <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold flex items-center gap-1.5">
                      <CheckCircle2 size={14} /> Sin facturas ni cotizaciones pendientes.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {pendingSales.slice(0, 5).map((s: any) => (
                        <div key={s.id} className="p-2 rounded-xl border border-rose-500/25 bg-rose-500/5 flex items-center justify-between text-[11px]">
                          <div>
                            <span className="font-mono font-bold text-rose-700 dark:text-rose-300">{s.correlative || 'CXC'}</span>
                            <span className="text-muted-foreground ml-1.5">{String(s.created_at || '').slice(0, 10)}</span>
                          </div>
                          <span className="font-mono font-black text-rose-600">${Number(s.total || 0).toFixed(2)}</span>
                        </div>
                      ))}
                      {openQuotes.slice(0, 5).map((q: any) => (
                        <div key={q.id} className="p-2 rounded-xl border border-indigo-500/25 bg-indigo-500/5 flex items-center justify-between text-[11px]">
                          <div>
                            <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                              {q.quote_number || `PRE-${String(q.id).slice(0, 6).toUpperCase()}`}
                            </span>
                            <span className="text-muted-foreground ml-1.5">
                              {String(q.estado_comercial || q.status || 'ABIERTA')}
                            </span>
                          </div>
                          <span className="font-mono font-black text-indigo-600">${Number(q.total || 0).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {!resolvedCust && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <ShieldAlert size={13} className="shrink-0" />
                    Cliente aún no está en el Directorio (solo coincidencia de texto).
                  </div>
                )}
              </>
            )}
          </div>
          </aside>
        </div>
      )}
    </>
  );
}
