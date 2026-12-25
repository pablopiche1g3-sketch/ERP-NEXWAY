export type VisualDocArea =
  | 'billing'
  | 'quotations'
  | 'purchases'
  | 'quedan'
  | 'credit_notes'
  | 'excluded_subject'
  | 'remission_note'
  | 'retention_receipt'
  | 'export_invoice'
  | 'payroll_slip';

export type VisualPaperSize = 'letter' | 'a4' | '80mm' | '58mm';

export type VisualBlockType =
  | 'logo'
  | 'title_banner'
  | 'company_info'
  | 'doc_meta'
  | 'items_table'
  | 'notes'
  | 'totals'
  | 'qr'
  | 'signature'
  | 'text'
  | 'divider';

export type VisibilityRule = 'always' | 'credit_only' | 'ccf_only';

export interface VisualBlock {
  id: string;
  type: VisualBlockType;
  label: string;
  x: number; // mm
  y: number; // mm
  w: number; // mm
  h: number; // mm
  visible?: boolean;
  visibilityRule?: VisibilityRule;
  content?: string;
  subContent?: string;
  imageUrl?: string;
  align?: 'left' | 'center' | 'right';
  color?: string;
  bgColor?: string;
  fontSize?: number; // px
  fontFamily?: 'Inter' | 'Montserrat' | 'Roboto' | 'Courier New';
  bold?: boolean;
  locked?: boolean;
}

export interface VisualTemplateConfig {
  enabled: boolean;
  name: string;
  paperSize: VisualPaperSize;
  accentColor: string;
  anchorTotalsBelowTable?: boolean;
  designVersion?: 'v2' | 'v3';
  borderRadius?: 'sharp' | 'soft' | 'modern';
  tableDensity?: 'compact' | 'standard' | 'spacious';
  headerStyle?: 'banner' | 'minimal' | 'fiscal';
  watermarkText?: '' | 'ORIGINAL' | 'COPIA' | 'CREDITO';
  blocks: VisualBlock[];
}

export interface VisualRenderData {
  docTitle: string;
  docNumber: string;
  dateStr: string;
  customerName: string;
  customerNit?: string;
  customerNrc?: string;
  customerAddress?: string;
  paymentMethod?: string;
  isCredit?: boolean;
  isCcf?: boolean;
  creditDueDate?: string;
  creditAuthLabel?: string;
  observations?: string;
  items: Array<{
    qty: number;
    description: string;
    sku?: string;
    unitPrice: number;
    total: number;
  }>;
  subtotal: number;
  iva: number;
  retention?: number;
  total: number;
  qrData?: string;
  selloMh?: string;
  codGeneracion?: string;
}

export interface VisualBrandingInput {
  companyName: string;
  razonSocial?: string;
  slogan?: string;
  nit?: string;
  nrc?: string;
  address?: string;
  phone?: string;
  email?: string;
  logoUrl?: string;
  accentColor?: string;
  termsConditions?: string;
}

export const PAPER_DIMENSIONS_MM: Record<VisualPaperSize, { width: number; height: number; label: string }> = {
  letter: { width: 215.9, height: 279.4, label: 'Carta (216 × 279 mm)' },
  a4: { width: 210, height: 297, label: 'A4 (210 × 297 mm)' },
  '80mm': { width: 80, height: 210, label: 'Ticket 80 mm' },
  '58mm': { width: 58, height: 200, label: 'Ticket 58 mm' },
};

export const AREA_LABELS: Record<VisualDocArea, string> = {
  billing: 'Factura / DTE',
  quotations: 'Cotización',
  purchases: 'Orden de Compra',
  quedan: 'Quedan / Recibo',
  credit_notes: 'Nota de Crédito / Débito',
  excluded_subject: 'Sujeto Excluido (DTE-14)',
  remission_note: 'Nota de Remisión (DTE-04)',
  retention_receipt: 'Comprobante Retención 1% (DTE-07)',
  export_invoice: 'Factura de Exportación (DTE-11)',
  payroll_slip: 'Boleta de Pago (Nómina)',
};

function esc(val: any): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getDefaultVisualTemplate(
  area: VisualDocArea,
  branding?: Partial<VisualBrandingInput>
): VisualTemplateConfig {
  const accent =
    branding?.accentColor ||
    (area === 'credit_notes'
      ? '#be123c'
      : area === 'excluded_subject'
      ? '#b45309'
      : area === 'remission_note'
      ? '#4338ca'
      : area === 'retention_receipt'
      ? '#0f766e'
      : area === 'export_invoice'
      ? '#0369a1'
      : area === 'payroll_slip'
      ? '#065f46'
      : area === 'quotations'
      ? '#1e3a8a'
      : area === 'purchases'
      ? '#0f766e'
      : '#172554');
  const docTitle =
    area === 'billing'
      ? 'FACTURA'
      : area === 'quotations'
      ? 'COTIZACIÓN'
      : area === 'purchases'
      ? 'ORDEN DE COMPRA'
      : area === 'credit_notes'
      ? 'NOTA DE CRÉDITO / DÉBITO'
      : area === 'excluded_subject'
      ? 'FACTURA SUJETO EXCLUIDO'
      : area === 'remission_note'
      ? 'NOTA DE REMISIÓN'
      : area === 'retention_receipt'
      ? 'COMPROBANTE RETENCIÓN 1%'
      : area === 'export_invoice'
      ? 'FACTURA DE EXPORTACIÓN'
      : area === 'payroll_slip'
      ? 'BOLETA DE PAGO NÓMINA'
      : 'QUEDAN';

  const isFiscalDteArea = [
    'billing',
    'credit_notes',
    'excluded_subject',
    'remission_note',
    'retention_receipt',
    'export_invoice',
  ].includes(area);

  if (isFiscalDteArea) {
    const dteCodeTag =
      area === 'billing'
        ? 'DTE-01'
        : area === 'credit_notes'
        ? 'DTE-05'
        : area === 'excluded_subject'
        ? 'DTE-14'
        : area === 'remission_note'
        ? 'DTE-04'
        : area === 'retention_receipt'
        ? 'DTE-07'
        : 'DTE-11';
    return {
      enabled: false,
      name: `${AREA_LABELS[area]} — NexWay Oficial Ver. 2`,
      paperSize: 'letter',
      accentColor: accent || '#1e3a8a',
      anchorTotalsBelowTable: true,
      blocks: [
        {
          id: 'blk_logo',
          type: 'logo',
          label: 'Logo y Empresa (Izq.)',
          x: 10,
          y: 8,
          w: 50,
          h: 32,
          visible: true,
          visibilityRule: 'always',
          content: '{{empresa}}',
          subContent: '{{razon_social}}',
          imageUrl: branding?.logoUrl || '',
          align: 'center',
          color: accent,
          fontSize: 10,
          fontFamily: 'Montserrat',
          bold: true,
        },
        {
          id: 'blk_banner',
          type: 'title_banner',
          label: 'Título DTE Centrado',
          x: 62,
          y: 8,
          w: 92,
          h: 18,
          visible: true,
          visibilityRule: 'always',
          content: 'DOCUMENTO TRIBUTARIO ELECTRÓNICO Ver. 2',
          subContent: `${docTitle} (${dteCodeTag})`,
          align: 'center',
          color: '#ffffff',
          bgColor: accent,
          fontSize: 12,
          fontFamily: 'Montserrat',
          bold: true,
        },
        {
          id: 'blk_fiscal_center',
          type: 'text',
          label: 'Modelo, Fecha y Local (Centro)',
          x: 62,
          y: 28,
          w: 92,
          h: 18,
          visible: true,
          visibilityRule: 'always',
          content:
            'Modelo: Facturación previo · Transmisión: Normal\nFecha y hora: {{fecha}}\nMoneda: USD · Local: M001 / P001',
          align: 'center',
          color: '#0f172a',
          bgColor: 'transparent',
          fontSize: 8.5,
          fontFamily: 'Inter',
        },
        {
          id: 'blk_qr',
          type: 'qr',
          label: 'Código QR (Superior Der.)',
          x: 170,
          y: 8,
          w: 34,
          h: 30,
          visible: true,
          visibilityRule: 'always',
          content: '{{sello_mh}}',
          color: '#0f172a',
          fontSize: 7,
          fontFamily: 'Inter',
        },
        {
          id: 'blk_fiscal_right',
          type: 'text',
          label: 'Códigos DTE (Bajo QR)',
          x: 134,
          y: 39,
          w: 72,
          h: 22,
          visible: true,
          visibilityRule: 'always',
          content:
            'Código de generación:\n{{codigo_generacion}}\nNúmero de control: {{numero_control}}\nSello de recepción: {{sello_mh}}',
          align: 'right',
          color: '#0f172a',
          bgColor: 'transparent',
          fontSize: 7.5,
          fontFamily: 'Courier New',
        },
        {
          id: 'blk_company',
          type: 'company_info',
          label: 'Tarjeta EMISOR',
          x: 10,
          y: 64,
          w: 96,
          h: 38,
          visible: true,
          visibilityRule: 'always',
          content:
            'EMISOR\nRazón social: {{razon_social}}\nNIT / NRC: {{nit}} · {{nrc}}\nDirección: {{direccion}}\nTel.: {{telefono}} · Correo: {{correo}}',
          align: 'left',
          color: '#0f172a',
          bgColor: '#f8fafc',
          fontSize: 8.5,
          fontFamily: 'Inter',
        },
        {
          id: 'blk_meta',
          type: 'doc_meta',
          label: 'Tarjeta RECEPTOR',
          x: 110,
          y: 64,
          w: 96,
          h: 38,
          visible: true,
          visibilityRule: 'always',
          content:
            'RECEPTOR\nRazón social: {{cliente}}\nNIT / NRC: {{cliente_nit}} · {{cliente_nrc}}\nDirección: {{cliente_direccion}}\nForma de pago: {{forma_pago}}',
          align: 'left',
          color: '#0f172a',
          bgColor: '#f8fafc',
          fontSize: 8.5,
          fontFamily: 'Inter',
        },
        {
          id: 'blk_table',
          type: 'items_table',
          label: 'Tabla Oficial de Ítems DTE',
          x: 10,
          y: 106,
          w: 196,
          h: 72,
          visible: true,
          visibilityRule: 'always',
          color: '#0f172a',
          bgColor: accent,
          fontSize: 9,
          fontFamily: 'Inter',
        },
        {
          id: 'blk_notes',
          type: 'notes',
          label: 'Observaciones',
          x: 10,
          y: 182,
          w: 110,
          h: 18,
          visible: true,
          visibilityRule: 'always',
          content: 'Observaciones:\n{{observaciones}}',
          align: 'left',
          color: '#334155',
          bgColor: '#f8fafc',
          fontSize: 8.5,
          fontFamily: 'Inter',
        },
        {
          id: 'blk_condicion',
          type: 'text',
          label: 'Condición y Entrega',
          x: 10,
          y: 203,
          w: 110,
          h: 18,
          visible: true,
          visibilityRule: 'always',
          content: 'CONDICIÓN Y ENTREGA\nCondición / Forma de pago: {{forma_pago}}',
          align: 'left',
          color: '#0f172a',
          bgColor: '#f8fafc',
          fontSize: 8.5,
          fontFamily: 'Inter',
        },
        {
          id: 'blk_extension',
          type: 'signature',
          label: 'Extensión (Entrega / Recibe)',
          x: 10,
          y: 224,
          w: 110,
          h: 18,
          visible: true,
          visibilityRule: 'always',
          content: 'EXTENSIÓN · Nombre entrega / DUI · Nombre recibe / DUI',
          align: 'left',
          color: '#1e293b',
          bgColor: '#f8fafc',
          fontSize: 8,
          fontFamily: 'Inter',
        },
        {
          id: 'blk_totals',
          type: 'totals',
          label: 'RESUMEN (USD) y Total a Pagar',
          x: 124,
          y: 182,
          w: 82,
          h: 60,
          visible: true,
          visibilityRule: 'always',
          color: '#0f172a',
          bgColor: accent,
          fontSize: 10,
          fontFamily: 'Inter',
          bold: true,
        },
        {
          id: 'blk_footer_line',
          type: 'divider',
          label: 'Línea Pie Corporativo',
          x: 10,
          y: 247,
          w: 196,
          h: 4,
          visible: true,
          visibilityRule: 'always',
          color: accent,
        },
        {
          id: 'blk_footer_letters',
          type: 'text',
          label: 'Valor en Letras y Pie DTE',
          x: 10,
          y: 253,
          w: 196,
          h: 16,
          visible: true,
          visibilityRule: 'always',
          content: 'ERP-NEXWAY · Documento Tributario Electrónico · Página 1 de 1',
          align: 'center',
          color: '#334155',
          bgColor: 'transparent',
          fontSize: 8.5,
          fontFamily: 'Inter',
          bold: true,
        },
      ],
    };
  }

  return {
    enabled: false,
    name: `${AREA_LABELS[area]} Clásica`,
    paperSize: 'letter',
    accentColor: accent,
    anchorTotalsBelowTable: true,
    blocks: [
      {
        id: 'blk_logo',
        type: 'logo',
        label: 'Logo y Empresa',
        x: 12,
        y: 12,
        w: 96,
        h: 30,
        visible: true,
        visibilityRule: 'always',
        content: '{{empresa}}',
        subContent: '{{slogan}}',
        imageUrl: branding?.logoUrl || '',
        align: 'left',
        color: accent,
        fontSize: 18,
        fontFamily: 'Montserrat',
        bold: true,
      },
      {
        id: 'blk_banner',
        type: 'title_banner',
        label: 'Título del Documento',
        x: 118,
        y: 10,
        w: 86,
        h: 30,
        visible: true,
        visibilityRule: 'always',
        content: docTitle,
        subContent: 'No. {{numero}}',
        align: 'center',
        color: '#ffffff',
        bgColor: accent,
        fontSize: 24,
        fontFamily: 'Montserrat',
        bold: true,
      },
      {
        id: 'blk_company',
        type: 'company_info',
        label: 'Datos de la Empresa',
        x: 12,
        y: 46,
        w: 96,
        h: 24,
        visible: true,
        visibilityRule: 'always',
        content: 'Dirección: {{direccion}}\nTeléfono: {{telefono}}\nCorreo: {{correo}} | NIT: {{nit}}',
        align: 'left',
        color: '#1e293b',
        fontSize: 10,
        fontFamily: 'Inter',
      },
      {
        id: 'blk_meta',
        type: 'doc_meta',
        label: 'Fecha y Cliente',
        x: 118,
        y: 46,
        w: 86,
        h: 26,
        visible: true,
        visibilityRule: 'always',
        content: 'Fecha: {{fecha}}\nCliente: {{cliente}}\nPago: {{forma_pago}}',
        align: 'left',
        color: '#0f172a',
        bgColor: '#f8fafc',
        fontSize: 10,
        fontFamily: 'Inter',
      },
      {
        id: 'blk_table',
        type: 'items_table',
        label: 'Tabla de Productos',
        x: 12,
        y: 78,
        w: 192,
        h: 82,
        visible: true,
        visibilityRule: 'always',
        color: '#0f172a',
        bgColor: accent,
        fontSize: 10,
        fontFamily: 'Inter',
      },
      {
        id: 'blk_notes',
        type: 'notes',
        label: 'Observaciones',
        x: 12,
        y: 168,
        w: 102,
        h: 28,
        visible: true,
        visibilityRule: 'always',
        content: 'Observaciones:\n{{observaciones}}',
        align: 'left',
        color: '#334155',
        bgColor: '#f8fafc',
        fontSize: 10,
        fontFamily: 'Inter',
      },
      {
        id: 'blk_totals',
        type: 'totals',
        label: 'Totalizador',
        x: 122,
        y: 168,
        w: 82,
        h: 30,
        visible: true,
        visibilityRule: 'always',
        color: '#0f172a',
        bgColor: accent,
        fontSize: 11,
        fontFamily: 'Inter',
        bold: true,
      },
      {
        id: 'blk_qr',
        type: 'qr',
        label: 'Código QR DTE',
        x: 14,
        y: 204,
        w: 34,
        h: 34,
        visible: area === 'billing',
        visibilityRule: 'always',
        content: '{{sello_mh}}',
        color: '#0f172a',
        fontSize: 8,
        fontFamily: 'Inter',
      },
      {
        id: 'blk_thanks',
        type: 'text',
        label: 'Mensaje de Agradecimiento',
        x: 54,
        y: 214,
        w: 64,
        h: 14,
        visible: true,
        visibilityRule: 'always',
        content: 'Gracias por su compra',
        align: 'center',
        color: accent,
        fontSize: 14,
        fontFamily: 'Montserrat',
        bold: true,
      },
      {
        id: 'blk_sig',
        type: 'signature',
        label: 'Firma Autorizada',
        x: 128,
        y: 214,
        w: 76,
        h: 20,
        visible: true,
        visibilityRule: 'always',
        content: 'Firma Autorizada / Recibido',
        align: 'center',
        color: '#1e293b',
        fontSize: 10,
        fontFamily: 'Inter',
      },
    ],
  };
}

export function getSampleRenderData(area: VisualDocArea): VisualRenderData {
  if (area === 'excluded_subject') {
    return {
      docTitle: 'FACTURA DE SUJETO EXCLUIDO (DTE-14)',
      docNumber: 'DTE-14-M001P001-000000000000024',
      dateStr: new Date().toLocaleDateString('es-SV'),
      customerName: 'Carlos Alberto Méndez (Servicios Técnicos)',
      customerNit: '04128934-5',
      customerAddress: 'Mejicanos, San Salvador',
      paymentMethod: 'Efectivo / Transferencia',
      isCredit: false,
      isCcf: false,
      observations: 'Compra a sujeto excluido con Retención ISR 10% aplicada conforme a ley.',
      items: [
        { qty: 1, description: 'Servicio de mantenimiento eléctrico preventivo en bodega', sku: 'SRV-ELEC', unitPrice: 150.0, total: 150.0 },
        { qty: 2, description: 'Transporte local de carga liviana', sku: 'SRV-FLET', unitPrice: 35.0, total: 70.0 },
      ],
      subtotal: 220.0,
      iva: 0,
      retention: 22.0,
      total: 198.0,
      qrData: 'https://admin.factura.gob.sv/consultaPublica?ambiente=00&codGen=DEMO-FSE-14',
      selloMh: '2026FSE149876543210DEMO',
      codGeneracion: 'F1E2D3C4-B5A6-4890-ABCD-123456789014',
    };
  }
  if (area === 'remission_note') {
    return {
      docTitle: 'NOTA DE REMISIÓN ELECTRÓNICA (DTE-04)',
      docNumber: 'DTE-04-M001P001-000000000000018',
      dateStr: new Date().toLocaleDateString('es-SV'),
      customerName: 'Sucursal Norte — Bodega Destino',
      customerNit: '0614-220518-104-2',
      customerNrc: '248910-5',
      customerAddress: 'Bulevar Constitución, San Salvador',
      paymentMethod: 'Traslado entre Bodegas (Título 05)',
      isCredit: false,
      isCcf: true,
      observations: 'Mercadería en tránsito — No constituye factura de venta. Motorista: Juan Pérez · Placa P-948210.',
      items: [
        { qty: 10, description: 'Galón de Producto Base Blanco', sku: 'PROD-001', unitPrice: 18.0, total: 180.0 },
        { qty: 20, description: 'Brocha Profesional 2"', sku: 'BRO-2P', unitPrice: 2.5, total: 50.0 },
      ],
      subtotal: 230.0,
      iva: 29.9,
      total: 259.9,
      qrData: 'https://admin.factura.gob.sv/consultaPublica?ambiente=00&codGen=DEMO-NRE-04',
      selloMh: '2026NRE049876543210DEMO',
      codGeneracion: 'D4E5F6A7-B8C9-4890-ABCD-123456789004',
    };
  }
  if (area === 'retention_receipt') {
    return {
      docTitle: 'COMPROBANTE DE RETENCIÓN 1% IVA (DTE-07)',
      docNumber: 'DTE-07-M001P001-000000000000011',
      dateStr: new Date().toLocaleDateString('es-SV'),
      customerName: 'Distribuidora Comercial Aliada S.A. de C.V.',
      customerNit: '0614-150899-102-8',
      customerNrc: '198432-1',
      customerAddress: 'Antiguo Cuscatlán, La Libertad',
      paymentMethod: 'Retención 1% IVA (Código MH 22)',
      isCredit: false,
      isCcf: true,
      observations: 'Retención del 1% IVA aplicada a CCF DTE-03-M001P001-000000000000845.',
      items: [
        { qty: 1, description: 'CCF #000845 · Monto sujeto gravado $1,250.00 (1% Retenido)', sku: 'RET-1%', unitPrice: 12.5, total: 12.5 },
      ],
      subtotal: 1250.0,
      iva: 0,
      retention: 12.5,
      total: 12.5,
      qrData: 'https://admin.factura.gob.sv/consultaPublica?ambiente=00&codGen=DEMO-CRE-07',
      selloMh: '2026CRE079876543210DEMO',
      codGeneracion: 'C7D8E9F0-A1B2-4890-ABCD-123456789007',
    };
  }
  if (area === 'export_invoice') {
    return {
      docTitle: 'FACTURA DE EXPORTACIÓN (DTE-11)',
      docNumber: 'DTE-11-M001P001-000000000000005',
      dateStr: new Date().toLocaleDateString('es-SV'),
      customerName: 'Central America Imports LLC',
      customerNit: 'EXT-US-994812',
      customerAddress: 'Miami, FL — ESTADOS UNIDOS',
      paymentMethod: 'Transferencia Internacional · Incoterm EXW',
      isCredit: false,
      isCcf: false,
      observations: 'Exportación gravada con 0% IVA (Código C3). País destino: Estados Unidos.',
      items: [
        { qty: 50, description: 'Lote Comercial Exportación Estándar', sku: 'EXP-100', unitPrice: 45.0, total: 2250.0 },
      ],
      subtotal: 2250.0,
      iva: 0,
      total: 2250.0,
      qrData: 'https://admin.factura.gob.sv/consultaPublica?ambiente=00&codGen=DEMO-FEX-11',
      selloMh: '2026FEX119876543210DEMO',
      codGeneracion: 'E1F2A3B4-C5D6-4890-ABCD-123456789011',
    };
  }
  if (area === 'payroll_slip') {
    return {
      docTitle: 'BOLETA DE PAGO DE PLANILLA',
      docNumber: 'NOM-2026-12-001',
      dateStr: new Date().toLocaleDateString('es-SV'),
      customerName: 'María José López · Vendedora',
      customerNit: '04912345-6',
      customerAddress: 'Sucursal Principal',
      paymentMethod: 'Depósito Bancario — Quincena / Mes',
      isCredit: false,
      isCcf: false,
      observations: 'Comprobante de pago salarial conforme a Código de Trabajo de El Salvador.',
      items: [
        { qty: 1, description: 'Salario Base Devengado', sku: 'ING-BASE', unitPrice: 650.0, total: 650.0 },
        { qty: 1, description: 'Bono / Comisión del Período', sku: 'ING-BONO', unitPrice: 75.0, total: 75.0 },
        { qty: 1, description: 'Deducción ISSS (3%)', sku: 'DED-ISSS', unitPrice: -19.5, total: -19.5 },
        { qty: 1, description: 'Deducción AFP (7.25%)', sku: 'DED-AFP', unitPrice: -47.13, total: -47.13 },
        { qty: 1, description: 'Retención Renta (ISR)', sku: 'DED-ISR', unitPrice: -24.75, total: -24.75 },
      ],
      subtotal: 725.0,
      iva: 0,
      retention: 91.38,
      total: 633.62,
    };
  }

  return {
    docTitle: AREA_LABELS[area].toUpperCase(),
    docNumber:
      area === 'billing'
        ? '0001-0000142'
        : area === 'quotations'
        ? 'COT-2026-089'
        : area === 'purchases'
        ? 'OC-2026-045'
        : area === 'credit_notes'
        ? 'NC-2026-0018'
        : 'QDN-2026-019',
    dateStr: new Date().toLocaleDateString('es-SV'),
    customerName: area === 'purchases' ? 'Distribuidora Industrial S.A.' : 'Constructora El Progreso S.A. de C.V.',
    customerNit: '0614-220518-104-2',
    customerNrc: '248910-5',
    customerAddress: 'Col. Escalón, San Salvador',
    paymentMethod: area === 'credit_notes' ? 'Ajuste / Devolución (Ref. CF-20261203-7752)' : 'Contado / Transferencia',
    isCredit: false,
    isCcf: true,
    observations:
      area === 'credit_notes'
        ? 'Motivo: Devolución de mercancías. Documento relacionado: CF-20261203-7752.'
        : 'Entrega inmediata en bodega central. Precios expresados en USD.',
    items: [
      { qty: 2, description: 'Producto Comercial Estándar Galón', sku: 'PROD-BL-1G', unitPrice: 24.5, total: 49.0 },
      { qty: 4, description: 'Accesorio Profesional 3 pulgadas', sku: 'ACC-3P', unitPrice: 3.75, total: 15.0 },
      { qty: 1, description: 'Sellador Acrílico Cubeta 5 Galones', sku: 'SEL-5G', unitPrice: 68.0, total: 68.0 },
    ],
    subtotal: 116.81,
    iva: 15.19,
    total: 132.0,
    qrData: 'https://admin.factura.gob.sv/consultaPublica?ambiente=00&codGen=DEMO-NEXWAY-2026',
    selloMh: '2026ABCD9876EFGH5432IJKL',
    codGeneracion: 'A1B2C3D4-E5F6-7890-ABCD-1234567890EF',
  };
}

function resolvePlaceholders(
  raw: string | undefined,
  data: VisualRenderData,
  branding: VisualBrandingInput
): string {
  if (!raw) return '';
  const map: Record<string, string> = {
    '{{empresa}}': branding.companyName || 'ERP NEXWAY',
    '{{razon_social}}': branding.razonSocial || branding.companyName || 'ERP NEXWAY',
    '{{slogan}}': branding.slogan || '',
    '{{direccion}}': branding.address || 'San Salvador, El Salvador',
    '{{telefono}}': branding.phone || '',
    '{{correo}}': branding.email || '',
    '{{nit}}': branding.nit || '',
    '{{nrc}}': branding.nrc || '',
    '{{documento}}': data.docTitle || '',
    '{{numero}}': data.docNumber || '',
    '{{numero_control}}': data.docNumber || '',
    '{{fecha}}': data.dateStr || '',
    '{{cliente}}': data.customerName || 'Consumidor Final',
    '{{cliente_nit}}': data.customerNit || '-',
    '{{cliente_nrc}}': data.customerNrc || '-',
    '{{cliente_direccion}}': data.customerAddress || '-',
    '{{forma_pago}}': data.paymentMethod || 'Contado',
    '{{observaciones}}': data.observations || branding.termsConditions || '',
    '{{subtotal}}': `$${Number(data.subtotal || 0).toFixed(2)}`,
    '{{iva}}': `$${Number(data.iva || 0).toFixed(2)}`,
    '{{total}}': `$${Number(data.total || 0).toFixed(2)}`,
    '{{sello_mh}}': data.selloMh || '',
    '{{codigo_generacion}}': data.codGeneracion || '',
  };

  let out = raw;
  for (const [key, val] of Object.entries(map)) {
    out = out.split(key).join(val);
  }
  return out;
}

function shouldRenderBlock(block: VisualBlock, data: VisualRenderData): boolean {
  if (block.visible === false) return false;
  if (block.visibilityRule === 'credit_only' && !data.isCredit) return false;
  if (block.visibilityRule === 'ccf_only' && !data.isCcf) return false;
  return true;
}

function renderBlockInnerHtml(
  block: VisualBlock,
  data: VisualRenderData,
  branding: VisualBrandingInput,
  accent: string,
  isThermal: boolean
): string {
  const align = block.align || 'left';
  const color = block.color || '#0f172a';
  const fontSize = block.fontSize || (isThermal ? 9 : 11);
  const fontFamily = block.fontFamily || 'Inter';
  const fontWeight = block.bold ? '700' : '400';

  switch (block.type) {
    case 'logo': {
      const logoSrc = block.imageUrl || branding.logoUrl || '';
      const title = esc(resolvePlaceholders(block.content || '{{empresa}}', data, branding));
      const sub = esc(resolvePlaceholders(block.subContent || '{{slogan}}', data, branding));
      return `
        <div style="display:flex;align-items:center;gap:10px;justify-content:${align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start'};font-family:'${fontFamily}',sans-serif;height:100%;">
          ${logoSrc ? `<img src="${esc(logoSrc)}" alt="Logo" style="max-height:${isThermal ? '34px' : '58px'};max-width:${isThermal ? '48px' : '90px'};object-fit:contain;" />` : ''}
          <div style="text-align:${align};">
            <div style="font-size:${fontSize}px;font-weight:800;color:${color};line-height:1.15;">${title}</div>
            ${sub ? `<div style="font-size:${Math.max(8, fontSize - 6)}px;color:#475569;margin-top:2px;">${sub}</div>` : ''}
          </div>
        </div>
      `;
    }

    case 'title_banner': {
      const title = esc(resolvePlaceholders(block.content || data.docTitle, data, branding));
      const sub = esc(resolvePlaceholders(block.subContent || 'No. {{numero}}', data, branding));
      return `
        <div style="background:${block.bgColor || accent};color:${color};padding:${isThermal ? '6px 8px' : '10px 14px'};border-radius:6px;text-align:${align};font-family:'${fontFamily}',sans-serif;height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;">
          <div style="font-size:${fontSize}px;font-weight:900;letter-spacing:0.04em;line-height:1.1;">${title}</div>
          ${sub ? `<div style="font-size:${Math.max(9, fontSize - 11)}px;opacity:0.92;margin-top:3px;font-weight:600;">${sub}</div>` : ''}
        </div>
      `;
    }

    case 'company_info':
    case 'doc_meta':
    case 'notes': {
      const text = esc(resolvePlaceholders(block.content, data, branding)).replace(/\n/g, '<br/>');
      const bg = block.bgColor ? `background:${block.bgColor};border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;` : '';
      const creditBanner =
        block.type === 'doc_meta' && data.isCredit
          ? `<div style="margin-top:4px;padding:3px 6px;background:#fef3c7;border:1px solid #f59e0b;color:#92400e;font-weight:800;font-size:9px;border-radius:4px;">VENTA AL CRÉDITO${data.creditDueDate ? ` · Vence: ${esc(data.creditDueDate)}` : ''}</div>`
          : '';
      const authBanner =
        block.type === 'notes' && data.creditAuthLabel
          ? `<div style="margin-top:4px;font-size:9px;font-weight:700;color:#1d4ed8;">${esc(data.creditAuthLabel)}</div>`
          : '';
      return `
        <div style="${bg}text-align:${align};color:${color};font-size:${fontSize}px;font-family:'${fontFamily}',sans-serif;font-weight:${fontWeight};line-height:1.45;box-sizing:border-box;">
          ${text}${creditBanner}${authBanner}
        </div>
      `;
    }

    case 'items_table': {
      const headerBg = block.bgColor || accent;
      const rows = (data.items || [])
        .map(
          it => `
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:${isThermal ? '3px 2px' : '5px 8px'};text-align:center;">${Number(it.qty || 0)}</td>
            <td style="padding:${isThermal ? '3px 2px' : '5px 8px'};">${esc(it.description)}</td>
            ${!isThermal ? `<td style="padding:5px 8px;text-align:right;font-family:monospace;">$${Number(it.unitPrice || 0).toFixed(2)}</td>` : ''}
            <td style="padding:${isThermal ? '3px 2px' : '5px 8px'};text-align:right;font-family:monospace;font-weight:600;">$${Number(it.total || 0).toFixed(2)}</td>
          </tr>`
        )
        .join('');
      return `
        <table style="width:100%;border-collapse:collapse;font-size:${fontSize}px;font-family:'${fontFamily}',sans-serif;color:${color};">
          <thead>
            <tr style="background:${headerBg};color:#ffffff;">
              <th style="padding:${isThermal ? '4px 2px' : '6px 8px'};text-align:center;width:${isThermal ? '16%' : '11%'};">Cant.</th>
              <th style="padding:${isThermal ? '4px 2px' : '6px 8px'};text-align:left;">Descripción</th>
              ${!isThermal ? '<th style="padding:6px 8px;text-align:right;width:18%;">Precio Unit.</th>' : ''}
              <th style="padding:${isThermal ? '4px 2px' : '6px 8px'};text-align:right;width:${isThermal ? '24%' : '18%'};">Total</th>
            </tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="4" style="padding:10px;text-align:center;color:#94a3b8;">Sin ítems</td></tr>'}
          </tbody>
        </table>
      `;
    }

    case 'totals': {
      const barBg = block.bgColor || accent;
      return `
        <div style="border:1px solid #e2e8f0;border-radius:6px;overflow:hidden;font-family:'${fontFamily}',sans-serif;font-size:${fontSize}px;color:${color};">
          <div style="display:flex;justify-content:space-between;padding:5px 10px;border-bottom:1px solid #f1f5f9;">
            <span>Subtotal:</span>
            <strong style="font-family:monospace;">$${Number(data.subtotal || 0).toFixed(2)}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;padding:5px 10px;border-bottom:1px solid #f1f5f9;">
            <span>IVA (13%):</span>
            <strong style="font-family:monospace;">$${Number(data.iva || 0).toFixed(2)}</strong>
          </div>
          ${
            data.retention && data.retention > 0
              ? `<div style="display:flex;justify-content:space-between;padding:5px 10px;border-bottom:1px solid #f1f5f9;"><span>Retención 1%:</span><strong style="font-family:monospace;">-$${Number(data.retention).toFixed(2)}</strong></div>`
              : ''
          }
          <div style="display:flex;justify-content:space-between;padding:7px 10px;background:${barBg};color:#ffffff;font-weight:900;font-size:${fontSize + 2}px;">
            <span>TOTAL:</span>
            <span style="font-family:monospace;">$${Number(data.total || 0).toFixed(2)}</span>
          </div>
        </div>
      `;
    }

    case 'qr': {
      const qrPayload = encodeURIComponent(data.qrData || `NEXWAY|${data.docNumber}|${data.total.toFixed(2)}`);
      const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&margin=2&data=${qrPayload}`;
      const sello = esc(resolvePlaceholders(block.content || '{{sello_mh}}', data, branding));
      return `
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:'${fontFamily}',sans-serif;">
          <img src="${qrSrc}" alt="QR DTE" style="width:${isThermal ? '76px' : '96px'};height:${isThermal ? '76px' : '96px'};border:1px solid #e2e8f0;border-radius:4px;" />
          ${sello ? `<div style="font-size:7px;color:#475569;margin-top:3px;word-break:break-all;">Sello: ${sello}</div>` : ''}
        </div>
      `;
    }

    case 'signature': {
      const label = esc(resolvePlaceholders(block.content || 'Firma Autorizada', data, branding));
      return `
        <div style="display:flex;flex-direction:column;justify-content:flex-end;height:100%;text-align:${align};font-family:'${fontFamily}',sans-serif;">
          <div style="border-top:1px solid #334155;padding-top:4px;font-size:${fontSize}px;color:${color};font-weight:600;">${label}</div>
        </div>
      `;
    }

    case 'divider': {
      return `<div style="width:100%;height:0;border-top:2px solid ${color || '#cbd5e1'};margin-top:4px;"></div>`;
    }

    case 'text':
    default: {
      const text = esc(resolvePlaceholders(block.content || 'Texto', data, branding)).replace(/\n/g, '<br/>');
      return `
        <div style="text-align:${align};color:${color};font-size:${fontSize}px;font-family:'${fontFamily}',sans-serif;font-weight:${fontWeight};line-height:1.35;">
          ${text}
        </div>
      `;
    }
  }
}

export function renderVisualTemplateHtml(
  template: VisualTemplateConfig,
  data: VisualRenderData,
  branding: VisualBrandingInput
): string {
  const paper = PAPER_DIMENSIONS_MM[template.paperSize] || PAPER_DIMENSIONS_MM.letter;
  const isThermal = template.paperSize === '80mm' || template.paperSize === '58mm';
  const accent = template.accentColor || branding.accentColor || '#172554';

  const visibleBlocks = (template.blocks || []).filter(b => shouldRenderBlock(b, data));

  // En modo térmico (80mm/58mm), los bloques fluyen verticalmente ordenados por Y para que nunca se corten
  if (isThermal) {
    const ordered = [...visibleBlocks].sort((a, b) => a.y - b.y);
    const bodyHtml = ordered
      .map(
        b =>
          `<div style="margin-bottom:6px;width:100%;">${renderBlockInnerHtml(b, data, branding, accent, true)}</div>`
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${esc(data.docTitle)} ${esc(data.docNumber)}</title>
  <style>
    @page { size: ${paper.width}mm auto; margin: 3mm; }
    body { margin: 0; padding: 3mm; width: ${paper.width - 6}mm; background: #fff; color: #0f172a; font-family: Inter, Arial, sans-serif; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
  }

  // En Carta / A4: cálculo inteligente por si la tabla tiene muchos ítems y anchorTotalsBelowTable está activo
  const tableBlock = visibleBlocks.find(b => b.type === 'items_table');
  let extraYOffsetMm = 0;
  if (template.anchorTotalsBelowTable && tableBlock) {
    const estimatedTableHeightMm = 12 + (data.items?.length || 1) * 7.5;
    if (estimatedTableHeightMm > tableBlock.h) {
      extraYOffsetMm = Math.ceil(estimatedTableHeightMm - tableBlock.h + 4);
    }
  }

  const tableBottomY = tableBlock ? tableBlock.y + tableBlock.h : 9999;

  const blocksHtml = visibleBlocks
    .map(b => {
      const shiftedY = b.type !== 'items_table' && b.y >= tableBottomY - 2 ? b.y + extraYOffsetMm : b.y;
      const heightRule = b.type === 'items_table' ? `min-height:${b.h}mm;` : `height:${b.h}mm;`;
      return `
        <div style="position:absolute;left:${b.x}mm;top:${shiftedY}mm;width:${b.w}mm;${heightRule}box-sizing:border-box;">
          ${renderBlockInnerHtml(b, data, branding, accent, false)}
        </div>
      `;
    })
    .join('');

  const finalPageHeight = Math.max(paper.height, paper.height + extraYOffsetMm);
  const densityPad =
    template.tableDensity === 'compact'
      ? '3px 6px'
      : template.tableDensity === 'spacious'
      ? '8px 10px'
      : '5px 8px';
  const radiusPx =
    template.borderRadius === 'sharp'
      ? '0px'
      : template.borderRadius === 'modern'
      ? '10px'
      : '5px';
  const watermarkHtml = template.watermarkText
    ? `<div class="nx-watermark">${esc(template.watermarkText)}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${esc(data.docTitle)} ${esc(data.docNumber)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&family=Montserrat:wght@600;700;800;900&family=Roboto:wght@400;500;700&display=swap" />
  <style>
    @page { size: ${template.paperSize === 'a4' ? 'A4' : 'letter'}; margin: 0; }
    html, body { margin: 0; padding: 0; background: #ffffff; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet { position: relative; width: ${paper.width}mm; min-height: ${finalPageHeight}mm; background: #ffffff; overflow: hidden; }
    .sheet table th, .sheet table td { padding: ${densityPad} !important; }
    .sheet > div > div { border-radius: ${radiusPx}; }
    .nx-watermark { position: absolute; top: 44%; left: 50%; transform: translate(-50%, -50%) rotate(-32deg); font-size: 72px; font-weight: 900; letter-spacing: 8px; color: rgba(15, 23, 42, 0.055); pointer-events: none; z-index: 0; user-select: none; white-space: nowrap; }
  </style>
</head>
<body>
  <div class="sheet">
    ${watermarkHtml}
    ${blocksHtml}
  </div>
</body>
</html>`;
}
