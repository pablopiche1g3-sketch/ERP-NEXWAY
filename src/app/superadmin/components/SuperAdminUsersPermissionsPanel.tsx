'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  UserCheck,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import { isCompanyModuleVisible } from '@/lib/company-visibility';
import { isPlatformOwnerHiddenEmail } from '@/lib/session-operator';
import { getAuthHeadersClient } from '@/lib/mail/client-mail';
import { isAdminRole, ROLE_PERMISSIONS } from '@/supabase/use-user';
import { MODULE_CATALOG } from '@/app/management/components/UserAccessManagementTab';

interface SuperAdminUserItem {
  id: string;
  email: string;
  full_name: string;
  role: string;
  status: string;
  branch_id?: string | null;
  station_id?: string | null;
  warehouse_id?: string | null;
  allowed_modules: string[];
  allowed_tabs: string[];
}

export default function SuperAdminUsersPermissionsPanel() {
  const { toast } = useToast();
  const { isModuleAllowedByPlanOnly, companyVisibility, plan } = useTenantPlan();

  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<SuperAdminUserItem[]>([]);
  const [search, setSearch] = useState('');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [expandedModByUser, setExpandedModByUser] = useState<Record<string, string | null>>({});
  const [draftByUser, setDraftByUser] = useState<
    Record<string, { modules: string[]; tabs: string[] }>
  >({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/users/create', {
        method: 'GET',
        headers,
        cache: 'no-store',
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'No se pudieron cargar los usuarios.');
      }
      const rawList: any[] = Array.isArray(data?.users) ? data.users : [];
      const cleaned: SuperAdminUserItem[] = rawList
        .filter((u) => {
          const em = String(u?.email || '').toLowerCase().trim();
          return em && em !== 'caja1@nexway.sv' && !isPlatformOwnerHiddenEmail(em);
        })
        .map((u) => {
          const safeRole = String(u.role || 'cajero').toLowerCase().trim();
          const fallbackMods = isAdminRole(safeRole)
            ? MODULE_CATALOG.map((m) => m.id)
            : ROLE_PERMISSIONS[safeRole] || ['compras', 'management'];
          const mods =
            Array.isArray(u.allowed_modules) && u.allowed_modules.length > 0
              ? u.allowed_modules
              : Array.isArray(u.permissions?.modules) && u.permissions.modules.length > 0
              ? u.permissions.modules
              : fallbackMods;
          const tabs =
            Array.isArray(u.allowed_tabs) && u.allowed_tabs.length > 0
              ? u.allowed_tabs
              : Array.isArray(u.permissions?.tabs) && u.permissions.tabs.length > 0
              ? u.permissions.tabs
              : [];

          return {
            id: String(u.id),
            email: String(u.email),
            full_name: String(u.full_name || u.name || u.email),
            role: String(u.role || 'cajero'),
            status: String(u.status || 'ACTIVO').toUpperCase(),
            branch_id: u.branch_id ?? null,
            station_id: u.station_id ?? null,
            warehouse_id: u.warehouse_id ?? null,
            allowed_modules: mods,
            allowed_tabs: tabs,
          };
        });

      setUsers(cleaned);
      const nextDrafts: Record<string, { modules: string[]; tabs: string[] }> = {};
      cleaned.forEach((u) => {
        nextDrafts[u.id] = {
          modules: [...u.allowed_modules],
          tabs: [...u.allowed_tabs],
        };
      });
      setDraftByUser(nextDrafts);
      if (cleaned.length === 1) {
        setExpandedUserId((prev) => prev || cleaned[0].id);
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error cargando usuarios',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [users, search]);

  const getCompanyBlockReason = (modId: string): string | null => {
    if (!isModuleAllowedByPlanOnly(modId)) {
      return `Bloqueado por Plan ${plan.plan_code}`;
    }
    if (!isCompanyModuleVisible(companyVisibility, modId)) {
      return 'Oculto en Visibilidad';
    }
    return null;
  };

  const toggleUserModule = (userId: string, modId: string) => {
    const modDef = MODULE_CATALOG.find((m) => m.id === modId);
    const modTabKeys = modDef ? modDef.tabs.map((t) => `${modId}_${t.id}`) : [];

    setDraftByUser((prev) => {
      const cur = prev[userId] || { modules: [], tabs: [] };
      const hasMod = cur.modules.includes(modId);
      if (hasMod) {
        return {
          ...prev,
          [userId]: {
            modules: cur.modules.filter((m) => m !== modId),
            tabs: cur.tabs.filter((t) => !modTabKeys.includes(t)),
          },
        };
      }
      return {
        ...prev,
        [userId]: {
          modules: [...cur.modules, modId],
          tabs: Array.from(new Set([...cur.tabs, ...modTabKeys])),
        },
      };
    });
  };

  const toggleUserTab = (userId: string, modId: string, tabKey: string) => {
    setDraftByUser((prev) => {
      const cur = prev[userId] || { modules: [], tabs: [] };
      const hasTab = cur.tabs.includes(tabKey);
      if (hasTab) {
        return {
          ...prev,
          [userId]: {
            ...cur,
            tabs: cur.tabs.filter((t) => t !== tabKey),
          },
        };
      }
      return {
        ...prev,
        [userId]: {
          modules: cur.modules.includes(modId) ? cur.modules : [...cur.modules, modId],
          tabs: [...cur.tabs, tabKey],
        },
      };
    });
  };

  const handleSaveUserPermissions = async (u: SuperAdminUserItem) => {
    const draft = draftByUser[u.id];
    if (!draft) return;
    setSavingUserId(u.id);
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/users/create', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          target_user_id: u.id,
          email: u.email,
          full_name: u.full_name,
          role: u.role,
          branch_id: u.branch_id ?? null,
          station_id: u.station_id ?? null,
          warehouse_id: u.warehouse_id ?? null,
          status: u.status === 'INACTIVO' || u.status === 'SUSPENDED' ? 'INACTIVO' : 'ACTIVO',
          allowed_modules: draft.modules,
          allowed_tabs: draft.tabs,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'No se pudieron guardar los permisos del usuario.');
      }

      setUsers((prev) =>
        prev.map((item) =>
          item.id === u.id
            ? { ...item, allowed_modules: [...draft.modules], allowed_tabs: [...draft.tabs] }
            : item
        )
      );

      toast({
        title: `Permisos guardados para ${u.full_name}`,
        description: `${draft.modules.length} módulos y ${draft.tabs.length} pestañas actualizados.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error guardando permisos',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSavingUserId(null);
    }
  };

  return (
    <Card className="border shadow-md rounded-2xl bg-card overflow-hidden">
      <CardHeader className="bg-slate-900 text-white p-5 dark:bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-black uppercase tracking-tight">
              <Users className="text-indigo-400" size={20} />
              Usuarios Limitados y Permisos Desglosados por Persona
            </CardTitle>
            <CardDescription className="text-slate-400 text-xs mt-1">
              Visualiza exactamente a qué usuarios del cliente aplican las restricciones del Plan/Visibilidad y desglosa sus módulos y pestañas permitidas en 1 clic.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="border-indigo-400/50 bg-indigo-500/15 text-indigo-200 font-bold">
              {users.length} {users.length === 1 ? 'usuario registrado' : 'usuarios registrados'}
            </Badge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={loadUsers}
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
        <div className="relative max-w-md">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar usuario por nombre, correo o rol..."
            className="pl-9 h-9 text-xs rounded-xl"
          />
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center text-xs text-muted-foreground gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
            Cargando usuarios de esta empresa...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed text-center text-xs text-muted-foreground">
            No hay usuarios de cliente registrados todavía (crea uno en <strong>Gerencia → Control de Usuarios</strong> y aparecerá aquí automáticamente).
          </div>
        ) : (
          <div className="space-y-3">
            {filteredUsers.map((u) => {
              const draft = draftByUser[u.id] || {
                modules: u.allowed_modules,
                tabs: u.allowed_tabs,
              };
              const isExpanded = expandedUserId === u.id;
              const isUserAdmin = isAdminRole(u.role);
              const candidateMods = isUserAdmin
                ? MODULE_CATALOG.map((m) => m.id)
                : draft.modules;

              const effectiveVisibleMods = MODULE_CATALOG.filter(
                (m) => candidateMods.includes(m.id) && !getCompanyBlockReason(m.id)
              );
              const blockedByCompanyMods = MODULE_CATALOG.filter(
                (m) => candidateMods.includes(m.id) && Boolean(getCompanyBlockReason(m.id))
              );

              const hasUnsavedChanges =
                JSON.stringify([...draft.modules].sort()) !==
                  JSON.stringify([...u.allowed_modules].sort()) ||
                JSON.stringify([...draft.tabs].sort()) !==
                  JSON.stringify([...u.allowed_tabs].sort());

              return (
                <div
                  key={u.id}
                  className="rounded-xl border border-border bg-card overflow-hidden transition-all"
                >
                  {/* Cabecera del usuario */}
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-muted/20">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <UserCheck className="h-4 w-4 text-indigo-500 shrink-0" />
                        <span className="font-black text-sm text-foreground">{u.full_name}</span>
                        <span className="text-xs font-mono text-muted-foreground">{u.email}</span>
                        <Badge variant="secondary" className="text-[10px] uppercase font-bold">
                          {u.role}
                        </Badge>
                        <Badge
                          className={`text-[10px] ${
                            u.status === 'INACTIVO' || u.status === 'SUSPENDED'
                              ? 'bg-rose-600 text-white'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {u.status === 'INACTIVO' || u.status === 'SUSPENDED' ? 'SUSPENDIDO' : 'ACTIVO'}
                        </Badge>
                      </div>

                      {/* Resumen exacto: Qué SÍ ve vs Qué se le está limitando */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                          Ve al entrar ({effectiveVisibleMods.length}):
                        </span>
                        {effectiveVisibleMods.length === 0 ? (
                          <Badge variant="destructive" className="text-[10px]">
                            0 módulos visibles (revisar límites)
                          </Badge>
                        ) : (
                          effectiveVisibleMods.map((m) => (
                            <Badge
                              key={m.id}
                              variant="outline"
                              className="text-[10px] border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            >
                              {m.name}
                            </Badge>
                          ))
                        )}
                      </div>

                      {blockedByCompanyMods.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 flex items-center gap-1">
                            <ShieldAlert className="h-3 w-3" />
                            Limitados por Plan/Visibilidad ({blockedByCompanyMods.length}):
                          </span>
                          {blockedByCompanyMods.map((m) => (
                            <Badge
                              key={m.id}
                              variant="outline"
                              className="text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 line-through"
                            >
                              {m.name}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Badge variant="outline" className="text-[10px] font-bold">
                        {draft.tabs.length} pestañas asignadas
                      </Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant={isExpanded ? 'default' : 'outline'}
                        onClick={() => setExpandedUserId(isExpanded ? null : u.id)}
                        className="h-8 text-xs font-bold rounded-xl gap-1.5"
                      >
                        <Sliders className="h-3.5 w-3.5" />
                        {isExpanded ? 'Ocultar Desglose' : 'Desglosar Pestañas'}
                        {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                  </div>

                  {/* Matriz desglosada de Módulos y Pestañas para este usuario */}
                  {isExpanded && (
                    <div className="p-4 border-t border-border space-y-3 bg-background">
                      {isUserAdmin && (
                        <div className="p-2.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-[11px] text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
                          <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-500" />
                          <span>
                            Este usuario tiene rol <strong>{u.role}</strong>: verá todos los módulos que dejes encendidos en <strong>Plan</strong> y en el árbol <strong>Módulos, Pestañas y Subpestañas</strong>. Para restringirle módulos individuales distintos al resto de la empresa, asigna un rol operativo o apágalos en el árbol de la empresa.
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {MODULE_CATALOG.map((mod) => {
                          const isModChecked = draft.modules.includes(mod.id);
                          const blockReason = getCompanyBlockReason(mod.id);
                          const activeTabsCount = mod.tabs.filter((t) =>
                            draft.tabs.includes(`${mod.id}_${t.id}`)
                          ).length;
                          const isModOpen =
                            expandedModByUser[u.id] === mod.id ||
                            (expandedModByUser[u.id] === undefined && isModChecked);

                          return (
                            <div
                              key={mod.id}
                              className={`rounded-xl border transition-all ${
                                blockReason
                                  ? 'border-amber-500/30 bg-amber-500/[0.04]'
                                  : isModChecked
                                  ? 'border-indigo-500/40 bg-indigo-500/[0.04]'
                                  : 'border-border bg-muted/20 opacity-80'
                              }`}
                            >
                              <div className="p-2.5 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => toggleUserModule(u.id, mod.id)}
                                  className="flex items-center gap-2 text-left min-w-0 flex-1"
                                >
                                  <div
                                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                      isModChecked
                                        ? 'bg-indigo-600 border-indigo-600 text-white'
                                        : 'border-muted-foreground/40'
                                    }`}
                                  >
                                    {isModChecked && <CheckCircle2 className="h-3 w-3" />}
                                  </div>
                                  <span className="text-xs font-bold truncate">{mod.name}</span>
                                  {blockReason && (
                                    <Badge
                                      variant="outline"
                                      className="text-[9px] h-4 px-1.5 border-amber-500/40 text-amber-600 dark:text-amber-400 gap-0.5 shrink-0"
                                    >
                                      <Lock className="h-2.5 w-2.5" />
                                      {blockReason}
                                    </Badge>
                                  )}
                                </button>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[10px] font-mono text-muted-foreground">
                                    {activeTabsCount}/{mod.tabs.length}
                                  </span>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="h-6 w-6"
                                    onClick={() =>
                                      setExpandedModByUser((prev) => ({
                                        ...prev,
                                        [u.id]: isModOpen ? '__closed' : mod.id,
                                      }))
                                    }
                                  >
                                    {isModOpen ? (
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    )}
                                  </Button>
                                </div>
                              </div>

                              {isModOpen && (
                                <div className="px-2.5 pb-2.5 pt-1.5 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {mod.tabs.map((tab) => {
                                    const tabKey = `${mod.id}_${tab.id}`;
                                    const isTabChecked = draft.tabs.includes(tabKey);
                                    return (
                                      <button
                                        key={tabKey}
                                        type="button"
                                        onClick={() => toggleUserTab(u.id, mod.id, tabKey)}
                                        className={`p-1.5 rounded-lg border text-[10.5px] text-left flex items-center justify-between gap-1.5 transition-all ${
                                          isTabChecked
                                            ? 'bg-indigo-600/10 border-indigo-500/40 text-indigo-700 dark:text-indigo-300 font-bold'
                                            : 'bg-muted/30 border-border text-muted-foreground hover:text-foreground'
                                        }`}
                                      >
                                        <span className="truncate">{tab.name}</span>
                                        {isTabChecked ? (
                                          <CheckCircle2 className="h-3 w-3 text-indigo-500 shrink-0" />
                                        ) : (
                                          <span className="w-3 h-3 rounded-full border border-muted-foreground/40 shrink-0" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                        <span className="text-[11px] text-muted-foreground">
                          {hasUnsavedChanges
                            ? 'Tienes cambios pendientes de guardar para este usuario.'
                            : 'Permisos sincronizados con el servidor.'}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          disabled={savingUserId === u.id}
                          onClick={() => handleSaveUserPermissions(u)}
                          className="h-8 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white"
                        >
                          {savingUserId === u.id ? (
                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5 mr-1.5" />
                          )}
                          Guardar Permisos de {u.full_name}
                        </Button>
                      </div>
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
