'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  FileJson,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import {
  CONTINGENCY_CHANGED_EVENT,
  MH_CONTINGENCY_TYPES,
  MH_INVALIDATION_TYPES,
  closeContingencySessionLocal,
  evaluateContingencyDeadlines,
  loadContingencySessions,
  loadDteInvalidationEvents,
  openContingencySession,
  transmitContingencyEventForSession,
  transmitDeferredDtesForSession,
  type DteContingencySession,
  type DteInvalidationEventRecord,
  type MhContingencyCode,
} from '@/lib/dte/events-v2';
import { loadDteReturnEvents, type DteReturnEventRecord } from '@/lib/hacienda-tax-2026';
import { syncOfflineSalesQueue } from '@/lib/offline-pos';

interface Props {
  activeTenant?: any;
  onRefreshParent?: () => Promise<void>;
}

export default function HaciendaContingencyAndInvalidationTab({
  activeTenant,
  onRefreshParent,
}: Props) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<DteContingencySession[]>([]);
  const [invalidations, setInvalidations] = useState<DteInvalidationEventRecord[]>([]);
  const [returnEvents, setReturnEvents] = useState<DteReturnEventRecord[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Apertura manual de contingencia desde Centro Fiscal
  const [newCause, setNewCause] = useState<MhContingencyCode>(3);
  const [newReason, setNewReason] = useState('Falla en el suministro de servicio de Internet del emisor');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sess, invs, rets] = await Promise.all([
        loadContingencySessions(),
        loadDteInvalidationEvents(),
        loadDteReturnEvents(),
      ]);
      setSessions(sess);
      setInvalidations(invs);
      setReturnEvents(rets);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    if (typeof window !== 'undefined') {
      window.addEventListener(CONTINGENCY_CHANGED_EVENT, loadData);
      return () => window.removeEventListener(CONTINGENCY_CHANGED_EVENT, loadData);
    }
  }, [loadData]);

  const activeSession = sessions.find((s) => s.status === 'ACTIVA') || null;
  const ambiente: '00' | '01' = activeTenant?.mode === 'mh_prod' ? '01' : '00';

  const handleOpenManualContingency = async () => {
    setBusyId('open_new');
    try {
      await openContingencySession({
        tipoContingencia: newCause,
        motivoContingencia: newReason,
        nombreResponsable: activeTenant?.label || 'Encargado Fiscal',
      });
      toast({
        title: 'Modo Contingencia MH Activado ⚡',
        description: 'Las cajas POS emitirán DTE diferido (tipoModelo=2, tipoOperacion=2) hasta cerrar la ventana.',
      });
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const handleStep1SendEvent = async (sess: DteContingencySession) => {
    setBusyId(`ev_${sess.id}`);
    try {
      const res = await transmitContingencyEventForSession({
        sessionId: sess.id,
        company: activeTenant || null,
        ambiente,
      });
      if (res.ok) {
        toast({ title: 'Paso 1 Completado · Evento de Contingencia Sellado ✓', description: res.message });
      } else {
        toast({ variant: 'destructive', title: 'Error en Evento de Contingencia', description: res.message });
      }
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const handleStep2SendDeferredDtes = async (sess: DteContingencySession) => {
    setBusyId(`dte_${sess.id}`);
    try {
      // Sincronizar también cola offline de Supabase (sales, kardex, diario)
      await syncOfflineSalesQueue().catch(() => {});
      const res = await transmitDeferredDtesForSession({ sessionId: sess.id });
      if (res.transmitted > 0) {
        toast({
          title: `Paso 2 · ${res.transmitted} DTE(s) Diferidos Transmitidos ✓`,
          description:
            res.failed > 0
              ? `${res.failed} documento(s) con error: ${res.errors[0] || ''}`
              : 'Todos los DTEs recibieron Sello de Recepción MH y se actualizaron en Bitácora.',
        });
      } else if (res.failed > 0) {
        toast({
          variant: 'destructive',
          title: 'Error transmitiendo DTEs diferidos',
          description: res.errors[0] || 'Revisa la conexión e intenta nuevamente.',
        });
      } else {
        toast({ title: 'Sin DTEs pendientes en esta sesión' });
      }
      await loadData();
      await onRefreshParent?.();
    } finally {
      setBusyId(null);
    }
  };

  const downloadJson = (filename: string, obj: any) => {
    const blob = new Blob([JSON.stringify(obj || {}, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* BLOQUE 1: CONTROL DE CONTINGENCIA MH (MODELO DIFERIDO · 24H / 72H) */}
      <Card className="border-amber-500/35">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-black flex items-center gap-2">
                <WifiOff className="h-4 w-4 text-amber-500" />
                Gestión de Contingencia DTE (Reglamento MH · 24h Evento / 72h DTEs)
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Cuando cae internet, la energía o el portal de Hacienda, el POS emite en Modelo Diferido (tipoModelo=2, tipoOperacion=2). Al restablecer conexión ejecuta Paso 1 y Paso 2.
              </CardDescription>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={loadData} disabled={loading} className="h-8 text-xs">
              <RefreshCw size={13} className={`mr-1 ${loading ? 'animate-spin' : ''}`} /> Actualizar
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {!activeSession && (
            <div className="p-3.5 rounded-xl bg-muted/35 border border-border grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5 space-y-1">
                <Label className="text-[10px] font-black uppercase text-muted-foreground">Causa Oficial CAT-005</Label>
                <Select
                  value={String(newCause)}
                  onValueChange={(v) => {
                    const c = Number(v) as MhContingencyCode;
                    setNewCause(c);
                    const found = MH_CONTINGENCY_TYPES.find((t) => t.code === c);
                    if (found && c !== 5) setNewReason(found.label.replace(/^\d+\s*·\s*/, ''));
                  }}
                >
                  <SelectTrigger className="h-9 text-xs font-bold rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MH_CONTINGENCY_TYPES.map((t) => (
                      <SelectItem key={t.code} value={String(t.code)} className="text-xs">
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="md:col-span-5 space-y-1">
                <Label className="text-[10px] font-black uppercase text-muted-foreground">Motivo / Observación</Label>
                <Textarea
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  className="min-h-[36px] h-9 py-1.5 text-xs rounded-xl resize-none"
                />
              </div>
              <div className="md:col-span-2">
                <Button
                  type="button"
                  disabled={busyId === 'open_new'}
                  onClick={handleOpenManualContingency}
                  className="w-full h-9 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-600 text-slate-950"
                >
                  {busyId === 'open_new' ? <Loader2 size={13} className="animate-spin" /> : 'Activar Contingencia'}
                </Button>
              </div>
            </div>
          )}

          {sessions.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
              No hay sesiones de contingencia registradas. El sistema opera en transmisión normal (tipoModelo=1).
            </div>
          ) : (
            <div className="space-y-3">
              {sessions.map((sess) => {
                const dl = evaluateContingencyDeadlines(sess);
                const pendingDtes = sess.dtes.filter((d) => d.status !== 'TRANSMITIDO').length;
                return (
                  <div
                    key={sess.id}
                    className={`p-4 rounded-xl border space-y-3 ${
                      sess.status === 'ACTIVA'
                        ? 'bg-rose-500/[0.06] border-rose-500/40'
                        : sess.status === 'EVENTO_ENVIADO'
                        ? 'bg-amber-500/[0.06] border-amber-500/40'
                        : 'bg-emerald-500/[0.04] border-emerald-500/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            className={`text-[10px] font-black border-0 ${
                              sess.status === 'ACTIVA'
                                ? 'bg-rose-600 text-white'
                                : sess.status === 'EVENTO_ENVIADO'
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {sess.status === 'ACTIVA'
                              ? 'CONTINGENCIA ACTIVA'
                              : sess.status === 'EVENTO_ENVIADO'
                              ? 'PASO 1 OK · FALTA PASO 2'
                              : 'COMPLETADA ✓'}
                          </Badge>
                          <Badge variant="outline" className="text-[10px] font-mono">
                            CAT-005 #{sess.tipoContingencia}
                          </Badge>
                          <span className="text-xs font-bold text-foreground">{sess.motivoContingencia}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground flex flex-wrap gap-3">
                          <span>Inicio: <strong className="font-mono">{sess.fInicio} {sess.hInicio}</strong></span>
                          {sess.fFin && (
                            <span>Fin: <strong className="font-mono">{sess.fFin} {sess.hFin}</strong></span>
                          )}
                          <span>DTEs diferidos: <strong className="font-mono text-foreground">{sess.dtes.length}</strong> ({pendingDtes} pend.)</span>
                          {sess.eventSelloRecibido && (
                            <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                              Sello Evento: {sess.eventSelloRecibido.slice(0, 18)}...
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Semáforos legales 24h / 72h */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {dl.exceedsThreeDays && (
                          <Badge className="bg-rose-600 text-white text-[10px] font-black">
                            ⚠ &gt;3 días: Requiere informe técnico MH
                          </Badge>
                        )}
                        {dl.event24hRemainingHours !== null && (
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-mono font-bold gap-1 ${
                              dl.event24hExpired ? 'border-rose-500 text-rose-600' : 'border-amber-500 text-amber-600'
                            }`}
                          >
                            <Clock size={11} />
                            {dl.event24hExpired ? 'Plazo 24h vencido' : `Evento MH: ${dl.event24hRemainingHours}h rest.`}
                          </Badge>
                        )}
                        {dl.dtes72hRemainingHours !== null && (
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-mono font-bold gap-1 ${
                              dl.dtes72hExpired ? 'border-rose-500 text-rose-600' : 'border-indigo-500 text-indigo-600'
                            }`}
                          >
                            <Clock size={11} />
                            {dl.dtes72hExpired ? 'Plazo 72h vencido' : `DTEs diferidos: ${dl.dtes72hRemainingHours}h rest.`}
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Acciones Paso 1 y Paso 2 */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {sess.status === 'ACTIVA' && sess.dtes.length === 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            await closeContingencySessionLocal(sess.id);
                            await loadData();
                          }}
                          className="h-8 text-xs font-bold rounded-xl"
                        >
                          Cerrar sin DTEs
                        </Button>
                      )}

                      {!sess.eventSelloRecibido && sess.dtes.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === `ev_${sess.id}`}
                          onClick={() => handleStep1SendEvent(sess)}
                          className="h-8 text-xs font-black rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 gap-1.5"
                        >
                          {busyId === `ev_${sess.id}` ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                          Paso 1: Transmitir Evento Contingencia (&lt;24h)
                        </Button>
                      )}

                      {sess.eventSelloRecibido && pendingDtes > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === `dte_${sess.id}`}
                          onClick={() => handleStep2SendDeferredDtes(sess)}
                          className="h-8 text-xs font-black rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                        >
                          {busyId === `dte_${sess.id}` ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                          Paso 2: Transmitir {pendingDtes} DTE(s) Diferidos (&lt;72h)
                        </Button>
                      )}

                      {sess.eventJson && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => downloadJson(`Evento_Contingencia_${sess.fInicio}.json`, sess.eventJson)}
                          className="h-8 text-xs font-bold rounded-xl gap-1"
                        >
                          <FileJson size={13} /> JSON Evento
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* BLOQUE 2: HISTORIAL DE EVENTOS DE INVALIDACIÓN MH (/fesv/anulardte) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-black flex items-center gap-2">
            <Ban className="h-4 w-4 text-rose-500" />
            Eventos Oficiales de Invalidación / Anulación MH ({invalidations.length})
          </CardTitle>
          <CardDescription className="text-xs">
            Registro auditable de cada DTE invalidado con su Sello MH, tipo de anulación (1/2/3), UUID de reemplazo y verificación de reversión contable y de Kárdex.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {invalidations.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground italic">
              Aún no se han transmitido Eventos de Invalidación DTE.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-[10px] font-black uppercase">Fecha</TableHead>
                    <TableHead className="text-[10px] font-black uppercase">DTE Anulado / Tipo</TableHead>
                    <TableHead className="text-[10px] font-black uppercase">Cliente / Motivo</TableHead>
                    <TableHead className="text-[10px] font-black uppercase">Sello Invalidación MH</TableHead>
                    <TableHead className="text-[10px] font-black uppercase">Reversiones</TableHead>
                    <TableHead className="text-right text-[10px] font-black uppercase">Total</TableHead>
                    <TableHead className="w-12"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invalidations.map((inv) => {
                    const typeInfo = MH_INVALIDATION_TYPES.find((t) => t.code === inv.tipoAnulacion);
                    return (
                      <TableRow key={inv.id}>
                        <TableCell className="text-xs font-mono">
                          {new Date(inv.createdAt).toLocaleDateString('es-SV')}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-mono font-bold text-foreground">{inv.originalCorrelative}</div>
                          <Badge variant="outline" className="text-[9px] h-4 px-1.5 mt-0.5">
                            Tipo {inv.tipoAnulacion} · {typeInfo ? typeInfo.label.slice(4, 24) : 'Anulación'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-bold text-foreground">{inv.customerName}</div>
                          <div className="text-[10.5px] text-muted-foreground line-clamp-1">{inv.motivoAnulacion}</div>
                          {inv.replacementCodigoGeneracion && (
                            <div className="text-[9.5px] font-mono text-indigo-600 dark:text-indigo-400">
                              Reemplazo: {inv.replacementCodigoGeneracion.slice(0, 18)}...
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge
                            className={`text-[9px] font-black border-0 ${
                              inv.estado === 'PROCESADO' ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-slate-950'
                            }`}
                          >
                            {inv.estado}
                          </Badge>
                          <div className="text-[10px] font-mono text-muted-foreground mt-0.5">
                            {inv.selloRecibido ? `${inv.selloRecibido.slice(0, 18)}...` : 'Sin sello'}
                          </div>
                        </TableCell>
                        <TableCell className="text-[10px] space-y-0.5">
                          <div className={inv.accountingReversed ? 'text-emerald-600 font-bold' : 'text-amber-600'}>
                            {inv.accountingReversed ? '✓ Diario reversado' : '• Diario manual'}
                          </div>
                          <div className={inv.stockRestored ? 'text-emerald-600 font-bold' : 'text-muted-foreground'}>
                            {inv.stockRestored ? '✓ Stock reingresado' : '• Sin cambio stock'}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-black">
                          ${inv.total.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => downloadJson(`Invalidacion_${inv.originalCorrelative}.json`, inv.eventJson)}
                            title="Descargar JSON oficial de Invalidación v2"
                            className="h-7 w-7"
                          >
                            <Download size={13} />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* BLOQUE 3: EVENTOS DE RETORNO DTE V2.0 */}
      {returnEvents.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-indigo-500" />
              Eventos de Retorno DTE v2.0 ({returnEvents.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border text-xs">
              {returnEvents.slice(0, 15).map((ev) => (
                <div key={ev.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Badge variant="outline" className="font-mono text-[10px] mr-1.5">{ev.eventCode}</Badge>
                    <strong>{ev.customerName}</strong> · Ref: <span className="font-mono">{ev.refDoc}</span>
                    <span className="text-muted-foreground ml-1.5">— {ev.reason}</span>
                  </div>
                  <span className="font-mono font-black text-indigo-600 dark:text-indigo-400">
                    ${ev.amount.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
