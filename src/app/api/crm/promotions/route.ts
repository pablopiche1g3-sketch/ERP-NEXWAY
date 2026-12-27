import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/supabase/server';
import { requireServerAuth, requireServerRole } from '@/lib/security/server-rbac';

async function getTenantId(admin: any, userId: string): Promise<string> {
  try {
    const { data } = await admin
      .from('profiles')
      .select('tenant_id, permissions')
      .eq('id', userId)
      .maybeSingle();
    return String(data?.tenant_id || data?.permissions?.tenant_id || 'tenant-principal').trim();
  } catch {
    return 'tenant-principal';
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;

  const admin = createSupabaseServiceClient();
  if (!admin) return NextResponse.json({ promotions: [], settings: null });

  const tenantId = await getTenantId(admin, auth.ctx.userId);
  const [promosRes, setRes] = await Promise.all([
    admin
      .from('promociones_comerciales')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .then((r) => r.data || [], () => []),
    admin
      .from('commercial_settings')
      .select('*')
      .eq('tenant_id', tenantId)
      .maybeSingle()
      .then((r) => r.data, () => null),
  ]);

  return NextResponse.json({
    promotions: promosRes,
    settings: setRes || {
      tenant_id: tenantId,
      default_quote_validity_days: 5,
      default_followup_hours: 48,
      min_margin_pct: 15,
      stagnant_quote_hours: 72,
      factory_discount_pct: 12,
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN', 'ENCARGADO']);
  if (!auth.ok) return auth.response;

  const admin = createSupabaseServiceClient();
  if (!admin) return NextResponse.json({ error: 'Supabase no configurado.' }, { status: 500 });

  const tenantId = await getTenantId(admin, auth.ctx.userId);
  const body = await req.json().catch(() => ({}));

  // Validación obligatoria en servidor del piso de margen mínimo (`commercial_settings.min_margin_pct`)
  const requestedDiscountPct = Number(body?.descuento_max_pct || 0);
  const { data: settingsRow } = await admin
    .from('commercial_settings')
    .select('min_margin_pct')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  const minMarginPct = Number(settingsRow?.min_margin_pct ?? 15);
  const maxAllowedDiscountPct = Math.max(0, 100 - minMarginPct);

  if (requestedDiscountPct < 0 || requestedDiscountPct > maxAllowedDiscountPct) {
    return NextResponse.json(
      {
        error: `Descuento (${requestedDiscountPct}%) excede el máximo permitido (${maxAllowedDiscountPct}%) para proteger el piso de margen mínimo (${minMarginPct}%).`,
      },
      { status: 400 }
    );
  }

  if (body?.id) {
    const { data, error } = await admin
      .from('promociones_comerciales')
      .update({
        nombre: body.nombre,
        tipo: body.tipo || 'DESCUENTO_LINEA',
        descuento_max_pct: Number(body.descuento_max_pct || 0),
        fecha_inicio: body.fecha_inicio || new Date().toISOString(),
        fecha_fin: body.fecha_fin || null,
        activa: body.activa !== undefined ? Boolean(body.activa) : true,
        regla_json: body.regla_json || {},
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.id)
      .eq('tenant_id', tenantId)
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, promotion: data });
  }

  const { data, error } = await admin
    .from('promociones_comerciales')
    .insert({
      tenant_id: tenantId,
      nombre: String(body?.nombre || '').trim(),
      tipo: String(body?.tipo || 'DESCUENTO_LINEA').toUpperCase(),
      descuento_max_pct: Number(body?.descuento_max_pct || 0),
      fecha_inicio: body?.fecha_inicio || new Date().toISOString(),
      fecha_fin: body?.fecha_fin || null,
      activa: body?.activa !== undefined ? Boolean(body.activa) : true,
      regla_json: body?.regla_json || {},
      created_by: auth.ctx.email,
    })
    .select('*')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, promotion: data });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN', 'ENCARGADO']);
  if (!auth.ok) return auth.response;

  const admin = createSupabaseServiceClient();
  if (!admin) return NextResponse.json({ error: 'Supabase no configurado.' }, { status: 500 });

  const tenantId = await getTenantId(admin, auth.ctx.userId);
  const body = await req.json().catch(() => ({}));
  const s = body?.settings || body || {};

  const { data, error } = await admin
    .from('commercial_settings')
    .upsert(
      {
        tenant_id: tenantId,
        default_quote_validity_days: Math.max(1, Number(s.default_quote_validity_days || 5)),
        default_followup_hours: Math.max(1, Number(s.default_followup_hours || 48)),
        min_margin_pct: Math.max(0, Number(s.min_margin_pct ?? 15)),
        stagnant_quote_hours: Math.max(1, Number(s.stagnant_quote_hours || 72)),
        factory_discount_pct: Math.max(0, Number(s.factory_discount_pct ?? 12)),
        updated_by: auth.ctx.email,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id' }
    )
    .select('*')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, settings: data });
}
