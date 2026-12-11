import { NextRequest, NextResponse } from 'next/server';
import {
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
    return NextResponse.json({
      ok: true,
      items,
      usingSqlTables,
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
