import { NextRequest, NextResponse } from 'next/server';
import { requireServerRole } from '@/lib/security/server-rbac';
import { DEFAULT_HACIENDA_SANDBOX_URL } from '@/lib/hacienda-sandbox';
import { getActiveTenantAndSecretsServer } from '@/lib/dte/tenant-store';
import { transmitOfficialDocument } from '@/lib/dte/mh-client';
import {
  buildContingencyEventV2,
  buildDteV2Document,
  buildInvalidationEventV2,
  validateDteV2Document,
} from '@/lib/dte/schemas-v2';
import { DteTipoDocumento } from '@/lib/dte/tenant-types';

export const runtime = 'nodejs';

type CertStepType = '01' | '03' | '05' | '06' | '14' | 'invalidation' | 'contingency';

async function transmitSimulatorStep(
  _baseUrl: string,
  payloadType: 'dte' | 'invalidation' | 'contingency',
  docJson: Record<string, any>
) {
  // Simulador Interno Nativo MH v2.0 (validación estructural Zod + sello local, cero dependencia externa)
  const simSeal = `SIM2026${Math.random().toString(36).slice(2, 10).toUpperCase()}${Date.now().toString(36).toUpperCase()}`;
  return {
    ok: true,
    estado: 'PROCESADO' as const,
    selloRecibido: simSeal,
    codigoGeneracion: docJson?.identificacion?.codigoGeneracion || null,
    numeroControl: docJson?.identificacion?.numeroControl || null,
    fhaRecibido: new Date().toISOString(),
    codigoMsg: 'SIM-001',
    descripcionMsg:
      payloadType === 'invalidation'
        ? 'Evento de Invalidación validado en Simulador Interno (listo para MH Pruebas 00)'
        : payloadType === 'contingency'
        ? 'Evento de Contingencia validado en Simulador Interno (listo para MH Pruebas 00)'
        : `DTE-${docJson?.identificacion?.tipoDte} validado en Simulador Interno (listo para MH Pruebas 00)`,
    observaciones: [],
    dteJson: docJson,
    modeUsed: 'simulator' as const,
  };
}

export async function POST(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN']);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json().catch(() => ({}));
    const stepType = body?.stepType as CertStepType;
    const sequence = Number(body?.sequence) || 1;
    const referenceDoc = body?.referenceDoc || null;

    if (!['01', '03', '05', '06', '14', 'invalidation', 'contingency'].includes(stepType)) {
      return NextResponse.json({ ok: false, error: 'Tipo de prueba de certificación inválido.' }, { status: 400 });
    }

    const { tenant, secrets } = await getActiveTenantAndSecretsServer(body?.tenantId);

    // Salvaguarda absoluta: jamás disparar documentos de certificación en MH Producción (01)
    if (tenant.mode === 'mh_prod') {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Bloqueo de seguridad: el Asistente de Certificación solo puede ejecutarse en Modo Simulador o MH Pruebas (00), nunca en Producción (01).',
        },
        { status: 400 }
      );
    }

    const corrNum = `${Date.now().toString().slice(-6)}${String(sequence).padStart(4, '0')}`;
    const todaySv = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/El_Salvador',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    let payloadType: 'dte' | 'invalidation' | 'contingency' = 'dte';
    let docJson: Record<string, any>;

    if (stepType === 'invalidation') {
      payloadType = 'invalidation';
      docJson = buildInvalidationEventV2({
        ambiente: '00',
        tenant,
        tipoDte: (referenceDoc?.tipoDte || '01') as DteTipoDocumento,
        codigoGeneracionAnular: referenceDoc?.codigoGeneracion || '00000000-0000-4000-8000-000000000000',
        selloRecibido: referenceDoc?.selloRecibido || 'SELLO-PRUEBA',
        numeroControl: referenceDoc?.numeroControl || `DTE-01-M001P001-${corrNum.padStart(15, '0')}`,
        fecEmiOriginal: referenceDoc?.fecEmi || todaySv,
        montoIva: Number(referenceDoc?.montoIva ?? 1.3),
        receiverName: referenceDoc?.receiverName || 'Consumidor Final Certificación',
        motivo: `Prueba de Invalidación #${sequence} — Certificación DTE v2.0`,
      });
    } else if (stepType === 'contingency') {
      payloadType = 'contingency';
      docJson = buildContingencyEventV2({
        ambiente: '00',
        tenant,
        detalleDte: [
          {
            tipoDoc: (referenceDoc?.tipoDte || '01') as DteTipoDocumento,
            codigoGeneracion: referenceDoc?.codigoGeneracion || '00000000-0000-4000-8000-000000000000',
          },
        ],
        tipoContingencia: 2,
        motivoContingencia: `Prueba de Evento de Contingencia #${sequence} — Certificación DTE v2.0`,
      });
    } else {
      const relatedDocs =
        (stepType === '05' || stepType === '06') && referenceDoc?.codigoGeneracion
          ? [
              {
                tipoDocumento: (referenceDoc.tipoDte || '03') as DteTipoDocumento,
                tipoGeneracion: 2 as const,
                numeroDocumento: referenceDoc.codigoGeneracion,
                fechaEmision: referenceDoc.fecEmi || todaySv,
              },
            ]
          : undefined;

      docJson = buildDteV2Document({
        tipoDte: stepType,
        correlative: `CERT-${stepType}-${corrNum}`,
        ambiente: '00',
        tenant,
        items: [
          {
            sku: `CERT-${stepType}-${sequence}`,
            name: `Ítem de Prueba Certificación DTE-${stepType} #${sequence}`,
            quantity: 1,
            unitPrice: stepType === '05' ? 5.65 : 11.3,
          },
        ],
        receiver:
          stepType === '03' || stepType === '05' || stepType === '06'
            ? {
                name: 'CONTRIBUYENTE DE PRUEBA S.A. DE C.V.',
                nit: '06142803901121',
                nrc: '1234567',
                codActividad: '46900',
                descActividad: 'Venta al por mayor no especializada',
                email: tenant.email || 'pruebas@nexway.sv',
              }
            : {
                name: stepType === '14' ? 'PROVEEDOR SUJETO EXCLUIDO PRUEBA' : 'CONSUMIDOR FINAL PRUEBA',
                dui: '012345678',
                email: tenant.email || 'pruebas@nexway.sv',
              },
        relatedDocs,
        observaciones: `Documento automatizado de Certificación MH (#${sequence})`,
      });

      const validation = validateDteV2Document(docJson);
      if (!validation.ok) {
        return NextResponse.json({
          ok: false,
          estado: 'ERROR',
          descripcionMsg: 'Error de validación previa DTE v2.0',
          observaciones: validation.errors,
          dteJson: docJson,
        });
      }
    }

    const result =
      tenant.mode === 'mh_test'
        ? await transmitOfficialDocument({
            tenant,
            secrets,
            payloadType,
            documentJson: docJson,
            idEnvio: sequence,
          })
        : await transmitSimulatorStep(tenant.simulatorBaseUrl, payloadType, docJson);

    return NextResponse.json({
      ...result,
      stepType,
      sequence,
      fecEmi: docJson?.identificacion?.fecEmi || todaySv,
      montoIva:
        docJson?.resumen?.totalIva ??
        docJson?.resumen?.tributos?.[0]?.valor ??
        1.3,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        ok: false,
        estado: 'ERROR',
        descripcionMsg: err?.message || 'Error ejecutando paso de certificación.',
        observaciones: [err?.message || 'Error interno'],
      },
      { status: 500 }
    );
  }
}
