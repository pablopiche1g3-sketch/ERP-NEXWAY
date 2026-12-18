'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  Copy,
  Crosshair,
  HelpCircle,
  Lightbulb,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  deleteUserErrorReport,
  formatErrorReportForPrompt,
  loadUserErrorReports,
  updateUserErrorReportStatus,
  type ErrorReportStatus,
  type UserErrorReportRecord,
} from '@/lib/error-reports';

const STATUS_BADGES: Record<ErrorReportStatus, { label: string; cls: string }> = {
  pendiente: { label: 'PENDIENTE', cls: 'bg-rose-600 text-white' },
  en_revision: { label: 'EN REVISIÓN', cls: 'bg-amber-500 text-slate-950' },
  resuelto: { label: 'RESUELTO', cls: 'bg-emerald-600 text-white' },
  descartado: { label: 'DESCARTADO', cls: 'bg-slate-600 text-white' },
};

export default function SuperAdminErrorReportsPanel() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState<UserErrorReportRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | ErrorReportStatus>('pendiente');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const list = await loadUserErrorReports();
      setReports(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return reports;
    return reports.filter((r) => r.status === statusFilter);
  }, [reports, statusFilter]);

  const pendingCount = reports.filter((r) => r.status === 'pendiente').length;

  const handleStatusChange = async (id: string, nextStatus: ErrorReportStatus) => {
    setBusyId(id);
    try {
      const res = await updateUserErrorReportStatus(id, nextStatus);
      if (!res.ok) throw new Error(res.error || 'No se pudo actualizar el estado.');
      setReports(res.list);
      toast({ title: `Estado actualizado a ${STATUS_BADGES[nextStatus].label}` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (typeof window !== 'undefined' && !window.confirm(`¿Eliminar permanentemente el reporte ${id}?`)) return;
    setBusyId(id);
    try {
      const res = await deleteUserErrorReport(id);
      if (!res.ok) throw new Error(res.error || 'No se pudo eliminar.');
      setReports(res.list);
      toast({ title: 'Reporte eliminado' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyAllPending = () => {
    const target = filtered.length > 0 ? filtered : reports;
    if (target.length === 0) return;
    const text = target.map((r, i) => `${i + 1}. ${formatErrorReportForPrompt(r)}`).join('\n\n');
    navigator.clipboard?.writeText(text);
    toast({ title: `${target.length} reporte(s) copiados ✓`, description: 'Listo para pegar y corregir.' });
  };

  return (
    <Card className="border shadow-md rounded-2xl bg-card overflow-hidden">
      <CardHeader className="bg-slate-900 text-white p-5 dark:bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-black uppercase tracking-tight">
              <Bug className="text-rose-400" size={20} />
              Reportes de Errores y Soporte de Usuarios (Ctrl + Alt + F)
            </CardTitle>
            <CardDescription className="text-slate-400 text-xs mt-1">
              Incidencias enviadas desde el botón &quot;Reportar Error&quot; o el atajo Ctrl + Alt + F, con el elemento exacto señalado en pantalla.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-rose-600 text-white font-black text-[10px]">
              {pendingCount} pendiente(s)
            </Badge>
            {filtered.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCopyAllPending}
                className="h-8 text-xs bg-white/5 border-white/20 text-white hover:bg-white/10 gap-1"
              >
                <Copy className="h-3.5 w-3.5" /> Copiar Lista
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={loadAll}
              disabled={loading}
              className="h-8 text-xs bg-white/5 border-white/20 text-white hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'pendiente', label: `Pendientes (${reports.filter((r) => r.status === 'pendiente').length})` },
              { id: 'en_revision', label: `En Revisión (${reports.filter((r) => r.status === 'en_revision').length})` },
              { id: 'resuelto', label: `Resueltos (${reports.filter((r) => r.status === 'resuelto').length})` },
              { id: 'all', label: `Todos (${reports.length})` },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.id}
              type="button"
              size="sm"
              variant={statusFilter === tab.id ? 'default' : 'outline'}
              onClick={() => setStatusFilter(tab.id)}
              className="h-8 rounded-xl text-xs font-bold"
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center text-xs text-muted-foreground gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-rose-500" />
            Cargando reportes de usuarios...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 rounded-xl border border-dashed text-center text-xs text-muted-foreground space-y-1">
            <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto" />
            <p className="font-bold text-foreground">Sin reportes en esta categoría</p>
            <p>Cuando un usuario pulse &quot;Reportar Error&quot; en el menú lateral o Ctrl + Alt + F, aparecerá aquí.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((r) => {
              const Icon = r.type === 'error' ? AlertTriangle : r.type === 'improvement' ? Lightbulb : HelpCircle;
              return (
                <div
                  key={r.id}
                  className="rounded-xl border border-border bg-card p-4 space-y-2.5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge className={`text-[9.5px] font-black ${STATUS_BADGES[r.status].cls}`}>
                          {STATUS_BADGES[r.status].label}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={`text-[9.5px] font-black ${
                            r.priority === 'ALTA'
                              ? 'border-rose-500/40 text-rose-600 dark:text-rose-400'
                              : r.priority === 'MEDIA'
                              ? 'border-amber-500/40 text-amber-600 dark:text-amber-400'
                              : ''
                          }`}
                        >
                          {r.priority}
                        </Badge>
                        <span className="text-xs font-black text-foreground flex items-center gap-1">
                          <Icon className="h-3.5 w-3.5 text-rose-500" />
                          {r.moduleName}
                        </span>
                        <span className="text-[10.5px] font-mono text-muted-foreground">{r.route}</span>
                      </div>
                      <div className="text-[10.5px] text-muted-foreground">
                        <strong>{r.userEmail}</strong> ({r.userRole}) · {r.viewport} ·{' '}
                        {new Date(r.createdAt).toLocaleString('es-SV')} ·{' '}
                        <span className="font-mono">{r.id}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          navigator.clipboard?.writeText(formatErrorReportForPrompt(r));
                          toast({ title: 'Reporte copiado ✓' });
                        }}
                        className="h-7 px-2 text-[10.5px] rounded-lg gap-1"
                      >
                        <Copy className="h-3 w-3" /> Copiar
                      </Button>
                      {r.status !== 'resuelto' && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === r.id}
                          onClick={() => handleStatusChange(r.id, 'resuelto')}
                          className="h-7 px-2.5 text-[10.5px] font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Marcar Resuelto
                        </Button>
                      )}
                      {r.status === 'pendiente' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyId === r.id}
                          onClick={() => handleStatusChange(r.id, 'en_revision')}
                          className="h-7 px-2 text-[10.5px] rounded-lg"
                        >
                          En Revisión
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={busyId === r.id}
                        onClick={() => handleDelete(r.id)}
                        className="h-7 w-7 text-muted-foreground hover:text-rose-600"
                        title="Eliminar reporte"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {r.targetElement && (
                    <div className="p-2 rounded-lg bg-indigo-500/[0.06] border border-indigo-500/25 text-[11px] flex items-center gap-2">
                      <Crosshair className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                      <span className="truncate">
                        <strong>Elemento señalado:</strong>{' '}
                        <code className="font-mono text-indigo-700 dark:text-indigo-300">
                          &lt;{r.targetElement.tag}&gt;
                        </code>{' '}
                        &quot;{r.targetElement.text}&quot;
                        {r.targetElement.section ? ` (en ${r.targetElement.section})` : ''}
                      </span>
                    </div>
                  )}

                  <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed bg-muted/30 rounded-lg p-2.5 border border-border/60">
                    {r.description}
                  </p>

                  {r.technicalErrors && r.technicalErrors.length > 0 && (
                    <div className="p-2 rounded-lg bg-slate-950 text-rose-200 font-mono text-[10px] space-y-0.5">
                      {r.technicalErrors.map((err, i) => (
                        <div key={i} className="truncate">{err}</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
