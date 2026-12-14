import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/supabase/server';
import { isAdminEmail } from '@/lib/admin-emails';
import { validatePasswordPolicy } from '@/lib/security/password-policy';
import {
  verifyAndConsumeOtp,
  verifyShortLivedRecoveryGrant,
} from '@/lib/security/otp-service';
import {
  checkRateLimit,
  clearRateLimit,
  recordRateLimitFailure,
} from '@/lib/security/rate-limiter';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const cleanEmail = String(body?.email || '').toLowerCase().trim();
    const otpCode = String(body?.otpCode || '').trim();
    const verificationToken = String(body?.verificationToken || '').trim();
    const newPassword = String(body?.newPassword || '');

    if (!cleanEmail || !newPassword) {
      return NextResponse.json(
        { ok: false, error: 'Correo y nueva contraseña requeridos.' },
        { status: 400 }
      );
    }

    const rl = await checkRateLimit({
      req,
      action: 'PASSWORD_RECOVER',
      identifier: cleanEmail,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: rl.message, retryAfterSec: rl.retryAfterSec },
        { status: 429 }
      );
    }

    // Validar prueba de posesión de OTP de un solo uso (directo o vía grant firmado tras verify)
    let otpAuthorized = false;
    if (verificationToken) {
      otpAuthorized = verifyShortLivedRecoveryGrant(
        verificationToken,
        cleanEmail,
        'PASSWORD_RECOVERY'
      );
    } else if (otpCode) {
      const otpRes = await verifyAndConsumeOtp({
        email: cleanEmail,
        purpose: 'PASSWORD_RECOVERY',
        code: otpCode,
      });
      otpAuthorized = otpRes.valid;
      if (!otpRes.valid) {
        await recordRateLimitFailure({
          req,
          action: 'PASSWORD_RECOVER',
          identifier: cleanEmail,
        });
        return NextResponse.json(
          { ok: false, error: otpRes.error || 'Código OTP inválido o expirado.' },
          { status: 400 }
        );
      }
    }

    if (!otpAuthorized) {
      await recordRateLimitFailure({
        req,
        action: 'PASSWORD_RECOVER',
        identifier: cleanEmail,
      });
      return NextResponse.json(
        { ok: false, error: 'Autorización OTP expirada o inválida. Solicita un nuevo código.' },
        { status: 401 }
      );
    }

    const admin = createSupabaseServiceClient();
    if (!admin) {
      return NextResponse.json(
        { ok: false, error: 'Servicio administrativo no disponible.' },
        { status: 500 }
      );
    }

    const { data: listData } = await admin.auth.admin.listUsers({ perPage: 500 });
    const targetUser = (listData?.users || []).find(
      (u) => (u.email || '').toLowerCase().trim() === cleanEmail
    );
    if (!targetUser) {
      return NextResponse.json(
        { ok: false, error: 'No se encontró la cuenta especificada.' },
        { status: 404 }
      );
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('role')
      .eq('id', targetUser.id)
      .maybeSingle();

    const effectiveRole = isAdminEmail(cleanEmail)
      ? 'admin'
      : String(profile?.role || 'pedidos').toLowerCase();

    // Regla 5: Política estricta de contraseñas (12 chars ADMIN/ENCARGADO, 8 operativos + HIBP)
    const pwdCheck = await validatePasswordPolicy(newPassword, effectiveRole);
    if (!pwdCheck.valid) {
      return NextResponse.json(
        { ok: false, error: pwdCheck.error, minLength: pwdCheck.minLength },
        { status: 400 }
      );
    }

    const { error: updErr } = await admin.auth.admin.updateUserById(targetUser.id, {
      password: newPassword,
    });
    if (updErr) {
      return NextResponse.json(
        { ok: false, error: updErr.message || 'No se pudo actualizar la contraseña.' },
        { status: 500 }
      );
    }

    await clearRateLimit({ req, action: 'PASSWORD_RECOVER', identifier: cleanEmail });
    return NextResponse.json({
      ok: true,
      message: 'Contraseña actualizada de forma segura. Ya puedes iniciar sesión.',
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error al restablecer contraseña.' },
      { status: 500 }
    );
  }
}
