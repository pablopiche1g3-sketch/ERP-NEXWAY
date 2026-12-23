// Catálogos Oficiales del Ministerio de Hacienda de El Salvador (Facturación Electrónica DTE)

export interface HaciendaCatalogItem {
  codigo: string;
  descripcion: string;
}

// CAT-012: Departamentos de El Salvador
export const CAT_012_DEPARTAMENTOS: HaciendaCatalogItem[] = [
  { codigo: '01', descripcion: 'Ahuachapán' },
  { codigo: '02', descripcion: 'Santa Ana' },
  { codigo: '03', descripcion: 'Sonsonate' },
  { codigo: '04', descripcion: 'Chalatenango' },
  { codigo: '05', descripcion: 'La Libertad' },
  { codigo: '06', descripcion: 'San Salvador' },
  { codigo: '07', descripcion: 'Cuscatlán' },
  { codigo: '08', descripcion: 'La Paz' },
  { codigo: '09', descripcion: 'Cabañas' },
  { codigo: '10', descripcion: 'San Vicente' },
  { codigo: '11', descripcion: 'Usulután' },
  { codigo: '12', descripcion: 'San Miguel' },
  { codigo: '13', descripcion: 'Morazán' },
  { codigo: '14', descripcion: 'La Unión' }
];

// CAT-013: Municipios de El Salvador (agrupados por código de departamento CAT-012)
export const CAT_013_MUNICIPIOS: Record<string, HaciendaCatalogItem[]> = {
  '01': [
    { codigo: '13', descripcion: 'Ahuachapán Norte' },
    { codigo: '14', descripcion: 'Ahuachapán Centro' },
    { codigo: '15', descripcion: 'Ahuachapán Sur' }
  ],
  '02': [
    { codigo: '14', descripcion: 'Santa Ana Norte' },
    { codigo: '15', descripcion: 'Santa Ana Centro' },
    { codigo: '16', descripcion: 'Santa Ana Este' },
    { codigo: '17', descripcion: 'Santa Ana Oeste' }
  ],
  '03': [
    { codigo: '17', descripcion: 'Sonsonate Norte' },
    { codigo: '18', descripcion: 'Sonsonate Centro' },
    { codigo: '19', descripcion: 'Sonsonate Este' },
    { codigo: '20', descripcion: 'Sonsonate Oeste' }
  ],
  '04': [
    { codigo: '34', descripcion: 'Chalatenango Norte' },
    { codigo: '35', descripcion: 'Chalatenango Centro' },
    { codigo: '36', descripcion: 'Chalatenango Sur' }
  ],
  '05': [
    { codigo: '23', descripcion: 'La Libertad Norte' },
    { codigo: '24', descripcion: 'La Libertad Centro' },
    { codigo: '25', descripcion: 'La Libertad Oeste' },
    { codigo: '26', descripcion: 'La Libertad Este (Antiguo Cuscatlán / Nuevo Cuscatlán)' },
    { codigo: '27', descripcion: 'La Libertad Costa' },
    { codigo: '28', descripcion: 'La Libertad Sur (Santa Tecla)' }
  ],
  '06': [
    { codigo: '20', descripcion: 'San Salvador Norte' },
    { codigo: '21', descripcion: 'San Salvador Oeste (Apopa / Nejapa)' },
    { codigo: '22', descripcion: 'San Salvador Este (Soyapango / Ilopango / San Martín)' },
    { codigo: '23', descripcion: 'San Salvador Centro (San Salvador / Mejicanos / Cuscatancingo / Ayutuxtepeque)' },
    { codigo: '24', descripcion: 'San Salvador Sur (San Marcos / Panchimalco)' }
  ],
  '07': [
    { codigo: '17', descripcion: 'Cuscatlán Norte' },
    { codigo: '18', descripcion: 'Cuscatlán Sur (Cojutepeque)' }
  ],
  '08': [
    { codigo: '23', descripcion: 'La Paz Oeste' },
    { codigo: '24', descripcion: 'La Paz Centro' },
    { codigo: '25', descripcion: 'La Paz Este (Zacatecoluca)' }
  ],
  '09': [
    { codigo: '10', descripcion: 'Cabañas Este (Sensuntepeque)' },
    { codigo: '11', descripcion: 'Cabañas Oeste (Ilobasco)' }
  ],
  '10': [
    { codigo: '14', descripcion: 'San Vicente Norte' },
    { codigo: '15', descripcion: 'San Vicente Sur' }
  ],
  '11': [
    { codigo: '24', descripcion: 'Usulután Norte' },
    { codigo: '25', descripcion: 'Usulután Este' },
    { codigo: '26', descripcion: 'Usulután Oeste' }
  ],
  '12': [
    { codigo: '21', descripcion: 'San Miguel Norte' },
    { codigo: '22', descripcion: 'San Miguel Centro' },
    { codigo: '23', descripcion: 'San Miguel Oeste' }
  ],
  '13': [
    { codigo: '27', descripcion: 'Morazán Norte' },
    { codigo: '28', descripcion: 'Morazán Sur (San Francisco Gotera)' }
  ],
  '14': [
    { codigo: '19', descripcion: 'La Unión Norte' },
    { codigo: '20', descripcion: 'La Unión Sur' }
  ]
};

// CAT-009: Tipo de Establecimiento del Emisor (Ministerio de Hacienda)
export const CAT_009_TIPO_ESTABLECIMIENTO: HaciendaCatalogItem[] = [
  { codigo: '01', descripcion: 'Sucursal / Agencia' },
  { codigo: '02', descripcion: 'Casa Matriz' },
  { codigo: '04', descripcion: 'Bodega' },
  { codigo: '07', descripcion: 'Predio y/o patio' },
  { codigo: '20', descripcion: 'Otro' },
];

// Distritos oficiales de El Salvador agrupados por "${deptCode}-${muniCode}" (Ley Especial de Reestructuración Municipal)
export const DISTRITOS_POR_MUNICIPIO: Record<string, string[]> = {
  '01-13': ['Atiquizaya', 'El Refugio', 'San Lorenzo', 'Turín'],
  '01-14': ['Ahuachapán', 'Apaneca', 'Concepción de Ataco', 'Tacuba'],
  '01-15': ['Guaymango', 'Jujutla', 'San Francisco Menéndez', 'San Pedro Puxtla'],
  '02-14': ['Masahuat', 'Metapán', 'Santa Rosa Guachipilín', 'Texistepeque'],
  '02-15': ['Santa Ana'],
  '02-16': ['Coatepeque', 'El Congo'],
  '02-17': ['Candelaria de la Frontera', 'Chalchuapa', 'El Porvenir', 'San Antonio Pajonal', 'San Sebastián Salitrillo', 'Santiago de la Frontera'],
  '03-17': ['Juayúa', 'Nahuizalco', 'Salcoatitán', 'Santa Catarina Masahuat'],
  '03-18': ['Nahulingo', 'San Antonio del Monte', 'Santo Domingo de Guzmán', 'Sonzacate', 'Sonsonate'],
  '03-19': ['Armenia', 'Caluco', 'Cuisnahuat', 'Izalco', 'San Julián', 'Santa Isabel Ishuatán'],
  '03-20': ['Acajutla'],
  '04-34': ['Citalá', 'La Palma', 'San Ignacio'],
  '04-35': ['Agua Caliente', 'Dulce Nombre de María', 'El Paraíso', 'La Reina', 'Nueva Concepción', 'San Fernando', 'San Francisco Morazán', 'San Rafael', 'Santa Rita', 'Tejutla'],
  '04-36': ['Arcatao', 'Azacualpa', 'Cancasque', 'Chalatenango', 'Comalapa', 'Concepción Quezaltepeque', 'El Carrizal', 'La Laguna', 'Las Flores', 'Las Vueltas', 'Nombre de Jesús', 'Nueva Trinidad', 'Ojos de Agua', 'Potonico', 'San Antonio de la Cruz', 'San Antonio Los Ranchos', 'San Francisco Lempa', 'San Isidro Labrador', 'San Luis del Carmen', 'San Miguel de Mercedes'],
  '05-23': ['Quezaltepeque', 'San Matías', 'San Pablo Tacachico'],
  '05-24': ['Ciudad Arce', 'San Juan Opico'],
  '05-25': ['Colón', 'Jayaque', 'Sacacoyo', 'Talnique', 'Tepecoyo'],
  '05-26': ['Antiguo Cuscatlán', 'Huizúcar', 'Nuevo Cuscatlán', 'San José Villanueva', 'Zaragoza'],
  '05-27': ['Chiltiupán', 'Jicalapa', 'La Libertad', 'Tamanique', 'Teotepeque'],
  '05-28': ['Comasagua', 'Santa Tecla'],
  '06-20': ['Aguilares', 'El Paisnal', 'Guazapa'],
  '06-21': ['Apopa', 'Nejapa'],
  '06-22': ['Ilopango', 'San Martín', 'Soyapango', 'Tonacatepeque'],
  '06-23': ['Ayutuxtepeque', 'Ciudad Delgado', 'Cuscatancingo', 'Mejicanos', 'San Salvador'],
  '06-24': ['Panchimalco', 'Rosario de Mora', 'San Marcos', 'Santiago Texacuangos', 'Santo Tomás'],
  '07-17': ['Oratorio de Concepción', 'San Bartolomé Perulapía', 'San José Guayabal', 'San Pedro Perulapán', 'Suchitoto'],
  '07-18': ['Candelaria', 'Cojutepeque', 'El Carmen', 'El Rosario', 'Monte San Juan', 'San Cristóbal', 'San Rafael Cedros', 'San Ramón', 'Santa Cruz Analquito', 'Santa Cruz Michapa', 'Tenancingo'],
  '08-23': ['Cuyultitán', 'Olocuilta', 'San Juan Talpa', 'San Luis Talpa', 'San Pedro Masahuat', 'Tapalhuaca', 'San Francisco Chinameca'],
  '08-24': ['El Rosario', 'Jerusalén', 'Mercedes La Ceiba', 'Paraíso de Osorio', 'San Antonio Masahuat', 'San Emigdio', 'San Juan Tepezontes', 'San Luis La Herradura', 'San Miguel Tepezontes', 'San Pedro Nonualco', 'Santa María Ostuma', 'Santiago Nonualco'],
  '08-25': ['San Juan Nonualco', 'San Rafael Obrajuelo', 'Zacatecoluca'],
  '09-10': ['Dolores', 'Guacotecti', 'San Isidro', 'Sensuntepeque', 'Victoria'],
  '09-11': ['Cinquera', 'Ilobasco', 'Jutiapa', 'Tejutepeque'],
  '10-14': ['Apastepeque', 'San Esteban Catarina', 'San Ildefonso', 'San Lorenzo', 'San Sebastián', 'Santa Clara', 'Santo Domingo'],
  '10-15': ['Guadalupe', 'San Cayetano Istepeque', 'San Vicente', 'Tecoluca', 'Tepetitán', 'Verapaz'],
  '11-24': ['Alegría', 'Berlín', 'El Triunfo', 'Estanzuelas', 'Jucuapa', 'Mercedes Umaña', 'Nueva Granada', 'San Buenaventura', 'Santiago de María'],
  '11-25': ['California', 'Concepción Batres', 'Ereguayquín', 'Jucuarán', 'Ozatlán', 'San Dionisio', 'Santa Elena', 'Santa María', 'Tecapán', 'Usulután'],
  '11-26': ['Jiquilisco', 'Puerto El Triunfo', 'San Agustín', 'San Francisco Javier'],
  '12-21': ['Carolina', 'Chapeltique', 'Ciudad Barrios', 'Nuevo Edén de San Juan', 'San Antonio del Mosco', 'San Gerardo', 'San Luis de la Reina', 'Sesori'],
  '12-22': ['Chirilagua', 'Comacarán', 'Moncagua', 'Quelepa', 'San Miguel', 'Uluazapa'],
  '12-23': ['Chinameca', 'El Tránsito', 'Lolotique', 'Nueva Guadalupe', 'San Jorge', 'San Rafael Oriente'],
  '13-27': ['Arambala', 'Cacaopera', 'Corinto', 'El Rosario', 'Joateca', 'Jocoaitique', 'Meanguera', 'Perquín', 'San Fernando', 'San Isidro', 'Torola'],
  '13-28': ['Chilanga', 'Delicias de Concepción', 'El Divisadero', 'Gualococti', 'Guatajiagua', 'Jocoro', 'Lolotiquillo', 'Osicala', 'San Carlos', 'San Francisco Gotera', 'San Simón', 'Sensembra', 'Sociedad', 'Yamabal', 'Yoloaiquín'],
  '14-19': ['Anamorós', 'Bolívar', 'Concepción de Oriente', 'El Sauce', 'Lislique', 'Nueva Esparta', 'Pasaquina', 'Polorós', 'San José La Fuente', 'Santa Rosa de Lima'],
  '14-20': ['Conchagua', 'El Carmen', 'Intipucá', 'La Unión', 'Meanguera del Golfo', 'San Alejo', 'Yayantique', 'Yucuaiquín'],
};

export function findDistrictList(deptCode?: string, muniCode?: string): string[] {
  if (!deptCode || !muniCode) return [];
  const key = `${String(deptCode).padStart(2, '0')}-${String(muniCode).padStart(2, '0')}`;
  return DISTRITOS_POR_MUNICIPIO[key] || [];
}

// CAT-022: Tipo de Documento de Identificación del Receptor
export const CAT_022_TIPO_DOCUMENTO: HaciendaCatalogItem[] = [
  { codigo: '36', descripcion: 'NIT' },
  { codigo: '13', descripcion: 'DUI' },
  { codigo: '37', descripcion: 'Otro' },
  { codigo: '03', descripcion: 'Pasaporte' },
  { codigo: '02', descripcion: 'Carnet de Residente' }
];

// CAT-019: Actividades Económicas Oficiales Completas (Ministerio de Hacienda de El Salvador v1.2 — 774 giros)
export { CAT_019_ACTIVIDADES } from './hacienda-cat019-data';

export function findDepartmentCode(deptNameOrCode?: string): string {
  if (!deptNameOrCode) return '06';
  const clean = deptNameOrCode.trim().toLowerCase();
  const byCode = CAT_012_DEPARTAMENTOS.find((d) => d.codigo === clean);
  if (byCode) return byCode.codigo;
  const byName = CAT_012_DEPARTAMENTOS.find((d) => d.descripcion.toLowerCase() === clean);
  return byName ? byName.codigo : '06';
}

export function findMunicipalityList(deptCode: string): HaciendaCatalogItem[] {
  return CAT_013_MUNICIPIOS[deptCode] || CAT_013_MUNICIPIOS['06'];
}

const EMAIL_REGEX_MH = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function cleanDigitsOnly(val?: string | null): string {
  return String(val ?? '').replace(/\D/g, '');
}

export function validateContribuyenteMH(customer: {
  category?: string;
  nit?: string;
  nrc?: string;
  giro?: string;
  cod_actividad?: string;
  email?: string;
  address?: string;
  department?: string;
  department_code?: string;
  municipality?: string;
  municipality_code?: string;
}): { isCcf: boolean; isReady: boolean; missing: string[]; formatErrors: string[] } {
  const isCcf = customer.category === 'Crédito Fiscal' || Boolean(customer.nrc);
  if (!isCcf) return { isCcf: false, isReady: true, missing: [], formatErrors: [] };

  const missing: string[] = [];
  const formatErrors: string[] = [];

  const nitRaw = String(customer.nit || '').trim();
  const nitDigits = cleanDigitsOnly(nitRaw);
  if (!nitRaw) {
    missing.push('NIT');
  } else if (nitDigits.length !== 14 && nitDigits.length !== 9) {
    formatErrors.push(`NIT inválido (${nitDigits.length} dígitos; MH exige 14 o 9 si es DUI homologado)`);
  }

  const nrcRaw = String(customer.nrc || '').trim();
  const nrcDigits = cleanDigitsOnly(nrcRaw);
  if (!nrcRaw) {
    missing.push('NRC');
  } else if (nrcDigits.length < 1 || nrcDigits.length > 8) {
    formatErrors.push('NRC inválido (debe tener entre 1 y 8 dígitos sin letras)');
  }

  if (!customer.giro?.trim() && !customer.cod_actividad?.trim()) {
    missing.push('Giro (CAT-019)');
  }
  if (!customer.department?.trim() && !customer.department_code?.trim()) {
    missing.push('Departamento');
  }
  if (!customer.municipality?.trim() && !customer.municipality_code?.trim()) {
    missing.push('Municipio');
  }
  if (!customer.address?.trim()) {
    missing.push('Dirección');
  }

  const emailRaw = String(customer.email || '').trim();
  if (!emailRaw) {
    missing.push('Correo DTE');
  } else if (!EMAIL_REGEX_MH.test(emailRaw)) {
    formatErrors.push('Correo DTE con formato inválido');
  }

  return {
    isCcf: true,
    isReady: missing.length === 0 && formatErrors.length === 0,
    missing,
    formatErrors,
  };
}

export interface ParsedDteCustomerData {
  sourceBlock: 'receptor' | 'emisor';
  name: string;
  commercial_name: string;
  nit: string;
  nrc: string;
  cod_actividad: string;
  giro: string;
  department_code: string;
  department: string;
  municipality_code: string;
  municipality: string;
  address: string;
  phone: string;
  email: string;
  category: 'Crédito Fiscal' | 'Consumidor Final';
}

/**
 * Extrae datos fiscales exactos de un cliente desde cualquier archivo DTE `.json` de El Salvador
 * (toma `receptor` por defecto, o `emisor` si se solicita o si `receptor` no trae NIT/NRC).
 */
export function parseCustomerFromDteJson(
  rawJson: any,
  preferBlock: 'auto' | 'receptor' | 'emisor' = 'auto'
): ParsedDteCustomerData | null {
  if (!rawJson || typeof rawJson !== 'object') return null;

  const receptor = rawJson.receptor && typeof rawJson.receptor === 'object' ? rawJson.receptor : null;
  const emisor = rawJson.emisor && typeof rawJson.emisor === 'object' ? rawJson.emisor : null;

  let chosen: any = null;
  let sourceBlock: 'receptor' | 'emisor' = 'receptor';

  if (preferBlock === 'emisor' && emisor) {
    chosen = emisor;
    sourceBlock = 'emisor';
  } else if (preferBlock === 'receptor' && receptor) {
    chosen = receptor;
    sourceBlock = 'receptor';
  } else {
    const recHasTaxId = Boolean(receptor?.nit || receptor?.nrc || receptor?.numDocumento);
    if (receptor && (recHasTaxId || !emisor)) {
      chosen = receptor;
      sourceBlock = 'receptor';
    } else if (emisor) {
      chosen = emisor;
      sourceBlock = 'emisor';
    }
  }

  if (!chosen) return null;

  const rawNit = chosen.nit || (chosen.tipoDocumento === '36' || chosen.tipoDocumento === '13' ? chosen.numDocumento : '') || '';
  const nit = cleanDigitsOnly(rawNit);
  const nrc = cleanDigitsOnly(chosen.nrc || '');
  const dir = chosen.direccion && typeof chosen.direccion === 'object' ? chosen.direccion : {};
  const deptCode = String(dir.departamento || '').trim().padStart(2, '0');
  const validDept = CAT_012_DEPARTAMENTOS.find((d) => d.codigo === deptCode) || CAT_012_DEPARTAMENTOS.find((d) => d.codigo === '06')!;
  const munis = findMunicipalityList(validDept.codigo);
  const rawMuniCode = String(dir.municipio || '').trim().padStart(2, '0');
  const validMuni = munis.find((m) => m.codigo === rawMuniCode) || munis[0];

  const name = String(chosen.nombre || chosen.nombreComercial || '').trim();
  if (!name) return null;

  return {
    sourceBlock,
    name,
    commercial_name: String(chosen.nombreComercial || '').trim(),
    nit,
    nrc,
    cod_actividad: String(chosen.codActividad || '').trim(),
    giro: String(chosen.descActividad || '').trim(),
    department_code: validDept.codigo,
    department: validDept.descripcion,
    municipality_code: validMuni?.codigo || rawMuniCode || '23',
    municipality: validMuni?.descripcion || '',
    address: String(dir.complemento || '').trim(),
    phone: String(chosen.telefono || '').trim(),
    email: String(chosen.correo || '').trim(),
    category: nrc ? 'Crédito Fiscal' : 'Consumidor Final',
  };
}

/**
 * Retención 1% IVA El Salvador:
 * Aplica cuando el cliente es Gran Contribuyente, se emite CCF (03) y el subtotal gravado >= $100.00.
 */
export function calculateIvaRetention1Percent(
  subtotalGravado: number,
  isGranContribuyente?: boolean,
  docType?: string
): number {
  if (!isGranContribuyente || docType !== 'CCF') return 0;
  if (subtotalGravado < 100) return 0;
  return Number((subtotalGravado * 0.01).toFixed(2));
}

export interface CompanyProfileMHCheck {
  isReady: boolean;
  missing: string[];
  formatErrors: string[];
}

export function validateCompanyProfileMH(profile: {
  razonSocial?: string;
  nombreComercial?: string;
  nit?: string;
  nrc?: string;
  codActividad?: string;
  actividadEconomica?: string;
  tipoEstablecimiento?: string;
  departmentCode?: string;
  municipalityCode?: string;
  distrito?: string;
  address?: string;
  telefono?: string;
  correo?: string;
  codEstableMH?: string;
  codPuntoVentaMH?: string;
}): CompanyProfileMHCheck {
  const missing: string[] = [];
  const formatErrors: string[] = [];

  if (!String(profile.razonSocial || '').trim()) missing.push('Razón Social');
  if (!String(profile.nombreComercial || '').trim()) missing.push('Nombre Comercial');

  const nitDigits = cleanDigitsOnly(profile.nit);
  if (!nitDigits) {
    missing.push('NIT');
  } else if (nitDigits.length !== 14 && nitDigits.length !== 9) {
    formatErrors.push(`NIT debe tener 14 dígitos (o 9 si es DUI homologado); actual: ${nitDigits.length}`);
  }

  const nrcDigits = cleanDigitsOnly(profile.nrc);
  if (!nrcDigits) {
    missing.push('NRC');
  } else if (nrcDigits.length < 1 || nrcDigits.length > 8) {
    formatErrors.push('NRC debe tener entre 1 y 8 dígitos sin letras');
  }

  if (!String(profile.codActividad || '').trim() || !String(profile.actividadEconomica || '').trim()) {
    missing.push('Giro / Actividad Económica (CAT-019)');
  }
  if (!String(profile.tipoEstablecimiento || '').trim()) {
    missing.push('Tipo de Establecimiento (CAT-009)');
  }
  if (!String(profile.departmentCode || '').trim()) missing.push('Departamento (CAT-012)');
  if (!String(profile.municipalityCode || '').trim()) missing.push('Municipio (CAT-013)');
  if (!String(profile.distrito || '').trim()) missing.push('Distrito');
  if (!String(profile.address || '').trim()) missing.push('Dirección Fiscal');

  const phoneDigits = cleanDigitsOnly(profile.telefono);
  if (!phoneDigits) {
    missing.push('Teléfono');
  } else if (phoneDigits.length < 8) {
    formatErrors.push('Teléfono debe tener al menos 8 dígitos');
  }

  const email = String(profile.correo || '').trim();
  if (!email) {
    missing.push('Correo Fiscal DTE');
  } else if (!EMAIL_REGEX_MH.test(email)) {
    formatErrors.push('Correo Fiscal DTE no tiene formato válido');
  }

  if (!String(profile.codEstableMH || '').trim()) missing.push('Código Establecimiento MH');
  if (!String(profile.codPuntoVentaMH || '').trim()) missing.push('Código Punto de Venta MH');

  return {
    isReady: missing.length === 0 && formatErrors.length === 0,
    missing,
    formatErrors,
  };
}
