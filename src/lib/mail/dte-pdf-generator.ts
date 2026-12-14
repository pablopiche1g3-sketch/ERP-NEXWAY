import crypto from 'crypto';
import QRCode from 'qrcode';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { getDteTypeLabel, parseHaciendaDteObject } from './dte-parser';

export interface DtePdfInput {
  docCategory?: 'DTE_VENTA' | 'COTIZACION' | 'ESTADO_CUENTA' | 'COMPRA_DTE' | 'OTRO';
  tipoDte?: string; // '01' | '03' | '04' | '05' | '07' | '11' | '14'
  docTypeLabel: string;
  correlative: string;
  numeroControl?: string;
  codigoGeneracion?: string;
  selloRecepcion?: string;
  fechaEmision: string;
  horaEmision?: string;
  ambiente?: string;
  modeloFacturacion?: string;
  tipoTransmision?: string;
  emisor: {
    nombre: string;
    nombreComercial?: string;
    nit?: string;
    nrc?: string;
    actividadEconomica?: string;
    direccion?: string;
    telefono?: string;
    correo?: string;
  };
  receptor: {
    nombre: string;
    nit?: string;
    nrc?: string;
    actividadEconomica?: string;
    direccion?: string;
    telefono?: string;
    correo?: string;
  };
  ventaTercero?: { nit?: string; nombre?: string } | null;
  documentosRelacionados?: Array<{ tipo?: string; numero?: string; fecha?: string }>;
  otrosDocumentos?: Array<{ id?: string; descripcion?: string }>;
  items: Array<{
    sku?: string;
    name: string;
    unit?: string;
    quantity: number;
    price: number;
    discount?: number;
    noAfecto?: number;
    ventaNoSuj?: number;
    ventaExenta?: number;
    ventaGravada?: number;
    total?: number;
  }>;
  subtotal?: number;
  iva?: number;
  ivaRetenido?: number;
  descuentoGlobalNoSuj?: number;
  descuentoGlobalExentas?: number;
  descuentoGlobalGravadas?: number;
  otrosMontosNoAfectos?: number;
  total: number;
  totalPagar?: number;
  totalLetras?: string;
  paymentMethod?: string;
  condicionOperacion?: string;
  note?: string;
  accentHex?: string;
  logoUrl?: string;
}

function parseHexToRgb(hex?: string, fallback: [number, number, number] = [0.118, 0.227, 0.541]) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return rgb(fallback[0], fallback[1], fallback[2]);
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

function mixWithWhite(hex: string | undefined, factor: number): ReturnType<typeof rgb> {
  const clean = String(hex || '').trim().replace(/^#/, '');
  const [r0, g0, b0] = /^[0-9a-fA-F]{6}$/.test(clean)
    ? [
        parseInt(clean.slice(0, 2), 16) / 255,
        parseInt(clean.slice(2, 4), 16) / 255,
        parseInt(clean.slice(4, 6), 16) / 255,
      ]
    : [0.118, 0.227, 0.541];
  const r = r0 + (1 - r0) * factor;
  const g = g0 + (1 - g0) * factor;
  const b = b0 + (1 - b0) * factor;
  return rgb(Math.min(1, r), Math.min(1, g), Math.min(1, b));
}

const MH_UNIT_MAP: Record<number, string> = {
  1: 'Metro',
  2: 'Yarda',
  6: 'Milímetro',
  9: 'Km²',
  10: 'Hectárea',
  13: 'm²',
  15: 'Vara²',
  18: 'm³',
  20: 'Barril',
  22: 'Galón',
  23: 'Litro',
  24: 'Botella',
  26: 'Mililitro',
  30: 'Tonelada',
  32: 'Quintal',
  33: 'Arroba',
  34: 'Kilogramo',
  36: 'Libra',
  37: 'Onza',
  38: 'Gramo',
  39: 'Miligramo',
  57: 'Ciento',
  58: 'Docena',
  59: 'Unidad',
  99: 'Otra',
};

const DTE_OFFICIAL_SHORT_TITLE: Record<string, string> = {
  '01': 'FACTURA',
  '03': 'COMPROBANTE DE CRÉDITO FISCAL',
  '04': 'NOTA DE REMISIÓN',
  '05': 'NOTA DE CRÉDITO',
  '06': 'NOTA DE DÉBITO',
  '07': 'COMPROBANTE DE RETENCIÓN',
  '11': 'FACTURA DE EXPORTACIÓN',
  '14': 'FACTURA DE SUJETO EXCLUIDO',
  '15': 'COMPROBANTE DE DONACIÓN',
};

function safePdfText(input: unknown, maxLen = 180): string {
  const raw = String(input ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      out += raw[i];
    } else if (code === 8211 || code === 8212) {
      out += '-';
    } else if (code === 8220 || code === 8221) {
      out += '"';
    } else if (code === 8216 || code === 8217) {
      out += "'";
    } else if (code === 8226) {
      out += '*';
    }
  }
  return out.length > maxLen ? `${out.slice(0, maxLen - 3)}...` : out;
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const clean = safePdfText(text, 400);
  if (!clean) return ['-'];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Si una palabra sola supera maxWidth, truncar seguro
      if (font.widthOfTextAtSize(w, fontSize) > maxWidth) {
        let piece = '';
        for (const ch of w) {
          if (font.widthOfTextAtSize(piece + ch, fontSize) > maxWidth) {
            if (piece) lines.push(piece);
            piece = ch;
          } else {
            piece += ch;
          }
        }
        current = piece;
      } else {
        current = w;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
}

export function amountToSpanishWordsPdf(amount: number): string {
  const safe = Math.max(0, Number(amount) || 0);
  const intPart = Math.floor(safe);
  const cents = Math.round((safe - intPart) * 100);

  const unidades = [
    '', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE',
    'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE',
    'VEINTE', 'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE',
  ];
  const decenas = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  const centenas = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

  const convertBelow1000 = (n: number): string => {
    if (n === 0) return '';
    if (n === 100) return 'CIEN';
    const c = Math.floor(n / 100);
    const rem = n % 100;
    const cStr = centenas[c];
    if (rem === 0) return cStr;
    if (rem < 30) return [cStr, unidades[rem]].filter(Boolean).join(' ');
    const d = Math.floor(rem / 10);
    const u = rem % 10;
    const du = u > 0 ? `${decenas[d]} Y ${unidades[u]}` : decenas[d];
    return [cStr, du].filter(Boolean).join(' ');
  };

  let words = '';
  if (intPart === 0) {
    words = 'CERO';
  } else if (intPart < 1000) {
    words = convertBelow1000(intPart);
  } else if (intPart < 1_000_000) {
    const miles = Math.floor(intPart / 1000);
    const resto = intPart % 1000;
    const milesStr = miles === 1 ? 'MIL' : `${convertBelow1000(miles)} MIL`;
    words = [milesStr, convertBelow1000(resto)].filter(Boolean).join(' ');
  } else {
    const millones = Math.floor(intPart / 1_000_000);
    const resto = intPart % 1_000_000;
    const millStr = millones === 1 ? 'UN MILLÓN' : `${convertBelow1000(millones)} MILLONES`;
    const miles = Math.floor(resto / 1000);
    const low = resto % 1000;
    const milesStr = miles > 0 ? (miles === 1 ? 'MIL' : `${convertBelow1000(miles)} MIL`) : '';
    words = [millStr, milesStr, convertBelow1000(low)].filter(Boolean).join(' ');
  }

  const centsWord =
    cents === 0
      ? 'EXACTOS'
      : cents < 30
      ? `CON ${unidades[cents]} CENTAVOS`
      : `CON ${decenas[Math.floor(cents / 10)]}${cents % 10 ? ` Y ${unidades[cents % 10]}` : ''} CENTAVOS`;

  return `${words} ${intPart === 1 ? 'DÓLAR' : 'DÓLARES'} ${centsWord}`.trim();
}

function buildOfficialFallbackCodGen(seed: string): string {
  const hex = crypto.createHash('sha256').update(seed || String(Date.now())).digest('hex').toUpperCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-A${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function buildOfficialFallbackSello(seed: string, year = new Date().getFullYear()): string {
  const hex = crypto.createHash('sha256').update(`MH-SANDBOX-${seed}`).digest('hex').toUpperCase();
  return `${year}${hex.slice(0, 36)}`;
}

function buildOfficialNumeroControl(tipoDte: string, correlative: string): string {
  const clean = String(correlative || '').trim();
  if (clean.startsWith('DTE-') && clean.length >= 25) return clean;
  const digits = clean.replace(/\D/g, '');
  const seq = (digits ? digits.slice(-15) : String(Date.now()).slice(-15)).padStart(15, '0');
  return `DTE-${tipoDte.padStart(2, '0')}-M001P001-${seq}`;
}

function drawRoundedRectPath(
  page: PDFPage,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  borderColor = rgb(0.25, 0.25, 0.28),
  borderWidth = 0.75
) {
  // SVG path en coordenadas de página (pdf-lib drawSvgPath tiene origen arriba-izquierda relativa a (x, y+h))
  const rr = Math.min(r, w / 2, h / 2);
  const path = [
    `M ${rr} 0`,
    `L ${w - rr} 0`,
    `Q ${w} 0 ${w} ${rr}`,
    `L ${w} ${h - rr}`,
    `Q ${w} ${h} ${w - rr} ${h}`,
    `L ${rr} ${h}`,
    `Q 0 ${h} 0 ${h - rr}`,
    `L 0 ${rr}`,
    `Q 0 0 ${rr} 0`,
    'Z',
  ].join(' ');
  page.drawSvgPath(path, {
    x,
    y: y + h,
    borderColor,
    borderWidth,
  });
}

function drawTextRight(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  size: number,
  font: PDFFont,
  color = rgb(0.08, 0.08, 0.1)
) {
  const clean = safePdfText(text, 80);
  const w = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: rightX - w, y, size, font, color });
}

function drawTextCenter(
  page: PDFPage,
  text: string,
  centerX: number,
  y: number,
  size: number,
  font: PDFFont,
  color = rgb(0.08, 0.08, 0.1)
) {
  const clean = safePdfText(text, 100);
  const w = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: centerX - w / 2, y, size, font, color });
}

/**
 * Genera el PDF oficial de Representación Gráfica DTE Ver. 2 del Ministerio de Hacienda (El Salvador),
 * fiel al documento oficial con marco redondeado, QR real, Emisor/Receptor, 3 franjas oficiales,
 * tabla de 11 columnas, totales a la derecha y Valor en Letras.
 */
export async function generateDtePdfBuffer(input: DtePdfInput): Promise<Uint8Array> {
  const tipoDte = String(
    input.tipoDte ||
      (input.docTypeLabel.toUpperCase().includes('CRÉDITO FISCAL') || input.docTypeLabel.includes('03')
        ? '03'
        : input.docTypeLabel.toUpperCase().includes('NOTA DE CRÉDITO') || input.docTypeLabel.includes('05')
        ? '05'
        : input.docTypeLabel.toUpperCase().includes('REMISIÓN') || input.docTypeLabel.includes('04')
        ? '04'
        : input.docTypeLabel.toUpperCase().includes('SUJETO EXCLUIDO') || input.docTypeLabel.includes('14')
        ? '14'
        : input.docTypeLabel.toUpperCase().includes('RETENCIÓN') || input.docTypeLabel.includes('07')
        ? '07'
        : input.docTypeLabel.toUpperCase().includes('EXPORTACIÓN') || input.docTypeLabel.includes('11')
        ? '11'
        : '01')
  )
    .trim()
    .padStart(2, '0');

  const isCcf = tipoDte === '03';
  const docTitle =
    input.docCategory === 'COTIZACION'
      ? 'COTIZACIÓN COMERCIAL'
      : input.docCategory === 'ESTADO_CUENTA'
      ? 'ESTADO DE CUENTA'
      : DTE_OFFICIAL_SHORT_TITLE[tipoDte] || safePdfText(input.docTypeLabel.toUpperCase(), 45);

  const codGen =
    input.codigoGeneracion && input.codigoGeneracion.length >= 20
      ? input.codigoGeneracion.toUpperCase()
      : buildOfficialFallbackCodGen(`${input.correlative}-${input.fechaEmision}`);
  const numControl = input.numeroControl || buildOfficialNumeroControl(tipoDte, input.correlative);
  const selloRec =
    input.selloRecepcion && input.selloRecepcion.length >= 12
      ? input.selloRecepcion.toUpperCase()
      : buildOfficialFallbackSello(codGen);
  const ambiente = input.ambiente === '01' ? '01' : '00';
  const fechaSoloYmd = /^\d{4}-\d{2}-\d{2}/.test(input.fechaEmision)
    ? input.fechaEmision.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const fechaHoraDisplay = input.horaEmision
    ? `${fechaSoloYmd} ${input.horaEmision}`
    : input.fechaEmision || `${fechaSoloYmd} ${new Date().toTimeString().slice(0, 8)}`;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(safePdfText(`DTE Ver.2 ${docTitle} ${numControl}`, 100));
  pdfDoc.setAuthor(safePdfText(input.emisor.nombreComercial || input.emisor.nombre, 80));
  pdfDoc.setCreator('ERP-NEXWAY — DTE MH Ver. 2');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const accentHex = input.accentHex || '#1e3a8a'; // Azul Ejecutivo NexWay
  const accentCol = parseHexToRgb(accentHex, [0.118, 0.227, 0.541]);
  const accentSoftBg = mixWithWhite(accentHex, 0.92);
  const accentBorder = mixWithWhite(accentHex, 0.55);
  const white = rgb(1, 1, 1);
  const ink = rgb(0.07, 0.09, 0.14);
  const muted = rgb(0.32, 0.36, 0.44);
  const lineCol = rgb(0.68, 0.72, 0.78);
  const headerShade = rgb(0.95, 0.965, 0.985);
  const zebraShade = rgb(0.975, 0.982, 0.992);

  // Intentar incrustar logo de empresa (PNG/JPG o data URL) si está configurado en Diseñador de Impresión
  let logoImage: Awaited<ReturnType<typeof pdfDoc.embedPng>> | null = null;
  if (input.logoUrl && typeof input.logoUrl === 'string') {
    try {
      let logoBuf: Buffer | null = null;
      let isJpg = false;
      if (input.logoUrl.startsWith('data:image/')) {
        const match = input.logoUrl.match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
        if (match) {
          isJpg = /^jpe?g$/i.test(match[1]);
          logoBuf = Buffer.from(match[2], 'base64');
        }
      } else if (/^https?:\/\//i.test(input.logoUrl)) {
        const resLogo = await fetch(input.logoUrl, { signal: AbortSignal.timeout(3500) });
        if (resLogo.ok) {
          const ct = (resLogo.headers.get('content-type') || '').toLowerCase();
          isJpg = ct.includes('jpeg') || ct.includes('jpg') || /\.jpe?g(\?|$)/i.test(input.logoUrl);
          logoBuf = Buffer.from(await resLogo.arrayBuffer());
        }
      }
      if (logoBuf && logoBuf.length > 0 && logoBuf.length < 2 * 1024 * 1024) {
        logoImage = isJpg ? await pdfDoc.embedJpg(logoBuf) : await pdfDoc.embedPng(logoBuf);
      }
    } catch {
      logoImage = null;
    }
  }

  // Generar PNG de QR oficial de consulta pública MH
  const mhQrUrl = `https://admin.factura.gob.sv/consultaPublica?ambiente=${ambiente}&codGen=${encodeURIComponent(
    codGen
  )}&fechaEmi=${encodeURIComponent(fechaSoloYmd)}`;
  let qrImage: Awaited<ReturnType<typeof pdfDoc.embedPng>> | null = null;
  try {
    const qrBuf = await QRCode.toBuffer(mhQrUrl, {
      type: 'png',
      width: 180,
      margin: 1,
      errorCorrectionLevel: 'M',
    });
    qrImage = await pdfDoc.embedPng(qrBuf);
  } catch {
    qrImage = null;
  }

  const pageWidth = 612; // Letter
  const pageHeight = 792;
  const frameX = 24;
  const frameY = 24;
  const frameW = pageWidth - 48;
  const frameH = pageHeight - 48;
  const padX = 34;
  const contentW = pageWidth - padX * 2;

  const pages: PDFPage[] = [];
  const createFramedPage = () => {
    const p = pdfDoc.addPage([pageWidth, pageHeight]);
    pages.push(p);
    // Marco exterior redondeado oficial Ver. 2 con identidad visual NexWay
    drawRoundedRectPath(p, frameX, frameY, frameW, frameH, 12, accentBorder, 1.0);
    // Franja superior de marca NexWay
    p.drawRectangle({
      x: frameX + 14,
      y: frameY + frameH - 4,
      width: frameW - 28,
      height: 4,
      color: accentCol,
    });
    // Etiqueta Ver. 2 estilizada
    p.drawRectangle({
      x: frameX + frameW - 44,
      y: frameY + frameH - 20,
      width: 34,
      height: 12,
      color: accentSoftBg,
      borderColor: accentBorder,
      borderWidth: 0.5,
    });
    drawTextCenter(p, 'Ver. 2', frameX + frameW - 27, frameY + frameH - 16.5, 7.2, fontBold, accentCol);
    return p;
  };

  let page = createFramedPage();
  let y = frameY + frameH - 27;

  // --- CABECERA NEXWAY OFICIAL VER. 2 (LOGO OPCIONAL + TÍTULO FISCAL) ---
  if (logoImage) {
    const dims = logoImage.scaleToFit(92, 26);
    page.drawImage(logoImage, {
      x: padX,
      y: y - dims.height + 6,
      width: dims.width,
      height: dims.height,
    });
  } else if (input.emisor.nombreComercial) {
    page.drawText(safePdfText(input.emisor.nombreComercial, 26), {
      x: padX,
      y: y - 4,
      size: 8.5,
      font: fontBold,
      color: accentCol,
    });
  }

  drawTextCenter(page, 'DOCUMENTO TRIBUTARIO ELECTRÓNICO', pageWidth / 2, y, 8.3, fontBold, accentCol);
  y -= 13;
  drawTextCenter(page, docTitle, pageWidth / 2, y, 10.5, fontBold, ink);
  y -= 9;

  // --- CABECERA 3 COLUMNAS CON FONDO SUAVE NEXWAY (META IZQ | QR CENTRO | META DER) ---
  const metaBoxH = 64;
  page.drawRectangle({
    x: padX,
    y: y - metaBoxH,
    width: contentW,
    height: metaBoxH,
    color: headerShade,
    borderColor: lineCol,
    borderWidth: 0.6,
  });

  const qrSize = 54;
  const qrX = pageWidth / 2 - qrSize / 2;
  const qrTopY = y - 5;
  page.drawRectangle({
    x: qrX - 2,
    y: qrTopY - qrSize - 2,
    width: qrSize + 4,
    height: qrSize + 4,
    color: white,
    borderColor: accentBorder,
    borderWidth: 0.7,
  });
  if (qrImage) {
    page.drawImage(qrImage, {
      x: qrX,
      y: qrTopY - qrSize,
      width: qrSize,
      height: qrSize,
    });
  }

  // Izquierda (Código de Generación, Número de Control, Sello)
  const leftLabelRightX = padX + 86;
  const leftValX = leftLabelRightX + 4;
  const metaY1 = qrTopY - 12;
  const metaY2 = qrTopY - 26;
  const metaY3 = qrTopY - 40;

  drawTextRight(page, 'Código de Generación:', leftLabelRightX, metaY1, 6.9, fontBold, accentCol);
  page.drawText(safePdfText(codGen, 40), { x: leftValX, y: metaY1, size: 6.5, font: fontBold, color: ink });

  drawTextRight(page, 'Número de Control:', leftLabelRightX, metaY2, 6.9, fontBold, accentCol);
  page.drawText(safePdfText(numControl, 40), { x: leftValX, y: metaY2, size: 6.5, font: fontRegular, color: ink });

  drawTextRight(page, 'Sello de Recepción:', leftLabelRightX, metaY3, 6.9, fontBold, accentCol);
  page.drawText(safePdfText(selloRec, 44), { x: leftValX, y: metaY3, size: 6.1, font: fontRegular, color: ink });

  // Derecha (Modelo, Tipo de Transmisión, Fecha y Hora)
  const rightLabelRightX = padX + contentW - 86;
  const rightValX = rightLabelRightX + 4;

  drawTextRight(page, 'Modelo de Facturación:', rightLabelRightX, metaY1, 6.9, fontBold, accentCol);
  page.drawText(safePdfText(input.modeloFacturacion || 'Previo', 24), { x: rightValX, y: metaY1, size: 6.7, font: fontRegular, color: ink });

  drawTextRight(page, 'Tipo de Transmisión:', rightLabelRightX, metaY2, 6.9, fontBold, accentCol);
  page.drawText(safePdfText(input.tipoTransmision || 'Normal', 24), { x: rightValX, y: metaY2, size: 6.7, font: fontRegular, color: ink });

  drawTextRight(page, 'Fecha y Hora de Generación:', rightLabelRightX, metaY3, 6.9, fontBold, accentCol);
  page.drawText(safePdfText(fechaHoraDisplay, 24), { x: rightValX, y: metaY3, size: 6.7, font: fontRegular, color: ink });

  y = y - metaBoxH - 11;

  // --- TARJETAS EMISOR & RECEPTOR (2 CAJAS REDONDEADAS LADO A LADO ESTILO NEXWAY) ---
  const cardGap = 12;
  const cardW = (contentW - cardGap) / 2;
  const cardH = 114;

  drawTextCenter(page, 'EMISOR', padX + cardW / 2, y, 7.6, fontBold, accentCol);
  drawTextCenter(page, 'RECEPTOR', padX + cardW + cardGap + cardW / 2, y, 7.6, fontBold, accentCol);
  y -= 4;

  drawRoundedRectPath(page, padX, y - cardH, cardW, cardH, 10, accentBorder, 0.85);
  drawRoundedRectPath(page, padX + cardW + cardGap, y - cardH, cardW, cardH, 10, accentBorder, 0.85);

  const drawPartyRows = (
    boxX: number,
    topY: number,
    rows: Array<[string, string]>
  ) => {
    let curY = topY - 12;
    const lblRight = boxX + 80;
    const valX = lblRight + 4;
    const valMaxW = boxX + cardW - valX - 6;
    for (const [label, val] of rows) {
      if (curY < topY - cardH + 6) break;
      drawTextRight(page, `${label}:`, lblRight, curY, 6.7, fontBold, ink);
      const wrapped = wrapText(val || '-', fontRegular, 6.7, valMaxW).slice(0, 2);
      wrapped.forEach((ln, idx) => {
        page.drawText(ln, { x: valX, y: curY - idx * 8.5, size: 6.7, font: fontRegular, color: ink });
      });
      curY -= wrapped.length > 1 ? 18.5 : 12;
    }
  };

  drawPartyRows(padX, y, [
    ['Nombre', input.emisor.nombre || input.emisor.nombreComercial || '-'],
    ['NIT', input.emisor.nit || '-'],
    ['NRC', input.emisor.nrc || '-'],
    ['Actividad económica', input.emisor.actividadEconomica || '-'],
    ['Dirección', input.emisor.direccion || '-'],
    ['Teléfono', input.emisor.telefono || '-'],
    ['Correo electrónico', input.emisor.correo || '-'],
    ['Nombre Comercial', input.emisor.nombreComercial || '-'],
  ]);

  drawPartyRows(padX + cardW + cardGap, y, [
    ['Nombre', input.receptor.nombre || 'Consumidor Final'],
    ['NIT', input.receptor.nit || '-'],
    ['NRC', input.receptor.nrc || '-'],
    ['Actividad económica', input.receptor.actividadEconomica || '-'],
    ['Dirección', input.receptor.direccion || '-'],
    ['Teléfono', input.receptor.telefono || '-'],
    ['Correo electrónico', input.receptor.correo || '-'],
  ]);

  y -= cardH + 11;

  // --- 1) VENTA POR CUENTA DE TERCEROS ---
  drawTextCenter(page, 'VENTA POR CUENTA DE TERCEROS', pageWidth / 2, y, 7.2, fontBold, ink);
  y -= 4;
  const thirdH = 20;
  drawRoundedRectPath(page, padX, y - thirdH, contentW, thirdH, 8, lineCol, 0.7);
  page.drawText('NIT:', { x: padX + 24, y: y - 13, size: 6.8, font: fontBold, color: ink });
  page.drawText(safePdfText(input.ventaTercero?.nit || '-', 32), {
    x: padX + 54,
    y: y - 13,
    size: 6.8,
    font: fontRegular,
    color: ink,
  });
  page.drawText('Nombre del Tercero:', { x: padX + contentW * 0.44, y: y - 13, size: 6.8, font: fontBold, color: ink });
  page.drawText(safePdfText(input.ventaTercero?.nombre || '-', 45), {
    x: padX + contentW * 0.44 + 78,
    y: y - 13,
    size: 6.8,
    font: fontRegular,
    color: ink,
  });
  y -= thirdH + 11;

  // --- 2) DOCUMENTOS RELACIONADOS ---
  drawTextCenter(page, 'DOCUMENTOS RELACIONADOS', pageWidth / 2, y, 7.2, fontBold, ink);
  y -= 4;
  const relCols = [contentW * 0.34, contentW * 0.34, contentW * 0.32];
  const drawMiniTable = (
    headers: string[],
    colWidths: number[],
    rowsData: string[][]
  ) => {
    const hdrH = 14;
    let cx = padX;
    headers.forEach((h, i) => {
      page.drawRectangle({
        x: cx,
        y: y - hdrH,
        width: colWidths[i],
        height: hdrH,
        color: headerShade,
        borderColor: lineCol,
        borderWidth: 0.65,
      });
      drawTextCenter(page, h, cx + colWidths[i] / 2, y - 10, 6.6, fontBold, ink);
      cx += colWidths[i];
    });
    y -= hdrH;
    const rowsToDraw = rowsData.length > 0 ? rowsData.slice(0, 2) : [headers.map(() => '-')];
    for (const r of rowsToDraw) {
      const rh = 13;
      let rx = padX;
      r.forEach((cell, i) => {
        page.drawRectangle({
          x: rx,
          y: y - rh,
          width: colWidths[i],
          height: rh,
          borderColor: lineCol,
          borderWidth: 0.65,
        });
        drawTextCenter(page, cell || '-', rx + colWidths[i] / 2, y - 9.5, 6.5, fontRegular, ink);
        rx += colWidths[i];
      });
      y -= rh;
    }
  };

  drawMiniTable(
    ['Tipo de Documento', 'N° de Documento', 'Fecha de Documento'],
    relCols,
    (input.documentosRelacionados || []).map((d) => [d.tipo || '-', d.numero || '-', d.fecha || '-'])
  );
  y -= 10;

  // --- 3) OTROS DOCUMENTOS ASOCIADOS ---
  drawTextCenter(page, 'OTROS DOCUMENTOS ASOCIADOS', pageWidth / 2, y, 7.2, fontBold, ink);
  y -= 4;
  drawMiniTable(
    ['Identificación del documento', 'Descripción'],
    [contentW * 0.36, contentW * 0.64],
    (input.otrosDocumentos || []).map((d) => [d.id || '-', d.descripcion || '-'])
  );
  y -= 8;

  // --- TABLA PRINCIPAL DE ÍTEMS (11 COLUMNAS EXACTAS OFICIALES MH VER. 2) ---
  // Suma total = 544 pt (contentW = 612 - 68 = 544)
  const colDefs = [
    { key: 'num', label: ['N°'], w: 20, align: 'center' as const },
    { key: 'qty', label: ['Cantidad'], w: 36, align: 'right' as const },
    { key: 'unit', label: ['Unidad'], w: 36, align: 'center' as const },
    { key: 'code', label: ['Código'], w: 50, align: 'center' as const },
    { key: 'desc', label: ['Descripción'], w: 122, align: 'left' as const },
    { key: 'price', label: ['Precio', 'Unitario'], w: 46, align: 'right' as const },
    { key: 'disc', label: ['Descuento', 'por Ítem'], w: 44, align: 'right' as const },
    { key: 'noaf', label: ['Otros Montos', 'No Afectos'], w: 46, align: 'right' as const },
    { key: 'nosuj', label: ['Ventas No', 'Sujetas'], w: 48, align: 'right' as const },
    { key: 'exen', label: ['Ventas', 'Exentas'], w: 46, align: 'right' as const },
    { key: 'grav', label: ['Ventas', 'Gravadas'], w: 50, align: 'right' as const },
  ];

  const drawItemsHeader = (target: PDFPage, startY: number) => {
    const hdrH = 22;
    let cx = padX;
    for (const c of colDefs) {
      target.drawRectangle({
        x: cx,
        y: startY - hdrH,
        width: c.w,
        height: hdrH,
        color: accentCol,
        borderColor: accentCol,
        borderWidth: 0.65,
      });
      if (c.label.length === 1) {
        drawTextCenter(target, c.label[0], cx + c.w / 2, startY - 13.5, 6.3, fontBold, white);
      } else {
        drawTextCenter(target, c.label[0], cx + c.w / 2, startY - 9.5, 6.0, fontBold, white);
        drawTextCenter(target, c.label[1], cx + c.w / 2, startY - 17.5, 6.0, fontBold, white);
      }
      cx += c.w;
    }
    return startY - hdrH;
  };

  y = drawItemsHeader(page, y);

  let sumNoSuj = 0;
  let sumExentas = 0;
  let sumGravadas = 0;
  let sumNoAfectos = 0;

  const items = Array.isArray(input.items) ? input.items : [];
  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const qty = Number(it.quantity || 0);
    const price = Number(it.price || 0);
    const disc = Number(it.discount || 0);
    const noAfecto = Number(it.noAfecto || 0);
    const vNoSuj = Number(it.ventaNoSuj || 0);
    const vExen = Number(it.ventaExenta || 0);
    const vGrav =
      it.ventaGravada !== undefined
        ? Number(it.ventaGravada)
        : vNoSuj === 0 && vExen === 0
        ? it.total !== undefined
          ? Number(it.total)
          : qty * price - disc
        : 0;

    sumNoSuj += vNoSuj;
    sumExentas += vExen;
    sumGravadas += vGrav;
    sumNoAfectos += noAfecto;

    const descLines = wrapText(it.name || 'Producto / Servicio', fontRegular, 6.4, colDefs[4].w - 6).slice(0, 3);
    const rowH = Math.max(14, descLines.length * 8.5 + 5);

    if (y - rowH < 175) {
      page = createFramedPage();
      y = frameY + frameH - 30;
      y = drawItemsHeader(page, y);
    }

    const rowValues = [
      String(idx + 1),
      qty.toFixed(2),
      it.unit || 'Unidad',
      it.sku || '-',
      '', // desc dibujado multilínea
      price.toFixed(2),
      disc.toFixed(2),
      noAfecto.toFixed(2),
      vNoSuj.toFixed(2),
      vExen.toFixed(2),
      vGrav.toFixed(2),
    ];

    let cx = padX;
    const isEvenRow = idx % 2 === 1;
    colDefs.forEach((c, cIdx) => {
      page.drawRectangle({
        x: cx,
        y: y - rowH,
        width: c.w,
        height: rowH,
        color: isEvenRow ? zebraShade : undefined,
        borderColor: lineCol,
        borderWidth: 0.55,
      });
      if (cIdx === 4) {
        descLines.forEach((ln, lIdx) => {
          page.drawText(ln, {
            x: cx + 3,
            y: y - 9.5 - lIdx * 8.5,
            size: 6.4,
            font: fontRegular,
            color: ink,
          });
        });
      } else if (c.align === 'center') {
        drawTextCenter(page, rowValues[cIdx], cx + c.w / 2, y - 9.5, 6.3, fontRegular, ink);
      } else if (c.align === 'right') {
        drawTextRight(page, rowValues[cIdx], cx + c.w - 3, y - 9.5, 6.3, fontRegular, ink);
      } else {
        page.drawText(safePdfText(rowValues[cIdx], 40), {
          x: cx + 3,
          y: y - 9.5,
          size: 6.3,
          font: fontRegular,
          color: ink,
        });
      }
      cx += c.w;
    });

    y -= rowH;
  }

  // --- BLOQUE DE TOTALES OFICIAL ALINEADO A LA DERECHA (BAJO LAS ÚLTIMAS 5 COLUMNAS) ---
  const totalOp = Number(input.total || sumNoSuj + sumExentas + sumGravadas);
  const sumatoriaVentas = Number((sumNoSuj + sumExentas + sumGravadas || totalOp).toFixed(2));
  const descGlobNoSuj = Number(input.descuentoGlobalNoSuj || 0);
  const descGlobExen = Number(input.descuentoGlobalExentas || 0);
  const descGlobGrav = Number(input.descuentoGlobalGravadas || 0);
  const subTotalVal =
    input.subtotal !== undefined
      ? Number(input.subtotal)
      : Number(Math.max(0, sumatoriaVentas - descGlobNoSuj - descGlobExen - descGlobGrav).toFixed(2));
  const ivaVal = Number(input.iva || 0);
  const ivaRet = Number(input.ivaRetenido || 0);
  const otrosNoAfTotal = Number(input.otrosMontosNoAfectos ?? sumNoAfectos);
  const totalPagarVal =
    input.totalPagar !== undefined
      ? Number(input.totalPagar)
      : Number(Math.max(0, totalOp - ivaRet + otrosNoAfTotal).toFixed(2));

  const totalsBlockHeight = (isCcf ? 11 : 10) * 13 + 50;
  if (y - totalsBlockHeight < frameY + 24) {
    page = createFramedPage();
    y = frameY + frameH - 30;
  }

  // Fila "Suma de Ventas:" con las 3 columnas finales (No Suj | Exentas | Gravadas)
  const startOfLast5X = padX + colDefs.slice(0, 6).reduce((s, c) => s + c.w, 0);
  const labelSpanW = colDefs[6].w + colDefs[7].w; // 90 pt
  const wNoSuj = colDefs[8].w;
  const wExen = colDefs[9].w;
  const wGrav = colDefs[10].w;
  const sumRowH = 13;

  // Celda label Suma de Ventas
  page.drawRectangle({ x: startOfLast5X, y: y - sumRowH, width: labelSpanW, height: sumRowH, borderColor: lineCol, borderWidth: 0.65 });
  drawTextRight(page, 'Suma de Ventas:', startOfLast5X + labelSpanW - 3, y - 9.5, 6.4, fontBold, ink);
  // 3 celdas numéricas
  page.drawRectangle({ x: startOfLast5X + labelSpanW, y: y - sumRowH, width: wNoSuj, height: sumRowH, borderColor: lineCol, borderWidth: 0.65 });
  drawTextRight(page, sumNoSuj.toFixed(2), startOfLast5X + labelSpanW + wNoSuj - 3, y - 9.5, 6.4, fontRegular, ink);
  page.drawRectangle({ x: startOfLast5X + labelSpanW + wNoSuj, y: y - sumRowH, width: wExen, height: sumRowH, borderColor: lineCol, borderWidth: 0.65 });
  drawTextRight(page, sumExentas.toFixed(2), startOfLast5X + labelSpanW + wNoSuj + wExen - 3, y - 9.5, 6.4, fontRegular, ink);
  page.drawRectangle({ x: startOfLast5X + labelSpanW + wNoSuj + wExen, y: y - sumRowH, width: wGrav, height: sumRowH, borderColor: lineCol, borderWidth: 0.65 });
  drawTextRight(page, (sumGravadas || totalOp).toFixed(2), padX + contentW - 3, y - 9.5, 6.4, fontRegular, ink);
  y -= sumRowH;

  // Filas de resumen apiladas (Label ocupa columnas 6..9, Valor ocupa columna 10)
  const summaryRows: Array<[string, number, boolean?]> = [
    ['Sumatoria de ventas:', sumatoriaVentas],
    ['Descuento global a ventas no sujetas:', descGlobNoSuj],
    ['Descuento global a ventas exentas:', descGlobExen],
    ['Descuento global a ventas gravadas:', descGlobGrav],
    ['Sub-Total:', subTotalVal],
    ...(isCcf ? ([['Impuesto al Valor Agregado 13%:', ivaVal]] as Array<[string, number, boolean?]>) : []),
    ['IVA Retenido:', ivaRet],
    ['Monto Total de la Operación:', totalOp],
    ['Total Otros Montos No Afectos:', otrosNoAfTotal],
    ['Total a Pagar:', totalPagarVal, true],
  ];

  const sumLblW = labelSpanW + wNoSuj + wExen;
  for (const [lbl, val, isBoldRow] of summaryRows) {
    const rh = isBoldRow ? 15 : 13;
    page.drawRectangle({
      x: startOfLast5X,
      y: y - rh,
      width: sumLblW,
      height: rh,
      color: isBoldRow ? accentCol : undefined,
      borderColor: isBoldRow ? accentCol : lineCol,
      borderWidth: 0.65,
    });
    page.drawRectangle({
      x: startOfLast5X + sumLblW,
      y: y - rh,
      width: wGrav,
      height: rh,
      color: isBoldRow ? accentCol : undefined,
      borderColor: isBoldRow ? accentCol : lineCol,
      borderWidth: 0.65,
    });
    drawTextRight(
      page,
      lbl,
      startOfLast5X + sumLblW - 4,
      y - (isBoldRow ? 10.5 : 9.5),
      isBoldRow ? 6.8 : 6.4,
      isBoldRow ? fontBold : fontRegular,
      isBoldRow ? white : ink
    );
    drawTextRight(
      page,
      val.toFixed(2),
      padX + contentW - 3,
      y - (isBoldRow ? 10.5 : 9.5),
      isBoldRow ? 7.0 : 6.5,
      isBoldRow ? fontBold : fontRegular,
      isBoldRow ? white : ink
    );
    y -= rh;
  }

  y -= 8;

  // --- CAJA INFERIOR REDONDEADA: VALOR EN LETRAS, CONDICIÓN Y OBSERVACIONES ---
  const footBoxH = 44;
  drawRoundedRectPath(page, padX, y - footBoxH, contentW, footBoxH, 10, accentBorder, 0.8);

  const letrasFinal = safePdfText(
    input.totalLetras || amountToSpanishWordsPdf(totalPagarVal),
    110
  );
  const letrasLines = wrapText(letrasFinal, fontRegular, 6.6, contentW * 0.4).slice(0, 2);
  drawTextRight(page, 'Valor en Letras:', padX + 92, y - 13, 6.7, fontBold, ink);
  letrasLines.forEach((ln, idx) => {
    page.drawText(ln, { x: padX + 97, y: y - 13 - idx * 8.5, size: 6.6, font: fontRegular, color: ink });
  });

  const condLabel =
    input.condicionOperacion ||
    (String(input.paymentMethod || '').toLowerCase().includes('cr') ? 'Crédito' : 'Contado');
  drawTextRight(page, 'Condición de la Operación:', padX + contentW * 0.76, y - 13, 6.7, fontBold, ink);
  page.drawText(safePdfText(condLabel, 28), {
    x: padX + contentW * 0.76 + 6,
    y: y - 13,
    size: 6.7,
    font: fontRegular,
    color: ink,
  });

  drawTextRight(page, 'Observaciones:', padX + 92, y - 34, 6.7, fontBold, ink);
  page.drawText(safePdfText(input.note || '-', 95), {
    x: padX + 97,
    y: y - 34,
    size: 6.6,
    font: fontRegular,
    color: muted,
  });

  // Numeración de páginas "Página X de Y" y sello discreto NexWay
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.drawText('NexWay ERP · Representación Gráfica DTE Ver. 2', {
      x: frameX + 12,
      y: frameY + 8,
      size: 6.4,
      font: fontRegular,
      color: muted,
    });
    drawTextRight(
      p,
      `Página ${idx + 1} de ${totalPages}`,
      frameX + frameW - 10,
      frameY + 8,
      7.2,
      fontBold,
      accentCol
    );
  });

  return pdfDoc.save();
}

function formatMhAddress(dir: any): string {
  if (!dir) return '-';
  if (typeof dir === 'string') return dir;
  const parts = [dir.complemento, dir.municipio, dir.departamento].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : '-';
}

/**
 * Genera el PDF oficial Ver. 2 del Ministerio de Hacienda al vuelo directamente desde un `payload_json`
 * (usado en Bandeja DTE de Compras cuando no hay PDF en Storage o para representación gráfica oficial).
 */
export async function generateDtePdfFromPayloadJson(
  payloadJson: Record<string, any>,
  fallbackFilename = 'DTE.json'
): Promise<Uint8Array> {
  const parsed = parseHaciendaDteObject(payloadJson, fallbackFilename);
  const ident = payloadJson?.identificacion || {};
  const emisor = payloadJson?.emisor || {};
  const receptor = payloadJson?.receptor || payloadJson?.sujetoExcluido || {};
  const resumen = payloadJson?.resumen || {};
  const cuerpo = Array.isArray(payloadJson?.cuerpoDocumento) ? payloadJson.cuerpoDocumento : [];

  const tipoDte = String(ident.tipoDte || parsed?.tipo_dte || '01').padStart(2, '0');
  const modeloLabel = Number(ident.tipoModelo) === 2 ? 'Diferido' : 'Previo';
  const transLabel = Number(ident.tipoOperacion) === 2 ? 'Contingencia' : 'Normal';
  const condOp =
    Number(resumen.condicionOperacion) === 2
      ? 'Crédito'
      : Number(resumen.condicionOperacion) === 3
      ? 'Otro'
      : 'Contado';

  const mappedItems = cuerpo.map((it: any, idx: number) => {
    const uCode = Number(it.uniMedida || 59);
    const qty = Number(it.cantidad || 0);
    const price = Number(it.precioUni || 0);
    return {
      sku: String(it.codigo || '-'),
      name: String(it.descripcion || `Ítem ${idx + 1}`),
      unit: MH_UNIT_MAP[uCode] || 'Unidad',
      quantity: qty,
      price,
      discount: Number(it.montoDescu || 0),
      noAfecto: Number(it.noGravado || 0),
      ventaNoSuj: Number(it.ventaNoSuj || 0),
      ventaExenta: Number(it.ventaExenta || 0),
      ventaGravada:
        it.ventaGravada !== undefined
          ? Number(it.ventaGravada)
          : it.compra !== undefined
          ? Number(it.compra)
          : Number((qty * price).toFixed(2)),
    };
  });

  const relDocs = Array.isArray(payloadJson?.documentoRelacionado)
    ? payloadJson.documentoRelacionado.map((d: any) => ({
        tipo: String(d.tipoDocumento || '-'),
        numero: String(d.numeroDocumento || '-'),
        fecha: String(d.fechaEmision || '-'),
      }))
    : [];

  const otherDocs = Array.isArray(payloadJson?.otrosDocumentos)
    ? payloadJson.otrosDocumentos.map((d: any) => ({
        id: String(d.codDocAsociado || d.identificacion || '-'),
        descripcion: String(d.descDocumento || d.detalleDocumento || '-'),
      }))
    : [];

  const obsText = Array.isArray(payloadJson?.apendice)
    ? payloadJson.apendice
        .map((a: any) => `${a.etiqueta || a.campo || ''}: ${a.valor || ''}`.trim())
        .filter(Boolean)
        .join(' · ')
    : String(payloadJson?.extension?.observaciones || '-');

  return generateDtePdfBuffer({
    docCategory: 'COMPRA_DTE',
    tipoDte,
    docTypeLabel: getDteTypeLabel(tipoDte),
    correlative: parsed?.documento_numero || String(ident.numeroControl || fallbackFilename),
    numeroControl: String(ident.numeroControl || parsed?.documento_numero || ''),
    codigoGeneracion: String(ident.codigoGeneracion || parsed?.codigo_generacion || ''),
    selloRecepcion: parsed?.sello_recepcion || String(payloadJson?.selloRecibido || payloadJson?.responseMH?.selloRecibido || ''),
    fechaEmision: String(ident.fecEmi || parsed?.fecha_emision || new Date().toISOString().slice(0, 10)),
    horaEmision: String(ident.horEmi || ''),
    ambiente: String(ident.ambiente || '00'),
    modeloFacturacion: modeloLabel,
    tipoTransmision: transLabel,
    emisor: {
      nombre: String(emisor.nombre || parsed?.proveedor_nombre || '-'),
      nombreComercial: String(emisor.nombreComercial || '-'),
      nit: String(emisor.nit || parsed?.proveedor_nit || '-'),
      nrc: String(emisor.nrc || parsed?.proveedor_nrc || '-'),
      actividadEconomica: String(emisor.descActividad || '-'),
      direccion: formatMhAddress(emisor.direccion),
      telefono: String(emisor.telefono || '-'),
      correo: String(emisor.correo || '-'),
    },
    receptor: {
      nombre: String(receptor.nombre || parsed?.receptor_nombre || '-'),
      nit: String(receptor.nit || receptor.numDocumento || parsed?.receptor_nit || '-'),
      nrc: String(receptor.nrc || '-'),
      actividadEconomica: String(receptor.descActividad || '-'),
      direccion: formatMhAddress(receptor.direccion),
      telefono: String(receptor.telefono || '-'),
      correo: String(receptor.correo || '-'),
    },
    ventaTercero: payloadJson?.ventaTercero
      ? { nit: payloadJson.ventaTercero.nit, nombre: payloadJson.ventaTercero.nombre }
      : null,
    documentosRelacionados: relDocs,
    otrosDocumentos: otherDocs,
    items: mappedItems,
    subtotal: Number(resumen.subTotal ?? resumen.subTotalVentas ?? parsed?.subtotal ?? 0),
    iva: Number(parsed?.iva ?? 0),
    ivaRetenido: Number(resumen.ivaRete1 ?? resumen.reteRenta ?? 0),
    descuentoGlobalNoSuj: Number(resumen.descuNoSuj ?? 0),
    descuentoGlobalExentas: Number(resumen.descuExenta ?? 0),
    descuentoGlobalGravadas: Number(resumen.descuGravada ?? 0),
    otrosMontosNoAfectos: Number(resumen.totalNoGravado ?? 0),
    total: Number(resumen.montoTotalOperacion ?? parsed?.total ?? 0),
    totalPagar: Number(resumen.totalPagar ?? resumen.montoTotalOperacion ?? parsed?.total ?? 0),
    totalLetras: resumen.totalLetras ? String(resumen.totalLetras) : undefined,
    condicionOperacion: condOp,
    note: obsText || '-',
  });
}
