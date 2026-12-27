import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/security/server-rbac';
import {
  DEFAULT_HACIENDA_SANDBOX_URL,
  buildOfficialDteJson,
} from '@/lib/hacienda-sandbox';
import { getActiveTenantAndSecretsServer } from '@/lib/dte/tenant-store';
import { transmitOfficialDocument } from '@/lib/dte/mh-client';
import { buildDteV2Document, validateDteV2Document } from '@/lib/dte/schemas-v2';
import { simulateOfficialMhTransmission } from '@/lib/dte/internal-simulator';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json().catch(() => ({}));
    const payloadType: 'dte' | 'invalidation' | 'contingency' =
      body?.payloadType === 'invalidation'
        ? 'invalidation'
        : body?.payloadType === 'contingency'
        ? 'contingency'
        : 'dte';

    // Cargar configuración fiscal multi-tenant activa del servidor
    let tenantCtx: Awaited<ReturnType<typeof getActiveTenantAndSecretsServer>> | null = null;
    try {
      tenantCtx = await getActiveTenantAndSecretsServer(body?.tenantId || null);
    } catch {
      tenantCtx = null;
    }

    const activeMode = tenantCtx?.tenant?.mode || 'simulator';
    const ambiente: '00' | '01' =
      activeMode === 'mh_prod'
        ? '01'
        : activeMode === 'mh_test'
        ? '00'
        : body?.ambiente === '01'
        ? '01'
        : '00';

    let dteJson = body?.dteJson;
    if (body?.testConnection && !dteJson) {
      if (tenantCtx?.tenant) {
        dteJson = buildDteV2Document({
          tipoDte: '01',
          correlative: `TEST-${Date.now().toString().slice(-6)}`,
          ambiente,
          tenant: tenantCtx.tenant,
          items: [
            {
              sku: 'TEST-MH',
              name: 'Prueba de Conectividad DTE v2.0',
              quantity: 1,
              unitPrice: 11.3,
            },
          ],
          receiver: {
            name: 'Consumidor Final Prueba',
            dui: '000000000',
            email: tenantCtx.tenant.email || 'prueba@nexway.sv',
          },
          paymentMethod: 'Efectivo',
        });
      } else {
        dteJson = buildOfficialDteJson({
          correlative: `TEST-${Date.now().toString().slice(-6)}`,
          docType: 'FACTURA',
          total: 11.3,
          paymentMethod: 'Efectivo',
          items: [
            {
              sku: 'TEST-MH',
              name: 'Prueba de Conectividad Sandbox MH',
              quantity: 1,
              unitPrice: 11.3,
            },
          ],
          customer: {
            name: 'Consumidor Final Prueba',
            dui: '000000000',
            email: 'prueba@nexway.sv',
          },
          company: body?.company || null,
          ambiente,
        });
      }
    }

    if (!dteJson || typeof dteJson !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'Se requiere el objeto dteJson para transmitir.' },
        { status: 400 }
      );
    }

    // Validación previa de estructura DTE v2.0 cuando aplica
    if (payloadType === 'dte') {
      const check = validateDteV2Document(dteJson);
      if (!check.ok) {
        return NextResponse.json(
          {
            ok: false,
            estado: 'ERROR',
            selloRecibido: null,
            codigoGeneracion: dteJson?.identificacion?.codigoGeneracion || null,
            numeroControl: dteJson?.identificacion?.numeroControl || null,
            fhaRecibido: null,
            codigoMsg: 'SCHEMA_ERR',
            descripcionMsg: 'El JSON DTE no pasó la validación previa de esquema.',
            observaciones: check.errors,
            dteJson,
            modeUsed: activeMode,
          },
          { status: 200 }
        );
      }
    }

    // MODO OFICIAL MH PRUEBAS (00) O MH PRODUCCIÓN (01)
    if (tenantCtx && (activeMode === 'mh_test' || activeMode === 'mh_prod')) {
      const officialRes = await transmitOfficialDocument({
        tenant: tenantCtx.tenant,
        secrets: tenantCtx.secrets,
        payloadType,
        documentJson: dteJson,
        idEnvio: Number(body?.idEnvio) || 1,
      });
      return NextResponse.json(officialRes);
    }

    // MODO SIMULADOR INTERNO OFICIAL MH v2.0 (nativo NexWay — cero dependencia de páginas externas)
    // Solo usa URL externa si el cliente explícitamente envió `useExternalSimulator: true` con una URL distinta a la legada
    const rawBaseUrl = (
      body?.baseUrl ||
      tenantCtx?.tenant?.simulatorBaseUrl ||
      ''
    )
      .toString()
      .trim();
    const useExternal =
      body?.useExternalSimulator === true &&
      rawBaseUrl.startsWith('http') &&
      rawBaseUrl.replace(/\/+$/, '') !== DEFAULT_HACIENDA_SANDBOX_URL.replace(/\/+$/, '');

    if (!useExternal) {
      const simRes = simulateOfficialMhTransmission({
        payloadType,
        documentJson: dteJson,
        ambiente,
      });
      return NextResponse.json(simRes);
    }

    const baseUrl = rawBaseUrl.replace(/\/+$/, '');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      let signedJws: string | null = null;
      try {
        const signRes = await fetch(`${baseUrl}/api/dte/firmar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dte: dteJson }),
          signal: controller.signal,
        });
        const signData = await signRes.json().catch(() => null);
        if (signRes.ok && signData?.body) {
          signedJws = signData.body;
        }
      } catch (signErr) {
        console.warn('Advertencia al firmar en sandbox MH:', signErr);
      }

      const version =
        Number(dteJson?.identificacion?.version) ||
        (dteJson?.identificacion?.tipoDte === '03' ? 3 : 1);
      const tipoDte = dteJson?.identificacion?.tipoDte || '01';

      const recRes = await fetch(`${baseUrl}/api/dte/recepcion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ambiente,
          idEnvio: 1,
          version,
          tipoDte,
          documento: dteJson,
        }),
        signal: controller.signal,
      });

      const recData = await recRes.json().catch(() => null);
      if (!recData) {
        return NextResponse.json(
          {
            ok: false,
            estado: 'ERROR',
            selloRecibido: null,
            codigoGeneracion: dteJson?.identificacion?.codigoGeneracion || null,
            numeroControl: dteJson?.identificacion?.numeroControl || null,
            fhaRecibido: null,
            codigoMsg: String(recRes.status),
            descripcionMsg: `Respuesta inválida del servidor Sandbox (HTTP ${recRes.status})`,
            observaciones: ['El endpoint no devolvió un JSON válido.'],
            signedJws,
            dteJson,
            modeUsed: 'simulator',
          },
          { status: 200 }
        );
      }

      const estado = recData.estado === 'PROCESADO' ? 'PROCESADO' : 'RECHAZADO';
      return NextResponse.json({
        ok: estado === 'PROCESADO',
        httpStatus: recRes.status,
        estado,
        selloRecibido: recData.selloRecibido || null,
        codigoGeneracion:
          recData.codigoGeneracion || dteJson?.identificacion?.codigoGeneracion || null,
        numeroControl: dteJson?.identificacion?.numeroControl || null,
        fhaRecibido: recData.fhaRecibido || recData.fhProcesamiento || null,
        codigoMsg: recData.codigoMsg || null,
        descripcionMsg: recData.descripcionMsg || null,
        observaciones: Array.isArray(recData.observaciones) ? recData.observaciones : [],
        signedJws,
        dteJson,
        modeUsed: 'simulator',
        rawResponse: recData,
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return NextResponse.json(
      {
        ok: false,
        estado: 'ERROR',
        selloRecibido: null,
        observaciones: [
          isAbort
            ? 'Tiempo de espera agotado al conectar con Hacienda (15s).'
            : err?.message || 'Error de conexión con Hacienda.',
        ],
        descripcionMsg: isAbort ? 'Timeout de conexión' : err?.message || 'Error de red',
      },
      { status: 200 }
    );
  }
}
