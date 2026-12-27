import { NextRequest, NextResponse } from 'next/server';
import { requireServerRole } from '@/lib/security/server-rbac';
import { getActiveTenantAndSecretsServer } from '@/lib/dte/tenant-store';
import { runPreFlightDiagnostics } from '@/lib/dte/mh-client';
import { DteVaultEnv, resolveVaultEnvForMode } from '@/lib/dte/tenant-types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN']);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json().catch(() => ({}));
    const { tenant, secrets } = await getActiveTenantAndSecretsServer(body?.tenantId);
    const requestedEnv = body?.env as DteVaultEnv | undefined;
    const env: DteVaultEnv = requestedEnv || resolveVaultEnvForMode(tenant.mode);

    if (tenant.mode === 'simulator' && !requestedEnv) {
      return NextResponse.json({
        ok: true,
        mode: 'simulator',
        certCheck: {
          valid: true,
          format: 'mh_xml',
          keyLoaded: true,
          message: 'Modo Simulador activo: firma y recepción simuladas listas.',
        },
        authCheck: {
          ok: true,
          endpoint: 'Simulador Interno MH v2.0 (Nativo NexWay)',
          message: 'Modo Simulador Interno activo (no requiere credenciales reales de Hacienda).',
        },
      });
    }

    const diag = await runPreFlightDiagnostics({ tenant, secrets, env });
    return NextResponse.json({
      ...diag,
      mode: env === 'prod' ? 'mh_prod' : 'mh_test',
      tenantId: tenant.id,
      tenantLabel: tenant.label,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error ejecutando diagnóstico fiscal.' },
      { status: 500 }
    );
  }
}
