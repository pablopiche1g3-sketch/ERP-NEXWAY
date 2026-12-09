'use client';

import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Pause,
  Play,
  Rocket,
  ShieldCheck,
  Square,
  XCircle,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import type { FiscalTenantPublicMeta } from '@/lib/dte/tenant-types';

type StepType = '01' | '03' | '05' | '06' | '14' | 'invalidation' | 'contingency';

interface CertificationResultRow {
  index: number;
  stepType: StepType;
  label: string;
  estado: 'PROCESADO' | 'RECHAZADO' | 'ERROR';
  numeroControl: string | null;
  codigoGeneracion: string | null;
  selloRecibido: string | null;
  descripcionMsg: string | null;
  observaciones: string[];
  fecEmi: string;
  montoIva: number;
  timestamp: string;
}

interface Props {
  tenant: FiscalTenantPublicMeta;
  onRequestProductionSwitch: () => void;
  onAfterRun?: () => void;
}

const STEP_LABELS: Record<StepType, string> = {
  '01': 'DTE-01 Factura (CF)',
  '03': 'DTE-03 Crédito Fiscal (CCF)',
  '05': 'DTE-05 Nota de Crédito',
  '06': 'DTE-06 Nota de Débito',
  '14': 'DTE-14 Sujeto Excluido',
  invalidation: 'Evento Invalidación',
  contingency: 'Evento Contingencia',
};

export default function HaciendaCertificationWizard({
  tenant,
  onRequestProductionSwitch,
  onAfterRun,
}: Props) {
  const { toast } = useToast();

  // Paso 1: Pre-flight diagnostics
  const [checkingPreFlight, setCheckingPreFlight] = useState(false);
  const [preFlight, setPreFlight] = useState<{
    ok: boolean;
    certCheck?: { valid: boolean; message: string; nitInCert?: string | null };
    authCheck?: { ok: boolean; endpoint: string; message: string };
  } | null>(null);

  // Paso 2: Cantidades de pruebas
  const [counts, setCounts] = useState<Record<StepType, number>>({
    '01': 3,
    '03': 3,
    '05': 2,
    '06': 1,
    '14': 1,
    invalidation: 1,
    contingency: 1,
  });

  // Paso 3: Ejecución en vivo
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const pauseRef = useRef(false);
  const cancelRef = useRef(false);
  const [results, setResults] = useState<CertificationResultRow[]>([]);
  const [currentStepLabel, setCurrentStepLabel] = useState<string>('');

  const totalPlanned = useMemo(
    () => Object.values(counts).reduce((sum, n) => sum + Math.max(0, Number(n) || 0), 0),
    [counts]
  );

  const stats = useMemo(() => {
    const ok = results.filter((r) => r.estado === 'PROCESADO').length;
    const fail = results.length - ok;
    const pct = totalPlanned > 0 ? Math.min(100, Math.round((results.length / totalPlanned) * 100)) : 0;
    return { ok, fail, pct };
  }, [results, totalPlanned]);

  const applyPreset = (preset: 'rapido' | 'completo') => {
    if (preset === 'rapido') {
      setCounts({ '01': 3, '03': 3, '05': 2, '06': 1, '14': 1, invalidation: 1, contingency: 1 });
    } else {
      setCounts({ '01': 25, '03': 25, '05': 5, '06': 3, '14': 5, invalidation: 3, contingency: 2 });
    }
  };

  const handleRunPreFlight = async () => {
    setCheckingPreFlight(true);
    try {
      const res = await fetch('/api/hacienda/auth-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: tenant.id,
          env: tenant.mode === 'mh_test' ? 'test' : undefined,
        }),
      });
      const data = await res.json();
      setPreFlight(data);
      if (data?.ok) {
        toast({
          title: 'Diagnóstico previo aprobado',
          description: 'Certificado y conexión listos para ejecutar el lote de certificación.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Diagnóstico con observaciones',
          description:
            data?.certCheck?.valid === false
              ? data.certCheck.message
              : data?.authCheck?.message || data?.error || 'Revisa tus credenciales en la Bóveda.',
        });
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error de diagnóstico',
        description: err?.message || 'No se pudo contactar al servidor.',
      });
    } finally {
      setCheckingPreFlight(false);
    }
  };

  const handleStartCertification = async () => {
    if (tenant.mode === 'mh_prod') {
      toast({
        variant: 'destructive',
        title: 'Bloqueado en Producción (01)',
        description:
          'El Asistente de Certificación solo corre en Simulador o MH Pruebas (00) para proteger tu facturación real.',
      });
      return;
    }

    if (totalPlanned === 0) {
      toast({
        variant: 'destructive',
        title: 'Paquete vacío',
        description: 'Define al menos 1 documento de prueba para iniciar.',
      });
      return;
    }

    // Construir cola ordenada: primero 01, 03, 14; luego 05/06 (vinculados a 03); luego invalidación y contingencia
    const orderedTypes: StepType[] = ['01', '03', '14', '05', '06', 'invalidation', 'contingency'];
    const queue: Array<{ stepType: StepType; seq: number }> = [];
    for (const st of orderedTypes) {
      const n = Math.max(0, Math.min(100, Number(counts[st]) || 0));
      for (let i = 1; i <= n; i++) {
        queue.push({ stepType: st, seq: i });
      }
    }

    setResults([]);
    setRunning(true);
    setPaused(false);
    pauseRef.current = false;
    cancelRef.current = false;

    const processedByType: Record<string, CertificationResultRow[]> = {};
    const collected: CertificationResultRow[] = [];

    for (let idx = 0; idx < queue.length; idx++) {
      if (cancelRef.current) break;

      while (pauseRef.current && !cancelRef.current) {
        await new Promise((r) => setTimeout(r, 300));
      }
      if (cancelRef.current) break;

      const item = queue[idx];
      setCurrentStepLabel(`${STEP_LABELS[item.stepType]} #${item.seq} (${idx + 1}/${queue.length})`);

      // Elegir documento de referencia real para NC (05), ND (06), Invalidación y Contingencia
      let referenceDoc: any = null;
      if (item.stepType === '05' || item.stepType === '06') {
        const ref = processedByType['03']?.[0] || processedByType['01']?.[0];
        if (ref) {
          referenceDoc = {
            tipoDte: ref.stepType,
            codigoGeneracion: ref.codigoGeneracion,
            numeroControl: ref.numeroControl,
            selloRecibido: ref.selloRecibido,
            fecEmi: ref.fecEmi,
            montoIva: ref.montoIva,
          };
        }
      } else if (item.stepType === 'invalidation' || item.stepType === 'contingency') {
        const refList = [...(processedByType['01'] || []), ...(processedByType['03'] || [])];
        const ref = refList[item.seq - 1] || refList[0];
        if (ref) {
          referenceDoc = {
            tipoDte: ref.stepType,
            codigoGeneracion: ref.codigoGeneracion,
            numeroControl: ref.numeroControl,
            selloRecibido: ref.selloRecibido,
            fecEmi: ref.fecEmi,
            montoIva: ref.montoIva,
          };
        }
      }

      try {
        const res = await fetch('/api/hacienda/certification-step', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId: tenant.id,
            stepType: item.stepType,
            sequence: item.seq,
            referenceDoc,
          }),
        });
        const data = await res.json();
        const row: CertificationResultRow = {
          index: idx + 1,
          stepType: item.stepType,
          label: `${STEP_LABELS[item.stepType]} #${item.seq}`,
          estado:
            data?.estado === 'PROCESADO'
              ? 'PROCESADO'
              : data?.estado === 'RECHAZADO'
              ? 'RECHAZADO'
              : 'ERROR',
          numeroControl: data?.numeroControl || null,
          codigoGeneracion: data?.codigoGeneracion || null,
          selloRecibido: data?.selloRecibido || null,
          descripcionMsg: data?.descripcionMsg || data?.error || null,
          observaciones: Array.isArray(data?.observaciones) ? data.observaciones : [],
          fecEmi: data?.fecEmi || new Date().toISOString().slice(0, 10),
          montoIva: Number(data?.montoIva ?? 1.3),
          timestamp: new Date().toISOString(),
        };

        collected.push(row);
        if (row.estado === 'PROCESADO') {
          if (!processedByType[item.stepType]) processedByType[item.stepType] = [];
          processedByType[item.stepType].push(row);
        }
        setResults([...collected]);
      } catch (err: any) {
        const row: CertificationResultRow = {
          index: idx + 1,
          stepType: item.stepType,
          label: `${STEP_LABELS[item.stepType]} #${item.seq}`,
          estado: 'ERROR',
          numeroControl: null,
          codigoGeneracion: null,
          selloRecibido: null,
          descripcionMsg: err?.message || 'Fallo de red',
          observaciones: [],
          fecEmi: new Date().toISOString().slice(0, 10),
          montoIva: 0,
          timestamp: new Date().toISOString(),
        };
        collected.push(row);
        setResults([...collected]);
      }

      // Pausa breve anti-rate-limit entre envíos
      await new Promise((r) => setTimeout(r, tenant.mode === 'mh_test' ? 650 : 250));
    }

    setRunning(false);
    setPaused(false);
    setCurrentStepLabel('');
    onAfterRun?.();

    const okTotal = collected.filter((r) => r.estado === 'PROCESADO').length;
    toast({
      title: cancelRef.current ? 'Certificación detenida' : 'Lote de certificación finalizado',
      description: `${okTotal} de ${collected.length} pruebas procesadas con sello recibido.`,
    });
  };

  const handleExportExcel = () => {
    if (results.length === 0) return;
    const rows = results.map((r) => ({
      '#': r.index,
      Empresa: tenant.companyName,
      NIT: tenant.nit,
      Modo: tenant.mode === 'mh_test' ? 'MH Pruebas (00)' : 'Simulador',
      Documento: r.label,
      Estado: r.estado,
      NumeroControl: r.numeroControl || 'N/A',
      CodigoGeneracion: r.codigoGeneracion || 'N/A',
      SelloRecibido: r.selloRecibido || 'N/A',
      Mensaje: r.descripcionMsg || '',
      Observaciones: r.observaciones.join(' | '),
      FechaHora: new Date(r.timestamp).toLocaleString('es-SV'),
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Acta_Certificacion_MH');
    XLSX.writeFile(
      wb,
      `Acta_Certificacion_MH_${tenant.nit || tenant.id}_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const handleExportJson = () => {
    if (results.length === 0) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            empresa: tenant.companyName,
            nit: tenant.nit,
            nrc: tenant.nrc,
            modo: tenant.mode,
            normativa: 'DTE v2.0',
            generadoEn: new Date().toISOString(),
            resumen: { total: results.length, procesados: stats.ok, fallidos: stats.fail },
            evidencias: results,
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Evidencia_Certificacion_MH_${tenant.nit || tenant.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {tenant.mode === 'mh_prod' && (
        <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 flex items-center gap-3 text-sm text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <strong>Empresa actualmente en MH Producción (01):</strong> por seguridad, el Asistente
            de Certificación está deshabilitado en Producción. Cambia el interruptor superior a{' '}
            <strong>MH Pruebas (00)</strong> o <strong>Simulador</strong> para correr pruebas.
          </div>
        </div>
      )}

      {/* Paso 1: Diagnóstico Pre-Flight */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-white text-xs font-bold">
                  1
                </span>
                Diagnóstico de Credenciales y Certificado (Pre-Flight)
              </CardTitle>
              <CardDescription>
                Valida NIT, estructura del certificado .crt y autenticación JWT antes de disparar
                pruebas para <strong>{tenant.label}</strong>.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRunPreFlight}
              disabled={checkingPreFlight || running}
            >
              {checkingPreFlight ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4 mr-2 text-indigo-600" />
              )}
              Validar Conexión y Certificado
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg border bg-muted/30">
              <div className="font-semibold text-muted-foreground">Emisor Multi-Tenant</div>
              <div className="mt-1 font-bold text-sm">{tenant.companyName}</div>
              <div className="text-muted-foreground">
                NIT: {tenant.nit || 'Sin NIT'} · NRC: {tenant.nrc || 'Sin NRC'}
              </div>
            </div>
            <div className="p-3 rounded-lg border bg-muted/30">
              <div className="font-semibold text-muted-foreground">Certificado Pruebas (.crt)</div>
              <div className="mt-1 flex items-center gap-1.5 font-semibold">
                {tenant.hasTestCert && tenant.hasTestCertPassword ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Cargado cifrado ({tenant.testCertFileName || '.crt'})
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    <span className="text-amber-700 dark:text-amber-400">
                      Pendiente (requerido para MH Pruebas 00)
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="p-3 rounded-lg border bg-muted/30">
              <div className="font-semibold text-muted-foreground">Resultado Pre-Flight</div>
              <div className="mt-1">
                {!preFlight ? (
                  <span className="text-muted-foreground">
                    Pulsa &quot;Validar Conexión y Certificado&quot; para comprobar.
                  </span>
                ) : preFlight.ok ? (
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="h-4 w-4" /> Listo para certificar ({preFlight.authCheck?.message})
                  </span>
                ) : (
                  <span className="text-red-600 font-semibold flex items-center gap-1">
                    <XCircle className="h-4 w-4" />{' '}
                    {preFlight.certCheck?.valid === false
                      ? preFlight.certCheck.message
                      : preFlight.authCheck?.message}
                  </span>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Paso 2: Selección de Paquete de Pruebas */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-white text-xs font-bold">
                  2
                </span>
                Paquete de Pruebas Mínimas DTE v2.0
              </CardTitle>
              <CardDescription>
                Configura la cantidad de documentos y eventos exigidos por Hacienda para este
                contribuyente. Las Notas de Crédito e Invalidaciones se enlazan automáticamente a los
                DTEs aprobados.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => applyPreset('rapido')} disabled={running}>
                Paquete Rápido (12)
              </Button>
              <Button variant="outline" size="sm" onClick={() => applyPreset('completo')} disabled={running}>
                Paquete Completo MH (68)
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {(Object.keys(STEP_LABELS) as StepType[]).map((key) => (
              <div key={key} className="space-y-1.5 p-2.5 rounded-lg border bg-card">
                <Label className="text-[11px] font-semibold leading-tight block min-h-[28px]">
                  {STEP_LABELS[key]}
                </Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  disabled={running}
                  value={counts[key]}
                  onChange={(e) =>
                    setCounts((prev) => ({
                      ...prev,
                      [key]: Math.max(0, Math.min(100, parseInt(e.target.value || '0', 10) || 0)),
                    }))
                  }
                  className="h-8 text-center font-bold"
                />
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t">
            <div className="text-sm text-muted-foreground">
              Total programado: <strong className="text-foreground">{totalPlanned} transmisiones</strong>{' '}
              en modo{' '}
              <Badge variant="outline">
                {tenant.mode === 'mh_test' ? 'MH Pruebas (00)' : 'Simulador'}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              {!running ? (
                <Button
                  onClick={handleStartCertification}
                  disabled={tenant.mode === 'mh_prod' || totalPlanned === 0}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <Rocket className="h-4 w-4 mr-2" />
                  Ejecutar Certificación Automática
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      pauseRef.current = !pauseRef.current;
                      setPaused(pauseRef.current);
                    }}
                  >
                    {paused ? <Play className="h-4 w-4 mr-2" /> : <Pause className="h-4 w-4 mr-2" />}
                    {paused ? 'Reanudar' : 'Pausar'}
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      cancelRef.current = true;
                      pauseRef.current = false;
                      setPaused(false);
                    }}
                  >
                    <Square className="h-4 w-4 mr-2" />
                    Detener
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Paso 3 y 4: Progreso en vivo + Acta de Evidencia */}
      {(running || results.length > 0) && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white text-xs font-bold">
                    3
                  </span>
                  Avance en Vivo y Acta de Evidencia
                </CardTitle>
                <CardDescription>
                  {running
                    ? `Transmitiendo: ${currentStepLabel}`
                    : `Completado: ${stats.ok} procesados · ${stats.fail} con error/rechazo`}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportExcel}
                  disabled={running || results.length === 0}
                >
                  <FileSpreadsheet className="h-4 w-4 mr-2 text-emerald-600" />
                  Descargar Acta Excel
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportJson}
                  disabled={running || results.length === 0}
                >
                  <Download className="h-4 w-4 mr-2" />
                  Evidencia JSON
                </Button>
                {!running && stats.ok > 0 && tenant.mode !== 'mh_prod' && (
                  <Button
                    size="sm"
                    onClick={onRequestProductionSwitch}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <ShieldCheck className="h-4 w-4 mr-2" />
                    Pasar a Producción (PIN)
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium">
                <span>
                  Progreso: {results.length} / {totalPlanned} ({stats.pct}%)
                </span>
                <span className="text-emerald-600">
                  ✅ {stats.ok} Procesados · ❌ {stats.fail} Fallidos
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${stats.pct}%` }}
                />
              </div>
            </div>

            <div className="max-h-[340px] overflow-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>Documento / Evento</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Código Generación</TableHead>
                    <TableHead>Sello Recibido</TableHead>
                    <TableHead>Respuesta MH</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.map((r) => (
                    <TableRow key={`${r.index}-${r.stepType}`}>
                      <TableCell className="text-xs font-mono">{r.index}</TableCell>
                      <TableCell className="text-xs font-medium">{r.label}</TableCell>
                      <TableCell>
                        {r.estado === 'PROCESADO' ? (
                          <Badge className="bg-emerald-600 text-white text-[10px]">PROCESADO</Badge>
                        ) : (
                          <Badge variant="destructive" className="text-[10px]">
                            {r.estado}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-[11px] font-mono">
                        {r.codigoGeneracion ? `${r.codigoGeneracion.slice(0, 18)}…` : '—'}
                      </TableCell>
                      <TableCell className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                        {r.selloRecibido ? `${r.selloRecibido.slice(0, 18)}…` : '—'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-[260px] truncate">
                        {r.observaciones[0] || r.descripcionMsg || 'OK'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
