import { NextRequest, NextResponse } from 'next/server';
import { generateFormalPurchaseOrderPdfBuffer } from '@/lib/mail/po-pdf-generator';
import type { FormalPurchaseOrder } from '@/lib/procurement-flow';
import { requireServerAuth } from '@/lib/security/server-rbac';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const po = body?.po as FormalPurchaseOrder | undefined;
    const branding = body?.branding || {};

    if (!po || !po.po_number || !Array.isArray(po.items)) {
      return NextResponse.json(
        { ok: false, error: 'Datos de Orden de Compra incompletos.' },
        { status: 400 }
      );
    }

    const pdfBytes = await generateFormalPurchaseOrderPdfBuffer(po, branding);
    const safeFile = String(po.po_number).replace(/[^a-zA-Z0-9_-]/g, '_');

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeFile}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('Error generando PDF de Orden de Compra:', err);
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error generando PDF de OC' },
      { status: 500 }
    );
  }
}
