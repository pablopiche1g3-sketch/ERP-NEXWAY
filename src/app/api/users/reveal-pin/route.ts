import { NextRequest, NextResponse } from 'next/server';
import { requireServerRole } from '@/lib/security/server-rbac';

export const runtime = 'nodejs';

/**
 * Endpoint retirado por política de seguridad: los PINs solo se almacenan con hash unidireccional scrypt
 * y nunca pueden ser revelados en texto plano. Para cambiar un PIN, el Administrador debe restablecerlo.
 */
export async function POST(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN']);
  if (!auth.ok) return auth.response;

  return NextResponse.json(
    {
      ok: false,
      error:
        'Por seguridad, los PINs están protegidos con hash unidireccional (scrypt) y no se revelan en texto plano. Asigna un nuevo PIN desde Usuarios y Permisos.',
    },
    { status: 410 }
  );
}
