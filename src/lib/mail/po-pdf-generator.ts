import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { FormalPurchaseOrder } from '@/lib/procurement-flow';

export interface PoPdfBrandingInput {
  companyName?: string;
  legalName?: string;
  nit?: string;
  nrc?: string;
  address?: string;
  phone?: string;
  email?: string;
}

function sanitizePdfText(input: any): string {
  return String(input ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = sanitizePdfText(text).split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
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
 * Genera un PDF ejecutivo, limpio y formal para la Orden de Compra (OC-YYYY-NNNN)
 * con diseño corporativo NexWay (distinto a una factura, con sello de aprobación PIN,
 * desglose Bodega/Sala y cláusula formal de respaldo ante errores del proveedor).
 */
export async function generateFormalPurchaseOrderPdfBuffer(
  po: FormalPurchaseOrder,
  branding: PoPdfBrandingInput
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612; // Letter
  const pageHeight = 792;
  const margin = 36;
  const contentW = pageWidth - margin * 2;

  const navy = rgb(0.06, 0.1, 0.2);
  const teal = rgb(0.05, 0.58, 0.53);
  const slate = rgb(0.35, 0.42, 0.52);
  const darkText = rgb(0.08, 0.11, 0.18);
  const borderGray = rgb(0.82, 0.86, 0.91);
  const lightBg = rgb(0.965, 0.975, 0.99);
  const zebraBg = rgb(0.98, 0.985, 0.995);
  const white = rgb(1, 1, 1);

  const companyName = sanitizePdfText(
    (branding.companyName || branding.legalName || 'ERP NEXWAY').replace(/TECNICOLOR/gi, 'ERP NEXWAY')
  );
  const companyMeta = sanitizePdfText(
    [
      branding.nit ? `NIT: ${branding.nit}` : '',
      branding.nrc ? `NRC: ${branding.nrc}` : '',
      branding.phone ? `Tel: ${branding.phone}` : '',
    ]
      .filter(Boolean)
      .join('  |  ')
  );
  const companyAddr = sanitizePdfText(branding.address || 'El Salvador, C.A.');

  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  // 1. BANNER CORPORATIVO SUPERIOR (NAVY + ACENTO TEAL)
  const headerH = 74;
  page.drawRectangle({
    x: margin,
    y: y - headerH,
    width: contentW,
    height: headerH,
    color: navy,
  });
  page.drawRectangle({
    x: margin,
    y: y - headerH,
    width: contentW,
    height: 4,
    color: teal,
  });

  // Izquierda: Datos de la empresa emisora
  page.drawText(companyName.toUpperCase().slice(0, 42), {
    x: margin + 16,
    y: y - 26,
    size: 14,
    font: fontBold,
    color: white,
  });
  if (companyMeta) {
    page.drawText(companyMeta.slice(0, 68), {
      x: margin + 16,
      y: y - 42,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.78, 0.85, 0.93),
    });
  }
  page.drawText(companyAddr.slice(0, 68), {
    x: margin + 16,
    y: y - 55,
    size: 8,
    font: fontRegular,
    color: rgb(0.68, 0.76, 0.86),
  });

  // Derecha: Identificador de Orden de Compra + Estado
  const poLabel = 'ORDEN DE COMPRA';
  const poLabelW = fontBold.widthOfTextAtSize(poLabel, 9);
  page.drawText(poLabel, {
    x: margin + contentW - 16 - poLabelW,
    y: y - 22,
    size: 9,
    font: fontBold,
    color: rgb(0.4, 0.9, 0.84),
  });

  const poNumTxt = sanitizePdfText(po.po_number);
  const poNumW = fontBold.widthOfTextAtSize(poNumTxt, 16);
  page.drawText(poNumTxt, {
    x: margin + contentW - 16 - poNumW,
    y: y - 42,
    size: 16,
    font: fontBold,
    color: white,
  });

  const statusTag = sanitizePdfText(`ESTADO: ${po.status}  |  ${po.origin_scope}`);
  const statusW = fontBold.widthOfTextAtSize(statusTag, 7.5);
  page.drawText(statusTag, {
    x: margin + contentW - 16 - statusW,
    y: y - 57,
    size: 7.5,
    font: fontBold,
    color: rgb(0.88, 0.94, 0.98),
  });

  y -= headerH + 14;

  // 2. TARJETAS GEMELAS: PROVEEDOR (IZQ) + ENTREGA & APROBACIÓN (DER)
  const cardGap = 12;
  const cardW = (contentW - cardGap) / 2;
  const cardH = 92;

  // Tarjeta izquierda: Proveedor
  page.drawRectangle({
    x: margin,
    y: y - cardH,
    width: cardW,
    height: cardH,
    color: lightBg,
    borderColor: borderGray,
    borderWidth: 1,
  });
  page.drawText('DATOS DEL PROVEEDOR', {
    x: margin + 10,
    y: y - 15,
    size: 8,
    font: fontBold,
    color: teal,
  });
  const supRows: Array<[string, string]> = [
    ['Proveedor:', po.supplier_name],
    ['NIT / Registro:', po.supplier_nit || '—'],
    ['Correo:', po.supplier_email || '—'],
    ['Teléfono / WA:', po.supplier_phone || '—'],
    ['Condición Pago:', po.payment_terms || 'Crédito 30 días'],
  ];
  let sy = y - 30;
  for (const [lbl, val] of supRows) {
    page.drawText(lbl, { x: margin + 10, y: sy, size: 8, font: fontBold, color: slate });
    page.drawText(sanitizePdfText(val).slice(0, 34), {
      x: margin + 78,
      y: sy,
      size: 8.2,
      font: fontRegular,
      color: darkText,
    });
    sy -= 12.5;
  }

  // Tarjeta derecha: Entrega y Aprobación PIN
  const rx = margin + cardW + cardGap;
  page.drawRectangle({
    x: rx,
    y: y - cardH,
    width: cardW,
    height: cardH,
    color: lightBg,
    borderColor: borderGray,
    borderWidth: 1,
  });
  page.drawText('ENTREGA Y CONTROL OFICIAL', {
    x: rx + 10,
    y: y - 15,
    size: 8,
    font: fontBold,
    color: teal,
  });
  const emDate = po.created_at ? new Date(po.created_at).toLocaleDateString('es-SV') : '—';
  const ctrlRows: Array<[string, string]> = [
    ['Entregar en:', po.destination_warehouse || 'Bodega Principal'],
    ['Fecha Emisión:', emDate],
    ['Fecha Esperada:', po.expected_date || 'A coordinar'],
    ['Aprobada (PIN):', po.approved_by ? `${po.approved_by}` : 'Pendiente PIN'],
    ['Canal Envío:', po.sent_channel ? `${po.sent_channel}` : 'Pendiente despacho'],
  ];
  let cy = y - 30;
  for (const [lbl, val] of ctrlRows) {
    page.drawText(lbl, { x: rx + 10, y: cy, size: 8, font: fontBold, color: slate });
    page.drawText(sanitizePdfText(val).slice(0, 34), {
      x: rx + 78,
      y: cy,
      size: 8.2,
      font: fontRegular,
      color: darkText,
    });
    cy -= 12.5;
  }

  y -= cardH + 14;

  // 3. TABLA DE PRODUCTOS PACTADOS (CON DESGLOSE BODEGA / SALA)
  // Si la OC no incluye precios (modo flexible por cantidad), muestra columna de verificación física "RECIBIDO"
  const hasPrices = po.items.some((it) => Number(it.agreed_unit_cost || 0) > 0);
  const totalOrderedUnits = po.items.reduce(
    (acc, it) => acc + Math.max(1, Math.ceil(Number(it.ordered_qty || 0))),
    0
  );

  const cols = hasPrices
    ? [
        { label: '#', w: 22, align: 'center' as const },
        { label: 'SKU', w: 68, align: 'left' as const },
        { label: 'DESCRIPCIÓN DEL PRODUCTO', w: 176, align: 'left' as const },
        { label: 'PRES.', w: 48, align: 'center' as const },
        { label: 'BOD.', w: 34, align: 'right' as const },
        { label: 'SALA', w: 34, align: 'right' as const },
        { label: 'CANT.', w: 42, align: 'right' as const },
        { label: 'COSTO U.', w: 56, align: 'right' as const },
        { label: 'SUBTOTAL', w: 60, align: 'right' as const },
      ]
    : [
        { label: '#', w: 22, align: 'center' as const },
        { label: 'SKU', w: 72, align: 'left' as const },
        { label: 'DESCRIPCIÓN DEL PRODUCTO', w: 212, align: 'left' as const },
        { label: 'PRES.', w: 54, align: 'center' as const },
        { label: 'BOD.', w: 36, align: 'right' as const },
        { label: 'SALA', w: 36, align: 'right' as const },
        { label: 'PEDIDO', w: 46, align: 'right' as const },
        { label: 'RECIBIDO', w: 62, align: 'center' as const },
      ];

  const drawTableHeader = (targetPage: PDFPage, topY: number) => {
    targetPage.drawRectangle({
      x: margin,
      y: topY - 20,
      width: contentW,
      height: 20,
      color: navy,
    });
    let cx = margin;
    for (const col of cols) {
      const tw = fontBold.widthOfTextAtSize(col.label, 7.5);
      const tx =
        col.align === 'right'
          ? cx + col.w - 4 - tw
          : col.align === 'center'
          ? cx + (col.w - tw) / 2
          : cx + 4;
      targetPage.drawText(col.label, { x: tx, y: topY - 13, size: 7.5, font: fontBold, color: white });
      cx += col.w;
    }
    return topY - 20;
  };

  y = drawTableHeader(page, y);

  po.items.forEach((it, idx) => {
    const descLines = wrapLines(it.description, fontRegular, 8, cols[2].w - 8).slice(0, 2);
    const rowH = Math.max(18, descLines.length * 10 + 8);

    if (y - rowH < 140) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      y = drawTableHeader(page, y);
    }

    if (idx % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: y - rowH,
        width: contentW,
        height: rowH,
        color: zebraBg,
      });
    }
    page.drawLine({
      start: { x: margin, y: y - rowH },
      end: { x: margin + contentW, y: y - rowH },
      thickness: 0.5,
      color: borderGray,
    });

    const intOrdered = Math.max(1, Math.ceil(Number(it.ordered_qty || 0)));
    const intBod = Math.ceil(Number(it.qty_bodega || 0));
    const intSal = Math.ceil(Number(it.qty_sala || 0));
    const intRec = Math.ceil(Number(it.received_qty || 0));
    const lineSub = intOrdered * Number(it.agreed_unit_cost || 0);
    const vals = hasPrices
      ? [
          String(idx + 1),
          sanitizePdfText(it.sku).slice(0, 14),
          descLines[0] || '',
          sanitizePdfText(it.presentation || 'Und').slice(0, 9),
          intBod > 0 ? String(intBod) : '-',
          intSal > 0 ? String(intSal) : '-',
          String(intOrdered),
          `$${Number(it.agreed_unit_cost || 0).toFixed(2)}`,
          `$${lineSub.toFixed(2)}`,
        ]
      : [
          String(idx + 1),
          sanitizePdfText(it.sku).slice(0, 15),
          descLines[0] || '',
          sanitizePdfText(it.presentation || 'Und').slice(0, 10),
          intBod > 0 ? String(intBod) : '-',
          intSal > 0 ? String(intSal) : '-',
          String(intOrdered),
          intRec > 0 ? String(intRec) : '[       ]',
        ];

    let cx = margin;
    cols.forEach((col, cIdx) => {
      const isBold = cIdx === 1 || cIdx === 6 || (hasPrices && cIdx === 8);
      const fontUse = isBold ? fontBold : fontRegular;
      const val = vals[cIdx];
      const tw = fontUse.widthOfTextAtSize(val, 8);
      const tx =
        col.align === 'right'
          ? cx + col.w - 4 - tw
          : col.align === 'center'
          ? cx + (col.w - tw) / 2
          : cx + 4;
      page.drawText(val, { x: tx, y: y - 12, size: 8, font: fontUse, color: darkText });
      if (cIdx === 2 && descLines[1]) {
        page.drawText(descLines[1], { x: cx + 4, y: y - 22, size: 7.5, font: fontRegular, color: slate });
      }
      cx += col.w;
    });

    y -= rowH;
  });

  y -= 14;

  // 4. CLÁUSULA DE RESPALDO (IZQ) + TOTALES / CONTROL DE CANTIDADES (DER)
  const totalsW = 195;
  const notesW = contentW - totalsW - 14;
  const boxH = 74;

  if (y - boxH < 95) {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    y = pageHeight - margin;
  }

  // Caja de respaldo formal
  page.drawRectangle({
    x: margin,
    y: y - boxH,
    width: notesW,
    height: boxH,
    color: lightBg,
    borderColor: borderGray,
    borderWidth: 1,
  });
  page.drawText('RESPALDO OFICIAL DE PEDIDO Y RECEPCIÓN', {
    x: margin + 10,
    y: y - 14,
    size: 7.5,
    font: fontBold,
    color: navy,
  });
  const noteText = hasPrices
    ? po.notes
      ? `Obs: ${po.notes}. Toda entrega y DTE del proveedor debe referenciar ${po.po_number} y coincidir con SKU, presentación y cantidades solicitadas.`
      : `Toda entrega y factura DTE del proveedor debe referenciar ${po.po_number} y coincidir con SKU, presentación y cantidades solicitadas. Diferencias quedarán registradas en recepción.`
    : po.notes
    ? `Obs: ${po.notes}. Orden emitida por cantidades exactas (precio sujeto a factura DTE vigente del proveedor). Referenciar ${po.po_number} al despachar y facturar.`
    : `Orden oficial de pedido por cantidades exactas (${po.po_number}). Los precios unitarios se confirmarán con la factura DTE del proveedor al recibir la mercadería.`;
  const noteLines = wrapLines(noteText, fontRegular, 7.6, notesW - 20).slice(0, 4);
  let ny = y - 28;
  for (const ln of noteLines) {
    page.drawText(ln, { x: margin + 10, y: ny, size: 7.6, font: fontRegular, color: slate });
    ny -= 10.5;
  }

  // Caja de Totales o Resumen de Cantidades
  const txBox = margin + notesW + 14;
  page.drawRectangle({
    x: txBox,
    y: y - boxH,
    width: totalsW,
    height: boxH,
    color: white,
    borderColor: borderGray,
    borderWidth: 1,
  });

  const drawTotalRow = (label: string, val: string, rowY: number, isGrand = false) => {
    if (isGrand) {
      page.drawRectangle({ x: txBox, y: rowY - 6, width: totalsW, height: 24, color: navy });
    }
    const f = isGrand ? fontBold : fontRegular;
    const sz = isGrand ? 9.5 : 8.5;
    const col = isGrand ? white : darkText;
    page.drawText(label, { x: txBox + 10, y: rowY + 2, size: sz, font: f, color: col });
    const vw = fontBold.widthOfTextAtSize(val, isGrand ? 11 : 8.8);
    page.drawText(val, { x: txBox + totalsW - 10 - vw, y: rowY + 2, size: isGrand ? 11 : 8.8, font: fontBold, color: col });
  };

  if (hasPrices) {
    drawTotalRow('Subtotal Neto:', `$${Number(po.subtotal || 0).toFixed(2)}`, y - 18);
    drawTotalRow('IVA (13%):', `$${Number(po.iva || 0).toFixed(2)}`, y - 35);
    drawTotalRow('TOTAL OC:', `$${Number(po.total || 0).toFixed(2)}`, y - 66, true);
  } else {
    drawTotalRow('Total Líneas / SKUs:', `${po.items.length}`, y - 18);
    drawTotalRow('Precios:', 'Según DTE Prov.', y - 35);
    drawTotalRow('TOTAL UNIDADES:', `${totalOrderedUnits} uds`, y - 66, true);
  }

  // 5. FIRMAS Y PIE DE PÁGINA
  const sigY = 66;
  const sigW = (contentW - 36) / 3;
  const sigLabels = [
    `Solicitado / Compras: ${sanitizePdfText(po.created_by || 'Compras').slice(0, 24)}`,
    `Aprobado PIN: ${sanitizePdfText(po.approved_by || 'Pendiente').slice(0, 24)}`,
    'Recibido Proveedor (Firma y Sello)',
  ];
  sigLabels.forEach((lbl, idx) => {
    const sx = margin + idx * (sigW + 18);
    page.drawLine({
      start: { x: sx, y: sigY + 12 },
      end: { x: sx + sigW, y: sigY + 12 },
      thickness: 0.8,
      color: slate,
    });
    page.drawText(lbl, { x: sx, y: sigY, size: 7.2, font: fontBold, color: slate });
  });

  page.drawText(
    sanitizePdfText(
      `Documento oficial generado por ERP-NEXWAY · ${po.po_number} · Impreso ${new Date().toLocaleString('es-SV')}`
    ),
    { x: margin, y: 24, size: 7, font: fontRegular, color: slate }
  );

  return pdfDoc.save();
}
