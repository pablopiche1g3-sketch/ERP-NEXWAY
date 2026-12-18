'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  Copy,
  Crosshair,
  HelpCircle,
  Lightbulb,
  Loader2,
  Send,
  Share2,
  Terminal,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useUser } from '@/supabase/use-user';
import { useToast } from '@/hooks/use-toast';
import {
  appendUserErrorReport,
  formatErrorReportForPrompt,
  type CapturedTargetElement,
  type ErrorReportPriority,
  type ErrorReportType,
  type UserErrorReportRecord,
} from '@/lib/error-reports';

const MODULE_LABELS: Record<string, string> = {
  '/': 'Dashboard Principal',
  '/billing': 'Facturación y POS',
  '/logistica': 'Logística e Inventario',
  '/compras': 'Compras y Proveedores',
  '/finanzas': 'Finanzas, CXC y CXP',
  '/accounting': 'Contabilidad y Hacienda',
  '/crm': 'CRM Comercial',
  '/directorio': 'Directorio Comercial',
  '/institutional': 'Institucional y Proyectos',
  '/management': 'Gerencia y Configuración',
  '/superadmin': 'Consola Super Admin',
};

function resolveModuleLabel(pathname: string): string {
  const clean = '/' + (pathname || '').replace(/^\//, '').split('/')[0];
  return MODULE_LABELS[clean] || clean.replace('/', '').toUpperCase() || 'ERP NEXWAY';
}

function describeDomElement(el: HTMLElement): CapturedTargetElement {
  const tag = el.tagName.toLowerCase();
  const rawText = (
    el.getAttribute('aria-label') ||
    el.getAttribute('title') ||
    (el as HTMLInputElement).placeholder ||
    el.innerText ||
    el.textContent ||
    ''
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);

  // Buscar encabezado o tarjeta más cercana para ubicar el bloque exacto
  let section = '';
  const closestSection = el.closest('section, [role="dialog"], [role="tabpanel"], table, form, .rounded-2xl, .rounded-xl');
  if (closestSection) {
    const heading = closestSection.querySelector('h1, h2, h3, h4, [data-slot="card-title"]');
    if (heading?.textContent) {
      section = heading.textContent.replace(/\s+/g, ' ').trim().slice(0, 70);
    }
  }

  const idPart = el.id ? `#${el.id}` : '';
  const testId = el.getAttribute('data-tour-id') || el.getAttribute('data-testid') || '';
  const selector = `${tag}${idPart}${testId ? `[data-id="${testId}"]` : ''}`;

  return {
    tag,
    text: rawText || `(elemento <${tag}>)`,
    section,
    selector,
  };
}

export function FeedbackCaptureWidget() {
  const pathname = usePathname() || '/';
  const { user, role } = useUser();
  const { toast } = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [isPickingElement, setIsPickingElement] = useState(false);
  const [hoverBox, setHoverBox] = useState<{ top: number; left: number; width: number; height: number; label: string } | null>(null);

  const [reportType, setReportType] = useState<ErrorReportType>('error');
  const [priority, setPriority] = useState<ErrorReportPriority>('ALTA');
  const [description, setDescription] = useState('');
  const [targetElement, setTargetElement] = useState<CapturedTargetElement | null>(null);
  const [saving, setSaving] = useState(false);

  // Buffer liviano de errores reales ocurridos en la pestaña
  const recentErrorsRef = useRef<string[]>([]);
  const [capturedErrors, setCapturedErrors] = useState<string[]>([]);

  useEffect(() => {
    const pushTechError = (msg: string) => {
      const clean = String(msg || '').trim().slice(0, 220);
      if (!clean) return;
      const stamped = `[${new Date().toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}] ${clean}`;
      recentErrorsRef.current = [stamped, ...recentErrorsRef.current.filter((x) => !x.endsWith(clean))].slice(0, 8);
    };

    const onWinError = (ev: ErrorEvent) => {
      pushTechError(ev.message || 'Error de ejecución en pantalla');
    };
    const onUnhandled = (ev: PromiseRejectionEvent) => {
      const reason = ev.reason?.message || String(ev.reason || 'Promesa rechazada');
      pushTechError(reason);
    };

    window.addEventListener('error', onWinError);
    window.addEventListener('unhandledrejection', onUnhandled);
    return () => {
      window.removeEventListener('error', onWinError);
      window.removeEventListener('unhandledrejection', onUnhandled);
    };
  }, []);

  const openWidget = () => {
    setCapturedErrors([...recentErrorsRef.current]);
    setIsOpen(true);
  };

  // Escuchar atajo global Ctrl + Alt + F o botón visible en Sidebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openWidget();
      }
    };
    const handleCustomEvent = () => openWidget();

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('open-nexway-feedback', handleCustomEvent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('open-nexway-feedback', handleCustomEvent);
    };
  }, []);

  // Modo interactivo: "Señalar área o botón en pantalla"
  useEffect(() => {
    if (!isPickingElement) {
      setHoverBox(null);
      return;
    }

    const handleMove = (e: MouseEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      if (!el || el.closest('[data-feedback-picker-ui="true"]')) {
        setHoverBox(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      const info = describeDomElement(el);
      setHoverBox({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        label: `<${info.tag}> ${info.text}`,
      });
    };

    const handleClick = (e: MouseEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      if (!el || el.closest('[data-feedback-picker-ui="true"]')) return;
      e.preventDefault();
      e.stopPropagation();
      const info = describeDomElement(el);
      setTargetElement(info);
      setIsPickingElement(false);
      setIsOpen(true);
      toast({
        title: 'Elemento señalado ✓',
        description: `Capturado: "${info.text}"`,
      });
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsPickingElement(false);
        setIsOpen(true);
      }
    };

    document.addEventListener('mousemove', handleMove, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleEsc, true);
    return () => {
      document.removeEventListener('mousemove', handleMove, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleEsc, true);
    };
  }, [isPickingElement, toast]);

  const buildReportObject = (): UserErrorReportRecord => {
    const searchStr = typeof window !== 'undefined' ? window.location.search : '';
    const w = typeof window !== 'undefined' ? window.innerWidth : 0;
    const h = typeof window !== 'undefined' ? window.innerHeight : 0;
    const device = w > 0 && w < 768 ? `Móvil (${w}×${h})` : `Desktop (${w}×${h})`;

    return {
      id: `ERR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      type: reportType,
      priority,
      status: 'pendiente',
      moduleName: resolveModuleLabel(pathname),
      route: `${pathname}${searchStr}`,
      viewport: device,
      userEmail: user?.email || 'usuario@erp',
      userRole: role || 'operativo',
      targetElement,
      description: description.trim() || 'Sin descripción adicional',
      technicalErrors: capturedErrors,
      createdAt: new Date().toISOString(),
    };
  };

  const handleSaveReport = async () => {
    if (!description.trim()) {
      toast({
        variant: 'destructive',
        title: 'Describe brevemente el problema',
        description: 'Escribe qué ocurrió o qué necesitas mejorar antes de enviar.',
      });
      return;
    }
    setSaving(true);
    try {
      const report = buildReportObject();
      const res = await appendUserErrorReport(report);
      if (!res.ok) throw new Error(res.error || 'No se pudo guardar en Supabase.');
      toast({
        title: `Reporte ${report.id} guardado ✓`,
        description: 'El administrador ya puede verlo en Consola Super Admin → Reportes de Errores.',
      });
      setDescription('');
      setTargetElement(null);
      setIsOpen(false);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error guardando reporte',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCopyReport = () => {
    const text = formatErrorReportForPrompt(buildReportObject());
    navigator.clipboard?.writeText(text);
    toast({ title: 'Reporte copiado ✓', description: 'Resumen listo en tu portapapeles.' });
  };

  const handleShareWhatsApp = () => {
    const text = `🚨 *REPORTE NEXWAY ERP*\n\n${formatErrorReportForPrompt(buildReportObject())}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  // No renderizar en /login ni cuando no hay sesión
  if (!user || pathname === '/login') return null;

  return (
    <>
      {/* Overlay del modo Señalar en Pantalla */}
      {isPickingElement && (
        <>
          <div
            data-feedback-picker-ui="true"
            className="fixed top-4 left-1/2 -translate-x-1/2 z-[10000] flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-950 text-white border border-rose-500/70 shadow-2xl text-xs"
          >
            <Crosshair className="h-4 w-4 text-rose-400 animate-pulse shrink-0" />
            <span>
              <strong>Señala en pantalla:</strong> haz clic o toca el botón, tabla o campo del problema
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setIsPickingElement(false);
                setIsOpen(true);
              }}
              className="h-7 px-2.5 text-[11px] font-bold rounded-lg"
            >
              Cancelar (ESC)
            </Button>
          </div>

          {hoverBox && (
            <div
              data-feedback-picker-ui="true"
              style={{
                top: hoverBox.top,
                left: hoverBox.left,
                width: hoverBox.width,
                height: hoverBox.height,
              }}
              className="fixed z-[9999] pointer-events-none border-2 border-rose-500 bg-rose-500/15 rounded-md transition-all duration-75"
            >
              <div className="absolute -top-6 left-0 max-w-[280px] truncate px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-mono font-bold shadow">
                {hoverBox.label}
              </div>
            </div>
          )}
        </>
      )}

      <Dialog open={isOpen && !isPickingElement} onOpenChange={setIsOpen}>
        <DialogContent className="rounded-2xl max-w-xl w-[95vw] max-h-[92vh] overflow-y-auto p-5 bg-card border shadow-2xl">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <Badge className="bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[10px] font-black uppercase flex items-center gap-1">
                <Bug size={12} /> Reportador de Errores y Soporte
              </Badge>
              <Badge variant="outline" className="text-[10px] font-mono">
                Atajo: Ctrl + Alt + F
              </Badge>
            </div>
            <DialogTitle className="text-lg font-black text-foreground mt-1">
              Reportar Error, Mejora o Duda en {resolveModuleLabel(pathname)}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Señala el botón o área exacta en pantalla, describe el detalle y quedará registrado en el panel del Administrador.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {/* Tipo de reporte */}
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'error', label: 'Error / Bug', icon: AlertTriangle, activeCls: 'bg-rose-600 hover:bg-rose-700 text-white' },
                  { id: 'improvement', label: 'Mejora UX', icon: Lightbulb, activeCls: 'bg-amber-600 hover:bg-amber-700 text-white' },
                  { id: 'question', label: 'Duda', icon: HelpCircle, activeCls: 'bg-indigo-600 hover:bg-indigo-700 text-white' },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = reportType === opt.id;
                return (
                  <Button
                    key={opt.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    onClick={() => setReportType(opt.id)}
                    className={`h-9 text-xs font-bold rounded-xl gap-1.5 ${active ? opt.activeCls : ''}`}
                  >
                    <Icon size={13} /> {opt.label}
                  </Button>
                );
              })}
            </div>

            {/* Prioridad */}
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-muted/30 border border-border">
              <span className="text-[11px] font-black uppercase text-muted-foreground">Prioridad:</span>
              <div className="flex items-center gap-1.5">
                {(['ALTA', 'MEDIA', 'BAJA'] as ErrorReportPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all ${
                      priority === p
                        ? p === 'ALTA'
                          ? 'bg-rose-600 text-white'
                          : p === 'MEDIA'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-700 text-white'
                        : 'bg-background border border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {/* Señalar elemento en pantalla */}
            <div className="p-3 rounded-xl border border-indigo-500/30 bg-indigo-500/[0.05] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black text-foreground flex items-center gap-1.5">
                  <Crosshair size={14} className="text-indigo-500" />
                  Área o botón señalado en pantalla (Opcional)
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setIsOpen(false);
                    setTimeout(() => setIsPickingElement(true), 80);
                  }}
                  className="h-7 px-2.5 text-[11px] font-bold rounded-lg border-indigo-500/40 text-indigo-700 dark:text-indigo-300 gap-1"
                >
                  <Crosshair size={12} />
                  {targetElement ? 'Señalar otro' : 'Señalar en pantalla'}
                </Button>
              </div>
              {targetElement ? (
                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-background border border-border text-[11px]">
                  <div className="min-w-0">
                    <div className="font-bold text-foreground truncate">
                      &lt;{targetElement.tag}&gt; &quot;{targetElement.text}&quot;
                    </div>
                    {targetElement.section && (
                      <div className="text-[10px] text-muted-foreground truncate">
                        Sección: {targetElement.section}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTargetElement(null)}
                    className="p-1 text-muted-foreground hover:text-rose-500 shrink-0"
                    title="Quitar elemento señalado"
                  >
                    <X size={13} />
                  </button>
                </div>
              ) : (
                <p className="text-[10.5px] text-muted-foreground">
                  Pulsa <strong>Señalar en pantalla</strong> para tocar exactamente el botón, tabla o campo que falló.
                </p>
              )}
            </div>

            {/* Detalle del usuario */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground">
                ¿Qué estaba pasando o qué detalle necesitas reportar? *
              </label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Al presionar Guardar en esta pantalla no actualizó la existencia / salió este mensaje..."
                className="text-xs rounded-xl min-h-[88px]"
              />
            </div>

            {/* Contexto técnico real capturado */}
            <div className="p-3 rounded-xl bg-slate-950 text-slate-200 border border-slate-800 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-400 border-b border-white/10 pb-1">
                <span className="flex items-center gap-1">
                  <Terminal size={12} /> Contexto Real Capturado Automáticamente
                </span>
                <span className="font-mono text-slate-400">{pathname}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10.5px] text-slate-300">
                <div><strong>Módulo:</strong> {resolveModuleLabel(pathname)}</div>
                <div><strong>Usuario:</strong> {user.email} ({role || 'operativo'})</div>
              </div>
              {capturedErrors.length > 0 ? (
                <div className="pt-1 border-t border-white/10 space-y-0.5">
                  <div className="text-[10px] font-bold text-rose-400">
                    Errores de consola detectados en esta sesión ({capturedErrors.length}):
                  </div>
                  {capturedErrors.slice(0, 3).map((e, i) => (
                    <div key={i} className="font-mono text-[10px] text-rose-200/90 truncate">
                      {e}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[10px] text-emerald-400/90 flex items-center gap-1">
                  <CheckCircle2 size={11} /> Sin excepciones JavaScript recientes en esta pestaña.
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t border-border">
            <div className="flex items-center gap-1.5">
              <Button type="button" size="sm" variant="outline" onClick={handleCopyReport} className="h-9 text-xs rounded-xl gap-1">
                <Copy size={13} /> Copiar
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={handleShareWhatsApp} className="h-9 text-xs rounded-xl gap-1 text-emerald-600 border-emerald-500/30">
                <Share2 size={13} /> WhatsApp
              </Button>
            </div>
            <Button
              type="button"
              disabled={saving}
              onClick={handleSaveReport}
              className="h-9 px-4 text-xs font-black rounded-xl bg-rose-600 hover:bg-rose-700 text-white gap-1.5"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              Enviar Reporte al Administrador
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
