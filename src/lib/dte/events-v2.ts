import { supabase } from '@/supabase/client';
import {
  appendDteTransmission,
  generateUuidV4Upper,
  loadDteTransmissions,
  HACIENDA_TRANSMISSIONS_KEY,
  type DteTransmissionRecord,
} from '@/lib/hacienda-sandbox';

export const DTE_INVALIDATION_EVENTS_KEY = 'dte_invalidation_events';
export const DTE_CONTINGENCY_SESSIONS_KEY = 'dte_contingency_sessions';
export const LOCAL_CONTINGENCY_SESSIONS_KEY = 'nexway_dte_contingency_sessions_v1';
export const CONTINGENCY_CHANGED_EVENT = 'nexway:contingency-changed';

export type MhContingencyCode = 1 | 2 | 3 | 4 | 5;
export type MhInvalidationType = 1 | 2 | 3;

export const MH_CONTINGENCY_TYPES: Array<{ code: MhContingencyCode; label: string; short: string }> = [
  { code: 1, label: '1 · No disponibilidad de sistema del Ministerio de Hacienda', short: 'Caída MH' },
  { code: 2, label: '2 · No disponibilidad de sistema del emisor', short: 'Falla Emisor' },
  { code: 3, label: '3 · Falla en el suministro de servicio de Internet del emisor', short: 'Sin Internet' },
  { code: 4, label: '4 · Falla en el suministro de energía eléctrica del emisor', short: 'Corte Energía' },
  { code: 5, label: '5 · Otro motivo (requiere descripción)', short: 'Otro Motivo' },
];

export const MH_INVALIDATION_TYPES: Array<{ code: MhInvalidationType; label: string; hint: string }> = [
  {
    code: 1,
    label: '1 · Error en la información del DTE a invalidar',
    hint: 'Corrección de datos del receptor, montos o detalle. Se recomienda enlazar el UUID del DTE de reemplazo.',
  },
  {
    code: 2,
    label: '2 · Rescindir de la operación realizada',
    hint: 'Anulación total de la venta (sin documento de reemplazo). Reingresa stock y reversa la partida contable.',
  },
  {
    code: 3,
    label: '3 · Otro motivo justificado',
    hint: 'Motivo extraordinario documentado (puede enlazar UUID de reemplazo si aplica).',
  },
];

export const MH_RESPONSIBLE_DOC_TYPES = [
  { code: '13', label: '13 · DUI' },
  { code: '36', label: '36 · NIT' },
  { code: '02', label: '02 · Carnet de Residente' },
  { code: '03', label: '03 · Pasaporte' },
  { code: '37', label: '37 · Otro' },
] as const;

function getSvNowParts(date = new Date()): { fec: string; hor: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/El_Salvador',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return {
    fec: `${get('year')}-${get('month')}-${get('day')}`,
    hor: `${get('hour')}:${get('minute')}:${get('second')}`,
  };
}

function cleanDigits(val?: string | null): string {
  return String(val || '').replace(/[^0-9]/g, '');
}

// ============================================================================
// 1. EVENTO OFICIAL DE INVALIDACIÓN (ANULACIÓN) MH — VERSION 2 (/fesv/anulardte)
// ============================================================================

export interface BuildInvalidationEventInput {
  ambiente?: '00' | '01';
  company?: any;
  originalDte: {
    tipoDte: string; // '01' | '03' | '05' | '06' | '14' ...
    codigoGeneracion: string;
    selloRecibido?: string | null;
    numeroControl: string;
    fecEmi: string; // YYYY-MM-DD
    montoIva: number;
    codigoGeneracionR?: string | null; // UUID del documento que reemplaza (tipo 1 o 3)
    customerName: string;
    customerDocType?: string | null; // '13' | '36'
    customerDocNum?: string | null;
    customerPhone?: string | null;
    customerEmail?: string | null;
  };
  motivo: {
    tipoAnulacion: MhInvalidationType;
    motivoAnulacion: string;
    nombreResponsable: string;
    tipDocResponsable: string;
    numDocResponsable: string;
    nombreSolicita: string;
    tipDocSolicita: string;
    numDocSolicita: string;
  };
}

export function buildOfficialInvalidationEventJson(input: BuildInvalidationEventInput) {
  const { fec, hor } = getSvNowParts();
  const comp = input.company || {};
  const ambiente = input.ambiente === '01' ? '01' : '00';
  const eventUuid = generateUuidV4Upper();

  const tipoAnulacion = input.motivo.tipoAnulacion;
  const replacementUuid =
    tipoAnulacion === 2
      ? null
      : (input.originalDte.codigoGeneracionR || '').trim().toUpperCase() || null;

  return {
    identificacion: {
      version: 2,
      ambiente,
      codigoGeneracion: eventUuid,
      fecAnula: fec,
      horAnula: hor,
    },
    emisor: {
      nit: cleanDigits(comp.nit) || '06141234560010',
      nombre: (comp.company_name || comp.companyName || 'ERP NEXWAY S.A. DE C.V.').trim(),
      tipoEstablecimiento: comp.tipoEstablecimiento || '01',
      nomEstablecimiento: (comp.commercial_name || comp.commercialName || comp.company_name || 'CASA MATRIZ').trim(),
      codEstableMH: comp.codEstableMH || 'M001',
      codEstable: comp.codEstableMH || 'M001',
      codPuntoVentaMH: comp.codPuntoVentaMH || 'P001',
      codPuntoVenta: comp.codPuntoVentaMH || 'P001',
      telefono: cleanDigits(comp.phone) || '22000000',
      correo: (comp.email || 'facturacion@nexway.sv').trim(),
    },
    documento: {
      tipoDte: String(input.originalDte.tipoDte || '01').padStart(2, '0'),
      codigoGeneracion: String(input.originalDte.codigoGeneracion || generateUuidV4Upper()).toUpperCase(),
      selloRecibido: input.originalDte.selloRecibido || null,
      numeroControl: String(input.originalDte.numeroControl || '').toUpperCase(),
      fecEmi: String(input.originalDte.fecEmi || fec).slice(0, 10),
      montoIva: Number(Number(input.originalDte.montoIva || 0).toFixed(2)),
      codigoGeneracionR: replacementUuid,
      tipoDocumento: input.originalDte.customerDocType || '13',
      numDocumento: cleanDigits(input.originalDte.customerDocNum) || '000000000',
      nombre: (input.originalDte.customerName || 'Consumidor Final').trim(),
      telefono: cleanDigits(input.originalDte.customerPhone) || null,
      correo: (input.originalDte.customerEmail || 'cliente@correo.sv').trim(),
    },
    motivo: {
      tipoAnulacion,
      motivoAnulacion: input.motivo.motivoAnulacion.trim().slice(0, 250),
      nombreResponsable: input.motivo.nombreResponsable.trim() || 'Administrador',
      tipDocResponsable: input.motivo.tipDocResponsable || '13',
      numDocResponsable: cleanDigits(input.motivo.numDocResponsable) || '000000000',
      nombreSolicita: input.motivo.nombreSolicita.trim() || input.originalDte.customerName || 'Cliente',
      tipDocSolicita: input.motivo.tipDocSolicita || '13',
      numDocSolicita: cleanDigits(input.motivo.numDocSolicita) || '000000000',
    },
  };
}

export interface DteInvalidationEventRecord {
  id: string;
  eventCodigoGeneracion: string;
  originalCorrelative: string;
  originalCodigoGeneracion: string;
  originalTipoDte: string;
  replacementCodigoGeneracion?: string | null;
  tipoAnulacion: MhInvalidationType;
  motivoAnulacion: string;
  customerName: string;
  total: number;
  montoIva: number;
  estado: 'PROCESADO' | 'RECHAZADO' | 'ERROR';
  selloRecibido: string | null;
  fhaRecibido: string | null;
  descripcionMsg: string | null;
  modeUsed: string;
  accountingReversed: boolean;
  stockRestored: boolean;
  authorizedBy: string;
  createdBy: string;
  createdAt: string;
  eventJson: any;
}

export async function loadDteInvalidationEvents(): Promise<DteInvalidationEventRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', DTE_INVALIDATION_EVENTS_KEY)
      .maybeSingle();
    return Array.isArray(data?.value) ? (data.value as DteInvalidationEventRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveDteInvalidationEvent(rec: DteInvalidationEventRecord): Promise<void> {
  const existing = await loadDteInvalidationEvents();
  const next = [rec, ...existing.filter((r) => r.id !== rec.id)].slice(0, 250);
  await supabase
    .from('system_config')
    .upsert({ key: DTE_INVALIDATION_EVENTS_KEY, value: next }, { onConflict: 'key' });
}

export async function transmitInvalidationEventToMh(params: {
  eventJson: ReturnType<typeof buildOfficialInvalidationEventJson>;
  originalCorrelative: string;
  total: number;
  accountingReversed: boolean;
  stockRestored: boolean;
  authorizedBy: string;
  createdBy: string;
}): Promise<{ ok: boolean; record: DteInvalidationEventRecord; message: string }> {
  let estado: 'PROCESADO' | 'RECHAZADO' | 'ERROR' = 'ERROR';
  let selloRecibido: string | null = null;
  let fhaRecibido: string | null = null;
  let descripcionMsg: string | null = null;
  let modeUsed = 'simulator';

  try {
    const res = await fetch('/api/hacienda/transmit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        payloadType: 'invalidation',
        dteJson: params.eventJson,
        ambiente: params.eventJson.identificacion.ambiente,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data) {
      estado = data.estado === 'PROCESADO' ? 'PROCESADO' : data.estado === 'RECHAZADO' ? 'RECHAZADO' : 'ERROR';
      selloRecibido = data.selloRecibido || null;
      fhaRecibido = data.fhaRecibido || null;
      descripcionMsg = data.descripcionMsg || null;
      modeUsed = data.modeUsed || 'simulator';
    } else {
      descripcionMsg = data?.error || `Error HTTP ${res.status} al transmitir invalidación`;
    }
  } catch (err: any) {
    descripcionMsg = err?.message || 'Error de conexión al transmitir invalidación a MH';
  }

  const record: DteInvalidationEventRecord = {
    id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    eventCodigoGeneracion: params.eventJson.identificacion.codigoGeneracion,
    originalCorrelative: params.originalCorrelative,
    originalCodigoGeneracion: params.eventJson.documento.codigoGeneracion,
    originalTipoDte: params.eventJson.documento.tipoDte,
    replacementCodigoGeneracion: params.eventJson.documento.codigoGeneracionR,
    tipoAnulacion: params.eventJson.motivo.tipoAnulacion,
    motivoAnulacion: params.eventJson.motivo.motivoAnulacion,
    customerName: params.eventJson.documento.nombre,
    total: Number(Number(params.total || 0).toFixed(2)),
    montoIva: Number(Number(params.eventJson.documento.montoIva || 0).toFixed(2)),
    estado,
    selloRecibido,
    fhaRecibido,
    descripcionMsg,
    modeUsed,
    accountingReversed: params.accountingReversed,
    stockRestored: params.stockRestored,
    authorizedBy: params.authorizedBy,
    createdBy: params.createdBy,
    createdAt: new Date().toISOString(),
    eventJson: params.eventJson,
  };

  try {
    await saveDteInvalidationEvent(record);
    // Actualizar transmisión DTE original si existe en bitácora
    const txs = await loadDteTransmissions();
    const origCod = params.eventJson.documento.codigoGeneracion.toUpperCase();
    const updatedTxs = txs.map((tx: DteTransmissionRecord) => {
      if (
        tx.codigoGeneracion?.toUpperCase() === origCod ||
        tx.correlative === params.originalCorrelative
      ) {
        return {
          ...tx,
          observaciones: [
            ...(tx.observaciones || []),
            `INVALIDADO MH (${selloRecibido || 'SIN SELLO'}) · ${params.eventJson.motivo.motivoAnulacion}`,
          ],
        };
      }
      return tx;
    });
    await supabase
      .from('system_config')
      .upsert({ key: HACIENDA_TRANSMISSIONS_KEY, value: updatedTxs }, { onConflict: 'key' });
  } catch (e) {
    console.warn('No se pudo persistir historial de invalidación:', e);
  }

  return {
    ok: estado === 'PROCESADO',
    record,
    message:
      estado === 'PROCESADO'
        ? `Invalidación procesada por MH (${modeUsed}) · Sello: ${selloRecibido || 'OK'}`
        : descripcionMsg || 'La invalidación quedó registrada con observación de transmisión.',
  };
}

// ============================================================================
// 2. EVENTO DE CONTINGENCIA MH (VERSION 3 · /fesv/contingencia) Y RELOJES 24H/72H
// ============================================================================

export interface ContingencyDteItem {
  id: string;
  correlative: string;
  tipoDoc: string; // '01' | '03'
  codigoGeneracion: string;
  numeroControl: string;
  customerName: string;
  customerEmail?: string;
  total: number;
  createdAt: string;
  dteJson: any;
  status: 'PENDIENTE_EVENTO' | 'PENDIENTE_TRANSMISION' | 'TRANSMITIDO' | 'ERROR';
  selloRecibido?: string | null;
  errorMsg?: string | null;
}

export interface DteContingencySession {
  id: string;
  status: 'ACTIVA' | 'EVENTO_ENVIADO' | 'COMPLETADA';
  tipoContingencia: MhContingencyCode;
  motivoContingencia: string;
  fInicio: string; // YYYY-MM-DD
  hInicio: string; // HH:mm:ss
  fFin?: string | null;
  hFin?: string | null;
  openedAtIso: string;
  closedAtIso?: string | null;
  nombreResponsable: string;
  tipoDocResponsable: string;
  numeroDocResponsable: string;
  eventCodigoGeneracion?: string | null;
  eventSelloRecibido?: string | null;
  eventTransmittedAtIso?: string | null;
  eventJson?: any;
  dtes: ContingencyDteItem[];
}

export interface ContingencyDeadlineStatus {
  durationHours: number;
  exceedsThreeDays: boolean;
  event24hDeadlineIso: string | null;
  event24hRemainingHours: number | null;
  event24hExpired: boolean;
  dtes72hDeadlineIso: string | null;
  dtes72hRemainingHours: number | null;
  dtes72hExpired: boolean;
}

export function evaluateContingencyDeadlines(session: DteContingencySession): ContingencyDeadlineStatus {
  const nowMs = Date.now();
  const startMs = new Date(session.openedAtIso || Date.now()).getTime();
  const endMs = session.closedAtIso ? new Date(session.closedAtIso).getTime() : nowMs;
  const durationHours = Math.max(0, (endMs - startMs) / (1000 * 60 * 60));
  const exceedsThreeDays = durationHours >= 72;

  let event24hDeadlineIso: string | null = null;
  let event24hRemainingHours: number | null = null;
  let event24hExpired = false;

  if (session.closedAtIso && !session.eventSelloRecibido) {
    const deadlineMs = new Date(session.closedAtIso).getTime() + 24 * 3600 * 1000;
    event24hDeadlineIso = new Date(deadlineMs).toISOString();
    event24hRemainingHours = Number(((deadlineMs - nowMs) / (1000 * 60 * 60)).toFixed(1));
    event24hExpired = event24hRemainingHours < 0;
  }

  let dtes72hDeadlineIso: string | null = null;
  let dtes72hRemainingHours: number | null = null;
  let dtes72hExpired = false;

  if (session.eventTransmittedAtIso && session.status !== 'COMPLETADA') {
    const deadlineMs = new Date(session.eventTransmittedAtIso).getTime() + 72 * 3600 * 1000;
    dtes72hDeadlineIso = new Date(deadlineMs).toISOString();
    dtes72hRemainingHours = Number(((deadlineMs - nowMs) / (1000 * 60 * 60)).toFixed(1));
    dtes72hExpired = dtes72hRemainingHours < 0;
  }

  return {
    durationHours: Number(durationHours.toFixed(1)),
    exceedsThreeDays,
    event24hDeadlineIso,
    event24hRemainingHours,
    event24hExpired,
    dtes72hDeadlineIso,
    dtes72hRemainingHours,
    dtes72hExpired,
  };
}

export function readLocalContingencySessions(): DteContingencySession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_CONTINGENCY_SESSIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as DteContingencySession[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalContingencySessions(sessions: DteContingencySession[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_CONTINGENCY_SESSIONS_KEY, JSON.stringify(sessions.slice(0, 60)));
    window.dispatchEvent(new Event(CONTINGENCY_CHANGED_EVENT));
  } catch {
    // ignore quota
  }
}

export async function loadContingencySessions(): Promise<DteContingencySession[]> {
  const local = readLocalContingencySessions();
  try {
    const { data, error } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', DTE_CONTINGENCY_SESSIONS_KEY)
      .maybeSingle();
    if (!error && Array.isArray(data?.value)) {
      const remote = data.value as DteContingencySession[];
      // Combinar por ID priorizando el registro con más DTEs o estado más avanzado
      const map = new Map<string, DteContingencySession>();
      remote.forEach((s) => map.set(s.id, s));
      local.forEach((s) => {
        const prev = map.get(s.id);
        if (!prev || s.dtes.length >= prev.dtes.length) {
          map.set(s.id, s);
        }
      });
      const merged = Array.from(map.values()).sort((a, b) =>
        String(b.openedAtIso || '').localeCompare(String(a.openedAtIso || ''))
      );
      writeLocalContingencySessions(merged);
      return merged;
    }
  } catch {
    // offline -> usar local
  }
  return local;
}

export async function saveContingencySessions(sessions: DteContingencySession[]): Promise<void> {
  const trimmed = sessions.slice(0, 60);
  writeLocalContingencySessions(trimmed);
  try {
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      await supabase
        .from('system_config')
        .upsert({ key: DTE_CONTINGENCY_SESSIONS_KEY, value: trimmed }, { onConflict: 'key' });
    }
  } catch {
    // offline: ya quedó seguro en localStorage
  }
}

export function getActiveContingencySessionLocal(): DteContingencySession | null {
  const sessions = readLocalContingencySessions();
  return sessions.find((s) => s.status === 'ACTIVA') || null;
}

export async function openContingencySession(input: {
  tipoContingencia: MhContingencyCode;
  motivoContingencia: string;
  nombreResponsable: string;
  tipoDocResponsable?: string;
  numeroDocResponsable?: string;
}): Promise<DteContingencySession> {
  const existing = await loadContingencySessions();
  const alreadyActive = existing.find((s) => s.status === 'ACTIVA');
  if (alreadyActive) return alreadyActive;

  const { fec, hor } = getSvNowParts();
  const typeLabel =
    MH_CONTINGENCY_TYPES.find((t) => t.code === input.tipoContingencia)?.label ||
    'Contingencia operativa';

  const session: DteContingencySession = {
    id: `cont_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    status: 'ACTIVA',
    tipoContingencia: input.tipoContingencia,
    motivoContingencia: (input.motivoContingencia || typeLabel).trim().slice(0, 500),
    fInicio: fec,
    hInicio: hor,
    fFin: null,
    hFin: null,
    openedAtIso: new Date().toISOString(),
    closedAtIso: null,
    nombreResponsable: input.nombreResponsable.trim() || 'Encargado de Turno',
    tipoDocResponsable: input.tipoDocResponsable || '13',
    numeroDocResponsable: cleanDigits(input.numeroDocResponsable) || '000000000',
    dtes: [],
  };

  await saveContingencySessions([session, ...existing]);
  return session;
}

export async function closeContingencySessionLocal(sessionId: string): Promise<DteContingencySession | null> {
  const sessions = await loadContingencySessions();
  const { fec, hor } = getSvNowParts();
  let updatedTarget: DteContingencySession | null = null;
  const next = sessions.map((s) => {
    if (s.id !== sessionId) return s;
    updatedTarget = {
      ...s,
      fFin: s.fFin || fec,
      hFin: s.hFin || hor,
      closedAtIso: s.closedAtIso || new Date().toISOString(),
    };
    return updatedTarget;
  });
  await saveContingencySessions(next);
  return updatedTarget;
}

export function addDteToActiveContingencySession(item: ContingencyDteItem): DteContingencySession {
  const sessions = readLocalContingencySessions();
  let active = sessions.find((s) => s.status === 'ACTIVA');

  if (!active) {
    const { fec, hor } = getSvNowParts();
    active = {
      id: `cont_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      status: 'ACTIVA',
      tipoContingencia: 3, // Sin internet por defecto
      motivoContingencia: 'Falla en el suministro de servicio de Internet del emisor',
      fInicio: fec,
      hInicio: hor,
      fFin: null,
      hFin: null,
      openedAtIso: new Date().toISOString(),
      closedAtIso: null,
      nombreResponsable: 'Operador POS',
      tipoDocResponsable: '13',
      numeroDocResponsable: '000000000',
      dtes: [],
    };
    sessions.unshift(active);
  }

  const nextSessions = sessions.map((s) => {
    if (s.id !== active!.id) return s;
    const dedup = s.dtes.filter((d) => d.codigoGeneracion !== item.codigoGeneracion);
    return { ...s, dtes: [item, ...dedup] };
  });

  writeLocalContingencySessions(nextSessions);
  return nextSessions.find((s) => s.id === active!.id)!;
}

export function buildOfficialContingencyEventJson(params: {
  session: DteContingencySession;
  company?: any;
  ambiente?: '00' | '01';
}) {
  const { session } = params;
  const comp = params.company || {};
  const { fec, hor } = getSvNowParts();
  const eventUuid = generateUuidV4Upper();

  return {
    identificacion: {
      version: 3,
      ambiente: params.ambiente === '01' ? '01' : '00',
      codigoGeneracion: eventUuid,
      fTransmision: fec,
      hTransmision: hor,
    },
    emisor: {
      nit: cleanDigits(comp.nit) || '06141234560010',
      nombre: (comp.company_name || comp.companyName || 'ERP NEXWAY S.A. DE C.V.').trim(),
      nombreResponsable: session.nombreResponsable || 'Administrador',
      tipoDocResponsable: session.tipoDocResponsable || '13',
      numeroDocResponsable: cleanDigits(session.numeroDocResponsable) || '000000000',
      tipoEstablecimiento: comp.tipoEstablecimiento || '01',
      codEstableMH: comp.codEstableMH || 'M001',
      codPuntoVenta: comp.codPuntoVentaMH || 'P001',
      telefono: cleanDigits(comp.phone) || '22000000',
      correo: (comp.email || 'facturacion@nexway.sv').trim(),
    },
    detalleDTE: session.dtes.map((d, idx) => ({
      noItem: idx + 1,
      codigoGeneracion: d.codigoGeneracion.toUpperCase(),
      tipoDoc: String(d.tipoDoc || '01').padStart(2, '0'),
    })),
    motivo: {
      fInicio: session.fInicio,
      fFin: session.fFin || fec,
      hInicio: session.hInicio,
      hFin: session.hFin || hor,
      tipoContingencia: session.tipoContingencia,
      motivoContingencia:
        session.tipoContingencia === 5
          ? session.motivoContingencia.slice(0, 500)
          : session.motivoContingencia?.slice(0, 500) || null,
    },
  };
}

/**
 * PASO 1 DEL REGLAMENTO MH (< 24h tras restablecer conexión):
 * Cierra la ventana de contingencia y transmite el Evento de Contingencia a /fesv/contingencia.
 */
export async function transmitContingencyEventForSession(params: {
  sessionId: string;
  company?: any;
  ambiente?: '00' | '01';
}): Promise<{ ok: boolean; selloRecibido: string | null; message: string; session?: DteContingencySession }> {
  const sessions = await loadContingencySessions();
  const target = sessions.find((s) => s.id === params.sessionId);
  if (!target) return { ok: false, selloRecibido: null, message: 'Sesión de contingencia no encontrada.' };
  if (target.dtes.length === 0) {
    return {
      ok: false,
      selloRecibido: null,
      message: 'Esta sesión no tiene DTEs emitidos en contingencia; puedes cerrarla sin transmitir evento.',
    };
  }

  const { fec, hor } = getSvNowParts();
  const closedSession: DteContingencySession = {
    ...target,
    fFin: target.fFin || fec,
    hFin: target.hFin || hor,
    closedAtIso: target.closedAtIso || new Date().toISOString(),
  };

  const eventJson = buildOfficialContingencyEventJson({
    session: closedSession,
    company: params.company,
    ambiente: params.ambiente,
  });

  const res = await fetch('/api/hacienda/transmit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      payloadType: 'contingency',
      dteJson: eventJson,
      ambiente: eventJson.identificacion.ambiente,
    }),
  });

  const data = await res.json().catch(() => null);
  const ok = Boolean(res.ok && data?.estado === 'PROCESADO');
  const selloRecibido: string | null = data?.selloRecibido || null;

  if (!ok) {
    return {
      ok: false,
      selloRecibido: null,
      message: data?.descripcionMsg || data?.error || 'Hacienda rechazó o no respondió al Evento de Contingencia.',
    };
  }

  const updatedSession: DteContingencySession = {
    ...closedSession,
    status: 'EVENTO_ENVIADO',
    eventCodigoGeneracion: eventJson.identificacion.codigoGeneracion,
    eventSelloRecibido: selloRecibido,
    eventTransmittedAtIso: new Date().toISOString(),
    eventJson,
    dtes: closedSession.dtes.map((d) =>
      d.status === 'PENDIENTE_EVENTO' ? { ...d, status: 'PENDIENTE_TRANSMISION' } : d
    ),
  };

  const next = sessions.map((s) => (s.id === updatedSession.id ? updatedSession : s));
  await saveContingencySessions(next);

  return {
    ok: true,
    selloRecibido,
    message: `Evento de Contingencia sellado por MH (${selloRecibido || 'OK'}). Ahora tienes 72 horas para transmitir los ${updatedSession.dtes.length} DTE(s).`,
    session: updatedSession,
  };
}

/**
 * PASO 2 DEL REGLAMENTO MH (< 72h tras sello del Evento de Contingencia):
 * Transmite cada DTE diferido (tipoModelo=2, tipoOperacion=2) a /fesv/recepciondte y registra su Sello MH.
 */
export async function transmitDeferredDtesForSession(params: {
  sessionId: string;
}): Promise<{ transmitted: number; failed: number; errors: string[]; session?: DteContingencySession }> {
  const sessions = await loadContingencySessions();
  const target = sessions.find((s) => s.id === params.sessionId);
  if (!target) return { transmitted: 0, failed: 0, errors: ['Sesión no encontrada'] };

  let transmitted = 0;
  let failed = 0;
  const errors: string[] = [];

  const updatedDtes: ContingencyDteItem[] = [];

  for (const item of target.dtes) {
    if (item.status === 'TRANSMITIDO') {
      updatedDtes.push(item);
      continue;
    }

    try {
      const res = await fetch('/api/hacienda/transmit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payloadType: 'dte',
          dteJson: item.dteJson,
          ambiente: item.dteJson?.identificacion?.ambiente || '00',
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.estado === 'PROCESADO') {
        transmitted++;
        const sello = data.selloRecibido || null;
        updatedDtes.push({
          ...item,
          status: 'TRANSMITIDO',
          selloRecibido: sello,
          errorMsg: null,
        });

        // Registrar en bitácora DTE oficial
        await appendDteTransmission({
          id: `dte_cont_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          correlative: item.correlative,
          tipoDte: item.tipoDoc === '03' ? '03' : '01',
          docTypeLabel: item.tipoDoc === '03' ? 'CCF (Contingencia)' : 'Factura CF (Contingencia)',
          numeroControl: item.numeroControl,
          codigoGeneracion: item.codigoGeneracion,
          estado: 'PROCESADO',
          selloRecibido: sello,
          fhaRecibido: data.fhaRecibido || new Date().toISOString(),
          codigoMsg: data.codigoMsg || '001',
          descripcionMsg: data.descripcionMsg || 'RECIBIDO EN CONTINGENCIA',
          observaciones: [`Sesión Contingencia ${target.eventSelloRecibido || target.id}`],
          customerName: item.customerName,
          total: item.total,
          ambiente: item.dteJson?.identificacion?.ambiente === '01' ? '01' : '00',
          signedJws: data.signedJws || null,
          dteJson: data.dteJson || item.dteJson,
          createdAt: new Date().toISOString(),
        }).catch(() => {});
      } else {
        failed++;
        const msg = data?.descripcionMsg || data?.error || `HTTP ${res.status}`;
        errors.push(`${item.correlative}: ${msg}`);
        updatedDtes.push({ ...item, status: 'ERROR', errorMsg: msg });
      }
    } catch (err: any) {
      failed++;
      const msg = err?.message || 'Error de red';
      errors.push(`${item.correlative}: ${msg}`);
      updatedDtes.push({ ...item, status: 'ERROR', errorMsg: msg });
    }
  }

  const allDone = updatedDtes.every((d) => d.status === 'TRANSMITIDO');
  const updatedSession: DteContingencySession = {
    ...target,
    status: allDone ? 'COMPLETADA' : target.status,
    dtes: updatedDtes,
  };

  const next = sessions.map((s) => (s.id === updatedSession.id ? updatedSession : s));
  await saveContingencySessions(next);

  return { transmitted, failed, errors, session: updatedSession };
}
