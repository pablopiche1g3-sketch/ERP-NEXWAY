'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Briefcase,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Plus,
  Receipt,
  Scale,
  TrendingDown,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { ModeToggle } from '@/components/mode-toggle';
import { ModuleManualButton } from '@/components/ModuleManualButton';
import ProjectDetailsModal from './components/ProjectDetailsModal';
import ProjectCardsGrid from './components/ProjectCardsGrid';
import TenderSheetWorkspace from './components/TenderSheetWorkspace';
import ProjectCostsComparisonTab from './components/ProjectCostsComparisonTab';
import InstitutionalInvoicesTab from './components/InstitutionalInvoicesTab';
import { DeliveryCalendarView } from '@/components/DeliveryCalendarView';
import {
  INSTITUTIONAL_UPDATED_EVENT,
  loadInstitutionalRemissions,
  normalizeProjectItems,
  notifyInstitutionalUpdated,
  parseTenderExcelFile,
  type InstitutionalProjectItem,
  type InstitutionalProjectRecord,
  type InstitutionalRemissionRecord,
} from '@/lib/institutional-flow';

export default function InstitutionalModulePage() {
  const router = useRouter();
  const { toast } = useToast();
  const excelNewProjectRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<'proyectos' | 'hoja' | 'facturas' | 'calendario' | 'compras' | 'contabilidad'>('proyectos');
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<InstitutionalProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [customers, setCustomers] = useState<any[]>([]);
  const [allSales, setAllSales] = useState<any[]>([]);
  const [allPurchases, setAllPurchases] = useState<any[]>([]);
  const [remissions, setRemissions] = useState<InstitutionalRemissionRecord[]>([]);

  // Modal de detalle P&L de proyecto
  const [viewingProject, setViewingProject] = useState<InstitutionalProjectRecord | null>(null);

  // Modal Crear Proyecto (manual o prellenado desde Excel OC)
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjOc, setNewProjOc] = useState('');
  const [newProjCustomer, setNewProjCustomer] = useState('');
  const [newProjBudget, setNewProjBudget] = useState('');
  const [newProjItems, setNewProjItems] = useState<InstitutionalProjectItem[]>([]);
  const [newProjExcelLabel, setNewProjExcelLabel] = useState('');
  const [creatingProject, setCreatingProject] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, custRes, salesRes, purchRes, remList] = await Promise.all([
        supabase.from('institutional_projects').select('*').order('created_at', { ascending: false }),
        supabase.from('customers').select('*').order('name').limit(300),
        supabase.from('institutional_sales').select('*').order('created_at', { ascending: false }),
        supabase.from('institutional_purchases').select('*').order('created_at', { ascending: false }),
        loadInstitutionalRemissions(),
      ]);

      const mappedProjects: InstitutionalProjectRecord[] = (projRes.data || []).map((p: any) => ({
        id: p.id,
        name: p.name || 'Proyecto Institucional',
        purchaseOrder: p.purchase_order || '',
        totalBudget: parseFloat(p.total_budget) || 0,
        customerName: p.customer_name || '',
        items: normalizeProjectItems(p.items),
        status: p.status || 'EN CURSO',
        documents: Array.isArray(p.documents) ? p.documents : [],
        createdAt: p.created_at,
      }));

      setProjects(mappedProjects);
      setActiveProjectId((prev) =>
        prev && mappedProjects.some((p) => p.id === prev) ? prev : mappedProjects[0]?.id || null
      );
      setCustomers(custRes.data || []);

      setAllSales(
        (salesRes.data || []).map((s: any) => ({
          id: s.id,
          projectId: s.project_id,
          docNumber: s.doc_number,
          total: parseFloat(s.total) || 0,
          date: s.date,
          items: s.items,
          cartItems: s.cart_items,
          concept: s.concept,
          customerName: s.customer_name,
          customerEmail: s.customer_email,
          status: s.status,
          createdAt: s.created_at,
        }))
      );

      setAllPurchases(
        (purchRes.data || []).map((p: any) => ({
          id: p.id,
          projectId: p.project_id,
          supplier: p.supplier,
          docNumber: p.doc_number,
          items: p.items,
          total: parseFloat(p.total) || 0,
          date: p.date,
          createdAt: p.created_at,
        }))
      );

      setRemissions(remList || []);
    } catch (err) {
      console.error('Error cargando Módulo Institucional:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    const onRefresh = () => {
      void loadData();
    };
    window.addEventListener(INSTITUTIONAL_UPDATED_EVENT, onRefresh);
    window.addEventListener('nexway:global-refresh', onRefresh);
    return () => {
      window.removeEventListener(INSTITUTIONAL_UPDATED_EVENT, onRefresh);
      window.removeEventListener('nexway:global-refresh', onRefresh);
    };
  }, [loadData]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  // Importar archivo Excel OC para abrir directamente el modal de nuevo proyecto pre-llenado
  const handleExcelFilePickedForNewProject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const suggestedOc = `OC-${new Date().getFullYear()}-${String(projects.length + 1).padStart(3, '0')}`;
      const parsed = await parseTenderExcelFile(file, suggestedOc);
      const baseName = file.name.replace(/\.(xlsx|xls|csv)$/i, '').replace(/[_-]+/g, ' ').trim();
      setNewProjName(baseName || 'Nueva Licitación');
      setNewProjOc(suggestedOc);
      setNewProjBudget(parsed.totalBudget > 0 ? parsed.totalBudget.toFixed(2) : '');
      setNewProjItems(parsed.items);
      setNewProjExcelLabel(
        `${file.name} (${parsed.items.length} conceptos${parsed.tempCodesCreated > 0 ? ` · ${parsed.tempCodesCreated} códigos TMP` : ''})`
      );
      setIsNewProjectModalOpen(true);
      toast({
        title: `📊 Excel leído (${parsed.items.length} ítems)`,
        description:
          parsed.tempCodesCreated > 0
            ? `Se generaron ${parsed.tempCodesCreated} códigos temporales de proyecto (TMP-...) para vincular facturas de compra sin alterar tu catálogo.`
            : 'Completa el nombre/institución y pulsa Crear Proyecto para abrir su Hoja Viva.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error leyendo archivo Excel',
        description: err?.message || 'Verifica que el archivo sea .xlsx, .xls o .csv válido.',
      });
    }
  };

  const handleCreateProject = async () => {
    if (!newProjName.trim()) {
      toast({ variant: 'destructive', title: 'Falta nombre del proyecto' });
      return;
    }
    setCreatingProject(true);
    try {
      const computedBudget =
        parseFloat(newProjBudget) ||
        newProjItems.reduce((s, it) => s + Number(it.awardedQty) * Number(it.unitPrice), 0);

      const { data: inserted, error } = await supabase
        .from('institutional_projects')
        .insert({
          name: newProjName.trim(),
          purchase_order: newProjOc.trim() || null,
          total_budget: Number(computedBudget.toFixed(2)),
          customer_name: newProjCustomer.trim() || null,
          items: newProjItems,
          status: 'EN CURSO',
          documents: [],
        })
        .select('id')
        .single();

      if (error) throw error;

      notifyInstitutionalUpdated();
      setIsNewProjectModalOpen(false);
      setNewProjName('');
      setNewProjOc('');
      setNewProjCustomer('');
      setNewProjBudget('');
      setNewProjItems([]);
      setNewProjExcelLabel('');

      await loadData();
      if (inserted?.id) {
        setActiveProjectId(inserted.id);
        setActiveTab('hoja');
      }
      toast({
        title: 'Proyecto creado y Hoja Viva lista ✓',
        description: 'Ya puedes seleccionar productos para emitir Notas de Remisión o Facturas.',
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al crear proyecto', description: err?.message });
    } finally {
      setCreatingProject(false);
    }
  };

  const handleDeleteProject = async (proj: InstitutionalProjectRecord) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`¿Eliminar el proyecto "${proj.name}"? Esta acción no borra asientos contables ya emitidos.`)
    ) {
      return;
    }
    const { error } = await supabase.from('institutional_projects').delete().eq('id', proj.id);
    if (error) {
      toast({ variant: 'destructive', title: 'No se pudo eliminar', description: error.message });
      return;
    }
    notifyInstitutionalUpdated();
    await loadData();
    toast({ title: 'Proyecto eliminado' });
  };

  // Totales consolidados para la pestaña Contabilidad de Licitaciones
  const accountingSummary = useMemo(() => {
    const totalBudget = projects.reduce((s, p) => s + Number(p.totalBudget || 0), 0);
    const totalBilled = allSales
      .filter((s) => !['CANCELADA', 'ANULADA', 'INVALIDADA'].includes(String(s.status || '').toUpperCase()))
      .reduce((s, x) => s + Number(x.total || 0), 0);
    const totalCosts = allPurchases.reduce((s, x) => s + Number(x.total || 0), 0);
    const ivaDebito = totalBilled - totalBilled / 1.13;
    const ivaCredito = totalCosts - totalCosts / 1.13;
    const netProfit = totalBilled - totalCosts;
    const marginPct = totalBilled > 0 ? (netProfit / totalBilled) * 100 : 0;

    return { totalBudget, totalBilled, totalCosts, ivaDebito, ivaCredito, netProfit, marginPct };
  }, [projects, allSales, allPurchases]);

  return (
    <div className="flex-1 w-full p-3 md:p-5 space-y-4 animate-in fade-in duration-200">
      <input
        ref={excelNewProjectRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleExcelFilePickedForNewProject}
      />

      {/* BARRA SUPERIOR MODERNA (CONSISTENTE CON EL RESTO DEL ERP) */}
      <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)} className="space-y-4 w-full">
        <div className="exec-glass-shell rounded-3xl p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-full border border-slate-200/80 dark:border-white/15 bg-white/60 dark:bg-white/[0.06] hover:bg-white dark:hover:bg-white/15"
              onClick={() => router.push('/')}
            >
              <ArrowLeft size={16} />
            </Button>
            <div className="p-2.5 rounded-2xl bg-indigo-500/15 border border-indigo-400/30 text-indigo-600 dark:text-indigo-300 shadow-sm">
              <Briefcase size={18} />
            </div>
            <div>
              <h1 className="text-lg md:text-xl font-black tracking-tight text-foreground leading-none">
                NexWay Institucional
              </h1>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Órdenes de Compra (Excel), Remisiones DTE-04, Facturación y Contabilidad de Licitaciones.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TabsList className="exec-glass-card p-1.5 h-auto rounded-full flex flex-wrap gap-1">
              <TabsTrigger
                value="proyectos"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-indigo-600 data-[state=active]:text-white"
              >
                Proyectos ({projects.length})
              </TabsTrigger>
              <TabsTrigger
                value="hoja"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-indigo-600 data-[state=active]:text-white"
              >
                Hoja de Licitación
              </TabsTrigger>
              <TabsTrigger
                value="facturas"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-indigo-600 data-[state=active]:text-white"
              >
                Facturas ({allSales.length})
              </TabsTrigger>
              <TabsTrigger
                value="calendario"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-sky-600 data-[state=active]:text-white"
              >
                Calendario
              </TabsTrigger>
              <TabsTrigger
                value="compras"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-indigo-600 data-[state=active]:text-white"
              >
                Compras y Comparativa
              </TabsTrigger>
              <TabsTrigger
                value="contabilidad"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-emerald-600 data-[state=active]:text-white"
              >
                Contabilidad
              </TabsTrigger>
            </TabsList>

            <Button
              type="button"
              size="sm"
              onClick={() => excelNewProjectRef.current?.click()}
              className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5 hidden sm:inline-flex"
            >
              <FileSpreadsheet size={14} /> Importar Excel OC
            </Button>

            <ModuleManualButton moduleKey="institutional" />
            <ModeToggle />
          </div>
        </div>

        {loading && projects.length === 0 ? (
          <div className="py-20 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 size={16} className="animate-spin text-indigo-500" /> Cargando proyectos institucionales...
          </div>
        ) : (
          <>
            {/* 1. TABLERO DE PROYECTOS EN CUADRITOS */}
            <TabsContent value="proyectos" className="m-0 outline-none">
              <ProjectCardsGrid
                projects={projects}
                activeProjectId={activeProjectId}
                allSales={allSales}
                allPurchases={allPurchases}
                remissions={remissions}
                onOpenSheet={(proj) => {
                  setActiveProjectId(proj.id);
                  setActiveTab('hoja');
                }}
                onOpenCosts={(proj) => {
                  setActiveProjectId(proj.id);
                  setActiveTab('compras');
                }}
                onOpenDetailsModal={(proj) => setViewingProject(proj)}
                onTriggerExcelImport={() => excelNewProjectRef.current?.click()}
                onOpenNewProjectModal={() => {
                  setNewProjItems([]);
                  setNewProjExcelLabel('');
                  setIsNewProjectModalOpen(true);
                }}
                onDeleteProject={handleDeleteProject}
              />
            </TabsContent>

            {/* 2. HOJA VIVA DE LICITACIÓN + CONSTRUCTOR RÁPIDO + REVISIÓN DE FACTURA */}
            <TabsContent value="hoja" className="m-0 outline-none">
              <TenderSheetWorkspace
                projects={projects}
                activeProject={activeProject}
                onSelectProject={(id) => setActiveProjectId(id)}
                customers={customers}
                allSales={allSales}
                allPurchases={allPurchases}
                remissions={remissions}
                onRefreshAll={loadData}
                onGoToCosts={(id) => {
                  setActiveProjectId(id);
                  setActiveTab('compras');
                }}
                onGoToAccounting={() => setActiveTab('contabilidad')}
                onTriggerNewExcelImport={() => excelNewProjectRef.current?.click()}
                toast={toast}
              />
            </TabsContent>

            {/* 2B. ÁREA DE FACTURAS REALIZADAS */}
            <TabsContent value="facturas" className="m-0 outline-none">
              <InstitutionalInvoicesTab
                projects={projects}
                allSales={allSales}
                remissions={remissions}
                customers={customers}
                onRefresh={loadData}
                toast={toast}
              />
            </TabsContent>

            {/* 2C. CALENDARIO DE ENTREGAS INSTITUCIONALES */}
            <TabsContent value="calendario" className="m-0 outline-none">
              <DeliveryCalendarView scope="institutional" />
            </TabsContent>

            {/* 3. COMPRAS INDIVIDUALES DEL PROYECTO Y COMPARATIVA */}
            <TabsContent value="compras" className="m-0 outline-none">
              <ProjectCostsComparisonTab
                projects={projects}
                activeProject={activeProject}
                onSelectProject={(id) => setActiveProjectId(id)}
                allPurchases={allPurchases}
                allSales={allSales}
                onRefreshAll={loadData}
                toast={toast}
              />
            </TabsContent>

            {/* 4. CONTABILIDAD DE LICITACIONES (SINCRONIZADA CON /accounting) */}
            <TabsContent value="contabilidad" className="m-0 outline-none space-y-4">
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <BookOpen size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                      Contabilidad de Licitaciones y Proyectos
                      <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px]">
                        Conectado a /accounting ✓
                      </Badge>
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Todas las facturas y compras de tus proyectos institucionales alimentan automáticamente el canal Licitaciones y el Libro Diario.
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => router.push('/accounting?channel=institucional')}
                  className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5 shrink-0"
                >
                  Abrir Contabilidad de Licitaciones <ArrowUpRight size={14} />
                </Button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Card className="rounded-2xl p-4 border-border bg-card shadow-sm">
                  <span className="text-[10px] font-black uppercase text-muted-foreground">Total Adjudicado ({projects.length})</span>
                  <p className="text-xl font-black font-mono mt-1">
                    ${accountingSummary.totalBudget.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </p>
                </Card>
                <Card className="rounded-2xl p-4 border-indigo-500/30 bg-indigo-500/5 shadow-sm">
                  <span className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">Ingresos Facturados</span>
                  <p className="text-xl font-black font-mono mt-1">
                    ${accountingSummary.totalBilled.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    IVA Débito est.: ${accountingSummary.ivaDebito.toFixed(2)}
                  </p>
                </Card>
                <Card className="rounded-2xl p-4 border-rose-500/30 bg-rose-500/5 shadow-sm">
                  <span className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-400">Compras de Proyectos</span>
                  <p className="text-xl font-black font-mono text-rose-600 dark:text-rose-400 mt-1">
                    -${accountingSummary.totalCosts.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    IVA Crédito est.: ${accountingSummary.ivaCredito.toFixed(2)}
                  </p>
                </Card>
                <Card className="rounded-2xl p-4 border-emerald-500/35 bg-emerald-500/10 shadow-sm">
                  <span className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-400">Utilidad Neta Real</span>
                  <p className={`text-xl font-black font-mono mt-1 ${accountingSummary.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
                    ${accountingSummary.netProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Margen neto: {accountingSummary.marginPct.toFixed(1)}%
                  </p>
                </Card>
              </div>

              {/* Tabla consolidada de rentabilidad por proyecto */}
              <Card className="rounded-2xl border-border bg-card shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-border bg-muted/25">
                  <span className="text-xs font-black uppercase tracking-wider text-foreground">
                    Estado de Resultados por Licitación / Proyecto
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40 text-[10px] font-black uppercase text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-2.5 px-4 text-left">Proyecto / OC</th>
                        <th className="py-2.5 px-3 text-left">Cliente</th>
                        <th className="py-2.5 px-3 text-right">Adjudicado</th>
                        <th className="py-2.5 px-3 text-right">Facturado</th>
                        <th className="py-2.5 px-3 text-right">Compras</th>
                        <th className="py-2.5 px-4 text-right">Utilidad Real</th>
                        <th className="py-2.5 px-3 text-center">P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {projects.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-muted-foreground">
                            No hay proyectos institucionales registrados todavía.
                          </td>
                        </tr>
                      ) : (
                        projects.map((p) => {
                          const billed = allSales
                            .filter((s) => s.projectId === p.id && s.status !== 'CANCELADA')
                            .reduce((sum, x) => sum + Number(x.total || 0), 0);
                          const costs = allPurchases
                            .filter((c) => c.projectId === p.id)
                            .reduce((sum, x) => sum + Number(x.total || 0), 0);
                          const realProfit = billed - costs;
                          return (
                            <tr key={p.id} className="hover:bg-muted/30">
                              <td className="py-2.5 px-4">
                                <span className="font-bold text-foreground block">{p.name}</span>
                                <span className="text-[10px] font-mono text-muted-foreground">{p.purchaseOrder || 'SIN OC'}</span>
                              </td>
                              <td className="py-2.5 px-3 text-muted-foreground">{p.customerName || '—'}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold">${p.totalBudget.toFixed(2)}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400">
                                ${billed.toFixed(2)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                                -${costs.toFixed(2)}
                              </td>
                              <td className={`py-2.5 px-4 text-right font-mono font-black ${realProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
                                ${realProfit.toFixed(2)}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setViewingProject(p)}
                                  className="h-7 px-2.5 rounded-lg text-[10px] font-bold"
                                >
                                  Ver Detalle
                                </Button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </TabsContent>
          </>
        )}
      </Tabs>

      {/* MODAL CREAR NUEVO PROYECTO (MANUAL O DESDE EXCEL OC) */}
      <Dialog open={isNewProjectModalOpen} onOpenChange={setIsNewProjectModalOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-black flex items-center gap-2">
              <Briefcase size={16} className="text-indigo-500" />
              {newProjExcelLabel ? 'Importar Orden de Compra desde Excel' : 'Nuevo Proyecto / Licitación'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Al guardar se abrirá automáticamente la Hoja Viva de este proyecto lista para Remisiones y Facturación.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {newProjExcelLabel ? (
              <div className="p-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs flex items-center justify-between gap-2">
                <span className="font-bold text-emerald-700 dark:text-emerald-300 truncate">
                  📊 {newProjExcelLabel}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => excelNewProjectRef.current?.click()}
                  className="h-7 text-[10px] font-bold shrink-0"
                >
                  Cambiar
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => excelNewProjectRef.current?.click()}
                className="w-full h-10 rounded-xl border-dashed border-emerald-500/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold gap-2"
              >
                <Upload size={14} /> Cargar archivo Excel (.xlsx / .csv) de Orden de Compra (opcional)
              </Button>
            )}

            <div className="space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Nombre del Proyecto / Licitación *</Label>
              <Input
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                placeholder="Ej. MINSAL · Suministro Pintura Hospitalaria 2026"
                className="h-9 text-xs rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">N° Orden de Compra / Licitación</Label>
                <Input
                  value={newProjOc}
                  onChange={(e) => setNewProjOc(e.target.value)}
                  placeholder="Ej. OC-2026-084"
                  className="h-9 text-xs font-mono rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Monto Adjudicado ($)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={newProjBudget}
                  onChange={(e) => setNewProjBudget(e.target.value)}
                  placeholder="0.00"
                  className="h-9 text-xs font-mono font-bold rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Institución / Empresa Cliente</Label>
              <Input
                value={newProjCustomer}
                onChange={(e) => setNewProjCustomer(e.target.value)}
                placeholder="Escribe o elige del directorio..."
                list="inst-customers-datalist"
                className="h-9 text-xs rounded-xl"
              />
              <datalist id="inst-customers-datalist">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsNewProjectModalOpen(false)} className="h-9 rounded-xl text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={creatingProject || !newProjName.trim()}
              onClick={handleCreateProject}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
            >
              {creatingProject ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={14} />}
              Crear y Abrir Hoja Viva
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DETALLE P&L DE PROYECTO */}
      <ProjectDetailsModal
        project={viewingProject}
        open={Boolean(viewingProject)}
        onOpenChange={(open: boolean) => !open && setViewingProject(null)}
        allSales={allSales}
        allPurchases={allPurchases}
      />
    </div>
  );
}
