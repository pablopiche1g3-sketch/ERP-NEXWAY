import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { assertResourceLimitServer } from '@/lib/tenant-plan-server';
import { requireServerAuth, requireServerRole } from '@/lib/security/server-rbac';
import { validatePasswordPolicy } from '@/lib/security/password-policy';
import { encryptPinForAdminVault, hashSecurityPin, isHashedPin } from '@/lib/security/pin-hash';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeUuid(val: any, fallback: string | null = null): string | null {
  if (!val || typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : fallback;
}

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

function formatDisplayName(email: string, explicitName?: string | null): string {
  if (explicitName && explicitName.trim().length > 0) {
    return explicitName.trim();
  }
  const prefix = (email || '').split('@')[0] || 'Usuario';
  return prefix
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

function lookupPreassigned(
  preassignedRaw: any,
  email: string
): { role?: string; branch_id?: string | null; station_id?: string | null } | null {
  if (!preassignedRaw) return null;
  const cleanEmail = (email || '').toLowerCase();
  if (Array.isArray(preassignedRaw)) {
    return preassignedRaw.find((r: any) => (r?.email || '').toLowerCase() === cleanEmail) || null;
  }
  if (typeof preassignedRaw === 'object') {
    const val = preassignedRaw[cleanEmail] || preassignedRaw[email];
    if (!val) return null;
    return typeof val === 'string' ? { role: val } : val;
  }
  return null;
}

function sanitizePublicPermissions(perms: any): Record<string, any> {
  if (!perms || typeof perms !== 'object') return {};
  const copy = { ...perms };
  delete copy.pin_code;
  delete copy.pin_hash;
  delete copy.pin_cipher;
  return copy;
}

/**
 * GET /api/users/create
 * Requiere sesión autenticada en servidor.
 * Nunca expone `pin_code` ni `pin_hash` en texto plano en la respuesta JSON (solo `has_pin: boolean`).
 */
export async function GET(request: NextRequest) {
  const auth = await requireServerRole(request, ['ADMIN', 'ENCARGADO']);
  if (!auth.ok) return auth.response;

  try {
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'Credenciales administrativas de Supabase no configuradas.' },
        { status: 500 }
      );
    }

    const [authRes, profilesRes, configRes, branchesRes] = await Promise.all([
      supabaseAdmin.auth.admin.listUsers({ perPage: 500 }),
      supabaseAdmin.from('profiles').select('*'),
      supabaseAdmin
        .from('system_config')
        .select('key, value')
        .in('key', ['app_users_registry', 'preassigned_roles']),
      supabaseAdmin.from('branches').select('id').limit(1),
    ]);

    const defaultBranchUuid = branchesRes.data?.[0]?.id || null;
    const authUsers = authRes.data?.users || [];
    const existingProfiles = profilesRes.data || [];
    const configRows = configRes.data || [];

    const registryRow = configRows.find((r: any) => r.key === 'app_users_registry');
    const preassignedRow = configRows.find((r: any) => r.key === 'preassigned_roles');

    const registryList: any[] = Array.isArray(registryRow?.value) ? registryRow.value : [];
    const preassignedRaw = preassignedRow?.value || {};

    // Reconciliar auth.users que aún no tengan fila en public.profiles
    const missingProfilesToInsert: any[] = [];
    for (const au of authUsers) {
      const email = (au.email || '').toLowerCase();
      if (!email) continue;
      const existingById = existingProfiles.find((p: any) => p.id === au.id);
      if (!existingById) {
        const regMatch = registryList.find((r: any) => (r.email || '').toLowerCase() === email);
        const preMatch = lookupPreassigned(preassignedRaw, email);
        const inferredRole =
          regMatch?.role || preMatch?.role || au.user_metadata?.role || 'vendedor';
        const inferredName = formatDisplayName(
          email,
          regMatch?.full_name || au.user_metadata?.full_name
        );

        const rawLegacyPin = String(regMatch?.pin_hash || regMatch?.pin_code || '').trim();
        const pinHash =
          rawLegacyPin.length >= 4
            ? isHashedPin(rawLegacyPin)
              ? rawLegacyPin
              : hashSecurityPin(rawLegacyPin)
            : '';

        const newProfile = {
          id: au.id,
          email,
          role: inferredRole,
          station_id: sanitizeUuid(regMatch?.station_id || preMatch?.station_id, null),
          branch_id: sanitizeUuid(regMatch?.branch_id || preMatch?.branch_id, defaultBranchUuid),
          permissions: {
            full_name: inferredName,
            ...(pinHash ? { pin_hash: pinHash } : {}),
            status: regMatch?.status || 'ACTIVO',
            modules: regMatch?.allowed_modules || [],
            tabs: regMatch?.allowed_tabs || [],
          },
        };
        missingProfilesToInsert.push(newProfile);
      }
    }

    if (missingProfilesToInsert.length > 0) {
      await supabaseAdmin.from('profiles').upsert(missingProfilesToInsert, { onConflict: 'id' });
    }

    const allProfiles = [...existingProfiles, ...missingProfilesToInsert];
    const seenEmails = new Set<string>();
    const unifiedUsers: any[] = [];

    for (const p of allProfiles) {
      const email = (p.email || '').toLowerCase();
      if (!email || seenEmails.has(email)) continue;
      seenEmails.add(email);

      const regMatch = registryList.find(
        (r: any) => (r.email || '').toLowerCase() === email || r.id === p.id
      );
      const preMatch = lookupPreassigned(preassignedRaw, email);
      const perms = p.permissions && typeof p.permissions === 'object' ? p.permissions : {};
      const fullName = formatDisplayName(
        email,
        perms.full_name || regMatch?.full_name || regMatch?.name
      );

      const hasPin = Boolean(
        perms.pin_hash || perms.pin_code || regMatch?.pin_hash || regMatch?.pin_code
      );

      unifiedUsers.push({
        id: p.id,
        email: p.email,
        full_name: fullName,
        name: fullName,
        role: p.role || regMatch?.role || preMatch?.role || 'vendedor',
        station_id: p.station_id ?? perms.station_id ?? regMatch?.station_id ?? null,
        branch_id: p.branch_id ?? perms.branch_id ?? regMatch?.branch_id ?? null,
        warehouse_id: perms.warehouse_id ?? regMatch?.warehouse_id ?? null,
        has_pin: hasPin,
        pin_code: '', // Nunca exponer PIN ni hash al cliente
        status: perms.status || regMatch?.status || 'ACTIVO',
        permissions: sanitizePublicPermissions(perms),
        allowed_modules: Array.isArray(perms.modules)
          ? perms.modules
          : Array.isArray(regMatch?.allowed_modules)
          ? regMatch.allowed_modules
          : [],
        allowed_tabs: Array.isArray(perms.tabs)
          ? perms.tabs
          : Array.isArray(regMatch?.allowed_tabs)
          ? regMatch.allowed_tabs
          : [],
        created_at: p.created_at || new Date().toISOString(),
      });
    }

    for (const reg of registryList) {
      const email = (reg.email || '').toLowerCase();
      if (!email || seenEmails.has(email)) continue;
      seenEmails.add(email);
      const fullName = formatDisplayName(email, reg.full_name || reg.name);
      const hasPin = Boolean(reg.pin_hash || reg.pin_code);
      unifiedUsers.push({
        id: reg.id || `usr-${email.split('@')[0]}`,
        email,
        full_name: fullName,
        name: fullName,
        role: reg.role || 'vendedor',
        station_id: sanitizeUuid(reg.station_id, null),
        branch_id: sanitizeUuid(reg.branch_id, defaultBranchUuid),
        warehouse_id: reg.warehouse_id || null,
        has_pin: hasPin,
        pin_code: '',
        status: reg.status || 'ACTIVO',
        permissions: {
          full_name: fullName,
          status: reg.status || 'ACTIVO',
          modules: reg.allowed_modules || [],
          tabs: reg.allowed_tabs || [],
        },
        allowed_modules: reg.allowed_modules || [],
        allowed_tabs: reg.allowed_tabs || [],
        created_at: reg.created_at || new Date().toISOString(),
      });
    }

    if (preassignedRaw && typeof preassignedRaw === 'object' && !Array.isArray(preassignedRaw)) {
      for (const [rawEm, rawVal] of Object.entries(preassignedRaw)) {
        const email = rawEm.toLowerCase();
        if (!email || seenEmails.has(email)) continue;
        seenEmails.add(email);
        const parsed = typeof rawVal === 'string' ? { role: rawVal } : (rawVal as any);
        const fullName = formatDisplayName(email);
        unifiedUsers.push({
          id: `pre-${email.split('@')[0]}`,
          email,
          full_name: fullName,
          name: fullName,
          role: parsed?.role || 'vendedor',
          station_id: sanitizeUuid(parsed?.station_id, null),
          branch_id: sanitizeUuid(parsed?.branch_id, defaultBranchUuid),
          has_pin: false,
          pin_code: '',
          status: 'ACTIVO',
          permissions: { full_name: fullName, status: 'ACTIVO', modules: [], tabs: [] },
          allowed_modules: [],
          allowed_tabs: [],
          created_at: new Date().toISOString(),
        });
      }
    }

    return NextResponse.json({
      success: true,
      users: unifiedUsers,
      reconciledCount: missingProfilesToInsert.length,
    });
  } catch (err: any) {
    console.error('Error en GET /api/users/create:', err);
    return NextResponse.json(
      { error: err.message || 'Error al obtener usuarios.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/users/create
 * Protegido por RBAC en servidor (solo ADMIN o ENCARGADO).
 * Valida Política de Contraseñas (12 chars ADMIN/ENCARGADO, 8 operativos + HIBP)
 * y guarda cualquier PIN interno exclusivamente con hash scrypt + salt.
 */
export async function POST(request: NextRequest) {
  const auth = await requireServerRole(request, ['ADMIN', 'ENCARGADO']);
  if (!auth.ok) return auth.response;

  try {
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'El servidor no está configurado con las credenciales de administración requeridas.' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const {
      target_user_id: requestedTargetUserId,
      previous_email: rawPreviousEmail,
      username,
      email: rawEmail,
      full_name,
      password,
      role,
      station_id,
      branch_id,
      warehouse_id,
      pin_code,
      revoke_pin,
      status,
      permissions,
      allowed_modules,
      allowed_tabs,
    } = body;

    const identifier = (rawEmail || username || '').toString().trim();
    if (!identifier || !role) {
      return NextResponse.json(
        { error: 'El usuario/correo y el rol son obligatorios.' },
        { status: 400 }
      );
    }

    const targetRoleLower = String(role || '').toLowerCase().trim();
    // Impedir que un ENCARGADO no-Admin escale a sí mismo o a otro a ADMIN
    if (!auth.ctx.isAdmin && ['admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin'].includes(targetRoleLower)) {
      return NextResponse.json(
        { error: 'Solo un Administrador puede asignar roles de nivel Administrador o Gerencia.' },
        { status: 403 }
      );
    }

    const formattedEmail = identifier.includes('@')
      ? identifier.toLowerCase().trim()
      : `${identifier.toLowerCase().trim().replace(/\s+/g, '.')}@nexway.local`;
    const previousEmailClean = rawPreviousEmail ? String(rawPreviousEmail).toLowerCase().trim() : '';
    const requestedUuid = sanitizeUuid(requestedTargetUserId, null);
    const displayFullName = formatDisplayName(formattedEmail, full_name);

    const { data: branchesData } = await supabaseAdmin.from('branches').select('id').limit(1);
    const defaultBranchUuid = branchesData?.[0]?.id || null;

    const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ perPage: 500 });
    const allAuthUsers = listData?.users || [];
    const existingAuthUser =
      (requestedUuid ? allAuthUsers.find((u) => u.id === requestedUuid) : undefined) ||
      (previousEmailClean
        ? allAuthUsers.find((u) => (u.email || '').toLowerCase() === previousEmailClean)
        : undefined) ||
      allAuthUsers.find((u) => (u.email || '').toLowerCase() === formattedEmail);

    const rawPasswordStr = password ? String(password).trim() : '';

    // Regla 5: Validar política de contraseñas siempre que se cree usuario o se envíe cambio de clave
    if (!existingAuthUser && !rawPasswordStr) {
      return NextResponse.json(
        { error: 'Debes definir una contraseña segura para crear un nuevo usuario.' },
        { status: 400 }
      );
    }

    if (rawPasswordStr) {
      const pwdCheck = await validatePasswordPolicy(rawPasswordStr, targetRoleLower);
      if (!pwdCheck.valid) {
        return NextResponse.json({ error: pwdCheck.error }, { status: 400 });
      }
    }

    const cleanPinInput = pin_code !== undefined && pin_code !== null ? String(pin_code).trim() : '';
    if (cleanPinInput && cleanPinInput.length < 4) {
      return NextResponse.json(
        { error: 'El PIN interno de autorización debe tener al menos 4 dígitos.' },
        { status: 400 }
      );
    }

    let targetUserId: string;

    if (existingAuthUser) {
      targetUserId = existingAuthUser.id;
      const updatePayload: any = {
        email_confirm: true,
        user_metadata: {
          ...(existingAuthUser.user_metadata || {}),
          full_name: displayFullName,
          role,
        },
      };
      if ((existingAuthUser.email || '').toLowerCase() !== formattedEmail) {
        updatePayload.email = formattedEmail;
      }
      if (rawPasswordStr) {
        updatePayload.password = rawPasswordStr;
      }
      const { error: updateAuthErr } = await supabaseAdmin.auth.admin.updateUserById(
        targetUserId,
        updatePayload
      );
      if (updateAuthErr) {
        return NextResponse.json(
          { error: `No se pudo actualizar el usuario en Auth: ${updateAuthErr.message}` },
          { status: 400 }
        );
      }
    } else {
      const limitCheck = await assertResourceLimitServer(request, 'users');
      if (!limitCheck.allowed) {
        return NextResponse.json(
          { error: limitCheck.message, code: limitCheck.code },
          { status: 403 }
        );
      }

      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: formattedEmail,
        password: rawPasswordStr,
        email_confirm: true,
        user_metadata: {
          full_name: displayFullName,
          role,
        },
      });

      if (authError || !authData?.user) {
        return NextResponse.json(
          { error: authError?.message || 'No se pudo crear el usuario en Auth.' },
          { status: 400 }
        );
      }
      targetUserId = authData.user.id;
    }

    const { data: existingProfile } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', targetUserId)
      .maybeSingle();

    const prevPerms =
      existingProfile?.permissions && typeof existingProfile.permissions === 'object'
        ? existingProfile.permissions
        : {};

    // Resolver hash seguro del PIN + bóveda AES-256-GCM para consulta exclusiva de Admin/Gerencia
    const shouldRevokePin = Boolean(revoke_pin);
    let resolvedPinHash = '';

    if (!shouldRevokePin) {
      if (cleanPinInput.length >= 4) {
        resolvedPinHash = isHashedPin(cleanPinInput) ? cleanPinInput : hashSecurityPin(cleanPinInput);
      } else if (prevPerms.pin_hash && isHashedPin(prevPerms.pin_hash)) {
        resolvedPinHash = prevPerms.pin_hash;
      } else if (prevPerms.pin_code && String(prevPerms.pin_code).trim().length >= 4) {
        const rawOld = String(prevPerms.pin_code).trim();
        resolvedPinHash = hashSecurityPin(rawOld);
      }
    }

    const cleanPrevPerms = { ...prevPerms };
    delete cleanPrevPerms.pin_code;
    delete cleanPrevPerms.pin_hash;
    delete cleanPrevPerms.pin_cipher;

    const cleanIncomingPerms =
      permissions && typeof permissions === 'object' ? { ...permissions } : {};
    delete cleanIncomingPerms.pin_code;
    delete cleanIncomingPerms.pin_hash;
    delete cleanIncomingPerms.pin_cipher;

    const mergedPermissions: Record<string, any> = {
      ...cleanPrevPerms,
      ...cleanIncomingPerms,
      full_name: displayFullName,
      ...(resolvedPinHash ? { pin_hash: resolvedPinHash } : {}),
      status: status || prevPerms.status || 'ACTIVO',
      modules: Array.isArray(allowed_modules)
        ? allowed_modules
        : Array.isArray(permissions?.modules)
        ? permissions.modules
        : Array.isArray(prevPerms.modules)
        ? prevPerms.modules
        : [],
      tabs: Array.isArray(allowed_tabs)
        ? allowed_tabs
        : Array.isArray(permissions?.tabs)
        ? permissions.tabs
        : Array.isArray(prevPerms.tabs)
        ? prevPerms.tabs
        : [],
    };

    const resolvedStationId =
      station_id !== undefined
        ? station_id === null || station_id === '' || station_id === '__none'
          ? null
          : String(station_id).trim()
        : existingProfile?.station_id ?? prevPerms.station_id ?? null;

    const resolvedBranchId =
      branch_id !== undefined
        ? branch_id === null || branch_id === '' || branch_id === '__none'
          ? null
          : sanitizeUuid(branch_id, defaultBranchUuid)
        : sanitizeUuid(existingProfile?.branch_id ?? prevPerms.branch_id, defaultBranchUuid);

    const resolvedWarehouseId =
      warehouse_id !== undefined
        ? warehouse_id === null || warehouse_id === '' || warehouse_id === '__none'
          ? null
          : String(warehouse_id).trim()
        : prevPerms.warehouse_id ?? null;

    const mergedPermissionsWithStation = {
      ...mergedPermissions,
      station_id: resolvedStationId,
      branch_id: resolvedBranchId,
      warehouse_id: resolvedWarehouseId,
    };

    const profilePayload: any = {
      id: targetUserId,
      email: formattedEmail,
      role,
      station_id: resolvedStationId,
      branch_id: resolvedBranchId,
      permissions: mergedPermissionsWithStation,
    };

    let { error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert(profilePayload, { onConflict: 'id' });

    if (profileError) {
      const { station_id: _omitStation, ...fallbackPayload } = profilePayload;
      const retryRes = await supabaseAdmin
        .from('profiles')
        .upsert(fallbackPayload, { onConflict: 'id' });
      profileError = retryRes.error;
    }

    if (profileError) {
      return NextResponse.json(
        { error: `Error al guardar el perfil: ${profileError.message}` },
        { status: 400 }
      );
    }

    // Sincronizar en system_config (app_users_registry) guardando solo pin_hash (cero texto plano)
    try {
      const { data: regConfig } = await supabaseAdmin
        .from('system_config')
        .select('value')
        .eq('key', 'app_users_registry')
        .maybeSingle();

      const currentRegistry: any[] = Array.isArray(regConfig?.value) ? regConfig.value : [];
      const userRecord: Record<string, any> = {
        id: targetUserId,
        email: formattedEmail,
        full_name: displayFullName,
        name: displayFullName,
        role,
        station_id: profilePayload.station_id,
        branch_id: profilePayload.branch_id,
        warehouse_id: resolvedWarehouseId,
        ...(resolvedPinHash ? { pin_hash: resolvedPinHash } : {}),
        status: mergedPermissions.status,
        allowed_modules: mergedPermissions.modules,
        allowed_tabs: mergedPermissions.tabs,
        updated_at: new Date().toISOString(),
      };

      const filteredRegistry = currentRegistry.filter((u: any) => {
        const em = (u.email || '').toLowerCase().trim();
        if (u.id === targetUserId) return false;
        if (em === formattedEmail) return false;
        if (previousEmailClean && em === previousEmailClean) return false;
        return true;
      });

      await supabaseAdmin.from('system_config').upsert(
        {
          key: 'app_users_registry',
          value: [userRecord, ...filteredRegistry],
        },
        { onConflict: 'key' }
      );

      // Auditoría inmutable de cambios de usuario, rol y permisos
      try {
        await supabaseAdmin.from('audit_logs').insert({
          tenant_id: 'tenant-principal',
          entity_type: 'user_permissions',
          entity_id: targetUserId,
          action: existingProfile ? 'USER_ROLE_PERMISSIONS_UPDATED' : 'USER_CREATED',
          antes: existingProfile
            ? {
                email: existingProfile.email,
                role: existingProfile.role,
                status: prevPerms.status || null,
                modules: prevPerms.modules || [],
                tabs: prevPerms.tabs || [],
              }
            : null,
          despues: {
            email: formattedEmail,
            role,
            status: mergedPermissions.status,
            modules: mergedPermissions.modules,
            tabs: mergedPermissions.tabs,
            pin_changed: cleanPinInput.length >= 4 || shouldRevokePin,
          },
          motivo: `Gestión de usuarios por ${auth.ctx.email}`,
          usuario_id: auth.ctx.userId || null,
          aprobado_por: auth.ctx.email,
        });
      } catch {
        // non-blocking if audit_logs not yet migrated
      }

      // Si es Administrador y definió nuevo PIN, actualizar también el hash del PIN maestro
      if (
        cleanPinInput.length >= 4 &&
        ['admin', 'administrador', 'gerencia'].includes(targetRoleLower)
      ) {
        await supabaseAdmin.from('system_config').upsert(
          {
            key: 'credit_override_settings',
            value: { managerPinHash: resolvedPinHash },
          },
          { onConflict: 'key' }
        );
      }
    } catch (syncErr) {
      console.warn('Advertencia sincronizando app_users_registry:', syncErr);
    }

    return NextResponse.json({
      success: true,
      user: {
        id: targetUserId,
        email: formattedEmail,
        full_name: displayFullName,
        name: displayFullName,
        role,
        station_id: profilePayload.station_id,
        branch_id: profilePayload.branch_id,
        warehouse_id: resolvedWarehouseId,
        has_pin: Boolean(resolvedPinHash),
        pin_code: '',
        status: mergedPermissions.status,
        permissions: sanitizePublicPermissions(mergedPermissionsWithStation),
        allowed_modules: mergedPermissions.modules,
        allowed_tabs: mergedPermissions.tabs,
      },
    });
  } catch (err: any) {
    console.error('Error en POST /api/users/create:', err);
    return NextResponse.json(
      { error: err.message || 'Error interno del servidor.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireServerRole(request, ['ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'Credenciales administrativas de Supabase no configuradas.' },
        { status: 500 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawId = (body?.id || '').toString().trim();
    const cleanEmail = (body?.email || '').toString().trim().toLowerCase();

    if (!rawId && !cleanEmail) {
      return NextResponse.json(
        { error: 'Se requiere id o email del usuario a eliminar.' },
        { status: 400 }
      );
    }

    if (cleanEmail === 'pablopiche1g3@gmail.com') {
      return NextResponse.json(
        { error: 'No se puede eliminar la cuenta del propietario de la plataforma.' },
        { status: 403 }
      );
    }

    const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ perPage: 500 });
    const matchedAuthUsers = (listData?.users || []).filter(
      (u) =>
        (rawId && u.id === rawId) ||
        (cleanEmail && (u.email || '').toLowerCase().trim() === cleanEmail)
    );

    for (const au of matchedAuthUsers) {
      const { error: delAuthErr } = await supabaseAdmin.auth.admin.deleteUser(au.id);
      if (delAuthErr) {
        console.warn(`Error eliminando de Auth (${au.id}):`, delAuthErr.message);
      }
    }

    const idsToDelete = new Set<string>();
    if (rawId) idsToDelete.add(rawId);
    matchedAuthUsers.forEach((au) => idsToDelete.add(au.id));

    for (const delId of idsToDelete) {
      await supabaseAdmin.from('profiles').delete().eq('id', delId);
    }
    if (cleanEmail) {
      await supabaseAdmin.from('profiles').delete().ilike('email', cleanEmail);
    }

    const { data: cfgRows } = await supabaseAdmin
      .from('system_config')
      .select('key, value')
      .in('key', ['app_users_registry', 'preassigned_roles']);

    const regRow = (cfgRows || []).find((r: any) => r.key === 'app_users_registry');
    if (Array.isArray(regRow?.value)) {
      const nextReg = regRow.value.filter((u: any) => {
        const em = (u?.email || '').toLowerCase().trim();
        if (rawId && u?.id === rawId) return false;
        if (cleanEmail && em === cleanEmail) return false;
        if (matchedAuthUsers.some((au) => au.id === u?.id)) return false;
        return true;
      });
      await supabaseAdmin
        .from('system_config')
        .upsert({ key: 'app_users_registry', value: nextReg }, { onConflict: 'key' });
    }

    const preRow = (cfgRows || []).find((r: any) => r.key === 'preassigned_roles');
    if (preRow?.value) {
      if (Array.isArray(preRow.value)) {
        const nextPre = preRow.value.filter(
          (u: any) => (u?.email || '').toLowerCase().trim() !== cleanEmail
        );
        await supabaseAdmin
          .from('system_config')
          .upsert({ key: 'preassigned_roles', value: nextPre }, { onConflict: 'key' });
      } else if (typeof preRow.value === 'object' && cleanEmail) {
        const nextPreObj = { ...preRow.value };
        for (const k of Object.keys(nextPreObj)) {
          if (k.toLowerCase().trim() === cleanEmail) {
            delete nextPreObj[k];
          }
        }
        await supabaseAdmin
          .from('system_config')
          .upsert({ key: 'preassigned_roles', value: nextPreObj }, { onConflict: 'key' });
      }
    }

    try {
      await supabaseAdmin.from('audit_logs').insert({
        tenant_id: 'tenant-principal',
        entity_type: 'user_permissions',
        entity_id: rawId || cleanEmail || 'deleted-user',
        action: 'USER_DELETED',
        antes: { id: rawId || null, email: cleanEmail || null },
        despues: null,
        motivo: `Eliminación de usuario por ${auth.ctx.email}`,
        usuario_id: auth.ctx.userId || null,
        aprobado_por: auth.ctx.email,
      });
    } catch {
      // non-blocking
    }

    return NextResponse.json({
      success: true,
      deletedAuthCount: matchedAuthUsers.length,
    });
  } catch (err: any) {
    console.error('Error en DELETE /api/users/create:', err);
    return NextResponse.json(
      { error: err.message || 'Error eliminando usuario.' },
      { status: 500 }
    );
  }
}
