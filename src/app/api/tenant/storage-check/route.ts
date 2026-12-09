import { NextRequest, NextResponse } from 'next/server';
import { assertAndConsumeStorageQuotaServer } from '@/lib/tenant-plan-server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const fileSizeBytes = Math.max(0, Number(body?.fileSizeBytes) || 0);
    const explicitTenantId = body?.tenantId ? String(body.tenantId) : null;

    const check = await assertAndConsumeStorageQuotaServer(
      req,
      fileSizeBytes,
      explicitTenantId
    );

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
