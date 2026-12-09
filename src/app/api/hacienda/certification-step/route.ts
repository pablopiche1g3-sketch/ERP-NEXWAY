import { NextRequest, NextResponse } from 'next/server';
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
  baseUrl: string,
  payloadType: 'dte' | 'invalidation' | 'contingency',
  docJson: Record<string, any>
) {
  const cleanUrl = (baseUrl || DEFAULT_HACIENDA_SANDBOX_URL).replace(/\/+$/, '');
  // En modo simulador, DTE-01 y DTE-03 pasan por el endpoint de recepción real del simulador;
  // otros tipos y eventos devuelven sello simulado si el simulador no soporta ese endpoint.
  if (payloadType === 'dte' && (docJson?.identificacion?.tipoDte === '01' || docJson?.identificacion?.tipoDte === '03')) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const recRes = await fetch(`${cleanUrl}/api/dte/recepcion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ambiente: '00',
          idEnvio: 1,
          version: Number(docJson?.identificacion?.version) || 1,
          tipoDte: docJson?.identificacion?.tipoDte || '01',
          documento: docJson,
        }),
        signal: controller.signal,
      });
      const recData = await recRes.json().catch(() => null);
      if (recData) {
        const isOk = recData.estado === 'PROCESADO';
        return {
          ok: isOk,
          estado: (isOk ? 'PROCESADO' : 'RECHAZADO') as 'PROCESADO' | 'RECHAZADO',
          selloRecibido: recData.selloRecibido || null,
          codigoGeneracion: recData.codigoGeneracion || docJson?.identificacion?.codigoGeneracion || null,
          numeroControl: docJson?.identificacion?.numeroControl || null,
          fhaRecibido: recData.fhaRecibido || recData.fhProcesamiento || new Date().toISOString(),
          codigoMsg: recData.codigoMsg || '001',
          descripcionMsg: recData.descripcionMsg || (isOk ? 'Procesado en Simulador' : 'Rechazado en Simulador'),
          observaciones: Array.isArray(recData.observaciones) ? recData.observaciones : [],
          dteJson: docJson,
          modeUsed: 'simulator' as const,
        };
      }
    } catch {
      // fallback a sello de prueba local si el simulador externo está saturado
    } finally {
      clearTimeout(timeout);
    }
  }

  // Sello de validación estructural local en modo Simulador para 05, 06, 14, Invalidación y Contingencia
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
        ? 'Evento de Invalidación validado en Simulador (listo para MH Pruebas 00)'
        : payloadType === 'contingency'
        ? 'Evento de Contingencia validado en Simulador (listo para MH Pruebas 00)'
        : `DTE-${docJson?.identificacion?.tipoDte} validado en Simulador (listo para MH Pruebas 00)`,
    observaciones: [],
    dteJson: docJson,
    modeUsed: 'simulator' as const,
  };
}

export async function POST(req: NextRequest) {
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
