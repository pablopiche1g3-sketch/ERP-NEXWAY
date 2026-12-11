import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { getDteTypeLabel, parseHaciendaDteObject } from './dte-parser';

export interface DtePdfInput {
  docCategory?: 'DTE_VENTA' | 'COTIZACION' | 'ESTADO_CUENTA' | 'COMPRA_DTE' | 'OTRO';
  docTypeLabel: string;
  correlative: string;
  codigoGeneracion?: string;
  selloRecepcion?: string;
  fechaEmision: string;
  ambiente?: string;
  emisor: {
    nombre: string;
    nombreComercial?: string;
    nit?: string;
    nrc?: string;
    direccion?: string;
    telefono?: string;
    correo?: string;
  };
  receptor: {
    nombre: string;
    nit?: string;
    nrc?: string;
    correo?: string;
  };
  items: Array<{
    sku?: string;
    name: string;
    quantity: number;
    price: number;
    total?: number;
  }>;
  subtotal?: number;
  iva?: number;
  total: number;
  paymentMethod?: string;
  note?: string;
  accentHex?: string;
}

/**
 * Limpia cualquier carácter fuera del rango WinAnsi (ISO-8859-1 / cp1252)
 * para que StandardFonts de pdf-lib nunca lance errores de codificación con emojis o símbolos raros.
 */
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

function parseHexToRgb(hex?: string) {
  const clean = String(hex || '#1e1b4b').replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return rgb(r, g, b);
  }
  return rgb(0.118, 0.106, 0.294); // #1e1b4b
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const clean = safePdfText(text, 400);
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

/**
 * Genera un PDF binario real (.pdf) 100% en servidor (Node.js / Firebase App Hosting)
 * sin dependencias nativas ni Chrome headless.
 */
export async function generateDtePdfBuffer(input: DtePdfInput): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(safePdfText(`${input.docTypeLabel} ${input.correlative}`, 100));
  pdfDoc.setAuthor(safePdfText(input.emisor.nombreComercial || input.emisor.nombre, 80));
  pdfDoc.setCreator('ERP-NEXWAY');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const accent = parseHexToRgb(input.accentHex);
  const darkText = rgb(0.06, 0.09, 0.16);
  const mutedText = rgb(0.39, 0.45, 0.55);
  const borderColor = rgb(0.84, 0.87, 0.91);
  const softBg = rgb(0.96, 0.97, 0.99);

  const pageWidth = 612; // Letter width (pt)
  const pageHeight = 792; // Letter height (pt)
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;

  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 40;

  // --- ENCABEZADO DE MARCA ---
  const headerHeight = 78;
  page.drawRectangle({
    x: marginX,
    y: y - headerHeight,
    width: contentWidth,
    height: headerHeight,
    color: accent,
  });

  const companyTitle = safePdfText(input.emisor.nombreComercial || input.emisor.nombre || 'ERP NEXWAY', 60);
  page.drawText(companyTitle, {
    x: marginX + 16,
    y: y - 26,
    size: 15,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  const emisorLine1 = [
    input.emisor.nombre && input.emisor.nombre !== input.emisor.nombreComercial ? input.emisor.nombre : '',
    input.emisor.nit ? `NIT: ${input.emisor.nit}` : '',
    input.emisor.nrc ? `NRC: ${input.emisor.nrc}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  if (emisorLine1) {
    page.drawText(safePdfText(emisorLine1, 88), {
      x: marginX + 16,
      y: y - 43,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.9, 0.93, 1),
    });
  }

  const emisorLine2 = [input.emisor.direccion, input.emisor.telefono, input.emisor.correo]
    .filter(Boolean)
    .join('  |  ');
  if (emisorLine2) {
    page.drawText(safePdfText(emisorLine2, 92), {
      x: marginX + 16,
      y: y - 58,
      size: 8,
      font: fontRegular,
      color: rgb(0.84, 0.88, 0.98),
    });
  }

  // Etiqueta del documento arriba a la derecha
  const docBadge = safePdfText(input.docTypeLabel, 42);
  const badgeW = fontBold.widthOfTextAtSize(docBadge, 9.5);
  page.drawText(docBadge, {
    x: marginX + contentWidth - badgeW - 14,
    y: y - 25,
    size: 9.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  const correlText = safePdfText(input.correlative, 38);
  const correlW = fontRegular.widthOfTextAtSize(correlText, 8.5);
  page.drawText(correlText, {
    x: marginX + contentWidth - correlW - 14,
    y: y - 40,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.9, 0.93, 1),
  });

  y -= headerHeight + 14;

  // --- BLOQUE METADATA FISCAL + RECEPTOR (2 COLUMNAS) ---
  const boxHeight = 82;
  const colGap = 12;
  const colW = (contentWidth - colGap) / 2;

  // Columna Izquierda: Receptor
  page.drawRectangle({
    x: marginX,
    y: y - boxHeight,
    width: colW,
    height: boxHeight,
    color: softBg,
    borderColor,
    borderWidth: 0.8,
  });
  page.drawText('RECEPTOR / CLIENTE', {
    x: marginX + 10,
    y: y - 16,
    size: 7.5,
    font: fontBold,
    color: accent,
  });
  page.drawText(safePdfText(input.receptor.nombre || 'Consumidor Final', 44), {
    x: marginX + 10,
    y: y - 31,
    size: 9.5,
    font: fontBold,
    color: darkText,
  });
  const recMeta1 = [
    input.receptor.nit ? `NIT/DUI: ${input.receptor.nit}` : '',
    input.receptor.nrc ? `NRC: ${input.receptor.nrc}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (recMeta1) {
    page.drawText(safePdfText(recMeta1, 48), {
      x: marginX + 10,
      y: y - 46,
      size: 8,
      font: fontRegular,
      color: mutedText,
    });
  }
  if (input.receptor.correo) {
    page.drawText(safePdfText(`Correo: ${input.receptor.correo}`, 48), {
      x: marginX + 10,
      y: y - 60,
      size: 8,
      font: fontRegular,
      color: mutedText,
    });
  }
  if (input.paymentMethod) {
    page.drawText(safePdfText(`Condición / Pago: ${input.paymentMethod}`, 48), {
      x: marginX + 10,
      y: y - 73,
      size: 8,
      font: fontRegular,
      color: mutedText,
    });
  }

  // Columna Derecha: Datos Fiscales DTE
  const rightX = marginX + colW + colGap;
  page.drawRectangle({
    x: rightX,
    y: y - boxHeight,
    width: colW,
    height: boxHeight,
    color: softBg,
    borderColor,
    borderWidth: 0.8,
  });
  page.drawText('DATOS DE CONTROL DTE', {
    x: rightX + 10,
    y: y - 16,
    size: 7.5,
    font: fontBold,
    color: accent,
  });
  page.drawText(safePdfText(`Fecha Emisión: ${input.fechaEmision}`, 48), {
    x: rightX + 10,
    y: y - 31,
    size: 8,
    font: fontRegular,
    color: darkText,
  });
  if (input.codigoGeneracion) {
    page.drawText(safePdfText(`Cód. Generación: ${input.codigoGeneracion}`, 48), {
      x: rightX + 10,
      y: y - 45,
      size: 7.3,
      font: fontRegular,
      color: mutedText,
    });
  }
  if (input.selloRecepcion) {
    page.drawText(safePdfText(`Sello MH: ${input.selloRecepcion}`, 48), {
      x: rightX + 10,
      y: y - 59,
      size: 7.3,
      font: fontRegular,
      color: mutedText,
    });
  }
  const ambText =
    input.ambiente === '01'
      ? 'Ambiente: 01 (Producción MH)'
      : input.ambiente === '00'
      ? 'Ambiente: 00 (Pruebas / Sandbox MH)'
      : 'Documento Electrónico ERP-NEXWAY';
  page.drawText(safePdfText(ambText, 48), {
    x: rightX + 10,
    y: y - 73,
    size: 7.5,
    font: fontBold,
    color: accent,
  });

  y -= boxHeight + 16;

  // --- TABLA DE ÍTEMS ---
  const drawTableHeader = (targetPage: PDFPage, startY: number) => {
    targetPage.drawRectangle({
      x: marginX,
      y: startY - 22,
      width: contentWidth,
      height: 22,
      color: rgb(0.93, 0.95, 0.98),
      borderColor,
      borderWidth: 0.8,
    });
    targetPage.drawText('#', { x: marginX + 8, y: startY - 15, size: 8, font: fontBold, color: darkText });
    targetPage.drawText('DESCRIPCIÓN', { x: marginX + 34, y: startY - 15, size: 8, font: fontBold, color: darkText });
    targetPage.drawText('CANT.', { x: marginX + 345, y: startY - 15, size: 8, font: fontBold, color: darkText });
    targetPage.drawText('P. UNIT', { x: marginX + 402, y: startY - 15, size: 8, font: fontBold, color: darkText });
    targetPage.drawText('TOTAL', { x: marginX + 468, y: startY - 15, size: 8, font: fontBold, color: darkText });
    return startY - 22;
  };

  y = drawTableHeader(page, y);

  const items = Array.isArray(input.items) ? input.items : [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const descLabel = it.sku ? `[${it.sku}] ${it.name}` : it.name;
    const descLines = wrapText(descLabel, fontRegular, 8.2, 295).slice(0, 3);
    const rowH = Math.max(20, descLines.length * 11 + 8);

    if (y - rowH < 120) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - 44;
      y = drawTableHeader(page, y);
    }

    if (i % 2 === 1) {
      page.drawRectangle({
        x: marginX,
        y: y - rowH,
        width: contentWidth,
        height: rowH,
        color: rgb(0.985, 0.99, 1),
      });
    }

    page.drawLine({
      start: { x: marginX, y: y - rowH },
      end: { x: marginX + contentWidth, y: y - rowH },
      thickness: 0.5,
      color: borderColor,
    });

    const textY = y - 13;
    page.drawText(String(i + 1), { x: marginX + 8, y: textY, size: 8, font: fontRegular, color: mutedText });
    descLines.forEach((line, lIdx) => {
      page.drawText(line, {
        x: marginX + 34,
        y: textY - lIdx * 11,
        size: 8.2,
        font: fontRegular,
        color: darkText,
      });
    });

    const qtyStr = Number(it.quantity || 0).toFixed(2).replace(/\.00$/, '');
    const priceStr = `$${Number(it.price || 0).toFixed(2)}`;
    const lineTotal =
      it.total !== undefined
        ? Number(it.total)
        : Number(it.price || 0) * Number(it.quantity || 0);
    const totalStr = `$${lineTotal.toFixed(2)}`;

    page.drawText(qtyStr, { x: marginX + 345, y: textY, size: 8.2, font: fontRegular, color: darkText });
    page.drawText(priceStr, { x: marginX + 402, y: textY, size: 8.2, font: fontRegular, color: darkText });
    page.drawText(totalStr, { x: marginX + 468, y: textY, size: 8.2, font: fontBold, color: darkText });

    y -= rowH;
  }

  if (items.length === 0) {
    page.drawText('Sin líneas detalladas registradas en el documento.', {
      x: marginX + 12,
      y: y - 16,
      size: 8.5,
      font: fontRegular,
      color: mutedText,
    });
    y -= 26;
  }

  // --- BLOQUE TOTALES ---
  y -= 14;
  if (y < 110) {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    y = pageHeight - 60;
  }

  const totalVal = Number(input.total || 0);
  const subtotalVal = input.subtotal !== undefined ? Number(input.subtotal) : totalVal / 1.13;
  const ivaVal = input.iva !== undefined ? Number(input.iva) : Math.max(0, totalVal - subtotalVal);

  const totalsBoxW = 215;
  const totalsX = marginX + contentWidth - totalsBoxW;
  const totalsH = 66;
  page.drawRectangle({
    x: totalsX,
    y: y - totalsH,
    width: totalsBoxW,
    height: totalsH,
    color: softBg,
    borderColor,
    borderWidth: 0.9,
  });

  page.drawText('Subtotal Gravado:', { x: totalsX + 12, y: y - 18, size: 8.5, font: fontRegular, color: mutedText });
  page.drawText(`$${subtotalVal.toFixed(2)}`, { x: totalsX + 140, y: y - 18, size: 8.5, font: fontBold, color: darkText });

  page.drawText('IVA (13%):', { x: totalsX + 12, y: y - 34, size: 8.5, font: fontRegular, color: mutedText });
  page.drawText(`$${ivaVal.toFixed(2)}`, { x: totalsX + 140, y: y - 34, size: 8.5, font: fontBold, color: darkText });

  page.drawLine({
    start: { x: totalsX + 10, y: y - 42 },
    end: { x: totalsX + totalsBoxW - 10, y: y - 42 },
    thickness: 0.8,
    color: borderColor,
  });

  page.drawText('TOTAL USD:', { x: totalsX + 12, y: y - 57, size: 10.5, font: fontBold, color: accent });
  page.drawText(`$${totalVal.toFixed(2)}`, { x: totalsX + 132, y: y - 57, size: 11, font: fontBold, color: accent });

  // Nota opcional a la izquierda de los totales
  if (input.note) {
    const noteLines = wrapText(input.note, fontRegular, 8, contentWidth - totalsBoxW - 22).slice(0, 4);
    noteLines.forEach((line, idx) => {
      page.drawText(line, {
        x: marginX + 4,
        y: y - 16 - idx * 11,
        size: 8,
        font: fontRegular,
        color: mutedText,
      });
    });
  }

  // --- PIE DE PÁGINA ---
  page.drawLine({
    start: { x: marginX, y: 48 },
    end: { x: marginX + contentWidth, y: 48 },
    thickness: 0.6,
    color: borderColor,
  });
  page.drawText(
    safePdfText(
      `Representación gráfica generada por ERP-NEXWAY · ${input.correlative} · Documento electrónico válido junto a su archivo JSON.`,
      115
    ),
    {
      x: marginX,
      y: 34,
      size: 7.5,
      font: fontRegular,
      color: mutedText,
    }
  );

  return pdfDoc.save();
}

/**
 * Genera el PDF visual al vuelo directamente desde un `payload_json` de Hacienda
 * (útil cuando la empresa no tiene Storage habilitado o el proveedor omitió el PDF).
 */
export async function generateDtePdfFromPayloadJson(
  payloadJson: Record<string, any>,
  fallbackFilename = 'DTE.json'
): Promise<Uint8Array> {
  const parsed = parseHaciendaDteObject(payloadJson, fallbackFilename);
  const ident = payloadJson?.identificacion || {};
  const emisor = payloadJson?.emisor || {};
  const receptor = payloadJson?.receptor || payloadJson?.sujetoExcluido || {};

  if (!parsed) {
    return generateDtePdfBuffer({
      docCategory: 'COMPRA_DTE',
      docTypeLabel: getDteTypeLabel(ident.tipoDte),
      correlative: String(ident.numeroControl || fallbackFilename),
      codigoGeneracion: String(ident.codigoGeneracion || ''),
      fechaEmision: String(ident.fecEmi || new Date().toISOString().slice(0, 10)),
      ambiente: String(ident.ambiente || '00'),
      emisor: {
        nombre: String(emisor.nombre || 'Proveedor DTE'),
        nombreComercial: emisor.nombreComercial,
        nit: emisor.nit,
        nrc: emisor.nrc,
        correo: emisor.correo,
      },
      receptor: {
        nombre: String(receptor.nombre || 'Receptor'),
        nit: receptor.nit,
        nrc: receptor.nrc,
        correo: receptor.correo,
      },
      items: [],
      total: 0,
      note: 'Representación generada al vuelo desde JSON.',
    });
  }

  return generateDtePdfBuffer({
    docCategory: 'COMPRA_DTE',
    docTypeLabel: parsed.tipo_dte_label,
    correlative: parsed.documento_numero,
    codigoGeneracion: parsed.codigo_generacion,
    selloRecepcion: parsed.sello_recepcion || undefined,
    fechaEmision: `${parsed.fecha_emision}${parsed.hora_emision ? ` ${parsed.hora_emision}` : ''}`,
    ambiente: parsed.ambiente,
    emisor: {
      nombre: parsed.proveedor_nombre,
      nombreComercial: emisor.nombreComercial || parsed.proveedor_nombre,
      nit: parsed.proveedor_nit,
      nrc: parsed.proveedor_nrc,
      direccion: emisor.direccion?.complemento || '',
      telefono: emisor.telefono || '',
      correo: parsed.proveedor_correo,
    },
    receptor: {
      nombre: parsed.receptor_nombre,
      nit: parsed.receptor_nit,
      nrc: receptor.nrc || '',
      correo: receptor.correo || '',
    },
    items: parsed.items.map((it) => ({
      sku: it.codigo,
      name: it.descripcion,
      quantity: it.cantidad,
      price: it.precioUni,
      total: it.total,
    })),
    subtotal: parsed.subtotal,
    iva: parsed.iva,
    total: parsed.total,
    note: 'Representación visual generada al vuelo desde el JSON fiscal oficial (0 MB en Storage).',
  });
}
