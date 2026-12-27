import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/security/server-rbac';
import { assertAndConsumeStorageQuotaServer } from '@/lib/tenant-plan-server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const fileSizeBytes = Math.max(0, Number(body?.fileSizeBytes) || 0);

    // Nunca aceptar tenantId arbitrario del body (anti-IDOR): siempre resolver del usuario autenticado
    const check = await assertAndConsumeStorageQuotaServer(req, fileSizeBytes, null);

    if (!check.allowed) {
      return NextResponse.json(
        {
          ok: false,
          code: check.code,
          error: check.message,
          usage: check.usage,
          limitMb: check.plan.storage_limit_mb,
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      usage: check.usage,
      limitMb: check.plan.storage_limit_mb,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error validando cuota de almacenamiento.' },
      { status: 500 }
    );
  }
}
