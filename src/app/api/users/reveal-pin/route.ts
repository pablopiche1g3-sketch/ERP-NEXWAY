import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/supabase/server';
import { requireServerRole } from '@/lib/security/server-rbac';
import { decryptPinFromAdminVault, isHashedPin } from '@/lib/security/pin-hash';

/**
 * POST /api/users/reveal-pin
 * Exclusivo para Administración / Gerencia (`ADMIN`).
 * Descifra en servidor el PIN interno de un colaborador desde la bóveda AES-256-GCM
 * para gestión administrativa o verificación antes de dar de baja a un usuario.
 */
export async function POST(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const targetEmail = String(body?.email || '').toLowerCase().trim();
    const targetUserId = String(body?.userId || '').trim();

    if (!targetEmail && !targetUserId) {
      return NextResponse.json(
        { ok: false, error: 'Indica el correo o ID del usuario.' },
        { status: 400 }
      );
    }

    const admin = createSupabaseServiceClient();
    if (!admin) {
      return NextResponse.json(
        { ok: false, error: 'Servicio administrativo de Supabase no configurado.' },
        { status: 500 }
      );
    }

    const [profilesRes, regRes] = await Promise.all([
      admin.from('profiles').select('id, email, permissions'),
      admin.from('system_config').select('value').eq('key', 'app_users_registry').maybeSingle(),
    ]);

    const profiles: any[] = Array.isArray(profilesRes.data) ? profilesRes.data : [];
    const registry: any[] = Array.isArray(regRes.data?.value) ? regRes.data.value : [];

    const prof = profiles.find(
      (p) =>
        (targetEmail && String(p.email || '').toLowerCase().trim() === targetEmail) ||
        (targetUserId && String(p.id || '') === targetUserId)
    );
    const reg = registry.find(
      (r) =>
        (targetEmail && String(r.email || '').toLowerCase().trim() === targetEmail) ||
        (targetUserId && String(r.id || '') === targetUserId)
    );

    const perms = prof?.permissions && typeof prof.permissions === 'object' ? prof.permissions : {};
    const cipherVal = String(perms.pin_cipher || reg?.pin_cipher || '').trim();
    const hashVal = String(perms.pin_hash || reg?.pin_hash || '').trim();
    const legacyRaw = String(perms.pin_code || reg?.pin_code || '').trim();

    const decrypted = cipherVal ? decryptPinFromAdminVault(cipherVal) : null;
    if (decrypted) {
      return NextResponse.json({
        ok: true,
        hasPin: true,
        pin: decrypted,
        legacyUnreadable: false,
      });
    }

    if (legacyRaw && !isHashedPin(legacyRaw) && legacyRaw.length >= 4) {
      return NextResponse.json({
        ok: true,
        hasPin: true,
        pin: legacyRaw,
        legacyUnreadable: false,
      });
    }

    if (hashVal) {
      return NextResponse.json({
        ok: true,
        hasPin: true,
        pin: null,
        legacyUnreadable: true,
        message:
          'Este PIN fue guardado antes de habilitar la bóveda de Gerencia. Edita el usuario y guarda su PIN nuevamente para poder visualizarlo.',
      });
    }

    return NextResponse.json({
      ok: true,
      hasPin: false,
      pin: null,
      legacyUnreadable: false,
      message: 'Este usuario no tiene un PIN configurado actualmente.',
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error consultando el PIN.' },
      { status: 500 }
    );
  }
}
