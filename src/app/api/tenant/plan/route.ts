import { NextRequest, NextResponse } from 'next/server';
import {
  getRequestAuthUser,
  getTenantPlanAndUsageServer,
  isSuperAdminEmailServer,
  resolveTenantIdForUser,
} from '@/lib/tenant-plan-server';
import { DEFAULT_TENANT_ID } from '@/lib/tenant-plans';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const authUser = await getRequestAuthUser(req);
    const tenantId = authUser
      ? await resolveTenantIdForUser(authUser.id)
      : DEFAULT_TENANT_ID;

    const { tenant, plan, usage, usingSqlTables } =
      await getTenantPlanAndUsageServer(tenantId);

    const isSuperAdmin = Boolean(authUser && isSuperAdminEmailServer(authUser.email));

    return NextResponse.json({
      ok: true,
      tenant,
      plan,
      usage,
      isSuperAdmin,
      usingSqlTables,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'No se pudo cargar el plan de la empresa.' },
      { status: 500 }
    );
  }
}
