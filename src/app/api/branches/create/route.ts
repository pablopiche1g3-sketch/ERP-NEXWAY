import { NextRequest, NextResponse } from 'next/server';
import {
  assertResourceLimitServer,
  getAdminSupabase,
} from '@/lib/tenant-plan-server';
import { requireServerRole } from '@/lib/security/server-rbac';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const name = String(body?.name || '').trim();
    if (!name) {
      return NextResponse.json(
        { ok: false, error: 'El nombre de la sucursal es requerido.' },
        { status: 400 }
      );
    }

    const limitCheck = await assertResourceLimitServer(req, 'branches');
    if (!limitCheck.allowed) {
      return NextResponse.json(
        { ok: false, code: limitCheck.code, error: limitCheck.message },
        { status: 403 }
      );
    }

    const sb = getAdminSupabase();
    const { data, error } = await sb
      .from('branches')
      .insert({ name })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { ok: false, error: error.message || 'No se pudo crear la sucursal.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, branch: data });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error interno al crear sucursal.' },
      { status: 500 }
    );
  }
}
