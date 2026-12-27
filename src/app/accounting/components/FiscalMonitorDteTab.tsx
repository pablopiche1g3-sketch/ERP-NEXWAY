'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

interface FiscalDteRow {
  id: string;
  docType: string;
  correlative: string;
  customerName: string;
  total: number;
  date: string;
  status: 'ACEPTADO' | 'PENDIENTE' | 'RECHAZADO' | 'CONTINGENCIA' | 'ANULADO';
  sello?: string | null;
  codGeneracion?: string | null;
  detail?: string;
}

const MH_CATALOG_VERSIONS = [
  { code: 'DTE-01', name: 'Factura Electrónica', version: 'v1 / Esquema MH 2026', status: 'Vigente' },
  { code: 'DTE-03', name: 'Comprobante de Crédito Fiscal (CCF)', version: 'v3 / Esquema MH 2026', status: 'Vigente' },
  { code: 'DTE-04', name: 'Nota de Remisión', version: 'v3 / Esquema MH 2026', status: 'Vigente' },
  { code: 'DTE-05 / 06', name: 'Nota de Crédito y Nota de Débito', version: 'v3 / Esquema MH 2026', status: 'Vigente' },
  { code: 'DTE-14', name: 'Factura de Sujeto Excluido (FSE)', version: 'v1 / Esquema MH 2026', status: 'Vigente' },
  { code: 'CAT-001..022', name: 'Catálogos Tributarios Oficiales MH', version: 'Rev. 2026.1', status: 'Sincronizado' },
];

export default function FiscalMonitorDteTab() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<FiscalDteRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'ACEPTADO' | 'PENDIENTE' | 'RECHAZADO' | 'CONTINGENCIA' | 'ANULADO'>('TODOS');
  const [search, setSearch] = useState('');

  const loadMonitor = async () => {
    setLoading(true);
    try {
      const [salesRows, ncRes, ndRes, contCfg] = await Promise.all([
        fetchAllSupabaseRows<any>('sales', 'id, correlative, doc_type, customer_name, total, status, created_at, mh_sello, mh_codigo_generacion, mh_estado'),
        supabase.from('credit_notes').select('id, correlative, customer_name, total, status, created_at, mh_sello, mh_estado').order('created_at', { ascending: false }).limit(200),
        supabase.from('debit_notes').select('id, correlative, customer_name, total, status, created_at, mh_sello, mh_estado').order('created_at', { ascending: false }).limit(200),
        supabase.from('system_config').select('value').eq('key', 'dte_contingency_sessions').maybeSingle(),
      ]);

      const contingencyCodes = new Set<string>();
      const contSessions = Array.isArray(contCfg.data?.value) ? (contCfg.data?.value as any[]) : [];
      contSessions.forEach((sess: any) => {
        (sess?.dtes || []).forEach((d: any) => {
          if (d?.correlative) contingencyCodes.add(String(d.correlative));
          if (d?.codigoGeneracion) contingencyCodes.add(String(d.codigoGeneracion));
        });
      });

      const list: FiscalDteRow[] = [];

      (salesRows || []).forEach((s: any) => {
        const mhEst = String(s.mh_estado || '').toUpperCase();
        const stRaw = String(s.status || '').toUpperCase();
        const hasSello = Boolean(s.mh_sello);
        const inCont = contingencyCodes.has(String(s.correlative || '')) || contingencyCodes.has(String(s.mh_codigo_generacion || ''));

        let status: FiscalDteRow['status'] = 'PENDIENTE';
        if (stRaw === 'CANCELADA' || stRaw === 'ANULADA') status = 'ANULADO';
        else if (inCont && !hasSello) status = 'CONTINGENCIA';
        else if (mhEst === 'RECHAZADO' || mhEst === 'ERROR') status = 'RECHAZADO';
        else if (hasSello || mhEst === 'PROCESADO' || mhEst === 'ACEPTADO') status = 'ACEPTADO';

        list.push({
          id: s.id,
          docType: s.doc_type || 'FE',
          correlative: s.correlative || 'S/N',
          customerName: s.customer_name || 'Consumidor Final',
          total: Number(s.total || 0),
          date: s.created_at,
          status,
          sello: s.mh_sello || null,
          codGeneracion: s.mh_codigo_generacion || null,
        });
      });

      (ncRes.data || []).forEach((n: any) => {
        const stRaw = String(n.status || '').toUpperCase();
        const mhEst = String(n.mh_estado || '').toUpperCase();
        const hasSello = Boolean(n.mh_sello);
        const status: FiscalDteRow['status'] =
          stRaw === 'ANULADA' || stRaw === 'CANCELADA'
            ? 'ANULADO'
            : mhEst === 'RECHAZADO' || mhEst === 'ERROR'
            ? 'RECHAZADO'
            : hasSello || mhEst === 'PROCESADO' || mhEst === 'ACEPTADO'
            ? 'ACEPTADO'
            : 'PENDIENTE';
        list.push({
          id: `nc_${n.id}`,
          docType: 'NC (DTE-05)',
          correlative: n.correlative || 'NC',
          customerName: n.customer_name || 'Cliente',
          total: Number(n.total || 0),
          date: n.created_at,
          status,
          sello: n.mh_sello || null,
        });
      });

      (ndRes.data || []).forEach((n: any) => {
        const stRaw = String(n.status || '').toUpperCase();
        const mhEst = String(n.mh_estado || '').toUpperCase();
        const hasSello = Boolean(n.mh_sello);
        const status: FiscalDteRow['status'] =
          stRaw === 'ANULADA' || stRaw === 'CANCELADA'
            ? 'ANULADO'
            : mhEst === 'RECHAZADO' || mhEst === 'ERROR'
            ? 'RECHAZADO'
            : hasSello || mhEst === 'PROCESADO' || mhEst === 'ACEPTADO'
            ? 'ACEPTADO'
            : 'PENDIENTE';
        list.push({
          id: `nd_${n.id}`,
          docType: 'ND (DTE-06)',
          correlative: n.correlative || 'ND',
          customerName: n.customer_name || 'Cliente',
          total: Number(n.total || 0),
          date: n.created_at,
          status,
          sello: n.mh_sello || null,
        });
      });

      list.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
      setRows(list);
    } catch (err) {
      console.error('Error cargando Monitor Fiscal DTE:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMonitor();
  }, []);

  const kpis = useMemo(() => {
    return {
      total: rows.length,
      aceptados: rows.filter((r) => r.status === 'ACEPTADO').length,
      pendientes: rows.filter((r) => r.status === 'PENDIENTE').length,
      rechazados: rows.filter((r) => r.status === 'RECHAZADO').length,
      contingencia: rows.filter((r) => r.status === 'CONTINGENCIA').length,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => (statusFilter === 'TODOS' ? true : r.status === statusFilter))
      .filter(
        (r) =>
          !q ||
          r.correlative.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          String(r.codGeneracion || '').toLowerCase().includes(q)
      )
      .slice(0, 150);
  }, [rows, statusFilter, search]);

  return (
    <div className="space-y-5">
      {/* KPIs en vivo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-muted-foreground">
            <span>Aceptados / Con Sello</span>
            <CheckCircle2 size={15} className="text-emerald-500" />
          </div>
          <div className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">{kpis.aceptados}</div>
        </Card>
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-muted-foreground">
            <span>Pendientes de Sello</span>
            <Clock size={15} className="text-amber-500" />
          </div>
          <div className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">{kpis.pendientes}</div>
        </Card>
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-muted-foreground">
            <span>Rechazados / Error</span>
            <XCircle size={15} className="text-rose-500" />
          </div>
          <div className="text-2xl font-black font-mono text-rose-600 dark:text-rose-400 mt-1">{kpis.rechazados}</div>
        </Card>
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-muted-foreground">
            <span>En Contingencia</span>
            <AlertTriangle size={15} className="text-indigo-500" />
          </div>
          <div className="text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">{kpis.contingencia}</div>
        </Card>
      </div>

      {/* Tabla principal de monitoreo */}
      <Card className="bg-card border-border rounded-2xl shadow-sm overflow-hidden">
        <CardHeader className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Activity size={16} className="text-blue-500" /> Monitor Fiscal de Documentos Electrónicos (DTE)
            </CardTitle>
            <CardDescription className="text-xs">
              Control unificado de documentos aceptados, rechazados, pendientes de sello y en contingencia.
            </CardDescription>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={loadMonitor} className="h-8 rounded-xl text-xs font-bold gap-1.5">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Actualizar
          </Button>
        </CardHeader>

        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['TODOS', 'ACEPTADO', 'PENDIENTE', 'RECHAZADO', 'CONTINGENCIA', 'ANULADO'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition-colors ${
                    statusFilter === st
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-background text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar correlativo, cliente o UUID..."
                className="pl-8 h-8 text-xs rounded-xl"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                <tr className="text-left">
                  <th className="p-2.5 text-[10px] font-black uppercase">Fecha</th>
                  <th className="p-2.5 text-[10px] font-black uppercase">Documento</th>
                  <th className="p-2.5 text-[10px] font-black uppercase">Cliente</th>
                  <th className="p-2.5 text-[10px] font-black uppercase text-right">Monto ($)</th>
                  <th className="p-2.5 text-[10px] font-black uppercase text-center">Estado MH</th>
                  <th className="p-2.5 text-[10px] font-black uppercase">Sello / Código</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-xs text-muted-foreground">
                      No hay documentos para el filtro seleccionado.
                    </td>
                  </tr>
                ) : (
                  filtered.map((r) => (
                    <tr key={r.id} className="hover:bg-muted/20">
                      <td className="p-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {r.date ? new Date(r.date).toLocaleDateString('es-SV') : '—'}
                      </td>
                      <td className="p-2.5 font-mono font-bold text-foreground whitespace-nowrap">
                        <Badge variant="outline" className="mr-1.5 text-[9px]">{r.docType}</Badge>
                        {r.correlative}
                      </td>
                      <td className="p-2.5 font-medium truncate max-w-[200px]">{r.customerName}</td>
                      <td className="p-2.5 text-right font-mono font-bold">${r.total.toFixed(2)}</td>
                      <td className="p-2.5 text-center">
                        <Badge
                          className={`text-[9.5px] font-black ${
                            r.status === 'ACEPTADO'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/35'
                              : r.status === 'RECHAZADO'
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35'
                              : r.status === 'CONTINGENCIA'
                              ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35'
                              : r.status === 'ANULADO'
                              ? 'bg-muted text-muted-foreground border-border'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                          }`}
                        >
                          {r.status}
                        </Badge>
                      </td>
                      <td className="p-2.5 font-mono text-[10px] text-muted-foreground truncate max-w-[160px]" title={r.sello || r.codGeneracion || ''}>
                        {r.sello ? `Sello: ${r.sello.slice(0, 14)}...` : r.codGeneracion ? `UUID: ${r.codGeneracion.slice(0, 12)}...` : 'Sin sello'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Control de Versiones de Esquemas y Catálogos MH */}
      <Card className="bg-card border-border rounded-2xl shadow-sm p-4">
        <div className="flex items-center gap-2 text-xs font-black text-foreground mb-3">
          <ShieldCheck size={15} className="text-emerald-500" /> Control de Versiones — Esquemas y Catálogos Tributarios
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {MH_CATALOG_VERSIONS.map((c) => (
            <div key={c.code} className="rounded-xl border border-border bg-muted/25 p-2.5 flex items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-mono font-black text-foreground text-[11px]">{c.code}</div>
                <div className="text-[10.5px] text-muted-foreground">{c.name}</div>
              </div>
              <Badge variant="outline" className="text-[9.5px] font-bold shrink-0 border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
                {c.version}
              </Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
