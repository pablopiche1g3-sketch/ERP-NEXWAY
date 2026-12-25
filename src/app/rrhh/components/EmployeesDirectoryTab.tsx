'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
  SV_2026_LEGAL_PARAMS,
  calculateSv2026FullCost,
  deleteHrOnlyEmployeeRecord,
  saveHrEmployeeRecord,
  type HrContractType,
  type HrEmployeeRecord,
  type HrFiscalRegime,
  type MinimumWageSector,
} from '@/lib/hr-sv-2026';

interface EmployeesDirectoryTabProps {
  employees: HrEmployeeRecord[];
  branches: Array<{ id: string; name: string }>;
  jobPositions: string[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

const EMPTY_FORM: HrEmployeeRecord = {
  id: '',
  linkedUserId: null,
  hasErpAccount: false,
  fullName: '',
  email: '',
  dui: '',
  nit: '',
  isssNumber: '',
  nupNumber: '',
  afpProvider: 'CONFIA',
  phone: '',
  emergencyContact: '',
  hireDate: '',
  branchId: null,
  branchName: '',
  department: '',
  position: '',
  managerName: '',
  contractType: 'TIEMPO_COMPLETO',
  fiscalRegime: 'PLANILLA',
  wageSector: 'COMERCIO_SERVICIOS',
  baseSalary: 0,
  bankName: '',
  bankAccount: '',
  paymentMethod: 'TRANSFERENCIA',
  status: 'ACTIVO',
  notes: '',
};

export default function EmployeesDirectoryTab({
  employees,
  branches,
  jobPositions,
  loading,
  onRefresh,
}: EmployeesDirectoryTabProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVO' | 'INACTIVO'>('ACTIVO');

  const [editingRecord, setEditingRecord] = useState<HrEmployeeRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const activePlanillaCount = useMemo(
    () => employees.filter((e) => e.status === 'ACTIVO' && e.fiscalRegime === 'PLANILLA').length,
    [employees]
  );
  const applyIncafAuto = activePlanillaCount >= SV_2026_LEGAL_PARAMS.incafMinEmployeesThreshold;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (branchFilter !== 'ALL' && (e.branchId || '__none') !== branchFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        (e.email || '').toLowerCase().includes(q) ||
        (e.dui || '').toLowerCase().includes(q) ||
        (e.position || '').toLowerCase().includes(q) ||
        (e.department || '').toLowerCase().includes(q) ||
        (e.branchName || '').toLowerCase().includes(q)
      );
    });
  }, [employees, search, branchFilter, statusFilter]);

  const openNewHrOnlyEmployee = () => {
    const firstBranch = branches[0] || null;
    setEditingRecord({
      ...EMPTY_FORM,
      id: `hr-${crypto.randomUUID().slice(0, 10)}`,
      hasErpAccount: false,
      branchId: firstBranch?.id || null,
      branchName: firstBranch?.name || '',
    });
  };

  const handleSave = async () => {
    if (!editingRecord) return;
    if (!editingRecord.fullName.trim()) {
      toast({ variant: 'destructive', title: 'Nombre requerido', description: 'Ingresa el nombre completo del colaborador.' });
      return;
    }
    setSaving(true);
    try {
      const matchedBranch = branches.find((b) => b.id === editingRecord.branchId);
      const payload: HrEmployeeRecord = {
        ...editingRecord,
        fullName: editingRecord.fullName.trim(),
        branchName: matchedBranch?.name || editingRecord.branchName || 'Sin sucursal',
        baseSalary: Math.max(0, Number(editingRecord.baseSalary) || 0),
      };
      const res = await saveHrEmployeeRecord(payload);
      if (!res.ok) {
        toast({ variant: 'destructive', title: 'Error al guardar expediente', description: res.error });
        return;
      }
      toast({
        title: 'Expediente guardado ✓',
        description: `Ficha laboral de ${payload.fullName} actualizada correctamente.`,
      });
      setEditingRecord(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHrOnly = async (emp: HrEmployeeRecord) => {
    if (emp.hasErpAccount) return;
    if (!window.confirm(`¿Eliminar el expediente de "${emp.fullName}"?`)) return;
    const res = await deleteHrOnlyEmployeeRecord(emp.id);
    if (!res.ok) {
      toast({ variant: 'destructive', title: 'No se pudo eliminar', description: res.error });
      return;
    }
    toast({ title: 'Colaborador eliminado' });
    await onRefresh();
  };

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = filtered.map((e) => {
      const cost = calculateSv2026FullCost({
        grossSalary: e.baseSalary,
        frequency: 'MENSUAL',
        fiscalRegime: e.fiscalRegime,
        applyIncaf: applyIncafAuto,
      });
      return {
        Nombre: e.fullName,
        Tipo_Cuenta: e.hasErpAccount ? 'Usuario ERP' : 'Solo RRHH',
        Correo: e.email || '',
        DUI: e.dui || '',
        NIT: e.nit || '',
        ISSS: e.isssNumber || '',
        AFP: e.afpProvider || '',
        NUP: e.nupNumber || '',
        Fecha_Ingreso: e.hireDate || '',
        Sucursal: e.branchName || '',
        Departamento: e.department || '',
        Puesto: e.position || '',
        Jefe_Directo: e.managerName || '',
        Regimen: e.fiscalRegime,
        Salario_Base: Number(e.baseSalary || 0),
        ISSS_Patronal_7_5: cost.isssEmployer,
        AFP_Patronal_8_75: cost.afpEmployer,
        INCAF_1: cost.incafEmployer,
        Provision_Mensual_Ley: cost.totalMonthlyProvisions,
        Costo_Total_Empresa: cost.totalCompanyCost,
        Banco: e.bankName || '',
        Cuenta_Bancaria: e.bankAccount || '',
        Metodo_Pago: e.paymentMethod,
        Estado: e.status,
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Expedientes_RRHH');
    XLSX.writeFile(wb, `Expedientes_RRHH_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="p-4 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Users size={16} className="text-indigo-500" />
              Expediente 360° de Colaboradores (Datos Reales · Cero Demo)
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Unifica tus usuarios reales del ERP con colaboradores sin cuenta de sistema (bodegueros, motoristas, personal de tienda). Normativa MTPS/MH 2026.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={filtered.length === 0}
              onClick={handleExportExcel}
              className="h-8 rounded-xl text-xs font-bold gap-1.5"
            >
              <Download size={13} /> Exportar Excel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openNewHrOnlyEmployee}
              className="h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
            >
              <UserPlus size={13} /> Nuevo Colaborador (Solo RRHH)
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-3">
          {/* Filtros */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
            <div className="md:col-span-6 relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre, DUI, puesto, sucursal..."
                className="pl-9 h-9 text-xs rounded-xl"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-semibold"
              >
                <option value="ALL">Todas las sucursales</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-semibold"
              >
                <option value="ACTIVO">Solo Activos</option>
                <option value="INACTIVO">Solo Inactivos</option>
                <option value="ALL">Todos los estados</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 size={16} className="animate-spin text-indigo-500" /> Cargando colaboradores reales...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center space-y-2 border border-dashed border-border rounded-2xl">
              <Users size={28} className="mx-auto text-muted-foreground/40" />
              <p className="text-xs font-bold text-foreground">No hay colaboradores en esta vista</p>
              <p className="text-[11px] text-muted-foreground">
                Tus usuarios del ERP aparecen aquí automáticamente. También puedes registrar colaboradores sin cuenta de sistema arriba.
              </p>
            </div>
          ) : (
            <div className="border border-border rounded-xl overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead className="text-[10px] font-black uppercase">Colaborador</TableHead>
                    <TableHead className="text-[10px] font-black uppercase">Sucursal / Puesto</TableHead>
                    <TableHead className="text-[10px] font-black uppercase">Documentos SV</TableHead>
                    <TableHead className="text-[10px] font-black uppercase">Ingreso</TableHead>
                    <TableHead className="text-right text-[10px] font-black uppercase">Salario Base</TableHead>
                    <TableHead className="text-right text-[10px] font-black uppercase">Costo Empresa</TableHead>
                    <TableHead className="text-right text-[10px] font-black uppercase">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((emp) => {
                    const minWage = SV_2026_LEGAL_PARAMS.minimumWages[emp.wageSector]?.monthly || 408.8;
                    const belowMinWage =
                      emp.status === 'ACTIVO' &&
                      emp.fiscalRegime === 'PLANILLA' &&
                      emp.contractType === 'TIEMPO_COMPLETO' &&
                      emp.baseSalary > 0 &&
                      emp.baseSalary < minWage;
                    const fullCost = calculateSv2026FullCost({
                      grossSalary: emp.baseSalary,
                      frequency: 'MENSUAL',
                      fiscalRegime: emp.fiscalRegime,
                      applyIncaf: applyIncafAuto,
                    });
                    return (
                      <TableRow key={emp.id} className="text-xs">
                        <TableCell>
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <span>{emp.fullName}</span>
                            {emp.hasErpAccount ? (
                              <Badge variant="outline" className="text-[9px] border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                                ERP
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[9px] border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300">
                                Solo RRHH
                              </Badge>
                            )}
                          </div>
                          <div className="text-[10.5px] text-muted-foreground">
                            {emp.email || emp.phone || 'Sin contacto registrado'}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold flex items-center gap-1">
                            <Building2 size={11} className="text-muted-foreground" />
                            {emp.branchName || 'Sin sucursal'}
                          </div>
                          <div className="text-[10.5px] text-muted-foreground">
                            {emp.position || 'Puesto sin asignar'}
                            {emp.department ? ` · ${emp.department}` : ''}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-[10.5px]">
                          <div>DUI: {emp.dui || '—'}</div>
                          <div className="text-muted-foreground">
                            ISSS: {emp.isssNumber || '—'} · {emp.afpProvider || 'AFP'}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-[11px] whitespace-nowrap">
                          {emp.hireDate || <span className="text-amber-600 font-sans text-[10px]">Pendiente</span>}
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold whitespace-nowrap">
                          <div>${Number(emp.baseSalary || 0).toFixed(2)}</div>
                          <div className="text-[9.5px] font-sans text-muted-foreground">{emp.fiscalRegime}</div>
                          {belowMinWage && (
                            <div className="text-[9.5px] font-sans font-bold text-rose-600 flex items-center justify-end gap-0.5 mt-0.5">
                              <AlertTriangle size={10} /> Bajo mín. ${minWage.toFixed(2)}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono whitespace-nowrap">
                          <div className="font-black text-emerald-700 dark:text-emerald-400">
                            ${fullCost.totalCompanyCost.toFixed(2)}
                          </div>
                          <div className="text-[9.5px] text-muted-foreground">
                            Patrono: +${fullCost.totalEmployerTaxes.toFixed(2)}
                          </div>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setEditingRecord({ ...emp })}
                              className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold gap-1"
                            >
                              <Pencil size={11} /> Ficha
                            </Button>
                            {!emp.hasErpAccount && (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => handleDeleteHrOnly(emp)}
                                className="h-7 w-7 text-rose-500 hover:bg-rose-500/10"
                                title="Eliminar expediente Solo RRHH"
                              >
                                <Trash2 size={12} />
                              </Button>
                            )}
                          </div>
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

      {/* MODAL FICHA LABORAL 360° */}
      <Dialog open={Boolean(editingRecord)} onOpenChange={(o) => !o && setEditingRecord(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <UserCheck size={17} className="text-indigo-500" />
              Expediente Laboral 360° — {editingRecord?.fullName || 'Nuevo Colaborador'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Datos legales El Salvador (MTPS / ISSS / AFP / MH 2026). Al guardar se actualiza automáticamente la base salarial y prestaciones.
            </DialogDescription>
          </DialogHeader>

          {editingRecord && (
            <div className="space-y-4 py-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Nombre Completo *</Label>
                  <Input
                    value={editingRecord.fullName}
                    onChange={(e) => setEditingRecord({ ...editingRecord, fullName: e.target.value })}
                    className="h-9 mt-1 text-xs font-semibold"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Estado</Label>
                  <select
                    value={editingRecord.status}
                    onChange={(e) => setEditingRecord({ ...editingRecord, status: e.target.value as any })}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                  >
                    <option value="ACTIVO">ACTIVO</option>
                    <option value="INACTIVO">INACTIVO</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">DUI</Label>
                  <Input
                    value={editingRecord.dui || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, dui: e.target.value })}
                    placeholder="00000000-0"
                    className="h-9 mt-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">NIT</Label>
                  <Input
                    value={editingRecord.nit || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, nit: e.target.value })}
                    className="h-9 mt-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">N.° ISSS</Label>
                  <Input
                    value={editingRecord.isssNumber || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, isssNumber: e.target.value })}
                    className="h-9 mt-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">AFP / NUP</Label>
                  <div className="flex gap-1 mt-1">
                    <select
                      value={editingRecord.afpProvider || ''}
                      onChange={(e) => setEditingRecord({ ...editingRecord, afpProvider: e.target.value as any })}
                      className="h-9 rounded-lg border border-border bg-background px-1.5 text-[11px] font-semibold"
                    >
                      <option value="">AFP</option>
                      <option value="CONFIA">Confía</option>
                      <option value="CRECER">Crecer</option>
                      <option value="OTRA">Otra</option>
                    </select>
                    <Input
                      value={editingRecord.nupNumber || ''}
                      onChange={(e) => setEditingRecord({ ...editingRecord, nupNumber: e.target.value })}
                      placeholder="NUP"
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha de Ingreso (Aguinaldo/Vac.)</Label>
                  <Input
                    type="date"
                    value={editingRecord.hireDate || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, hireDate: e.target.value })}
                    className="h-9 mt-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Sucursal</Label>
                  <select
                    value={editingRecord.branchId || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, branchId: e.target.value || null })}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                  >
                    <option value="">Sin sucursal asignada</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Puesto</Label>
                  <Input
                    list="hr-job-positions-list"
                    value={editingRecord.position || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, position: e.target.value })}
                    placeholder="Ej. Vendedor, Bodeguero, Cajero..."
                    className="h-9 mt-1 text-xs"
                  />
                  <datalist id="hr-job-positions-list">
                    {jobPositions.map((pos) => (
                      <option key={pos} value={pos} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Departamento / Área</Label>
                  <Input
                    value={editingRecord.department || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, department: e.target.value })}
                    placeholder="Ej. Sala de Ventas, Bodega, Gerencia"
                    className="h-9 mt-1 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Jefe Inmediato</Label>
                  <Input
                    value={editingRecord.managerName || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, managerName: e.target.value })}
                    placeholder="Nombre del jefe directo"
                    className="h-9 mt-1 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Teléfono / Emergencia</Label>
                  <Input
                    value={editingRecord.phone || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, phone: e.target.value })}
                    placeholder="Tel. principal"
                    className="h-9 mt-1 text-xs"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-muted/30 border border-border grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Salario Base Mensual ($)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={editingRecord.baseSalary}
                    onChange={(e) => setEditingRecord({ ...editingRecord, baseSalary: parseFloat(e.target.value) || 0 })}
                    className="h-9 mt-1 font-mono font-black text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Régimen Fiscal</Label>
                  <select
                    value={editingRecord.fiscalRegime}
                    onChange={(e) => setEditingRecord({ ...editingRecord, fiscalRegime: e.target.value as HrFiscalRegime })}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    <option value="PLANILLA">Planilla (ISSS/AFP/ISR)</option>
                    <option value="FSE_10">Servicios Prof. (FSE 10%)</option>
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Tipo Contrato</Label>
                  <select
                    value={editingRecord.contractType}
                    onChange={(e) => setEditingRecord({ ...editingRecord, contractType: e.target.value as HrContractType })}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    <option value="TIEMPO_COMPLETO">Tiempo Completo</option>
                    <option value="MEDIO_TIEMPO">Medio Tiempo</option>
                    <option value="SERVICIOS_FSE">Servicios / Comisión</option>
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Sector Salario Mín. MTPS</Label>
                  <select
                    value={editingRecord.wageSector}
                    onChange={(e) => setEditingRecord({ ...editingRecord, wageSector: e.target.value as MinimumWageSector })}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold"
                  >
                    {Object.entries(SV_2026_LEGAL_PARAMS.minimumWages).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label} (${v.monthly.toFixed(2)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Método de Pago</Label>
                  <select
                    value={editingRecord.paymentMethod}
                    onChange={(e) => setEditingRecord({ ...editingRecord, paymentMethod: e.target.value as any })}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                  >
                    <option value="TRANSFERENCIA">Transferencia Bancaria</option>
                    <option value="EFECTIVO">Efectivo</option>
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Banco</Label>
                  <Input
                    value={editingRecord.bankName || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, bankName: e.target.value })}
                    placeholder="Ej. Agrícola, BAC, Davivienda"
                    className="h-9 mt-1 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Cuenta Bancaria</Label>
                  <Input
                    value={editingRecord.bankAccount || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, bankAccount: e.target.value })}
                    className="h-9 mt-1 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Contacto de Emergencia</Label>
                  <Input
                    value={editingRecord.emergencyContact || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, emergencyContact: e.target.value })}
                    placeholder="Nombre y teléfono familiar"
                    className="h-9 mt-1 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Observaciones</Label>
                  <Input
                    value={editingRecord.notes || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, notes: e.target.value })}
                    className="h-9 mt-1 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setEditingRecord(null)} className="rounded-xl">
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={handleSave}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black gap-1.5"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
              Guardar Expediente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
