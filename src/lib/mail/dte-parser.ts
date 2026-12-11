export interface ParsedHaciendaDte {
  documento_numero: string;
  codigo_generacion: string;
  tipo_dte: string;
  tipo_dte_label: string;
  fecha_emision: string;
  hora_emision: string;
  sello_recepcion: string;
  ambiente: string;
  proveedor_nombre: string;
  proveedor_nit: string;
  proveedor_nrc: string;
  proveedor_correo: string;
  receptor_nombre: string;
  receptor_nit: string;
  subtotal: number;
  iva: number;
  total: number;
  items_count: number;
  items: Array<{
    numItem: number;
    codigo: string;
    descripcion: string;
    cantidad: number;
    precioUni: number;
    total: number;
  }>;
  payload_json: Record<string, any>;
}

export const DTE_TYPE_LABELS: Record<string, string> = {
  '01': 'Factura Electrónica (DTE-01)',
  '03': 'Comprobante de Crédito Fiscal (DTE-03)',
  '04': 'Nota de Remisión Electrónica (DTE-04)',
  '05': 'Nota de Crédito Electrónica (DTE-05)',
  '06': 'Nota de Débito Electrónica (DTE-06)',
  '07': 'Comprobante de Retención Electrónico (DTE-07)',
  '11': 'Factura de Exportación Electrónica (DTE-11)',
  '14': 'Factura de Sujeto Excluido Electrónica (DTE-14)',
  '15': 'Comprobante de Donación Electrónico (DTE-15)',
};

export function getDteTypeLabel(tipoDte?: string | null): string {
  const clean = String(tipoDte || '').trim().padStart(2, '0');
  return DTE_TYPE_LABELS[clean] || `Documento Tributario Electrónico (DTE-${clean || '01'})`;
}

/**
 * Valida si un objeto JSON corresponde a un DTE real de Hacienda (El Salvador).
 * Descarta JSONs genéricos o adjuntos no fiscales.
 */
export function isValidHaciendaDteJson(raw: any): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const ident = raw.identificacion;
  const emisor = raw.emisor;
  if (!ident || typeof ident !== 'object') return false;
  if (!emisor || typeof emisor !== 'object') return false;

  const hasCoreIdent = Boolean(
    ident.codigoGeneracion || ident.numeroControl || ident.tipoDte
  );
  const hasEmisor = Boolean(emisor.nombre || emisor.nombreComercial || emisor.nit);
  const hasBodyOrSummary =
    Array.isArray(raw.cuerpoDocumento) ||
    (raw.resumen && typeof raw.resumen === 'object');

  return hasCoreIdent && hasEmisor && hasBodyOrSummary;
}

/**
 * Parsea texto JSON de Hacienda (con limpieza de BOM) a un objeto normalizado
 * compatible con la Bandeja DTE (`dte_inbox`) y el ingreso 1-clic de `PurchasesTab`.
 */
export function parseHaciendaDteText(
  rawText: string,
  fallbackFilename = 'DTE.json'
): ParsedHaciendaDte | null {
  try {
    const clean = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!clean.startsWith('{')) return null;
    const json = JSON.parse(clean);
    return parseHaciendaDteObject(json, fallbackFilename);
  } catch {
    return null;
  }
}

export function parseHaciendaDteObject(
  json: Record<string, any>,
  fallbackFilename = 'DTE.json'
): ParsedHaciendaDte | null {
  if (!isValidHaciendaDteJson(json)) return null;

  const ident = json.identificacion || {};
  const emisor = json.emisor || {};
  const receptor = json.receptor || json.sujetoExcluido || {};
  const resumen = json.resumen || {};
  const cuerpo = Array.isArray(json.cuerpoDocumento) ? json.cuerpoDocumento : [];

  const items = cuerpo.map((it: any, idx: number) => {
    const cantidad = Number(it.cantidad) || 0;
    const precioUni = Number(it.precioUni) || 0;
    const lineTotal =
      Number(it.ventaGravada) ||
      Number(it.ventaExenta) ||
      Number(it.ventaNoSuj) ||
      Number(it.compra) ||
      cantidad * precioUni;
    return {
      numItem: Number(it.numItem) || idx + 1,
      codigo: String(it.codigo || `ITEM-${idx + 1}`),
      descripcion: String(it.descripcion || 'Producto / Servicio'),
      cantidad,
      precioUni,
      total: Number(lineTotal.toFixed(2)),
    };
  });

  const total =
    Number(resumen.montoTotalOperacion) ||
    Number(resumen.totalPagar) ||
    Number(resumen.totalCompra) ||
    Number(resumen.subTotalVentas) ||
    items.reduce((acc, it) => acc + it.total, 0);

  let iva = Number(resumen.totalIva) || 0;
  if (!iva && Array.isArray(resumen.tributos)) {
    const ivaTrib = resumen.tributos.find(
      (t: any) => String(t?.codigo) === '20' || String(t?.descripcion || '').toUpperCase().includes('IVA')
    );
    if (ivaTrib) iva = Number(ivaTrib.valor) || 0;
  }

  const subtotal =
    Number(resumen.subTotalVentas) ||
    Number(resumen.subTotal) ||
    Number(resumen.totalGravada) ||
    Math.max(0, total - iva);

  const tipoDte = String(ident.tipoDte || '03').trim().padStart(2, '0');
  const codGen = String(
    ident.codigoGeneracion ||
      ident.numeroControl ||
      `DTE-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`
  ).trim();
  const docNum = String(
    ident.numeroControl || fallbackFilename.replace(/\.json$/i, '') || codGen
  ).trim();

  const selloRecepcion = String(
    json.selloRecepcionMH ||
      json.responseMH?.selloRecibido ||
      json.selloRecibido ||
      json.apendice?.find?.((a: any) => String(a?.campo || '').toLowerCase().includes('sello'))?.valor ||
      ''
  ).trim();

  return {
    documento_numero: docNum,
    codigo_generacion: codGen,
    tipo_dte: tipoDte,
    tipo_dte_label: getDteTypeLabel(tipoDte),
    fecha_emision: String(ident.fecEmi || new Date().toISOString().slice(0, 10)),
    hora_emision: String(ident.horEmi || ''),
    sello_recepcion: selloRecepcion,
    ambiente: String(ident.ambiente || '00'),
    proveedor_nombre: String(emisor.nombre || emisor.nombreComercial || 'Proveedor DTE').trim(),
    proveedor_nit: String(emisor.nit || '').trim(),
    proveedor_nrc: String(emisor.nrc || '').trim(),
    proveedor_correo: String(emisor.correo || '').trim(),
    receptor_nombre: String(receptor.nombre || receptor.nombreComercial || 'Consumidor Final').trim(),
    receptor_nit: String(receptor.nit || receptor.numDocumento || '').trim(),
    subtotal: Number(subtotal.toFixed(2)),
    iva: Number(iva.toFixed(2)),
    total: Number(total.toFixed(2)),
    items_count: items.length,
    items,
    payload_json: json,
  };
}
