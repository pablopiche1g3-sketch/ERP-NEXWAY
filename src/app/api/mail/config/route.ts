import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_TENANT_ID } from '@/lib/tenant-plans';
import {
  getAdminSupabase,
  getRequestAuthUser,
  resolveTenantIdForUser,
} from '@/lib/tenant-plan-server';
import {
  loadTenantMailConfigServer,
  saveTenantMailConfigServer,
  type MailAreaChannel,
  type MailMode,
} from '@/lib/mail/mail-service';
import { requireServerAuth, requireServerRole } from '@/lib/security/server-rbac';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const authCheck = await requireServerAuth(req);
  if (!authCheck.ok) return authCheck.response;

  try {
    const authUser = await getRequestAuthUser(req);
    const { searchParams } = new URL(req.url);
    const tenantId = authUser
      ? await resolveTenantIdForUser(authUser.id)
      : String(searchParams.get('tenantId') || DEFAULT_TENANT_ID).trim() || DEFAULT_TENANT_ID;

    const config = await loadTenantMailConfigServer(tenantId);

    // Traer últimos 20 logs de salida si la tabla existe
    let recentLogs: any[] = [];
    try {
      const sb = getAdminSupabase();
      const { data } = await sb
        .from('mail_logs')
        .select('*')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(20);
      if (Array.isArray(data)) recentLogs = data;
    } catch {
      // ignore if not migrated yet
    }

    return NextResponse.json({
      ok: true,
      config,
      recentLogs,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'No se pudo cargar la configuración de correo.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const roleCheck = await requireServerRole(req, ['ADMIN', 'ENCARGADO']);
  if (!roleCheck.ok) return roleCheck.response;

  try {
    const authUser = await getRequestAuthUser(req);
    const body = await req.json().catch(() => ({}));
    const tenantId = authUser
      ? await resolveTenantIdForUser(authUser.id)
      : String(body?.tenantId || DEFAULT_TENANT_ID).trim() || DEFAULT_TENANT_ID;

    const patch: {
      inbound_alias?: string;
      reply_to_email?: string;
      mail_mode?: MailMode;
      auto_send_cf_without_email?: boolean;
      channels?: MailAreaChannel[];
    } = {};

    if (typeof body?.inbound_alias === 'string' && body.inbound_alias.trim()) {
      patch.inbound_alias = body.inbound_alias.trim();
    }
    if (typeof body?.reply_to_email === 'string') {
      patch.reply_to_email = body.reply_to_email.trim();
    }
    if (body?.mail_mode === 'simulation' || body?.mail_mode === 'live') {
      patch.mail_mode = body.mail_mode;
    }
    if (typeof body?.auto_send_cf_without_email === 'boolean') {
      patch.auto_send_cf_without_email = body.auto_send_cf_without_email;
    }
    if (Array.isArray(body?.channels)) {
      patch.channels = body.channels;
    }

    const updated = await saveTenantMailConfigServer(tenantId, patch);
    return NextResponse.json({ ok: true, config: updated });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'No se pudo actualizar la configuración de correo.' },
      { status: 500 }
    );
  }
}
