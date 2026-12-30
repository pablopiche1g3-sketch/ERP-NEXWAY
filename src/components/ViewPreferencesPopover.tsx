'use client';

import React from 'react';
import {
  Maximize2,
  Minimize2,
  Monitor,
  PanelLeftClose,
  RotateCcw,
  Rows3,
  Rows4,
  SlidersHorizontal,
  Type,
  Expand,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import {
  useDisplayPreferences,
  type TableDensityOption,
  type UiScaleOption,
} from '@/contexts/DisplayPreferencesContext';

const SCALE_ITEMS: Array<{ value: UiScaleOption; pct: string; label: string }> = [
  { value: 'compact', pct: '85%', label: 'Compacto' },
  { value: 'normal', pct: '100%', label: 'Normal' },
  { value: 'large', pct: '115%', label: 'Grande' },
];

const DENSITY_ITEMS: Array<{ value: TableDensityOption; label: string; icon: React.ReactNode }> = [
  { value: 'dense', label: 'Compacta', icon: <Rows4 size={13} /> },
  { value: 'comfortable', label: 'Cómoda', icon: <Rows3 size={13} /> },
];

export function ViewPreferencesPopover() {
  const {
    uiScale,
    tableDensity,
    sidebarCollapsed,
    fullWidth,
    liteMode,
    isFullscreen,
    setUiScale,
    setTableDensity,
    setSidebarCollapsed,
    setFullWidth,
    setLiteMode,
    toggleFullscreen,
    resetPreferences,
  } = useDisplayPreferences();

  const hasCustomPrefs =
    uiScale !== 'normal' ||
    tableDensity !== 'comfortable' ||
    sidebarCollapsed ||
    fullWidth ||
    liteMode;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="Ajustar vista, tamaño de letra, densidad de tablas y amplitud de pantalla"
          className={`h-9 rounded-full shadow-sm transition-all gap-1.5 px-2.5 sm:px-3 text-xs font-bold ${
            hasCustomPrefs
              ? 'border-primary/45 bg-primary/10 text-primary hover:bg-primary/15'
              : 'bg-background border-border hover:bg-accent text-foreground'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
          <span>Vista</span>
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-72 rounded-2xl p-3.5 shadow-xl border-border space-y-3.5">
        {/* Cabecera + Restablecer */}
        <div className="flex items-center justify-between border-b border-border/70 pb-2">
          <div className="flex items-center gap-1.5">
            <Monitor size={14} className="text-primary" />
            <span className="text-xs font-black tracking-tight text-foreground">
              Preferencias de Vista
            </span>
          </div>
          <button
            type="button"
            onClick={resetPreferences}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
          >
            <RotateCcw size={11} />
            Restablecer vista
          </button>
        </div>

        {/* 1. Tamaño de texto / interfaz */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Type size={11} /> Tamaño de texto / interfaz
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {SCALE_ITEMS.map((item) => {
              const active = uiScale === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setUiScale(item.value)}
                  className={`flex flex-col items-center justify-center rounded-xl py-1.5 px-1.5 border transition-all ${
                    active
                      ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                      : 'bg-muted/40 hover:bg-muted text-foreground border-border/70'
                  }`}
                >
                  <span className="text-xs font-black leading-none">{item.pct}</span>
                  <span
                    className={`text-[9.5px] mt-0.5 leading-none font-semibold ${
                      active ? 'text-primary-foreground/90' : 'text-muted-foreground'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Densidad de tablas */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
            Densidad de tablas
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {DENSITY_ITEMS.map((item) => {
              const active = tableDensity === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setTableDensity(item.value)}
                  className={`h-8 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    active
                      ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                      : 'bg-muted/40 hover:bg-muted text-foreground border-border/70'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3 y 4. Interruptores Ancho Completo y Menú Lateral Compacto */}
        <div className="space-y-2 pt-1 border-t border-border/60">
          <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
            <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <Expand size={13} className="text-muted-foreground shrink-0" />
              Ancho completo
            </span>
            <Switch checked={fullWidth} onCheckedChange={setFullWidth} />
          </label>

          <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
            <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <PanelLeftClose size={13} className="text-muted-foreground shrink-0" />
              Menú lateral compacto
            </span>
            <Switch checked={sidebarCollapsed} onCheckedChange={setSidebarCollapsed} />
          </label>

          <label className="flex items-center justify-between gap-2 cursor-pointer py-1 px-2 -mx-1 rounded-xl bg-emerald-500/[0.07] border border-emerald-500/25">
            <span className="flex items-start gap-2 min-w-0">
              <Zap size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span className="flex flex-col leading-tight">
                <span className="text-xs font-bold text-foreground">Modo Ligero (PC rápida)</span>
                <span className="text-[10px] text-muted-foreground">Quita blur, sombras y animaciones</span>
              </span>
            </span>
            <Switch checked={liteMode} onCheckedChange={setLiteMode} />
          </label>
        </div>

        {/* 5. Botón Pantalla Completa */}
        <div className="pt-1 border-t border-border/60">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void toggleFullscreen()}
            className="w-full h-8 rounded-xl text-xs font-bold gap-1.5"
          >
            {isFullscreen ? (
              <>
                <Minimize2 size={13} /> Salir de pantalla completa
              </>
            ) : (
              <>
                <Maximize2 size={13} /> Pantalla completa
              </>
            )}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
