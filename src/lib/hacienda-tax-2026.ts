import { supabase } from '@/supabase/client';

export const MH_RENT_CLASSIFICATIONS_KEY = 'mh_rent_classifications';
export const DTE_RETURN_EVENTS_KEY = 'dte_return_events_v2';

export interface MhRentClassification {
  tipoOperacion: '1' | '2' | '3' | '4' | '9';
  clasificacion: '1' | '2' | '9';
  sector: '1' | '2' | '3' | '4' | '9';
  tipoCostoGasto: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '9';
}

export const MH_TIPO_OPERACION_RENTA = [
  { code: '1', label: '1 · Gravada' },
  { code: '2', label: '2 · No gravada o exenta' },
  { code: '3', label: '3 · Excluido o no constituye renta' },
  { code: '4', label: '4 · Mixta (Regímenes especiales)' },
  { code: '9', label: '9 · Excepciones' },
] as const;

export const MH_CLASIFICACION_RENTA = [
  { code: '1', label: '1 · Costo' },
  { code: '2', label: '2 · Gasto' },
  { code: '9', label: '9 · Excepción / No aplica' },
] as const;

export const MH_SECTOR_RENTA = [
  { code: '1', label: '1 · Industria' },
  { code: '2', label: '2 · Comercio' },
  { code: '3', label: '3 · Agropecuaria' },
  { code: '4', label: '4 · Servicios, Profesiones, Artes y Oficios' },
  { code: '9', label: '9 · Excepción' },
] as const;

export const MH_TIPO_COSTO_GASTO_RENTA = [
  { code: '1', label: '1 · Gastos de Venta (sin donación)' },
  { code: '2', label: '2 · Gastos de Administración (sin donación)' },
  { code: '3', label: '3 · Gastos Financieros (sin donación)' },
  { code: '4', label: '4 · Costo Artículos (Importaciones / Internaciones)' },
  { code: '5', label: '5 · Costo Artículos (Internos / Locales)' },
  { code: '6', label: '6 · Costos Indirectos de Fabricación (CIF)' },
  { code: '7', label: '7 · Mano de Obra' },
  { code: '9', label: '9 · Excepción' },
] as const;

export const MH_TIPO_INGRESO_VENTA = [
  { code: '1', label: '1 · Profesiones, Artes y Oficios' },
  { code: '2', label: '2 · Actividades de Servicios' },
  { code: '3', label: '3 · Actividades Comerciales' },
  { code: '4', label: '4 · Actividades Industriales' },
  { code: '5', label: '5 · Actividades Agropecuarias' },
  { code: '7', label: '7 · Exportaciones' },
  { code: '9', label: '9 · Otros Ingresos' },
] as const;

/**
 * Infiere automáticamente los 4 códigos obligatorios de clasificación de Renta (MH 2025/2026)
 * según el tipo de compra o gasto, reduciendo digitación al contador.
 */
export function inferDefaultRentClassification(params: {
  sourceType: 'COMPRA_MERCADERIA' | 'CONSUMO_SERVICIO' | 'SUJETO_EXCLUIDO';
  category?: string;
  isImport?: boolean;
}): MhRentClassification {
  const cat = String(params.category || '').toUpperCase();

  if (params.sourceType === 'COMPRA_MERCADERIA') {
    return {
      tipoOperacion: '1',
      clasificacion: '1', // Costo
      sector: '2', // Comercio
      tipoCostoGasto: params.isImport ? '4' : '5', // Importaciones o Interno
    };
  }

  if (params.sourceType === 'SUJETO_EXCLUIDO') {
    return {
      tipoOperacion: '1',
      clasificacion: '2', // Gasto
      sector: '4', // Servicios / Profesiones
      tipoCostoGasto: cat.includes('VENTA') || cat.includes('FLETE') ? '1' : '2',
    };
  }

  // Facturas de Consumo / Servicios Básicos
  if (cat === 'COMBUSTIBLE') {
    return {
      tipoOperacion: '1',
      clasificacion: '2', // Gasto
      sector: '2', // Comercio
      tipoCostoGasto: '1', // Gasto de Venta / Distribución
    };
  }

  return {
    tipoOperacion: '1',
    clasificacion: '2', // Gasto
    sector: '4', // Servicios
    tipoCostoGasto: '2', // Gasto de Administración
  };
}

export async function loadMhRentClassifications(): Promise<Record<string, MhRentClassification>> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', MH_RENT_CLASSIFICATIONS_KEY)
      .maybeSingle();
    if (data?.value && typeof data.value === 'object') {
      return data.value as Record<string, MhRentClassification>;
    }
    return {};
  } catch {
    return {};
  }
}

export async function saveMhRentClassificationOverride(
  docId: string,
  cls: MhRentClassification,
  currentMap?: Record<string, MhRentClassification>
): Promise<Record<string, MhRentClassification>> {
  const base = currentMap ? { ...currentMap } : await loadMhRentClassifications();
  const next = { ...base, [docId]: cls };
  await supabase
    .from('system_config')
    .upsert({ key: MH_RENT_CLASSIFICATIONS_KEY, value: next }, { onConflict: 'key' });
  return next;
}

// =========================================================================
// CATÁLOGO TERRITORIAL EL SALVADOR (DTE v2.0: 14 Deptos, 44 Municipios + Distritos)
// =========================================================================
export interface SvMunicipalityV2 {
  code: string;
  name: string;
  districts: string[];
}

export interface SvDepartmentV2 {
  code: string;
  name: string;
  municipalities: SvMunicipalityV2[];
}

export const SV_TERRITORIAL_V2: SvDepartmentV2[] = [
  {
    code: '06',
    name: 'San Salvador',
    municipalities: [
      { code: '23', name: 'San Salvador Centro', districts: ['San Salvador', 'Mejicanos', 'Ayutuxtepeque', 'Cuscatancingo', 'Ciudad Delgado'] },
      { code: '20', name: 'San Salvador Norte', districts: ['Aguilares', 'El Paisnal', 'Guazapa'] },
      { code: '21', name: 'San Salvador Oeste', districts: ['Apopa', 'Nejapa'] },
      { code: '22', name: 'San Salvador Este', districts: ['Ilopango', 'San Martín', 'Soyapango', 'Tonacatepeque'] },
      { code: '24', name: 'San Salvador Sur', districts: ['Panchimalco', 'Rosario de Mora', 'San Marcos', 'Santiago Texacuangos', 'Santo Tomás'] },
    ],
  },
  {
    code: '05',
    name: 'La Libertad',
    municipalities: [
      { code: '23', name: 'La Libertad Norte', districts: ['Quezaltepeque', 'San Matías', 'San Pablo Tacachico'] },
      { code: '24', name: 'La Libertad Centro', districts: ['San Juan Opico', 'Ciudad Arce'] },
      { code: '25', name: 'La Libertad Oeste', districts: ['Colón', 'Jayaque', 'Sacacoyo', 'Tepecoyo', 'Talnique'] },
      { code: '26', name: 'La Libertad Este', districts: ['Antiguo Cuscatlán', 'Huizúcar', 'Nuevo Cuscatlán', 'San José Villanueva', 'Zaragoza'] },
      { code: '27', name: 'La Libertad Costa', districts: ['Chiltiupán', 'Jicalapa', 'La Libertad', 'Tamanique', 'Teotepeque'] },
      { code: '28', name: 'La Libertad Sur', districts: ['Santa Tecla', 'Comasagua'] },
    ],
  },
  {
    code: '02',
    name: 'Santa Ana',
    municipalities: [
      { code: '15', name: 'Santa Ana Centro', districts: ['Santa Ana'] },
      { code: '14', name: 'Santa Ana Norte', districts: ['Masahuat', 'Metapán', 'Santa Rosa Guachipilín', 'Texistepeque'] },
      { code: '16', name: 'Santa Ana Este', districts: ['Coatepeque', 'El Congo'] },
      { code: '17', name: 'Santa Ana Oeste', districts: ['Candelaria de la Frontera', 'Chalchuapa', 'El Porvenir', 'San Antonio Pajonal', 'San Sebastián Salitrillo', 'Santiago de la Frontera'] },
    ],
  },
  {
    code: '12',
    name: 'San Miguel',
    municipalities: [
      { code: '22', name: 'San Miguel Centro', districts: ['San Miguel', 'Comacarán', 'Uluazapa', 'Moncagua', 'Quelepa', 'Chirilagua'] },
      { code: '21', name: 'San Miguel Norte', districts: ['Ciudad Barrios', 'Sesori', 'Nuevo Edén de San Juan', 'San Gerardo', 'San Luis de la Reina', 'Carolina', 'San Antonio', 'Chapeltique'] },
      { code: '23', name: 'San Miguel Oeste', districts: ['Chinameca', 'El Tránsito', 'Lolotique', 'Nueva Guadalupe', 'San Jorge', 'San Rafael Oriente'] },
    ],
  },
  {
    code: '03',
    name: 'Sonsonate',
    municipalities: [
      { code: '18', name: 'Sonsonate Centro', districts: ['Sonsonate', 'Sonzacate', 'Nahulingo', 'San Antonio del Monte', 'Santo Domingo de Guzmán'] },
      { code: '17', name: 'Sonsonate Norte', districts: ['Juayúa', 'Nahuizalco', 'Salcoatitán', 'Santa Catarina Masahuat'] },
      { code: '19', name: 'Sonsonate Este', districts: ['Izalco', 'Armenia', 'Caluco', 'San Julián', 'Cuisnahuat', 'Santa Isabel Ishuatán'] },
      { code: '20', name: 'Sonsonate Oeste', districts: ['Acajutla'] },
    ],
  },
  {
    code: '01',
    name: 'Ahuachapán',
    municipalities: [
      { code: '14', name: 'Ahuachapán Centro', districts: ['Ahuachapán', 'Apaneca', 'Concepción de Ataco', 'Tacuba'] },
      { code: '13', name: 'Ahuachapán Norte', districts: ['Atiquizaya', 'El Refugio', 'San Lorenzo', 'Turín'] },
      { code: '15', name: 'Ahuachapán Sur', districts: ['Guaymango', 'Jujutla', 'San Francisco Menéndez', 'San Pedro Puxtla'] },
    ],
  },
  {
    code: '08',
    name: 'La Paz',
    municipalities: [
      { code: '23', name: 'La Paz Oeste', districts: ['Cuyultitán', 'Olocuilta', 'San Francisco Chinameca', 'San Juan Talpa', 'San Luis Talpa', 'San Pedro Masahuat', 'Tapalhuaca'] },
      { code: '24', name: 'La Paz Centro', districts: ['El Rosario', 'Jerusalén', 'Mercedes La Ceiba', 'Paraíso de Osorio', 'San Antonio Masahuat', 'San Emigdio', 'San Juan Tepezontes', 'San Luis La Herradura', 'San Miguel Tepezontes', 'San Pedro Nonualco', 'Santa María Ostuma', 'Santiago Nonualco'] },
      { code: '25', name: 'La Paz Este', districts: ['Zacatecoluca', 'San Juan Nonualco', 'San Rafael Obrajuelo'] },
    ],
  },
  {
    code: '11',
    name: 'Usulután',
    municipalities: [
      { code: '25', name: 'Usulután Este', districts: ['Usulután', 'California', 'Concepción Batres', 'Ereguayquín', 'Jucuarán', 'Ozatlán', 'Santa Elena', 'San Dionisio', 'Santa María', 'Tecapán'] },
      { code: '24', name: 'Usulután Norte', districts: ['Alegría', 'Berlín', 'El Triunfo', 'Estanzuelas', 'Jucuapa', 'Mercedes Umaña', 'Nueva Granada', 'San Buenaventura', 'Santiago de María'] },
      { code: '26', name: 'Usulután Oeste', districts: ['Jiquilisco', 'Puerto El Triunfo', 'San Agustín', 'San Francisco Javier'] },
    ],
  },
  {
    code: '07',
    name: 'Cuscatlán',
    municipalities: [
      { code: '18', name: 'Cuscatlán Sur', districts: ['Cojutepeque', 'Candelaria', 'El Carmen', 'El Rosario', 'Monte San Juan', 'San Cristóbal', 'San Rafael Cedros', 'San Ramón', 'Santa Cruz Analquito', 'Santa Cruz Michapa', 'Tenancingo'] },
      { code: '17', name: 'Cuscatlán Norte', districts: ['Suchitoto', 'San José Guayabal', 'Oratorio de Concepción', 'San Bartolomé Perulapía', 'San Pedro Perulapán'] },
    ],
  },
  {
    code: '04',
    name: 'Chalatenango',
    municipalities: [
      { code: '36', name: 'Chalatenango Sur', districts: ['Chalatenango', 'Arcatao', 'Azacualpa', 'Cancasque', 'Comalapa', 'Concepción Quezaltepeque', 'El Carrizal', 'La Laguna', 'Las Vueltas', 'Nombre de Jesús', 'Nueva Trinidad', 'Ojos de Agua', 'Potonico', 'San Antonio de la Cruz', 'San Antonio Los Ranchos', 'San Francisco Lempa', 'San Isidro Labrador', 'San José Las Flores', 'San Luis del Carmen', 'San Miguel de Mercedes'] },
      { code: '34', name: 'Chalatenango Norte', districts: ['La Palma', 'Citalá', 'San Ignacio'] },
      { code: '35', name: 'Chalatenango Centro', districts: ['Nueva Concepción', 'Tejutla', 'La Reina', 'Agua Caliente', 'Dulce Nombre de María', 'El Paraíso', 'San Fernando', 'San Francisco Morazán', 'San Rafael', 'Santa Rita'] },
    ],
  },
  {
    code: '09',
    name: 'Cabañas',
    municipalities: [
      { code: '10', name: 'Cabañas Este', districts: ['Sensuntepeque', 'Victoria', 'Dolores', 'Guacotecti', 'San Isidro'] },
      { code: '11', name: 'Cabañas Oeste', districts: ['Ilobasco', 'Tejutepeque', 'Jutiapa', 'Cinquera'] },
    ],
  },
  {
    code: '10',
    name: 'San Vicente',
    municipalities: [
      { code: '15', name: 'San Vicente Sur', districts: ['San Vicente', 'Guadalupe', 'San Cayetano Istepeque', 'Tecoluca', 'Tepetitán', 'Verapaz'] },
      { code: '14', name: 'San Vicente Norte', districts: ['Apastepeque', 'Santa Clara', 'San Ildefonso', 'San Esteban Catarina', 'San Lorenzo', 'San Sebastián', 'Santo Domingo'] },
    ],
  },
  {
    code: '13',
    name: 'Morazán',
    municipalities: [
      { code: '28', name: 'Morazán Sur', districts: ['San Francisco Gotera', 'Chilanga', 'Delicias de Concepción', 'El Divisadero', 'Gualococti', 'Guatajiagua', 'Jocoro', 'Lolotiquillo', 'Osicala', 'San Carlos', 'San Simón', 'Sensembra', 'Sociedad', 'Yamabal', 'Yoloaiquín'] },
      { code: '27', name: 'Morazán Norte', districts: ['Arambala', 'Cacaopera', 'Corinto', 'El Rosario', 'Joateca', 'Jocoaitique', 'Meanguera', 'Perquín', 'San Fernando', 'San Isidro', 'Torola'] },
    ],
  },
  {
    code: '14',
    name: 'La Unión',
    municipalities: [
      { code: '20', name: 'La Unión Sur', districts: ['La Unión', 'Conchagua', 'El Carmen', 'Intipucá', 'Meanguera del Golfo', 'San Alejo', 'Yayantique', 'Yucuaiquín'] },
      { code: '19', name: 'La Unión Norte', districts: ['Santa Rosa de Lima', 'Anamorós', 'Bolívar', 'Concepción de Oriente', 'El Sauce', 'Lislique', 'Nueva Esparta', 'Pasaquina', 'Polorós', 'San José'] },
    ],
  },
];

// =========================================================================
// VALIDADOR DE PLAZO DE INVALIDACIÓN & EVENTO DE RETORNO (DTE v2.0)
// =========================================================================
export interface DteInvalidationDeadlineCheck {
  allowed: boolean;
  deadlineDate: string; // YYYY-MM-DD
  remainingDays: number;
  ruleLabel: string;
  recommendReturnEvent: boolean;
}

function addBusinessDays(year: number, monthZeroIdx: number, count: number): Date {
  const dt = new Date(year, monthZeroIdx, 1);
  let added = 0;
  while (added < count) {
    const dow = dt.getDay();
    if (dow !== 0 && dow !== 6) {
      added++;
      if (added === count) break;
    }
    dt.setDate(dt.getDate() + 1);
  }
  return dt;
}

/**
 * Valida plazos de invalidación DTE v2.0:
 * - Factura CF (01), Exportación (11), FSE (14): hasta 3 meses desde emisión (y admite Evento de Retorno).
 * - CCF (03), NC (05), ND (06), Retención (07): hasta el 10º día hábil del mes siguiente.
 */
export function checkDteInvalidationDeadline(
  tipoDte: string,
  issueDateIso: string
): DteInvalidationDeadlineCheck {
  const cleanType = String(tipoDte || '01').padStart(2, '0');
  const dt = new Date(issueDateIso || Date.now());
  const validDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const isCcfLike = ['03', '05', '06', '07'].includes(cleanType);
  let deadline: Date;
  let ruleLabel: string;

  if (isCcfLike) {
    const nextMonth = validDt.getMonth() + 1;
    const nextYear = validDt.getFullYear() + (nextMonth > 11 ? 1 : 0);
    deadline = addBusinessDays(nextYear, nextMonth % 12, 10);
    ruleLabel = 'CCF / Notas (DTE v2.0): primeros 10 días hábiles del mes siguiente';
  } else {
    deadline = new Date(validDt.getFullYear(), validDt.getMonth() + 3, validDt.getDate());
    ruleLabel = 'Factura CF / FSE / Exp. (DTE v2.0): hasta 3 meses (o usar Evento de Retorno)';
  }

  const diffMs = deadline.getTime() - today.getTime();
  const remainingDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const deadlineDate = `${deadline.getFullYear()}-${String(deadline.getMonth() + 1).padStart(2, '0')}-${String(
    deadline.getDate()
  ).padStart(2, '0')}`;

  return {
    allowed: remainingDays >= 0,
    deadlineDate,
    remainingDays,
    ruleLabel,
    recommendReturnEvent: !isCcfLike,
  };
}

export interface DteReturnEventRecord {
  id: string;
  eventCode: string; // RET-YYYYMMDD-XXX
  refDoc: string;
  refTipoDte: string;
  customerName: string;
  amount: number;
  reason: string;
  createdAt: string;
  createdBy: string;
}

export async function loadDteReturnEvents(): Promise<DteReturnEventRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', DTE_RETURN_EVENTS_KEY)
      .maybeSingle();
    return Array.isArray(data?.value) ? (data.value as DteReturnEventRecord[]) : [];
  } catch {
    return [];
  }
}

export async function registerDteReturnEvent(input: {
  refDoc: string;
  refTipoDte: string;
  customerName: string;
  amount: number;
  reason: string;
  createdBy: string;
}): Promise<DteReturnEventRecord> {
  const existing = await loadDteReturnEvents();
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const code = `RET-${stamp}-${String(existing.length + 1).padStart(3, '0')}`;
  const rec: DteReturnEventRecord = {
    id: `ret_${Date.now()}`,
    eventCode: code,
    refDoc: input.refDoc,
    refTipoDte: input.refTipoDte,
    customerName: input.customerName,
    amount: Number(Number(input.amount || 0).toFixed(2)),
    reason: input.reason,
    createdAt: new Date().toISOString(),
    createdBy: input.createdBy,
  };
  await supabase
    .from('system_config')
    .upsert({ key: DTE_RETURN_EVENTS_KEY, value: [rec, ...existing].slice(0, 300) }, { onConflict: 'key' });
  return rec;
}

// =========================================================================
// GENERADORES OFICIALES CSV DGII (DELIMITADO POR ';', SIN ENCABEZADOS)
// =========================================================================
function fmtDateDgii(dateInput: string | Date): string {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return '01/01/2026';
  const d = String(dt.getDate()).padStart(2, '0');
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const y = dt.getFullYear();
  return `${d}/${m}/${y}`;
}

function cleanCsvField(val: any): string {
  return String(val ?? '')
    .replace(/;/g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function cleanDocDigits(val: any): string {
  return String(val ?? '').replace(/[^0-9A-Za-z]/g, '').trim();
}

function n2(val: any): string {
  return Number(Number(val || 0).toFixed(2)).toFixed(2);
}

/**
 * Anexo 1 (F-07) · Detalle de Ventas a Contribuyentes (CCF DTE-03)
 * Delimitado por ';' sin encabezados, incluyendo Tipo Operación Renta y Tipo Ingreso Renta.
 */
export function buildDgiiAnexo1VentasCcfCsv(params: {
  salesCcf: any[];
  ivaRate?: number;
  defaultTipoIngreso?: string;
}): string {
  const rate = (params.ivaRate ?? 13) / 100;
  const tipoIngreso = params.defaultTipoIngreso || '3'; // 3 = Actividades Comerciales

  return params.salesCcf
    .map((s) => {
      const total = Number(s.total || 0);
      const net = total / (1 + rate);
      const iva = total - net;
      const numDoc = cleanCsvField(s.codigo_generacion || s.codigoGeneracion || s.numero_control || s.numeroControl || s.correlative || s.id);
      const numControl = cleanCsvField(s.numero_control || s.numeroControl || s.correlative || '');
      const sello = cleanCsvField(s.sello_recibido || s.selloRecibido || '');
      const nrc = cleanDocDigits(s.customer_nrc || s.nrc || '');
      const nit = cleanDocDigits(s.customer_nit || s.nit || '');
      const customerName = cleanCsvField(s.customer_name || s.customer || 'CLIENTE CONTRIBUYENTE').slice(0, 100);

      // Estructura oficial DGII Anexo 1 (20 columnas, delimitado por ';')
      return [
        fmtDateDgii(s.created_at || s.timestamp || s.date), // 1. Fecha emisión
        '4', // 2. Clase documento (4 = DTE)
        '03', // 3. Tipo documento (03 = CCF)
        numControl, // 4. Número resolución / Nº Control
        sello, // 5. Serie / Sello recepción
        numDoc, // 6. Código generación / Nº Doc
        '', // 7. Nº Control Interno
        nrc || nit, // 8. NIT o NRC cliente
        customerName, // 9. Nombre razón social
        '0.00', // 10. Ventas exentas
        '0.00', // 11. Ventas no sujetas
        n2(net), // 12. Ventas gravadas locales
        n2(iva), // 13. Débito Fiscal
        '0.00', // 14. Ventas a cuenta de terceros no domiciliados
        '0.00', // 15. Débito fiscal ventas a cuenta terceros
        n2(total), // 16. Total ventas
        '', // 17. DUI cliente (vacío si NRC/NIT)
        '1', // 18. Tipo de Operación (Renta: 1 = Gravada)
        tipoIngreso, // 19. Tipo de Ingreso (Renta: 3 = Comerciales)
        '1', // 20. Número de Anexo (1)
      ].join(';');
    })
    .join('\r\n');
}

/**
 * Anexo 2 (F-07) · Detalle de Ventas a Consumidor Final (DTE-01)
 * Agrupación / detalle con columnas de operaciones especiales (Zonas Francas tasa 0% y terceros) + Renta.
 */
export function buildDgiiAnexo2VentasCfCsv(params: {
  salesCf: any[];
  defaultTipoIngreso?: string;
}): string {
  const tipoIngreso = params.defaultTipoIngreso || '3';

  return params.salesCf
    .map((s) => {
      const total = Number(s.total || 0);
      const isExport = Boolean(s.is_export || s.tipo_dte === '11');
      const isZonaFranca = Boolean(s.is_zona_franca);
      const numDoc = cleanCsvField(s.codigo_generacion || s.codigoGeneracion || s.correlative || s.id);
      const numControl = cleanCsvField(s.numero_control || s.numeroControl || s.correlative || '');
      const sello = cleanCsvField(s.sello_recibido || s.selloRecibido || '');

      return [
        fmtDateDgii(s.created_at || s.timestamp || s.date), // 1. Fecha emisión
        '4', // 2. Clase documento (4 = DTE)
        isExport ? '11' : '01', // 3. Tipo documento
        numControl, // 4. Número resolución / Control
        sello, // 5. Serie / Sello
        '', // 6. Nº Control Interno Del
        '', // 7. Nº Control Interno Al
        numDoc, // 8. Nº Documento Del (Código generación)
        numDoc, // 9. Nº Documento Al
        '', // 10. Nº Máquina registradora
        '0.00', // 11. Ventas exentas
        '0.00', // 12. Ventas internas exentas no sujetas a proporcionalidad
        '0.00', // 13. Ventas no sujetas
        !isExport && !isZonaFranca ? n2(total) : '0.00', // 14. Ventas gravadas locales
        isExport ? n2(total) : '0.00', // 15. Exportaciones dentro área CA
        '0.00', // 16. Exportaciones fuera área CA
        '0.00', // 17. Exportaciones de servicios
        isZonaFranca ? n2(total) : '0.00', // 18. Ventas a Zonas Francas y DPA (tasa 0%)
        '0.00', // 19. Ventas a cuenta de terceros no domiciliados
        n2(total), // 20. Total ventas
        '1', // 21. Tipo de Operación (Renta: 1 = Gravada)
        tipoIngreso, // 22. Tipo de Ingreso (Renta)
        '2', // 23. Número de Anexo (2)
      ].join(';');
    })
    .join('\r\n');
}

/**
 * Anexo 3 (F-07) · Detalle de Compras a Contribuyentes (Mercadería + Facturas de Consumo CCF)
 * Incluye las 4 columnas obligatorias de clasificación de Renta MH (2025/2026).
 */
export function buildDgiiAnexo3ComprasCsv(params: {
  purchases: any[];
  ivaRate?: number;
  classificationsMap?: Record<string, MhRentClassification>;
}): string {
  const rate = (params.ivaRate ?? 13) / 100;
  const clsMap = params.classificationsMap || {};

  return params.purchases
    .map((p: any) => {
      const total = Number(p.total || 0);
      const net = typeof p.explicitNet === 'number' ? p.explicitNet : total / (1 + rate);
      const iva = typeof p.explicitIva === 'number' ? p.explicitIva : total - net;
      const exempt = Number(p.exemptAmount || 0);
      const isUtility = Boolean(p.isUtilityBill);

      const defaultCls = inferDefaultRentClassification({
        sourceType: isUtility ? 'CONSUMO_SERVICIO' : 'COMPRA_MERCADERIA',
        category: p.utilityCategory || p.category,
      });
      const cls = clsMap[String(p.id)] || p.mhClassification || defaultCls;

      const docNum = cleanCsvField(p.codigo_generacion || p.codigoGeneracion || p.document_number || p.documentNumber || p.id);
      const provDoc = cleanDocDigits(p.supplier_nrc || p.nrc || p.supplier_nit || p.nit || '');
      const provName = cleanCsvField(p.supplier_name || p.supplier || p.provider || 'PROVEEDOR LOCAL').slice(0, 100);
      const isDte = docNum.includes('-') && docNum.length >= 16;

      return [
        fmtDateDgii(p.created_at || p.timestamp || p.date), // 1. Fecha emisión
        isDte ? '4' : '1', // 2. Clase documento (4=DTE, 1=Impreso)
        '03', // 3. Tipo documento (03 = CCF)
        docNum, // 4. Nº Documento / Código Generación
        provDoc, // 5. NIT o NRC proveedor
        provName, // 6. Nombre proveedor
        n2(exempt), // 7. Compras internas exentas
        '0.00', // 8. Internaciones exentas
        '0.00', // 9. Importaciones exentas
        n2(net), // 10. Compras internas gravadas
        '0.00', // 11. Internaciones gravadas bienes
        '0.00', // 12. Importaciones gravadas bienes
        '0.00', // 13. Importaciones gravadas servicios
        n2(iva), // 14. Crédito Fiscal (13%)
        n2(total), // 15. Total compras
        '', // 16. DUI proveedor
        cls.tipoOperacion, // 17. Tipo de Operación (Renta)
        cls.clasificacion, // 18. Clasificación (1=Costo, 2=Gasto)
        cls.sector, // 19. Sector (1..4, 9)
        cls.tipoCostoGasto, // 20. Tipo de Costo / Gasto (1..7, 9)
        '3', // 21. Número de Anexo (3)
      ].join(';');
    })
    .join('\r\n');
}

/**
 * Anexo 5 (F-07) · Compras a Sujetos Excluidos (DTE-14)
 * Incluye las 4 columnas obligatorias de clasificación de Renta MH.
 */
export function buildDgiiAnexo5SujetoExcluidoCsv(params: {
  fseDocs: any[];
  classificationsMap?: Record<string, MhRentClassification>;
}): string {
  const clsMap = params.classificationsMap || {};

  return params.fseDocs
    .map((doc: any) => {
      const total = Number(doc.total || 0);
      const docDigits = cleanDocDigits(doc.entityDoc || doc.payload?.subjectDoc || '');
      const isNit = docDigits.length >= 14;
      const cls =
        clsMap[String(doc.id)] ||
        inferDefaultRentClassification({ sourceType: 'SUJETO_EXCLUIDO' });

      return [
        isNit ? '1' : '2', // 1. Tipo Documento (1=NIT, 2=DUI)
        docDigits, // 2. Nº NIT o DUI del Sujeto Excluido
        cleanCsvField(doc.entityName || 'SUJETO EXCLUIDO').slice(0, 100), // 3. Nombre
        fmtDateDgii(doc.createdAt), // 4. Fecha de emisión
        cleanCsvField(doc.numeroControl || ''), // 5. Nº Serie / Control
        cleanCsvField(doc.codigoGeneracion || doc.id), // 6. Nº Documento / Código generación
        n2(total), // 7. Monto de la operación
        '0.00', // 8. Monto de IVA (0 en FSE)
        cls.tipoOperacion, // 9. Tipo Operación Renta
        cls.clasificacion, // 10. Clasificación Renta
        cls.sector, // 11. Sector Renta
        cls.tipoCostoGasto, // 12. Tipo Costo / Gasto
        '5', // 13. Número de Anexo (5)
      ].join(';');
    })
    .join('\r\n');
}

/**
 * F-14 · Anexo de Retenciones del Impuesto Sobre la Renta (Planilla + 10% Sujetos Excluidos)
 */
export function buildDgiiF14RetencionesCsv(params: {
  fseDocs: any[];
  payrollDetails: Array<{
    employee_name: string;
    employee_email: string;
    nit?: string;
    dui?: string;
    gross: number;
    renta: number;
    isss: number;
    afp: number;
  }>;
  periodYm: string; // YYYY-MM
}): string {
  const rows: string[] = [];
  const [yStr, mStr] = (params.periodYm || '2026-12').split('-');
  const periodCode = `${mStr}${yStr}`; // MMYYYY

  // 1. Retenciones de Planilla (Código ingreso 01 = Servicios de carácter permanente)
  params.payrollDetails
    .filter((d) => Number(d.gross || 0) > 0)
    .forEach((emp) => {
      rows.push(
        [
          '1', // Domiciliado
          '9300', // País El Salvador
          cleanCsvField(emp.employee_name || emp.employee_email).slice(0, 100),
          cleanDocDigits(emp.nit || emp.dui || ''), // NIT/DUI desde ficha laboral
          '01', // Código ingreso: Servicios permanentes (Planilla)
          n2(emp.gross), // Monto devengado
          '0.00', // Bonificaciones/aguinaldo exento
          n2(emp.renta), // Impuesto retenido ISR
          n2(emp.afp), // AFP
          n2(emp.isss), // ISSS
          '1', // Tipo Operación Renta
          '2', // Clasificación (Gasto)
          '2', // Sector (Comercio)
          '7', // Tipo Costo/Gasto (Mano de Obra)
          periodCode,
        ].join(';')
      );
    });

  // 2. Retenciones 10% Sujetos Excluidos (Código ingreso 11 = Servicios sin dependencia laboral)
  params.fseDocs
    .filter((d) => Number(d.retention || 0) > 0)
    .forEach((doc) => {
      rows.push(
        [
          '1', // Domiciliado
          '9300', // El Salvador
          cleanCsvField(doc.entityName || 'SUJETO EXCLUIDO').slice(0, 100),
          cleanDocDigits(doc.entityDoc || ''),
          '11', // Servicios sin dependencia laboral (10%)
          n2(doc.total),
          '0.00',
          n2(doc.retention),
          '0.00',
          '0.00',
          '1', // Gravada
          '2', // Gasto
          '4', // Servicios
          '2', // Gasto Administración
          periodCode,
        ].join(';')
      );
    });

  return rows.join('\r\n');
}

export function downloadDgiiCsvFile(filename: string, content: string): void {
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
