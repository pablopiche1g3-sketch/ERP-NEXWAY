import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_TENANT_ID } from '@/lib/tenant-plans';
import { requireServerAuth } from '@/lib/security/server-rbac';
import {
  getAdminSupabase,
  resolveTenantIdForUser,
} from '@/lib/tenant-plan-server';
import {
  extractJsonFilesFromZipBuffer,
  loadTenantMailConfigServer,
} from '@/lib/mail/mail-service';
import {
  confirmExternalReturnReentryServer,
  listExternalSaleLogs,
  listExternalSkuMappings,
  loadExternalDteSyncConfig,
  normalizeCodeKey,
  processExternalSaleDteServer,
  registerManualExternalSaleServer,
  revertExternalSaleDteServer,
  saveExternalDteSyncConfig,
  saveExternalSkuMapping,
} from '@/lib/external-sale-dte';

export const runtime = 'nodejs';

function safeSecretEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function authenticateRequest(req: NextRequest): Promise<{
  ok: boolean;
  tenantId: string;
  operatorLabel: string;
  viaApiKey?: boolean;
  isSupervisorOrAdmin: boolean;
}> {
  const apiKeyHeader = req.headers.get('x-api-key')?.trim();
  if (apiKeyHeader) {
    const sb = getAdminSupabase();
    const cfg = await loadExternalDteSyncConfig(sb);
    if (cfg.api_key && safeSecretEquals(cfg.api_key, apiKeyHeader)) {
      return {
        ok: true,
        tenantId: DEFAULT_TENANT_ID,
        operatorLabel: 'API_EXTERNA',
        viaApiKey: true,
        isSupervisorOrAdmin: false,
      };
    }
    return { ok: false, tenantId: DEFAULT_TENANT_ID, operatorLabel: '', isSupervisorOrAdmin: false };
  }

  const auth = await requireServerAuth(req);
  if (!auth.ok) {
    return { ok: false, tenantId: DEFAULT_TENANT_ID, operatorLabel: '', isSupervisorOrAdmin: false };
  }
  const tenantId = await resolveTenantIdForUser(auth.ctx.userId);
  return {
    ok: true,
    tenantId: tenantId || DEFAULT_TENANT_ID,
    operatorLabel: auth.ctx.email || 'OPERADOR',
    isSupervisorOrAdmin: auth.ctx.isSupervisorOrAdmin,
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: 'Sesión no autorizada.' }, { status: 401 });
    }

    const sb = getAdminSupabase();
    const [config, logsRes, mappings, mailCfg] = await Promise.all([
      loadExternalDteSyncConfig(sb),
      listExternalSaleLogs(sb, auth.tenantId, 150),
      listExternalSkuMappings(sb, auth.tenantId),
      loadTenantMailConfigServer(auth.tenantId).catch(() => null),
    ]);

    return NextResponse.json({
      ok: true,
      tenantId: auth.tenantId,
      config,
      logs: logsRes.logs,
      usingFallback: logsRes.usingFallback,
      mappings,
      inboundAddress: mailCfg?.inbound_address || null,
      tenantNit: mailCfg?.nit || null,
    });
  } catch (err: any) {
    console.error('[API /api/inventory/external-sale-dte GET]', err);
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error consultando descargos DTE externos.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: 'No autorizado.' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || (auth.viaApiKey ? 'apply' : 'preview')).trim().toLowerCase();
    const sb = getAdminSupabase();
    const mailCfg = await loadTenantMailConfigServer(auth.tenantId).catch(() => null);
    const tenantNit = mailCfg?.nit || null;

    // 1. Guardar configuración de 1 sucursal / correo / API key (solo Admin/Encargado)
    if (action === 'save_config') {
      if (!auth.isSupervisorOrAdmin) {
        return NextResponse.json(
          { ok: false, error: 'Solo Administrador o Encargado puede modificar esta configuración.' },
          { status: 403 }
        );
      }
      const patch: Record<string, any> = {};
      if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
      if (typeof body.auto_deduct_on_email === 'boolean') patch.auto_deduct_on_email = body.auto_deduct_on_email;
      if (typeof body.default_warehouse_id === 'string') patch.default_warehouse_id = body.default_warehouse_id;
      if (typeof body.deduct_on_dte_04 === 'boolean') patch.deduct_on_dte_04 = body.deduct_on_dte_04;
      if (typeof body.auto_restore_on_invalidation === 'boolean') patch.auto_restore_on_invalidation = body.auto_restore_on_invalidation;
      if (typeof body.sales_inbound_alias === 'string') patch.sales_inbound_alias = body.sales_inbound_alias.trim().toLowerCase();
      if (body.generateApiKey === true) {
        patch.api_key = `nxw_ext_${crypto.randomBytes(18).toString('hex')}`;
      }
      const saved = await saveExternalDteSyncConfig(sb, patch);
      return NextResponse.json({ ok: true, config: saved });
    }

    // 2. Guardar mapeo de código (vincular a SKU, marcar sin almacén, o crear producto con el código de factura)
    if (action === 'save_mapping') {
      const externalCode = normalizeCodeKey(body.external_code);
      if (!externalCode) {
        return NextResponse.json({ ok: false, error: 'Código externo requerido.' }, { status: 400 });
      }
      let resolvedSku = body.internal_sku ? String(body.internal_sku).trim() : null;

      if (body.createProduct === true && !body.ignore_stock) {
        if (!auth.isSupervisorOrAdmin) {
          return NextResponse.json(
            { ok: false, error: 'Solo Administrador o Encargado puede crear SKUs nuevos desde descargos.' },
            { status: 403 }
          );
        }
        const skuToCreate = resolvedSku || externalCode;
        const prodName = String(body.product_name || body.external_name || skuToCreate).trim();
        const prodPrice = Number(body.product_price || 0);
        const prodCost = Number(body.product_cost || 0);
        const prodCategory = String(body.product_category || 'General').trim() || 'General';
        const { error: prodErr } = await sb.from('inventory').upsert(
          {
            sku: skuToCreate,
            name: prodName,
            category: prodCategory,
            price: prodPrice,
            cost: prodCost,
          },
          { onConflict: 'sku' }
        );
        if (prodErr) {
          return NextResponse.json(
            { ok: false, error: `No se pudo crear el producto ${skuToCreate}: ${prodErr.message}` },
            { status: 400 }
          );
        }
        resolvedSku = skuToCreate;
      }

      const saved = await saveExternalSkuMapping(sb, {
        tenant_id: auth.tenantId,
        external_code: externalCode,
        external_name: body.external_name || null,
        internal_sku: body.ignore_stock ? null : resolvedSku,
        unit_factor: Number(body.unit_factor || 1),
        ignore_stock: Boolean(body.ignore_stock),
      });
      return NextResponse.json({ ok: true, mapping: saved });
    }

    // 3. Reintentar un log retenido (REQUIERE_MAPEO o STOCK_INSUFICIENTE)
    if (action === 'retry') {
      const logId = String(body.logId || '').trim();
      const { logs } = await listExternalSaleLogs(sb, auth.tenantId, 300);
      const target = logs.find((l) => l.id === logId);
      if (!target || !target.payload_json) {
        return NextResponse.json({ ok: false, error: 'No se encontró el JSON original de este registro.' }, { status: 404 });
      }
      const res = await processExternalSaleDteServer(sb, {
        tenantId: auth.tenantId,
        source: target.source,
        rawObject: target.payload_json,
        warehouseId: body.warehouseId || target.warehouse_id || undefined,
        processedBy: auth.operatorLabel,
        dryRun: false,
        forceOutbound: true,
        existingLogId: target.id,
        omitInsufficientItems: Boolean(body.omitInsufficientItems),
        tenantNit,
      });
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }

    // 4. Confirmar reingreso físico (o solo registro) de Nota de Crédito / Invalidación
    if (action === 'confirm_return') {
      if (!auth.isSupervisorOrAdmin) {
        return NextResponse.json(
          { ok: false, error: 'Solo Administrador o Encargado puede confirmar reingresos de devoluciones.' },
          { status: 403 }
        );
      }
      const res = await confirmExternalReturnReentryServer(sb, {
        tenantId: auth.tenantId,
        logId: String(body.logId || ''),
        processedBy: auth.operatorLabel,
        onlyRecordWithoutStock: Boolean(body.onlyRecordWithoutStock),
      });
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }

    // 5. Revertir descargo ya aplicado
    if (action === 'revert') {
      if (!auth.isSupervisorOrAdmin) {
        return NextResponse.json(
          { ok: false, error: 'Solo Administrador o Encargado puede revertir descargos aplicados.' },
          { status: 403 }
        );
      }
      const reason = String(body.reason || '').trim();
      if (reason.length < 4) {
        return NextResponse.json({ ok: false, error: 'Indica el motivo de reversión.' }, { status: 400 });
      }
      const res = await revertExternalSaleDteServer(sb, {
        tenantId: auth.tenantId,
        logId: String(body.logId || ''),
        revertedBy: auth.operatorLabel,
        reason,
      });
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }

    // 6. Registro manual de contingencia (sin JSON)
    if (action === 'manual') {
      const items = Array.isArray(body.items) ? body.items : [];
      if (!body.warehouseId || !body.numeroControl || items.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'Completa bodega, número de factura y al menos un producto.' },
          { status: 400 }
        );
      }
      const res = await registerManualExternalSaleServer(sb, {
        tenantId: auth.tenantId,
        warehouseId: String(body.warehouseId),
        tipoDte: String(body.tipoDte || '01'),
        numeroControl: String(body.numeroControl).trim(),
        codigoGeneracion: body.codigoGeneracion ? String(body.codigoGeneracion).trim() : undefined,
        fechaEmision: body.fechaEmision ? String(body.fechaEmision).trim() : undefined,
        customerName: body.customerName ? String(body.customerName).trim() : undefined,
        reason: body.reason ? String(body.reason).trim() : undefined,
        processedBy: auth.operatorLabel,
        items,
      });
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }

    // 7. Vista previa (dryRun) o Aplicación de 1 o varios .json / .zip (Drag & Drop o API)
    const dryRun = action === 'preview';
    const entries: Array<{ filename: string; jsonText?: string; rawObject?: Record<string, any> }> = [];

    if (Array.isArray(body.files)) {
      for (const f of body.files) {
        if (typeof f?.zipBase64 === 'string' && f.zipBase64.trim()) {
          const extracted = extractJsonFilesFromZipBuffer(Buffer.from(f.zipBase64, 'base64'));
          extracted.forEach((ex) => entries.push({ filename: ex.filename, jsonText: ex.content }));
        } else if (typeof f?.jsonText === 'string' && f.jsonText.trim()) {
          entries.push({ filename: String(f.filename || 'DTE.json'), jsonText: f.jsonText });
        }
      }
    } else if (typeof body.zipBase64 === 'string' && body.zipBase64.trim()) {
      const extracted = extractJsonFilesFromZipBuffer(Buffer.from(body.zipBase64, 'base64'));
      extracted.forEach((ex) => entries.push({ filename: ex.filename, jsonText: ex.content }));
    } else if (typeof body.jsonText === 'string' && body.jsonText.trim()) {
      entries.push({ filename: String(body.filename || 'DTE.json'), jsonText: body.jsonText });
    } else if (body.dteJson && typeof body.dteJson === 'object') {
      entries.push({ filename: 'API_DTE.json', rawObject: body.dteJson });
    }

    if (entries.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'No se encontró ningún archivo .json válido en la carga.' },
        { status: 400 }
      );
    }

    const results = [];
    for (const entry of entries) {
      const res = await processExternalSaleDteServer(sb, {
        tenantId: auth.tenantId,
        source: auth.viaApiKey ? 'API' : 'DRAG_DROP',
        rawText: entry.jsonText,
        rawObject: entry.rawObject,
        filename: entry.filename,
        warehouseId: body.warehouseId ? String(body.warehouseId) : undefined,
        processedBy: auth.operatorLabel,
        dryRun,
        forceOutbound: true,
        omitInsufficientItems: Boolean(body.omitInsufficientItems),
        tenantNit,
      });
      results.push({ filename: entry.filename, ...res });
    }

    return NextResponse.json({
      ok: true,
      dryRun,
      count: results.length,
      results,
    });
  } catch (err: any) {
    console.error('[API /api/inventory/external-sale-dte POST]', err);
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error procesando DTE externo.' },
      { status: 500 }
    );
  }
}
