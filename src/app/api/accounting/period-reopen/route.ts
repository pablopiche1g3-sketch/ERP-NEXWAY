import { NextRequest, NextResponse } from 'next/server';
import { requireServerRole } from '@/lib/security/server-rbac';
import { createSupabaseServiceClient } from '@/supabase/server';
import { verifyInternalAuthPinServer } from '@/lib/dte/tenant-store';

export const runtime = 'nodejs';

/**
 * Cierre y Reapertura segura de Períodos Contables en Servidor.
 * - Solo accesible para rol ADMIN.
 * - Reabrir exige PIN válido de Gerencia/Admin (verificado en servidor con rate limit) + motivo >= 6 caracteres.
 * - Escribe auditoría inmutable CRITICAL en `public.audit_logs`.
 */
export async function POST(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim().toLowerCase();
    const periodKey = String(body?.periodKey || '').trim();

    if (!/^\d{4}-\d{2}$/.test(periodKey)) {
      return NextResponse.json(
        { ok: false, error: 'Período contable inválido (formato requerido YYYY-MM).' },
        { status: 400 }
      );
    }

    const admin = createSupabaseServiceClient();
    if (!admin) {
      return NextResponse.json(
        { ok: false, error: 'Cliente administrativo de base de datos no disponible.' },
        { status: 500 }
      );
    }

    const { data: cfgRow } = await admin
      .from('system_config')
      .select('value')
      .eq('key', 'accounting_closed_periods')
      .maybeSingle();

    const currentMap: Record<string, any> =
      cfgRow?.value && typeof cfgRow.value === 'object' ? { ...(cfgRow.value as Record<string, any>) } : {};

    if (action === 'reopen') {
      const pin = String(body?.pin || '').trim();
      const reason = String(body?.reason || '').trim();
      if (pin.length < 4) {
        return NextResponse.json(
          { ok: false, error: 'Se requiere PIN administrativo válido para reabrir un período cerrado.' },
          { status: 400 }
        );
      }
      if (reason.length < 6) {
        return NextResponse.json(
          { ok: false, error: 'Debes indicar un motivo de reapertura (mínimo 6 caracteres).' },
          { status: 400 }
        );
      }

      const pinCheck = await verifyInternalAuthPinServer(pin, auth.ctx.email, req);
      if (!pinCheck.ok) {
        return NextResponse.json(
          { ok: false, error: pinCheck.reason || 'PIN administrativo incorrecto.' },
          { status: 403 }
        );
      }

      const prevMeta = currentMap[periodKey] || null;
      delete currentMap[periodKey];

      const { error: upsertErr } = await admin
        .from('system_config')
        .upsert({ key: 'accounting_closed_periods', value: currentMap }, { onConflict: 'key' });
      if (upsertErr) throw upsertErr;

      try {
        await admin.from('audit_logs').insert({
          tenant_id: 'tenant-principal',
          entity_type: 'accounting_period',
          entity_id: periodKey,
          action: 'REAPERTURA_PERIODO_CONTABLE',
          antes: prevMeta,
          despues: {
            module: 'CONTABILIDAD',
            entity: periodKey,
            summary: `Período ${periodKey} reabierto por ${pinCheck.authorizedBy || auth.ctx.email}. Motivo: ${reason}`,
            userEmail: auth.ctx.email,
            severity: 'CRITICAL',
          },
          motivo: reason,
          usuario_id: auth.ctx.userId || null,
          aprobado_por: pinCheck.authorizedBy || auth.ctx.email,
        });
      } catch {
        // non-blocking
      }

      return NextResponse.json({
        ok: true,
        closedPeriods: currentMap,
        authorizedBy: pinCheck.authorizedBy || auth.ctx.email,
      });
    }

    if (action === 'close') {
      const summary = body?.summary && typeof body.summary === 'object' ? body.summary : {};
      currentMap[periodKey] = {
        closedAt: new Date().toISOString(),
        closedBy: auth.ctx.email,
        ...summary,
      };

      const { error: upsertErr } = await admin
        .from('system_config')
        .upsert({ key: 'accounting_closed_periods', value: currentMap }, { onConflict: 'key' });
      if (upsertErr) throw upsertErr;

      try {
        await admin.from('audit_logs').insert({
          tenant_id: 'tenant-principal',
          entity_type: 'accounting_period',
          entity_id: periodKey,
          action: 'CIERRE_PERIODO_CONTABLE',
          antes: null,
          despues: {
            module: 'CONTABILIDAD',
            entity: periodKey,
            summary: `Período tributario ${periodKey} cerrado y bloqueado por ${auth.ctx.email}.`,
            userEmail: auth.ctx.email,
            severity: 'WARNING',
            metadata: summary,
          },
          motivo: `Cierre mensual ${periodKey}`,
          usuario_id: auth.ctx.userId || null,
          aprobado_por: auth.ctx.email,
        });
      } catch {
        // non-blocking
      }

      return NextResponse.json({
        ok: true,
        closedPeriods: currentMap,
      });
    }

    return NextResponse.json({ ok: false, error: 'Acción no soportada (use close o reopen).' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error gestionando período contable.' },
      { status: 500 }
    );
  }
}
