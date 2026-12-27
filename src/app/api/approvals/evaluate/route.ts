import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/security/server-rbac';
import { createSupabaseServiceClient } from '@/supabase/server';
import {
  APPROVAL_MATRIX_CONFIG_KEY,
  DEFAULT_APPROVAL_MATRIX,
  evaluateApprovalMatrix,
  type ApprovalMatrixRule,
  type ApprovalOperationType,
} from '@/lib/approval-matrix';

export const runtime = 'nodejs';

/**
 * Evalúa en el servidor la Matriz de Autorizaciones para una operación, monto y sucursal,
 * verificando si el usuario actual cumple el nivel jerárquico requerido.
 */
export async function POST(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const operation = String(body?.operation || '').trim() as ApprovalOperationType;
    const amount = Number(body?.amount || 0);
    const branchId = body?.branchId ? String(body.branchId) : null;

    if (!operation) {
      return NextResponse.json({ ok: false, error: 'Operación requerida.' }, { status: 400 });
    }

    const admin = createSupabaseServiceClient();
    let rules: ApprovalMatrixRule[] = [...DEFAULT_APPROVAL_MATRIX];

    if (admin) {
      const { data } = await admin
        .from('system_config')
        .select('value')
        .eq('key', APPROVAL_MATRIX_CONFIG_KEY)
        .maybeSingle();
      if (Array.isArray(data?.value)) {
        const byOp = new Map<string, ApprovalMatrixRule>();
        DEFAULT_APPROVAL_MATRIX.forEach((r) => byOp.set(r.operation, { ...r }));
        (data.value as ApprovalMatrixRule[]).forEach((r) => {
          if (r?.operation && byOp.has(r.operation)) {
            byOp.set(r.operation, { ...byOp.get(r.operation)!, ...r });
          }
        });
        rules = Array.from(byOp.values());
      }
    }

    const evaluation = evaluateApprovalMatrix({ rules, operation, amount, branchId });
    const callerCanSelfApprove =
      evaluation.requiredLevel === 'AUTO' ||
      (evaluation.requiredLevel === 'ENCARGADO' && auth.ctx.isSupervisorOrAdmin) ||
      (evaluation.requiredLevel === 'ADMIN' && auth.ctx.isAdmin);

    return NextResponse.json({
      ok: true,
      operation,
      amount,
      requiredLevel: evaluation.requiredLevel,
      requireReason: evaluation.requireReason,
      callerCanSelfApprove,
      callerRole: auth.ctx.canonicalRole,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error evaluando matriz de autorizaciones.' },
      { status: 500 }
    );
  }
}
