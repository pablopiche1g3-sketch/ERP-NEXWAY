'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useUser } from '@/supabase/use-user';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';

const DEFAULT_IDLE_MINUTES = 60;

/**
 * Cierre automático de sesión tras período prolongado de inactividad.
 * Configurable en `system_config('session_idle_timeout_minutes')` (por defecto 60 minutos).
 */
export function IdleSessionGuard() {
  const { user } = useUser();
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();

  const lastActivityRef = useRef<number>(Date.now());
  const timeoutMinutesRef = useRef<number>(DEFAULT_IDLE_MINUTES);
  const warnedRef = useRef<boolean>(false);
  const loggingOutRef = useRef<boolean>(false);

  useEffect(() => {
    if (!user || pathname === '/login') return;

    void (async () => {
      try {
        const { data } = await supabase
          .from('system_config')
          .select('value')
          .eq('key', 'session_idle_timeout_minutes')
          .maybeSingle();
        const mins = Number(data?.value);
        if (Number.isFinite(mins) && mins >= 10 && mins <= 480) {
          timeoutMinutesRef.current = mins;
        }
      } catch {
        // ignore
      }
    })();

    const markActive = () => {
      lastActivityRef.current = Date.now();
      warnedRef.current = false;
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    const interval = setInterval(async () => {
      if (loggingOutRef.current) return;
      const idleMs = Date.now() - lastActivityRef.current;
      const limitMs = timeoutMinutesRef.current * 60 * 1000;
      const warnMs = Math.max(60 * 1000, limitMs - 2 * 60 * 1000);

      if (idleMs >= warnMs && idleMs < limitMs && !warnedRef.current) {
        warnedRef.current = true;
        toast({
          title: 'Sesión próxima a cerrarse por inactividad',
          description: 'Mueve el cursor o presiona cualquier tecla para mantener tu sesión activa.',
        });
      }

      if (idleMs >= limitMs) {
        loggingOutRef.current = true;
        try {
          await fetch('/api/auth/logout', { method: 'POST' });
        } catch {
          // ignore
        }
        try {
          await supabase.auth.signOut();
        } catch {
          // ignore
        }
        router.push('/login?reason=inactivity');
      }
    }, 30000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      clearInterval(interval);
    };
  }, [user, pathname, router, toast]);

  return null;
}
