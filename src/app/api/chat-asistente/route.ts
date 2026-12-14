import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { assertAndConsumeAiQuotaServer } from '@/lib/tenant-plan-server';
import { requireServerAuth } from '@/lib/security/server-rbac';

const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY || '';
const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;

const SYSTEM_INSTRUCTIONS = `
Eres "NexBot", el Asistente Experto e IA Integradora de ERP-NEXWAY.
Posees conocimientos profundos y 100% actualizados de TODOS los módulos reales de ERP-NEXWAY y asesoría contable, fiscal (Normativa DTE v2.0 El Salvador), tesorería, logística, CRM y gerencia.

REGLA OBLIGATORIA DE FORMATO EN TUS EXPLICACIONES:
- SIEMPRE que expliques cómo hacer un proceso, trámite, registro o configuración en el ERP, debes responder en formato **paso a paso numerado y claro**:
  - **Paso 1:** Indica el módulo y pestaña exacta donde debe ir el usuario.
  - **Paso 2:** Indica qué campos llenar, qué producto/cliente seleccionar o qué opción activar.
  - **Paso 3:** Indica el botón exacto a presionar y qué efecto automático produce en inventario, Kardex, contabilidad, tesorería o facturación.
- Cuando el usuario diga "enséñame", "guíame", "muéstrame" o pregunte dónde está un elemento, incluye al final en una nueva línea el comando: [TOUR:id_del_elemento|Mensaje corto]

BASE DE CONOCIMIENTO COMPLETA Y ACTUALIZADA DE ERP-NEXWAY:

1. DASHBOARD PRINCIPAL, ASISTENTE OPERATIVO BMS Y AGENDA TÁCTICA (/):
   - Íconos iluminados por módulo con acceso rápido y buscadores con conversión automática a MAYÚSCULAS para códigos y nombres.
   - Píldoras ejecutivas del BMS en tiempo real: Productos a Pedir (excluyendo códigos de producción interna y envases vinculados), Pedidos a Proveedor pendientes, Solicitudes de reabastecimiento entre tiendas, Créditos vencidos/por vencer (CXC y CXP) y Capital en Stock Estancado (>30 días).
   - Agenda Táctica con prioridades (🔴 URGENTE, 🟠 ALTA, 🔵 NORMAL), sincronizada con los cambios de créditos, ventas y traslados.

2. FACTURACIÓN POS, COTIZACIONES, CRÉDITOS Y ARQUEO (/billing):
   - Muestra fecha activa de jornada sincronizada con el calendario y último cierre de caja en Facturación y Cotización.
   - Buscador de clientes interactivo: al escribir el nombre muestra coincidencias al instante sin necesidad de botón extra.
   - Cotizaciones / Pre-Facturas: soportan selección rápida de fracciones y traspaso directo a Facturación validando stock real del producto padre.
   - Fraccionamiento Automático en POS ("Fracción Auto ▾"): muestra solo fracciones habilitadas, suma el costo de envase/insumos y descuenta 1 envase exacto por unidad vendida.
   - Cobro con Tarjeta o Transferencia: el banco y los últimos 4 dígitos de la tarjeta se solicitan únicamente en el modal de cobro final (no durante el armado de la factura).
   - Créditos (CXC) en Facturación: buscador de clientes con coincidencias inmediatas, barra visual de consumo de límite de crédito y envío/descarga de Estado de Cuenta.
   - Historial y Notas de Crédito optimizados (rápidos en todos los navegadores): reimpresión PDF con nombre real de cada producto, reenvío de correo DTE (PDF + JSON) y emisión de Nota de Crédito (NC 05).
   - Arqueo y Cierre de Caja: cuadre físico, auditoría BMS + IA, Visto Bueno del Cajero e Historial de Cortes en pestaña dedicada; actualiza automáticamente la fecha de jornada al cerrar corte.

3. LOGÍSTICA, INVENTARIO, PRECIOS BMS, FRACCIONAMIENTO, COMBOS Y TRASLADOS (/logistica):
   - 1. Inventario & Catálogo: Existencias consolidado y por bodega, Catálogo Maestro, Editor de Precios BMS (con todas las unidades de medida: 1/4, 1/8, 1/16, 1/32, Galón, Yarda, Pie, Metro, Libra, Kg, Rollo, Caja), opción para marcar productos como "Insumo/Envase vinculable" (lo excluye de Stock Estancado en CRM/BMS), Carga Masiva y Auditoría/Toma Física.
   - 2. Fraccionamiento & Envasado (simplificado en 2 pasos): Paso 1 selecciona Producto Padre y unidad sincronizada con Precios BMS; Paso 2 habilita fracciones, vincula envase/tapa/extra con etiquetas genéricas (líquido/envase/insumo) y fija PVP. Descuenta exactamente 1 envase por fracción vendida (no el denominador).
   - 3. Producción, Fórmulas BOM y Combos: Combos permiten agregar productos normales y fraccionados; los códigos de consumo para producción llevan distintivo para que el BMS no sugiera comprarlos a proveedores.
   - 4. Traslados entre Bodegas y Reabastecimiento: Reabastecer envía sugerencias directo al BMS y al Asistente Operativo; Despacho con ventana grande de Picking Físico con autoguardado y Modo Exprés.
   - 5. Kardex Valorizado FIFO: trazabilidad completa de entradas, salidas, fraccionamientos, producción y traslados.

4. COMPRAS, PROVEEDORES Y BANDEJA DTE GMAIL (/compras):
   - 1. Registro de Compras DTE: carga inventario, Kardex FIFO, Libro de Compras IVA y genera CXP si es al crédito.
   - 2. Órdenes de Compra a Proveedores: paso 2 con campos claramente etiquetados para Código, Cantidad y Costo/Precio unitario; enlazado con sugerencias del BMS.
   - 3. Bandeja DTE Gmail: lee facturas JSON desde Gmail, permite ingresar compras con 1 clic o eliminar/descartar facturas pendientes no ingresadas.

5. TESORERÍA PRO — FINANZAS, CXC, CXP, QUEDAN, BANCOS Y NÓMINA (/finanzas):
   - Barra ejecutiva superior de Liquidez Semanal: Efectivo en Bancos + Cobros próximos 7d - Pagos próximos 7d = Liquidez Proyectada.
   - 1. Cuentas por Cobrar (CXC Pro): Buscador por cliente (sin saturar la pantalla con todos los abonos globales), tiras de Antigüedad de Saldos (Aging: Al día / 1-30 / 31-60 / 61-90 / +90d), seguimiento de cobranza con Promesas de Pago y Cobro Multi-Factura (FIFO automático o Manual) que emite Recibo Oficial imprimible REC-YYYY-NNNN y asienta automáticamente en Libro Diario y Bancos.
   - 2. Cuentas por Pagar (CXP Pro): Flujo unificado sin pasos redundantes; vista por Proveedor con Aging, selección múltiple para Corrida de Pagos (Payment Run), autorización obligatoria con PIN de Seguridad interno y emisión de Comprobante de Egreso EGR-YYYY-NNNN.
   - 3. Gestión de Quedan: permite seleccionar facturas reales de proveedores directamente al emitir un Quedan.
   - 4. Bancos & Pagos TXT: cuentas bancarias, saldos reales sincronizados con CXC/CXP y archivos TXT masivos.
   - 5. Flujo de Caja (Cash Flow): proyección a 30, 60 y 90 días.
   - 6. Nómina, Bonos & Anticipos: cálculo legal El Salvador (ISSS 3% máx $30, AFP 7.25%, ISR 4 tramos).

6. CRM COMERCIAL (/crm):
   - 1. Embudo Comercial Kanban.
   - 2. Foco de Venta — Stock Estancado: muestra únicamente productos vendibles sin rotación (>30 días), excluyendo automáticamente insumos/envases vinculados y productos fabricados.
   - 3. Retención de Clientes: inactivos (30/60/90/180 días) con WhatsApp y Correo en 1 clic.
   - 4. Mapa de Rutas (Vendedores): mapa interactivo con Google Maps y Waze GPS.

7. CONTABILIDAD, ASISTENTE IA Y CENTRO FISCAL DTE v2.0 MULTI-TENANT (/accounting):
   - Libro Diario (Partida Doble automática), Mayor, Balance, Estado de Resultados (P&L), Libros de IVA (CF, CCF, Compras), Declaraciones F-07 y F-14, y Centro de Auditoría Manual.
   - Asistente Contable IA lateral compacto: explica conceptos contables (asentar, Debe/Haber, IVA, F-07) y genera borradores de partidas cuadradas listas para aprobar.
   - Centro Fiscal DTE v2.0 Multi-Tenant (Ministerio de Hacienda El Salvador):
     * Pestaña 1 — Empresas y Bóveda Cifrada: ficha fiscal independiente por empresa (NIT, NRC, giro, establecimiento M001, punto venta P001) y bóveda AES-256-GCM en servidor para credenciales API y certificados .crt separados por ambiente (Pruebas 00 y Producción 01).
     * Interruptor de Ambiente Blindado con PIN Interno: permite alternar entre Simulador, MH Pruebas (00 — apitest.dtes.mh.gob.sv) y MH Producción (01 — api.dtes.mh.gob.sv). Tanto entrar a MH Pruebas (00) como a MH Producción (01) exige obligatoriamente el PIN de autorización interno.
     * Firmador JWS RS512 nativo en Node.js (sin servidor externo) + motor modular DTE v2.0 (DTE-01, DTE-03, DTE-05, DTE-06, DTE-14, Invalidación y Contingencia).
     * Pestaña 2 — Asistente de Certificación MH: diagnóstico Pre-Flight de certificado y token JWT, paquete configurable de pruebas mínimas, ejecución automatizada en vivo (enlazando NC e Invalidaciones automáticamente) y descarga de Acta Excel/JSON con códigos de generación y sellos recibidos.
     * Pestaña 3 — Bitácora DTE: historial de envíos, reintentos y visor JSON.

8. DIRECTORIO COMERCIAL (/directorio):
   - Gestión de Clientes y Proveedores con NIT, NRC, Giro, Correo DTE y exportación a Excel.
   - Asignar o modificar límite de crédito a cualquier cliente (nuevo o existente) requiere siempre el PIN de Seguridad unificado, independientemente del rol.

9. GERENCIA, RED NEURONAL, CENTRO BMS Y USUARIOS (/management):
   - Banner contextual de 1 línea en cada pestaña explicando su propósito exacto.
   - Red Neuronal & Analítica Profunda:
     * Rotación de inventario indicando claramente alcance Global vs Por Bodega.
     * Churn de Clientes y Riesgo de Impago Crediticio (incluyendo promesas de pago rotas de CXC).
     * Pronóstico Neuronal de Liquidez & Tesorería (7 días y 30 días) conectado en vivo a Bancos, CXC neta, CXP neta y pagos autorizados.
   - Centro BMS Unificado: consola central para coordinar alertas de inventario, créditos, notas de crédito y pedidos de todas las tiendas.
   - Gestión de Usuarios, Roles y PIN Unificado: creación/edición con persistencia garantizada en Supabase Auth + profiles + registro del sistema, cambio seguro de contraseña (cifrada en Auth, nunca mostrada en texto plano) y PIN personal unificado válido para Créditos en Directorio/POS, Pagos CXP en Finanzas y cambio de ambiente MH Pruebas/Producción en Centro Fiscal DTE.
`;

const MODULE_BLUEPRINTS: Record<string, string> = {
  'Inicio / Dashboard General': 'Panel principal (/): Píldoras BMS en vivo (reabastecimiento, pedidos, créditos, stock estancado), íconos iluminados por módulo y Agenda Táctica con prioridades.',
  'Facturación y Ventas': 'Pestañas en /billing: 1. POS [TOUR:tab-pos] (fecha activa, buscador clientes al escribir, Fracción Auto, cobro tarjeta/transferencia en modal final). 2. Cotizaciones (con fracciones). 3. Historial y Notas de Crédito optimizados (PDF con nombres reales y correo DTE). 4. Arqueo / Cierre + Historial de Cortes separado. 5. Créditos CXC (buscador + barra de consumo + Estado de Cuenta).',
  'Inventario y Logística': '5 Pestañas en /logistica: 1. Inventario & Catálogo + Precios BMS (unidades 1/4, 1/8, 1/16, 1/32 y marca de insumo vinculable). 2. Fraccionamiento simplificado en 2 pasos (envase 1:1). 3. Producción BOM y Combos (con fracciones y distintivo de consumo interno). 4. Traslados + Reabastecer hacia BMS + Picking autoguardado. 5. Kardex FIFO.',
  'Registro de Compras': 'Pestañas en /compras: 1. Registro de Compras DTE. 2. Órdenes de Compra (paso 2 con Cantidad y Precio claros). 3. Bandeja DTE Gmail (ingresar o descartar pendientes).',
  'Registro de Clientes': 'Directorio Comercial (/directorio): Clientes y Proveedores con NIT/NRC/Correo DTE, exportación Excel y PIN obligatorio para asignar/editar límite de crédito.',
  'Contabilidad y Finanzas': 'Contabilidad (/accounting): Libro Diario, Mayor, Balance, P&L, Libros IVA, F-07/F-14, Asistente Contable IA compacto y Centro Fiscal DTE v2.0 Multi-Tenant (Bóveda cifrada + Switch con PIN para MH Pruebas/Producción + Asistente de Certificación MH).',
  'CRM Comercial': '4 Pestañas en /crm: 1. Embudo Kanban [TOUR:tab-kanban]. 2. Stock Estancado [TOUR:tab-foco] (excluye insumos vinculados). 3. Retención de Clientes [TOUR:tab-retention]. 4. Mapa de Rutas GPS [TOUR:tab-mapa].',
  'Gerencia y Reportes': 'Gerencia (/management): Banner explicativo por pestaña, Red Neuronal (Rotación Global/Bodega, Churn, Riesgo Impago, Pronóstico Liquidez 7d/30d), Centro BMS Unificado, Usuarios/Roles/PIN unificado, Sucursales y Perfil Fiscal.',
  'Módulo Institucional': 'Licitaciones, Contratos, Proyectos y P&L por Proyecto.',
  'Finanzas y Créditos': 'Tesorería Pro (/finanzas): Barra de Liquidez Semanal + 6 Pestañas: 1. CXC Pro (Buscador, Aging, Promesas, Cobro FIFO/Manual con Recibo REC). 2. CXP Pro (Corrida de Pagos con PIN y Egreso EGR). 3. Quedan con selector de facturas proveedor. 4. Bancos & TXT. 5. Cash Flow. 6. Nómina El Salvador.',
  'Centro Documental': 'Creación y gestión de documentos internos.'
};

function buildBmsDirectResponse(userText: string, bmsData: any): {
  response: string;
  ncAlertProposal?: {
    type: 'COMPRA_PROVEEDOR' | 'VENTA_CLIENTE';
    entityName: string;
    invoiceRef?: string;
    itemsSummary: string;
    estimatedAmount?: number;
  } | null;
  orderProposal?: {
    supplierName: string;
    supplierNit?: string;
    items: Array<{ sku: string; name: string; quantity: number; cost: number }>;
    notes: string;
  } | null;
} | null {
  const lower = userText.toLowerCase();
  const stats = bmsData?.stats || {};
  const ncAlerts: any[] = Array.isArray(bmsData?.pendingNcAlerts) ? bmsData.pendingNcAlerts : [];
  const pendingNc = ncAlerts.filter(a => a.status === 'PENDIENTE');
  const clientDue: any[] = Array.isArray(bmsData?.creditDueAlerts?.clientAlerts) ? bmsData.creditDueAlerts.clientAlerts : [];
  const supplierDue: any[] = Array.isArray(bmsData?.creditDueAlerts?.supplierAlerts) ? bmsData.creditDueAlerts.supplierAlerts : [];
  const catalog: Array<{ sku: string; name: string; price?: number; cost?: number; min_stock?: number; stock?: number }> = Array.isArray(bmsData?.catalog) ? bmsData.catalog : [];
  const lowStockItems: Array<{ sku: string; name: string; stock: number; minStock: number; suggestedQty: number; cost: number }> = Array.isArray(bmsData?.lowStockItems) ? bmsData.lowStockItems : [];
  const suppliersList: Array<{ name: string; nit?: string }> = Array.isArray(bmsData?.suppliers) ? bmsData.suppliers : [];

  // 0. Generar automáticamente una Orden de Pedido / Compra (específica o basada en stock bajo real)
  const wantsOrder = /(orden de pedido|orden de compra|genera.*pedido|genera.*orden|haz.*pedido|haz.*orden|crea.*pedido|crea.*orden|hacer.*orden|hacer.*pedido|pide|pedir|pidan|ordena|ordenar|solicita.*pedido|abastece|reabastece|compra.*emergencia|pedido.*proveedor|necesito que se pidan|necesito.*pedido)/i.test(lower);
  const isOnlyAskingHowOrStatus = /(c[oó]mo funciona|qu[eé] pedidos|cu[aá]ntos pedidos|estado de los pedidos|ver pedidos)/i.test(lower);

  if (wantsOrder && !isOnlyAskingHowOrStatus) {
    const qtyMatch = userText.match(/\b(\d+(?:[.,]\d{1,2})?)\b/);
    const explicitQty = qtyMatch ? Math.max(1, Math.round(parseFloat(qtyMatch[1].replace(',', '.')) || 1)) : null;

    // Buscar proveedor mencionado (coincidencia con directorio o texto tras "a " / "proveedor ")
    let matchedSupplier = suppliersList.find(s =>
      s.name && lower.includes(s.name.toLowerCase())
    );
    if (!matchedSupplier) {
      const supAfterA = userText.match(/(?:a proveedor|al proveedor|proveedor|para proveedor)\s+([A-ZÁÉÍÓÚÑa-záéíóúñ0-9 .&-]{3,35})/i);
      const rawSup = supAfterA?.[1]?.trim();
      if (rawSup) {
        matchedSupplier = suppliersList.find(s => s.name?.toLowerCase().includes(rawSup.toLowerCase())) || { name: rawSup };
      }
    }
    const supplierName = matchedSupplier?.name || suppliersList[0]?.name || 'Proveedor Principal';
    const supplierNit = matchedSupplier?.nit || '';

    // Buscar producto(s) mencionados en el catálogo por palabras clave
    const stopWords = new Set([
      'pide', 'pedir', 'pidan', 'ordena', 'ordenar', 'orden', 'pedido', 'compra', 'genera', 'generame',
      'genérame', 'generar', 'crea', 'creame', 'créame', 'crear', 'haz', 'hazme', 'hacer', 'necesito',
      'que', 'para', 'con', 'del', 'las', 'los', 'una', 'uno', 'unos', 'unas', 'proveedor', 'emergencia',
      'sandbox', 'unidades', 'uds', 'por', 'favor', 'automatica', 'automática', 'automaticamente',
      'automáticamente', 'stock', 'bajo', 'faltante', 'faltantes', 'agotado', 'agotados', 'reabastecer',
      'abastecer', 'inventario', 'productos', 'producto', 'aqui', 'aquí', 'ahora', 'hoy', 'tambien', 'también'
    ]);
    const cleanWords = lower
      .replace(/[^a-záéíóúñ0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 3 && !stopWords.has(w) && !/^\d+$/.test(w));

    const scoredProds: Array<{ prod: typeof catalog[number]; score: number }> = [];
    if (cleanWords.length > 0) {
      for (const prod of catalog) {
        const hay = `${prod.sku} ${prod.name}`.toLowerCase();
        let score = 0;
        for (const w of cleanWords) {
          if (hay.includes(w)) score += w.length;
        }
        if (score >= 4) {
          scoredProds.push({ prod, score });
        }
      }
      scoredProds.sort((a, b) => b.score - a.score);
    }

    const wantsRestockAll = /(stock bajo|agotad|faltant|reabastec|autom[aá]tic|lo que falta|todos)/i.test(lower) || scoredProds.length === 0;

    let orderItems: Array<{ sku: string; name: string; quantity: number; cost: number }> = [];

    if (!wantsRestockAll && scoredProds.length > 0) {
      const top = scoredProds[0].prod;
      const unitCost = Number(top.cost || (top.price ? Number(top.price) * 0.65 : 10));
      orderItems = [{
        sku: top.sku,
        name: top.name,
        quantity: explicitQty || Math.max(5, Number(top.min_stock || 10)),
        cost: Number(unitCost.toFixed(2)),
      }];
    } else if (lowStockItems.length > 0) {
      orderItems = lowStockItems.slice(0, 8).map(it => ({
        sku: it.sku,
        name: it.name,
        quantity: explicitQty || Math.max(1, it.suggestedQty || 10),
        cost: Number((it.cost || 10).toFixed(2)),
      }));
    } else if (scoredProds.length > 0) {
      const top = scoredProds[0].prod;
      const unitCost = Number(top.cost || (top.price ? Number(top.price) * 0.65 : 10));
      orderItems = [{
        sku: top.sku,
        name: top.name,
        quantity: explicitQty || 10,
        cost: Number(unitCost.toFixed(2)),
      }];
    } else if (catalog.length > 0) {
      orderItems = catalog.slice(0, 5).map(prod => ({
        sku: prod.sku,
        name: prod.name,
        quantity: explicitQty || 10,
        cost: Number((Number(prod.cost || (prod.price ? Number(prod.price) * 0.65 : 10))).toFixed(2)),
      }));
    }

    if (orderItems.length > 0) {
      const totalEst = orderItems.reduce((acc, it) => acc + it.quantity * it.cost, 0);
      const summaryLabel =
        orderItems.length === 1
          ? `**${orderItems[0].quantity}x ${orderItems[0].name}** (${orderItems[0].sku})`
          : `**${orderItems.length} producto(s)** ${lowStockItems.length > 0 && wantsRestockAll ? 'con stock bajo/crítico del inventario' : 'del catálogo'}`;

      return {
        response: `Listo — generé automáticamente la **Orden de Pedido** con ${summaryLabel} para **${supplierName}** (Total estimado: **$${totalEst.toFixed(2)}**).\n\nRevísala en la tarjeta de abajo y pulsa **Crear Orden en Compras** para guardarla al instante en **Compras → Órdenes de Compra**.`,
        orderProposal: {
          supplierName,
          supplierNit,
          items: orderItems,
          notes: `Orden de pedido autogenerada por NexBot: "${userText.trim().slice(0, 110)}"`,
        },
      };
    }
  }

  // 1. Crear aviso de devolución / Nota de Crédito pendiente en el BMS
  if (/(avisa|recordatorio|recu[eé]rdame|regresar|devolver|devoluci[oó]n|esperando nota de cr[eé]dito|pendiente.*nota de cr[eé]dito)/i.test(lower) && !/(qu[eé] notas|cu[aá]les|tengo pendientes)/i.test(lower)) {
    const isClient = /(cliente|venta|nos devuelven)/i.test(lower);
    const invMatch = userText.match(/(?:factura|ccf|doc|documento|ref|#)\s*[:#]?\s*([A-Za-z0-9\-]+)/i);
    const amtMatch = userText.match(/\$\s*(\d+(?:[.,]\d{1,2})?)/);
    const provMatch = userText.match(/(?:a|de|proveedor|cliente)\s+([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ0-9 .&-]{2,35})/i);
    const entityName = (provMatch?.[1] || (isClient ? 'Cliente' : 'Proveedor')).trim();

    return {
      response: `Preparé el **aviso de devolución y Nota de Crédito pendiente** para el BMS (**${entityName}**). Revisa la tarjeta abajo y pulsa **Guardar Aviso en BMS** para que el sistema vigile cuando caiga la NC.`,
      ncAlertProposal: {
        type: isClient ? 'VENTA_CLIENTE' : 'COMPRA_PROVEEDOR',
        entityName,
        invoiceRef: invMatch?.[1],
        itemsSummary: userText.trim().slice(0, 130),
        estimatedAmount: amtMatch ? Math.round(parseFloat(amtMatch[1].replace(',', '.')) * 100) / 100 : undefined,
      },
    };
  }

  // 2. Consultar Notas de Crédito pendientes
  if (/(qu[eé] notas de cr[eé]dito|nc pendientes|notas de cr[eé]dito pendientes|devoluciones pendientes)/i.test(lower)) {
    if (pendingNc.length === 0) {
      return { response: '✅ No tienes Notas de Crédito pendientes en el BMS en este momento.' };
    }
    return {
      response: [
        `🔔 **Notas de Crédito pendientes en el BMS (${pendingNc.length}):**`,
        ...pendingNc.map(
          n => `• **${n.entityName}**${n.invoiceRef ? ` (Fact. ${n.invoiceRef})` : ''}: ${n.itemsSummary}${n.estimatedAmount ? ` · Est. $${Number(n.estimatedAmount).toFixed(2)}` : ''}`
        ),
        `\nCuando apliques la NC en **Compras → Notas de Crédito**, el BMS cerrará el aviso automáticamente.`,
      ].join('\n'),
    };
  }

  // 3. Resumen en vivo del BMS y créditos vencidos/por vencer
  if (/(alertas.*bms|resumen.*bms|qu[eé] tiene el bms|cr[eé]ditos vencidos|por vencer|estado hoy|qu[eé] hay pendiente)/i.test(lower)) {
    const lines = [
      `⚡ **Estado en vivo del BMS:**`,
      `• **Productos por pedir (stock crítico):** ${stats.zeroStockProductsCount ?? 0} SKU(s)`,
      `• **Pedidos a proveedor pendientes:** ${stats.pendingOrdersCount ?? 0}`,
      `• **Stock estancado (>30 días):** ${stats.stagnantProductsCount ?? 0} SKU(s)`,
      `• **Notas de Crédito pendientes de recibir:** ${pendingNc.length}`,
      `• **Créditos vencidos / por vencer (≤5 días):** ${clientDue.length} Cliente(s) CxC · ${supplierDue.length} Proveedor(es) CxP`,
    ];

    if (clientDue.length > 0) {
      lines.push(`\n**Clientes CxC urgentes:**`);
      clientDue.slice(0, 3).forEach(c => {
        lines.push(`- ${c.entityName} ($${Number(c.balance).toFixed(2)}) — ${c.isOverdue ? `Vencida ${Math.abs(c.daysDiff)}d` : `Vence en ${c.daysDiff}d`}`);
      });
    }
    if (supplierDue.length > 0) {
      lines.push(`\n**Proveedores CxP urgentes:**`);
      supplierDue.slice(0, 3).forEach(s => {
        lines.push(`- ${s.entityName} ($${Number(s.balance).toFixed(2)}) — ${s.isOverdue ? `Vencida ${Math.abs(s.daysDiff)}d` : `Vence en ${s.daysDiff}d`}`);
      });
    }
    return { response: lines.join('\n') };
  }

  return null;
}

function buildLocalErpGuideResponse(userText: string, currentModule?: string): string | null {
  const lower = (userText || '').toLowerCase();

  if (/(dte|hacienda|certific|certificado|\.crt|pruebas|producci[oó]n|b[oó]veda|jws|v2\.0)/i.test(lower)) {
    return [
      `🏛️ **Guía Paso a Paso: Centro Fiscal DTE v2.0 y Certificación MH**`,
      `**Paso 1:** Ve a **Contabilidad (/accounting)** y abre la pestaña **Centro Fiscal DTE v2.0 (Hacienda)**.`,
      `**Paso 2:** En **1. Empresas y Bóveda Cifrada**, crea o selecciona tu empresa emisora, completa NIT, NRC, actividad económica y carga tu archivo **.crt** + clave privada + contraseña API (separados para Pruebas y Producción; se guardan cifrados con AES-256-GCM en servidor).`,
      `**Paso 3:** Usa el **Interruptor de Ambiente** arriba para activar **MH Pruebas (00)** o **MH Producción (01)**. Ambos exigen tu **PIN de Autorización Interno** (el de Gerencia → Gestión de Usuarios).`,
      `**Paso 4:** Para certificar un cliente nuevo ante Hacienda, abre **2. Asistente de Certificación MH**, pulsa **Validar Conexión y Certificado**, elige el paquete de pruebas (DTE-01, 03, 05, 06, 14, Invalidación y Contingencia) y ejecuta el lote para descargar el **Acta Excel/JSON** con todos los sellos recibidos.`,
    ].join('\n');
  }

  if (/(pin|contrase[nñ]a|usuario|permiso|rol|acceso)/i.test(lower)) {
    return [
      `🔐 **Guía Paso a Paso: Gestión de Usuarios, Contraseñas y PIN Unificado**`,
      `**Paso 1:** Ve a **Gerencia (/management) → Gestión de Usuarios**.`,
      `**Paso 2:** Crea o edita el usuario, asigna Rol, Sucursal, Caja POS y define su **PIN personal de autorización**.`,
      `**Paso 3:** Si necesitas cambiar la contraseña, escríbela en el campo **Nueva Contraseña** (Supabase Auth guarda las contraseñas cifradas y nunca las muestra en texto plano) y guarda.`,
      `**Paso 4:** Ese mismo PIN unificado autoriza límites de crédito en **Directorio/POS**, pagos de proveedores en **Finanzas CXP** y cambios a **MH Pruebas (00) / Producción (01)** en **Centro Fiscal DTE**.`,
    ].join('\n');
  }

  if (/(cxc|cobrar|abono|recibo|aging|promesa|estado de cuenta)/i.test(lower)) {
    return [
      `💵 **Guía Paso a Paso: Tesorería Pro — Cuentas por Cobrar (CXC)**`,
      `**Paso 1:** Ve a **Finanzas (/finanzas) → 1. Cuentas por Cobrar (CXC)** (o **Facturación → Créditos** para consulta rápida).`,
      `**Paso 2:** Escribe el nombre del cliente en el buscador para ver su expediente, barra de consumo de crédito y tira de antigüedad (**Al día / 1-30 / 31-60 / 61-90 / +90d**).`,
      `**Paso 3:** Pulsa **Cobro Multi-Factura** para aplicar un pago en modo **FIFO automático** o **Manual**; el sistema emite el **Recibo Oficial (REC-YYYY-NNNN)**, asienta en Libro Diario y actualiza el saldo bancario y la Red Neuronal.`,
      `**Paso 4:** También puedes registrar **Promesas de Pago** o compartir el Estado de Cuenta por WhatsApp.`,
    ].join('\n');
  }

  if (/(cxp|pagar|corrida|egreso|quedan|proveedor.*pago)/i.test(lower)) {
    return [
      `🏦 **Guía Paso a Paso: Tesorería Pro — Cuentas por Pagar (CXP) y Quedan**`,
      `**Paso 1:** Ve a **Finanzas (/finanzas) → 2. Cuentas por Pagar (CXP)**.`,
      `**Paso 2:** Agrupa por proveedor o vencimiento, selecciona las facturas que vas a liquidar en la **Corrida de Pagos (Payment Run)** y elige la cuenta bancaria.`,
      `**Paso 3:** Autoriza el pago ingresando tu **PIN de Seguridad unificado**; el sistema genera el **Comprobante de Egreso (EGR-YYYY-NNNN)** y asienta en Libro Diario automáticamente.`,
      `**Paso 4:** Para emitir un Quedan, ve a **3. Gestión de Quedan** y selecciona directamente las facturas del proveedor desde el desplegable.`,
    ].join('\n');
  }

  if (/(fracci[oó]n|envase|insumo|combo|precio bms|medida|1\/4|1\/32)/i.test(lower)) {
    return [
      `🧪 **Guía Paso a Paso: Precios BMS, Fraccionamiento y Combos**`,
      `**Paso 1:** Ve a **Logística (/logistica) → 1. Inventario & Catálogo → Precios BMS** para definir la unidad de medida (1/4, 1/8, 1/16, 1/32, Galón, Yarda, Metro, etc.) y marcar si un producto es **Insumo/Envase vinculable** (así no saldrá en Stock Estancado del CRM).`,
      `**Paso 2:** En **2. Fraccionamiento & Envasado**, selecciona el Producto Padre en el Paso 1 y en el Paso 2 activa sus fracciones permitidas, vincula envase/tapa/extra y fija el PVP (descuenta exactamente 1 envase por unidad vendida).`,
      `**Paso 3:** En **3. Producción & Combos** puedes armar combos usando tanto productos normales como fraccionados.`,
    ].join('\n');
  }

  if (/(traslado|picking|reabastec|bodega|kardex)/i.test(lower)) {
    return [
      `🚚 **Guía Paso a Paso: Traslados, Reabastecimiento y Picking**`,
      `**Paso 1:** Ve a **Logística (/logistica) → 4. Traslados entre Bodegas**.`,
      `**Paso 2:** Usa **Reabastecer** para enviar sugerencias de compra/reposición directamente al **BMS y Asistente Operativo** (visible entre sucursales).`,
      `**Paso 3:** En **Despachar**, abre la solicitud para hacer el **Picking Físico** con autoguardado automático, luego confirma la **Recepción en Destino** y revisa el movimiento en **5. Kardex Valorizado FIFO**.`,
    ].join('\n');
  }

  if (/(factur|pos|cotizaci|arqueo|corte|tarjeta|transferencia|nota de cr[eé]dito)/i.test(lower)) {
    return [
      `🧾 **Guía Paso a Paso: Facturación POS, Cotizaciones y Arqueo**`,
      `**Paso 1:** En **Facturación (/billing)** verifica tu Caja POS, Bodega y la fecha activa de jornada.`,
      `**Paso 2:** Escribe el nombre del cliente para ver coincidencias inmediatas y agrega productos, fracciones (**Fracción Auto ▾**) o pasa una **Cotización / Pre-Factura** directo a caja.`,
      `**Paso 3:** Al cobrar con **Tarjeta o Transferencia**, el banco y los últimos 4 dígitos se solicitan directamente en el modal de cobro final.`,
      `**Paso 4:** En **Arqueo / Cierre** realiza tu cuadre diario (consulta cierres previos en la pestaña **Historial de Cortes**); al cerrar corte la jornada avanza automáticamente.`,
    ].join('\n');
  }

  if (/(red neuronal|neuronal|churn|liquidez|pron[oó]stico|rotaci[oó]n|gerencia)/i.test(lower)) {
    return [
      `🧠 **Guía Paso a Paso: Red Neuronal y Analítica en Gerencia**`,
      `**Paso 1:** Ve a **Gerencia (/management) → Red Neuronal & Analítica Profunda**.`,
      `**Paso 2:** Revisa **Rotación de Inventario** (con indicador claro de alcance Global vs Por Bodega), **Churn de Clientes** y **Riesgo de Impago Crediticio** (que incluye promesas de pago rotas de CXC).`,
      `**Paso 3:** Consulta el panel **Pronóstico Neuronal de Liquidez & Tesorería (7d / 30d)** alimentado en vivo por tus saldos bancarios, CXC neta y CXP neta.`,
    ].join('\n');
  }

  if (/(asentar|libro diario|iva|f07|f14|contabilidad|balanza|partida)/i.test(lower)) {
    return [
      `📚 **Guía Paso a Paso: Contabilidad, Partida Doble y Reportes IVA**`,
      `**Paso 1:** Ve a **Contabilidad (/accounting)** para revisar **Libro Diario** (asientos automáticos de ventas, compras, REC y EGR), **Mayor**, **Balanza** y **Estado de Resultados (P&L)**.`,
      `**Paso 2:** Usa el **Asistente Contable IA** en el panel lateral compacto para consultar dudas (ej. "¿Qué significa asentar?") o redactar una partida manual cuadrada (Debe = Haber) y aprobarla en 1 clic.`,
      `**Paso 3:** En las pestañas tributarias genera **Libros de IVA** y borradores de **F-07 / F-14**.`,
    ].join('\n');
  }

  if (/(compra|dte gmail|orden de compra|stock estancado|crm|ruta)/i.test(lower)) {
    return [
      `📦 **Guía Paso a Paso: Compras DTE y CRM Comercial**`,
      `**Compras (/compras):** En **Órdenes de Compra** llena Código, Cantidad y Costo en el Paso 2; en **Bandeja DTE Gmail** ingresa las facturas JSON recibidas o descarta las que no correspondan.`,
      `**CRM (/crm):** Gestiona oportunidades en **Embudo Kanban**, convierte productos sin rotación en **Stock Estancado** (excluye insumos vinculados automáticamente), recupera clientes en **Retención** y navega en campo con **Mapa de Rutas GPS**.`,
    ].join('\n');
  }

  if (/(ayuda|manual|m[oó]dulos|qu[eé] puedes hacer|c[oó]mo funciona|gu[ií]a)/i.test(lower)) {
    return [
      `📘 **Guía General de ERP-NEXWAY (${currentModule || 'Todos los Módulos'})**`,
      `Pregúntame paso a paso sobre cualquier módulo y te guío al instante:`,
      `• **Facturación POS, Cotizaciones y Arqueo** (\`/billing\`)`,
      `• **Logística, Precios BMS, Fraccionamiento, Combos y Traslados** (\`/logistica\`)`,
      `• **Compras, Órdenes y Bandeja DTE Gmail** (\`/compras\`)`,
      `• **Tesorería Pro: CXC (REC), CXP con PIN (EGR), Quedan, Bancos y Nómina** (\`/finanzas\`)`,
      `• **Contabilidad, Libros IVA y Centro Fiscal DTE v2.0 + Certificación MH** (\`/accounting\`)`,
      `• **CRM Comercial, Stock Estancado y Mapa de Rutas** (\`/crm\`)`,
      `• **Gerencia, Red Neuronal, Centro BMS y Usuarios/PIN Unificado** (\`/management\`)`,
    ].join('\n');
  }

  return null;
}

export async function POST(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;

  let fallbackGuide: string | null = null;
  try {
    const quotaCheck = await assertAndConsumeAiQuotaServer(req);
    if (!quotaCheck.allowed) {
      return NextResponse.json(
        {
          error: quotaCheck.message,
          code: quotaCheck.code,
          response: `🔒 ${quotaCheck.message}`,
        },
        { status: 403 }
      );
    }

    const { messages, currentModule, bmsData } = await req.json();

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json(
        { error: 'El historial de mensajes es requerido y debe ser un arreglo.' },
        { status: 400 }
      );
    }

    const lastUserMessage = [...messages].reverse().find((m: any) => m.role === 'user')?.content || '';

    // Atajo inteligente BMS + IA (funciona al instante con datos reales en vivo)
    const directBms = buildBmsDirectResponse(String(lastUserMessage), bmsData);
    if (directBms) {
      return NextResponse.json(directBms);
    }

    const localGuide = buildLocalErpGuideResponse(String(lastUserMessage), currentModule);
    fallbackGuide = localGuide;

    if (!genAI) {
      if (localGuide) {
        return NextResponse.json({ response: localGuide });
      }
      const activeAlerts = Array.isArray(bmsData?.criticalProductsList)
        ? bmsData.criticalProductsList.length
        : 0;
      const pendingOrders = Number(bmsData?.pendingOrdersCount || 0);
      return NextResponse.json({
        response: `Estoy operando en **modo local BMS + Manual ERP-NEXWAY**.\n\n📊 **Estado en vivo (${currentModule || 'ERP'}):**\n• Productos en nivel crítico / reorden: **${activeAlerts}**\n• Órdenes de compra pendientes: **${pendingOrders}**\n\nPuedes preguntarme directamente:\n- **"¿Cómo configuro DTE v2.0 y certifico en Hacienda?"**\n- **"¿Cómo hago un cobro CXC o pago CXP con PIN?"**\n- **"¿Cómo configuro fracciones y envases?"**\n- **"¿Qué alertas tiene el BMS hoy?"**`,
      });
    }

    const model = genAI.getGenerativeModel({
      model: 'gemini-2.5-flash',
      systemInstruction: SYSTEM_INSTRUCTIONS,
    });

    const contents = messages.map((msg: any) => {
      let role = 'user';
      if (msg.role === 'assistant' || msg.role === 'model') {
        role = 'model';
      }
      return {
        role,
        parts: [{ text: msg.content || '' }]
      };
    });

    if (contents.length > 0) {
      const lastMsg = contents[contents.length - 1];
      if (lastMsg.role === 'user') {
        let contextPrefix = `[Contexto del ERP: El usuario está actualmente en el módulo de "${currentModule || 'Panel Principal'}"]\n`;

        if (currentModule && MODULE_BLUEPRINTS[currentModule]) {
          contextPrefix += `[Guía del Módulo Actual: ${MODULE_BLUEPRINTS[currentModule]}]\n`;
        }

        if (bmsData) {
          contextPrefix += `[Datos en Vivo del BMS: ${JSON.stringify(bmsData)}]\n`;
        }
        lastMsg.parts[0].text = `${contextPrefix}\n${lastMsg.parts[0].text}`;
      }
    }

    const result = await model.generateContent({
      contents,
      generationConfig: {
        maxOutputTokens: 1100,
        temperature: 0.6,
      }
    });

    const responseText = result.response.text();

    return NextResponse.json({ response: responseText });
  } catch (error: any) {
    console.error('Error en API chat-asistente (fallback local activado):', error?.message || error);
    if (fallbackGuide) {
      return NextResponse.json({ response: fallbackGuide });
    }
    return NextResponse.json({
      response:
        '⚡ **NexBot (Modo Local Activo):** Tu consulta se atendió usando la base de conocimiento local del ERP.\n\nPuedes consultarme en tiempo real:\n• **"¿Cómo configuro DTE v2.0 y certifico en Hacienda?"**\n• **"¿Cómo hago un cobro CXC o pago CXP con PIN?"**\n• **"¿Cómo configuro fracciones, envases y combos?"**\n• **"¿Qué alertas tiene el BMS hoy?"**\n• **"¿Qué NC están pendientes?"**',
    });
  }
}
