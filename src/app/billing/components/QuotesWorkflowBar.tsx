'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  CopyPlus,
  KeyRound,
  Mail,
  MessageCircle,
  Send,
  ShoppingCart,
  Tag,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  LOSS_REASON_LABELS,
  callQuoteActionApi,
  openQuoteWhatsapp,
  type CommercialPromotion,
  type CommercialSettings,
  type QuoteLossReason,
} from '@/lib/quotes-crm-unified';
import { sendDocumentEmailClient } from '@/lib/mail/client-mail';
import { sanitizeVisibleEmail } from '@/lib/session-operator';

export type QuickQuoteFilter = 'listas_caja' | 'seguimiento' | 'historial';

interface QuotesWorkflowBarProps {
  mode?: 'promos' | 'filters' | 'all';
  quotations: any[];
  customers: any[];
  currentUserId: string;
  currentUserEmail: string;
  promotions: CommercialPromotion[];
  settings: CommercialSettings;
  activeFilter: QuickQuoteFilter;
  onFilterChange: (f: QuickQuoteFilter) => void;
  selectedPromoId: string | null;
  isFactoryQuote: boolean;
  onSelectPromo: (promo: CommercialPromotion | null, factoryMode: boolean) => void;
  onRefreshQuotes: () => Promise<void> | void;
  onCreateNewVersion: (quote: any) => void;
  externalSendTarget?: any | null;
  externalLostTarget?: any | null;
  onClearExternalSend?: () => void;
  onClearExternalLost?: () => void;
  toast: (opts: any) => void;
}

export function QuotesWorkflowBar({
  mode = 'all',
  quotations,
  customers,
  currentUserId,
  currentUserEmail,
  promotions,
  settings,
  activeFilter,
  onFilterChange,
  selectedPromoId,
  isFactoryQuote,
  onSelectPromo,
  onRefreshQuotes,
  onCreateNewVersion,
  externalSendTarget,
  externalLostTarget,
  onClearExternalSend,
  onClearExternalLost,
  toast,
}: QuotesWorkflowBarProps) {
  const [lostTarget, setLostTarget] = useState<any | null>(null);
  const [lostReason, setLostReason] = useState<QuoteLossReason>('PRECIO');
  const [lostNote, setLostNote] = useState('');
  const [savingLost, setSavingLost] = useState(false);

  const [sendTarget, setSendTarget] = useState<any | null>(null);
  const [followupDays, setFollowupDays] = useState<number>(Math.max(1, Math.round((settings.default_followup_hours || 48) / 24)));
  const [sellerPin, setSellerPin] = useState('');
  const [sending, setSending] = useState(false);

  const activeSendTarget = externalSendTarget || sendTarget;
  const activeLostTarget = externalLostTarget || lostTarget;
  const closeSendModal = () => {
    setSendTarget(null);
    onClearExternalSend?.();
  };
  const closeLostModal = () => {
    setLostTarget(null);
    onClearExternalLost?.();
  };

  const todayEndMs = useMemo(() => {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d.getTime();
  }, []);

  const counts = useMemo(() => {
    let recordarHoy = 0;
    let seguimiento = 0;
    let listasCaja = 0;
    let historial = 0;

    (quotations || []).forEach((q: any) => {
      const estado = String(q.estado_comercial || (q.status === 'PENDIENTE' ? 'LISTA_PARA_CAJA' : q.status || 'BORRADOR')).toUpperCase();
      if (estado === 'FACTURADA' || estado === 'PERDIDA' || estado === 'VENCIDA') {
        historial++;
        return;
      }
      if (estado === 'LISTA_PARA_CAJA' || estado === 'PENDIENTE') {
        listasCaja++;
        return;
      }
      seguimiento++;
      if (
        (estado === 'ENVIADA' || estado === 'NEGOCIACION') &&
        q.proxima_accion_fecha &&
        new Date(q.proxima_accion_fecha).getTime() <= todayEndMs
      ) {
        recordarHoy++;
      }
    });

    return { recordarHoy, seguimiento, listasCaja, historial };
  }, [quotations, todayEndMs]);

  const reminderList = useMemo(() => {
    return (quotations || []).filter((q: any) => {
      const estado = String(q.estado_comercial || '').toUpperCase();
      return (
        (estado === 'ENVIADA' || estado === 'NEGOCIACION') &&
        q.proxima_accion_fecha &&
        new Date(q.proxima_accion_fecha).getTime() <= todayEndMs
      );
    });
  }, [quotations, todayEndMs]);

  const activePromos = useMemo(() => {
    const now = Date.now();
    return (promotions || []).filter((p) => {
      if (!p.activa) return false;
      if (!p.fecha_fin) return true;
      const raw = String(p.fecha_fin).trim();
      const endTs = raw.length <= 10 ? new Date(`${raw}T23:59:59-06:00`).getTime() : new Date(raw).getTime();
      return Number.isNaN(endTs) ? true : endTs >= now;
    });
  }, [promotions]);

  const findCustomerForQuote = (q: any) =>
    (customers || []).find(
      (c: any) =>
        (q.customer_id && c.id === q.customer_id) ||
        String(c.name || '').trim().toLowerCase() === String(q.customer_name || '').trim().toLowerCase()
    );

  const handleDispatchQuote = async (channel: 'WHATSAPP' | 'EMAIL', isReminder = false) => {
    if (!activeSendTarget) return;
    setSending(true);
    try {
      const cust = findCustomerForQuote(activeSendTarget);
      const quoteNum = activeSendTarget.quote_number || `COT-${String(activeSendTarget.id).slice(0, 6).toUpperCase()}`;
      const nextFollowupIso = new Date(Date.now() + followupDays * 86400000).toISOString();

      const email = channel === 'EMAIL' ? sanitizeVisibleEmail(cust?.email) : null;
      if (channel === 'EMAIL' && !email) {
        toast({
          variant: 'destructive',
          title: 'Cliente sin correo',
          description: 'Agrega el correo del cliente en Directorio para enviarla por email.',
        });
        setSending(false);
        return;
      }

      // Validar PIN y registrar seguimiento en servidor ANTES de despachar correo o WhatsApp
      await callQuoteActionApi({
        action: 'SEND',
        quoteId: activeSendTarget.id,
        channel,
        isReminder,
        proxima_accion_fecha: nextFollowupIso,
        sellerPin: sellerPin.trim() || undefined,
      });

      if (channel === 'WHATSAPP') {
        openQuoteWhatsapp({
          phone: cust?.phone || cust?.contact_phone || '',
          customerName: activeSendTarget.customer_name || 'Cliente',
          quoteNumber: quoteNum,
          total: Number(activeSendTarget.total || 0),
          validityDate: activeSendTarget.fecha_vigencia,
          itemsSummary: (activeSendTarget.items || [])
            .slice(0, 3)
            .map((i: any) => `${i.quantity}x ${i.name || i.sku}`)
            .join(', '),
          isReminder,
        });
      } else if (email) {
        await sendDocumentEmailClient({
          to: email,
          docCategory: 'COTIZACION',
          docType: 'COTIZACION',
          docTypeLabel: `Cotización ${quoteNum}`,
          correlative: quoteNum,
          customerName: activeSendTarget.customer_name || 'Cliente',
          total: Number(activeSendTarget.total || 0),
          items: (activeSendTarget.items || []).map((i: any) => ({
            sku: i.sku || 'ITEM',
            name: i.name || i.sku || 'Producto',
            quantity: Number(i.quantity || 1),
            price: Number(i.price || 0),
          })),
        });
      }

      toast({
        title: channel === 'WHATSAPP' ? 'WhatsApp abierto y seguimiento programado ✓' : 'Cotización enviada por correo ✓',
        description: `Recordatorio automático agendado para +${followupDays} día(s).`,
      });
      closeSendModal();
      setSellerPin('');
      await onRefreshQuotes();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error enviando cotización', description: err?.message });
    } finally {
      setSending(false);
    }
  };

  const handleConfirmLost = async () => {
    if (!activeLostTarget) return;
    setSavingLost(true);
    try {
      await callQuoteActionApi({
        action: 'MARK_LOST',
        quoteId: activeLostTarget.id,
        motivo_perdida: lostReason,
        motivo_perdida_nota: lostNote.trim() || undefined,
      });
      toast({ title: 'Cotización marcada como Perdida', description: `Motivo: ${LOSS_REASON_LABELS[lostReason]}` });
      closeLostModal();
      setLostNote('');
      await onRefreshQuotes();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al marcar pérdida', description: err?.message });
    } finally {
      setSavingLost(false);
    }
  };

  const showFilters = mode === 'filters' || mode === 'all';
  const showPromos = mode === 'promos' || mode === 'all';

  return (
    <div className="space-y-3">
      {/* Barra de 3 vistas claras en Gestión de Cotizaciones */}
      {showFilters && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-2xl exec-glass-card">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onFilterChange('listas_caja')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeFilter === 'listas_caja'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white/60 dark:bg-white/[0.06] text-foreground hover:bg-white dark:hover:bg-white/12'
              }`}
            >
              <ShoppingCart size={12} /> Listas para Caja ({counts.listasCaja})
            </button>
            <button
              type="button"
              onClick={() => onFilterChange('seguimiento')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeFilter === 'seguimiento'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white/60 dark:bg-white/[0.06] text-foreground hover:bg-white dark:hover:bg-white/12'
              }`}
            >
              <Clock size={12} /> En Seguimiento ({counts.seguimiento})
              {counts.recordarHoy > 0 && (
                <Badge className="bg-rose-600 text-white text-[10px] px-1.5 py-0 h-4 gap-0.5">
                  <Bell size={9} /> {counts.recordarHoy} hoy
                </Badge>
              )}
            </button>
            <button
              type="button"
              onClick={() => onFilterChange('historial')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                activeFilter === 'historial'
                  ? 'bg-slate-700 text-white shadow-sm'
                  : 'bg-white/60 dark:bg-white/[0.06] text-foreground hover:bg-white dark:hover:bg-white/12'
              }`}
            >
              Historial ({counts.historial})
            </button>
          </div>

          <div className="text-[11px] text-muted-foreground flex items-center gap-2 px-1">
            <span>Vigencia: <strong>{settings.default_quote_validity_days}d</strong></span>
            <span>·</span>
            <span>Piso margen: <strong>{settings.min_margin_pct}%</strong></span>
          </div>
        </div>
      )}

      {/* Franja compacta de Promociones Vigentes + Descuento de Fábrica (solo en Nueva Cotización) */}
      {showPromos && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] font-black uppercase text-muted-foreground flex items-center gap-1 mr-1">
              <Tag size={12} className="text-indigo-500" /> Promos:
            </span>
            <button
              type="button"
              onClick={() => onSelectPromo(null, !isFactoryQuote)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                isFactoryQuote
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-card text-foreground border-border hover:border-indigo-400'
              }`}
            >
              Fábrica (-{settings.factory_discount_pct || 12}%)
            </button>
            {activePromos.map((p) => {
              const active = selectedPromoId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPromo(active ? null : p, false)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-card text-foreground border-border hover:border-emerald-400'
                  }`}
                >
                  {p.nombre} (-{p.descuento_max_pct}%)
                  {p.fecha_fin ? ` · hasta ${String(p.fecha_fin).slice(5, 10)}` : ''}
                </button>
              );
            })}
          </div>
          <div className="text-[10.5px] text-muted-foreground flex items-center gap-1.5">
            <span>Vigencia: <strong>{settings.default_quote_validity_days}d</strong></span>
            <span>·</span>
            <span>Margen mín.: <strong>{settings.min_margin_pct}%</strong></span>
          </div>
        </div>
      )}

      {/* Recordatorios urgentes de hoy (solo visible en En Seguimiento cuando hay vencidos) */}
      {showFilters && activeFilter === 'seguimiento' && reminderList.length > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
          <div className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <Bell size={14} /> Recordatorios pendientes para hoy ({reminderList.length})
          </div>
          <div className="space-y-1.5">
            {reminderList.map((q: any) => (
              <div key={q.id} className="p-2.5 rounded-xl bg-card border border-border flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-black">{q.quote_number || String(q.id).slice(0, 6)}</span>
                  <span className="mx-1.5 text-muted-foreground">·</span>
                  <span className="font-bold">{q.customer_name}</span>
                  <span className="mx-1.5 font-mono font-black text-indigo-600">${Number(q.total || 0).toFixed(2)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button size="sm" className="h-7 px-2.5 text-[10.5px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1" onClick={() => setSendTarget(q)}>
                    <MessageCircle size={11} /> Recordar en 1 clic
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-[10.5px] font-bold gap-1" onClick={() => onCreateNewVersion(q)}>
                    <CopyPlus size={11} /> v{(q.version_num || 1) + 1}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-[10.5px] font-bold gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                    onClick={async () => {
                      try {
                        await callQuoteActionApi({ action: 'READY_FOR_POS', quoteId: q.id });
                        toast({ title: 'Pasada a Caja POS ✓' });
                        await onRefreshQuotes();
                      } catch (err: any) {
                        toast({ variant: 'destructive', title: 'Error al pasar a caja', description: err?.message || 'No se pudo actualizar la cotización.' });
                      }
                    }}
                  >
                    <ShoppingCart size={11} /> Pasar a Caja
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-[10.5px] text-rose-600 gap-1" onClick={() => setLostTarget(q)}>
                    <XCircle size={11} /> Perdida
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modales de envío y pérdida (solo montados en vista filters/all para evitar duplicados) */}
      {showFilters && (
        <>
          <Dialog open={Boolean(activeSendTarget)} onOpenChange={(o) => !o && closeSendModal()}>
            <DialogContent className="max-w-md rounded-2xl">
              <DialogHeader>
                <DialogTitle className="text-base font-black flex items-center gap-2">
                  <Send size={15} className="text-emerald-500" /> Enviar / Recordar Cotización
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {activeSendTarget?.customer_name} · ${Number(activeSendTarget?.total || 0).toFixed(2)} — al enviar se programa automáticamente tu próximo seguimiento.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Próximo recordatorio en:</Label>
                  <div className="flex gap-1.5">
                    {[
                      { d: 1, label: '+1 día' },
                      { d: 3, label: '+3 días' },
                      { d: 7, label: '+1 semana' },
                    ].map((opt) => (
                      <Button
                        key={opt.d}
                        type="button"
                        size="sm"
                        variant={followupDays === opt.d ? 'default' : 'outline'}
                        onClick={() => setFollowupDays(opt.d)}
                        className="h-8 text-xs font-bold flex-1"
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold flex items-center gap-1">
                    <KeyRound size={11} /> PIN de vendedor (opcional en PC compartida)
                  </Label>
                  <Input
                    type="password"
                    inputMode="numeric"
                    value={sellerPin}
                    onChange={(e) => setSellerPin(e.target.value)}
                    placeholder="Ingresa tu PIN corto para registrar autoría..."
                    className="h-9 text-xs font-mono"
                  />
                </div>
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" size="sm" disabled={sending} onClick={() => handleDispatchQuote('EMAIL', activeFilter === 'seguimiento')} className="gap-1">
                  <Mail size={13} /> Enviar por Correo
                </Button>
                <Button size="sm" disabled={sending} onClick={() => handleDispatchQuote('WHATSAPP', activeFilter === 'seguimiento')} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1">
                  <MessageCircle size={13} /> Enviar por WhatsApp
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={Boolean(activeLostTarget)} onOpenChange={(o) => !o && closeLostModal()}>
            <DialogContent className="max-w-md rounded-2xl">
              <DialogHeader>
                <DialogTitle className="text-base font-black flex items-center gap-2">
                  <AlertTriangle size={16} className="text-rose-500" /> Marcar Cotización Perdida
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Selecciona el motivo en 1 toque para ayudar a Compras y Precios en el CRM.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(LOSS_REASON_LABELS) as QuoteLossReason[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLostReason(code)}
                      className={`px-3 py-2 rounded-xl border text-left text-xs font-bold transition-all ${
                        lostReason === code
                          ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'border-border bg-card hover:bg-muted/40'
                      }`}
                    >
                      {LOSS_REASON_LABELS[code]}
                    </button>
                  ))}
                </div>
                <Input
                  value={lostNote}
                  onChange={(e) => setLostNote(e.target.value)}
                  placeholder="Nota breve opcional (ej. competencia ofreció $X menos)..."
                  className="h-9 text-xs rounded-xl"
                />
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={closeLostModal}>Cancelar</Button>
                <Button size="sm" disabled={savingLost} onClick={handleConfirmLost} className="bg-rose-600 hover:bg-rose-700 text-white font-bold gap-1">
                  <CheckCircle2 size={13} /> Confirmar Pérdida
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
