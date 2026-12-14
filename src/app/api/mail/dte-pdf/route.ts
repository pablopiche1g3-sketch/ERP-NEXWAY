import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase, getRequestAuthUser, resolveTenantIdForUser } from '@/lib/tenant-plan-server';
import { generateDtePdfFromPayloadJson } from '@/lib/mail/dte-pdf-generator';
import { requireServerAuth } from '@/lib/security/server-rbac';

export const runtime = 'nodejs';

const STORAGE_BUCKET = 'dte-attachments';

/**
 * Sirve el PDF de un DTE recibido en Bandeja DTE (`dte_inbox`):
 * - Si existe `pdf_storage_path` (empresa con Storage activo), entrega el PDF original del proveedor.
 * - Si no existe en Storage (`cloud_storage_enabled = false` o proveedor no envió PDF),
 *   genera la representación visual PDF al vuelo desde `payload_json` ocupando 0 MB en Storage.
 */
export async function GET(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    const download = searchParams.get('download') === '1';

    if (!id) {
      return NextResponse.json({ error: 'Falta parámetro id del DTE.' }, { status: 400 });
    }

    const sb = getAdminSupabase();
    const authUser = await getRequestAuthUser(req);
    const tenantId = authUser ? await resolveTenantIdForUser(authUser.id) : null;

    let query = sb.from('dte_inbox').select('*').eq('id', id);
    if (tenantId) {
      query = query.eq('tenant_id', tenantId);
    }

    const { data: row, error } = await query.maybeSingle();
    if (error || !row) {
      return NextResponse.json({ error: 'DTE no encontrado en Bandeja.' }, { status: 404 });
    }

    const safeFileName = String(
      row.pdf_filename || `${row.documento_numero || row.codigo_generacion || 'DTE'}.pdf`
    ).replace(/[^a-zA-Z0-9._-]+/g, '_');

    // 1. Intentar entregar PDF original desde Supabase Storage si fue guardado
    if (row.pdf_storage_path) {
      const { data: blob, error: dlErr } = await sb.storage
        .from(STORAGE_BUCKET)
        .download(row.pdf_storage_path);
      if (!dlErr && blob) {
        const arrBuf = await blob.arrayBuffer();
        return new NextResponse(Buffer.from(arrBuf), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${safeFileName}"`,
            'X-Nexway-Pdf-Source': 'supabase-storage-original',
          },
        });
      }
    }

    // 2. Generar PDF visual al vuelo desde payload_json (0 MB en Storage)
    const pdfBytes = await generateDtePdfFromPayloadJson(
      (row.payload_json && typeof row.payload_json === 'object' ? row.payload_json : {}) as Record<string, any>,
      row.json_filename || safeFileName
    );

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${safeFileName}"`,
        'X-Nexway-Pdf-Source': 'generated-on-the-fly',
      },
    });
  } catch (err: any) {
    console.error('[API /api/mail/dte-pdf] error:', err);
    return NextResponse.json(
      { error: err?.message || 'No se pudo generar el PDF del DTE.' },
      { status: 500 }
    );
  }
}
