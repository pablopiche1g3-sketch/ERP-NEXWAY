import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rootDir = process.cwd();
const outPdfPath = path.join(rootDir, 'docs', 'Manual_de_Uso_ERP_NEXWAY.pdf');
const tmpHtmlPath = path.join(rootDir, 'docs', '_manual_visual_tmp.html');

const modules = [
  {
    num: '01',
    icon: '🏠',
    color: '#4f46e5',
    softBg: '#eef2ff',
    title: 'Inicio y Asistente Operativo',
    subtitle: 'Tu tablero diario para saber qué necesita atención hoy',
    who: 'Dueños, Gerentes y Encargados',
    flow: ['Abre Inicio', 'Revisa avisos de color', 'Haz clic y resuelve en 1 paso'],
    tabs: [
      {
        name: 'Buscador Rápido de Existencias',
        what: 'Escribe el nombre o código de cualquier producto (se pone en MAYÚSCULAS solo) y mira al instante cuántas unidades hay en cada bodega.',
        tip: 'Puedes enviarlo directo a Facturación con un clic.'
      },
      {
        name: 'Barra del Asistente Operativo',
        what: 'Muestra contadores vivos: productos por pedir, pedidos pendientes, traslados de tiendas, productos sin venta y créditos por vencer.',
        tip: 'Los créditos pagados desaparecen automáticamente.'
      },
      {
        name: 'Accesos Directos a Módulos',
        what: 'Tarjetas iluminadas para entrar rápido a Facturación, Inventario, Compras, Finanzas, CRM, Contabilidad y Gerencia.',
        tip: 'Cada usuario ve solo los módulos permitidos para su puesto.'
      },
      {
        name: 'Agenda Táctica',
        what: 'Lista de tareas ordenadas por urgencia (Rojo = Urgente, Naranja = Alta, Azul = Normal) con botón directo al área.',
        tip: 'Ideal para abrir el día en 2 minutos.'
      }
    ],
    quickRule: 'Si ves un aviso en rojo, atiéndelo primero: suele ser producto agotado o crédito vencido.'
  },
  {
    num: '02',
    icon: '🧾',
    color: '#0284c7',
    softBg: '#e0f2fe',
    title: 'Facturación y Caja',
    subtitle: 'Vender, cotizar, cobrar y cuadrar tu caja del día',
    who: 'Cajeros y Vendedores',
    flow: ['Escribe el cliente', 'Agrega productos o fracciones', 'Cobra e imprime / envía'],
    tabs: [
      {
        name: '1. Facturación (Caja)',
        what: 'Escribe el nombre del cliente (muestra coincidencias al instante o usa "Cliente Consumidor Final"), agrega productos, combos o fracciones y cobra en Efectivo, Tarjeta, Transferencia o Crédito.',
        tip: 'Banco y últimos 4 dígitos de tarjeta se piden solo al momento de cobrar.'
      },
      {
        name: '2. Cotización / Pre-Factura',
        what: 'Arma presupuestos rápidos con buscador de clientes en vivo y fracciones. Puedes imprimir la cotización o pasarla directo a Caja sin volver a digitar.',
        tip: 'Muestra la fecha activa del día igual que Facturación.'
      },
      {
        name: '3. Historial y Notas de Crédito',
        what: 'Consulta ventas pasadas, reimprime facturas con el nombre real de cada producto, reenvía el correo al cliente o emite una Nota de Crédito / Débito.',
        tip: 'Rápido y ligero en PC, iPad o celular.'
      },
      {
        name: '4. Arqueo y Cierre + Historial de Cortes',
        what: 'Cuenta el efectivo del turno, compara contra lo vendido y cierra la jornada. Los cierres anteriores se consultan aparte en Historial de Cortes.',
        tip: 'Al cerrar corte, la fecha de trabajo avanza automáticamente.'
      },
      {
        name: '5. Créditos de Clientes',
        what: 'Busca un cliente para ver su barra de límite usado, facturas pendientes y enviarle su Estado de Cuenta.',
        tip: 'Todo abono se sincroniza con Finanzas y el Asistente.'
      }
    ],
    quickRule: 'Para Crédito Fiscal (CCF), selecciona al cliente registrado con su NIT y NRC antes de cobrar.'
  },
  {
    num: '03',
    icon: '📦',
    color: '#e11d48',
    softBg: '#ffe4e6',
    title: 'Logística e Inventario',
    subtitle: 'Control de existencias, precios, fracciones, combos y traslados',
    who: 'Bodegueros y Jefe de Inventario',
    flow: ['Revisa stock', 'Configura precios / envases', 'Despacha o traslada'],
    tabs: [
      {
        name: '1. Inventario, Catálogo y Precios',
        what: 'Consulta existencias por bodega o total, edita precios y unidades de medida (1/4, 1/8, 1/16, 1/32, Galón, Metro, Yarda, etc.) y marca si un producto es Envase/Insumo vinculable.',
        tip: 'Los envases marcados como vinculables ya no salen como producto estancado.'
      },
      {
        name: '2. Fraccionamiento y Envases (2 Pasos)',
        what: 'Paso 1: elige el producto principal. Paso 2: activa sus fracciones, vincula envase/tapa/extra y fija el precio final.',
        tip: 'Al vender 1 fracción, descuenta exactamente 1 envase (1 a 1).'
      },
      {
        name: '3. Producción y Combos',
        what: 'Crea fórmulas de producción interna y arma combos combinando productos completos o fraccionados.',
        tip: 'Los códigos de consumo interno no se sugieren para pedir a proveedores.'
      },
      {
        name: '4. Traslados y Reabastecimiento',
        what: 'Pide mercadería entre bodegas, usa Reabastecer (envía sugerencia al Asistente), despacha con lista de chequeo autoguardada e imprime Guía o Nota de Remisión oficial.',
        tip: 'Si sales de la pantalla de despacho, tu avance queda guardado.'
      },
      {
        name: '5. Kardex (Historial de Movimientos)',
        what: 'Muestra cada entrada, venta, traslado y fraccionamiento de un producto con fecha y existencia resultante.',
        tip: 'Úsalo cuando quieras auditar por qué cambió el stock.'
      }
    ],
    quickRule: 'Cuando cambies la medida de un producto en Precios, se actualiza solo en Fraccionamiento.'
  },
  {
    num: '04',
    icon: '🚚',
    color: '#059669',
    softBg: '#d1fae5',
    title: 'Compras y Proveedores',
    subtitle: 'Pedir mercadería, ingresar facturas y emitir documentos de compra',
    who: 'Encargado de Compras y Bodega',
    flow: ['Crea pedido o abre Gmail', 'Ingresa la compra', 'Stock y CXP suben solos'],
    tabs: [
      {
        name: '1. Registro de Compra',
        what: 'Ingresa las facturas de tus proveedores seleccionando bodega destino y si fue Contado o Crédito. Suma el inventario y registra la cuenta por pagar automáticamente.',
        tip: 'Aplica retención o percepción 1% si corresponde al proveedor.'
      },
      {
        name: '2. Orden de Compra',
        what: 'Prepara pedidos formales para enviar a tus proveedores indicando código, cantidad y costo unitario de cada producto, e imprime la orden en PDF.',
        tip: 'Al recibir la mercadería, la conviertes en compra con 1 clic.'
      },
      {
        name: '3. Bandeja Gmail (Facturas Recibidas)',
        what: 'Lee automáticamente las facturas electrónicas que llegan a tu correo para ingresarlas sin digitar producto por producto, o descartar las que no aplican.',
        tip: 'Ahorra hasta 90% del tiempo de digitación.'
      },
      {
        name: '4. Otros Documentos (Sujeto Excluido, Retención 1% y Exportación)',
        what: 'Emite e imprime en PDF Facturas de Sujeto Excluido (con retención 10% renta), Comprobantes de Retención 1% IVA y Facturas de Exportación.',
        tip: 'Todos los formatos se pueden personalizar en el Diseñador de Impresión.'
      }
    ],
    quickRule: 'Si una compra es al crédito, aparece automáticamente en Finanzas → Cuentas por Pagar.'
  },
  {
    num: '05',
    icon: '💰',
    color: '#d97706',
    softBg: '#fef3c7',
    title: 'Finanzas (Cobros, Pagos y Nómina)',
    subtitle: 'Control de dinero en bancos, clientes que deben, pagos y planilla',
    who: 'Tesorería, Administración y Gerencia',
    flow: ['Revisa liquidez arriba', 'Cobra o paga con recibo', 'Bancos y libros cuadran solos'],
    tabs: [
      {
        name: 'Barra de Dinero Semanal (Arriba)',
        what: 'Muestra en 4 cuadros simples: Efectivo en Bancos, Cobros de la semana, Pagos programados y Saldo Proyectado.',
        tip: 'Se actualiza sola con cada cobro o pago.'
      },
      {
        name: '1. Cuentas por Cobrar (Clientes)',
        what: 'Escribe el nombre del cliente para ver cuánto debe, cuántos días lleva vencido, registrar promesas de pago y aplicar cobros a varias facturas a la vez con Recibo Oficial.',
        tip: 'Puedes enviar recordatorio por WhatsApp en 1 clic.'
      },
      {
        name: '2. Cuentas por Pagar (Proveedores)',
        what: 'Selecciona una o varias facturas de un proveedor, elige el banco, autoriza con tu PIN y genera el Comprobante de Egreso.',
        tip: 'El PIN evita pagos por error.'
      },
      {
        name: '3. Quedan · 4. Bancos · 5. Flujo de Caja',
        what: 'Emite Quedan eligiendo facturas del proveedor, revisa saldos de tus cuentas bancarias y mira tu proyección de efectivo a 30, 60 y 90 días.',
        tip: 'Todo movimiento bancario queda respaldado.'
      },
      {
        name: '6. Nómina, Bonos y Boleta de Pago',
        what: 'Calcula planilla automática (ISSS, AFP, Renta, préstamos y bonos) y te permite imprimir la Boleta de Pago individual de cada empleado con firma de recibido.',
        tip: 'Haz clic en "Boleta" en la fila de cada colaborador.'
      }
    ],
    quickRule: 'Cada cobro emite Recibo (REC) y cada pago emite Comprobante de Egreso (EGR) listo para imprimir.'
  },
  {
    num: '06',
    icon: '✨',
    color: '#ea580c',
    softBg: '#ffedd5',
    title: 'CRM Comercial (Ventas y Rutas)',
    subtitle: 'Vender más, mover productos quietos y recuperar clientes',
    who: 'Vendedores y Gerente Comercial',
    flow: ['Detecta oportunidad', 'Contacta por WhatsApp / Ruta', 'Cierra la venta'],
    tabs: [
      {
        name: '1. Embudo de Negocios',
        what: 'Tablero visual por columnas (Nuevo, Cotizado, Negociación, Ganado) para dar seguimiento a cada venta grande.',
        tip: 'Arrastra o actualiza cada negocio para no olvidar seguimientos.'
      },
      {
        name: '2. Stock Estancado (Productos sin Movimiento)',
        what: 'Muestra productos que llevan más de 30 días sin venderse y cuánto dinero tienes invertido ahí, para crear ofertas o combos rápido.',
        tip: 'No incluye envases vinculados ni insumos internos.'
      },
      {
        name: '3. Retención de Clientes',
        what: 'Lista clientes que dejaron de comprarte hace 30, 60, 90 o 180 días, con botón directo para escribirles por WhatsApp o Correo.',
        tip: 'Llamar a clientes frecuentes inactivos es la venta más rápida.'
      },
      {
        name: '4. Mapa de Rutas',
        what: 'Muestra la ubicación de tus clientes en el mapa y abre la ruta directo en Google Maps o Waze para visitas en campo.',
        tip: 'Organiza visitas por zona para ahorrar combustible.'
      }
    ],
    quickRule: 'Revisa Stock Estancado y Retención una vez por semana para mantener tus ventas activas.'
  },
  {
    num: '07',
    icon: '📊',
    color: '#2563eb',
    softBg: '#dbeafe',
    title: 'Contabilidad y Centro de Hacienda',
    subtitle: 'Libros contables automáticos, IVA y facturación electrónica',
    who: 'Contador, Auxiliar Contable y Administrador',
    flow: ['Revisa partidas automáticas', 'Descarga Libros IVA / F-07', 'Controla envíos a Hacienda'],
    tabs: [
      {
        name: 'Libro Diario, Mayor, Balanza y Estado de Resultados',
        what: 'Cada venta, compra, cobro y pago se asienta automáticamente en partida doble. Solo revisas, filtras por mes y exportas.',
        tip: 'El Asistente Contable lateral te explica dudas paso a paso sin tapar tu pantalla.'
      },
      {
        name: 'Libros IVA y Declaraciones (F-07 / F-14)',
        what: 'Genera los Libros de Ventas (Consumidor Final y Crédito Fiscal), Libro de Compras y el resumen listo para declarar en Hacienda.',
        tip: 'Exporta a Excel en 1 clic al cierre de mes.'
      },
      {
        name: 'Centro Fiscal (Empresas y Certificados)',
        what: 'Guarda los datos fiscales de tu empresa y tus certificados de Hacienda separados para Pruebas y Producción. Cambiar de modo siempre pide tu PIN interno.',
        tip: 'Tus claves quedan protegidas y nunca se muestran en pantalla.'
      },
      {
        name: 'Asistente de Certificación Hacienda',
        what: 'Ejecuta de forma automática las pruebas mínimas exigidas por Hacienda (Facturas, CCF, Notas de Crédito, Sujeto Excluido, Invalidación y Contingencia) y descarga el acta en Excel.',
        tip: 'Por seguridad, nunca corre pruebas en modo Producción.'
      }
    ],
    quickRule: 'Si tienes duda de cómo registrar un gasto manual, pregúntale al Asistente Contable y él te arma el borrador.'
  },
  {
    num: '08',
    icon: '📇',
    color: '#6366f1',
    softBg: '#e0e7ff',
    title: 'Directorio de Clientes y Proveedores',
    subtitle: 'Agenda maestra con datos fiscales y límites de crédito',
    who: 'Facturación, Ventas y Administración',
    flow: ['Elige Clientes o Proveedores', 'Registra datos fiscales', 'Guarda o exporta a Excel'],
    tabs: [
      {
        name: '1. Cartera de Clientes',
        what: 'Registra nombre, DUI/NIT, NRC, giro, teléfono, dirección y correo donde recibirá sus facturas electrónicas.',
        tip: 'Asignar o cambiar límite de crédito siempre pide PIN interno.'
      },
      {
        name: '2. Directorio de Proveedores',
        what: 'Guarda datos fiscales, días de crédito y si aplica retención o percepción del 1% de IVA para agilizar tus compras.',
        tip: 'Un proveedor bien registrado acelera Compras, Quedan y Retenciones.'
      }
    ],
    quickRule: 'Mantén siempre actualizado el correo de cada cliente para que reciba sus facturas al instante.'
  },
  {
    num: '09',
    icon: '⚙️',
    color: '#7c3aed',
    softBg: '#f3e8ff',
    title: 'Gerencia, Usuarios y Diseñador de Impresión',
    subtitle: 'Control total del negocio, personal, permisos y diseños de documentos',
    who: 'Dueño y Administrador del Negocio',
    flow: ['Revisa pronósticos', 'Administra usuarios y PIN', 'Personaliza tus formatos'],
    tabs: [
      {
        name: 'Indicadores y Pronóstico de Liquidez',
        what: 'Muestra rotación de productos (por bodega o global), clientes en riesgo de dejar de comprar y cuánto dinero entrará/saldrá en los próximos 7 y 30 días.',
        tip: 'Cada pestaña de Gerencia trae arriba una línea explicando para qué sirve.'
      },
      {
        name: 'Centro de Control Unificado',
        what: 'Reúne en un solo tablero las alertas de inventario, créditos y pedidos de todas tus sucursales.',
        tip: 'Ideal para supervisar varias tiendas a la vez.'
      },
      {
        name: 'Control de Usuarios, Roles y PIN',
        what: 'Crea, edita o elimina empleados, asigna su sucursal, caja, permisos por módulo y su PIN personal de autorización.',
        tip: 'Al editar un correo se corrige el mismo usuario sin duplicarlo.'
      },
      {
        name: 'Diseñador Visual de Impresión',
        what: 'Personaliza con tu logo y colores el diseño de Facturas, Cotizaciones, Órdenes, Quedan, Notas de Crédito/Débito, Sujeto Excluido, Nota de Remisión, Retención 1%, Exportación y Boleta de Nómina.',
        tip: 'Arrastra los bloques, haz vista previa y guarda.'
      }
    ],
    quickRule: 'El PIN configurado en Control de Usuarios es la llave única para autorizar créditos, pagos y cambios de Hacienda.'
  },
  {
    num: '10',
    icon: '🤖',
    color: '#0f766e',
    softBg: '#ccfbf1',
    title: 'Proyectos Institucionales y Ayuda NexBot',
    subtitle: 'Control de contratos grandes y soporte paso a paso en cualquier pantalla',
    who: 'Todo el equipo',
    flow: ['Abre Proyectos o NexBot', 'Consulta o registra', 'Resuelve en segundos'],
    tabs: [
      {
        name: 'Módulo Institucional / Proyectos',
        what: 'Lleva el control de licitaciones, contratos o trabajos especiales: presupuesto, materiales entregados, costos y ganancia real de cada proyecto.',
        tip: 'Útil para ventas por contrato o entregas por etapas.'
      },
      {
        name: 'Botón Flotante NexBot (Esquina Inferior)',
        what: 'Tu guía integrado en todo el sistema. Pregúntale en palabras normales cómo hacer cualquier proceso y te responderá paso a paso.',
        tip: 'Ejemplo: "¿Cómo hago una factura de sujeto excluido?" o "¿Qué hay pendiente hoy?"'
      }
    ],
    quickRule: 'Si un usuario nuevo no recuerda dónde está una opción, solo debe abrir NexBot y preguntar.'
  }
];

const generatedDate = new Intl.DateTimeFormat('es-SV', {
  year: 'numeric',
  month: 'long',
  day: 'numeric'
}).format(new Date());

const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Guía Visual Rápida — ERP-NEXWAY</title>
  <style>
    @page {
      size: Letter;
      margin: 12mm 13mm 14mm 13mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      color: #0f172a;
      line-height: 1.42;
      font-size: 9.8pt;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }

    /* PORTADA VISUAL */
    .cover {
      height: 245mm;
      border-radius: 18px;
      padding: 16mm 14mm;
      background: linear-gradient(145deg, #0f172a 0%, #1e1b4b 52%, #312e81 100%);
      color: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      page-break-after: always;
    }
    .cover-pill-top {
      display: inline-block;
      background: rgba(255,255,255,0.12);
      border: 1px solid rgba(255,255,255,0.28);
      padding: 5px 14px;
      border-radius: 999px;
      font-size: 8.5pt;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #e0e7ff;
    }
    .cover h1 {
      font-size: 31pt;
      line-height: 1.12;
      margin: 16px 0 10px 0;
      font-weight: 900;
      letter-spacing: -0.02em;
    }
    .cover p.lead {
      font-size: 12pt;
      color: #c7d2fe;
      margin: 0;
      max-width: 92%;
    }
    .map-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 9px;
      margin-top: 18px;
    }
    .map-card {
      background: rgba(255,255,255,0.09);
      border: 1px solid rgba(255,255,255,0.18);
      border-radius: 12px;
      padding: 9px 11px;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .map-ico {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      background: rgba(255,255,255,0.16);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 15pt;
      flex-shrink: 0;
    }
    .map-card strong {
      display: block;
      font-size: 9.2pt;
      color: #ffffff;
    }
    .map-card span {
      font-size: 7.8pt;
      color: #cbd5e1;
    }
    .cover-bottom {
      border-top: 1px solid rgba(255,255,255,0.2);
      padding-top: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 8.8pt;
      color: #cbd5e1;
    }

    /* PÁGINA DE REGLAS VISUALES (3 LLAVES) */
    .intro-page {
      page-break-after: always;
    }
    .sec-title {
      font-size: 16pt;
      font-weight: 900;
      color: #1e1b4b;
      margin: 0 0 4px 0;
    }
    .sec-sub {
      font-size: 9.8pt;
      color: #64748b;
      margin: 0 0 14px 0;
    }
    .keys-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 11px;
      margin-bottom: 16px;
    }
    .key-card {
      border: 1.5px solid #e2e8f0;
      border-radius: 13px;
      padding: 13px;
      background: #f8fafc;
    }
    .key-emoji {
      font-size: 20pt;
      margin-bottom: 6px;
      display: block;
    }
    .key-card h3 {
      margin: 0 0 5px 0;
      font-size: 10.5pt;
      color: #0f172a;
    }
    .key-card p {
      margin: 0;
      font-size: 8.8pt;
      color: #475569;
    }
    .pin-strip {
      border: 1.5px solid #fcd34d;
      background: #fffbeb;
      border-radius: 13px;
      padding: 12px 14px;
      margin-bottom: 16px;
    }
    .pin-strip h3 {
      margin: 0 0 8px 0;
      font-size: 10.5pt;
      color: #92400e;
    }
    .pin-pills {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .pin-pill {
      background: #ffffff;
      border: 1px solid #fde68a;
      border-radius: 9px;
      padding: 8px 10px;
      font-size: 8.6pt;
    }
    .pin-pill strong {
      display: block;
      color: #78350f;
      margin-bottom: 2px;
    }
    .roles-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 9px;
    }
    .role-box {
      border: 1px solid #e2e8f0;
      border-radius: 11px;
      padding: 10px 12px;
      background: #ffffff;
    }
    .role-box strong {
      display: block;
      font-size: 9.5pt;
      color: #1e1b4b;
      margin-bottom: 3px;
    }
    .role-box span {
      font-size: 8.5pt;
      color: #475569;
    }

    /* FICHA VISUAL POR MÓDULO (1 PÁGINA LIMPIA CADA UNO) */
    .mod-page {
      page-break-before: always;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .mod-banner {
      border-radius: 15px;
      padding: 14px 18px;
      color: #ffffff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .mod-banner-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .mod-icon-box {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: rgba(255,255,255,0.2);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20pt;
      flex-shrink: 0;
    }
    .mod-num {
      font-size: 8pt;
      font-weight: 800;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      opacity: 0.85;
    }
    .mod-title {
      font-size: 16pt;
      font-weight: 900;
      margin: 1px 0 2px 0;
      line-height: 1.15;
    }
    .mod-sub {
      font-size: 9.5pt;
      opacity: 0.92;
      margin: 0;
    }
    .mod-who {
      background: rgba(255,255,255,0.18);
      border: 1px solid rgba(255,255,255,0.3);
      border-radius: 10px;
      padding: 6px 11px;
      font-size: 8.2pt;
      text-align: right;
      white-space: nowrap;
    }
    .mod-who strong {
      display: block;
      font-size: 7.2pt;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      opacity: 0.85;
    }

    /* FLUJO VISUAL 1 -> 2 -> 3 */
    .flow-bar {
      display: grid;
      grid-template-columns: 1fr 22px 1fr 22px 1fr;
      align-items: center;
      gap: 6px;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
    }
    .flow-step {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 8px 10px;
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 9pt;
      font-weight: 700;
      color: #0f172a;
    }
    .flow-badge {
      width: 22px;
      height: 22px;
      border-radius: 999px;
      color: #ffffff;
      font-size: 8.5pt;
      font-weight: 900;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .flow-arrow {
      text-align: center;
      font-size: 13pt;
      font-weight: 900;
      color: #94a3b8;
    }

    /* MOCKUP BARRA DE PESTAÑAS */
    .tabs-preview-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 7px 10px;
      background: #f1f5f9;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      align-items: center;
    }
    .tabs-preview-label {
      font-size: 7.6pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #64748b;
      margin-right: 4px;
    }
    .tab-pill {
      padding: 3.5px 9px;
      border-radius: 999px;
      font-size: 8pt;
      font-weight: 700;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      color: #334155;
    }
    .tab-pill.first {
      color: #ffffff;
      border-color: transparent;
    }

    /* TARJETAS VISUALES POR PESTAÑA */
    .tabs-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }
    .tab-card {
      border: 1.5px solid #e2e8f0;
      border-radius: 12px;
      padding: 11px 13px;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 7px;
      page-break-inside: avoid;
    }
    .tab-card.span-2 {
      grid-column: span 2;
    }
    .tab-card-title {
      font-size: 10pt;
      font-weight: 800;
      margin: 0 0 3px 0;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .tab-dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      display: inline-block;
      flex-shrink: 0;
    }
    .tab-card p {
      margin: 0;
      font-size: 9pt;
      color: #334155;
    }
    .tab-tip {
      font-size: 8.2pt;
      font-weight: 600;
      padding: 5px 8px;
      border-radius: 7px;
      background: #f8fafc;
      border-left: 3px solid;
      color: #334155;
    }

    /* REGLA DE ORO AL PIE */
    .golden-rule {
      margin-top: auto;
      border-radius: 11px;
      padding: 10px 13px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      font-size: 9pt;
      display: flex;
      align-items: center;
      gap: 9px;
    }
    .golden-rule strong {
      color: #047857;
    }
  </style>
</head>
<body>

  <!-- PORTADA -->
  <section class="cover">
    <div>
      <span class="cover-pill-top">Guía Visual Rápida · Sin Tecnicismos</span>
      <h1>Manual Visual de Uso<br/>ERP-NEXWAY</h1>
      <p class="lead">
        Aprende a usar cada módulo y cada pestaña en menos de 1 minuto.
        Pensado para cajeros, bodegueros, vendedores, contadores y gerentes.
      </p>

      <div class="map-grid">
        ${modules
          .map(
            (m) => `
        <div class="map-card">
          <div class="map-ico">${m.icon}</div>
          <div>
            <strong>${m.num}. ${m.title}</strong>
            <span>${m.subtitle}</span>
          </div>
        </div>`
          )
          .join('')}
      </div>
    </div>

    <div class="cover-bottom">
      <span><strong>ERP-NEXWAY</strong> · Guía Operativa Visual</span>
      <span>Actualizado: ${generatedDate}</span>
    </div>
  </section>

  <!-- PÁGINA 2: 3 REGLAS SIMPLES PARA DOMINAR TODO EL SISTEMA -->
  <section class="intro-page">
    <h2 class="sec-title">Cómo funciona ERP-NEXWAY en 30 segundos</h2>
    <p class="sec-sub">Antes de ver cada módulo, recuerda estas 3 ideas simples que aplican en todo el sistema:</p>

    <div class="keys-grid">
      <div class="key-card">
        <span class="key-emoji">🔄</span>
        <h3>1. Todo está conectado</h3>
        <p>Cuando vendes, baja el inventario y sube tu caja. Cuando compras, sube el stock y se registra el pago o crédito. No digitas doble.</p>
      </div>
      <div class="key-card">
        <span class="key-emoji">🔎</span>
        <h3>2. Buscadores inteligentes</h3>
        <p>Al buscar clientes o productos, solo empieza a escribir (se pone en MAYÚSCULAS solo) y presiona Enter para elegir el primero.</p>
      </div>
      <div class="key-card">
        <span class="key-emoji">🤖</span>
        <h3>3. Ayuda en 1 clic</h3>
        <p>Si alguna vez dudas dónde hacer algo, abre el botón de <strong>NexBot</strong> en la esquina inferior y pregúntale en palabras normales.</p>
      </div>
    </div>

    <div class="pin-strip">
      <h3>🔐 Tu PIN Interno protege las 3 acciones más delicadas</h3>
      <div class="pin-pills">
        <div class="pin-pill">
          <strong>1. Dar o cambiar Crédito</strong>
          Al asignar límite de crédito a un cliente nuevo o existente.
        </div>
        <div class="pin-pill">
          <strong>2. Autorizar Pagos (CXP)</strong>
          Al aprobar pagos a proveedores en Finanzas para evitar clics por error.
        </div>
        <div class="pin-pill">
          <strong>3. Cambiar Modo Hacienda</strong>
          Al pasar el sistema a modo Pruebas o Producción fiscal.
        </div>
      </div>
    </div>

    <h3 style="margin:0 0 8px 0;font-size:11pt;color:#1e1b4b;">¿Qué módulo usa cada puesto?</h3>
    <div class="roles-grid">
      <div class="role-box">
        <strong>🧾 Cajero / Vendedor</strong>
        <span>Usa <strong>Facturación y Caja</strong>, <strong>Cotizaciones</strong>, <strong>Directorio</strong> y <strong>CRM / Rutas</strong>.</span>
      </div>
      <div class="role-box">
        <strong>📦 Bodeguero / Compras</strong>
        <span>Usa <strong>Logística e Inventario</strong> (Fracciones, Traslados, Kardex) y <strong>Compras</strong>.</span>
      </div>
      <div class="role-box">
        <strong>💰 Tesorería / Contador</strong>
        <span>Usa <strong>Finanzas</strong> (Cobros, Pagos, Bancos, Nómina) y <strong>Contabilidad / Hacienda</strong>.</span>
      </div>
      <div class="role-box">
        <strong>👑 Gerente / Dueño</strong>
        <span>Supervisa <strong>Inicio</strong>, <strong>Pronósticos</strong>, <strong>Usuarios/PIN</strong> y <strong>Diseñador de Impresión</strong>.</span>
      </div>
    </div>
  </section>

  <!-- UNA PÁGINA VISUAL POR MÓDULO -->
  ${modules
    .map(
      (m) => `
  <section class="mod-page">
    <div class="mod-banner" style="background: linear-gradient(135deg, ${m.color} 0%, #0f172a 135%);">
      <div class="mod-banner-left">
        <div class="mod-icon-box">${m.icon}</div>
        <div>
          <div class="mod-num">Módulo ${m.num}</div>
          <h2 class="mod-title">${m.title}</h2>
          <p class="mod-sub">${m.subtitle}</p>
        </div>
      </div>
      <div class="mod-who">
        <strong>Lo usa:</strong>
        ${m.who}
      </div>
    </div>

    <div class="flow-bar" style="background:${m.softBg};">
      <div class="flow-step">
        <span class="flow-badge" style="background:${m.color};">1</span>
        <span>${m.flow[0]}</span>
      </div>
      <div class="flow-arrow">➔</div>
      <div class="flow-step">
        <span class="flow-badge" style="background:${m.color};">2</span>
        <span>${m.flow[1]}</span>
      </div>
      <div class="flow-arrow">➔</div>
      <div class="flow-step">
        <span class="flow-badge" style="background:${m.color};">3</span>
        <span>${m.flow[2]}</span>
      </div>
    </div>

    <div class="tabs-preview-bar">
      <span class="tabs-preview-label">Pestañas que verás:</span>
      ${m.tabs
        .map(
          (t, i) =>
            `<span class="tab-pill ${i === 0 ? 'first' : ''}" style="${i === 0 ? `background:${m.color};` : ''}">${t.name}</span>`
        )
        .join('')}
    </div>

    <div class="tabs-grid">
      ${m.tabs
        .map((t, idx) => {
          const isLastOdd = m.tabs.length % 2 === 1 && idx === m.tabs.length - 1;
          return `
      <div class="tab-card ${isLastOdd ? 'span-2' : ''}">
        <div>
          <h3 class="tab-card-title">
            <span class="tab-dot" style="background:${m.color};"></span>
            ${t.name}
          </h3>
          <p>${t.what}</p>
        </div>
        <div class="tab-tip" style="border-left-color:${m.color};">
          💡 ${t.tip}
        </div>
      </div>`;
        })
        .join('')}
    </div>

    <div class="golden-rule">
      <span style="font-size:15pt;">✅</span>
      <div><strong>Recuerda:</strong> ${m.quickRule}</div>
    </div>
  </section>`
    )
    .join('\n')}

</body>
</html>`;

fs.mkdirSync(path.dirname(outPdfPath), { recursive: true });
fs.writeFileSync(tmpHtmlPath, html, 'utf8');

const browserCandidates = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];
const browserExe = browserCandidates.find((p) => fs.existsSync(p));
if (!browserExe) {
  throw new Error('No se encontró Chrome ni Edge para generar el PDF.');
}

const fileUrl = `file:///${tmpHtmlPath.replace(/\\/g, '/')}`;
execFileSync(
  browserExe,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-pdf-header-footer',
    `--print-to-pdf=${outPdfPath}`,
    fileUrl
  ],
  { stdio: 'inherit' }
);

try {
  fs.unlinkSync(tmpHtmlPath);
} catch {
  // ignore cleanup error
}

const stat = fs.statSync(outPdfPath);
console.log(`Manual Visual PDF generado: ${outPdfPath} (${(stat.size / 1024).toFixed(1)} KB)`);
