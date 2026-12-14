"use client"

import * as React from "react"
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Info,
  MessageSquare,
  ShieldCheck,
} from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  type ToastProps,
} from "@/components/ui/toast"

type ResolvedTone = NonNullable<ToastProps["variant"]>

function extractPlainText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(extractPlainText).join(" ")
  return ""
}

/**
 * Clasifica automáticamente el tono visual de notificaciones heredadas que no
 * especifican variante explícita, manteniendo 100% compatibilidad hacia atrás.
 */
function inferToastTone(
  explicitVariant: ToastProps["variant"],
  title: React.ReactNode,
  description: React.ReactNode
): { tone: ResolvedTone; isInboxMessage: boolean; isApproval: boolean } {
  const combined = `${extractPlainText(title)} ${extractPlainText(description)}`.toLowerCase()
  const isApproval = /aprobaci[oó]n|pin\s+verificad|firmado\s+con\s+pin/.test(combined)
  const isInboxMessage = /mi buz[oó]n|nuevo aviso|nueva consulta|hilo|menci[oó]n/.test(combined)

  if (explicitVariant && explicitVariant !== "default") {
    return { tone: explicitVariant, isInboxMessage, isApproval }
  }

  if (
    /error|rechazad|fall[oó]|inv[aá]lid|denegad|bloquead|descuadre/.test(combined)
  ) {
    return { tone: "destructive", isInboxMessage, isApproval }
  }

  if (
    /urgente|advertencia|alerta|atenci[oó]n|aviso|pendiente|l[ií]mite|vencid|agotad|precauci[oó]n|sin stock/.test(
      combined
    )
  ) {
    return { tone: "warning", isInboxMessage, isApproval }
  }

  if (isInboxMessage || isApproval) {
    return { tone: "info", isInboxMessage, isApproval }
  }

  if (
    /[eé]xito|guardad|verificad|enviad|aprobad|listo|completad|procesad|cread|actualizad|registrad|recibid|restaurad|copiad|activad|sincronizad/.test(
      combined
    )
  ) {
    return { tone: "success", isInboxMessage, isApproval }
  }

  return { tone: "default", isInboxMessage, isApproval }
}

function ToneIcon({
  tone,
  isInboxMessage,
  isApproval,
}: {
  tone: ResolvedTone
  isInboxMessage: boolean
  isApproval: boolean
}) {
  if (tone === "destructive") {
    return <AlertOctagon className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
  }
  if (tone === "warning") {
    return <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
  }
  if (tone === "success") {
    return <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
  }
  if (isApproval) {
    return <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-violet-600 dark:text-violet-400" />
  }
  if (isInboxMessage) {
    return <MessageSquare className="h-4 w-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
  }
  return <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
}

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider swipeDirection="right">
      {toasts.map(function ({ id, title, description, action, variant, duration, ...props }) {
        const { tone, isInboxMessage, isApproval } = inferToastTone(variant, title, description)
        const resolvedDuration =
          duration ?? (tone === "destructive" || tone === "warning" ? 6500 : 4500)

        return (
          <Toast key={id} variant={tone} duration={resolvedDuration} {...props}>
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <ToneIcon tone={tone} isInboxMessage={isInboxMessage} isApproval={isApproval} />
              <div className="grid gap-0.5 min-w-0 flex-1">
                {title && <ToastTitle>{title}</ToastTitle>}
                {description && <ToastDescription>{description}</ToastDescription>}
                {action && <div className="mt-1.5">{action}</div>}
              </div>
            </div>
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
