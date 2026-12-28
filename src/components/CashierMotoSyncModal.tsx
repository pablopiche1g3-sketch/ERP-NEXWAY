'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Banknote,
  Bike,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  MapPin,
  Plus,
  Printer,
  RefreshCw,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useUser } from '@/supabase/use-user';
import { useToast } from '@/hooks/use-toast';
import { logAuditEvent } from '@/lib/audit-trail';
import { loadPrintBranding, printHtmlDocument } from '@/lib/print-engine';
import {
  ACTIVITY_CATEGORY_META,
  DRIVER_STATUS_META,
  loadMotoRoutesState,
  priorityRank,
  resolveStopPriority,
  saveMotoRoutesState,
  subscribeMotoRoutesRealtime,
  type DriverLiveStatus,
  type MotoActivityCategory,
  type MotoCashSettlementRecord,
  type MotoDriverActivity,
  type MotoPriorityLevel,
  type MotoRouteStop,
  type MotoRoutesPersistedState,
  type MotoUnit,
} from '@/lib/moto-dispatch';

interface CashierMotoSyncModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLiveBadgeChange?: (count: number) => void;
}

export function CashierMotoSyncModal({
  open,
  onOpenChange,
  onLiveBadgeChange,
}: CashierMotoSyncModalProps) {
  const router = useRouter();
  const { user, role } = useUser();
  const { toast } = useToast();

  const [units, setUnits] = useState<MotoUnit[]>([]);
  const [stops, setStops] = useState<MotoRouteStop[]>([]);
  const [activities, setActivities] = useState<MotoDriverActivity[]>([]);
  const [settlements, setSettlements] = useState<MotoCashSettlementRecord[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState<string>('all');
  const [loading, setLoading] = useState(false);

  const [taskUnitId, setTaskUnitId] = useState<string>('');
  const [taskCategory, setTaskCategory] = useState<MotoActivityCategory>('RETIRO_PROVEEDOR');
  const [taskDesc, setTaskDesc] = useState('');

  // Recepción de dinero y confirmación de llegada a tienda del motociclista
  const [settlingUnitId, setSettlingUnitId] = useState<string | null>(null);
  const [cashReceivedInput, setCashReceivedInput] = useState<string>('');
  const [settlementNotes, setSettlementNotes] = useState<string>('');
  const [savingSettlement, setSavingSettlement] = useState<boolean>(false);

  const actorLabel = useMemo(() => {
    const base = user?.email ? user.email.split('@')[0] : 'Caja';
    return role ? `${base} (${role})` : base;
  }, [user, role]);

  const applyState = (st: MotoRoutesPersistedState) => {
    const uList = Array.isArray(st.units) ? st.units : [];
    const sList = Array.isArray(st.stops) ? st.stops : [];
    const aList = Array.isArray(st.activities) ? st.activities : [];
    const setList = Array.isArray(st.settlements) ? st.settlements : [];
    setUnits(uList);
    setStops(sList);
    setActivities(aList);
    setSettlements(setList);
    if (!taskUnitId && uList.length > 0) {
      setTaskUnitId(uList[0].id);
    }
    if (onLiveBadgeChange) {
      const pendingStops = sList.filter((s) => !s.delivered && !s.cashSettledAt).length;
      const activeActs = aList.filter((a) => a.status === 'EN_CURSO').length;
      onLiveBadgeChange(pendingStops + activeActs);
    }
  };

  const refresh = async () => {
    setLoading(true);
    try {
      const st = await loadMotoRoutesState();
      applyState(st);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    const unsub = subscribeMotoRoutesRealtime((incoming) => {
      if (incoming) {
        applyState(incoming);
      } else {
        refresh();
      }
    });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 30000);
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (open) refresh();
  }, [open]);

  const persist = async (
    nextUnits: MotoUnit[],
    nextStops: MotoRouteStop[],
    nextActivities: MotoDriverActivity[],
    nextSettlements: MotoCashSettlementRecord[] = settlements
  ) => {
    const nextState: MotoRoutesPersistedState = {
      units: nextUnits,
      stops: nextStops,
      activities: nextActivities,
      settlements: nextSettlements,
    };
    applyState(nextState);
    await saveMotoRoutesState(nextState);
  };

  const visibleStops = useMemo(() => {
    const list =
      selectedUnitId === 'all' ? stops : stops.filter((s) => s.motoId === selectedUnitId);
    return [...list].sort((a, b) => {
      const aDone = Boolean(a.delivered || a.cashSettledAt);
      const bDone = Boolean(b.delivered || b.cashSettledAt);
      if (aDone !== bDone) return aDone ? 1 : -1;
      const pa = priorityRank(resolveStopPriority(a));
      const pb = priorityRank(resolveStopPriority(b));
      if (pa !== pb) return pa - pb;
      const oa = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [stops, selectedUnitId]);

  const visibleActivities = useMemo(() => {
    const list =
      selectedUnitId === 'all'
        ? activities
        : activities.filter((a) => a.motoId === selectedUnitId);
    return [...list].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'EN_CURSO' ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [activities, selectedUnitId]);

  const handleSetPriority = async (stopId: string, level: MotoPriorityLevel) => {
    const nextStops = stops.map((s) =>
      s.id === stopId ? { ...s, priority: level, urgent: level === 'URGENTE' } : s
    );
    await persist(units, nextStops, activities);
  };

  const handleMoveOrder = async (stopId: string, dir: 'up' | 'down') => {
    const pending = visibleStops.filter((s) => !s.delivered);
    const idx = pending.findIndex((s) => s.id === stopId);
    if (idx === -1) return;
    const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= pending.length) return;

    const current = pending[idx];
    const target = pending[targetIdx];
    const targetPriority = resolveStopPriority(target);

    const reordered = [...pending];
    reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, {
      ...current,
      priority: targetPriority,
      urgent: targetPriority === 'URGENTE',
    });

    const rankMap = new Map<string, { sortOrder: number; priority: MotoPriorityLevel }>();
    reordered.forEach((st, i) => {
      rankMap.set(st.id, {
        sortOrder: i,
        priority: st.id === stopId ? targetPriority : resolveStopPriority(st),
      });
    });

    const nextStops = stops.map((s) => {
      const upd = rankMap.get(s.id);
      if (!upd) return s;
      return {
        ...s,
        sortOrder: upd.sortOrder,
        priority: upd.priority,
        urgent: upd.priority === 'URGENTE',
      };
    });
    await persist(units, nextStops, activities);
  };

  const handleAssignActivity = async () => {
    const clean = taskDesc.trim();
    if (!clean) return;
    const chosen = units.find((u) => u.id === taskUnitId) || units[0];
    if (!chosen) {
      toast({
        variant: 'destructive',
        title: 'Sin motoristas registrados',
        description: 'Agrega una moto o motorista desde CRM → Rutas primero.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const act: MotoDriverActivity = {
      id: `mact-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      motoId: chosen.id,
      motoName: chosen.name,
      category: taskCategory,
      description: clean,
      status: 'EN_CURSO',
      createdBy: actorLabel,
      createdAt: nowIso,
    };

    const nextUnits = units.map((u) =>
      u.id === chosen.id
        ? {
            ...u,
            liveStatus: (taskCategory === 'ENTREGA' ? 'EN_RUTA' : 'EN_DILIGENCIA') as DriverLiveStatus,
            currentActivity: `${ACTIVITY_CATEGORY_META[taskCategory].emoji} ${clean}`,
            statusUpdatedAt: nowIso,
            statusUpdatedBy: actorLabel,
          }
        : u
    );

    await persist(nextUnits, stops, [act, ...activities].slice(0, 80));
    setTaskDesc('');
    toast({
      title: 'Asignado en tiempo real',
      description: `${chosen.name} ya ve esta actividad en su teléfono.`,
    });
  };

  const handleToggleActivity = async (id: string) => {
    const nowIso = new Date().toISOString();
    const nextActs = activities.map((a) =>
      a.id === id
        ? {
            ...a,
            status: (a.status === 'EN_CURSO' ? 'COMPLETADO' : 'EN_CURSO') as 'EN_CURSO' | 'COMPLETADO',
            completedAt: a.status === 'EN_CURSO' ? nowIso : undefined,
          }
        : a
    );
    await persist(units, stops, nextActs);
  };

  const handleDeleteActivity = async (id: string) => {
    await persist(units, stops, activities.filter((a) => a.id !== id));
  };

  const getUnsettledStopsForUnit = (unitId: string) =>
    stops.filter((s) => s.motoId === unitId && (!s.delivered || !s.cashSettledAt));

  const openSettlementForUnit = (unit: MotoUnit) => {
    const unitStops = getUnsettledStopsForUnit(unit.id);
    const expectedTotal = unitStops.reduce((acc, s) => acc + (Number(s.invoiceTotal) || 0), 0);
    setSettlingUnitId(unit.id);
    setCashReceivedInput(expectedTotal > 0 ? expectedTotal.toFixed(2) : '0.00');
    setSettlementNotes('');
  };

  const printSettlementReceipt = async (rec: MotoCashSettlementRecord) => {
    const branding = await loadPrintBranding('billing').catch(() => null);
    const companyName = branding?.companyName || 'ERP NEXWAY';
    const dtLabel = new Date(rec.receivedAt).toLocaleString('es-SV');
    const docsHtml =
      rec.invoiceCorrelatives.length > 0
        ? rec.invoiceCorrelatives.map((c) => `<span style="display:inline-block;padding:2px 6px;border:1px solid #cbd5e1;border-radius:4px;font-family:monospace;font-size:11px;margin:2px 4px 2px 0;">${c}</span>`).join('')
        : '<span style="color:#64748b;">Llegada a tienda / liquidación sin DTE pendiente</span>';
    const html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="utf-8" />
        <title>Recibo de Liquidación de Ruta ${rec.receiptCode}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 24px; max-width: 680px; }
          .box { border: 1.5px solid #cbd5e1; border-radius: 12px; padding: 20px; }
          .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
          .title { font-size: 17px; font-weight: 800; margin: 0; }
          .sub { font-size: 11px; color: #475569; margin-top: 4px; }
          .folio { font-family: monospace; font-size: 13px; font-weight: 800; background: #f1f5f9; padding: 6px 10px; border-radius: 8px; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 12px; margin-bottom: 14px; }
          .cell { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; }
          .lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; display: block; margin-bottom: 2px; }
          .val { font-size: 13px; font-weight: 700; color: #0f172a; }
          .amounts { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin: 14px 0; }
          .amt { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; text-align: center; }
          .amt.ok { background: #ecfdf5; border-color: #10b981; }
          .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 46px; font-size: 11px; text-align: center; }
          .line { border-top: 1px solid #334155; padding-top: 6px; font-weight: 700; }
        </style>
      </head>
      <body>
        <div class="box">
          <div class="hdr">
            <div>
              <p class="title">${companyName}</p>
              <div class="sub">COMPROBANTE DE LLEGADA A TIENDA Y RECIBO DE EFECTIVO EN CAJA</div>
            </div>
            <div class="folio">${rec.receiptCode}</div>
          </div>
          <div class="grid">
            <div class="cell"><span class="lbl">Motociclista / Unidad</span><span class="val">${rec.motoName}${rec.motoPlate ? ` (${rec.motoPlate})` : ''}</span></div>
            <div class="cell"><span class="lbl">Fecha y Hora de Llegada</span><span class="val">${dtLabel}</span></div>
            <div class="cell"><span class="lbl">Recibido en Caja por</span><span class="val">${rec.cashierLabel}</span></div>
            <div class="cell"><span class="lbl">Estado de Unidad</span><span class="val">DISPONIBLE EN TIENDA ✓</span></div>
          </div>
          <div class="amounts">
            <div class="amt"><span class="lbl">Facturado en Ruta</span><span class="val">$${rec.expectedAmount.toFixed(2)}</span></div>
            <div class="amt ok"><span class="lbl">Dinero Recibido en Caja</span><span class="val">$${rec.amountReceived.toFixed(2)}</span></div>
            <div class="amt"><span class="lbl">Diferencia</span><span class="val">$${rec.difference.toFixed(2)}</span></div>
          </div>
          <div class="cell" style="margin-bottom: 10px;">
            <span class="lbl">Documentos / Entregas Liquidadas (${rec.stopsCount})</span>
            <div style="margin-top: 4px;">${docsHtml}</div>
          </div>
          ${rec.notes ? `<div class="cell"><span class="lbl">Observaciones de Caja</span><div style="font-size:12px;margin-top:2px;">${rec.notes}</div></div>` : ''}
          <div class="sigs">
            <div><div class="line">Firma Cajero Receptor<br/><span style="font-weight:400;color:#64748b;">${rec.cashierLabel}</span></div></div>
            <div><div class="line">Firma Motociclista / Motorista<br/><span style="font-weight:400;color:#64748b;">${rec.motoName}</span></div></div>
          </div>
        </div>
      </body>
      </html>
    `;
    printHtmlDocument(html, `Recibo_Ruta_${rec.receiptCode}`);
  };

  const handleConfirmArrivalAndReceipt = async (autoPrint = false) => {
    if (!settlingUnitId) return;
    const unit = units.find((u) => u.id === settlingUnitId);
    if (!unit) return;
    const parsedReceived = Math.max(0, parseFloat(cashReceivedInput) || 0);
    setSavingSettlement(true);
    try {
      const nowIso = new Date().toISOString();
      const receiptCode = `REC-MOTO-${Date.now().toString().slice(-6)}`;
      const targetStops = getUnsettledStopsForUnit(unit.id);
      const expectedAmount = Number(
        targetStops.reduce((acc, s) => acc + (Number(s.invoiceTotal) || 0), 0).toFixed(2)
      );
      const difference = Number((parsedReceived - expectedAmount).toFixed(2));
      const correlatives = targetStops
        .map((s) => s.invoiceCorrelative)
        .filter((c): c is string => Boolean(c && String(c).trim()));
      const targetStopIds = new Set(targetStops.map((s) => s.id));

      const record: MotoCashSettlementRecord = {
        id: `mset-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        receiptCode,
        motoId: unit.id,
        motoName: unit.name,
        motoPlate: unit.plate,
        expectedAmount,
        amountReceived: Number(parsedReceived.toFixed(2)),
        difference,
        cashierLabel: actorLabel,
        cashierEmail: user?.email || undefined,
        receivedAt: nowIso,
        notes: settlementNotes.trim() || undefined,
        stopsCount: targetStops.length,
        invoiceCorrelatives: correlatives,
      };

      const nextUnits = units.map((u) =>
        u.id === unit.id
          ? {
              ...u,
              liveStatus: 'DISPONIBLE' as DriverLiveStatus,
              currentActivity: `🏪 Llegó a tienda · Recibo ${receiptCode} ($${parsedReceived.toFixed(2)}) por ${actorLabel}`,
              statusUpdatedAt: nowIso,
              statusUpdatedBy: actorLabel,
              lastArrivalAt: nowIso,
              lastCashReceivedAmount: Number(parsedReceived.toFixed(2)),
              lastCashReceivedBy: actorLabel,
            }
          : u
      );

      const nextStops = stops.map((s) =>
        targetStopIds.has(s.id)
          ? {
              ...s,
              delivered: true,
              inTransit: false,
              deliveredAt: s.deliveredAt || nowIso,
              receivedBy: s.receivedBy || `Entregado y liquidado en Caja (${receiptCode})`,
              cashSettledAt: s.cashSettledAt || nowIso,
              cashSettledBy: s.cashSettledBy || actorLabel,
              cashSettlementReceipt: s.cashSettlementReceipt || receiptCode,
            }
          : s
      );

      const closedActivities = activities.map((a) =>
        a.motoId === unit.id && a.status === 'EN_CURSO'
          ? { ...a, status: 'COMPLETADO' as const, completedAt: nowIso }
          : a
      );

      const arrivalAct: MotoDriverActivity = {
        id: `mact-arr-${Date.now()}`,
        motoId: unit.id,
        motoName: unit.name,
        category: 'COBRO_QUEDAN',
        description: `Llegada a tienda y recibo en caja (${receiptCode}) — $${parsedReceived.toFixed(2)}${settlementNotes.trim() ? ` · ${settlementNotes.trim()}` : ''}`,
        status: 'COMPLETADO',
        createdBy: actorLabel,
        createdAt: nowIso,
        completedAt: nowIso,
      };

      const nextSettlements = [record, ...settlements].slice(0, 60);
      await persist(nextUnits, nextStops, [arrivalAct, ...closedActivities].slice(0, 80), nextSettlements);

      await logAuditEvent({
        module: 'FACTURACION',
        action: 'MOTO_CASH_SETTLEMENT',
        entity: receiptCode,
        summary: `Caja confirmó llegada de ${unit.name} y recibió $${parsedReceived.toFixed(2)} (facturado ruta: $${expectedAmount.toFixed(2)}, dif: $${difference.toFixed(2)}).`,
        userEmail: user?.email || actorLabel,
        severity: Math.abs(difference) > 0.01 ? 'WARNING' : 'INFO',
        metadata: {
          motoId: unit.id,
          motoName: unit.name,
          expectedAmount,
          amountReceived: parsedReceived,
          difference,
          correlatives,
          notes: settlementNotes.trim() || null,
        },
      }).catch(() => {});

      toast({
        title: `Llegada y recibo confirmados (${receiptCode})`,
        description: `${unit.name} quedó DISPONIBLE en tienda · Recibido en caja: $${parsedReceived.toFixed(2)}.`,
      });
      setSettlingUnitId(null);
      setSettlementNotes('');
      if (autoPrint) {
        await printSettlementReceipt(record);
      }
    } finally {
      setSavingSettlement(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-black">
                <Bike size={18} className="text-red-500" />
                Sincronización en Vivo · Caja ↔ Motociclistas y Motoristas
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Coordina la trayectoria de entregas, cambia prioridades y mira en tiempo real qué anda realizando cada unidad.
              </DialogDescription>
            </div>
            <div className="flex items-center gap-1.5">
              <Button type="button" size="sm" variant="outline" onClick={refresh} disabled={loading} className="h-8 text-xs font-bold gap-1 rounded-xl">
                <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Actualizar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  router.push('/crm?tab=mapa');
                }}
                className="h-8 text-xs font-bold gap-1 rounded-xl"
              >
                <ExternalLink size={12} /> Ver Mapa
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* Tarjetas de estado en vivo de cada Motociclista / Motorista */}
          {units.length === 0 ? (
            <div className="p-4 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300">
              Aún no hay motociclistas o motoristas registrados. Créalos en <strong>CRM → Monitoreo de Rutas y Mapa → Rutas de Motociclistas</strong> o al enviar una factura a ruta.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {units.map((u) => {
                const stMeta = DRIVER_STATUS_META[u.liveStatus || 'DISPONIBLE'];
                const pendCount = stops.filter((s) => s.motoId === u.id && !s.delivered && !s.cashSettledAt).length;
                const doneCount = stops.filter((s) => s.motoId === u.id && (s.delivered || s.cashSettledAt)).length;
                const unsettledAmt = stops
                  .filter((s) => s.motoId === u.id && !s.cashSettledAt)
                  .reduce((acc, s) => acc + (Number(s.invoiceTotal) || 0), 0);
                const activeActsForUnit = activities.filter((a) => a.motoId === u.id && a.status === 'EN_CURSO').length;
                const hasPendingRoute =
                  pendCount > 0 ||
                  unsettledAmt > 0 ||
                  activeActsForUnit > 0 ||
                  (u.liveStatus && u.liveStatus !== 'DISPONIBLE');
                const isSelected = selectedUnitId === u.id;
                return (
                  <div
                    key={u.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedUnitId(isSelected ? 'all' : u.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedUnitId(isSelected ? 'all' : u.id);
                      }
                    }}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/10'
                        : 'border-border bg-muted/30 hover:bg-muted/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-foreground truncate">
                        {u.vehicleType === 'VEHICULO' ? '🚗' : '🏍️'} {u.name} {u.plate ? `(${u.plate})` : ''}
                      </span>
                      <Badge variant="outline" className={`text-[9.5px] font-black shrink-0 ${stMeta.badgeClass}`}>
                        {stMeta.short}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-1 truncate">
                      {u.currentActivity ? u.currentActivity : 'Sin actividad reportada aún'}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-border/50">
                      <div className="text-[10px] font-bold text-muted-foreground">
                        <span>Paradas: {doneCount}/{pendCount + doneCount}</span>
                        {unsettledAmt > 0 && (
                          <span className="ml-1.5 text-emerald-600 dark:text-emerald-400 font-mono">
                            · ${unsettledAmt.toFixed(2)}
                          </span>
                        )}
                      </div>
                      {hasPendingRoute ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            openSettlementForUnit(u);
                          }}
                          className="h-7 px-2.5 text-[10px] font-black rounded-lg border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 gap-1 shrink-0"
                          title="Confirmar que el motociclista llegó a tienda y recibir el dinero en caja"
                        >
                          <Banknote size={12} /> Recibir Dinero / Llegada
                        </Button>
                      ) : (
                        <Badge
                          variant="outline"
                          className="h-7 px-2.5 text-[10px] font-black rounded-lg border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 gap-1 shrink-0"
                        >
                          <CheckCircle2 size={12} /> En tienda · Liquidado
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Panel en línea: Confirmar Llegada a Tienda y Recibo de Dinero en Caja */}
          {settlingUnitId && (() => {
            const targetUnit = units.find((u) => u.id === settlingUnitId);
            if (!targetUnit) return null;
            const unitStops = getUnsettledStopsForUnit(targetUnit.id);
            const expectedAmt = unitStops.reduce((acc, s) => acc + (Number(s.invoiceTotal) || 0), 0);
            const enteredAmt = Math.max(0, parseFloat(cashReceivedInput) || 0);
            const diff = Number((enteredAmt - expectedAmt).toFixed(2));
            return (
              <div className="p-4 rounded-2xl border-2 border-emerald-500/45 bg-emerald-500/[0.06] space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <Store size={15} /> Recibo de Dinero y Llegada a Tienda — {targetUnit.name}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Al confirmar, la unidad pasará a <strong>Disponible en tienda</strong> y quedará constancia en Bitácora con comprobante imprimible.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSettlingUnitId(null)}
                    className="h-7 w-7 rounded-full flex items-center justify-center bg-muted hover:bg-accent text-muted-foreground shrink-0"
                  >
                    <X size={13} />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-background/80 border border-border">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground block">Facturado en Ruta ({unitStops.length})</span>
                    <span className="text-sm font-mono font-black text-foreground">${expectedAmt.toFixed(2)}</span>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300 block">Dinero Recibido en Caja ($)</span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={cashReceivedInput}
                      onChange={(e) => setCashReceivedInput(e.target.value)}
                      className="h-9 text-sm font-mono font-black rounded-xl bg-background border-emerald-500/40"
                    />
                  </div>
                  <div className="p-2.5 rounded-xl bg-background/80 border border-border">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground block">Diferencia</span>
                    <span className={`text-sm font-mono font-black ${Math.abs(diff) < 0.01 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {diff >= 0 ? `+$${diff.toFixed(2)}` : `-$${Math.abs(diff).toFixed(2)}`}
                    </span>
                  </div>
                </div>

                <Input
                  value={settlementNotes}
                  onChange={(e) => setSettlementNotes(e.target.value)}
                  placeholder="Observación opcional (ej. Efectivo completo + 2 copias firmadas de crédito)..."
                  className="h-9 text-xs rounded-xl bg-background"
                />

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSettlingUnitId(null)}
                    className="h-8 text-xs font-bold rounded-xl"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingSettlement}
                    onClick={() => handleConfirmArrivalAndReceipt(false)}
                    className="h-8 text-xs font-black rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                  >
                    <CheckCircle2 size={13} /> Confirmar Llegada y Recibo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingSettlement}
                    onClick={() => handleConfirmArrivalAndReceipt(true)}
                    className="h-8 text-xs font-black rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                  >
                    <Printer size={13} /> Confirmar e Imprimir Recibo
                  </Button>
                </div>
              </div>
            );
          })()}

          {/* Recibos de Liquidación y Llegada confirmados hoy */}
          {settlements.length > 0 && (
            <div className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] space-y-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <Banknote size={13} /> Recibos de Llegada y Efectivo en Caja ({settlements.slice(0, 5).length})
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                {settlements
                  .filter((r) => selectedUnitId === 'all' || r.motoId === selectedUnitId)
                  .slice(0, 6)
                  .map((rec) => (
                    <div key={rec.id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-background/80 border border-border/70 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono font-black text-emerald-700 dark:text-emerald-300 mr-1.5">{rec.receiptCode}</span>
                        <span className="font-bold text-foreground">{rec.motoName}</span>
                        <span className="text-[10.5px] text-muted-foreground ml-1.5">
                          · Recibió <strong>{rec.cashierLabel}</strong> · {new Date(rec.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                          ${rec.amountReceived.toFixed(2)}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void printSettlementReceipt(rec)}
                          className="h-6 px-2 text-[10px] font-bold rounded-md gap-1"
                        >
                          <Printer size={11} /> Recibo
                        </Button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Asignar actividad / diligencia rápida desde Caja al Motociclista/Motorista */}
          {units.length > 0 && (
            <div className="p-3.5 rounded-xl border border-border bg-muted/25 space-y-2.5">
              <div className="text-[11px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <ClipboardList size={13} className="text-indigo-500" />
                Asignar Diligencia o Registrar Actividad en Vivo
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-4">
                  <Select value={taskUnitId || units[0]?.id} onValueChange={setTaskUnitId}>
                    <SelectTrigger className="h-8 text-xs font-bold rounded-xl">
                      <SelectValue placeholder="Unidad..." />
                    </SelectTrigger>
                    <SelectContent>
                      {units.map((u) => (
                        <SelectItem key={u.id} value={u.id} className="text-xs font-semibold">
                          {u.vehicleType === 'VEHICULO' ? '🚗' : '🏍️'} {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-3">
                  <Select value={taskCategory} onValueChange={(v) => setTaskCategory(v as MotoActivityCategory)}>
                    <SelectTrigger className="h-8 text-xs font-bold rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(ACTIVITY_CATEGORY_META) as MotoActivityCategory[]).map((cat) => (
                        <SelectItem key={cat} value={cat} className="text-xs font-semibold">
                          {ACTIVITY_CATEGORY_META[cat].emoji} {ACTIVITY_CATEGORY_META[cat].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-5 flex gap-1.5">
                  <Input
                    value={taskDesc}
                    onChange={(e) => setTaskDesc(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAssignActivity();
                      }
                    }}
                    placeholder="Ej. Pasar a retirar pedido donde proveedor..."
                    className="h-8 text-xs rounded-xl flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleAssignActivity}
                    disabled={!taskDesc.trim()}
                    className="h-8 px-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                  >
                    <Plus size={13} />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Trayectoria de Paradas (Reordenar y Priorizar en Vivo) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                <MapPin size={14} className="text-red-500" />
                Trayectoria de Entregas de Hoy ({visibleStops.filter((s) => !s.delivered && !s.cashSettledAt).length} pendientes)
              </h4>
              <div className="flex items-center gap-2">
                {visibleStops.some((s) => s.delivered || s.cashSettledAt) && (
                  <button
                    type="button"
                    onClick={() => {
                      const remaining = stops.filter(
                        (s) =>
                          (selectedUnitId !== 'all' && s.motoId !== selectedUnitId) ||
                          (!s.delivered && !s.cashSettledAt)
                      );
                      void persist(units, remaining, activities);
                    }}
                    className="text-[11px] font-bold text-muted-foreground hover:text-foreground underline"
                  >
                    Limpiar finalizadas
                  </button>
                )}
                {selectedUnitId !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedUnitId('all')}
                    className="text-[11px] font-bold text-indigo-500 hover:underline"
                  >
                    Ver todas las unidades
                  </button>
                )}
              </div>
            </div>

            {visibleStops.length === 0 ? (
              <div className="p-4 text-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                No hay entregas en ruta hoy. Activa <strong>&ldquo;Enviar a Ruta de Motociclista&rdquo;</strong> al cobrar una factura para despachar en 1 clic.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {visibleStops.map((st, idx) => {
                  const unitName = units.find((u) => u.id === st.motoId)?.name || 'Unidad';
                  const pLevel = resolveStopPriority(st);
                  const isStopDone = Boolean(st.delivered || st.cashSettledAt);
                  const pendingList = visibleStops.filter((x) => !x.delivered && !x.cashSettledAt);
                  const pendingIdx = pendingList.findIndex((x) => x.id === st.id);
                  return (
                    <div
                      key={st.id}
                      className={`p-2.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        isStopDone
                          ? 'bg-emerald-500/5 border-emerald-500/25 opacity-80'
                          : st.inTransit
                          ? 'bg-sky-500/10 border-sky-500/45'
                          : 'bg-card border-border'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-black text-[10px] px-1.5 py-0.5 rounded bg-muted">
                            #{idx + 1}
                          </span>
                          <span className="font-black text-foreground truncate">{st.customerName}</span>
                          <span className="text-[10px] font-bold text-muted-foreground">· {unitName}</span>
                          {st.inTransit && !isStopDone && (
                            <Badge className="bg-sky-600 text-white text-[9px] font-black">EN CAMINO 🛵</Badge>
                          )}
                          {isStopDone && (
                            <Badge className="bg-emerald-600 text-white text-[9px] font-black">
                              {st.cashSettledAt ? 'LIQUIDADO EN CAJA ✓' : 'ENTREGADO ✓'}
                            </Badge>
                          )}
                        </div>
                        <div className="text-[10.5px] text-muted-foreground truncate">
                          📍 {st.address} {st.invoiceCorrelative ? `· DTE ${st.invoiceCorrelative}` : ''}
                          {st.cashSettlementReceipt ? ` · ${st.cashSettlementReceipt}` : ''}
                          {st.receivedBy ? ` · Recibió: ${st.receivedBy}` : ''}
                        </div>
                      </div>

                      {!isStopDone && (
                        <div className="flex flex-wrap items-center gap-1 shrink-0">
                          {(['URGENTE', 'ALTA', 'NORMAL'] as MotoPriorityLevel[]).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => handleSetPriority(st.id, lvl)}
                              className={`text-[9px] font-black px-2 py-0.5 rounded-full border ${
                                pLevel === lvl
                                  ? lvl === 'URGENTE'
                                    ? 'bg-red-600 text-white border-red-600'
                                    : lvl === 'ALTA'
                                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                                    : 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-background text-muted-foreground border-border'
                              }`}
                            >
                              {lvl === 'URGENTE' ? 'Urg.' : lvl === 'ALTA' ? 'Alta' : 'Norm.'}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={pendingIdx <= 0}
                            onClick={() => handleMoveOrder(st.id, 'up')}
                            className="h-6 w-6 rounded border border-border flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                            title="Subir en trayectoria"
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            disabled={pendingIdx === -1 || pendingIdx >= pendingList.length - 1}
                            onClick={() => handleMoveOrder(st.id, 'down')}
                            className="h-6 w-6 rounded border border-border flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                            title="Bajar en trayectoria"
                          >
                            <ArrowDown size={11} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bitácora de Actividades / Diligencias del día */}
          {visibleActivities.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-border">
              <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-500" />
                Bitácora de Actividades / Diligencias ({visibleActivities.filter((a) => a.status === 'EN_CURSO').length} en curso)
              </h4>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {visibleActivities.slice(0, 10).map((act) => (
                  <div
                    key={act.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                      act.status === 'COMPLETADO'
                        ? 'bg-emerald-500/5 border-emerald-500/20 opacity-75'
                        : 'bg-muted/25 border-border'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-foreground truncate">
                        {ACTIVITY_CATEGORY_META[act.category]?.emoji || '📝'} {act.description}{' '}
                        <span className="text-[10px] text-muted-foreground font-semibold">· {act.motoName}</span>
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {new Date(act.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        {act.createdBy ? ` · por ${act.createdBy}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleActivity(act.id)}
                        className={`text-[9.5px] font-black px-2 py-0.5 rounded-full border ${
                          act.status === 'COMPLETADO'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-background text-muted-foreground border-border hover:border-emerald-500'
                        }`}
                      >
                        {act.status === 'COMPLETADO' ? 'LISTO ✓' : 'COMPLETAR'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteActivity(act.id)}
                        className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-rose-500"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
