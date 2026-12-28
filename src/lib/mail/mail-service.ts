import crypto from 'crypto';
import zlib from 'zlib';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_TENANT_ID,
  getCurrentPeriodYm,
  isPlanEligibleForPaidFeatures,
} from '@/lib/tenant-plans';
import { getAdminSupabase, getTenantPlanAndUsageServer } from '@/lib/tenant-plan-server';

export type MailMode = 'simulation' | 'live';
export type MailDocCategory = 'DTE_VENTA' | 'COTIZACION' | 'ESTADO_CUENTA' | 'COMPRA_DTE' | 'OTRO';
export type OutboundMailProvider = 'brevo' | 'resend' | 'simulation';

export interface MailAreaChannel {
  id: string;
  doc_category: MailDocCategory;
  label: string;
  display_name: string;
  reply_to_email: string;
  bcc_to_channel_email: boolean;
  extra_bcc?: string;
  active: boolean;
}

export interface TenantMailConfig {
  tenant_id: string;
  company_name: string;
  legal_name: string;
  nit: string;
  nrc: string;
  address: string;
  phone: string;
  logo_url: string;
  accent_color: string;
  inbound_alias: string;
  inbound_address: string;
  reply_to_email: string;
  mail_mode: MailMode;
  auto_send_cf_without_email: boolean;
  from_domain: string;
  inbound_domain: string;
  from_address: string;
  outbound_provider: OutboundMailProvider;
  brevo_configured: boolean;
  resend_configured: boolean;
  webhook_secret_configured: boolean;
  mail_monthly_limit: number;
  emails_sent_count: number;
  emails_received_count: number;
  cloud_storage_enabled: boolean;
  storage_limit_mb: number;
  storage_used_mb: number;
  channels: MailAreaChannel[];
}

export interface MailAttachmentPayload {
  filename: string;
  contentType: string;
  contentBase64: string;
}

export interface SendUnifiedMailParams {
  tenantId?: string;
  docCategory: MailDocCategory;
  docRef?: string;
  to: string;
  cc?: string;
  subject: string;
  html: string;
  attachments?: MailAttachmentPayload[];
  createdByEmail?: string;
  forceMode?: MailMode;
}

export interface SendUnifiedMailResult {
  ok: boolean;
  mode: MailMode;
  status: 'SENT' | 'SIMULATED' | 'FAILED' | 'SKIPPED';
  provider: OutboundMailProvider;
  providerMessageId?: string;
  from: string;
  replyTo?: string;
  error?: string;
  quota?: {
    used: number;
    limit: number;
  };
}

const MAIL_SETTINGS_FALLBACK_KEY = 'nexway_unified_mail_settings';

export function getMailPlatformEnv() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
  const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET || '').trim();
  const fromDomain = (process.env.MAIL_FROM_DOMAIN || 'nexway-erp.com').trim().toLowerCase();
  const inboundDomain = (
    process.env.MAIL_INBOUND_DOMAIN || `inbound.${fromDomain}`
  )
    .trim()
    .toLowerCase();
  const fromLocalPart = (process.env.MAIL_FROM_LOCALPART || 'dte').trim().toLowerCase();
  const resendFromAddress = `${fromLocalPart}@${fromDomain}`;
  const brevoSenderEmail = (
    process.env.BREVO_SENDER_EMAIL ||
    process.env.MAIL_FROM_EMAIL ||
    resendFromAddress
  )
    .trim()
    .toLowerCase();

  const preferredProvider = (process.env.MAIL_OUTBOUND_PROVIDER || 'auto').trim().toLowerCase();
  let activeOutboundProvider: OutboundMailProvider = 'simulation';
  if (preferredProvider === 'brevo' && brevoApiKey) {
    activeOutboundProvider = 'brevo';
  } else if (preferredProvider === 'resend' && apiKey) {
    activeOutboundProvider = 'resend';
  } else if (brevoApiKey) {
    activeOutboundProvider = 'brevo';
  } else if (apiKey) {
    activeOutboundProvider = 'resend';
  }

  const outboundConfigured = activeOutboundProvider !== 'simulation';
  const fromAddress = activeOutboundProvider === 'brevo' ? brevoSenderEmail : resendFromAddress;

  const defaultMode: MailMode =
    (process.env.MAIL_DEFAULT_MODE || '').trim().toLowerCase() === 'live' && outboundConfigured
      ? 'live'
      : 'simulation';

  return {
    apiKey,
    brevoApiKey,
    brevoSenderEmail,
    webhookSecret,
    fromDomain,
    inboundDomain,
    fromLocalPart,
    fromAddress,
    defaultMode,
    activeOutboundProvider,
    brevoConfigured: Boolean(brevoApiKey),
    resendConfigured: Boolean(apiKey),
    outboundConfigured,
    webhookSecretConfigured: Boolean(webhookSecret),
  };
}

export function slugifyInboundAlias(source: string): string {
  const clean = String(source || 'empresa')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^compras\./, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return `compras.${clean || 'empresa'}`;
}

export function buildInboundEmailAddress(alias: string): string {
  const env = getMailPlatformEnv();
  const cleanAlias = alias.includes('@') ? alias.split('@')[0] : alias;
  return `${cleanAlias.toLowerCase().trim()}@${env.inboundDomain}`;
}

async function loadFallbackMailSettings(
  sb: SupabaseClient,
  tenantId: string
): Promise<Partial<TenantMailConfig>> {
  try {
    const { data } = await sb
      .from('system_config')
      .select('value')
      .eq('key', `${MAIL_SETTINGS_FALLBACK_KEY}::${tenantId}`)
      .maybeSingle();
    return data?.value && typeof data.value === 'object' ? (data.value as any) : {};
  } catch {
    return {};
  }
}

export async function saveTenantMailConfigServer(
  tenantId: string,
  patch: {
    inbound_alias?: string;
    reply_to_email?: string;
    mail_mode?: MailMode;
    auto_send_cf_without_email?: boolean;
    mail_monthly_limit?: number;
    channels?: MailAreaChannel[];
  }
): Promise<TenantMailConfig> {
  const sb = getAdminSupabase();
  const cleanAlias = patch.inbound_alias
    ? slugifyInboundAlias(patch.inbound_alias)
    : undefined;

  // 1. Persistir en public.tenants si existen columnas
  try {
    const tenantUpdate: Record<string, any> = {};
    if (cleanAlias !== undefined) tenantUpdate.inbound_alias = cleanAlias;
    if (patch.reply_to_email !== undefined) tenantUpdate.reply_to_email = patch.reply_to_email.trim();
    if (patch.mail_mode !== undefined) tenantUpdate.mail_mode = patch.mail_mode;
    if (patch.auto_send_cf_without_email !== undefined) {
      tenantUpdate.auto_send_cf_without_email = Boolean(patch.auto_send_cf_without_email);
    }
    if (Object.keys(tenantUpdate).length > 0) {
      await sb.from('tenants').update(tenantUpdate).eq('id', tenantId);
    }
  } catch {
    // Fallback abajo en system_config si aún no se ha corrido la migración SQL
  }

  // 2. Persistir mail_monthly_limit en tenant_plans si aplica
  if (patch.mail_monthly_limit !== undefined) {
    try {
      await sb
        .from('tenant_plans')
        .update({ mail_monthly_limit: Math.max(0, Number(patch.mail_monthly_limit) || 0) })
        .eq('tenant_id', tenantId);
    } catch {
      // ignore if column missing
    }
  }

  // 3. Guardar siempre copia de respaldo en system_config (upsert solo { key, value })
  const prevFallback = await loadFallbackMailSettings(sb, tenantId);
  const nextFallback = {
    ...prevFallback,
    ...(cleanAlias !== undefined ? { inbound_alias: cleanAlias } : {}),
    ...(patch.reply_to_email !== undefined ? { reply_to_email: patch.reply_to_email.trim() } : {}),
    ...(patch.mail_mode !== undefined ? { mail_mode: patch.mail_mode } : {}),
    ...(patch.auto_send_cf_without_email !== undefined
      ? { auto_send_cf_without_email: Boolean(patch.auto_send_cf_without_email) }
      : {}),
    ...(patch.mail_monthly_limit !== undefined
      ? { mail_monthly_limit: Math.max(0, Number(patch.mail_monthly_limit) || 0) }
      : {}),
    ...(Array.isArray(patch.channels) ? { channels: patch.channels } : {}),
  };

  await sb
    .from('system_config')
    .upsert(
      { key: `${MAIL_SETTINGS_FALLBACK_KEY}::${tenantId}`, value: nextFallback },
      { onConflict: 'key' }
    );

  return loadTenantMailConfigServer(tenantId);
}

export async function loadTenantMailConfigServer(
  tenantId: string = DEFAULT_TENANT_ID
): Promise<TenantMailConfig> {
  const sb = getAdminSupabase();
  const env = getMailPlatformEnv();
  const tid = tenantId || DEFAULT_TENANT_ID;

  const [{ tenant, plan, usage }, compRes, printRes, fallbackCfg, tenantMailRow] = await Promise.all([
    getTenantPlanAndUsageServer(tid),
    sb.from('system_config').select('value').eq('key', 'company_profile').maybeSingle(),
    sb.from('system_config').select('value').eq('key', 'print_config').maybeSingle(),
    loadFallbackMailSettings(sb, tid),
    sb
      .from('tenants')
      .select('id, name, commercial_name, nit, owner_email, inbound_alias, reply_to_email, mail_mode, auto_send_cf_without_email')
      .eq('id', tid)
      .maybeSingle()
      .then((r) => (r.error ? null : r.data)),
  ]);

  const comp = (compRes.data?.value && typeof compRes.data.value === 'object' ? compRes.data.value : {}) as any;
  const printCfg = (printRes.data?.value && typeof printRes.data.value === 'object' ? printRes.data.value : {}) as any;

  // Leer cuota real de correo desde tenant_plans/tenant_usage si las columnas existen
  let mailMonthlyLimit =
    Number((plan as any)?.mail_monthly_limit) ||
    Number(fallbackCfg.mail_monthly_limit) ||
    (plan.plan_code === 'FULL' ? 2500 : plan.plan_code === 'CUSTOM' ? 1000 : 300);
  let emailsSentCount = Number((usage as any)?.emails_sent_count) || 0;
  let emailsReceivedCount = Number((usage as any)?.emails_received_count) || 0;

  try {
    const { data: tpMail } = await sb
      .from('tenant_plans')
      .select('mail_monthly_limit')
      .eq('tenant_id', tid)
      .maybeSingle();
    if (tpMail && typeof (tpMail as any).mail_monthly_limit === 'number') {
      mailMonthlyLimit = Number((tpMail as any).mail_monthly_limit);
    }
  } catch {
    // ignore
  }

  try {
    const periodYm = getCurrentPeriodYm();
    const { data: tuMail } = await sb
      .from('tenant_usage')
      .select('emails_sent_count, emails_received_count')
      .eq('tenant_id', tid)
      .eq('period_ym', periodYm)
      .maybeSingle();
    if (tuMail) {
      emailsSentCount = Number((tuMail as any).emails_sent_count) || 0;
      emailsReceivedCount = Number((tuMail as any).emails_received_count) || 0;
    }
  } catch {
    // ignore
  }

  const rawCompanyName =
    comp.commercialName ||
    comp.companyName ||
    tenantMailRow?.commercial_name ||
    tenant?.commercial_name ||
    tenant?.name ||
    'ERP NEXWAY';

  const companyName = String(rawCompanyName)
    .toUpperCase()
    .includes('TECNICOLOR')
    ? 'ERP NEXWAY'
    : String(rawCompanyName);

  const inboundAlias =
    (tenantMailRow?.inbound_alias && String(tenantMailRow.inbound_alias).trim()) ||
    (fallbackCfg.inbound_alias && String(fallbackCfg.inbound_alias).trim()) ||
    slugifyInboundAlias(tid === DEFAULT_TENANT_ID ? 'principal' : companyName || tid);

  const replyToEmail =
    (tenantMailRow?.reply_to_email && String(tenantMailRow.reply_to_email).trim()) ||
    (fallbackCfg.reply_to_email && String(fallbackCfg.reply_to_email).trim()) ||
    (comp.email && String(comp.email).trim()) ||
    (tenant?.owner_email && String(tenant.owner_email).trim()) ||
    '';

  const rawMode =
    (tenantMailRow?.mail_mode as MailMode | undefined) ||
    (fallbackCfg.mail_mode as MailMode | undefined) ||
    env.defaultMode;
  const resolvedMode: MailMode = rawMode === 'live' && env.outboundConfigured ? 'live' : 'simulation';

  const autoSendCfWithoutEmail = Boolean(
    tenantMailRow?.auto_send_cf_without_email ?? fallbackCfg.auto_send_cf_without_email ?? false
  );

  const locationParts = [comp.address, comp.municipality, comp.department].filter(Boolean);

  return {
    tenant_id: tid,
    company_name: companyName,
    legal_name: String(comp.legalName || comp.razonSocial || tenant?.name || companyName),
    nit: String(comp.nit || tenant?.nit || ''),
    nrc: String(comp.nrc || ''),
    address: locationParts.join(', ') || 'San Salvador, El Salvador',
    phone: String(comp.phone || ''),
    logo_url: String(
      printCfg?.billing?.logoUrl ||
        printCfg?.brandLogoUrl ||
        printCfg?.quotations?.logoUrl ||
        comp.logoUrl ||
        ''
    ),
    accent_color: String(
      printCfg?.billing?.accentColor ||
        printCfg?.brandAccentColor ||
        printCfg?.quotations?.accentColor ||
        comp.accentColor ||
        '#1e3a8a'
    ),
    inbound_alias: inboundAlias,
    inbound_address: buildInboundEmailAddress(inboundAlias),
    reply_to_email: replyToEmail,
    mail_mode: resolvedMode,
    auto_send_cf_without_email: autoSendCfWithoutEmail,
    from_domain: env.fromDomain,
    inbound_domain: env.inboundDomain,
    from_address: env.fromAddress,
    outbound_provider: env.activeOutboundProvider,
    brevo_configured: env.brevoConfigured,
    resend_configured: env.resendConfigured,
    webhook_secret_configured: env.webhookSecretConfigured,
    mail_monthly_limit: mailMonthlyLimit,
    emails_sent_count: emailsSentCount,
    emails_received_count: emailsReceivedCount,
    cloud_storage_enabled: Boolean(plan.cloud_storage_enabled),
    storage_limit_mb: Number(plan.storage_limit_mb || 0),
    storage_used_mb: Number(usage.storage_used_mb || 0),
    channels: Array.isArray((fallbackCfg as any).channels) ? ((fallbackCfg as any).channels as MailAreaChannel[]) : [],
  };
}

export async function incrementTenantEmailUsageServer(
  tenantId: string,
  direction: 'sent' | 'received'
): Promise<void> {
  const sb = getAdminSupabase();
  const periodYm = getCurrentPeriodYm();
  try {
    const { data: existing } = await sb
      .from('tenant_usage')
      .select('id, emails_sent_count, emails_received_count')
      .eq('tenant_id', tenantId)
      .eq('period_ym', periodYm)
      .maybeSingle();

    if (existing?.id) {
      const nextSent =
        (Number((existing as any).emails_sent_count) || 0) + (direction === 'sent' ? 1 : 0);
      const nextRec =
        (Number((existing as any).emails_received_count) || 0) + (direction === 'received' ? 1 : 0);
      await sb
        .from('tenant_usage')
        .update({
          emails_sent_count: nextSent,
          emails_received_count: nextRec,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
    } else {
      await sb.from('tenant_usage').insert({
        tenant_id: tenantId,
        period_ym: periodYm,
        ai_requests_count: 0,
        storage_used_mb: 0,
        emails_sent_count: direction === 'sent' ? 1 : 0,
        emails_received_count: direction === 'received' ? 1 : 0,
      });
    }
  } catch {
    // No bloquear si la columna/tabla aún no fue migrada
  }
}

export async function recordMailLogServer(entry: {
  tenant_id: string;
  direction?: 'OUTBOUND' | 'INBOUND';
  doc_category: MailDocCategory;
  doc_ref?: string;
  to_email: string;
  cc_email?: string;
  reply_to?: string;
  subject: string;
  provider: string;
  mode: MailMode;
  provider_message_id?: string;
  status: 'SENT' | 'SIMULATED' | 'FAILED' | 'SKIPPED';
  has_json?: boolean;
  has_pdf?: boolean;
  error_message?: string;
  created_by_email?: string;
}) {
  const sb = getAdminSupabase();
  try {
    await sb.from('mail_logs').insert({
      tenant_id: entry.tenant_id,
      direction: entry.direction || 'OUTBOUND',
      doc_category: entry.doc_category,
      doc_ref: entry.doc_ref || null,
      to_email: entry.to_email,
      cc_email: entry.cc_email || null,
      reply_to: entry.reply_to || null,
      subject: entry.subject,
      provider: entry.provider,
      mode: entry.mode,
      provider_message_id: entry.provider_message_id || null,
      status: entry.status,
      has_json: Boolean(entry.has_json),
      has_pdf: Boolean(entry.has_pdf),
      error_message: entry.error_message || null,
      created_by_email: entry.created_by_email || null,
    });
  } catch {
    // Graceful si la tabla aún no fue creada en Supabase
  }
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Empaqueta un archivo individual (ej. DTE .json) en un ZIP estándar PKZIP 2.0
 * para compatibilidad con la API de Brevo (que rechaza adjuntos .json directos).
 */
function packSingleFileToZipBase64(innerFilename: string, rawData: Buffer): string {
  const safeName = innerFilename.replace(/^.*[\\/]/, '') || 'documento.json';
  const nameBuf = Buffer.from(safeName, 'utf8');
  const compressed = zlib.deflateRawSync(rawData);
  const crc = computeCrc32(rawData);

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  // Local File Header (30 bytes + filename)
  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0); // signature
  localHeader.writeUInt16LE(20, 4); // version needed (2.0)
  localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
  localHeader.writeUInt16LE(8, 8); // compression method: DEFLATE
  localHeader.writeUInt16LE(dosTime, 10);
  localHeader.writeUInt16LE(dosDate, 12);
  localHeader.writeUInt32LE(crc, 14);
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(rawData.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  localHeader.writeUInt16LE(0, 28); // extra length

  const localRecordLen = localHeader.length + nameBuf.length + compressed.length;

  // Central Directory File Header (46 bytes + filename)
  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0); // signature
  centralHeader.writeUInt16LE(20, 4); // version made by
  centralHeader.writeUInt16LE(20, 6); // version needed
  centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
  centralHeader.writeUInt16LE(8, 10); // DEFLATE
  centralHeader.writeUInt16LE(dosTime, 12);
  centralHeader.writeUInt16LE(dosDate, 14);
  centralHeader.writeUInt32LE(crc, 16);
  centralHeader.writeUInt32LE(compressed.length, 20);
  centralHeader.writeUInt32LE(rawData.length, 24);
  centralHeader.writeUInt16LE(nameBuf.length, 28);
  centralHeader.writeUInt16LE(0, 30); // extra length
  centralHeader.writeUInt16LE(0, 32); // comment length
  centralHeader.writeUInt16LE(0, 34); // disk number start
  centralHeader.writeUInt16LE(0, 36); // internal attrs
  centralHeader.writeUInt32LE(0, 38); // external attrs
  centralHeader.writeUInt32LE(0, 42); // local header offset

  const centralDirLen = centralHeader.length + nameBuf.length;

  // End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // start disk
  eocd.writeUInt16LE(1, 8); // entries on disk
  eocd.writeUInt16LE(1, 10); // total entries
  eocd.writeUInt32LE(centralDirLen, 12); // central dir size
  eocd.writeUInt32LE(localRecordLen, 16); // central dir offset
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([localHeader, nameBuf, compressed, centralHeader, nameBuf, eocd]).toString('base64');
}

function normalizeBrevoAttachment(att: MailAttachmentPayload): { name: string; content: string } {
  if (att.filename.toLowerCase().endsWith('.json')) {
    const rawBuf = Buffer.from(att.contentBase64, 'base64');
    const baseName = att.filename.replace(/\.json$/i, '');
    return {
      name: `${baseName}_JSON.zip`,
      content: packSingleFileToZipBase64(att.filename, rawBuf),
    };
  }
  return {
    name: att.filename,
    content: att.contentBase64,
  };
}

/**
 * Envío unificado multi-empresa vía Brevo / Resend (o simulación controlada).
 * Remitente: "<Nombre Comercial>" <dte@dominio-plataforma> + Reply-To al correo real del cliente.
 */
export async function sendUnifiedMailServer(
  params: SendUnifiedMailParams
): Promise<SendUnifiedMailResult> {
  const tid = params.tenantId || DEFAULT_TENANT_ID;
  const env = getMailPlatformEnv();
  const [config, planBundle] = await Promise.all([
    loadTenantMailConfigServer(tid),
    getTenantPlanAndUsageServer(tid),
  ]);

  if (!isPlanEligibleForPaidFeatures(planBundle.plan)) {
    return {
      ok: false,
      mode: config.mail_mode,
      status: 'FAILED',
      provider: env.activeOutboundProvider,
      from: `"${config.company_name}" <${config.from_address}>`,
      replyTo: config.reply_to_email || undefined,
      error: `La suscripción de la empresa está en estado ${planBundle.plan.status}. Reactívala para enviar correos.`,
    };
  }

  const targetMode: MailMode =
    params.forceMode === 'simulation'
      ? 'simulation'
      : params.forceMode === 'live' && env.outboundConfigured
      ? 'live'
      : config.mail_mode;

  // Validar cuota mensual antes de enviar (solo si hay límite > 0)
  if (
    targetMode === 'live' &&
    config.mail_monthly_limit > 0 &&
    config.emails_sent_count >= config.mail_monthly_limit
  ) {
    return {
      ok: false,
      mode: targetMode,
      status: 'FAILED',
      provider: env.activeOutboundProvider,
      from: `"${config.company_name}" <${config.from_address}>`,
      replyTo: config.reply_to_email || undefined,
      error: `Cuota mensual de correo alcanzada (${config.emails_sent_count}/${config.mail_monthly_limit}). Amplía el límite en Super Admin.`,
      quota: { used: config.emails_sent_count, limit: config.mail_monthly_limit },
    };
  }

  // Resolver canal multi-correo por área (docCategory): Display Name, Reply-To y Copia Oculta Automática (BCC)
  const matchedChannel = (config.channels || []).find(
    (ch) => ch && ch.active !== false && ch.doc_category === params.docCategory && ch.reply_to_email?.trim()
  );

  const safeDisplayName =
    (matchedChannel?.display_name || config.company_name).replace(/["<>]/g, '').trim() || 'ERP NEXWAY';
  const fromHeader = `"${safeDisplayName}" <${config.from_address}>`;
  const replyToHeader = matchedChannel?.reply_to_email?.trim() || config.reply_to_email || undefined;

  const bccSet = new Set<string>();
  const toLower = params.to.trim().toLowerCase();
  if (matchedChannel?.bcc_to_channel_email && matchedChannel.reply_to_email?.trim()) {
    const em = matchedChannel.reply_to_email.trim();
    if (em.toLowerCase() !== toLower) bccSet.add(em);
  }
  if (matchedChannel?.extra_bcc && matchedChannel.extra_bcc.trim()) {
    matchedChannel.extra_bcc
      .split(',')
      .map((e) => e.trim())
      .filter((e) => e && e.includes('@') && e.toLowerCase() !== toLower)
      .forEach((e) => bccSet.add(e));
  }
  const resolvedBccList = Array.from(bccSet);

  const hasJson = Boolean(params.attachments?.some((a) => a.filename.toLowerCase().endsWith('.json')));
  const hasPdf = Boolean(params.attachments?.some((a) => a.filename.toLowerCase().endsWith('.pdf')));

  // MODO SIMULACIÓN (o sin API Key de salida aún configurada)
  if (targetMode === 'simulation' || !env.outboundConfigured) {
    const simId = `SIM-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    await recordMailLogServer({
      tenant_id: tid,
      doc_category: params.docCategory,
      doc_ref: params.docRef,
      to_email: params.to,
      cc_email: params.cc,
      reply_to: replyToHeader,
      subject: params.subject,
      provider: 'simulation',
      mode: 'simulation',
      provider_message_id: simId,
      status: 'SIMULATED',
      has_json: hasJson,
      has_pdf: hasPdf,
      created_by_email: params.createdByEmail,
    });

    return {
      ok: true,
      mode: 'simulation',
      status: 'SIMULATED',
      provider: 'simulation',
      providerMessageId: simId,
      from: fromHeader,
      replyTo: replyToHeader,
      quota: { used: config.emails_sent_count, limit: config.mail_monthly_limit },
    };
  }

  // MODO LIVE — BREVO TRANSACTIONAL EMAIL API (300/día gratis a cualquier destinatario)
  // Si Brevo falla por clave expirada/rechazada y RESEND_API_KEY está disponible, hace failover automático a Resend.
  if (env.activeOutboundProvider === 'brevo' && env.brevoApiKey) {
    let fallbackToResend = false;
    try {
      const brevoBody: Record<string, any> = {
        sender: {
          name: safeDisplayName,
          email: env.brevoSenderEmail,
        },
        to: [{ email: params.to.trim() }],
        subject: params.subject,
        htmlContent: params.html,
      };

      if (params.cc && params.cc.trim()) {
        brevoBody.cc = params.cc
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean)
          .map((email) => ({ email }));
      }

      if (replyToHeader) {
        brevoBody.replyTo = { email: replyToHeader, name: safeDisplayName };
      }

      if (resolvedBccList.length > 0) {
        brevoBody.bcc = resolvedBccList.map((email) => ({ email }));
      }

      if (Array.isArray(params.attachments) && params.attachments.length > 0) {
        brevoBody.attachment = params.attachments.map(normalizeBrevoAttachment);
      }

      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env.brevoApiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(brevoBody),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const rawMsg = String(data?.message || data?.code || `Error HTTP ${res.status} en Brevo`);
        const lowerMsg = rawMsg.toLowerCase();
        const isAuthError =
          res.status === 401 ||
          res.status === 403 ||
          lowerMsg.includes('key not found') ||
          lowerMsg.includes('api-key') ||
          lowerMsg.includes('api key') ||
          lowerMsg.includes('unauthorized');

        if ((isAuthError || res.status >= 500) && env.apiKey) {
          console.warn(`[mail-service] Brevo devolvió ${res.status} (${rawMsg}); aplicando respaldo automático con Resend.`);
          fallbackToResend = true;
        } else {
          const errMsg = isAuthError
            ? 'La clave API de Brevo (BREVO_API_KEY) fue rechazada o expiró. Regenera la clave en Brevo y actualízala en los secretos de Firebase App Hosting.'
            : rawMsg;
          await recordMailLogServer({
            tenant_id: tid,
            doc_category: params.docCategory,
            doc_ref: params.docRef,
            to_email: params.to,
            cc_email: params.cc,
            reply_to: replyToHeader,
            subject: params.subject,
            provider: 'brevo',
            mode: 'live',
            status: 'FAILED',
            has_json: hasJson,
            has_pdf: hasPdf,
            error_message: errMsg,
            created_by_email: params.createdByEmail,
          });
          return {
            ok: false,
            mode: 'live',
            status: 'FAILED',
            provider: 'brevo',
            from: fromHeader,
            replyTo: replyToHeader,
            error: errMsg,
          };
        }
      }

      if (!fallbackToResend) {
        const providerMsgId = String(data?.messageId || '');
        await Promise.all([
          incrementTenantEmailUsageServer(tid, 'sent'),
          recordMailLogServer({
            tenant_id: tid,
            doc_category: params.docCategory,
            doc_ref: params.docRef,
            to_email: params.to,
            cc_email: params.cc,
            reply_to: replyToHeader,
            subject: params.subject,
            provider: 'brevo',
            mode: 'live',
            provider_message_id: providerMsgId,
            status: 'SENT',
            has_json: hasJson,
            has_pdf: hasPdf,
            created_by_email: params.createdByEmail,
          }),
        ]);

        return {
          ok: true,
          mode: 'live',
          status: 'SENT',
          provider: 'brevo',
          providerMessageId: providerMsgId,
          from: fromHeader,
          replyTo: replyToHeader,
          quota: { used: config.emails_sent_count + 1, limit: config.mail_monthly_limit },
        };
      }
    } catch (err: any) {
      if (env.apiKey) {
        console.warn('[mail-service] Error de red en Brevo; intentando respaldo automático con Resend.');
        fallbackToResend = true;
      } else {
        const errMsg = err?.message || 'Error de red contactando Brevo';
        await recordMailLogServer({
          tenant_id: tid,
          doc_category: params.docCategory,
          doc_ref: params.docRef,
          to_email: params.to,
          cc_email: params.cc,
          reply_to: replyToHeader,
          subject: params.subject,
          provider: 'brevo',
          mode: 'live',
          status: 'FAILED',
          has_json: hasJson,
          has_pdf: hasPdf,
          error_message: errMsg,
          created_by_email: params.createdByEmail,
        });
        return {
          ok: false,
          mode: 'live',
          status: 'FAILED',
          provider: 'brevo',
          from: fromHeader,
          replyTo: replyToHeader,
          error: errMsg,
        };
      }
    }
  }

  // MODO LIVE — RESEND REST API
  try {
    const resendBody: Record<string, any> = {
      from: fromHeader,
      to: [params.to.trim()],
      subject: params.subject,
      html: params.html,
    };

    if (params.cc && params.cc.trim()) {
      resendBody.cc = params.cc
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
    }

    if (replyToHeader) {
      resendBody.reply_to = replyToHeader;
    }

    if (resolvedBccList.length > 0) {
      resendBody.bcc = resolvedBccList;
    }

    if (Array.isArray(params.attachments) && params.attachments.length > 0) {
      resendBody.attachments = params.attachments.map((att) => ({
        filename: att.filename,
        content: att.contentBase64,
        content_type: att.contentType,
      }));
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(resendBody),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const rawMsg = String(data?.message || data?.error || `Error HTTP ${res.status} en Resend`);
      const lowerMsg = rawMsg.toLowerCase();
      const errMsg =
        res.status === 401 ||
        lowerMsg.includes('key not found') ||
        lowerMsg.includes('api_key') ||
        lowerMsg.includes('api key') ||
        lowerMsg.includes('unauthorized')
          ? 'La clave API de Resend (RESEND_API_KEY) fue rechazada o expiró. Revisa los secretos de correo en Firebase App Hosting.'
          : rawMsg;
      await recordMailLogServer({
        tenant_id: tid,
        doc_category: params.docCategory,
        doc_ref: params.docRef,
        to_email: params.to,
        cc_email: params.cc,
        reply_to: replyToHeader,
        subject: params.subject,
        provider: 'resend',
        mode: 'live',
        status: 'FAILED',
        has_json: hasJson,
        has_pdf: hasPdf,
        error_message: errMsg,
        created_by_email: params.createdByEmail,
      });

      return {
        ok: false,
        mode: 'live',
        status: 'FAILED',
        provider: 'resend',
        from: fromHeader,
        replyTo: replyToHeader,
        error: errMsg,
      };
    }

    const providerMsgId = String(data?.id || '');
    await Promise.all([
      incrementTenantEmailUsageServer(tid, 'sent'),
      recordMailLogServer({
        tenant_id: tid,
        doc_category: params.docCategory,
        doc_ref: params.docRef,
        to_email: params.to,
        cc_email: params.cc,
        reply_to: replyToHeader,
        subject: params.subject,
        provider: 'resend',
        mode: 'live',
        provider_message_id: providerMsgId,
        status: 'SENT',
        has_json: hasJson,
        has_pdf: hasPdf,
        created_by_email: params.createdByEmail,
      }),
    ]);

    return {
      ok: true,
      mode: 'live',
      status: 'SENT',
      provider: 'resend',
      providerMessageId: providerMsgId,
      from: fromHeader,
      replyTo: replyToHeader,
      quota: { used: config.emails_sent_count + 1, limit: config.mail_monthly_limit },
    };
  } catch (err: any) {
    const errMsg = err?.message || 'Error de red contactando Resend';
    await recordMailLogServer({
      tenant_id: tid,
      doc_category: params.docCategory,
      doc_ref: params.docRef,
      to_email: params.to,
      cc_email: params.cc,
      reply_to: replyToHeader,
      subject: params.subject,
      provider: 'resend',
      mode: 'live',
      status: 'FAILED',
      has_json: hasJson,
      has_pdf: hasPdf,
      error_message: errMsg,
      created_by_email: params.createdByEmail,
    });
    return {
      ok: false,
      mode: 'live',
      status: 'FAILED',
      provider: 'resend',
      from: fromHeader,
      replyTo: replyToHeader,
      error: errMsg,
    };
  }
}

/**
 * Verificación criptográfica nativa de firma Svix (webhooks de Resend) con node:crypto.
 * Valida svix-id, svix-timestamp (tolerancia ±5 min) y HMAC-SHA256 con RESEND_WEBHOOK_SECRET.
 */
export function verifyResendWebhookSignature(
  rawBody: string,
  headers: Headers,
  secret: string
): boolean {
  if (!secret) return false;
  const svixId = headers.get('svix-id') || headers.get('webhook-id') || '';
  const svixTimestamp = headers.get('svix-timestamp') || headers.get('webhook-timestamp') || '';
  const svixSignature = headers.get('svix-signature') || headers.get('webhook-signature') || '';

  if (!svixId || !svixTimestamp || !svixSignature) return false;

  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > 300) return false; // anti-replay 5 minutos

  const secretKeyBase64 = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  const keyBytes = Buffer.from(secretKeyBase64, 'base64');
  const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expectedSig = crypto
    .createHmac('sha256', keyBytes)
    .update(signedPayload, 'utf8')
    .digest('base64');

  const candidates = svixSignature
    .split(' ')
    .map((part) => {
      const idx = part.indexOf(',');
      return idx >= 0 ? part.slice(idx + 1) : part;
    })
    .filter(Boolean);

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  return candidates.some((cand) => {
    const candBuf = Buffer.from(cand, 'utf8');
    if (candBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(candBuf, expectedBuf);
  });
}

export interface ResendReceivedAttachment {
  id: string;
  filename: string;
  content_type?: string;
  size?: number;
  download_url?: string;
}

/**
 * Consulta la lista de adjuntos de un correo entrante recibido por Resend.
 */
export async function fetchResendReceivedAttachments(
  emailId: string
): Promise<ResendReceivedAttachment[]> {
  const env = getMailPlatformEnv();
  if (!env.apiKey || !emailId) return [];

  const res = await fetch(
    `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}/attachments`,
    {
      headers: { Authorization: `Bearer ${env.apiKey}` },
      cache: 'no-store',
    }
  );

  if (!res.ok) return [];
  const json = await res.json().catch(() => ({}));
  const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
  return list.map((a: any) => ({
    id: String(a.id || ''),
    filename: String(a.filename || 'adjunto'),
    content_type: a.content_type || a.contentType || 'application/octet-stream',
    size: Number(a.size || 0),
    download_url: a.download_url || a.downloadUrl || undefined,
  }));
}

export async function downloadResendAttachmentBuffer(
  emailId: string,
  att: ResendReceivedAttachment
): Promise<Buffer | null> {
  const env = getMailPlatformEnv();
  if (!env.apiKey) return null;

  let downloadUrl = att.download_url;
  if (!downloadUrl && att.id) {
    const metaRes = await fetch(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(att.id)}`,
      {
        headers: { Authorization: `Bearer ${env.apiKey}` },
        cache: 'no-store',
      }
    );
    if (metaRes.ok) {
      const metaJson = await metaRes.json().catch(() => ({}));
      downloadUrl = metaJson?.download_url || metaJson?.data?.download_url;
      if (!downloadUrl && metaJson?.content) {
        return Buffer.from(String(metaJson.content), 'base64');
      }
    }
  }

  if (!downloadUrl) return null;
  const binRes = await fetch(downloadUrl, { cache: 'no-store' });
  if (!binRes.ok) return null;
  const arrBuf = await binRes.arrayBuffer();
  return Buffer.from(arrBuf);
}

/**
 * Descarga un adjunto recibido por Brevo Inbound Parsing usando su `DownloadToken`.
 * Documentación Brevo: GET /v3/inbound/attachments/{downloadToken}
 */
export async function downloadBrevoInboundAttachmentBuffer(
  downloadToken: string
): Promise<Buffer | null> {
  const env = getMailPlatformEnv();
  const cleanToken = String(downloadToken || '').trim();
  if (!env.brevoApiKey || !cleanToken) return null;

  try {
    const res = await fetch(
      `https://api.brevo.com/v3/inbound/attachments/${encodeURIComponent(cleanToken)}`,
      {
        headers: {
          'api-key': env.brevoApiKey,
          Accept: '*/*',
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!res.ok) return null;
    const arrBuf = await res.arrayBuffer();
    return Buffer.from(arrBuf);
  } catch {
    return null;
  }
}

/**
 * Extrae archivos `.json` de un Buffer `.zip` en memoria sin dependencias externas
 * (soporta métodos STORE=0 y DEFLATE=8 con límite anti-zip-bomb de 5 MB por archivo).
 */
export function extractJsonFilesFromZipBuffer(
  zipBuf: Buffer
): Array<{ filename: string; content: string }> {
  const results: Array<{ filename: string; content: string }> = [];
  if (!zipBuf || zipBuf.length < 30) return results;

  const MAX_ENTRIES = 12;
  const MAX_UNCOMPRESSED_BYTES = 5 * 1024 * 1024;

  // Buscar firma End of Central Directory (0x06054b50) desde el final del archivo
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= minOffset; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset >= 0) {
    const totalEntries = Math.min(zipBuf.readUInt16LE(eocdOffset + 10), MAX_ENTRIES);
    const centralDirOffset = zipBuf.readUInt32LE(eocdOffset + 16);
    let pos = centralDirOffset;

    for (let idx = 0; idx < totalEntries && pos + 46 <= zipBuf.length; idx++) {
      if (zipBuf.readUInt32LE(pos) !== 0x02014b50) break;
      const compressionMethod = zipBuf.readUInt16LE(pos + 10);
      const compressedSize = zipBuf.readUInt32LE(pos + 20);
      const uncompressedSize = zipBuf.readUInt32LE(pos + 24);
      const nameLen = zipBuf.readUInt16LE(pos + 28);
      const extraLen = zipBuf.readUInt16LE(pos + 30);
      const commentLen = zipBuf.readUInt16LE(pos + 32);
      const localHeaderOffset = zipBuf.readUInt32LE(pos + 42);

      const entryName = zipBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
      pos += 46 + nameLen + extraLen + commentLen;

      if (
        !entryName.toLowerCase().endsWith('.json') ||
        entryName.includes('__MACOSX/') ||
        uncompressedSize > MAX_UNCOMPRESSED_BYTES ||
        localHeaderOffset + 30 > zipBuf.length
      ) {
        continue;
      }

      if (zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;
      const lNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > zipBuf.length) continue;

      const slice = zipBuf.subarray(dataStart, dataEnd);
      try {
        let raw: Buffer | null = null;
        if (compressionMethod === 0) {
          raw = slice;
        } else if (compressionMethod === 8) {
          raw = zlib.inflateRawSync(slice, { maxOutputLength: MAX_UNCOMPRESSED_BYTES });
        }
        if (raw && raw.length > 0) {
          const cleanName = entryName.split('/').pop() || 'dte.json';
          results.push({ filename: cleanName, content: raw.toString('utf8') });
        }
      } catch {
        // Ignorar entrada dañada o método no soportado
      }
    }
  }

  return results;
}

/**
 * Resuelve a qué tenant_id pertenece un correo destinatario (ej. compras.ferreteria@inbound.dominio.com).
 */
export async function resolveTenantByInboundRecipients(
  recipients: string[]
): Promise<{ tenantId: string; alias: string } | null> {
  const sb = getAdminSupabase();
  const normalizedAliases = recipients
    .map((r) => {
      const match = String(r || '').match(/([a-zA-Z0-9._+-]+)@/);
      return (match ? match[1] : String(r || '')).toLowerCase().trim();
    })
    .filter(Boolean);

  if (normalizedAliases.length === 0) return null;

  // 1. Buscar en public.tenants.inbound_alias
  try {
    const { data: tenants } = await sb
      .from('tenants')
      .select('id, inbound_alias');
    if (Array.isArray(tenants)) {
      for (const t of tenants) {
        const alias = String((t as any).inbound_alias || '').toLowerCase().trim();
        if (alias && normalizedAliases.includes(alias)) {
          return { tenantId: String(t.id), alias };
        }
      }
    }
  } catch {
    // ignore if column not yet created
  }

  // 2. Fallback: buscar en system_config nexway_unified_mail_settings::*
  try {
    const { data: cfgs } = await sb
      .from('system_config')
      .select('key, value')
      .like('key', `${MAIL_SETTINGS_FALLBACK_KEY}::%`);
    if (Array.isArray(cfgs)) {
      for (const row of cfgs) {
        const val = row.value as any;
        const alias = String(val?.inbound_alias || '').toLowerCase().trim();
        if (alias && normalizedAliases.includes(alias)) {
          const tid = String(row.key).replace(`${MAIL_SETTINGS_FALLBACK_KEY}::`, '');
          return { tenantId: tid, alias };
        }
      }
    }
  } catch {
    // ignore
  }

  // 3. Compatibilidad empresa principal si llega a compras.principal / compras.tenant-principal
  const principalAliases = ['compras.principal', 'compras.tenant-principal', 'compras'];
  const matchedPrincipal = normalizedAliases.find((a) => principalAliases.includes(a));
  if (matchedPrincipal) {
    return { tenantId: DEFAULT_TENANT_ID, alias: matchedPrincipal };
  }

  return null;
}
