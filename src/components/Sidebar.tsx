'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  ShoppingCart, 
  Truck, 
  BarChart3, 
  Building2, 
  CalendarClock, 
  Building, 
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Package,
  LogOut,
  Crown,
  Inbox,
  Bug,
  Users
} from 'lucide-react';
import { useUser, getTenantName, ROLE_PERMISSIONS, canViewAllBranches } from '@/supabase/use-user';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import { useInbox } from '@/contexts/InboxContext';
import { Button } from '@/components/ui/button';
import { useUiStyle } from '@/components/theme-provider';
import { supabase, performSecureLogout } from '@/supabase/client';
import { releaseCurrentDeviceSeat } from '@/lib/device-sessions';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

interface SidebarItem {
  id: string;
  title: string;
  path: string;
  icon: React.ReactNode;
}

interface SidebarProps {
  isCollapsed: boolean;
  onToggle: () => void;
}

export function Sidebar({ isCollapsed, onToggle }: SidebarProps) {
  const pathname = usePathname();
  const { user, role, isAdmin, branchId: userAssignedBranchId, permissions } = useUser();
  const canSwitchBranches = canViewAllBranches(role, permissions);
  const isBranchLocked = !canSwitchBranches && Boolean(userAssignedBranchId);
  const { isModuleAllowed, isSuperAdmin, singleStoreMode } = useTenantPlan();
  const { openInbox, totalActionableCount, unreadCount } = useInbox();
  const { uiStyle } = useUiStyle();
  const isEnterprise = uiStyle === 'empresarial' || uiStyle === 'coral';
  const activeTenant = getTenantName();

  const [branches, setBranches] = useState<any[]>([]);
  const [activeBranch, setActiveBranch] = useState<string>('');

  useEffect(() => {
    const fetchBranches = async () => {
      try {
        const { data } = await supabase.from('branches').select('*').order('name');
        if (data) {
          // Aislamiento estricto: usuarios sin permiso multi-sucursal solo ven su propia sucursal
          const scopedBranches =
            !canSwitchBranches && userAssignedBranchId
              ? data.filter((b: any) => b.id === userAssignedBranchId)
              : data;
          setBranches(scopedBranches.length > 0 ? scopedBranches : data);

          if (!canSwitchBranches && userAssignedBranchId && data.some((b: any) => b.id === userAssignedBranchId)) {
            setActiveBranch(userAssignedBranchId);
            localStorage.setItem('active_branch_id', userAssignedBranchId);
            const name = data.find((b: any) => b.id === userAssignedBranchId)?.name || '';
            localStorage.setItem('active_branch_name', name);
            return;
          }

          const storedBranch = localStorage.getItem('active_branch_id');
          if (storedBranch && data.some((b: any) => b.id === storedBranch)) {
            setActiveBranch(storedBranch);
          } else {
            // Intentar obtener de perfil de usuario
            const { data: profile } = await supabase
              .from('profiles')
              .select('branch_id')
              .eq('id', user?.id)
              .maybeSingle();
            if (profile?.branch_id && data.some((b: any) => b.id === profile.branch_id)) {
              setActiveBranch(profile.branch_id);
              localStorage.setItem('active_branch_id', profile.branch_id);
              const name = data.find((b: any) => b.id === profile.branch_id)?.name || '';
              localStorage.setItem('active_branch_name', name);
            } else if (data.length > 0) {
              setActiveBranch(data[0].id);
              localStorage.setItem('active_branch_id', data[0].id);
              localStorage.setItem('active_branch_name', data[0].name);
            }
          }
        }
      } catch (err) {
        console.error('Error fetching branches in sidebar:', err);
      }
    };
    if (user) fetchBranches();
  }, [user]);

  const handleBranchChange = (branchId: string) => {
    if (isBranchLocked) return;
    setActiveBranch(branchId);
    localStorage.setItem('active_branch_id', branchId);
    const branchName = branches.find((b: any) => b.id === branchId)?.name || '';
    localStorage.setItem('active_branch_name', branchName);
    window.dispatchEvent(new Event('branchChanged'));
  };

  const menuItems: SidebarItem[] = [
    { id: 'billing', title: 'Facturación', path: '/billing', icon: <ShoppingCart size={18} className="text-sky-500 dark:text-sky-400 drop-shadow-[0_0_6px_rgba(56,189,248,0.65)]" /> },
    { id: 'directorio', title: 'Directorio Comercial', path: '/directorio', icon: <Building2 size={18} className="text-indigo-500 dark:text-indigo-400 drop-shadow-[0_0_6px_rgba(129,140,248,0.65)]" /> },
    { id: 'logistica', title: 'Logística de Stock', path: '/logistica', icon: <Package size={18} className="text-rose-500 dark:text-rose-400 drop-shadow-[0_0_6px_rgba(251,113,133,0.65)]" /> },
    { id: 'compras', title: 'Abastecimiento', path: '/compras', icon: <Truck size={18} className="text-emerald-500 dark:text-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.65)]" /> },
    { id: 'finanzas', title: 'Finanzas y Créditos', path: '/finanzas', icon: <CalendarClock size={18} className="text-amber-500 dark:text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.65)]" /> },
    { id: 'rrhh', title: 'Recursos Humanos', path: '/rrhh', icon: <Users size={18} className="text-teal-500 dark:text-teal-400 drop-shadow-[0_0_6px_rgba(20,184,166,0.65)]" /> },
    { id: 'institutional', title: 'Institucional', path: '/institutional', icon: <Building size={18} className="text-cyan-500 dark:text-cyan-400 drop-shadow-[0_0_6px_rgba(34,211,238,0.6)]" /> },
    { id: 'crm', title: 'CRM Comercial', path: '/crm', icon: <Sparkles size={18} className="text-amber-400 drop-shadow-[0_0_6px_rgba(245,158,11,0.8)]" /> },
    { id: 'accounting', title: 'Contabilidad', path: '/accounting', icon: <BarChart3 size={18} className="text-blue-500 dark:text-blue-400 drop-shadow-[0_0_6px_rgba(96,165,250,0.65)]" /> },
    { id: 'management', title: 'Gerencia', path: '/management', icon: <ShieldCheck size={18} className="text-violet-500 dark:text-violet-400 drop-shadow-[0_0_6px_rgba(167,139,250,0.65)]" /> },
  ];

  // Permissions checking helper (Plan Feature Flags + Role Permissions)
  const filteredMenuItems = menuItems.filter(item => {
    // 1. Respetar los módulos activados en el Plan / Visibilidad (Super Admin siempre ve todos)
    if (!isModuleAllowed(item.id)) return false;

    // 2. Super Admin, Admin o Gerencia ven todo lo habilitado por el plan
    const safeRole = role ? role.toLowerCase().trim() : 'pedidos';
    if (
      isSuperAdmin ||
      isAdmin ||
      safeRole === 'gerencia' ||
      safeRole === 'gerente' ||
      safeRole === 'administrador' ||
      safeRole === 'admin'
    ) {
      return true;
    }

    // 3. Si el usuario tiene módulos personalizados asignados al crear/editarlo, respetarlos SIEMPRE
    if (permissions && Array.isArray(permissions.modules) && permissions.modules.length > 0) {
      return permissions.modules.includes(item.id);
    }

    // 4. Fallback por rol base si no tiene módulos personalizados explícitos
    const allowed = ROLE_PERMISSIONS[safeRole] || ROLE_PERMISSIONS['pedidos'];
    return allowed.includes(item.id);
  });

  const handleSignOut = async () => {
    await releaseCurrentDeviceSeat();
    await performSecureLogout();
  };

  const ROLE_LABELS: Record<string, string> = {
    admin: 'Administrador',
    administrador: 'Administrador',
    gerencia: 'Gerencia',
    gerente: 'Gerencia',
    encargado: 'Encargado',
    sub_encargado: 'Sub Encargado',
    cajero: 'Cajero',
    vendedor: 'Vendedor',
    bodeguero: 'Bodeguero',
    motociclista: 'Motociclista',
    pedidos: 'Pedidos',
  };

  const formatRoleLabel = (rawRole?: string | null) => {
    const key = (rawRole || '').toLowerCase().trim();
    if (!key) return 'Personal';
    if (ROLE_LABELS[key]) return ROLE_LABELS[key];
    return key
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (l) => l.toUpperCase());
  };

  return (
    <aside className={`print:hidden bg-card text-foreground flex flex-col h-screen border-r border-border select-none shrink-0 font-body transition-[width] duration-200 ease-in-out will-change-[width] shadow-sm ${
      isCollapsed ? 'w-20' : 'w-64'
    }`}>
      {/* Brand Header al Estilo Mockup */}
      {!isCollapsed ? (
        <>
          <div className="p-6 flex items-center justify-between border-b border-border">
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-lg tracking-wider font-headline relative transition-transform duration-200 ${
                isEnterprise
                  ? 'bg-primary text-primary-foreground shadow-none'
                  : 'bg-gradient-to-tr from-blue-600 to-indigo-500 text-white shadow-md shadow-indigo-500/10 group-hover:scale-105'
              }`}>
                <div className="w-4 h-4 rounded-full border-2 border-current/90 flex items-center justify-center">
                  <div className={`w-1.5 h-1.5 rounded-full bg-current/90 ${isEnterprise ? '' : 'animate-pulse'}`}></div>
                </div>
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-black text-foreground tracking-wide font-headline">NexWay ERP</span>
                {activeTenant && (
                  <span className={`text-[9px] font-black uppercase tracking-widest mt-0.5 ${
                    isEnterprise ? 'text-primary' : 'text-indigo-600 dark:text-indigo-400'
                  }`}>
                    {activeTenant}
                  </span>
                )}
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggle}
              className="h-8 w-8 text-muted-foreground hover:text-foreground rounded-xl hover:bg-accent active:scale-95 transition-colors"
              title="Colapsar menú"
            >
              <ChevronLeft size={16} />
            </Button>
          </div>
          {!singleStoreMode && (
            <div className="px-6 py-3 border-b border-border space-y-1.5 animate-in fade-in duration-200 shrink-0">
              <div className={`text-[9px] font-black uppercase tracking-widest px-0.5 flex items-center justify-between ${
                isEnterprise ? 'text-primary' : 'text-indigo-600 dark:text-indigo-400'
              }`}>
                <span>Sucursal Activa</span>
                {isBranchLocked && (
                  <span className="text-[8px] font-black text-amber-500 uppercase">Asignada 🔒</span>
                )}
              </div>
              <Select value={activeBranch} onValueChange={handleBranchChange} disabled={isBranchLocked}>
                <SelectTrigger
                  title={isBranchLocked ? 'Sucursal asignada por el administrador (bloqueada)' : 'Cambiar sucursal activa'}
                  className="h-9 w-full bg-accent/40 border border-border hover:bg-accent rounded-xl text-xs font-bold text-foreground flex items-center justify-between transition-colors focus:ring-0 focus:ring-offset-0 disabled:opacity-80 disabled:cursor-not-allowed"
                >
                  <div className="flex items-center gap-2 truncate">
                    <Building size={14} className={`${isEnterprise ? 'text-primary' : 'text-indigo-600 dark:text-indigo-400'} shrink-0`} />
                    <SelectValue placeholder="Seleccionar sucursal..." />
                  </div>
                </SelectTrigger>
                <SelectContent className="bg-popover border-border rounded-xl shadow-2xl">
                  {branches.map(b => (
                    <SelectItem key={b.id} value={b.id} className="text-xs font-semibold focus:bg-accent focus:text-accent-foreground">{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="p-4 flex flex-col items-center border-b border-border gap-3 shrink-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-lg tracking-wider font-headline ${
              isEnterprise
                ? 'bg-primary text-primary-foreground shadow-none'
                : 'bg-gradient-to-tr from-blue-600 to-indigo-500 text-white shadow-md shadow-indigo-500/10'
            }`}>
              <div className="w-4 h-4 rounded-full border-2 border-current/90 flex items-center justify-center">
                <div className="w-1.5 h-1.5 rounded-full bg-current/90"></div>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggle}
              className="h-7 w-7 text-muted-foreground hover:text-foreground rounded-xl hover:bg-accent active:scale-95 transition-colors"
              title="Expandir menú"
            >
              <ChevronRight size={15} />
            </Button>
          </div>
          {!singleStoreMode && (
            <div className={`py-2.5 border-b border-border flex justify-center animate-in fade-in duration-200 shrink-0 ${
              isEnterprise ? 'text-primary' : 'text-indigo-600 dark:text-indigo-400'
            }`} title={branches.find(b => b.id === activeBranch)?.name || 'Sucursal'}>
              <Building size={18} />
            </div>
          )}
        </>
      )}

      {/* Main Navigation Links */}
      <TooltipProvider delayDuration={120}>
      <nav className={`flex-1 overflow-y-auto px-4 py-6 space-y-1.5 no-scrollbar ${isCollapsed ? 'px-3' : 'px-4'}`}>
        {!isCollapsed && (
          <div className="text-[9px] font-black uppercase text-slate-400 tracking-widest px-3 mb-3">
            Módulos
          </div>
        )}
        
        <Tooltip>
          <TooltipTrigger asChild>
            <Link 
              href="/" 
              title={isCollapsed ? "Inicio" : undefined}
              className={`flex items-center rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 group ${
                isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
              } ${
                pathname === '/' 
                  ? isEnterprise
                    ? 'bg-primary/10 border border-primary/20 text-primary dark:text-foreground font-bold shadow-none'
                    : 'bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-white font-bold shadow-sm' 
                  : 'hover:bg-accent text-muted-foreground hover:text-foreground'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className={`transition-all duration-200 ${
                  pathname === '/' 
                    ? isEnterprise
                      ? 'text-primary'
                      : 'text-indigo-600 dark:text-indigo-400 scale-105' 
                    : 'text-muted-foreground group-hover:text-foreground'
                }`}>
                  <Building size={18} />
                </span>
                {!isCollapsed && (
                  <span className={`transition-all duration-200 ${
                    pathname === '/' 
                      ? isEnterprise
                        ? 'text-foreground font-bold'
                        : 'text-indigo-900 dark:text-white font-black' 
                      : 'text-muted-foreground group-hover:text-foreground'
                  }`}>
                    Inicio
                  </span>
                )}
              </div>
              {!isCollapsed && pathname !== '/' && (
                <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground translate-x-[-4px] group-hover:translate-x-0" />
              )}
            </Link>
          </TooltipTrigger>
          {isCollapsed && (
            <TooltipContent side="right" className="text-xs font-bold">
              Inicio
            </TooltipContent>
          )}
        </Tooltip>

        {filteredMenuItems.map((item) => {
          const isActive = pathname === item.path || pathname.startsWith(item.path + '/');
          return (
            <Tooltip key={item.id}>
              <TooltipTrigger asChild>
                <Link 
                  href={item.path}
                  title={isCollapsed ? item.title : undefined}
                  className={`flex items-center rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 group ${
                    isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  } ${
                    isActive 
                      ? isEnterprise
                        ? 'bg-primary/10 border border-primary/20 text-primary dark:text-foreground font-bold shadow-none'
                        : 'bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-white font-bold shadow-sm' 
                      : 'hover:bg-accent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`transition-all duration-200 ${
                      isActive 
                        ? isEnterprise
                          ? 'text-primary'
                          : 'text-indigo-600 dark:text-indigo-400 scale-105' 
                        : 'text-muted-foreground group-hover:text-foreground'
                    }`}>
                      {item.icon}
                    </span>
                    {!isCollapsed && (
                      <span className={`truncate transition-all duration-200 ${
                        isActive 
                          ? isEnterprise
                            ? 'text-foreground font-bold'
                            : 'text-indigo-900 dark:text-white font-black' 
                          : 'text-muted-foreground group-hover:text-foreground'
                      }`}>
                        {item.title}
                      </span>
                    )}
                  </div>
                  
                  {!isCollapsed && !isActive && (
                    <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-all text-muted-foreground translate-x-[-4px] group-hover:translate-x-0" />
                  )}
                </Link>
              </TooltipTrigger>
              {isCollapsed && (
                <TooltipContent side="right" className="text-xs font-bold">
                  {item.title}
                </TooltipContent>
              )}
            </Tooltip>
          );
        })}
      </nav>
      </TooltipProvider>

      {/* Acceso directo al Centro Global Mi Buzón */}
      <div className={isCollapsed ? 'px-2 pb-2' : 'px-3 pb-2'}>
        <button
          type="button"
          onClick={() => openInbox()}
          title="Mi Buzón (Aprobaciones, Bodega y Consultas)"
          className={`w-full flex items-center rounded-xl text-xs font-bold transition-all border ${
            isCollapsed ? 'justify-center p-2.5 relative' : 'justify-between px-3 py-2'
          } ${
            totalActionableCount > 0
              ? 'border-primary/35 bg-primary/10 text-primary hover:bg-primary/15'
              : 'border-border/70 bg-muted/30 text-muted-foreground hover:text-foreground hover:bg-accent'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Inbox size={15} className="shrink-0" />
            {!isCollapsed && <span className="truncate">Mi Buzón</span>}
          </span>
          {totalActionableCount > 0 && (
            <span
              className={`${
                isCollapsed ? 'absolute -top-1 -right-1' : ''
              } px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground text-[9px] font-black leading-none`}
            >
              {totalActionableCount > 99 ? '99+' : totalActionableCount}
            </span>
          )}
          {totalActionableCount === 0 && unreadCount > 0 && !isCollapsed && (
            <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
          )}
        </button>
      </div>

      {/* Acceso discreto para reportar errores / soporte técnico (Ctrl + Alt + F) */}
      <div className={isCollapsed ? 'px-2 pb-2' : 'px-3 pb-2'}>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('open-nexway-feedback'))}
          title="Reportar error o falla técnica (Ctrl + Alt + F)"
          className={`w-full flex items-center rounded-xl text-xs font-bold transition-all border border-rose-500/20 bg-rose-500/5 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 hover:border-rose-500/35 ${
            isCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
          }`}
        >
          <Bug size={15} className="text-rose-500 shrink-0" />
          {!isCollapsed && <span className="truncate">Reportar Error</span>}
        </button>
      </div>

      {/* Acceso discreto exclusivo de Super Admin (solo visible si SUPER_ADMIN_EMAILS lo autoriza en servidor) */}
      {isSuperAdmin && (
        <div className={isCollapsed ? 'px-2 pb-2' : 'px-3 pb-2'}>
          <Link
            href="/superadmin"
            title="Panel Super Admin (Plataforma)"
            className={`flex items-center rounded-xl text-xs font-bold transition-all border ${
              isCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
            } ${
              pathname.startsWith('/superadmin')
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                : 'border-amber-500/20 bg-amber-500/5 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15'
            }`}
          >
            <Crown size={15} className="text-amber-500 shrink-0" />
            {!isCollapsed && <span className="truncate">Super Admin</span>}
          </Link>
        </div>
      )}

      {/* Profile Card / Sign Out */}
      {isCollapsed ? (
        <div className="p-3 flex flex-col items-center gap-3 bg-muted/40 border-t border-border">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black uppercase text-xs border ${
            isEnterprise
              ? 'bg-primary/10 text-primary border-primary/20'
              : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/20'
          }`} title={user?.email || 'Usuario'}>
            {user?.email?.slice(0, 2) || 'US'}
          </div>
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={handleSignOut}
            className="h-8 w-8 text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 rounded-xl shrink-0"
            title="Cerrar sesión"
          >
            <LogOut size={15} />
          </Button>
        </div>
      ) : (
        <div className="p-4 bg-muted/40 border-t border-border flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black uppercase text-xs border ${
              isEnterprise
                ? 'bg-primary/10 text-primary border-primary/20'
                : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/20'
            }`}>
              {user?.email?.slice(0, 2) || 'US'}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-foreground truncate leading-tight select-all">
                {user?.email?.split('@')[0] || 'Usuario'}
              </span>
              <span className="text-[9px] font-black uppercase text-muted-foreground mt-0.5 truncate tracking-wider">
                {formatRoleLabel(role)}
              </span>
            </div>
          </div>

          <Button 
            variant="ghost" 
            size="icon" 
            onClick={handleSignOut}
            className="h-8 w-8 text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 rounded-xl shrink-0"
            title="Cerrar sesión"
          >
            <LogOut size={15} />
          </Button>
        </div>
      )}
    </aside>
  );
}
