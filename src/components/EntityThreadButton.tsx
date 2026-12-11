'use client';

import React from 'react';
import { MessageSquare, ShieldCheck, Truck } from 'lucide-react';
import { useInbox } from '@/contexts/InboxContext';
import { Button } from '@/components/ui/button';
import type { OpenEntityThreadInput } from '@/lib/contextual-inbox';

interface EntityThreadButtonProps {
  input: OpenEntityThreadInput;
  label?: string;
  compact?: boolean;
  variant?: 'outline' | 'ghost' | 'default';
  className?: string;
}

/**
 * Botón reutilizable en 1 línea para abrir el hilo contextual (o solicitud de aprobación)
 * amarrado a cualquier documento o producto del ERP sin salir de la pantalla.
 */
export function EntityThreadButton({
  input,
  label,
  compact = false,
  variant = 'outline',
  className = '',
}: EntityThreadButtonProps) {
  const { openEntityThread, getEntityThreadCount } = useInbox();
  const activeCount = getEntityThreadCount(input.entityType, input.entityId);

  const Icon =
    input.category === 'APROBACION'
      ? ShieldCheck
      : input.category === 'BODEGA'
      ? Truck
      : MessageSquare;

  const defaultLabel =
    input.category === 'APROBACION'
      ? 'Solicitar Aprobación'
      : input.category === 'BODEGA'
      ? 'Avisar Bodega'
      : 'Hilo';

  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      onClick={(e) => {
        e.stopPropagation();
        openEntityThread(input);
      }}
      title={`Abrir comunicación contextual sobre ${input.entityLabel}`}
      className={`h-8 rounded-xl text-[11px] font-bold gap-1.5 relative ${
        activeCount > 0
          ? 'border-primary/50 text-primary bg-primary/10 hover:bg-primary/15'
          : ''
      } ${compact ? 'px-2' : 'px-2.5'} ${className}`}
    >
      <Icon size={13} />
      {!compact && <span>{label || defaultLabel}</span>}
      {activeCount > 0 && (
        <span className="px-1.5 py-0.2 rounded-full bg-primary text-primary-foreground text-[9px] font-black leading-tight">
          {activeCount}
        </span>
      )}
    </Button>
  );
}
