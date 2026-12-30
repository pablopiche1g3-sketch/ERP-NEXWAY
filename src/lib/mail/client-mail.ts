import { supabase } from '@/supabase/client';
import type { MailDocCategory, MailMode } from './mail-service';

export interface ClientSendMailInput {
  to: string;
  cc?: string;
  subject?: string;
  docCategory?: MailDocCategory;
  docType?: string;
  docTypeLabel?: string;
  correlative: string;
  numeroControl?: string;
  codigoGeneracion?: string;
  selloRecepcion?: string;
  fechaEmision?: string;
  ambiente?: string;
  emisorActividad?: string;
  customerName: string;
  customerNit?: string;
  customerNrc?: string;
  customerGiro?: string;
  customerAddress?: string;
  customerPhone?: string;
  paymentMethod?: string;
  customNote?: string;
  invalidationReason?: string;
  items?: Array<{
    sku?: string;
    name: string;
    quantity: number;
    price: number;
    total?: number;
  }>;
  subtotal?: number;
  iva?: number;
  total: number;
  officialDteJson?: Record<string, any> | null;
  isConsumidorFinalSinCorreo?: boolean;
  forceMode?: MailMode;
  returnPdfBase64?: boolean;
}

export async function getAuthHeadersClient(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) {
      return {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
    }
  } catch {
    // ignore
  }
  return { 'Content-Type': 'application/json' };
}

export async function sendDocumentEmailClient(input: ClientSendMailInput): Promise<{
  ok: boolean;
  skipped?: boolean;
  mode?: MailMode;
  status?: string;
  provider?: string;
  id?: string;
  from?: string;
  replyTo?: string;
  pdfFilename?: string;
  jsonFilename?: string | null;
  pdfBase64?: string;
  quota?: { used: number; limit: number };
  error?: string;
  message?: string;
}> {
  const headers = await getAuthHeadersClient();
  const res = await fetch('/api/mail/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      error: data?.error || `Error HTTP ${res.status} al enviar correo`,
      mode: data?.mode,
      quota: data?.quota,
    };
  }
  return data;
}
