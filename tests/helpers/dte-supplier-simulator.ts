import crypto from 'node:crypto';

export type SimulatedDteType = '03' | '01' | '05';

export interface SimulatedDteItem {
  codigo: string;
  descripcion: string;
  cantidad: number;
  precioUni: number;
}

export interface SimulatedSupplierProfile {
  nombre: string;
  nit: string;
  nrc: string;
}

export interface PendingDteEnvelope {
  id: string;
  estado: 'PENDIENTE' | 'RECIBIDA_EN_COMPRAS' | 'INGRESADA';
  proveedor_nombre: string;
  documento_numero: string;
  codigo_generacion: string;
  orden_origen: string;
  warehouse_destino: string;
  origen_simulador: 'QA_AUTO_SUPPLIER';
  created_at: string;
  payload_json: {
    identificacion: {
      version: number;
      ambiente: string;
      tipoDte: SimulatedDteType;
      numeroControl: string;
      codigoGeneracion: string;
      fecEmi: string;
      horEmi: string;
      tipoMoneda: 'USD';
    };
    emisor: {
      nit: string;
      nrc: string;
      nombre: string;
    };
    cuerpoDocumento: Array<{
      numItem: number;
      codigo: string;
      descripcion: string;
      cantidad: number;
      precioUni: number;
      ventaGravada: number;
    }>;
    resumen: {
      subTotal: number;
      totalIva: number;
      montoTotalOperacion: number;
      totalPagar: number;
    };
  };
}

export const AUTO_PARTS_SUPPLIERS: SimulatedSupplierProfile[] = [
  {
    nombre: 'Importadora Automotriz Salvadoreña S.A. de C.V.',
    nit: '0614-120390-101-2',
    nrc: '245819-3',
  },
  {
    nombre: 'Distribuidora de Frenos y Filtros Centroamérica S.A. de C.V.',
    nit: '0614-280501-104-8',
    nrc: '312904-1',
  },
];

export const DEFAULT_AUTOPARTS_ITEMS: SimulatedDteItem[] = [
  {
    codigo: 'REP-FRN-HILUX-01',
    descripcion: 'Juego de Pastillas de Freno Delanteras Cerámicas Toyota Hilux',
    cantidad: 4,
    precioUni: 24.5,
  },
  {
    codigo: 'REP-FLT-ACE-90915',
    descripcion: 'Filtro de Aceite Sintético Motor 2.4L / 2.8L',
    cantidad: 10,
    precioUni: 6.75,
  },
  {
    codigo: 'REP-BUJ-IRID-04',
    descripcion: 'Bujía Iridium Laser Alta Duración (Unidad)',
    cantidad: 12,
    precioUni: 8.25,
  },
];

/**
 * Genera un DTE JSON estructurado con el formato exacto de El Salvador (MH)
 * consumido por PurchasesTab.tsx en NexWay ERP (handleSelectDte / gmail_pending_dtes).
 */
export function buildSimulatedSupplierDte(params?: {
  tipoDte?: SimulatedDteType;
  supplier?: SimulatedSupplierProfile;
  ordenOrigen?: string;
  warehouseDestino?: string;
  items?: SimulatedDteItem[];
}): PendingDteEnvelope {
  const now = new Date();
  const tipoDte: SimulatedDteType = params?.tipoDte ?? '03';
  const supplier = params?.supplier ?? AUTO_PARTS_SUPPLIERS[0];
  const items = params?.items && params.items.length > 0 ? params.items : DEFAULT_AUTOPARTS_ITEMS;
  const ordenOrigen = params?.ordenOrigen ?? `OC-QA-${now.getFullYear()}-${String(now.getTime()).slice(-4)}`;
  const warehouseDestino = params?.warehouseDestino ?? 'Bodega Central';

  const seq = String(Math.floor(100000 + Math.random() * 899999)).padStart(15, '0');
  const numeroControl = `DTE-${tipoDte}-M001P001-${seq}`;
  const codigoGeneracion = crypto.randomUUID().toUpperCase();
  const fecEmi = now.toISOString().slice(0, 10);
  const horEmi = now.toISOString().slice(11, 19);

  const cuerpoDocumento = items.map((item, idx) => {
    const lineTotal = Number((item.cantidad * item.precioUni).toFixed(2));
    return {
      numItem: idx + 1,
      codigo: item.codigo,
      descripcion: item.descripcion,
      cantidad: item.cantidad,
      precioUni: Number(item.precioUni.toFixed(2)),
      ventaGravada: lineTotal,
    };
  });

  const subTotal = Number(
    cuerpoDocumento.reduce((sum, item) => sum + item.ventaGravada, 0).toFixed(2)
  );
  const totalIva = Number((subTotal * 0.13).toFixed(2));
  const totalPagar = Number((subTotal + totalIva).toFixed(2));

  return {
    id: `sim-dte-${Date.now()}`,
    estado: 'PENDIENTE',
    proveedor_nombre: supplier.nombre,
    documento_numero: numeroControl,
    codigo_generacion: codigoGeneracion,
    orden_origen: ordenOrigen,
    warehouse_destino: warehouseDestino,
    origen_simulador: 'QA_AUTO_SUPPLIER',
    created_at: now.toISOString(),
    payload_json: {
      identificacion: {
        version: tipoDte === '03' ? 3 : 1,
        ambiente: '00',
        tipoDte,
        numeroControl,
        codigoGeneracion,
        fecEmi,
        horEmi,
        tipoMoneda: 'USD',
      },
      emisor: {
        nit: supplier.nit,
        nrc: supplier.nrc,
        nombre: supplier.nombre,
      },
      cuerpoDocumento,
      resumen: {
        subTotal,
        totalIva,
        montoTotalOperacion: totalPagar,
        totalPagar,
      },
    },
  };
}
