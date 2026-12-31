import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/supabase/server';
import { requireServerAuth } from '@/lib/security/server-rbac';
import { verifyHashedOrLegacyPin } from '@/lib/security/pin-hash';
import {
  checkRateLimit,
  clearRateLimit,
  recordRateLimitFailure,
} from '@/lib/security/rate-limiter';

const SUPERVISOR_ROLES = new Set([
  'admin',
  'administrador',
  'gerencia',
  'gerente',
  'superadmin',
  'super_admin',
  'encargado',
  'supervisor',
  'sub_encargado',
]);

async function resolveTenantId(admin: any, userId: string, email: string): Promise<string> {
  try {
    const { data } = await admin
      .from('profiles')
      .select('tenant_id, permissions')
      .or(`id.eq.${userId},email.eq.${email}`)
      .limit(1)
      .maybeSingle();
    return String(data?.tenant_id || data?.permissions?.tenant_id || 'tenant-principal').trim();
  } catch {
    return 'tenant-principal';
  }
}

async function verifyPinInternal(params: {
  admin: any;
  req: NextRequest;
  callerEmail: string;
  tenantId: string;
  pin: string;
  requireSupervisorOnly: boolean;
}): Promise<{
  ok: boolean;
  userId?: string;
  userName?: string;
  userEmail?: string;
  role?: string;
  error?: string;
  status?: number;
}> {
  const { admin, req, callerEmail, tenantId, pin, requireSupervisorOnly } = params;
  const cleanPin = String(pin || '').trim();
  if (cleanPin.length < 4) {
    return { ok: false, error: 'PIN requerido (mínimo 4 dígitos).', status: 400 };
  }

  const rl = await checkRateLimit({ req, action: 'PIN_VERIFY', identifier: callerEmail });
  if (!rl.allowed) {
    return { ok: false, error: rl.message || 'Demasiados intentos de PIN.', status: 429 };
  }

  const [profilesRes, cfgRes] = await Promise.all([
    admin.from('profiles').select('id, email, role, tenant_id, permissions'),
    admin
      .from('system_config')
      .select('key, value')
      .in('key', ['credit_override_settings', 'app_users_registry']),
  ]);

  const profiles = (profilesRes.data || []).filter((p: any) => {
    const pTenant = String(p?.tenant_id || p?.permissions?.tenant_id || 'tenant-principal').trim();
    return pTenant === tenantId;
  });
  const cfgRows = cfgRes.data || [];
  const masterRow = cfgRows.find((r: any) => r.key === 'credit_override_settings');
  const regRow = cfgRows.find((r: any) => r.key === 'app_users_registry');
  const regUsers: any[] = Array.isArray(regRow?.value) ? regRow.value : [];

  type Cand = { id: string; email: string; name: string; role: string; stored: string };
  const cands: Cand[] = [];

  for (const p of profiles) {
    const perms = p?.permissions || {};
    const st = String(perms.status || 'ACTIVO').toLowerCase();
    const stored = String(perms.pin_hash || perms.pin_code || '').trim();
    if (!stored || st === 'inactivo' || st === 'suspended') continue;
    cands.push({
      id: String(p.id),
      email: String(p.email || '').toLowerCase(),
      name: String(perms.full_name || p.email || 'Usuario'),
      role: String(p.role || '').toLowerCase(),
      stored,
    });
  }

  for (const u of regUsers) {
    const st = String(u?.status || 'ACTIVO').toLowerCase();
    const stored = String(u?.pin_hash || u?.pin_code || '').trim();
    if (!stored || st === 'inactivo' || st === 'suspended') continue;
    cands.push({
      id: String(u.id || u.email || 'reg-user'),
      email: String(u.email || '').toLowerCase(),
      name: String(u.full_name || u.name || u.email || 'Usuario'),
      role: String(u.role || '').toLowerCase(),
      stored,
    });
  }

  for (const c of cands) {
    if (requireSupervisorOnly && !SUPERVISOR_ROLES.has(c.role)) continue;
    if (verifyHashedOrLegacyPin(cleanPin, c.stored).match) {
      await clearRateLimit({ req, action: 'PIN_VERIFY', identifier: callerEmail });
      return { ok: true, userId: c.id, userName: c.name, userEmail: c.email, role: c.role };
    }
  }

  const masterStored = String(
    masterRow?.value?.managerPinHash || masterRow?.value?.managerPin || ''
  ).trim();
  if (masterStored && verifyHashedOrLegacyPin(cleanPin, masterStored).match) {
    await clearRateLimit({ req, action: 'PIN_VERIFY', identifier: callerEmail });
    return {
      ok: true,
      userId: 'master-pin',
      userName: 'Gerencia / Autorización Maestra',
      userEmail: callerEmail,
      role: 'gerencia',
    };
  }

  await recordRateLimitFailure({ req, action: 'PIN_VERIFY', identifier: callerEmail });
  return {
    ok: false,
    error: requireSupervisorOnly
      ? 'Se requiere PIN válido de Encargado o Gerencia para esta autorización.'
      : 'PIN de vendedor incorrecto.',
    status: 403,
  };
}

async function resilientQuotationWrite(
  admin: any,
  mode: 'insert' | 'update',
  payload: Record<string, any>,
  quoteId?: string,
  fallbackExistingRow?: any
): Promise<{ data: any; error: any }> {
  const attempt: Record<string, any> = { ...payload };
  const maxRetries = Object.keys(attempt).length + 2;

  for (let i = 0; i < maxRetries; i++) {
    const keys = Object.keys(attempt);
    if (keys.length === 0) {
      if (mode === 'update' && fallbackExistingRow) {
        return { data: fallbackExistingRow, error: null };
      }
      return { data: null, error: { message: 'No hay columnas válidas para escribir en quotations.' } };
    }

    const query =
      mode === 'update' && quoteId
        ? admin.from('quotations').update(attempt).eq('id', quoteId).select('*').single()
        : admin.from('quotations').insert(attempt).select('*').single();

    const { data, error } = await query;
    if (!error) {
      return { data, error: null };
    }

    const msg = String(error.message || '');
    const cacheMatch = msg.match(/Could not find the '([^']+)' column of 'quotations'/i);
    const pgMatch = msg.match(/column "([^"]+)" of relation "quotations" does not exist/i);
    const missingCol = cacheMatch?.[1] || pgMatch?.[1];

    if (missingCol && missingCol in attempt) {
      delete attempt[missingCol];
      continue;
    }
    return { data: null, error };
  }

  return { data: null, error: { message: 'No se pudo sincronizar el esquema de quotations.' } };
}

async function writeImmutableAudit(admin: any, row: {
  tenant_id: string;
  entity_type: string;
  entity_id?: string | null;
  action: string;
  antes?: any;
  despues?: any;
  motivo?: string | null;
  usuario_id?: string | null;
  aprobado_por?: string | null;
}) {
  try {
    await admin.from('audit_logs').insert(row);
  } catch {
    // Graceful fallback if table hasn't been migrated yet
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;

  const admin = createSupabaseServiceClient();
  if (!admin) {
    return NextResponse.json({ error: 'Servidor Supabase no configurado.' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || '').toUpperCase();
  const tenantId = await resolveTenantId(admin, auth.ctx.userId, auth.ctx.email);

  // Cargar configuración comercial del tenant
  let settings = {
    default_quote_validity_days: 5,
    default_followup_hours: 48,
    min_margin_pct: 15,
    stagnant_quote_hours: 72,
    factory_discount_pct: 12,
  };
  try {
    const { data: setRow } = await admin
      .from('commercial_settings')
      .select('*')
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (setRow) settings = { ...settings, ...setRow };
  } catch {}

  // Verificar PIN de vendedor si fue enviado (para PC compartida)
  let actorId = auth.ctx.userId;
  let actorName = auth.ctx.permissions?.full_name || auth.ctx.email;
  let actorRole = auth.ctx.rawRole || auth.ctx.canonicalRole;

  if (body?.sellerPin) {
    const pinCheck = await verifyPinInternal({
      admin,
      req,
      callerEmail: auth.ctx.email,
      tenantId,
      pin: body.sellerPin,
      requireSupervisorOnly: false,
    });
    if (!pinCheck.ok) {
      return NextResponse.json({ error: pinCheck.error }, { status: pinCheck.status || 403 });
    }
    actorId = pinCheck.userId || actorId;
    actorName = pinCheck.userName || actorName;
    actorRole = pinCheck.role || actorRole;
  }

  const nowIso = new Date().toISOString();

  // =========================================================================
  // 1. SAVE / NEW_VERSION (Crea o actualiza cotización con validación de margen y PIN supervisor)
  // =========================================================================
  if (action === 'SAVE' || action === 'NEW_VERSION') {
    const quoteId: string | null = body?.quoteId || null;
    const items: any[] = Array.isArray(body?.items) ? body.items : [];
    if (items.length === 0) {
      return NextResponse.json({ error: 'La cotización debe tener al menos 1 producto.' }, { status: 400 });
    }

    const subtotal = Number(body?.subtotal || 0);
    const iva = Number(body?.iva || 0);
    const total = Number(body?.total || 0);
    const discountPct = Number(body?.descuento_total_pct || 0);
    const isFactoryQuote = Boolean(body?.is_factory_quote);
    const promoId: string | null = body?.promo_id || null;

    // Calcular margen real contra costos en public.inventory
    const skus = Array.from(new Set(items.map((it) => String(it?.sku || '').trim()).filter(Boolean)));
    const costMap = new Map<string, number>();
    if (skus.length > 0) {
      const { data: invRows } = await admin.from('inventory').select('sku, cost, price').in('sku', skus);
      (invRows || []).forEach((r: any) => {
        if (r?.sku) costMap.set(String(r.sku).toUpperCase(), Number(r.cost || 0));
      });
    }

    let totalRevenue = 0;
    let totalCost = 0;
    let knownCostCount = 0;
    items.forEach((it) => {
      const qty = Number(it.quantity || 1);
      const price = Number(it.price || 0);
      const factor = Number(it.fractionFactor || 1);
      totalRevenue += qty * price;
      const skuKey = String(it.sku || '').trim().toUpperCase();
      // Siempre priorizar costo real de BD (costMap) sobre el costo enviado desde el cliente
      const dbCost = costMap.get(skuKey);
      const unitCost = dbCost !== undefined && dbCost > 0 ? dbCost : Number(it.cost || 0);
      if (unitCost > 0) {
        totalCost += qty * unitCost * (factor > 0 ? factor : 1);
        knownCostCount++;
      }
    });

    const estimatedMarginPct =
      knownCostCount > 0 && totalRevenue > 0
        ? Number((((totalRevenue - totalCost) / totalRevenue) * 100).toFixed(2))
        : null;

    // Verificar tope de promoción si aplica
    let maxAllowedDiscount = isFactoryQuote ? Number(settings.factory_discount_pct || 12) : 0;
    if (promoId) {
      try {
        const { data: promoRow } = await admin
          .from('promociones_comerciales')
          .select('descuento_max_pct, activa, fecha_fin')
          .eq('id', promoId)
          .eq('tenant_id', tenantId)
          .maybeSingle();
        if (promoRow && promoRow.activa) {
          maxAllowedDiscount = Math.max(maxAllowedDiscount, Number(promoRow.descuento_max_pct || 0));
        }
      } catch {}
    }

    const violatesMargin =
      estimatedMarginPct !== null && estimatedMarginPct < Number(settings.min_margin_pct || 15);
    const violatesDiscount = discountPct > maxAllowedDiscount && discountPct > 0;
    const needsSupervisor = violatesMargin || violatesDiscount;

    let approvedBy: string | null = null;
    if (needsSupervisor) {
      if (!body?.supervisorPin) {
        return NextResponse.json(
          {
            error: violatesMargin
              ? `El margen estimado (${estimatedMarginPct}%) está debajo del mínimo permitido (${settings.min_margin_pct}%). Requiere PIN de Encargado/Gerencia.`
              : `El descuento (${discountPct}%) excede el tope permitido (${maxAllowedDiscount}%). Requiere PIN de Encargado/Gerencia.`,
            requiresSupervisorPin: true,
            minMarginPct: settings.min_margin_pct,
            estimatedMarginPct,
          },
          { status: 403 }
        );
      }
      const supCheck = await verifyPinInternal({
        admin,
        req,
        callerEmail: auth.ctx.email,
        tenantId,
        pin: body.supervisorPin,
        requireSupervisorOnly: true,
      });
      if (!supCheck.ok) {
        return NextResponse.json(
          { error: supCheck.error, requiresSupervisorPin: true },
          { status: supCheck.status || 403 }
        );
      }
      approvedBy = supCheck.userName || supCheck.userEmail || 'Supervisor';
    }

    const validityDays = Number(body?.validityDays || settings.default_quote_validity_days || 5);
    const validityDate = new Date(Date.now() + validityDays * 86400000).toISOString();
    const quoteNumber =
      String(body?.quote_number || '').trim() ||
      `COT-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    let existingQuote: any = null;
    if (quoteId) {
      const { data: prev } = await admin
        .from('quotations')
        .select('*')
        .eq('id', quoteId)
        .maybeSingle();
      existingQuote = prev;
    }

    const nextVersion =
      action === 'NEW_VERSION' && existingQuote
        ? Number(existingQuote.version_num || 1) + 1
        : Number(existingQuote?.version_num || 1);

    const nextEstado =
      action === 'NEW_VERSION'
        ? 'NEGOCIACION'
        : String(body?.estado_comercial || existingQuote?.estado_comercial || 'BORRADOR');

    const baseRecord: Record<string, any> = {
      tenant_id: tenantId,
      quote_number: existingQuote?.quote_number || quoteNumber,
      customer_id: body?.customer_id || existingQuote?.customer_id || null,
      customer_name: String(body?.customer_name || existingQuote?.customer_name || 'Cliente Consumidor Final'),
      branch_id: body?.branch_id || existingQuote?.branch_id || null,
      warehouse_id: body?.warehouse_id || existingQuote?.warehouse_id || null,
      vendedor_id: body?.vendedor_id || actorId,
      vendedor_nombre: body?.vendedor_nombre || actorName,
      items,
      subtotal,
      iva,
      total,
      status: nextEstado === 'LISTA_PARA_CAJA' ? 'PENDIENTE' : nextEstado,
      estado_comercial: nextEstado,
      version_num: nextVersion,
      fecha_vigencia: body?.fecha_vigencia || existingQuote?.fecha_vigencia || validityDate,
      promo_id: promoId,
      is_factory_quote: isFactoryQuote,
      descuento_total_pct: discountPct,
      margen_estimado_pct: estimatedMarginPct,
      override_approved_by: approvedBy || existingQuote?.override_approved_by || null,
      override_approved_at: approvedBy ? nowIso : existingQuote?.override_approved_at || null,
      payment_method: body?.payment_method || existingQuote?.payment_method || 'Efectivo',
      credit_days: body?.credit_days ? Number(body.credit_days) : existingQuote?.credit_days || null,
      notes: body?.notes ?? existingQuote?.notes ?? null,
      updated_at: nowIso,
    };

    let savedQuote: any = null;
    if (quoteId && existingQuote) {
      const { data, error } = await resilientQuotationWrite(admin, 'update', baseRecord, quoteId, existingQuote);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      savedQuote = data;
    } else {
      const { data, error } = await resilientQuotationWrite(admin, 'insert', baseRecord);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      savedQuote = data;
    }

    // Guardar snapshot en cotizacion_versiones
    try {
      await admin.from('cotizacion_versiones').insert({
        tenant_id: tenantId,
        cotizacion_id: savedQuote.id,
        version_num: nextVersion,
        items_json: items,
        subtotal,
        iva,
        total,
        descuento_total_pct: discountPct,
        margen_estimado_pct: estimatedMarginPct,
        nota: body?.versionNote || (action === 'NEW_VERSION' ? `Contraoferta v${nextVersion}` : 'Versión inicial'),
        created_by: actorName,
      });
    } catch {}

    // Registrar en cotizacion_seguimientos
    try {
      await admin.from('cotizacion_seguimientos').insert({
        tenant_id: tenantId,
        cotizacion_id: savedQuote.id,
        cliente_id: savedQuote.customer_id || null,
        tipo: action === 'NEW_VERSION' ? 'CAMBIO_VERSION' : 'CREADA',
        usuario_id: actorId,
        usuario_nombre: actorName,
        nota:
          action === 'NEW_VERSION'
            ? `Nueva versión v${nextVersion} por $${total.toFixed(2)}${approvedBy ? ` (Aprobado por ${approvedBy})` : ''}`
            : `Cotización ${savedQuote.quote_number} creada por $${total.toFixed(2)}`,
      });
    } catch {}

    if (approvedBy) {
      await writeImmutableAudit(admin, {
        tenant_id: tenantId,
        entity_type: 'quotation',
        entity_id: savedQuote.id,
        action: 'MARGIN_OR_DISCOUNT_OVERRIDE',
        antes: existingQuote ? { total: existingQuote.total, descuento_total_pct: existingQuote.descuento_total_pct } : null,
        despues: { total, descuento_total_pct: discountPct, margen_estimado_pct: estimatedMarginPct },
        motivo: body?.overrideReason || 'Autorización de descuento/margen en cotización',
        usuario_id: actorId,
        aprobado_por: approvedBy,
      });
    }

    return NextResponse.json({ ok: true, quotation: savedQuote });
  }

  // =========================================================================
  // 2. SEND (Marca ENVIADA, programa vigencia y próxima acción automática)
  // =========================================================================
  if (action === 'SEND') {
    const quoteId = String(body?.quoteId || '');
    if (!quoteId) return NextResponse.json({ error: 'quoteId requerido' }, { status: 400 });

    const channel = String(body?.channel || 'WHATSAPP').toUpperCase();
    const followupHours = Number(body?.followupHours || settings.default_followup_hours || 48);
    const validityDays = Number(body?.validityDays || settings.default_quote_validity_days || 5);
    const nextFollowupIso =
      body?.proxima_accion_fecha || new Date(Date.now() + followupHours * 3600000).toISOString();
    const validityIso =
      body?.fecha_vigencia || new Date(Date.now() + validityDays * 86400000).toISOString();

    const { data: prev } = await admin.from('quotations').select('*').eq('id', quoteId).maybeSingle();
    if (!prev) return NextResponse.json({ error: 'Cotización no encontrada.' }, { status: 404 });

    const mergedChannel =
      prev.sent_channel && prev.sent_channel !== channel ? 'AMBOS' : channel;

    const { data: updated, error } = await resilientQuotationWrite(
      admin,
      'update',
      {
        estado_comercial: prev.estado_comercial === 'NEGOCIACION' ? 'NEGOCIACION' : 'ENVIADA',
        sent_at: nowIso,
        sent_channel: mergedChannel,
        fecha_vigencia: prev.fecha_vigencia || validityIso,
        proxima_accion_fecha: nextFollowupIso,
        updated_at: nowIso,
      },
      quoteId,
      prev
    );

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    try {
      await admin.from('cotizacion_seguimientos').insert({
        tenant_id: tenantId,
        cotizacion_id: quoteId,
        cliente_id: prev.customer_id || null,
        tipo: body?.isReminder ? 'RECORDATORIO' : 'ENVIADA',
        usuario_id: actorId,
        usuario_nombre: actorName,
        nota:
          body?.nota ||
          `${body?.isReminder ? 'Seguimiento enviado' : 'Cotización enviada'} por ${channel}. Próximo recordatorio programado.`,
        proxima_accion_fecha: nextFollowupIso,
      });
    } catch {}

    return NextResponse.json({ ok: true, quotation: updated });
  }

  // =========================================================================
  // 3. READY_FOR_POS (Pasar a Caja -> LISTA_PARA_CAJA)
  // =========================================================================
  if (action === 'READY_FOR_POS') {
    const quoteId = String(body?.quoteId || '');
    const { data: prev } = await admin.from('quotations').select('*').eq('id', quoteId).maybeSingle();
    if (!prev) return NextResponse.json({ error: 'Cotización no encontrada.' }, { status: 404 });

    const { data: updated, error } = await resilientQuotationWrite(
      admin,
      'update',
      {
        estado_comercial: 'LISTA_PARA_CAJA',
        status: 'PENDIENTE',
        updated_at: nowIso,
      },
      quoteId,
      prev
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    try {
      await admin.from('cotizacion_seguimientos').insert({
        tenant_id: tenantId,
        cotizacion_id: quoteId,
        cliente_id: prev.customer_id || null,
        tipo: 'LISTA_CAJA',
        usuario_id: actorId,
        usuario_nombre: actorName,
        nota: `Cotización ${prev.quote_number || quoteId.slice(0, 8)} pasada a cola de Caja POS.`,
      });
    } catch {}

    return NextResponse.json({ ok: true, quotation: updated });
  }

  // =========================================================================
  // 4. MARK_LOST (Cierre rápido con motivo de pérdida)
  // =========================================================================
  if (action === 'MARK_LOST') {
    const quoteId = String(body?.quoteId || '');
    const reason = String(body?.motivo_perdida || 'OTRO').toUpperCase();
    const note = String(body?.motivo_perdida_nota || '').trim() || null;

    const { data: prev } = await admin.from('quotations').select('*').eq('id', quoteId).maybeSingle();
    if (!prev) return NextResponse.json({ error: 'Cotización no encontrada.' }, { status: 404 });

    const { data: updated, error } = await resilientQuotationWrite(
      admin,
      'update',
      {
        estado_comercial: 'PERDIDA',
        status: 'PERDIDA',
        motivo_perdida: reason,
        motivo_perdida_nota: note,
        proxima_accion_fecha: null,
        updated_at: nowIso,
      },
      quoteId,
      prev
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    try {
      await admin.from('cotizacion_seguimientos').insert({
        tenant_id: tenantId,
        cotizacion_id: quoteId,
        cliente_id: prev.customer_id || null,
        tipo: 'PERDIDA',
        usuario_id: actorId,
        usuario_nombre: actorName,
        nota: `Marcada perdida (${reason})${note ? `: ${note}` : ''}`,
      });
    } catch {}

    return NextResponse.json({ ok: true, quotation: updated });
  }

  // =========================================================================
  // 5. REASSIGN (Solo Encargado/Admin — Reasignar vendedor dueño desde CRM)
  // =========================================================================
  if (action === 'REASSIGN') {
    if (!auth.ctx.isSupervisorOrAdmin) {
      return NextResponse.json({ error: 'Solo Gerencia o Encargados pueden reasignar cotizaciones.' }, { status: 403 });
    }
    const quoteId = String(body?.quoteId || '');
    const newSellerId = String(body?.vendedor_id || '').trim();
    const newSellerName = String(body?.vendedor_nombre || newSellerId).trim();
    if (!quoteId || !newSellerId) {
      return NextResponse.json({ error: 'quoteId y vendedor_id son requeridos.' }, { status: 400 });
    }

    const { data: prev } = await admin.from('quotations').select('*').eq('id', quoteId).maybeSingle();
    if (!prev) return NextResponse.json({ error: 'Cotización no encontrada.' }, { status: 404 });

    const { data: updated, error } = await resilientQuotationWrite(
      admin,
      'update',
      {
        vendedor_id: newSellerId,
        vendedor_nombre: newSellerName,
        updated_at: nowIso,
      },
      quoteId,
      prev
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    try {
      await admin.from('cotizacion_seguimientos').insert({
        tenant_id: tenantId,
        cotizacion_id: quoteId,
        cliente_id: prev.customer_id || null,
        tipo: 'REASIGNACION',
        usuario_id: auth.ctx.userId,
        usuario_nombre: actorName,
        nota: `Reasignada de "${prev.vendedor_nombre || prev.vendedor_id || 'Sin asignar'}" a "${newSellerName}".`,
      });
    } catch {}

    await writeImmutableAudit(admin, {
      tenant_id: tenantId,
      entity_type: 'quotation',
      entity_id: quoteId,
      action: 'REASSIGN_SELLER',
      antes: { vendedor_id: prev.vendedor_id, vendedor_nombre: prev.vendedor_nombre },
      despues: { vendedor_id: newSellerId, vendedor_nombre: newSellerName },
      motivo: body?.nota || 'Reasignación ejecutiva desde CRM',
      usuario_id: auth.ctx.userId,
      aprobado_por: actorName,
    });

    return NextResponse.json({ ok: true, quotation: updated });
  }

  // =========================================================================
  // 6. FOLLOWUP (Registrar seguimiento rápido y reprogramar fecha)
  // =========================================================================
  if (action === 'FOLLOWUP') {
    const quoteId = body?.quoteId || null;
    const clienteId = body?.clienteId || null;
    const tipo = String(body?.tipo || 'RECORDATORIO').toUpperCase();
    const nota = String(body?.nota || '').trim();
    const nextDate = body?.proxima_accion_fecha || null;

    if (quoteId && nextDate) {
      await admin
        .from('quotations')
        .update({ proxima_accion_fecha: nextDate, updated_at: nowIso })
        .eq('id', quoteId);
    }

    try {
      await admin.from('cotizacion_seguimientos').insert({
        tenant_id: tenantId,
        cotizacion_id: quoteId,
        cliente_id: clienteId,
        tipo,
        usuario_id: actorId,
        usuario_nombre: actorName,
        nota: nota || `Seguimiento registrado (${tipo})`,
        proxima_accion_fecha: nextDate,
      });
    } catch {}

    return NextResponse.json({ ok: true });
  }

  // =========================================================================
  // 7. MARK_INVOICED (Al facturar en POS: liga converted_invoice_id y registra bitácora)
  // =========================================================================
  if (action === 'MARK_INVOICED') {
    const quoteId = String(body?.quoteId || '');
    const invoiceId = String(body?.converted_invoice_id || body?.correlative || '');
    if (!quoteId) return NextResponse.json({ error: 'quoteId requerido' }, { status: 400 });

    const { data: prev } = await admin.from('quotations').select('*').eq('id', quoteId).maybeSingle();

    // Actualización progresiva verificando error real (evita falsos { ok: true } si falta alguna columna opcional)
    let { error: updErr } = await admin
      .from('quotations')
      .update({
        status: 'FACTURADA',
        estado_comercial: 'FACTURADA',
        converted_invoice_id: invoiceId || null,
        proxima_accion_fecha: null,
        updated_at: nowIso,
      })
      .eq('id', quoteId);

    if (updErr) {
      const retryBoth = await admin
        .from('quotations')
        .update({
          status: 'FACTURADA',
          estado_comercial: 'FACTURADA',
        })
        .eq('id', quoteId);
      updErr = retryBoth.error;
    }

    if (updErr) {
      const retryStatus = await admin
        .from('quotations')
        .update({ status: 'FACTURADA' })
        .eq('id', quoteId);
      updErr = retryStatus.error;
    }

    if (updErr) {
      return NextResponse.json(
        { ok: false, error: updErr.message || 'No se pudo marcar la cotización como FACTURADA.' },
        { status: 500 }
      );
    }

    try {
      await admin.from('cotizacion_seguimientos').insert({
        tenant_id: tenantId,
        cotizacion_id: quoteId,
        cliente_id: prev?.customer_id || null,
        tipo: 'FACTURADA',
        usuario_id: actorId,
        usuario_nombre: actorName,
        nota: `Convertida a factura ${invoiceId || 'POS'}.`,
      });
    } catch {}

    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: `Acción no soportada: ${action}` }, { status: 400 });
}
