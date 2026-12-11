"use client"

import * as React from "react"
import { Moon, Sun, Palette, Building2, Sparkles, Check, Monitor, Inbox } from "lucide-react"
import { useTheme } from "next-themes"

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
import { useInboxOptional } from "@/contexts/InboxContext"
import { isThreadClosed } from "@/lib/contextual-inbox"

export function ModeToggle() {
  const { theme, setTheme } = useTheme()
  const { uiStyle, setUiStyle } = useUiStyle()
  const inbox = useInboxOptional()

  const hasUrgent = Boolean(
    inbox?.visibleThreads?.some((t) => !isThreadClosed(t.status) && t.priority === "URGENTE")
  )
  const totalBadge = inbox?.totalActionableCount || 0
  const hasApproval = (inbox?.approvalsPendingCount || 0) > 0

  return (
    <div className="inline-flex items-center gap-2 shrink-0">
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