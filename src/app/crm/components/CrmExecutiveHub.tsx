'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Clock,
  DollarSign,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  MessageCircle,
  Percent,
  Plus,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { fetchSystemAppUsers, type SystemUserOption } from '@/lib/session-operator';
import {
  LOSS_REASON_LABELS,
  callQuoteActionApi,
  exportFlatTableToCsv,
  exportFlatTableToExcel,
  fetchExecutiveCrmData,
  saveCommercialPromotionApi,
  saveCommercialSettingsApi,
  type CommercialPromotion,
  type CommercialSettings,
  type PromoType,
  type QuoteLossReason,
} from '@/lib/quotes-crm-unified';

export function CrmExecutiveHub() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [data, setData] = useState<any | null>(null);
  const [sellers, setSellers] = useState<SystemUserOption[]>([]);

  // Modal Reasignar Vendedor
  const [reassignQuote, setReassignQuote] = useState<any | null>(null);
  const [reassignSellerId, setReassignSellerId] = useState('');
  const [reassignNote, setReassignNote] = useState('');
  const [savingReassign, setSavingReassign] = useState(false);

  // Modal Reactivar Cliente (muestra primero stock + mora antes de abrir WhatsApp/Correo)
  const [reactivateTarget, setReactivateTarget] = useState<any | null>(null);

  // Modal Línea de Tiempo 360°
  const [timelineCustomer, setTimelineCustomer] = useState<any | null>(null);

  // Modal Promociones y Ajustes Comerciales
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<CommercialSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [promoName, setPromoName] = useState('');
  const [promoType, setPromoType] = useState<PromoType>('COMBO');
  const [promoMaxPct, setPromoMaxPct] = useState('10');
  const [promoEndDate, setPromoEndDate] = useState('');
  const [savingPromo, setSavingPromo] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [execData, appUsers] = await Promise.all([
        fetchExecutiveCrmData(),
        fetchSystemAppUsers().catch(() => []),
      ]);
      setData(execData);
      setSettingsDraft(execData.settings || null);
      setSellers(appUsers);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Acceso restringido a Gerencia / Encargados.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const onGlobalRefresh = () => {
      void loadAll();
    };
    window.addEventListener('nexway:global-refresh', onGlobalRefresh);
    return () => {
      window.removeEventListener('nexway:global-refresh', onGlobalRefresh);
    };
  }, [loadAll]);

  const handleConfirmReassign = async () => {
    if (!reassignQuote || !reassignSellerId) return;
    setSavingReassign(true);
    try {
      const targetUser = sellers.find((u) => u.id === reassignSellerId || u.email === reassignSellerId);
      await callQuoteActionApi({
        action: 'REASSIGN',
        quoteId: reassignQuote.id,
        vendedor_id: targetUser?.id || reassignSellerId,
        vendedor_nombre: targetUser?.full_name || targetUser?.email || reassignSellerId,
        nota: reassignNote.trim() || 'Reasignada desde CRM Ejecutivo',
      });
      toast({ title: 'Cotización reasignada ✓', description: `Nuevo responsable: ${targetUser?.full_name || reassignSellerId}` });
      setReassignQuote(null);
      setReassignNote('');
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error reasignando', description: err?.message });
    } finally {
      setSavingReassign(false);
    }
  };

  const handleSaveSettings = async () => {
    if (!settingsDraft) return;
    setSavingSettings(true);
    try {
      await saveCommercialSettingsApi(settingsDraft);
      toast({ title: 'Ajustes comerciales guardados ✓' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error guardando ajustes', description: err?.message });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoName.trim()) return;
    setSavingPromo(true);
    try {
      await saveCommercialPromotionApi({
        nombre: promoName.trim(),
        tipo: promoType,
        descuento_max_pct: Number(promoMaxPct || 0),
        fecha_fin: promoEndDate ? new Date(`${promoEndDate}T23:59:59`).toISOString() : null,
        activa: true,
      });
      setPromoName('');
      setPromoMaxPct('10');
      setPromoEndDate('');
      toast({ title: 'Promoción comercial creada ✓', description: 'Ya está disponible en Cotizaciones Rápidas.' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error creando promoción', description: err?.message });
    } finally {
      setSavingPromo(false);
    }
  };

  const handleTogglePromo = async (p: CommercialPromotion) => {
    try {
      await saveCommercialPromotionApi({
        id: p.id,
        nombre: p.nombre,
        tipo: p.tipo,
        descuento_max_pct: p.descuento_max_pct,
        fecha_inicio: p.fecha_inicio,
        fecha_fin: p.fecha_fin,
        activa: !p.activa,
      });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error actualizando promoción', description: err?.message });
    }
  };

  const timeline360 = useMemo(() => {
    if (!timelineCustomer || !data?.timeline_sources) return [];
    const cid = timelineCustomer.customer_id;
    const cname = String(timelineCustomer.customer_name || '').trim().toLowerCase();
    const events: Array<{ date: string; kind: string; title: string; detail: string; amount?: number }> = [];

    (data.timeline_sources.quotations || []).forEach((q: any) => {
      if (q.customer_id === cid || String(q.customer_name || '').trim().toLowerCase() === cname) {
        events.push({
          date: q.created_at,
          kind: 'COTIZACION',
          title: `Cotización ${q.quote_number || String(q.id).slice(0, 6)} (${q.estado_comercial || q.status})`,
          detail: `Versión v${q.version_num || 1} · Vendedor: ${q.vendedor_nombre || '—'}`,
          amount: Number(q.total || 0),
        });
      }
    });

    (data.timeline_sources.sales || []).forEach((s: any) => {
      if (s.customer_id === cid || String(s.customer_name || '').trim().toLowerCase() === cname) {
        events.push({
          date: s.created_at,
          kind: 'FACTURA',
          title: `Factura ${s.correlative || ''} (${s.status})`,
          detail: `Pago: ${s.payment_method || 'Efectivo'}`,
          amount: Number(s.total || 0),
        });
      }
    });

    (data.timeline_sources.credit_notes || []).forEach((nc: any) => {
      if (String(nc.customer_name || '').trim().toLowerCase() === cname) {
        events.push({
          date: nc.created_at,
          kind: 'NOTA_CREDITO',
          title: `Nota de Crédito Ref. ${nc.ref_doc || ''}`,
          detail: nc.reason || 'Ajuste / Devolución',
          amount: -Number(nc.total || 0),
        });
      }
    });

    (data.timeline_sources.followups || []).forEach((f: any) => {
      if (f.cliente_id === cid) {
        events.push({
          date: f.created_at,
          kind: 'SEGUIMIENTO',
          title: `Seguimiento: ${f.tipo}`,
          detail: `${f.nota || ''} (${f.usuario_nombre || 'Sistema'})`,
        });
      }
    });

    return events.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [timelineCustomer, data]);

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 size={16} className="animate-spin text-indigo-500" />
        Cargando CRM Ejecutivo (misma fuente de datos que Cotizaciones)...
      </div>
    );
  }

  if (errorMsg || !data) {
    return (
      <Card className="rounded-2xl border-rose-500/30 bg-rose-500/5 p-6 text-center space-y-2">
        <ShieldAlert className="mx-auto text-rose-500" size={28} />
        <p className="text-sm font-black text-foreground">Acceso Protegido — Solo Gerencia y Encargados</p>
        <p className="text-xs text-muted-foreground">{errorMsg || 'No se pudo cargar la vista ejecutiva.'}</p>
      </Card>
    );
  }

  const openQuotes: any[] = data.block1_open?.quotes || [];
  const sellersPerf: any[] = data.block2_performance?.sellers || [];
  const promosPerf: any[] = data.block2_performance?.promotions || [];
  const retentionRows: any[] = data.block3_retention?.customers || [];
  const lossRows: any[] = data.block4_losses?.reasons || [];
  const promosList: CommercialPromotion[] = data.promotions || [];

  return (
    <div className="space-y-5">
      {/* Encabezado Ejecutivo + Acciones */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-foreground flex items-center gap-2">
            <Sparkles size={18} className="text-indigo-500" />
            CRM Ejecutivo · Control de Dinero en Juego
          </h2>
          <p className="text-xs text-muted-foreground">
            Conectado en vivo a las mismas cotizaciones, ventas y CXC de mostrador (cero trabajo doble).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 rounded-xl text-xs font-bold gap-1.5">
                <Download size={14} /> Exportar Reportes
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 rounded-xl">
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Exportar Excel (.xlsx)
              </DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() =>
                  exportFlatTableToExcel(
                    openQuotes.map((q) => ({
                      Cotizacion: q.quote_number,
                      Version: q.version_num,
                      Cliente: q.customer_name,
                      Vendedor: q.vendedor_nombre,
                      Estado: q.estado_comercial,
                      TotalUSD: q.total,
                      DiasAbierta: q.days_open,
                      HorasSinMovimiento: q.hours_idle,
                      Estancada: q.is_stagnant ? 'SI' : 'NO',
                      Vencida: q.is_expired ? 'SI' : 'NO',
                    })),
                    'Cotizaciones_Abiertas',
                    'CRM_Cotizaciones_Abiertas'
                  )
                }
              >
                <FileSpreadsheet size={13} className="mr-2 text-emerald-600" /> Cotizaciones Abiertas (.xlsx)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportFlatTableToExcel(sellersPerf, 'Vendedores', 'CRM_Vendedores')}>
                <FileSpreadsheet size={13} className="mr-2 text-emerald-600" /> Rendimiento Vendedores (.xlsx)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportFlatTableToExcel(retentionRows, 'Retencion_Riesgo', 'CRM_Retencion_Riesgo')}>
                <FileSpreadsheet size={13} className="mr-2 text-emerald-600" /> Retención y Riesgo (.xlsx)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportFlatTableToExcel(lossRows, 'Motivos_Perdida', 'CRM_Motivos_Perdida')}>
                <FileSpreadsheet size={13} className="mr-2 text-emerald-600" /> Motivos de Pérdida (.xlsx)
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Exportar CSV (.csv)
              </DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() =>
                  exportFlatTableToCsv(
                    openQuotes.map((q) => ({
                      Cotizacion: q.quote_number,
                      Version: q.version_num,
                      Cliente: q.customer_name,
                      Vendedor: q.vendedor_nombre,
                      Estado: q.estado_comercial,
                      TotalUSD: q.total,
                      DiasAbierta: q.days_open,
                      Estancada: q.is_stagnant ? 'SI' : 'NO',
                    })),
                    'CRM_Cotizaciones_Abiertas'
                  )
                }
              >
                <Download size={13} className="mr-2" /> Cotizaciones Abiertas (.csv)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportFlatTableToCsv(sellersPerf, 'CRM_Vendedores')}>
                <Download size={13} className="mr-2" /> Rendimiento Vendedores (.csv)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportFlatTableToCsv(promosPerf, 'CRM_Promociones')}>
                <Download size={13} className="mr-2" /> Desempeño Promociones (.csv)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportFlatTableToCsv(retentionRows, 'CRM_Retencion_Riesgo')}>
                <Download size={13} className="mr-2" /> Retención y Riesgo (.csv)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportFlatTableToCsv(lossRows, 'CRM_Motivos_Perdida')}>
                <Download size={13} className="mr-2" /> Motivos de Pérdida (.csv)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="sm" onClick={() => setIsConfigOpen(true)} className="h-9 rounded-xl text-xs font-bold gap-1.5">
            <Settings2 size={14} /> Promociones y Reglas ({promosList.filter((p) => p.activa).length})
          </Button>
        </div>
      </div>

      {/* KPIs Top */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="rounded-2xl border-border bg-card p-4">
          <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
            <DollarSign size={12} className="text-indigo-500" /> Dinero en Juego (Abierto)
          </span>
          <p className="text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
            ${Number(data.block1_open?.total_open_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-muted-foreground">{data.block1_open?.open_count || 0} cotizaciones abiertas</span>
        </Card>
        <Card className="rounded-2xl border-border bg-card p-4">
          <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
            <Clock size={12} className="text-amber-500" /> Estancadas (&gt;{data.settings?.stagnant_quote_hours || 72}h)
          </span>
          <p className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
            ${Number(data.block1_open?.stagnant_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-muted-foreground">{data.block1_open?.stagnant_count || 0} requieren empuje</span>
        </Card>
        <Card className="rounded-2xl border-border bg-card p-4">
          <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
            <Users size={12} className="text-sky-500" /> Clientes en Riesgo / Mora
          </span>
          <p className="text-2xl font-black font-mono text-sky-600 dark:text-sky-400 mt-1">{retentionRows.length}</p>
          <span className="text-[11px] text-muted-foreground">
            {retentionRows.filter((r) => r.has_mora).length} con mora/promesa vencida
          </span>
        </Card>
        <Card className="rounded-2xl border-border bg-card p-4">
          <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
            <TrendingDown size={12} className="text-rose-500" /> Dinero Perdido
          </span>
          <p className="text-2xl font-black font-mono text-rose-600 dark:text-rose-400 mt-1">
            ${Number(data.block4_losses?.total_lost_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-muted-foreground">{lossRows.reduce((s, r) => s + r.cantidad, 0)} cierres perdidos</span>
        </Card>
      </div>

      {/* BLOQUE 1: Cotizaciones Abiertas y Estancadas */}
      <Card className="rounded-2xl border-border bg-card overflow-hidden">
        <CardHeader className="pb-3 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black">1. Cotizaciones Abiertas y Estancadas ($ en Juego)</CardTitle>
            <CardDescription className="text-xs">
              Identifica cuellos de botella por vendedor y reasigna en 1 clic con trazabilidad en auditoría.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow>
                <TableHead className="text-[10px] font-black uppercase">Folio / Ver.</TableHead>
                <TableHead className="text-[10px] font-black uppercase">Cliente</TableHead>
                <TableHead className="text-[10px] font-black uppercase">Vendedor</TableHead>
                <TableHead className="text-[10px] font-black uppercase">Estado</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase">Monto</TableHead>
                <TableHead className="text-center text-[10px] font-black uppercase">Días / Alerta</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase">Acción</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {openQuotes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-xs text-muted-foreground">
                    Sin cotizaciones abiertas actualmente.
                  </TableCell>
                </TableRow>
              ) : (
                openQuotes.slice(0, 40).map((q) => (
                  <TableRow key={q.id} className="text-xs">
                    <TableCell className="font-mono font-black">
                      {q.quote_number}{' '}
                      <Badge variant="outline" className="text-[9px]">v{q.version_num}</Badge>
                    </TableCell>
                    <TableCell className="font-semibold">{q.customer_name}</TableCell>
                    <TableCell>{q.vendedor_nombre}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[9.5px] font-bold">{q.estado_comercial}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-black">${Number(q.total).toFixed(2)}</TableCell>
                    <TableCell className="text-center">
                      <span className="font-mono">{q.days_open}d</span>{' '}
                      {q.is_stagnant && (
                        <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[9px]">
                          Estancada
                        </Badge>
                      )}
                      {q.is_expired && (
                        <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[9px] ml-1">
                          Vencida
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 rounded-lg text-[10.5px] font-bold gap-1"
                        onClick={() => {
                          setReassignQuote(q);
                          setReassignSellerId(q.vendedor_id || '');
                        }}
                      >
                        <ArrowRightLeft size={11} /> Reasignar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* BLOQUE 2: Rendimiento de Vendedores y Promociones */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Card className="xl:col-span-7 rounded-2xl border-border bg-card overflow-hidden">
          <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-black flex items-center gap-1.5">
                <TrendingUp size={15} className="text-emerald-500" /> 2A. Rendimiento por Vendedor
              </CardTitle>
              <CardDescription className="text-[11px]">Creadas vs. Facturadas, tasa de cierre y overrides PIN.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="text-[10px] font-black">Vendedor</TableHead>
                  <TableHead className="text-center text-[10px] font-black">Creadas</TableHead>
                  <TableHead className="text-center text-[10px] font-black">Fact.</TableHead>
                  <TableHead className="text-center text-[10px] font-black">Cierre %</TableHead>
                  <TableHead className="text-right text-[10px] font-black">Ticket Prom.</TableHead>
                  <TableHead className="text-center text-[10px] font-black">PIN Ov.</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sellersPerf.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center py-6 text-xs text-muted-foreground">Sin actividad registrada.</TableCell></TableRow>
                ) : (
                  sellersPerf.map((s) => (
                    <TableRow key={s.vendedor_id} className="text-xs">
                      <TableCell className="font-bold">{s.vendedor_nombre}</TableCell>
                      <TableCell className="text-center font-mono">{s.creadas}</TableCell>
                      <TableCell className="text-center font-mono font-bold text-emerald-600">{s.facturadas}</TableCell>
                      <TableCell className="text-center font-mono font-black">{s.tasa_cierre_pct}%</TableCell>
                      <TableCell className="text-right font-mono">${Number(s.ticket_promedio).toFixed(2)}</TableCell>
                      <TableCell className="text-center font-mono">{s.overrides_pin}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="xl:col-span-5 rounded-2xl border-border bg-card overflow-hidden">
          <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-black flex items-center gap-1.5">
                <Percent size={15} className="text-indigo-500" /> 2B. Desempeño de Promociones
              </CardTitle>
              <CardDescription className="text-[11px]">Ventas cerradas vs. margen cedido.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="text-[10px] font-black">Promoción</TableHead>
                  <TableHead className="text-center text-[10px] font-black">Usos / Cerr.</TableHead>
                  <TableHead className="text-right text-[10px] font-black">Cerrado $</TableHead>
                  <TableHead className="text-right text-[10px] font-black">Cedido $</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {promosPerf.length === 0 ? (
                  <TableRow><TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">Aún no se han aplicado promociones en cotizaciones.</TableCell></TableRow>
                ) : (
                  promosPerf.map((p) => (
                    <TableRow key={p.promo_id} className="text-xs">
                      <TableCell className="font-bold">{p.nombre}</TableCell>
                      <TableCell className="text-center font-mono">{p.usos} / {p.cerradas}</TableCell>
                      <TableCell className="text-right font-mono font-bold text-emerald-600">${p.ventas_cerradas_usd.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-mono text-amber-600">${p.margen_cedido_est_usd.toFixed(2)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* BLOQUE 3: Retención y Riesgo (Ciclo Propio de Recompra + CXC + 360°) */}
      <Card className="rounded-2xl border-border bg-card overflow-hidden">
        <CardHeader className="pb-3 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black">3. Retención y Riesgo del Cliente (Ciclo Propio + CXC)</CardTitle>
            <CardDescription className="text-xs">
              Calculado con la frecuencia real de recompra de cada cliente, promesas de pago CXC y verificación previa de stock/mora antes de reactivar.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow>
                <TableHead className="text-[10px] font-black">Cliente</TableHead>
                <TableHead className="text-center text-[10px] font-black">Ciclo Propio vs. Días sin Compra</TableHead>
                <TableHead className="text-right text-[10px] font-black">CXC Pend. / Mora</TableHead>
                <TableHead className="text-center text-[10px] font-black">Promesas Venc.</TableHead>
                <TableHead className="text-right text-[10px] font-black">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {retentionRows.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">Sin clientes fuera de ciclo o en mora.</TableCell></TableRow>
              ) : (
                retentionRows.slice(0, 40).map((r) => (
                  <TableRow key={r.customer_id} className="text-xs">
                    <TableCell>
                      <div className="font-bold">{r.customer_name}</div>
                      <div className="text-[10.5px] text-muted-foreground">{r.total_orders} compras · LTV ${Number(r.lifetime_value_usd).toFixed(2)}</div>
                    </TableCell>
                    <TableCell className="text-center font-mono">
                      cada <strong>{r.avg_cycle_days}d</strong> · lleva{' '}
                      <span className={r.cycle_overdue ? 'text-rose-600 font-black' : 'text-foreground'}>{r.days_since_last}d</span>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      <div>${Number(r.pending_cxc_usd).toFixed(2)}</div>
                      {r.overdue_cxc_usd > 0 && (
                        <div className="text-[10px] font-black text-rose-600">Vencido: ${Number(r.overdue_cxc_usd).toFixed(2)}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      {r.broken_promises > 0 ? (
                        <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[10px]">
                          {r.broken_promises} incumplida(s)
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap space-x-1">
                      <Button size="sm" variant="outline" className="h-7 px-2 rounded-lg text-[10.5px] gap-1" onClick={() => setTimelineCustomer(r)}>
                        <History size={11} /> 360°
                      </Button>
                      <Button
                        size="sm"
                        className="h-7 px-2 rounded-lg text-[10.5px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                        onClick={() => setReactivateTarget(r)}
                      >
                        <MessageCircle size={11} /> Recordar / Reactivar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* BLOQUE 4: Motivos de Pérdida ($ perdido por causa) */}
      <Card className="rounded-2xl border-border bg-card overflow-hidden">
        <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black">4. Motivos de Pérdida ($ Perdido por Causa)</CardTitle>
            <CardDescription className="text-xs">Conecta directamente con decisiones de Compras (Sin Stock) y Precios.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          {lossRows.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">Aún no hay cotizaciones cerradas como Perdida.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {lossRows.map((row) => (
                <div key={row.motivo} className="p-3.5 rounded-xl border border-border bg-muted/20 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-black text-foreground">
                      {LOSS_REASON_LABELS[row.motivo as QuoteLossReason] || row.motivo}
                    </div>
                    <div className="text-[11px] text-muted-foreground">{row.cantidad} cotización(es)</div>
                  </div>
                  <div className="text-right font-mono font-black text-base text-rose-600 dark:text-rose-400">
                    ${Number(row.monto_perdido_usd).toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal Reasignar Vendedor */}
      <Dialog open={Boolean(reassignQuote)} onOpenChange={(o) => !o && setReassignQuote(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">Reasignar Cotización {reassignQuote?.quote_number}</DialogTitle>
            <DialogDescription className="text-xs">
              Cliente: {reassignQuote?.customer_name} · Total: ${Number(reassignQuote?.total || 0).toFixed(2)}. Quedará traza en auditoría.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Nuevo Vendedor Responsable</Label>
              <Select value={reassignSellerId} onValueChange={setReassignSellerId}>
                <SelectTrigger className="h-9 text-xs rounded-xl">
                  <SelectValue placeholder="Seleccionar vendedor..." />
                </SelectTrigger>
                <SelectContent>
                  {sellers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.full_name} ({u.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Motivo de reasignación</Label>
              <Input
                value={reassignNote}
                onChange={(e) => setReassignNote(e.target.value)}
                placeholder="Ej. Sin seguimiento +72h, cambio de turno..."
                className="h-9 text-xs rounded-xl"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setReassignQuote(null)}>Cancelar</Button>
            <Button size="sm" disabled={savingReassign || !reassignSellerId} onClick={handleConfirmReassign} className="bg-indigo-600 text-white font-bold gap-1">
              {savingReassign ? <Loader2 size={13} className="animate-spin" /> : <UserCheck size={13} />} Confirmar Reasignación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Verificación Stock + Mora antes de Reactivar */}
      <Dialog open={Boolean(reactivateTarget)} onOpenChange={(o) => !o && setReactivateTarget(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">Verificación Previa · {reactivateTarget?.customer_name}</DialogTitle>
            <DialogDescription className="text-xs">
              Valida stock actual y estado de mora antes de ofrecer promoción o crédito.
            </DialogDescription>
          </DialogHeader>
          {reactivateTarget && (
            <div className="space-y-3 text-xs">
              <div className={`p-3 rounded-xl border ${reactivateTarget.has_mora ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'}`}>
                <div className="font-black flex items-center gap-1.5">
                  <AlertTriangle size={14} />
                  {reactivateTarget.has_mora ? 'ALERTA DE MORA / PROMESA VENCIDA' : 'CUENTA AL DÍA (APTO PARA PROMO O CRÉDITO)'}
                </div>
                <div className="mt-1">
                  Saldo CXC: <strong>${Number(reactivateTarget.pending_cxc_usd).toFixed(2)}</strong> · Vencido: <strong>${Number(reactivateTarget.overdue_cxc_usd).toFixed(2)}</strong> · Promesas incumplidas: <strong>{reactivateTarget.broken_promises}</strong>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-muted/30 border border-border">
                <div className="font-bold">Disponibilidad de Inventario Actual</div>
                <div className="text-muted-foreground mt-0.5">
                  {data.stock_summary?.skus_with_stock || 0} de {data.stock_summary?.total_catalog_skus || 0} SKUs con existencias disponibles para despacho inmediato.
                </div>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setReactivateTarget(null)}>Cerrar</Button>
            {reactivateTarget && (
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5"
                onClick={async () => {
                  const digits = String(reactivateTarget.phone || '').replace(/\D/g, '');
                  const phone = digits.length === 8 ? `503${digits}` : digits;
                  const msg = reactivateTarget.has_mora
                    ? `Hola ${reactivateTarget.customer_name}, le saludamos respecto al saldo pendiente de $${Number(reactivateTarget.pending_cxc_usd).toFixed(2)}. ¿Podemos coordinar su abono para reactivar sus pedidos?`
                    : `Hola ${reactivateTarget.customer_name}, le saludamos para consultar si necesita reposición de productos; contamos con existencias y promociones vigentes.`;
                  window.open(phone ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                  await callQuoteActionApi({
                    action: 'FOLLOWUP',
                    clienteId: reactivateTarget.customer_id,
                    tipo: 'WHATSAPP',
                    nota: reactivateTarget.has_mora ? 'Recordatorio de cobro/reactivación enviado por WhatsApp' : 'Mensaje de reactivación comercial enviado por WhatsApp',
                  }).catch(() => {});
                  setReactivateTarget(null);
                }}
              >
                <MessageCircle size={13} /> Abrir WhatsApp y Registrar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Línea de Tiempo 360° */}
      <Dialog open={Boolean(timelineCustomer)} onOpenChange={(o) => !o && setTimelineCustomer(null)}>
        <DialogContent className="max-w-xl rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <History size={16} className="text-indigo-500" /> Línea de Tiempo 360° · {timelineCustomer?.customer_name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Cotizaciones, facturas/DTE, notas de crédito y seguimientos en orden cronológico.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-xs">
            {timeline360.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">Sin eventos cronológicos registrados para este cliente.</div>
            ) : (
              timeline360.map((ev, i) => (
                <div key={i} className="p-2.5 rounded-xl border border-border bg-muted/20 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[9px] font-black">{ev.kind}</Badge>
                      <span className="text-[10px] font-mono text-muted-foreground">{new Date(ev.date).toLocaleString('es-SV')}</span>
                    </div>
                    <div className="font-bold mt-1">{ev.title}</div>
                    <div className="text-[11px] text-muted-foreground">{ev.detail}</div>
                  </div>
                  {typeof ev.amount === 'number' && (
                    <span className={`font-mono font-black shrink-0 ${ev.amount < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      ${ev.amount.toFixed(2)}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Promociones Comerciales y Ajustes de Reglas */}
      <Dialog open={isConfigOpen} onOpenChange={setIsConfigOpen}>
        <DialogContent className="max-w-2xl rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black">Promociones Vigentes y Reglas Comerciales</DialogTitle>
            <DialogDescription className="text-xs">
              Configura el piso mínimo de margen, vigencia, horas de seguimiento y promociones visibles en Cotizaciones.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 text-xs">
            {settingsDraft && (
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
                <div className="font-black text-foreground">Reglas de Cotización y Control de Margen</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <Label className="text-[10.5px]">Vigencia (días)</Label>
                    <Input type="number" min={1} value={settingsDraft.default_quote_validity_days} onChange={(e) => setSettingsDraft({ ...settingsDraft, default_quote_validity_days: Number(e.target.value) || 5 })} className="h-8 text-xs" />
                  </div>
                  <div>
                    <Label className="text-[10.5px]">Seguimiento (horas)</Label>
                    <Input type="number" min={1} value={settingsDraft.default_followup_hours} onChange={(e) => setSettingsDraft({ ...settingsDraft, default_followup_hours: Number(e.target.value) || 48 })} className="h-8 text-xs" />
                  </div>
                  <div>
                    <Label className="text-[10.5px]">Estancada (horas)</Label>
                    <Input type="number" min={1} value={settingsDraft.stagnant_quote_hours} onChange={(e) => setSettingsDraft({ ...settingsDraft, stagnant_quote_hours: Number(e.target.value) || 72 })} className="h-8 text-xs" />
                  </div>
                  <div>
                    <Label className="text-[10.5px]">Piso Margen Mín. (%)</Label>
                    <Input type="number" min={0} step="0.5" value={settingsDraft.min_margin_pct} onChange={(e) => setSettingsDraft({ ...settingsDraft, min_margin_pct: Number(e.target.value) || 0 })} className="h-8 text-xs" />
                  </div>
                  <div>
                    <Label className="text-[10.5px]">Cotiz. Fábrica (-%)</Label>
                    <Input type="number" min={0} step="0.5" value={settingsDraft.factory_discount_pct} onChange={(e) => setSettingsDraft({ ...settingsDraft, factory_discount_pct: Number(e.target.value) || 12 })} className="h-8 text-xs" />
                  </div>
                  <div className="flex items-end">
                    <Button size="sm" disabled={savingSettings} onClick={handleSaveSettings} className="w-full h-8 bg-indigo-600 text-white font-bold text-xs">
                      {savingSettings ? 'Guardando...' : 'Guardar Reglas'}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleCreatePromo} className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2.5">
              <div className="font-black text-foreground">Crear Nueva Promoción Comercial</div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <Input value={promoName} onChange={(e) => setPromoName(e.target.value)} placeholder="Nombre de la promo..." className="h-8 text-xs sm:col-span-2" />
                <Select value={promoType} onValueChange={(v) => setPromoType(v as PromoType)}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="COMBO">Combo</SelectItem>
                    <SelectItem value="VOLUMEN">Volumen</SelectItem>
                    <SelectItem value="FABRICA">Fábrica (-12%)</SelectItem>
                    <SelectItem value="REACTIVACION">Reactivación</SelectItem>
                    <SelectItem value="DESCUENTO_LINEA">Descuento Línea</SelectItem>
                  </SelectContent>
                </Select>
                <Input type="number" min={0} max={80} step="0.5" value={promoMaxPct} onChange={(e) => setPromoMaxPct(e.target.value)} placeholder="% Máx." className="h-8 text-xs" />
              </div>
              <div className="flex items-center gap-2">
                <Input type="date" value={promoEndDate} onChange={(e) => setPromoEndDate(e.target.value)} className="h-8 text-xs w-44" />
                <Button type="submit" size="sm" disabled={savingPromo || !promoName.trim()} className="h-8 bg-emerald-600 text-white font-bold gap-1">
                  <Plus size={12} /> Crear Promoción
                </Button>
              </div>
            </form>

            <div className="space-y-1.5">
              <div className="font-black text-foreground">Promociones Registradas ({promosList.length})</div>
              {promosList.map((p) => (
                <div key={p.id} className="p-2.5 rounded-xl border border-border flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">{p.nombre}</div>
                    <div className="text-[10.5px] text-muted-foreground">
                      {p.tipo} · Hasta {p.descuento_max_pct}% desc. {p.fecha_fin ? `· Vence ${String(p.fecha_fin).slice(0, 10)}` : ''}
                    </div>
                  </div>
                  <Switch checked={Boolean(p.activa)} onCheckedChange={() => handleTogglePromo(p)} />
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
