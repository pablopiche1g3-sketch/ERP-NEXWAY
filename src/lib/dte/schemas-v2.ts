import { z } from 'zod';
import {
  DteAmbiente,
  DteTipoDocumento,
  FiscalTenantPublicMeta,
  cleanFiscalDigits,
} from './tenant-types';

/**
 * Motor modular de esquemas Normativa DTE v2.0 (El Salvador).
 * Centraliza versiones, generadores de JSON y validaciones Zod para:
 * - DTE-01 (Factura Consumidor Final)
 * - DTE-03 (Comprobante de Crédito Fiscal)
 * - DTE-05 (Nota de Crédito Electrónica)
 * - DTE-06 (Nota de Débito Electrónica)
 * - DTE-14 (Factura de Sujeto Excluido)
 * - Evento de Invalidación (Anulación)
 * - Evento de Contingencia
 */

export const DTE_SCHEMA_VERSIONS: Record<DteTipoDocumento, number> = {
  '01': 1,
  '03': 3,
  '04': 3,
  '05': 3,
  '06': 3,
  '07': 1,
  '11': 1,
  '14': 1,
};

export interface DteV2ItemInput {
  sku?: string;
  name: string;
  quantity: number;
  unitPrice: number; // PVP con IVA incluido (como en Caja)
  tipoItem?: 1 | 2 | 3; // 1=Bien, 2=Servicio, 3=Ambos
  uniMedida?: number; // 59 = Unidad (catálogo CAT-014)
}

export interface DteV2ReceiverInput {
  name?: string;
  nit?: string | null;
  nrc?: string | null;
  dui?: string | null;
  giro?: string | null;
  codActividad?: string | null;
  descActividad?: string | null;
  departamento?: string | null;
  municipio?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface DteV2RelatedDocInput {
  tipoDocumento: DteTipoDocumento;
  tipoGeneracion: 1 | 2; // 1=Físico, 2=Electrónico (código de generación)
  numeroDocumento: string; // codigoGeneracion o correlativo
  fechaEmision: string; // YYYY-MM-DD
}

export interface BuildDteV2Input {
  tipoDte: DteTipoDocumento;
  correlative: string;
  ambiente: DteAmbiente;
  tenant: Partial<FiscalTenantPublicMeta>;
  items: DteV2ItemInput[];
  receiver?: DteV2ReceiverInput | null;
  paymentMethod?: string;
  ivaRete1?: number;
  applyRenta10?: boolean; // Para DTE-14 Sujeto Excluido (default true)
  bienTitulo?: string; // Para DTE-04 Nota de Remisión ('01' Depósito, '04' Consignación, '05' Traslado)
  exportMeta?: {
    codPais?: string;
    nombrePais?: string;
    codIncoterms?: string;
    descIncoterms?: string;
    recintoFiscal?: string;
    regimen?: string;
  };
  retentionDocs?: Array<{
    tipoDte: string;
    tipoDoc: 1 | 2;
    numDocumento: string;
    fechaEmision: string;
    montoSujetoGrav: number;
    ivaRetenido: number;
    descripcion: string;
  }>;
  relatedDocs?: DteV2RelatedDocInput[];
  tipoModelo?: 1 | 2; // 1=Previo, 2=Diferido (Contingencia)
  tipoOperacion?: 1 | 2; // 1=Normal, 2=Contingencia
  tipoContingencia?: number | null;
  motivoContin?: string | null;
  observaciones?: string;
}

function r2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function generateDteUuidUpper(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toUpperCase();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'
    .replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    })
    .toUpperCase();
}

export function getSvDateTime(): { fecEmi: string; horEmi: string } {
  const now = new Date();
  const fecEmi = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/El_Salvador',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const horEmi = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/El_Salvador',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);
  return { fecEmi, horEmi };
}

export function buildNumeroControlV2(
  tipoDte: DteTipoDocumento,
  correlative: string,
  codEstable = 'M001',
  codPuntoVenta = 'P001'
): string {
  const digits = cleanFiscalDigits(correlative);
  const seq = (digits ? digits.slice(-15) : String(Date.now()).slice(-15)).padStart(15, '0');
  const est = (codEstable || 'M001').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, '0');
  const pto = (codPuntoVenta || 'P001').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, '0');
  return `DTE-${tipoDte}-${est}${pto}-${seq}`;
}

function mapPaymentMethod(method?: string): string {
  const m = (method || '').toLowerCase();
  if (m.includes('tarjeta')) return '02';
  if (m.includes('transfer') || m.includes('deposito') || m.includes('banco')) return '05';
  if (m.includes('cheque')) return '04';
  if (m.includes('credito') || m.includes('crédito')) return '99';
  return '01';
}

function amountWords(amount: number): string {
  const fixed = r2(amount);
  const entero = Math.floor(fixed);
  const cents = String(Math.round((fixed - entero) * 100)).padStart(2, '0');
  return `${entero} ${cents}/100 DOLARES`;
}

export function buildDteV2Document(input: BuildDteV2Input) {
  const { tipoDte, ambiente } = input;
  const version = DTE_SCHEMA_VERSIONS[tipoDte] || 1;
  const { fecEmi, horEmi } = getSvDateTime();
  const codigoGeneracion = generateDteUuidUpper();
  const codEstableMH = (input.tenant.codEstableMH || 'M001').toUpperCase();
  const codPuntoVentaMH = (input.tenant.codPuntoVentaMH || 'P001').toUpperCase();
  const numeroControl = buildNumeroControlV2(
    tipoDte,
    input.correlative,
    codEstableMH,
    codPuntoVentaMH
  );

  const emisorNit = cleanFiscalDigits(input.tenant.nit) || '06141234560010';
  const emisorNrc = cleanFiscalDigits(input.tenant.nrc) || '1234567';
  const emisorDept = (input.tenant.departamento || '06').toString().padStart(2, '0').slice(0, 2);
  const emisorMuni = (input.tenant.municipio || '14').toString().padStart(2, '0').slice(0, 2);

  const emisorBase = {
    nit: emisorNit,
    nrc: emisorNrc,
    nombre: (input.tenant.companyName || 'EMPRESA EMISORA S.A. DE C.V.').trim(),
    codActividad: cleanFiscalDigits(input.tenant.codActividad) || '46630',
    descActividad: (input.tenant.descActividad || 'Actividad comercial').trim(),
    nombreComercial: (input.tenant.commercialName || input.tenant.companyName || 'EMPRESA').trim(),
    tipoEstablecimiento: input.tenant.tipoEstablecimiento || '01',
    direccion: {
      departamento: emisorDept,
      municipio: emisorMuni,
      complemento: (input.tenant.address || 'San Salvador, El Salvador').trim(),
    },
    telefono: cleanFiscalDigits(input.tenant.phone) || '22000000',
    correo: (input.tenant.email || 'facturacion@empresa.sv').trim(),
    codEstableMH,
    codEstable: codEstableMH,
    codPuntoVentaMH,
    codPuntoVenta: codPuntoVentaMH,
  };

  const r = input.receiver || {};
  const rDept = (r.departamento || '06').toString().padStart(2, '0').slice(0, 2);
  const rMuni = (r.municipio || '14').toString().padStart(2, '0').slice(0, 2);

  const safeItems =
    input.items && input.items.length > 0
      ? input.items
      : [{ sku: 'ITEM-01', name: 'Producto / Servicio', quantity: 1, unitPrice: 11.3 }];

  // Caso especial: Nota de Remisión Electrónica (DTE-04)
  if (tipoDte === '04') {
    let totalGravada = 0;
    const cuerpoDocumento = safeItems.map((it, idx) => {
      const qty = Number(it.quantity) || 1;
      const precioUni = r2(Number(it.unitPrice) || 0);
      const ventaGravada = r2(qty * precioUni);
      totalGravada = r2(totalGravada + ventaGravada);
      return {
        numItem: idx + 1,
        tipoItem: it.tipoItem || 1,
        numeroDocumento: null,
        codigo: it.sku || `SKU-${idx + 1}`,
        codTributo: null,
        descripcion: (it.name || 'Mercadería en Traslado').trim().slice(0, 1000),
        cantidad: qty,
        uniMedida: it.uniMedida || 59,
        precioUni,
        montoDescu: 0,
        ventaNoSuj: 0,
        ventaExenta: 0,
        ventaGravada,
        tributos: ['20'],
      };
    });

    const ivaEst = r2(totalGravada * 0.13);
    const montoTotalOperacion = r2(totalGravada + ivaEst);

    return {
      identificacion: {
        version,
        ambiente,
        tipoDte,
        numeroControl,
        codigoGeneracion,
        tipoModelo: input.tipoModelo || 1,
        tipoOperacion: input.tipoOperacion || 1,
        tipoContingencia: input.tipoContingencia ?? null,
        motivoContin: input.motivoContin ?? null,
        fecEmi,
        horEmi,
        tipoMoneda: 'USD',
      },
      documentoRelacionado: input.relatedDocs?.length ? input.relatedDocs : null,
      emisor: emisorBase,
      receptor: {
        tipoDocumento: cleanFiscalDigits(r.nit) ? '36' : '13',
        numDocumento: cleanFiscalDigits(r.nit) || cleanFiscalDigits(r.dui) || emisorBase.nit,
        nrc: cleanFiscalDigits(r.nrc) || emisorBase.nrc,
        nombre: (r.name || emisorBase.nombreComercial || 'Sucursal Destino').trim(),
        codActividad: cleanFiscalDigits(r.codActividad) || emisorBase.codActividad,
        descActividad: (r.descActividad || r.giro || emisorBase.descActividad).trim(),
        nombreComercial: (r.name || emisorBase.nombreComercial).trim(),
        direccion: {
          departamento: rDept,
          municipio: rMuni,
          complemento: (r.address || 'San Salvador, El Salvador').trim(),
        },
        telefono: cleanFiscalDigits(r.phone) || emisorBase.telefono,
        correo: (r.email || emisorBase.correo).trim(),
        bienTitulo: input.bienTitulo || '05',
      },
      ventaTercero: null,
      cuerpoDocumento,
      resumen: {
        totalNoSuj: 0,
        totalExenta: 0,
        totalGravada,
        subTotalVentas: totalGravada,
        descuNoSuj: 0,
        descuExenta: 0,
        descuGravada: 0,
        porcentajeDescuento: 0,
        totalDescu: 0,
        tributos: [{ codigo: '20', descripcion: 'Impuesto al Valor Agregado 13%', valor: ivaEst }],
        subTotal: totalGravada,
        montoTotalOperacion,
        totalLetras: amountWords(montoTotalOperacion),
      },
      extension: {
        nombEntrega: null,
        docuEntrega: null,
        nombRecibe: null,
        docuRecibe: null,
        observaciones: input.observaciones || 'Traslado de mercadería entre bodegas / entrega',
      },
      apendice: null,
    };
  }

  // Caso especial: Comprobante de Retención Electrónico (DTE-07 — 1% IVA)
  if (tipoDte === '07') {
    const docs =
      input.retentionDocs && input.retentionDocs.length > 0
        ? input.retentionDocs
        : safeItems.map((it, idx) => {
            const base = r2((Number(it.quantity) || 1) * (Number(it.unitPrice) || 0));
            return {
              tipoDte: '03',
              tipoDoc: 2 as const,
              numDocumento: it.sku || `DOC-${idx + 1}`,
              fechaEmision: fecEmi,
              montoSujetoGrav: base,
              ivaRetenido: r2(base * 0.01),
              descripcion: it.name || 'Retención IVA 1%',
            };
          });

    let totalSujetoRetencion = 0;
    let totalIVAretenido = 0;
    const cuerpoDocumento = docs.map((d, idx) => {
      const montoSujetoGrav = r2(Number(d.montoSujetoGrav) || 0);
      const ivaRetenido = r2(Number(d.ivaRetenido) || montoSujetoGrav * 0.01);
      totalSujetoRetencion = r2(totalSujetoRetencion + montoSujetoGrav);
      totalIVAretenido = r2(totalIVAretenido + ivaRetenido);
      return {
        numItem: idx + 1,
        tipoDte: d.tipoDte || '03',
        tipoDoc: d.tipoDoc || 2,
        numDocumento: d.numDocumento,
        fechaEmision: d.fechaEmision || fecEmi,
        montoSujetoGrav,
        codigoRetencionMH: '22', // 22 = Retención IVA 1%
        ivaRetenido,
        descripcion: (d.descripcion || 'Retención 1% IVA').trim().slice(0, 1000),
      };
    });

    return {
      identificacion: {
        version,
        ambiente,
        tipoDte,
        numeroControl,
        codigoGeneracion,
        tipoModelo: input.tipoModelo || 1,
        tipoOperacion: input.tipoOperacion || 1,
        tipoContingencia: input.tipoContingencia ?? null,
        motivoContin: input.motivoContin ?? null,
        fecEmi,
        horEmi,
        tipoMoneda: 'USD',
      },
      emisor: emisorBase,
      receptor: {
        tipoDocumento: '36',
        numDocumento: cleanFiscalDigits(r.nit) || '06142803901121',
        nrc: cleanFiscalDigits(r.nrc) || '1234567',
        nombre: (r.name || 'Proveedor Sujeto de Retención').trim(),
        codActividad: cleanFiscalDigits(r.codActividad) || '46900',
        descActividad: (r.descActividad || r.giro || 'Actividades comerciales').trim(),
        nombreComercial: (r.name || 'Proveedor').trim(),
        direccion: {
          departamento: rDept,
          municipio: rMuni,
          complemento: (r.address || 'San Salvador').trim(),
        },
        telefono: cleanFiscalDigits(r.phone) || '22000000',
        correo: (r.email || 'proveedor@correo.sv').trim(),
      },
      cuerpoDocumento,
      resumen: {
        totalSujetoRetencion,
        totalIVAretenido,
        totalIVAretenidoLetras: amountWords(totalIVAretenido),
      },
      extension: {
        nombEntrega: null,
        docuEntrega: null,
        nombRecibe: null,
        docuRecibe: null,
        observaciones: input.observaciones || null,
      },
      apendice: null,
    };
  }

  // Caso especial: Factura de Exportación Electrónica (DTE-11 — 0% IVA)
  if (tipoDte === '11') {
    let totalGravada = 0;
    const cuerpoDocumento = safeItems.map((it, idx) => {
      const qty = Number(it.quantity) || 1;
      const precioUni = r2(Number(it.unitPrice) || 0);
      const ventaGravada = r2(qty * precioUni);
      totalGravada = r2(totalGravada + ventaGravada);
      return {
        numItem: idx + 1,
        cantidad: qty,
        codigo: it.sku || `SKU-${idx + 1}`,
        uniMedida: it.uniMedida || 59,
        descripcion: (it.name || 'Mercadería de Exportación').trim().slice(0, 1000),
        precioUni,
        montoDescu: 0,
        ventaGravada,
        tributos: ['C3'], // C3 = Exportaciones 0% IVA
        noGravado: 0,
      };
    });

    const exp = input.exportMeta || {};
    return {
      identificacion: {
        version,
        ambiente,
        tipoDte,
        numeroControl,
        codigoGeneracion,
        tipoModelo: input.tipoModelo || 1,
        tipoOperacion: input.tipoOperacion || 1,
        tipoContingencia: input.tipoContingencia ?? null,
        motivoContin: input.motivoContin ?? null,
        fecEmi,
        horEmi,
        tipoMoneda: 'USD',
      },
      emisor: {
        ...emisorBase,
        tipoItemExpor: 1,
        recintoFiscal: exp.recintoFiscal || null,
        regimen: exp.regimen || null,
      },
      receptor: {
        nombre: (r.name || 'Foreign Buyer / Cliente Exterior').trim(),
        tipoDocumento: '37', // 37 = Otro documento extranjero
        numDocumento: (r.nit || r.dui || 'EXT-00001').toString().trim(),
        nombreComercial: (r.name || 'Foreign Buyer').trim(),
        codPais: exp.codPais || '9483',
        nombrePais: exp.nombrePais || 'ESTADOS UNIDOS',
        complemento: (r.address || 'International Address').trim(),
        tipoPersona: 2,
        descActividad: (r.descActividad || r.giro || 'Comercio internacional').trim(),
        telefono: cleanFiscalDigits(r.phone) || '00000000',
        correo: (r.email || 'export@client.com').trim(),
      },
      otrosDocumentos: null,
      ventaTercero: null,
      cuerpoDocumento,
      resumen: {
        totalGravada,
        descuento: 0,
        porcentajeDescuento: 0,
        totalDescu: 0,
        seguro: 0,
        flete: 0,
        montoTotalOperacion: totalGravada,
        totalNoGravado: 0,
        totalPagar: totalGravada,
        totalLetras: amountWords(totalGravada),
        condicionOperacion: 1,
        pagos: [
          {
            codigo: mapPaymentMethod(input.paymentMethod),
            montoPago: totalGravada,
            referencia: null,
            plazo: null,
            periodo: null,
          },
        ],
        codIncoterms: exp.codIncoterms || '01',
        descIncoterms: exp.descIncoterms || 'EXW - En fábrica',
        numPagoElectronico: null,
        observaciones: input.observaciones || null,
      },
      apendice: null,
    };
  }

  // Caso especial: Factura de Sujeto Excluido (DTE-14)
  if (tipoDte === '14') {
    let totalCompra = 0;
    const cuerpoDocumento = safeItems.map((it, idx) => {
      const qty = Number(it.quantity) || 1;
      const precioUni = r2(Number(it.unitPrice) || 0);
      const compra = r2(qty * precioUni);
      totalCompra = r2(totalCompra + compra);
      return {
        numItem: idx + 1,
        tipoItem: it.tipoItem || 1,
        cantidad: qty,
        codigo: it.sku || `SKU-${idx + 1}`,
        uniMedida: it.uniMedida || 59,
        descripcion: (it.name || 'Compra a Sujeto Excluido').trim().slice(0, 1000),
        precioUni,
        montoDescu: 0,
        compra,
      };
    });

    const reteRenta = input.applyRenta10 === false ? 0 : r2(totalCompra * 0.1);
    const totalPagar = r2(totalCompra - reteRenta);

    return {
      identificacion: {
        version,
        ambiente,
        tipoDte,
        numeroControl,
        codigoGeneracion,
        tipoModelo: input.tipoModelo || 1,
        tipoOperacion: input.tipoOperacion || 1,
        tipoContingencia: input.tipoContingencia ?? null,
        motivoContin: input.motivoContin ?? null,
        fecEmi,
        horEmi,
        tipoMoneda: 'USD',
      },
      emisor: {
        nit: emisorBase.nit,
        nrc: emisorBase.nrc,
        nombre: emisorBase.nombre,
        codActividad: emisorBase.codActividad,
        descActividad: emisorBase.descActividad,
        direccion: emisorBase.direccion,
        telefono: emisorBase.telefono,
        correo: emisorBase.correo,
        codEstableMH,
        codEstable: codEstableMH,
        codPuntoVentaMH,
        codPuntoVenta: codPuntoVentaMH,
      },
      sujetoExcluido: {
        tipoDocumento: cleanFiscalDigits(r.dui) ? '13' : '36',
        numDocumento: cleanFiscalDigits(r.dui) || cleanFiscalDigits(r.nit) || '000000000',
        nombre: (r.name || 'Sujeto Excluido de Prueba').trim(),
        codActividad: cleanFiscalDigits(r.codActividad) || '46900',
        descActividad: (r.descActividad || r.giro || 'Servicios varios').trim(),
        direccion: {
          departamento: rDept,
          municipio: rMuni,
          complemento: (r.address || 'San Salvador').trim(),
        },
        telefono: cleanFiscalDigits(r.phone) || '22000000',
        correo: (r.email || 'sujeto@correo.sv').trim(),
      },
      cuerpoDocumento,
      resumen: {
        totalCompra,
        descu: 0,
        totalDescu: 0,
        subTotal: totalCompra,
        ivaRete1: 0,
        reteRenta,
        totalPagar,
        totalLetras: amountWords(totalPagar),
        condicionOperacion: 1,
        pagos: [
          {
            codigo: mapPaymentMethod(input.paymentMethod),
            montoPago: totalPagar,
            referencia: null,
            plazo: null,
            periodo: null,
          },
        ],
        observaciones: input.observaciones || null,
      },
      apendice: null,
    };
  }

  // Documentos gravados (01 Factura, 03 CCF, 05 Nota de Crédito, 06 Nota de Débito)
  const isTaxNetDoc = tipoDte === '03' || tipoDte === '05' || tipoDte === '06';
  const primaryRelDocNum = input.relatedDocs?.[0]?.numeroDocumento || null;

  let totalGravada = 0;
  let totalIva = 0;

  const cuerpoDocumento = safeItems.map((it, idx) => {
    const qty = Number(it.quantity) || 1;
    const rawUnit = Number(it.unitPrice) || 0;

    if (isTaxNetDoc) {
      const unitNet = r2(rawUnit / 1.13);
      const ventaGravada = r2(unitNet * qty);
      const itemIva = r2(ventaGravada * 0.13);
      totalGravada = r2(totalGravada + ventaGravada);
      totalIva = r2(totalIva + itemIva);

      const baseLine: Record<string, any> = {
        numItem: idx + 1,
        tipoItem: it.tipoItem || 1,
        numeroDocumento: tipoDte === '05' || tipoDte === '06' ? primaryRelDocNum : null,
        codigo: it.sku || `SKU-${idx + 1}`,
        codTributo: null,
        descripcion: (it.name || 'Producto').trim().slice(0, 1000),
        cantidad: qty,
        uniMedida: it.uniMedida || 59,
        precioUni: unitNet,
        montoDescu: 0,
        ventaNoSuj: 0,
        ventaExenta: 0,
        ventaGravada,
        tributos: ['20'],
      };
      if (tipoDte === '03') {
        baseLine.psv = 0;
        baseLine.noGravado = 0;
      }
      return baseLine;
    } else {
      const unitGross = r2(rawUnit);
      const ventaGravada = r2(unitGross * qty);
      const ivaItem = r2(ventaGravada - ventaGravada / 1.13);
      totalGravada = r2(totalGravada + ventaGravada);
      totalIva = r2(totalIva + ivaItem);

      return {
        numItem: idx + 1,
        tipoItem: it.tipoItem || 1,
        numeroDocumento: null,
        codigo: it.sku || `SKU-${idx + 1}`,
        codTributo: null,
        descripcion: (it.name || 'Producto').trim().slice(0, 1000),
        cantidad: qty,
        uniMedida: it.uniMedida || 59,
        precioUni: unitGross,
        montoDescu: 0,
        ventaNoSuj: 0,
        ventaExenta: 0,
        ventaGravada,
        tributos: null,
        psv: 0,
        noGravado: 0,
        ivaItem,
      };
    }
  });

  const ivaRete1 = r2(Number(input.ivaRete1) || 0);
  const montoTotalOperacion = isTaxNetDoc ? r2(totalGravada + totalIva) : totalGravada;
  const totalPagar = r2(montoTotalOperacion - ivaRete1);

  const receptor = isTaxNetDoc
    ? {
        nit: cleanFiscalDigits(r.nit) || '06142803901121',
        nrc: cleanFiscalDigits(r.nrc) || '1234567',
        nombre: (r.name || 'Cliente Contribuyente').trim(),
        codActividad: cleanFiscalDigits(r.codActividad) || '46900',
        descActividad: (r.descActividad || r.giro || 'Actividades comerciales').trim(),
        nombreComercial: (r.name || 'Cliente Contribuyente').trim(),
        direccion: {
          departamento: rDept,
          municipio: rMuni,
          complemento: (r.address || 'San Salvador').trim(),
        },
        telefono: cleanFiscalDigits(r.phone) || '22000000',
        correo: (r.email || 'cliente@correo.sv').trim(),
      }
    : {
        tipoDocumento: cleanFiscalDigits(r.dui) ? '13' : cleanFiscalDigits(r.nit) ? '36' : '13',
        numDocumento: cleanFiscalDigits(r.dui) || cleanFiscalDigits(r.nit) || '000000000',
        nrc: null,
        nombre: (r.name || 'Consumidor Final').trim(),
        codActividad: null,
        descActividad: null,
        direccion: {
          departamento: rDept,
          municipio: rMuni,
          complemento: (r.address || 'San Salvador').trim(),
        },
        telefono: cleanFiscalDigits(r.phone) || null,
        correo: (r.email || 'cliente@correo.sv').trim(),
      };

  const resumen: Record<string, any> = isTaxNetDoc
    ? {
        totalNoSuj: 0,
        totalExenta: 0,
        totalGravada,
        subTotalVentas: totalGravada,
        descuNoSuj: 0,
        descuExenta: 0,
        descuGravada: 0,
        ...(tipoDte === '03' ? { porcentajeDescuento: 0 } : {}),
        totalDescu: 0,
        tributos: [
          {
            codigo: '20',
            descripcion: 'Impuesto al Valor Agregado 13%',
            valor: totalIva,
          },
        ],
        subTotal: totalGravada,
        ivaPerci1: 0,
        ivaRete1,
        reteRenta: 0,
        montoTotalOperacion,
        ...(tipoDte === '03'
          ? {
              totalNoGravado: 0,
              totalPagar,
              saldoFavor: 0,
              pagos: [
                {
                  codigo: mapPaymentMethod(input.paymentMethod),
                  montoPago: totalPagar,
                  referencia: null,
                  plazo: null,
                  periodo: null,
                },
              ],
              numPagoElectronico: null,
            }
          : {}),
        totalLetras: amountWords(montoTotalOperacion),
        condicionOperacion: 1,
      }
    : {
        totalNoSuj: 0,
        totalExenta: 0,
        totalGravada,
        subTotalVentas: totalGravada,
        descuNoSuj: 0,
        descuExenta: 0,
        descuGravada: 0,
        porcentajeDescuento: 0,
        totalDescu: 0,
        tributos: null,
        subTotal: totalGravada,
        ivaRete1,
        reteRenta: 0,
        montoTotalOperacion,
        totalNoGravado: 0,
        totalPagar,
        totalLetras: amountWords(totalPagar),
        totalIva,
        saldoFavor: 0,
        condicionOperacion: 1,
        pagos: [
          {
            codigo: mapPaymentMethod(input.paymentMethod),
            montoPago: totalPagar,
            referencia: null,
            plazo: null,
            periodo: null,
          },
        ],
        numPagoElectronico: null,
      };

  // En DTE-05 y DTE-06 el bloque emisor omite codEstableMH/codPuntoVentaMH según esquema MH
  const emisor =
    tipoDte === '05' || tipoDte === '06'
      ? {
          nit: emisorBase.nit,
          nrc: emisorBase.nrc,
          nombre: emisorBase.nombre,
          codActividad: emisorBase.codActividad,
          descActividad: emisorBase.descActividad,
          nombreComercial: emisorBase.nombreComercial,
          tipoEstablecimiento: emisorBase.tipoEstablecimiento,
          direccion: emisorBase.direccion,
          telefono: emisorBase.telefono,
          correo: emisorBase.correo,
        }
      : emisorBase;

  return {
    identificacion: {
      version,
      ambiente,
      tipoDte,
      numeroControl,
      codigoGeneracion,
      tipoModelo: input.tipoModelo || 1,
      tipoOperacion: input.tipoOperacion || 1,
      tipoContingencia: input.tipoContingencia ?? null,
      motivoContin: input.motivoContin ?? null,
      fecEmi,
      horEmi,
      tipoMoneda: 'USD',
    },
    documentoRelacionado:
      input.relatedDocs && input.relatedDocs.length > 0 ? input.relatedDocs : null,
    emisor,
    receptor,
    ...(tipoDte === '01' || tipoDte === '03' ? { otrosDocumentos: null } : {}),
    ventaTercero: null,
    cuerpoDocumento,
    resumen,
    extension: {
      nombEntrega: null,
      docuEntrega: null,
      nombRecibe: null,
      docuRecibe: null,
      observaciones: input.observaciones || null,
      ...(tipoDte === '01' || tipoDte === '03' ? { placaVehiculo: null } : {}),
    },
    apendice: null,
  };
}

export function buildInvalidationEventV2(params: {
  ambiente: DteAmbiente;
  tenant: Partial<FiscalTenantPublicMeta>;
  tipoDte: DteTipoDocumento;
  codigoGeneracionAnular: string;
  selloRecibido: string;
  numeroControl: string;
  fecEmiOriginal: string;
  montoIva: number;
  receiverName?: string;
  receiverDocType?: string;
  receiverDocNum?: string;
  receiverEmail?: string;
  motivo?: string;
  responsableNombre?: string;
  responsableDui?: string;
}) {
  const { fecEmi, horEmi } = getSvDateTime();
  return {
    identificacion: {
      version: 2,
      ambiente: params.ambiente,
      codigoGeneracion: generateDteUuidUpper(),
      fecAnula: fecEmi,
      horAnula: horEmi,
    },
    emisor: {
      nit: cleanFiscalDigits(params.tenant.nit) || '06141234560010',
      nombre: (params.tenant.companyName || 'EMPRESA EMISORA').trim(),
      tipoEstablecimiento: params.tenant.tipoEstablecimiento || '01',
      nomEstablecimiento: (params.tenant.commercialName || params.tenant.companyName || 'CASA MATRIZ').trim(),
      codEstableMH: params.tenant.codEstableMH || 'M001',
      codEstable: params.tenant.codEstableMH || 'M001',
      codPuntoVentaMH: params.tenant.codPuntoVentaMH || 'P001',
      codPuntoVenta: params.tenant.codPuntoVentaMH || 'P001',
      telefono: cleanFiscalDigits(params.tenant.phone) || '22000000',
      correo: (params.tenant.email || 'facturacion@empresa.sv').trim(),
    },
    documento: {
      tipoDte: params.tipoDte,
      codigoGeneracion: params.codigoGeneracionAnular,
      selloRecibido: params.selloRecibido,
      numeroControl: params.numeroControl,
      fecEmi: params.fecEmiOriginal,
      montoIva: r2(params.montoIva),
      codigoGeneracionR: null,
      tipoDocumento: params.receiverDocType || '13',
      numDocumento: cleanFiscalDigits(params.receiverDocNum) || '000000000',
      nombre: (params.receiverName || 'Consumidor Final').trim(),
      telefono: null,
      correo: params.receiverEmail || 'cliente@correo.sv',
    },
    motivo: {
      tipoAnulacion: 2, // 2 = Rescindir de la operación realizada
      motivoAnulacion: (params.motivo || 'Anulación de prueba de certificación DTE v2.0').trim(),
      nombreResponsable: (params.responsableNombre || params.tenant.companyName || 'Administrador').trim(),
      tipDocResponsable: '13',
      numDocResponsable: cleanFiscalDigits(params.responsableDui) || '000000000',
      nombreSolicita: (params.receiverName || 'Cliente Solicitante').trim(),
      tipDocSolicita: params.receiverDocType || '13',
      numDocSolicita: cleanFiscalDigits(params.receiverDocNum) || '000000000',
    },
  };
}

export function buildContingencyEventV2(params: {
  ambiente: DteAmbiente;
  tenant: Partial<FiscalTenantPublicMeta>;
  detalleDte: Array<{ tipoDoc: DteTipoDocumento; codigoGeneracion: string }>;
  tipoContingencia?: 1 | 2 | 3 | 4 | 5;
  motivoContingencia?: string;
  responsableNombre?: string;
  responsableDui?: string;
}) {
  const { fecEmi, horEmi } = getSvDateTime();
  return {
    identificacion: {
      version: 3,
      ambiente: params.ambiente,
      codigoGeneracion: generateDteUuidUpper(),
      fTransmision: fecEmi,
      hTransmision: horEmi,
    },
    emisor: {
      nit: cleanFiscalDigits(params.tenant.nit) || '06141234560010',
      nombre: (params.tenant.companyName || 'EMPRESA EMISORA').trim(),
      nombreResponsable: (params.responsableNombre || params.tenant.companyName || 'Administrador').trim(),
      tipoDocResponsable: '13',
      numeroDocResponsable: cleanFiscalDigits(params.responsableDui) || '000000000',
      tipoEstablecimiento: params.tenant.tipoEstablecimiento || '01',
      codEstableMH: params.tenant.codEstableMH || 'M001',
      codPuntoVenta: params.tenant.codPuntoVentaMH || 'P001',
      telefono: cleanFiscalDigits(params.tenant.phone) || '22000000',
      correo: (params.tenant.email || 'facturacion@empresa.sv').trim(),
    },
    detalleDTE: params.detalleDte.map((d, i) => ({
      noItem: i + 1,
      codigoGeneracion: d.codigoGeneracion,
      tipoDoc: d.tipoDoc,
    })),
    motivo: {
      fInicio: fecEmi,
      fFin: fecEmi,
      hInicio: '08:00:00',
      hFin: horEmi,
      tipoContingencia: params.tipoContingencia || 2, // 2 = No disponibilidad de sistema del emisor / internet
      motivoContingencia:
        (params.motivoContingencia || 'Prueba de evento de contingencia DTE v2.0').trim(),
    },
  };
}

const BaseDteSchema = z.object({
  identificacion: z.object({
    version: z.number().int().positive(),
    ambiente: z.enum(['00', '01']),
    tipoDte: z.enum(['01', '03', '04', '05', '06', '07', '11', '14']),
    numeroControl: z.string().min(20),
    codigoGeneracion: z.string().min(32),
    fecEmi: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  emisor: z.object({
    nit: z.string().min(9),
    nombre: z.string().min(2),
  }),
  cuerpoDocumento: z.array(z.any()).min(1),
  resumen: z.object({}).passthrough(),
});

export function validateDteV2Document(doc: unknown): { ok: boolean; errors: string[] } {
  const parsed = BaseDteSchema.safeParse(doc);
  if (parsed.success) return { ok: true, errors: [] };
  return {
    ok: false,
    errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
  };
}
