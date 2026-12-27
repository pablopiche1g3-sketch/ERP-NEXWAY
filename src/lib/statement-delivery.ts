import { buildAccountStatementHtml, loadPrintBranding } from '@/lib/print-engine';
import { logAuditEvent } from '@/lib/audit-trail';

export interface StatementDeliveryInvoice {
  correlative: string;
  docType?: string;
  customerName?: string;
  dateStr: string;
  isoDate?: string;
  dueDateStr?: string;
  dueIsoDate?: string;
  total: number;
  paid: number;
  balance: number;
  status: string;
  payments?: Array<{
    dateStr: string;
    isoDate?: string;
    method: string;
    reference?: string;
    amount: number;
    notes?: string;
  }>;
}

export interface StatementDeliveryInput {
  mode: 'GLOBAL' | 'DESGLOSADO';
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  customerNit?: string;
  customerNrc?: string;
  customerAddress?: string;
  creditDays?: number;
  invoices: StatementDeliveryInvoice[];
  senderEmail?: string;
}

export function buildWhatsappStatementMessage(
  companyName: string,
  input: StatementDeliveryInput
): string {
  const open = input.invoices.filter((i) => Number(i.balance || 0) > 0.009);
  const totalPending = open.reduce((s, i) => s + Number(i.balance || 0), 0);
  const todayIso = new Date().toISOString().slice(0, 10);
  const overdue = open.filter((i) => i.dueIsoDate && i.dueIsoDate < todayIso);
  const overdueTotal = overdue.reduce((s, i) => s + Number(i.balance || 0), 0);

  const lines: string[] = [
    `Hola *${input.customerName}*, te saludamos de *${companyName}*.`,
    ``,
    `Te compartimos el resumen de tu *Estado de Cuenta* al ${new Date().toLocaleDateString('es-SV')}:`,
    `• Documentos pendientes: *${open.length}*`,
    `• Saldo total pendiente: *$${totalPending.toFixed(2)}*`,
  ];

  if (overdueTotal > 0.01) {
    lines.push(`• Saldo vencido: *$${overdueTotal.toFixed(2)}* (${overdue.length} doc.)`);
  } else {
    lines.push(`• Estado: *Crédito al día ✓*`);
  }

  if (open.length > 0) {
    lines.push(``, `*Detalle de documentos abiertos:*`);
    open.slice(0, 10).forEach((inv) => {
      const dueTxt = inv.dueDateStr ? ` · Vence ${inv.dueDateStr}` : '';
      lines.push(`- ${inv.correlative}: $${Number(inv.balance).toFixed(2)}${dueTxt}`);
    });
    if (open.length > 10) {
      lines.push(`... y ${open.length - 10} documento(s) adicional(es).`);
    }
  }

  lines.push(``, `Quedamos a la orden para confirmar pagos o enviarte el detalle completo en PDF. ¡Gracias por tu preferencia!`);
  return lines.join('\n');
}

export async function openWhatsappStatement(input: StatementDeliveryInput): Promise<{
  opened: boolean;
  copied: boolean;
  message: string;
}> {
  const branding = await loadPrintBranding('billing');
  const message = buildWhatsappStatementMessage(branding.companyName || 'ERP NEXWAY', input);
  const digits = String(input.customerPhone || '').replace(/[^0-9]/g, '');

  void logAuditEvent({
    module: 'FINANZAS',
    action: 'ENVIO_ESTADO_CUENTA_WHATSAPP',
    entity: input.customerName,
    summary: `Compartió Estado de Cuenta por WhatsApp a ${input.customerName} (${input.invoices.length} docs).`,
    userEmail: input.senderEmail,
    severity: 'INFO',
  });

  if (digits.length >= 8) {
    const phone = digits.length === 8 ? `503${digits}` : digits;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank');
    return { opened: true, copied: false, message };
  }

  let copied = false;
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(message);
      copied = true;
    } catch {
      // ignore
    }
  }
  return { opened: false, copied, message };
}

export async function sendEmailAccountStatement(
  input: StatementDeliveryInput & { toEmail: string }
): Promise<{ ok: boolean; via: 'gmail' | 'mailto'; error?: string }> {
  const branding = await loadPrintBranding('billing');
  const todayIso = new Date().toISOString().slice(0, 10);
  const html = buildAccountStatementHtml({
    branding,
    mode: input.mode,
    customerName: input.customerName,
    customerCode: input.customerNrc || input.customerNit || undefined,
    customerNit: input.customerNit,
    customerNrc: input.customerNrc,
    customerPhone: input.customerPhone,
    customerAddress: input.customerAddress,
    creditDays: input.creditDays || 30,
    dateFrom: `${todayIso.slice(0, 4)}-01-01`,
    dateTo: todayIso,
    invoices: input.invoices,
  });

  const subject = `Estado de Cuenta (${input.mode === 'DESGLOSADO' ? 'Auxiliar Detallado' : 'Saldos y Antigüedad'}) - ${input.customerName} - ${branding.companyName}`;

  try {
    const res = await fetch('/api/mail/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: input.toEmail.trim(),
        subject,
        html,
      }),
    });

    if (res.ok) {
      void logAuditEvent({
        module: 'FINANZAS',
        action: 'ENVIO_ESTADO_CUENTA_EMAIL',
        entity: input.customerName,
        summary: `Envió Estado de Cuenta (${input.mode}) por Correo Unificado a ${input.toEmail.trim()}.`,
        userEmail: input.senderEmail,
        severity: 'INFO',
      });
      return { ok: true, via: 'email' as any };
    }
  } catch {
    // Fallback a mailto
  }

  const plainSummary = buildWhatsappStatementMessage(branding.companyName || 'ERP NEXWAY', input).replace(/\*/g, '');
  window.location.href = `mailto:${encodeURIComponent(input.toEmail.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainSummary)}`;

  void logAuditEvent({
    module: 'FINANZAS',
    action: 'ENVIO_ESTADO_CUENTA_MAILTO',
    entity: input.customerName,
    summary: `Preparó correo de Estado de Cuenta (${input.mode}) para ${input.toEmail.trim()}.`,
    userEmail: input.senderEmail,
    severity: 'INFO',
  });

  return { ok: true, via: 'mailto' };
}
