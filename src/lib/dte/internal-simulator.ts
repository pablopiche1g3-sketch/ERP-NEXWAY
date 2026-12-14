import crypto from 'node:crypto';
import type { MhTransmissionResult } from './mh-client';
import { validateDteV2Document } from './schemas-v2';

function formatSvDateTimeSlash(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('es-SV', {
    timeZone: 'America/El_Salvador',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

function buildDeterministicSimSello(codGen: string, year: number): string {
  const digest = crypto
    .createHash('sha256')
    .update(`NEXWAY-MH-V2-SIM::${codGen.toUpperCase()}`)
    .digest('hex')
    .toUpperCase();
  return `${year}${digest.slice(0, 36)}`;
}

function buildSimulatedJws(payload: Record<string, any>): string {
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'RS512', typ: 'JWT', sim: true }), 'utf8').toString('base64url');
  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHash('sha512')
    .update(`${headerB64}.${bodyB64}`)
    .digest('base64url');
  return `${headerB64}.${bodyB64}.${sigB64}`;
}

/**
 * Simulador Interno Oficial MH v2.0 (nativo dentro de NexWay ERP).
 * - Cero dependencia de páginas externas inestables.
 * - Ejecuta la misma validación estructural Zod v2.0 de Hacienda.
 * - Preserva de forma estricta e idéntica `codigoGeneracion`, `numeroControl`, `fecEmi` y `horEmi`.
 * - Mantiene el contrato exacto de respuesta del MH para transición plug-and-play a `mh_test` y `mh_prod`.
 */
export function simulateOfficialMhTransmission(params: {
  payloadType: 'dte' | 'invalidation' | 'contingency';
  documentJson: Record<string, any>;
  ambiente?: '00' | '01';
}): MhTransmissionResult {
  const { payloadType, documentJson } = params;
  const ambiente: '00' | '01' = params.ambiente === '01' ? '01' : '00';
  const now = new Date();
  const fhProcesamiento = formatSvDateTimeSlash(now);

  const identificacion = documentJson?.identificacion || {};
  const codGen: string = String(
    identificacion.codigoGeneracion ||
      documentJson?.documento?.codigoGeneracion ||
      crypto.randomUUID()
  )
    .trim()
    .toUpperCase();
  const numControl: string | null = identificacion.numeroControl
    ? String(identificacion.numeroControl).trim().toUpperCase()
    : null;

  // Garantizar que el JSON conserve exactamente el mismo codigoGeneracion en mayúsculas
  if (documentJson?.identificacion) {
    documentJson.identificacion.codigoGeneracion = codGen;
    if (numControl) documentJson.identificacion.numeroControl = numControl;
  }

  if (payloadType === 'dte') {
    const validation = validateDteV2Document(documentJson);
    if (!validation.ok) {
      return {
        ok: false,
        httpStatus: 400,
        estado: 'RECHAZADO',
        selloRecibido: null,
        codigoGeneracion: codGen,
        numeroControl: numControl,
        fhaRecibido: fhProcesamiento,
        codigoMsg: '002',
        descripcionMsg: 'RECHAZADO (Validación DTE v2.0)',
        observaciones: validation.errors,
        signedJws: null,
        dteJson: documentJson,
        modeUsed: 'simulator',
        rawResponse: {
          version: Number(identificacion.version) || 1,
          ambiente,
          estado: 'RECHAZADO',
          codigoGeneracion: codGen,
          selloRecibido: null,
          fhProcesamiento,
          codigoMsg: '002',
          descripcionMsg: 'RECHAZADO',
          observaciones: validation.errors,
          simuladorInterno: true,
        },
      };
    }
  }

  const selloRecibido = buildDeterministicSimSello(codGen, now.getFullYear());
  const signedJws = buildSimulatedJws(documentJson);

  const enrichedJson = {
    ...documentJson,
    selloRecepcionMH: selloRecibido,
    fhProcesamientoMH: fhProcesamiento,
  };

  return {
    ok: true,
    httpStatus: 200,
    estado: 'PROCESADO',
    selloRecibido,
    codigoGeneracion: codGen,
    numeroControl: numControl,
    fhaRecibido: fhProcesamiento,
    codigoMsg: '001',
    descripcionMsg:
      payloadType === 'invalidation'
        ? 'INVALIDACIÓN PROCESADA (Simulador Interno MH v2.0)'
        : payloadType === 'contingency'
        ? 'CONTINGENCIA RECIBIDA (Simulador Interno MH v2.0)'
        : 'RECIBIDO (Simulador Interno MH v2.0)',
    observaciones: [],
    signedJws,
    dteJson: enrichedJson,
    modeUsed: 'simulator',
    rawResponse: {
      version: Number(identificacion.version) || 1,
      ambiente,
      versionApp: 2,
      estado: 'PROCESADO',
      codigoGeneracion: codGen,
      numeroControl: numControl,
      selloRecibido,
      fhProcesamiento,
      clasificaMsg: '10',
      codigoMsg: '001',
      descripcionMsg: 'RECIBIDO',
      observaciones: [],
      simuladorInterno: true,
    },
  };
}
