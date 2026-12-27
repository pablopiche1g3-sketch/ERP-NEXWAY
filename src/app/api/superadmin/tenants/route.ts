import { NextRequest, NextResponse } from 'next/server';
import {
  getAdminSupabase,
  getRequestAuthUser,
  isSuperAdminEmailServer,
  listAllTenantsWithPlansServer,
  upsertTenantAndPlanServer,
} from '@/lib/tenant-plan-server';
import { verifyInternalAuthPinServer } from '@/lib/dte/tenant-store';
import {
  saveTenantMailConfigServer,
  slugifyInboundAlias,
} from '@/lib/mail/mail-service';

export const runtime = 'nodejs';

async function authorizeSuperAdmin(req: NextRequest, pinFromBody?: string) {
  const authUser = await getRequestAuthUser(req);
  if (!authUser) {
    return {
      ok: false as const,
      status: 401,
      error: 'Sesión no autenticada.',
    };
  }

  if (!isSuperAdminEmailServer(authUser.email)) {
    return {
      ok: false as const,
      status: 403,
      error: 'Acceso denegado: este panel es exclusivo del Super Admin de la plataforma.',
    };
  }

  const pin = (pinFromBody ?? req.headers.get('x-superadmin-pin') ?? '').trim();
  const pinRes = await verifyInternalAuthPinServer(pin, authUser.email);
  if (!pinRes.ok) {
    return {
      ok: false as const,
      status: 403,
      requiresPin: true,
      error: pinRes.reason || 'PIN de autorización interno inválido.',
    };
  }

  return {
    ok: true as const,
    user: authUser,
    authorizedBy: pinRes.authorizedBy || authUser.email,
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeSuperAdmin(req);
    if (!auth.ok) {
      return NextResponse.json(
        { ok: false, requiresPin: auth.requiresPin, error: auth.error },
        { status: auth.status }
      );
    }

    const { items, usingSqlTables } = await listAllTenantsWithPlansServer();

    // Salud operativa de plataforma (sin exponer secretos ni certificados)
    let platformHealth = {
      lastBackupAt: null as string | null,
      mailSent30d: 0,
      mailFailed30d: 0,
      contingencyPendingCount: 0,
      fiscalCertConfigured: false,
      schemaVersion: null as string | null,
    };
    try {
      const sb = getAdminSupabase();
      const since30d = new Date(Date.now() - 30 * 86400000).toISOString();
      const [backupRes, mailRes, contRes, metaRes, verRes] = await Promise.all([
        sb
          .from('audit_logs')
          .select('created_at')
          .eq('action', 'BACKUP_JSON_EXPORTED')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        sb.from('mail_logs').select('status').gte('created_at', since30d).limit(500),
        sb.from('system_config').select('value').eq('key', 'dte_contingency_sessions').maybeSingle(),
        sb.from('system_config').select('value').eq('key', 'hacienda_fiscal_tenants_meta').maybeSingle(),
        sb.from('schema_version').select('version').order('applied_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      const mailList = Array.isArray(mailRes.data) ? mailRes.data : [];
      const contSessions = Array.isArray(contRes.data?.value) ? (contRes.data.value as any[]) : [];
      const pendingCont = contSessions.reduce(
        (acc: number, s: any) =>
          acc + (Array.isArray(s?.dtes) ? s.dtes.filter((d: any) => !d?.transmitted && d?.status !== 'PROCESADO').length : 0),
        0
      );
      const metaObj = metaRes.data?.value && typeof metaRes.data.value === 'object' ? (metaRes.data.value as Record<string, any>) : {};
      const hasCert = Object.values(metaObj).some((m: any) => Boolean(m?.hasProdCert || m?.hasTestCert));

      platformHealth = {
        lastBackupAt: backupRes.data?.created_at || null,
        mailSent30d: mailList.filter((m: any) => String(m.status || '').toUpperCase() !== 'ERROR' && String(m.status || '').toUpperCase() !== 'FAILED').length,
        mailFailed30d: mailList.filter((m: any) => String(m.status || '').toUpperCase() === 'ERROR' || String(m.status || '').toUpperCase() === 'FAILED').length,
        contingencyPendingCount: pendingCont,
        fiscalCertConfigured: hasCert,
        schemaVersion: verRes.data?.version || null,
      };
    } catch {
      // non-blocking
    }

    return NextResponse.json({
      ok: true,
      items,
      usingSqlTables,
      platformHealth,
      superAdminEmail: auth.user.email,
      authorizedBy: auth.authorizedBy,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error cargando empresas en Super Admin.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || 'upsert');

    const auth = await authorizeSuperAdmin(req, body?.pin);
    if (!auth.ok) {
      return NextResponse.json(
        { ok: false, requiresPin: auth.requiresPin, error: auth.error },
        { status: auth.status }
      );
    }

    if (action === 'verify_pin') {
      const { items, usingSqlTables } = await listAllTenantsWithPlansServer();
      return NextResponse.json({
        ok: true,
        authorizedBy: auth.authorizedBy,
        superAdminEmail: auth.user.email,
        items,
        usingSqlTables,
      });
    }

    if (action === 'upsert') {
      const tenant = body?.tenant;
      const plan = body?.plan || {};
      if (!tenant?.name || !String(tenant.name).trim()) {
        return NextResponse.json(
          { ok: false, error: 'El nombre de la empresa es obligatorio.' },
          { status: 400 }
        );
      }

      const saved = await upsertTenantAndPlanServer({
        tenant,
        plan,
        resetMonthlyAiUsage: Boolean(body?.resetMonthlyAiUsage),
      });

      // Asignar automáticamente alias único receptor DTE y cuota mensual de correo según plan
      try {
        const planCode = String(saved.plan.plan_code || 'FULL').toUpperCase();
        const defaultMailLimit =
          planCode === 'FULL' ? 2500 : planCode === 'CUSTOM' ? 1000 : 300;
        await saveTenantMailConfigServer(saved.tenant.id, {
          inbound_alias:
            body?.tenant?.inbound_alias ||
            slugifyInboundAlias(
              saved.tenant.commercial_name || saved.tenant.name || saved.tenant.id
            ),
          reply_to_email:
            body?.tenant?.reply_to_email || saved.tenant.owner_email || undefined,
          mail_monthly_limit:
            typeof body?.plan?.mail_monthly_limit === 'number'
              ? body.plan.mail_monthly_limit
              : defaultMailLimit,
        });
      } catch {
        // No bloquear el alta si la migración de correo aún no fue corrida
      }

      const refreshed = await listAllTenantsWithPlansServer();
      return NextResponse.json({
        ok: true,
        saved,
        items: refreshed.items,
        usingSqlTables: refreshed.usingSqlTables,
      });
    }

    return NextResponse.json({ ok: false, error: 'Acción no reconocida.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error ejecutando operación de Super Admin.' },
      { status: 500 }
    );
  }
}
