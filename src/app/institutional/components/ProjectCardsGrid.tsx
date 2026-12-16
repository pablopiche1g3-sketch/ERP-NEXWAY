'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Truck,
  Receipt,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  downloadTenderExcelTemplate,
  type InstitutionalProjectRecord,
  type InstitutionalRemissionRecord,
} from '@/lib/institutional-flow';

interface ProjectCardsGridProps {
  projects: InstitutionalProjectRecord[];
  activeProjectId: string | null;
  allSales: any[];
  allPurchases: any[];
  remissions: InstitutionalRemissionRecord[];
  onOpenSheet: (project: InstitutionalProjectRecord) => void;
  onOpenCosts: (project: InstitutionalProjectRecord) => void;
  onOpenDetailsModal: (project: InstitutionalProjectRecord) => void;
  onTriggerExcelImport: () => void;
  onOpenNewProjectModal: () => void;
  onDeleteProject: (project: InstitutionalProjectRecord) => void;
}

export default function ProjectCardsGrid({
  projects,
  activeProjectId,
  allSales,
  allPurchases,
  remissions,
  onOpenSheet,
  onOpenCosts,
  onOpenDetailsModal,
  onTriggerExcelImport,
  onOpenNewProjectModal,
  onDeleteProject,
}: ProjectCardsGridProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVOS' | 'COMPLETADOS'>('ALL');

  const enrichedProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (projects || [])
      .map((proj) => {
        const items = proj.items || [];
        const totalAwardedUnits = items.reduce((s, i) => s + Number(i.awardedQty || 0), 0);
        const totalRemittedUnits = items.reduce((s, i) => s + Number(i.remittedQty || 0), 0);
        const totalInvoicedUnits = items.reduce((s, i) => s + Number(i.invoicedQty || 0), 0);

        const projSales = (allSales || []).filter(
          (s) => s.projectId === proj.id && s.status !== 'CANCELADA'
        );
        const projPurchases = (allPurchases || []).filter((p) => p.projectId === proj.id);
        const projRemissions = (remissions || []).filter((r) => r.projectId === proj.id);

        const invoicedAmount = projSales.reduce((s, x) => s + Number(x.total || 0), 0);
        const purchaseAmount = projPurchases.reduce((s, x) => s + Number(x.total || 0), 0);
        const budget =
          Number(proj.totalBudget || 0) > 0
            ? Number(proj.totalBudget)
            : items.reduce((s, i) => s + Number(i.awardedQty || 0) * Number(i.unitPrice || 0), 0);

        const progressPct =
          totalAwardedUnits > 0
            ? Math.min(100, Math.round((totalInvoicedUnits / totalAwardedUnits) * 100))
            : budget > 0
            ? Math.min(100, Math.round((invoicedAmount / budget) * 100))
            : 0;

        const remPct =
          totalAwardedUnits > 0
            ? Math.min(100, Math.round((totalRemittedUnits / totalAwardedUnits) * 100))
            : 0;

        const baseForProfit = invoicedAmount > 0 ? invoicedAmount : budget;
        const netProfit = baseForProfit - purchaseAmount;
        const marginPct = baseForProfit > 0 ? (netProfit / baseForProfit) * 100 : 0;
        const isCompleted = proj.status === 'COMPLETADO' || (progressPct >= 100 && items.length > 0);

        return {
          proj,
          budget,
          invoicedAmount,
          purchaseAmount,
          netProfit,
          marginPct,
          progressPct,
          remPct,
          itemsCount: items.length,
          salesCount: projSales.length,
          purchasesCount: projPurchases.length,
          remissionsCount: projRemissions.length,
          isCompleted,
        };
      })
      .filter((row) => {
        if (statusFilter === 'ACTIVOS' && row.isCompleted) return false;
        if (statusFilter === 'COMPLETADOS' && !row.isCompleted) return false;
        if (!q) return true;
        return (
          row.proj.name.toLowerCase().includes(q) ||
          (row.proj.customerName || '').toLowerCase().includes(q) ||
          (row.proj.purchaseOrder || '').toLowerCase().includes(q)
        );
      });
  }, [projects, allSales, allPurchases, remissions, search, statusFilter]);

  return (
    <div className="space-y-4">
      {/* Barra de búsqueda, filtros y acciones principales */}
      <div className="bg-card border border-border rounded-2xl p-3.5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar proyecto, institución o N° OC..."
              className="h-9 pl-9 text-xs rounded-xl"
            />
          </div>

          <div className="inline-flex items-center bg-muted/50 border border-border rounded-xl p-0.5">
            {(
              [
                { id: 'ALL', label: `Todos (${projects.length})` },
                { id: 'ACTIVOS', label: 'En Curso' },
                { id: 'COMPLETADOS', label: 'Completados' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 h-8 rounded-lg text-[11px] font-bold transition-colors ${
                  statusFilter === f.id
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => downloadTenderExcelTemplate()}
            className="h-9 rounded-xl text-xs font-bold gap-1.5"
            title="Descargar archivo Excel modelo de Orden de Compra"
          >
            <Download size={13} /> Plantilla Excel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onTriggerExcelImport}
            className="h-9 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 shadow-sm"
          >
            <FileSpreadsheet size={14} /> Importar Excel OC
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onOpenNewProjectModal}
            className="h-9 rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 shadow-sm"
          >
            <Plus size={14} /> Nuevo Proyecto
          </Button>
        </div>
      </div>

      {/* Cuadrícula de Cuadritos de Proyectos */}
      {enrichedProjects.length === 0 ? (
        <Card className="rounded-2xl border-dashed bg-card/60 p-12 text-center space-y-3">
          <Briefcase size={34} className="mx-auto text-muted-foreground/40" />
          <div className="space-y-1">
            <p className="text-sm font-black text-foreground">
              {projects.length === 0
                ? 'Aún no tienes proyectos o licitaciones creadas'
                : 'No hay proyectos que coincidan con tu búsqueda'}
            </p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Importa una Orden de Compra en Excel para abrir automáticamente su Hoja Viva de Licitación, o crea un proyecto manualmente.
            </p>
          </div>
          <div className="flex justify-center gap-2 pt-2">
            <Button
              type="button"
              size="sm"
              onClick={onTriggerExcelImport}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5"
            >
              <FileSpreadsheet size={14} /> Importar Excel OC
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOpenNewProjectModal}
              className="rounded-xl text-xs font-bold gap-1.5"
            >
              <Plus size={14} /> Crear Manual
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {enrichedProjects.map((row) => {
            const { proj } = row;
            const isSelected = activeProjectId === proj.id;
            return (
              <Card
                key={proj.id}
                onClick={() => onOpenSheet(proj)}
                className={`rounded-2xl border transition-all cursor-pointer overflow-hidden flex flex-col justify-between group ${
                  isSelected
                    ? 'border-indigo-500 ring-1 ring-indigo-500/40 bg-indigo-500/[0.04] shadow-md'
                    : 'border-border bg-card hover:border-indigo-500/50 hover:shadow-sm'
                }`}
              >
                <CardContent className="p-4 space-y-3.5">
                  {/* Encabezado de tarjeta */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px] font-black border-indigo-500/35 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                        >
                          {proj.purchaseOrder || 'SIN OC'}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={`text-[9.5px] font-black ${
                            row.isCompleted
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {row.isCompleted ? '✓ COMPLETADO' : 'EN CURSO'}
                        </Badge>
                      </div>
                      <h3 className="text-sm font-black text-foreground truncate group-hover:text-indigo-500 transition-colors">
                        {proj.name}
                      </h3>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {proj.customerName || 'Entidad / Cliente Institucional'} · {row.itemsCount} ítem(s)
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteProject(proj);
                      }}
                      className="h-7 w-7 rounded-lg text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                      title="Eliminar proyecto"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>

                  {/* Barras de progreso: Facturado y Remisionado */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-bold text-muted-foreground">Avance Facturación</span>
                      <span className="font-mono font-black text-foreground">{row.progressPct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          row.isCompleted ? 'bg-emerald-500' : 'bg-indigo-600'
                        }`}
                        style={{ width: `${row.progressPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Truck size={10} className="text-amber-500" /> Remisiones: {row.remissionsCount} ({row.remPct}%)
                      </span>
                      <span className="flex items-center gap-1">
                        <Receipt size={10} className="text-emerald-500" /> Facturas: {row.salesCount}
                      </span>
                    </div>
                  </div>

                  {/* Resumen financiero del proyecto */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60">
                    <div>
                      <span className="text-[9.5px] font-bold uppercase text-muted-foreground block">Adjudicado</span>
                      <span className="text-xs font-mono font-black text-foreground">
                        ${row.budget.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9.5px] font-bold uppercase text-muted-foreground block">Compras ({row.purchasesCount})</span>
                      <span className="text-xs font-mono font-black text-rose-600 dark:text-rose-400">
                        ${row.purchaseAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[9.5px] font-bold uppercase text-muted-foreground block">Margen</span>
                      <span
                        className={`text-xs font-mono font-black ${
                          row.netProfit >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {row.marginPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  {/* Acciones rápidas en 1 clic */}
                  <div
                    className="flex items-center justify-between gap-2 pt-2 border-t border-border/60"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onOpenCosts(proj)}
                        className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold"
                      >
                        Compras ({row.purchasesCount})
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onOpenDetailsModal(proj)}
                        className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold gap-1"
                      >
                        <BarChart3 size={11} /> P&amp;L
                      </Button>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onOpenSheet(proj)}
                      className="h-7 px-3 rounded-lg text-[10.5px] font-black bg-indigo-600 hover:bg-indigo-700 text-white gap-1"
                    >
                      Abrir Hoja <ArrowRight size={11} />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
