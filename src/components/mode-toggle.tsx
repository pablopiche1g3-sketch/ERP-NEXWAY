"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { Moon, Sun, Palette, Building2, Sparkles, Check, Monitor, Inbox, Type, MessageSquare, RefreshCw, Zap } from "lucide-react"
import { useTheme } from "next-themes"
import { useToast } from "@/hooks/use-toast"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useUiStyle } from "@/components/theme-provider"
import { ViewPreferencesPopover } from "@/components/ViewPreferencesPopover"
import { useDisplayPreferences } from "@/contexts/DisplayPreferencesContext"
import { useInboxOptional } from "@/contexts/InboxContext"
import { isThreadClosed, type InboxEntityType, type InboxTargetArea } from "@/lib/contextual-inbox"

function resolveModuleContext(pathname: string): {
  entityType: InboxEntityType
  entityId: string
  entityLabel: string
  entityRoute: string
  targetArea: InboxTargetArea
  shortName: string
} {
  const path = pathname || "/"
  if (path.startsWith("/billing")) {
    return {
      entityType: "MODULO_POS",
      entityId: "modulo-facturacion-pos",
      entityLabel: "Facturación y POS",
      entityRoute: "/billing",
      targetArea: "CAJA",
      shortName: "POS",
    }
  }
  if (path.startsWith("/logistica")) {
    return {
      entityType: "MODULO_LOGISTICA",
      entityId: "modulo-logistica-inventario",
      entityLabel: "Logística e Inventario",
      entityRoute: "/logistica",
      targetArea: "LOGISTICA",
      shortName: "Logística",
    }
  }
  if (path.startsWith("/compras")) {
    return {
      entityType: "MODULO_COMPRAS",
      entityId: "modulo-compras-proveedores",
      entityLabel: "Compras y Proveedores",
      entityRoute: "/compras",
      targetArea: "COMPRAS",
      shortName: "Compras",
    }
  }
  if (path.startsWith("/finanzas")) {
    return {
      entityType: "MODULO_FINANZAS",
      entityId: "modulo-finanzas-tesoreria",
      entityLabel: "Finanzas, CXC y CXP",
      entityRoute: "/finanzas",
      targetArea: "TESORERIA",
      shortName: "Finanzas",
    }
  }
  if (path.startsWith("/accounting")) {
    return {
      entityType: "MODULO_CONTABILIDAD",
      entityId: "modulo-contabilidad",
      entityLabel: "Contabilidad y Reportes",
      entityRoute: "/accounting",
      targetArea: "CONTABILIDAD",
      shortName: "Contabilidad",
    }
  }
  if (path.startsWith("/crm")) {
    return {
      entityType: "MODULO_CRM",
      entityId: "modulo-crm-comercial",
      entityLabel: "CRM Comercial",
      entityRoute: "/crm",
      targetArea: "CRM",
      shortName: "CRM",
    }
  }
  if (path.startsWith("/directorio")) {
    return {
      entityType: "MODULO_DIRECTORIO",
      entityId: "modulo-directorio",
      entityLabel: "Directorio (Clientes / Proveedores)",
      entityRoute: "/directorio",
      targetArea: "ADMINISTRACION",
      shortName: "Directorio",
    }
  }
  if (path.startsWith("/management")) {
    return {
      entityType: "MODULO_GERENCIA",
      entityId: "modulo-gerencia",
      entityLabel: "Gerencia y Control",
      entityRoute: "/management",
      targetArea: "GERENCIA",
      shortName: "Gerencia",
    }
  }
  if (path.startsWith("/institutional")) {
    return {
      entityType: "MODULO_INSTITUCIONAL",
      entityId: "modulo-institucional",
      entityLabel: "Módulo Institucional",
      entityRoute: "/institutional",
      targetArea: "ADMINISTRACION",
      shortName: "Institucional",
    }
  }
  return {
    entityType: "MODULO_INICIO",
    entityId: "modulo-dashboard-inicio",
    entityLabel: "Dashboard Principal",
    entityRoute: "/",
    targetArea: "GERENCIA",
    shortName: "Inicio",
  }
}

export function ModeToggle() {
  const pathname = usePathname()
  const router = useRouter()
  const { toast } = useToast()
  const { theme, setTheme } = useTheme()
  const { uiStyle, setUiStyle } = useUiStyle()
  const { liteMode, toggleLiteMode } = useDisplayPreferences()
  const inbox = useInboxOptional()
  const [refreshing, setRefreshing] = React.useState(false)
  const moduleCtx = React.useMemo(() => resolveModuleContext(pathname || "/"), [pathname])

  const handleGlobalRefresh = () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("nexway:global-refresh"))
        window.dispatchEvent(new Event("nexway:inventory-updated"))
        window.dispatchEvent(new Event("nexway:procurement-updated"))
        window.dispatchEvent(new Event("nexway:orders-updated"))
        window.dispatchEvent(new Event("nexway:bms-sync"))
      }
      router.refresh()
      toast({
        title: "Información actualizada ✓",
        description: `Se sincronizaron los datos más recientes de ${moduleCtx.shortName}.`,
      })
    } finally {
      setTimeout(() => setRefreshing(false), 750)
    }
  }
  const moduleThreadCount = inbox
    ? inbox.getEntityThreadCount(moduleCtx.entityType, moduleCtx.entityId)
    : 0

  const hasUrgent = Boolean(
    inbox?.visibleThreads?.some((t) => !isThreadClosed(t.status) && t.priority === "URGENTE")
  )
  const totalBadge = inbox?.totalActionableCount || 0
  const hasApproval = (inbox?.approvalsPendingCount || 0) > 0

  return (
    <div className="inline-flex items-center gap-1.5 sm:gap-2 shrink-0">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleGlobalRefresh}
        disabled={refreshing}
        title={`Actualizar datos de ${moduleCtx.entityLabel}`}
        className="h-9 rounded-full shadow-sm bg-background border-border hover:bg-accent text-foreground gap-1.5 px-2.5 sm:px-3 text-xs font-bold transition-all"
      >
        <RefreshCw className={`h-[0.95rem] w-[0.95rem] shrink-0 text-emerald-600 dark:text-emerald-400 ${refreshing ? "animate-spin" : ""}`} />
        <span className="hidden md:inline">Actualizar</span>
      </Button>
      {inbox && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            inbox.openEntityThread({
              category: "CONSULTA",
              entityType: moduleCtx.entityType,
              entityId: moduleCtx.entityId,
              entityLabel: moduleCtx.entityLabel,
              entityRoute: moduleCtx.entityRoute,
              targetArea: moduleCtx.targetArea,
            })
          }
          title={`Enviar mensaje o ver historial de ${moduleCtx.entityLabel}`}
          className={`h-9 rounded-full shadow-sm transition-all relative gap-1.5 px-2.5 sm:px-3 text-xs font-bold ${
            moduleThreadCount > 0
              ? "bg-indigo-500/15 border-indigo-500/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/25"
              : "bg-background border-border hover:bg-accent text-foreground"
          }`}
        >
          <MessageSquare className="h-[1rem] w-[1rem] shrink-0" />
          <span className="hidden sm:inline max-w-[110px] truncate">{moduleCtx.shortName}</span>
          {moduleThreadCount > 0 && (
            <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-indigo-600 text-white text-[9.5px] font-black leading-none inline-flex items-center justify-center">
              {moduleThreadCount > 99 ? "99+" : moduleThreadCount}
            </span>
          )}
        </Button>
      )}
      {inbox && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => inbox.openInbox()}
          title={
            totalBadge > 0
              ? `Mi Buzón (${totalBadge} pendiente${totalBadge === 1 ? "" : "s"})`
              : "Mi Buzón — Aprobaciones, Bodega y Consultas"
          }
          className={`rounded-full shadow-sm transition-all relative ${
            hasUrgent || hasApproval
              ? "bg-amber-500/15 border-amber-500/50 text-amber-600 dark:text-amber-300 hover:bg-amber-500/25"
              : totalBadge > 0
              ? "bg-primary/10 border-primary/40 text-primary hover:bg-primary/15"
              : "bg-background border-border hover:bg-accent text-foreground"
          }`}
        >
          <Inbox className="h-[1.1rem] w-[1.1rem]" />
          {hasUrgent && (
            <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-rose-500 animate-ping" />
          )}
          {totalBadge > 0 && (
            <span
              className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[9.5px] font-black leading-none flex items-center justify-center shadow-sm ${
                hasUrgent || hasApproval
                  ? "bg-rose-600 text-white"
                  : "bg-primary text-primary-foreground"
              }`}
            >
              {totalBadge > 99 ? "99+" : totalBadge}
            </span>
          )}
          <span className="sr-only">Abrir Mi Buzón</span>
        </Button>
      )}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const nextState = !liteMode
          toggleLiteMode()
          toast({
            title: nextState ? "Modo Ligero activado ⚡" : "Efectos visuales restaurados ✨",
            description: nextState
              ? "Se desactivaron transparencias, desenfoques y animaciones en esta computadora para máximo rendimiento."
              : "Se restauraron las transparencias y animaciones normales en esta computadora.",
          })
        }}
        title={
          liteMode
            ? "Modo Ligero ACTIVO (sin efectos pesados) — clic para restaurar efectos"
            : "Activar Modo Ligero para computadoras lentas (quita desenfoques, sombras y animaciones)"
        }
        className={`h-9 rounded-full shadow-sm transition-all gap-1.5 px-2.5 sm:px-3 text-xs font-bold ${
          liteMode
            ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25"
            : "bg-background border-border hover:bg-accent text-foreground"
        }`}
      >
        <Zap className={`h-3.5 w-3.5 shrink-0 ${liteMode ? "text-emerald-600 dark:text-emerald-400 fill-emerald-500/30" : "text-amber-500"}`} />
        <span className="hidden lg:inline">{liteMode ? "Ligero ON" : "Ligero"}</span>
      </Button>

      <ViewPreferencesPopover />

      <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          title="Tema y estilo visual"
          className="rounded-full shadow-sm bg-background border-border hover:bg-accent transition-all relative overflow-hidden group"
        >
          <Palette className="h-[1.2rem] w-[1.2rem] text-tint-text transition-all" />
          <span className="sr-only">Cambiar tema y estilo visual</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="rounded-2xl mt-2 w-60 p-1.5">
        <DropdownMenuLabel className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 py-1.5">
          Estilo Visual
        </DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => setUiStyle("coral")}
          className="rounded-xl cursor-pointer flex items-center justify-between gap-2 py-2"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-3.5 h-3.5 rounded-full bg-[#F4603E] ring-2 ring-[#F4603E]/25 shrink-0" />
            <div className="flex flex-col leading-tight">
              <span className="text-xs font-bold">Coral Studio</span>
              <span className="text-[10px] text-muted-foreground">Minimalista coral y grafito</span>
            </div>
          </div>
          {uiStyle === "coral" && <Check size={14} className="text-primary shrink-0" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setUiStyle("empresarial")}
          className="rounded-xl cursor-pointer flex items-center justify-between gap-2 py-2"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Building2 size={15} className="text-primary shrink-0" />
            <div className="flex flex-col leading-tight">
              <span className="text-xs font-bold">Empresarial</span>
              <span className="text-[10px] text-muted-foreground">Sobrio y ejecutivo</span>
            </div>
          </div>
          {uiStyle === "empresarial" && <Check size={14} className="text-primary shrink-0" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setUiStyle("moderno")}
          className="rounded-xl cursor-pointer flex items-center justify-between gap-2 py-2"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles size={15} className="text-indigo-500 shrink-0" />
            <div className="flex flex-col leading-tight">
              <span className="text-xs font-bold">NexWay Moderno</span>
              <span className="text-[10px] text-muted-foreground">Estilo original</span>
            </div>
          </div>
          {uiStyle === "moderno" && <Check size={14} className="text-indigo-500 shrink-0" />}
        </DropdownMenuItem>

        <DropdownMenuSeparator className="my-1.5" />

        <DropdownMenuLabel className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 py-1.5">
          Luminosidad
        </DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => setTheme("light")}
          className="rounded-xl cursor-pointer flex items-center justify-between"
        >
          <span className="flex items-center text-xs font-medium">
            <Sun size={14} className="mr-2" /> Modo Claro
          </span>
          {theme === "light" && <Check size={13} className="text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme("dark")}
          className="rounded-xl cursor-pointer flex items-center justify-between"
        >
          <span className="flex items-center text-xs font-medium">
            <Moon size={14} className="mr-2" /> Modo Noche
          </span>
          {theme === "dark" && <Check size={13} className="text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme("system")}
          className="rounded-xl cursor-pointer flex items-center justify-between"
        >
          <span className="flex items-center text-xs font-medium">
            <Monitor size={14} className="mr-2" /> Sistema
          </span>
          {theme === "system" && <Check size={13} className="text-primary" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </div>
  )
}