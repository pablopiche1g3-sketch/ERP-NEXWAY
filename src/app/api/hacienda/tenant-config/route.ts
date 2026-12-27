import { NextRequest, NextResponse } from 'next/server';
import { requireServerRole } from '@/lib/security/server-rbac';
import {
  DEFAULT_HACIENDA_SANDBOX_URL,
} from '@/lib/hacienda-sandbox';
import {
  DteTransmissionMode,
  FiscalTenantPublicMeta,
  FiscalTenantUpsertInput,
  MH_ENDPOINTS,
  cleanFiscalDigits,
  resolveAmbienteForMode,
} from '@/lib/dte/tenant-types';
import {
  loadTenantsStoreServer,
  saveTenantsStoreServer,
  verifyInternalAuthPinServer,
  getServerSupabaseClient,
} from '@/lib/dte/tenant-store';
import { encryptSecret, isDedicatedVaultKeyConfigured } from '@/lib/dte/vault-crypto';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN', 'ENCARGADO']);
  if (!auth.ok) return auth.response;
  try {
    const store = await loadTenantsStoreServer();
    return NextResponse.json({
      ok: true,
      activeTenantId: store.activeTenantId,
      tenants: store.tenants,
      vaultKeyConfigured: isDedicatedVaultKeyConfigured(),
      endpoints: MH_ENDPOINTS,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'No se pudo cargar la configuración fiscal.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN']);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json().catch(() => ({}));
    const action = (body?.action || 'upsert_tenant').toString();
    const store = await loadTenantsStoreServer();

    if (action === 'import_company_profile') {
      const sb = getServerSupabaseClient();
      const { data } = await sb
        .from('system_config')
        .select('value')
        .eq('key', 'company_profile')
        .maybeSingle();
      return NextResponse.json({ ok: true, companyProfile: data?.value || null });
    }

    if (action === 'set_active_tenant') {
      const tenantId = (body?.tenantId || '').toString();
      if (!store.tenants.some((t) => t.id === tenantId)) {
        return NextResponse.json({ ok: false, error: 'Empresa fiscal no encontrada.' }, { status: 404 });
      }
      store.activeTenantId = tenantId;
      await saveTenantsStoreServer(store);
      return NextResponse.json({
        ok: true,
        activeTenantId: store.activeTenantId,
        tenants: store.tenants,
      });
    }

    if (action === 'delete_tenant') {
      const tenantId = (body?.tenantId || '').toString();
      if (store.tenants.length <= 1) {
        return NextResponse.json(
          { ok: false, error: 'Debe existir al menos una empresa emisora configurada.' },
          { status: 400 }
        );
      }
      store.tenants = store.tenants.filter((t) => t.id !== tenantId);
      delete store.vault[tenantId];
      if (store.activeTenantId === tenantId) {
        store.activeTenantId = store.tenants[0].id;
      }
      await saveTenantsStoreServer(store);
      return NextResponse.json({
        ok: true,
        activeTenantId: store.activeTenantId,
        tenants: store.tenants,
      });
    }

    if (action === 'switch_mode') {
      const tenantId = (body?.tenantId || store.activeTenantId).toString();
      const targetMode = (body?.mode || 'simulator') as DteTransmissionMode;
      const pin = (body?.pin || '').toString();
      const userEmail = (body?.userEmail || '').toString();

      if (!['simulator', 'mh_test', 'mh_prod'].includes(targetMode)) {
        return NextResponse.json({ ok: false, error: 'Modo de transmisión inválido.' }, { status: 400 });
      }

      const idx = store.tenants.findIndex((t) => t.id === tenantId);
      if (idx === -1) {
        return NextResponse.json({ ok: false, error: 'Empresa fiscal no encontrada.' }, { status: 404 });
      }

      // REQUISITO OBLIGATORIO: PIN de autorización interno al entrar a MH Pruebas (00) o MH Producción (01)
      let authorizedBy: string | undefined;
      if (targetMode === 'mh_test' || targetMode === 'mh_prod') {
        const pinCheck = await verifyInternalAuthPinServer(pin, userEmail);
        if (!pinCheck.ok) {
          return NextResponse.json(
            { ok: false, requiresPin: true, error: pinCheck.reason || 'PIN de autorización inválido.' },
            { status: 403 }
          );
        }
        authorizedBy = pinCheck.authorizedBy;

        // En Producción validar además que existan credenciales y certificado de producción cargados
        if (targetMode === 'mh_prod') {
          const v = store.vault[tenantId]?.prod;
          if (!v?.apiPasswordEnc || !v?.certContentEnc || !v?.certPasswordEnc) {
            return NextResponse.json(
              {
                ok: false,
                error:
                  'Para activar MH Producción (01) primero debes cargar el certificado .crt de Producción, su clave privada y la clave API de Producción en la bóveda de esta empresa.',
              },
              { status: 400 }
            );
          }
        }
      }

      store.tenants[idx] = {
        ...store.tenants[idx],
        mode: targetMode,
        ambiente: resolveAmbienteForMode(targetMode),
        updatedAt: new Date().toISOString(),
      };
      await saveTenantsStoreServer(store);

      const refreshed = await loadTenantsStoreServer();
      return NextResponse.json({
        ok: true,
        authorizedBy,
        activeTenantId: refreshed.activeTenantId,
        tenants: refreshed.tenants,
      });
    }

    if (action === 'clear_token_cache') {
      const tenantId = (body?.tenantId || store.activeTenantId).toString();
      const v = store.vault[tenantId];
      if (v) {
        if (v.test) {
          v.test.cachedTokenEnc = '';
          v.test.tokenExpiresAt = null;
        }
        if (v.prod) {
          v.prod.cachedTokenEnc = '';
          v.prod.tokenExpiresAt = null;
        }
        await saveTenantsStoreServer(store);
      }
      return NextResponse.json({ ok: true, message: 'Caché de token JWT limpiada.' });
    }

    // Acción por defecto: upsert_tenant
    const input = (body?.tenant || body) as FiscalTenantUpsertInput;
    const isNew = !input.id || !store.tenants.some((t) => t.id === input.id);
    const tenantId = isNew
      ? `tenant-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
      : (input.id as string);

    const existing = store.tenants.find((t) => t.id === tenantId);
    const existingVault = store.vault[tenantId] || {
      tenantId,
      test: {},
      prod: {},
    };

    const nextMode: DteTransmissionMode = existing?.mode || 'simulator';
    const nitClean = cleanFiscalDigits(input.nit ?? existing?.nit ?? '');

    const nextMeta: FiscalTenantPublicMeta = {
      id: tenantId,
      label: (input.label || input.commercialName || input.companyName || existing?.label || 'Nueva Empresa').trim(),
      isDefault: existing?.isDefault || store.tenants.length === 0,
      mode: nextMode,
      ambiente: resolveAmbienteForMode(nextMode),
      normativa: 'v2.0',
      autoTransmit: input.autoTransmit ?? existing?.autoTransmit ?? true,
      simulatorBaseUrl: (input.simulatorBaseUrl ?? existing?.simulatorBaseUrl ?? DEFAULT_HACIENDA_SANDBOX_URL).trim(),
      customSignerUrl: (input.customSignerUrl ?? existing?.customSignerUrl ?? '').trim(),
      companyName: (input.companyName ?? existing?.companyName ?? 'Empresa Emisora').trim(),
      commercialName: (input.commercialName ?? existing?.commercialName ?? input.companyName ?? 'Empresa').trim(),
      nit: nitClean,
      nrc: cleanFiscalDigits(input.nrc ?? existing?.nrc ?? ''),
      codActividad: cleanFiscalDigits(input.codActividad ?? existing?.codActividad ?? '46630'),
      descActividad: (input.descActividad ?? existing?.descActividad ?? 'Actividad comercial general').trim(),
      tipoEstablecimiento: (input.tipoEstablecimiento ?? existing?.tipoEstablecimiento ?? '01').trim(),
      departamento: (input.departamento ?? existing?.departamento ?? '06').toString().padStart(2, '0').slice(0, 2),
      municipio: (input.municipio ?? existing?.municipio ?? '14').toString().padStart(2, '0').slice(0, 2),
      address: (input.address ?? existing?.address ?? 'San Salvador, El Salvador').trim(),
      phone: cleanFiscalDigits(input.phone ?? existing?.phone ?? ''),
      email: (input.email ?? existing?.email ?? '').trim(),
      codEstableMH: (input.codEstableMH ?? existing?.codEstableMH ?? 'M001').toUpperCase().slice(0, 4),
      codPuntoVentaMH: (input.codPuntoVentaMH ?? existing?.codPuntoVentaMH ?? 'P001').toUpperCase().slice(0, 4),
      testApiUser: cleanFiscalDigits(input.testApiUser ?? existing?.testApiUser ?? nitClean),
      hasTestApiPassword: existing?.hasTestApiPassword ?? false,
      hasTestCert: existing?.hasTestCert ?? false,
      testCertFileName: input.testCertFileName ?? existing?.testCertFileName ?? null,
      hasTestCertPassword: existing?.hasTestCertPassword ?? false,
      testLastAuthAt: existing?.testLastAuthAt ?? null,
      testLastAuthOk: existing?.testLastAuthOk ?? false,
      prodApiUser: cleanFiscalDigits(input.prodApiUser ?? existing?.prodApiUser ?? nitClean),
      hasProdApiPassword: existing?.hasProdApiPassword ?? false,
      hasProdCert: existing?.hasProdCert ?? false,
      prodCertFileName: input.prodCertFileName ?? existing?.prodCertFileName ?? null,
      hasProdCertPassword: existing?.hasProdCertPassword ?? false,
      prodLastAuthAt: existing?.prodLastAuthAt ?? null,
      prodLastAuthOk: existing?.prodLastAuthOk ?? false,
      updatedAt: new Date().toISOString(),
    };

    // Cifrar solo secretos nuevos no vacíos (preservar los ya almacenados)
    const nextTestVault = { ...(existingVault.test || {}) };
    nextTestVault.apiUser = nextMeta.testApiUser;
    if (input.testApiPassword && input.testApiPassword.trim()) {
      nextTestVault.apiPasswordEnc = encryptSecret(input.testApiPassword.trim());
      nextTestVault.cachedTokenEnc = '';
      nextTestVault.tokenExpiresAt = null;
    }
    if (input.testCertContent && input.testCertContent.trim()) {
      nextTestVault.certContentEnc = encryptSecret(input.testCertContent.trim());
      nextTestVault.certFileName = input.testCertFileName || `${nitClean || tenantId}_pruebas.crt`;
    }
    if (input.testCertPassword && input.testCertPassword.trim()) {
      nextTestVault.certPasswordEnc = encryptSecret(input.testCertPassword.trim());
    }

    const nextProdVault = { ...(existingVault.prod || {}) };
    nextProdVault.apiUser = nextMeta.prodApiUser;
    if (input.prodApiPassword && input.prodApiPassword.trim()) {
      nextProdVault.apiPasswordEnc = encryptSecret(input.prodApiPassword.trim());
      nextProdVault.cachedTokenEnc = '';
      nextProdVault.tokenExpiresAt = null;
    }
    if (input.prodCertContent && input.prodCertContent.trim()) {
      nextProdVault.certContentEnc = encryptSecret(input.prodCertContent.trim());
      nextProdVault.certFileName = input.prodCertFileName || `${nitClean || tenantId}_produccion.crt`;
    }
    if (input.prodCertPassword && input.prodCertPassword.trim()) {
      nextProdVault.certPasswordEnc = encryptSecret(input.prodCertPassword.trim());
    }

    store.vault[tenantId] = {
      tenantId,
      test: nextTestVault,
      prod: nextProdVault,
    };

    if (isNew) {
      store.tenants.push(nextMeta);
      store.activeTenantId = tenantId;
    } else {
      store.tenants = store.tenants.map((t) => (t.id === tenantId ? nextMeta : t));
    }

    await saveTenantsStoreServer(store);
    const refreshed = await loadTenantsStoreServer();

    return NextResponse.json({
      ok: true,
      tenantId,
      activeTenantId: refreshed.activeTenantId,
      tenants: refreshed.tenants,
      vaultKeyConfigured: isDedicatedVaultKeyConfigured(),
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error guardando configuración fiscal.' },
      { status: 500 }
    );
  }
}
