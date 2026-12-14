import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/supabase/server';
import { sendUnifiedMailServer } from '@/lib/mail/mail-service';
import {
  OTP_EXPIRY_MINUTES,
  issueOneTimeOtp,
  verifyAndConsumeOtp,
  type OtpPurpose,
} from '@/lib/security/otp-service';
import {
  checkRateLimit,
  clearRateLimit,
  getClientIp,
  recordRateLimitFailure,
} from '@/lib/security/rate-limiter';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const mode = String(body?.mode || 'request').toLowerCase();
    const rawEmail = String(body?.email || '').toLowerCase().trim();
    const purpose: OtpPurpose =
      body?.purpose === 'LOGIN_2FA' || body?.purpose === 'SENSITIVE_AUTH'
        ? body.purpose
        : 'PASSWORD_RECOVERY';

    if (!rawEmail || !rawEmail.includes('@')) {
      return NextResponse.json(
        { ok: false, error: 'Ingresa un correo electrónico válido.' },
        { status: 400 }
      );
    }

    if (mode === 'request') {
      const rl = await checkRateLimit({
        req,
        action: 'OTP_REQUEST',
        identifier: rawEmail,
      });
      if (!rl.allowed) {
        return NextResponse.json(
          { ok: false, error: rl.message, retryAfterSec: rl.retryAfterSec },
          { status: 429 }
        );
      }

      const admin = createSupabaseServiceClient();
      if (!admin) {
        return NextResponse.json(
          { ok: false, error: 'Servicio de seguridad no disponible.' },
          { status: 500 }
        );
      }

      // Verificar si la cuenta existe (sin exponer enumeración de cuentas en la respuesta pública)
      const { data: listData } = await admin.auth.admin.listUsers({ perPage: 500 });
      const exists = (listData?.users || []).some(
        (u) => (u.email || '').toLowerCase().trim() === rawEmail
      );

      // Contabilizar cada solicitud para evitar abuso de envíos por IP/cuenta
      await recordRateLimitFailure({
        req,
        action: 'OTP_REQUEST',
        identifier: rawEmail,
      });

      if (exists && !rawEmail.endsWith('.local')) {
        const issued = await issueOneTimeOtp({
          email: rawEmail,
          purpose,
          ipAddress: getClientIp(req),
        });

        if (issued.ok && issued.code) {
          const html = `
            <div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;color:#0f172a;">
              <h2 style="margin:0 0 8px 0;font-size:18px;color:#1e3a8a;">Código de Verificación de Un Solo Uso</h2>
              <p style="font-size:13px;color:#475569;line-height:1.5;">
                Has solicitado un código temporal para tu cuenta en <strong>NexWay ERP</strong>.
              </p>
              <div style="margin:20px 0;padding:16px;background:#f8fafc;border:1px dashed #94a3b8;border-radius:10px;text-align:center;">
                <span style="font-family:monospace;font-size:28px;font-weight:900;letter-spacing:6px;color:#0f172a;">
                  ${issued.code}
                </span>
              </div>
              <p style="font-size:12px;color:#64748b;line-height:1.5;margin:0;">
                • Este código expira estrictamente en <strong>${OTP_EXPIRY_MINUTES} minutos</strong>.<br/>
                • Es válido para <strong>un solo uso</strong> y se bloqueará automáticamente tras varios intentos fallidos.<br/>
                • Si no solicitaste este código, ignora este mensaje.
              </p>
            </div>
          `;

          await sendUnifiedMailServer({
            docCategory: 'OTRO',
            docRef: `OTP-${Date.now()}`,
            to: rawEmail,
            subject: `Código de Seguridad (${issued.code}) — Expira en ${OTP_EXPIRY_MINUTES} min`,
            html,
            createdByEmail: rawEmail,
          });
        }
      }

      return NextResponse.json({
        ok: true,
        expiresInMinutes: OTP_EXPIRY_MINUTES,
        message: `Si el correo está registrado, recibirás un código válido por ${OTP_EXPIRY_MINUTES} minutos.`,
      });
    }

    if (mode === 'verify') {
      const code = String(body?.code || '').trim();
      const rl = await checkRateLimit({
        req,
        action: 'OTP_VERIFY',
        identifier: rawEmail,
      });
      if (!rl.allowed) {
        return NextResponse.json(
          { ok: false, error: rl.message, retryAfterSec: rl.retryAfterSec },
          { status: 429 }
        );
      }

      const verified = await verifyAndConsumeOtp({
        email: rawEmail,
        purpose,
        code,
      });

      if (!verified.valid) {
        await recordRateLimitFailure({
          req,
          action: 'OTP_VERIFY',
          identifier: rawEmail,
        });
        return NextResponse.json(
          { ok: false, error: verified.error || 'Código inválido o expirado.' },
          { status: 400 }
        );
      }

      await clearRateLimit({ req, action: 'OTP_VERIFY', identifier: rawEmail });
      return NextResponse.json({
        ok: true,
        verificationToken: verified.verificationToken,
      });
    }

    return NextResponse.json({ ok: false, error: 'Operación OTP no soportada.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error procesando código OTP.' },
      { status: 500 }
    );
  }
}
