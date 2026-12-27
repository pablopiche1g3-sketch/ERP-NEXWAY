import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/supabase/server';
import { requireServerAuth, requireServerRole } from '@/lib/security/server-rbac';
import {
  hashSecurityPin,
  verifyHashedOrLegacyPin,
} from '@/lib/security/pin-hash';
import {
  checkRateLimit,
  clearRateLimit,
  recordRateLimitFailure,
} from '@/lib/security/rate-limiter';

const CREDIT_OVERRIDE_SETTINGS_KEY = 'credit_override_settings';
const DEFAULT_LEGACY_MASTER_PIN = '2026';

/**
 * POST /api/auth/verify-pin
 * Verifica en el servidor (con hash scrypt + salt y Rate Limiting) el PIN interno
 * utilizado exclusivamente para créditos y autorizaciones internas del sistema.
 * Nunca expone PINs ni hashes al navegador, y migra automáticamente PINs legados a scrypt.
 */
export async function POST(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  const inputPin = String(body?.pin || '').trim();
  const requireSupervisorOnly = Boolean(body?.requireSupervisorOnly);
  const explicitEmail = String(body?.explicitUserEmail || body?.email || auth.ctx.email || '')
    .toLowerCase()
    .trim();

  if (inputPin.length < 4) {
    return NextResponse.json({
      valid: false,
      authorizedByName: '',
      authorizedByEmail: '',
      source: 'none',
      error: 'El PIN debe tener al menos 4 dígitos.',
    });
  }

  const rl = await checkRateLimit({
    req,
    action: 'PIN_VERIFY',
    identifier: auth.ctx.email,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        valid: false,
        authorizedByName: '',
        authorizedByEmail: '',
        source: 'none',
        error: rl.message,
      },
      { status: 429 }
    );
  }

  const admin = createSupabaseServiceClient();
  if (!admin) {
    return NextResponse.json(
      { valid: false, authorizedByName: '', authorizedByEmail: '', source: 'none' },
      { status: 500 }
    );
  }

  const [profilesRes, cfgRes] = await Promise.all([
    admin.from('profiles').select('id, email, role, tenant_id, permissions'),
    admin
      .from('system_config')
      .select('key, value')
      .in('key', [CREDIT_OVERRIDE_SETTINGS_KEY, 'app_users_registry']),
  ]);

  const allProfiles: any[] = Array.isArray(profilesRes.data) ? profilesRes.data : [];
  const callerProfile = allProfiles.find(
    (p: any) => String(p?.id || '') === auth.ctx.userId || String(p?.email || '').toLowerCase() === auth.ctx.email.toLowerCase()
  );
  const callerTenantId = String(
    callerProfile?.tenant_id || callerProfile?.permissions?.tenant_id || 'tenant-principal'
  ).trim();
  const profileUsers = allProfiles.filter((p: any) => {
    const pTenant = String(p?.tenant_id || p?.permissions?.tenant_id || 'tenant-principal').trim();
    return pTenant === callerTenantId;
  });
  const cfgRows = cfgRes.data || [];
  const masterRow = cfgRows.find((r: any) => r.key === CREDIT_OVERRIDE_SETTINGS_KEY);
  const registryRow = cfgRows.find((r: any) => r.key === 'app_users_registry');
  const registryUsers: any[] = Array.isArray(registryRow?.value) ? registryRow.value : [];

  interface Candidate {
    profileId?: string;
    email: string;
    name: string;
    role: string;
    storedPin: string;
    active: boolean;
    origin: 'profile' | 'registry';
  }

  const candidates: Candidate[] = [];

  profileUsers.forEach((p: any) => {
    const perms = p?.permissions && typeof p.permissions === 'object' ? p.permissions : {};
    const stored = String(perms.pin_hash || perms.pin_code || '').trim();
    const em = String(p?.email || '').toLowerCase().trim();
    if (!em || !stored) return;
    const st = String(perms.status || 'ACTIVO').toLowerCase();
    candidates.push({
      profileId: p.id,
      email: em,
      name: perms.full_name || em,
      role: String(p.role || '').toLowerCase(),
      storedPin: stored,
      active: st !== 'suspended' && st !== 'inactivo',
      origin: 'profile',
    });
  });

  registryUsers.forEach((u: any) => {
    const stored = String(u?.pin_hash || u?.pin_code || '').trim();
    const em = String(u?.email || '').toLowerCase().trim();
    if (!em || !stored) return;
    const st = String(u?.status || 'ACTIVO').toLowerCase();
    candidates.push({
      email: em,
      name: u.full_name || u.name || em,
      role: String(u.role || '').toLowerCase(),
      storedPin: stored,
      active: st !== 'suspended' && st !== 'inactivo',
      origin: 'registry',
    });
  });

  const upgradeLegacyCandidate = async (cand: Candidate) => {
    try {
      const hashed = hashSecurityPin(inputPin);
      if (cand.origin === 'profile' && cand.profileId) {
        const prof = profileUsers.find((p) => p.id === cand.profileId);
        const nextPerms = { ...(prof?.permissions || {}), pin_hash: hashed };
        delete nextPerms.pin_code;
        await admin.from('profiles').update({ permissions: nextPerms }).eq('id', cand.profileId);
      }
      if (registryUsers.length > 0) {
        let changed = false;
        const nextReg = registryUsers.map((u: any) => {
          if (String(u?.email || '').toLowerCase().trim() === cand.email) {
            changed = true;
            const copy = { ...u, pin_hash: hashed };
            delete copy.pin_code;
            return copy;
          }
          return u;
        });
        if (changed) {
          await admin
            .from('system_config')
            .upsert({ key: 'app_users_registry', value: nextReg }, { onConflict: 'key' });
        }
      }
    } catch {
      // ignore background upgrade error
    }
  };

  const supervisorRoles = new Set([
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

  // 1) Si NO se exige supervisor exclusivo: permitir identificar a cualquier vendedor/operador activo por su PIN corto
  if (!requireSupervisorOnly) {
    // Primero priorizar el operador explícito
    if (explicitEmail) {
      for (const c of candidates) {
        if (!c.active || c.email !== explicitEmail) continue;
        const check = verifyHashedOrLegacyPin(inputPin, c.storedPin);
        if (check.match) {
          if (check.needsUpgrade) await upgradeLegacyCandidate(c);
          await clearRateLimit({ req, action: 'PIN_VERIFY', identifier: auth.ctx.email });
          return NextResponse.json({
            valid: true,
            authorizedByName: c.name,
            authorizedByEmail: c.email,
            verifiedUserId: c.profileId || c.email,
            verifiedRole: c.role,
            source: supervisorRoles.has(c.role) ? 'supervisor_pin' : 'user_pin',
          });
        }
      }
    }

    // Luego buscar cualquier vendedor/operador activo del mismo tenant (para PCs compartidas en mostrador)
    for (const c of candidates) {
      if (!c.active) continue;
      const check = verifyHashedOrLegacyPin(inputPin, c.storedPin);
      if (check.match) {
        if (check.needsUpgrade) await upgradeLegacyCandidate(c);
        await clearRateLimit({ req, action: 'PIN_VERIFY', identifier: auth.ctx.email });
        return NextResponse.json({
          valid: true,
          authorizedByName: c.name,
          authorizedByEmail: c.email,
          verifiedUserId: c.profileId || c.email,
          verifiedRole: c.role,
          source: supervisorRoles.has(c.role) ? 'supervisor_pin' : 'user_pin',
        });
      }
    }
  }

  // 2) Verificar PIN de cualquier Administrador / Gerencia / Encargado activo
  for (const c of candidates) {
    if (!c.active || !supervisorRoles.has(c.role)) continue;
    const check = verifyHashedOrLegacyPin(inputPin, c.storedPin);
    if (check.match) {
      if (check.needsUpgrade) await upgradeLegacyCandidate(c);
      await clearRateLimit({ req, action: 'PIN_VERIFY', identifier: auth.ctx.email });
      return NextResponse.json({
        valid: true,
        authorizedByName: c.name,
        authorizedByEmail: c.email,
        verifiedUserId: c.profileId || c.email,
        verifiedRole: c.role,
        source: 'supervisor_pin',
      });
    }
  }

  // 3) Verificar PIN maestro de crédito/autorización (solo si está configurado en system_config; sin PIN fijo por defecto)
  const storedMaster =
    masterRow?.value?.managerPinHash ||
    masterRow?.value?.managerPin ||
    '';

  const masterCheck = storedMaster
    ? verifyHashedOrLegacyPin(inputPin, String(storedMaster))
    : { match: false, needsUpgrade: false };
  if (masterCheck.match) {
    if (masterCheck.needsUpgrade) {
      try {
        const hashedMaster = hashSecurityPin(inputPin);
        await admin.from('system_config').upsert(
          {
            key: CREDIT_OVERRIDE_SETTINGS_KEY,
            value: { managerPinHash: hashedMaster },
          },
          { onConflict: 'key' }
        );
      } catch {
        // ignore
      }
    }
    await clearRateLimit({ req, action: 'PIN_VERIFY', identifier: auth.ctx.email });
    return NextResponse.json({
      valid: true,
      authorizedByName: 'Gerencia / Autorización Interna',
      authorizedByEmail: auth.ctx.email || 'gerencia@nexway.sv',
      verifiedUserId: auth.ctx.userId,
      verifiedRole: 'gerencia',
      source: 'master_pin',
    });
  }

  await recordRateLimitFailure({
    req,
    action: 'PIN_VERIFY',
    identifier: auth.ctx.email,
  });

  return NextResponse.json({
    valid: false,
    authorizedByName: '',
    authorizedByEmail: '',
    source: 'none',
    error: 'PIN de autorización inválido.',
  });
}

/**
 * PUT /api/auth/verify-pin
 * Guarda un nuevo PIN maestro interno de autorización siempre hasheado con scrypt + salt (solo ADMIN / ENCARGADO).
 */
export async function PUT(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN', 'ENCARGADO']);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  const newPin = String(body?.newPin || '').trim();
  if (newPin.length < 4) {
    return NextResponse.json(
      { ok: false, error: 'El PIN interno debe tener al menos 4 dígitos.' },
      { status: 400 }
    );
  }

  const admin = createSupabaseServiceClient();
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Servidor no disponible.' }, { status: 500 });
  }

  const managerPinHash = hashSecurityPin(newPin);
  const { error } = await admin.from('system_config').upsert(
    {
      key: CREDIT_OVERRIDE_SETTINGS_KEY,
      value: { managerPinHash },
    },
    { onConflict: 'key' }
  );

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, hasMasterPin: true });
}
