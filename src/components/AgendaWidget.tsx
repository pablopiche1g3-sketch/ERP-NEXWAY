'use client';

import React, { useEffect, useState } from 'react';
import { useBms } from '@/contexts/BmsContext';
import { useRouter, usePathname } from 'next/navigation';
import { CheckSquare, ChevronRight, X, Loader2, Sparkles } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function AgendaWidget() {
  const { tasks, loading, auditSystem, requestChange, confirmChange } = useBms();
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    const handleToggle = () => setIsOpen(prev => !prev);
    const handleClose = () => setIsOpen(false);
    window.addEventListener('nexway:open-bms', handleOpen);
    window.addEventListener('nexway:toggle-bms', handleToggle);
    window.addEventListener('nexway:close-bms', handleClose);
    return () => {
      window.removeEventListener('nexway:open-bms', handleOpen);
      window.removeEventListener('nexway:toggle-bms', handleToggle);
      window.removeEventListener('nexway:close-bms', handleClose);
    };
  }, []);

  if (pathname === '/login' || !isOpen) return null;

  const pendingTasks = tasks.filter(t => t.status === 'pending');

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-end p-4 sm:p-6 bg-black/30 backdrop-blur-[2px] print:hidden" onClick={() => setIsOpen(false)}>
      <Card
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm mt-14 bg-card/98 dark:bg-[#11111e]/98 backdrop-blur-xl border border-border shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-3 duration-200"
      >
        <CardHeader className="py-3.5 px-4 border-b border-border bg-muted/40 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-emerald-500" />
            <CardTitle className="text-sm font-black uppercase tracking-widest text-foreground">
              BMS Agenda ({pendingTasks.length})
            </CardTitle>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => auditSystem()} className="text-muted-foreground hover:text-foreground transition-colors" title="Actualizar">
              {loading ? <Loader2 size={14} className="animate-spin" /> : <span className="text-[10px] font-bold uppercase tracking-widest">Sync</span>}
            </button>
            <button onClick={() => setIsOpen(false)} className="text-muted-foreground hover:text-rose-500 transition-colors" title="Cerrar">
              <X size={16} />
            </button>
          </div>
        </CardHeader>
        <CardContent className="p-0 max-h-[70vh] overflow-y-auto no-scrollbar">
          {pendingTasks.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              <CheckSquare size={32} className="mx-auto mb-2 text-emerald-500/60" />
              <p className="text-xs font-bold text-foreground">¡Todo en orden!</p>
              <p className="text-[11px] text-muted-foreground mt-1">No hay tareas pendientes en el BMS.</p>
            </div>
          ) : (
            <div className="flex flex-col">
              {pendingTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex flex-col text-left p-4 border-b border-border/60 hover:bg-muted/40 transition-colors group cursor-default"
                >
                  <div className="flex items-start justify-between w-full gap-2">
                    <h4 className="text-sm font-bold text-rose-500 dark:text-rose-400">{task.title}</h4>
                    {task.actionPath && (
                      <button
                        onClick={() => {
                          router.push(task.actionPath!);
                          setIsOpen(false);
                        }}
                        className="text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <ChevronRight size={14} className="mt-0.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-3 leading-relaxed">
                    {task.description}
                  </p>
                  {task.actionLabel && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (task.id === 'alert_smart_change') {
                          if (task.actionLabel === 'Solicitar Cambio') requestChange();
                          else if (task.actionLabel === 'Confirmar Ingreso') confirmChange();
                        } else if (task.actionPath) {
                          router.push(task.actionPath);
                          setIsOpen(false);
                        }
                      }}
                      className="text-[10px] w-max font-bold text-indigo-500 dark:text-indigo-400 hover:bg-indigo-500/10 px-2 py-1 -ml-2 rounded transition-colors uppercase tracking-widest mt-3 flex items-center gap-1 cursor-pointer"
                    >
                      {task.actionLabel}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
