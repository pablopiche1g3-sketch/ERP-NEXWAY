import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rootDir = process.cwd();
const outPdfPath = path.join(rootDir, 'docs', 'Manual_de_Uso_ERP_NEXWAY.pdf');
const tmpHtmlPath = path.join(rootDir, 'docs', '_manual_erp_nexway_tmp.html');

const modules = [
  {
    num: '01',
    route: '/',
    name: 'Dashboard Principal, Asistente Operativo BMS y Agenda Táctica',
    audience: 'Gerencia, Encargados de Sucursal y Supervisores',
    summary:
      'Centro ejecutivo en tiempo real que concentra los accesos iluminados por módulo, las alertas críticas del BMS (stock por pedir, pedidos pendientes, traslados entre tiendas, créditos por vencer y stock estancado) y la Agenda Táctica priorizada.',
    steps: [
      'Revisa las píldoras superiores del BMS para identificar productos en stock crítico, solicitudes de reabastecimiento de otras tiendas, créditos CXC/CXP por vencer y capital retenido en stock estancado.',
      'Haz clic en "Ver Tabla Completa" para abrir el desglose detallado de SKUs críticos y lanzar pedidos o traslados en 1 clic (el BMS excluye automáticamente códigos de producción interna e insumos vinculados).',
      'Usa la Agenda Táctica para organizar pendientes con prioridad URGENTE, ALTA o NORMAL y saltar directamente al módulo responsable.',
      'Recuerda que todos los buscadores de códigos y nombres convierten el texto automáticamente a MAYÚSCULAS para acelerar el trabajo en PC, iPad o móvil.'
    ],
    tips: [
      'El Asistente Operativo se actualiza automáticamente al registrar cobros CXC, pagos CXP, compras o traslados.',
      'Desde Gerencia → Centro BMS puedes coordinar alertas de todas las sucursales en un solo tablero.'
    ]
  },
  {
    num: '02',
    route: '/billing',
    name: 'Facturación POS, Cotizaciones, Créditos y Arqueo de Caja',
    audience: 'Cajeros, Vendedores y Encargados de Tienda',
    summary:
      'Punto de venta rápido con emisión DTE El Salvador (FE-01, CCF-03, NC-05), cotizaciones con fracciones, buscador instantáneo de clientes, control de créditos y cierre de caja auditable.',
    steps: [
      'Verifica en la barra superior tu Caja POS asignada, Sucursal/Bodega, Vendedor y la fecha activa de jornada (visible tanto en Facturación como en Cotización).',
      'Busca clientes escribiendo su nombre para ver coincidencias al instante sin necesidad de pulsar botones adicionales.',
      'Agrega productos, combos o selecciona una fracción permitida desde el desplegable "Fracción Auto" (si vienes de una Cotización/Pre-Factura con fracciones, el sistema valida el stock real del producto padre al pasar a facturación).',
      'Al presionar COBRAR / FINALIZAR, si el cliente paga con Tarjeta o Transferencia, ingresa el banco o los últimos 4 dígitos directamente en el modal de cobro.',
      'En la pestaña Créditos (CXC) busca al cliente para visualizar su barra de consumo de crédito y compartir su Estado de Cuenta.',
      'Al cierre del día abre Arqueo / Cierre para realizar el conteo físico, guardar el Visto Bueno y avanzar la jornada; consulta cierres anteriores en la subpestaña dedicada Historial de Cortes.',
      'En Historial y Notas de Crédito puedes reimprimir PDF (con el nombre real de cada producto), reenviar el correo DTE (PDF + JSON) o emitir una Nota de Crédito.'
    ],
    tips: [
      'Para emitir CCF (03), asegúrate de que el cliente tenga NIT, NRC y Giro completos en Directorio.',
      'Al emitir una fracción con envase vinculado, el sistema descuenta exactamente 1 envase por unidad vendida y la fracción proporcional del producto padre.'
    ]
  },
  {
    num: '03',
    route: '/logistica',
    name: 'Logística, Inventario, Precios BMS, Fraccionamiento, Combos y Traslados',
    audience: 'Bodegueros, Jefe de Inventario y Compras',
    summary:
      'Control integral de existencias multi-bodega, editor de Precios BMS, fraccionamiento simplificado en 2 pasos, producción/combos, traslados con picking autoguardado y Kardex valorizado FIFO.',
    steps: [
      'Pestaña 1 — Inventario, Catálogo y Precios BMS: consulta existencias consolidadas o por bodega, modifica precios y unidades de medida (1/4, 1/8, 1/16, 1/32, Galón, Yarda, Pie, Metro, Libra, Kg, Rollo, Caja) y marca si un SKU es "Insumo/Envase vinculable" para excluirlo de Stock Estancado.',
      'Pestaña 2 — Fraccionamiento & Envasado (2 pasos): en el Paso 1 selecciona el Producto Padre (sincronizado automáticamente con las unidades de Precios BMS); en el Paso 2 habilita sus fracciones permitidas, vincula envase/tapa/extra con etiquetas genéricas y fija el PVP final.',
      'Pestaña 3 — Producción, Fórmulas BOM y Combos: arma combos combinando productos normales y fraccionados; los códigos de consumo interno llevan distintivo para que el BMS no los sugiera en pedidos a proveedores.',
      'Pestaña 4 — Traslados y Reabastecimiento: genera solicitudes o traslados exprés, envía sugerencias de Reabastecer directamente al BMS y usa la ventana grande de Picking Físico con autoguardado en Despacho.',
      'Pestaña 5 — Kardex Valorizado FIFO: audita cada entrada, salida, fraccionamiento, producción y traslado con su costo unitario.'
    ],
    tips: [
      'Un cambio de unidad de medida o precio en Precios BMS se refleja inmediatamente en Fraccionamiento y Facturación.',
      'El Resumen de Envases calcula el descuento real 1:1 (1 envase por cada unidad fraccionada vendida).'
    ]
  },
  {
    num: '04',
    route: '/compras',
    name: 'Compras, Proveedores y Bandeja DTE Gmail',
    audience: 'Compras, Bodega y Administración',
    summary:
      'Ciclo completo de abastecimiento: creación de Órdenes de Compra, lectura automática de facturas JSON desde Gmail e ingreso a inventario, Kardex, IVA Compras y CXP.',
    steps: [
      'Órdenes de Compra: selecciona el proveedor y en el Paso 2 agrega productos completando los campos claramente identificados de Código, Cantidad y Costo/Precio unitario.',
      'Bandeja DTE Gmail: sincroniza los correos con archivos JSON de Hacienda, ingresa las compras válidas con 1 clic o elimina/descarta facturas que no correspondan para mantener la bandeja limpia.',
      'Registro de Compras: confirma bodega destino, condición de pago (Contado o Crédito) y retención/percepción IVA (1%) para cargar stock y Kardex automáticamente.',
      'Notas de Crédito de Proveedor: registra devoluciones cerrando automáticamente los avisos pendientes en el BMS.'
    ],
    tips: [
      'Las compras al crédito crean automáticamente la obligación en Finanzas → Cuentas por Pagar (CXP).',
      'Puedes pedirle a NexBot: "Genera orden de pedido con stock bajo" para crear un borrador automático.'
    ]
  },
  {
    num: '05',
    route: '/finanzas',
    name: 'Tesorería Pro — CXC, CXP con PIN, Quedan, Bancos, Cash Flow y Nómina',
    audience: 'Tesorería, Contabilidad y Gerencia Financiera',
    summary:
      'Gestión financiera de estándar empresarial (SAP/Odoo/Dynamics 365) con barra de liquidez semanal, antigüedad de saldos (Aging), cobros multi-factura con recibo REC, corridas de pago CXP con PIN y comprobante EGR.',
    steps: [
      'Barra de Liquidez Semanal: consulta en la parte superior Efectivo en Bancos, Cobros próximos 7 días, Pagos próximos 7 días y Liquidez Proyectada.',
      'Pestaña 1 — Cuentas por Cobrar (CXC Pro): busca al cliente por nombre para abrir su expediente (sin saturar la pantalla con listados globales), revisa su tira Aging (Al día / 1-30 / 31-60 / 61-90 / +90d), registra Promesas de Pago y aplica Cobro Multi-Factura (FIFO automático o Manual) emitiendo el Recibo Oficial REC-YYYY-NNNN.',
      'Pestaña 2 — Cuentas por Pagar (CXP Pro): vista unificada por proveedor sin pasos redundantes; selecciona facturas en la Corrida de Pagos (Payment Run), selecciona el banco, autoriza con tu PIN de Seguridad interno y genera el Comprobante de Egreso EGR-YYYY-NNNN.',
      'Pestaña 3 — Gestión de Quedan: crea Quedan seleccionando directamente las facturas reales del proveedor.',
      'Pestaña 4 y 5 — Bancos/TXT y Flujo de Caja: administra saldos bancarios sincronizados con REC/EGR, exporta archivos TXT y proyecta liquidez a 30/60/90 días.',
      'Pestaña 6 — Nómina, Bonos y Anticipos: calcula automáticamente planilla de El Salvador (ISSS 3% tope $30, AFP 7.25% y tabla ISR de 4 tramos).'
    ],
    tips: [
      'Todo recibo REC y comprobante EGR asienta automáticamente en Libro Diario y actualiza el Pronóstico Neuronal de Liquidez en Gerencia.'
    ]
  },
  {
    num: '06',
    route: '/crm',
    name: 'CRM Comercial — Embudo, Stock Estancado, Retención y Mapa de Rutas',
    audience: 'Equipo Comercial, Vendedores y Mercadeo',
    summary:
      'Herramienta comercial conectada al inventario y facturación real para mover oportunidades, liquidar stock sin rotación, rescatar clientes inactivos y planificar rutas GPS.',
    steps: [
      'Pestaña 1 — Embudo Comercial (Kanban): registra oportunidades vinculadas a clientes reales y muévelas entre etapas hasta cierre.',
      'Pestaña 2 — Foco de Venta (Stock Estancado): identifica productos comerciales con >30 días sin venta y crea oportunidades en 1 clic (excluye automáticamente insumos/envases vinculados y producción interna).',
      'Pestaña 3 — Retención de Clientes: filtra clientes inactivos a 30, 60, 90 o 180 días y contáctalos directo por WhatsApp o Correo.',
      'Pestaña 4 — Mapa de Rutas: ubica clientes y sucursales en el mapa y abre navegación inmediata en Google Maps o Waze.'
    ],
    tips: [
      'Cuando marcas un envase o insumo como "vinculable" en Logística → Precios BMS, desaparece de Stock Estancado en tiempo real.'
    ]
  },
  {
    num: '07',
    route: '/accounting',
    name: 'Contabilidad, Asistente IA, Libros IVA y Centro Fiscal DTE v2.0 (Hacienda)',
    audience: 'Contadores, Auditores y Administrador Fiscal',
    summary:
      'Contabilidad automatizada en partida doble, reportes tributarios de El Salvador (Libros IVA, F-07, F-14), Asistente Contable IA compacto y Centro Fiscal DTE v2.0 Multi-Tenant con Bóveda Cifrada y Asistente de Certificación MH.',
    steps: [
      'Libros Contables y Tributarios: revisa Libro Diario automático, Mayor, Balanza de Comprobación, Estado de Resultados (P&L), Libros Oficiales de IVA y borradores F-07 / F-14.',
      'Asistente Contable IA: usa el panel lateral compacto para consultar dudas (ej. "¿Qué significa asentar?" o "¿Cómo cuadrar Debe y Haber?") o generar propuestas de partidas cuadradas listas para aprobar.',
      'Centro Fiscal DTE v2.0 — Empresas y Bóveda Cifrada: registra una o múltiples empresas emisoras (NIT, NRC, actividad, M001/P001) y sube el archivo .crt + clave privada + contraseña API separados para Pruebas y Producción (cifrados con AES-256-GCM en servidor; nunca expuestos al navegador).',
      'Interruptor de Ambiente con PIN Obligatorio: cambia entre Simulador, MH Pruebas (00 — apitest.dtes.mh.gob.sv) y MH Producción (01 — api.dtes.mh.gob.sv). Tanto entrar a MH Pruebas como a MH Producción exige tu PIN de Autorización Interno.',
      'Asistente de Certificación MH (Onboarding en minutos): valida conexión/certificado (Pre-Flight), define el paquete de pruebas (DTE-01, 03, 05, 06, 14, Invalidación y Contingencia), ejecuta el lote automático con barra de progreso y descarga el Acta Excel/JSON con todos los códigos de generación y sellos recibidos.'
    ],
    tips: [
      'Por seguridad, el Asistente de Certificación nunca puede ejecutarse en MH Producción (01).',
      'En Firebase App Hosting configura el secreto DTE_VAULT_SECRET (Secret Manager + apphosting.yaml) para usar una llave maestra dedicada en la bóveda.'
    ]
  },
  {
    num: '08',
    route: '/directorio',
    name: 'Directorio Comercial — Clientes y Proveedores',
    audience: 'Ventas, Facturación, Compras y Administración',
    summary:
      'Catálogo maestro de terceros con información tributaria completa para DTE (NIT, NRC, Giro, Correo DTE), exportación Excel y blindaje con PIN para límites de crédito.',
    steps: [
      'Selecciona la pestaña Clientes o Proveedores para crear, buscar o editar fichas.',
      'Registra datos fiscales completos (NIT, NRC, Actividad Económica, Dirección y Correo DTE) para garantizar envíos electrónicos sin rechazos.',
      'Al asignar o modificar el Límite de Crédito de cualquier cliente (nuevo o existente), autoriza siempre con tu PIN de Seguridad unificado.',
      'Usa "Exportar Excel" para respaldar o compartir el directorio.'
    ],
    tips: [
      'El PIN de crédito aplica a todos los usuarios sin excepción para prevenir autorizaciones accidentales.'
    ]
  },
  {
    num: '09',
    route: '/management',
    name: 'Gerencia, Red Neuronal, Centro BMS y Gestión de Usuarios/PIN',
    audience: 'Dirección General y Administradores del Sistema',
    summary:
      'Consola ejecutiva con guía contextual por pestaña, Red Neuronal predictiva conectada a Tesorería, Centro BMS multi-sucursal, configuración de sucursales/cajas y gestión segura de usuarios, contraseñas y PIN unificado.',
    steps: [
      'Cada pestaña muestra un banner de 1 línea en la parte superior explicando exactamente qué gestiona esa sección.',
      'Red Neuronal & Analítica Profunda: analiza Rotación de Inventario (indicando claramente Global vs Por Bodega), Churn de Clientes, Riesgo de Impago (incluyendo promesas rotas) y Pronóstico Neuronal de Liquidez (7d / 30d) conectado a Bancos, CXC y CXP.',
      'Centro BMS Unificado: supervisa alertas consolidadas de todas las tiendas desde una sola pantalla.',
      'Gestión de Usuarios y PIN Unificado: crea/edita usuarios, asigna Rol, Sucursal, Caja POS y permisos por módulo; actualiza contraseñas (cifradas en Supabase Auth, nunca mostradas en texto plano) y define el PIN personal que autoriza Créditos, Pagos CXP y ambientes MH Pruebas/Producción.'
    ],
    tips: [
      'Si un administrador actualiza su PIN en Gestión de Usuarios, ese PIN queda activo de inmediato en Directorio, Finanzas CXP, Facturación y Centro Fiscal DTE.'
    ]
  },
  {
    num: '10',
    route: '/institutional',
    name: 'Módulo Institucional, Proyectos y Asistente NexBot IA',
    audience: 'Gerencia de Proyectos, Ventas Corporativas y Todos los Usuarios',
    summary:
      'Seguimiento de licitaciones, contratos y rentabilidad (P&L) por proyecto, complementado en todo el sistema por NexBot IA y el Tutor Flotante.',
    steps: [
      'Módulo Institucional: crea proyectos o licitaciones vinculados a clientes corporativos, controla presupuestos, materiales y rentabilidad real.',
      'NexBot Flotante (esquina inferior derecha): consúltale paso a paso sobre cualquier módulo ("¿Cómo certifico DTE v2.0?", "¿Cómo aplico un cobro CXC?", "¿Qué alertas tiene el BMS hoy?") o pídele generar una orden de compra o aviso de Nota de Crédito.',
      'NexBot Tutor & Auditor: revisa la guía contextual del módulo en el que estás trabajando y ejecuta diagnósticos de salud del sistema.'
    ],
    tips: [
      'NexBot cuenta con base de conocimiento completa integrada (funciona tanto con IA en la nube como en modo local de respaldo).'
    ]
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
  <title>Manual de Uso Oficial — ERP-NEXWAY</title>
  <style>
    @page {
      size: Letter;
      margin: 16mm 15mm 18mm 15mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      color: #1e293b;
      line-height: 1.5;
      font-size: 10.5pt;
      margin: 0;
      padding: 0;
    }
    .cover {
      height: 235mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 14mm 12mm;
      border-radius: 14px;
      background: linear-gradient(145deg, #0f172a 0%, #1e1b4b 55%, #312e81 100%);
      color: #ffffff;
      page-break-after: always;
    }
    .cover-badge {
      display: inline-block;
      padding: 5px 14px;
      border-radius: 999px;
      background: rgba(99, 102, 241, 0.25);
      border: 1px solid rgba(165, 180, 252, 0.45);
      color: #e0e7ff;
      font-size: 9pt;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .cover h1 {
      font-size: 32pt;
      line-height: 1.15;
      margin: 18px 0 10px 0;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .cover .subtitle {
      font-size: 13pt;
      color: #c7d2fe;
      max-width: 92%;
      margin: 0;
    }
    .cover-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
      margin-top: 24px;
    }
    .cover-pill {
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(255,255,255,0.16);
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 9.2pt;
    }
    .cover-pill strong {
      display: block;
      color: #a5b4fc;
      font-size: 8pt;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      margin-bottom: 3px;
    }
    .cover-footer {
      border-top: 1px solid rgba(255,255,255,0.2);
      padding-top: 12px;
      display: flex;
      justify-content: space-between;
      font-size: 9pt;
      color: #cbd5e1;
    }
    h2.section-title {
      font-size: 16pt;
      color: #1e1b4b;
      border-bottom: 2.5px solid #4f46e5;
      padding-bottom: 6px;
      margin: 0 0 14px 0;
    }
    .toc-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 18px;
      font-size: 9.5pt;
    }
    .toc-table th {
      background: #eef2ff;
      color: #312e81;
      text-align: left;
      padding: 7px 9px;
      border-bottom: 1.5px solid #c7d2fe;
    }
    .toc-table td {
      padding: 6.5px 9px;
      border-bottom: 1px solid #e2e8f0;
    }
    .route-chip {
      font-family: Consolas, monospace;
      font-size: 8.5pt;
      background: #f1f5f9;
      color: #334155;
      padding: 2px 6px;
      border-radius: 5px;
      border: 1px solid #cbd5e1;
    }
    .rules-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 4px solid #4f46e5;
      border-radius: 8px;
      padding: 12px 14px;
      margin-top: 12px;
      font-size: 9.5pt;
    }
    .rules-box h3 {
      margin: 0 0 6px 0;
      font-size: 11pt;
      color: #1e1b4b;
    }
    .rules-box ul {
      margin: 0;
      padding-left: 18px;
    }
    .rules-box li {
      margin-bottom: 4px;
    }
    .module-card {
      page-break-inside: avoid;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      margin-bottom: 16px;
      overflow: hidden;
      background: #ffffff;
    }
    .module-header {
      background: linear-gradient(90deg, #1e1b4b 0%, #3730a3 100%);
      color: #ffffff;
      padding: 11px 15px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    .module-header-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .module-num {
      background: rgba(255,255,255,0.18);
      border: 1px solid rgba(255,255,255,0.3);
      font-weight: 800;
      font-size: 11pt;
      padding: 3px 8px;
      border-radius: 7px;
    }
    .module-title {
      font-size: 12pt;
      font-weight: 700;
      margin: 0;
    }
    .module-route {
      font-family: Consolas, monospace;
      font-size: 8.5pt;
      background: rgba(255,255,255,0.16);
      padding: 3px 8px;
      border-radius: 6px;
      white-space: nowrap;
    }
    .module-body {
      padding: 12px 15px;
    }
    .audience {
      font-size: 8.8pt;
      color: #4f46e5;
      font-weight: 600;
      margin-bottom: 5px;
    }
    .summary {
      margin: 0 0 10px 0;
      color: #334155;
      font-size: 9.8pt;
    }
    .steps-title {
      font-size: 9.2pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #0f172a;
      margin: 8px 0 6px 0;
    }
    ol.steps {
      margin: 0 0 10px 0;
      padding-left: 18px;
      font-size: 9.6pt;
    }
    ol.steps li {
      margin-bottom: 5px;
    }
    .tips {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      border-left: 3.5px solid #059669;
      border-radius: 7px;
      padding: 8px 11px;
      font-size: 9pt;
      color: #065f46;
    }
    .tips strong {
      display: block;
      margin-bottom: 3px;
      color: #047857;
    }
    .tips ul {
      margin: 0;
      padding-left: 16px;
    }
    .page-break {
      page-break-before: always;
    }
    .pin-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.2pt;
      margin-top: 8px;
    }
    .pin-table th {
      background: #fef3c7;
      color: #92400e;
      text-align: left;
      padding: 6px 8px;
      border: 1px solid #fde68a;
    }
    .pin-table td {
      padding: 6px 8px;
      border: 1px solid #e2e8f0;
    }
  </style>
</head>
<body>
  <!-- PORTADA -->
  <section class="cover">
    <div>
      <span class="cover-badge">Documentación Oficial del Sistema</span>
      <h1>Manual de Uso Integral<br/>ERP-NEXWAY</h1>
      <p class="subtitle">
        Guía operativa paso a paso de todos los módulos del sistema: POS, Logística y Fraccionamiento,
        Compras DTE, Tesorería Pro (CXC/CXP), CRM, Contabilidad, Centro Fiscal DTE v2.0 Multi-Tenant,
        Asistente de Certificación MH, Red Neuronal y NexBot IA.
      </p>

      <div class="cover-grid">
        <div class="cover-pill">
          <strong>Cobertura</strong>
          10 Módulos Operativos + NexBot IA
        </div>
        <div class="cover-pill">
          <strong>Cumplimiento Fiscal</strong>
          Normativa DTE v2.0 El Salvador (MH)
        </div>
        <div class="cover-pill">
          <strong>Seguridad Unificada</strong>
          Bóveda AES-256-GCM + PIN Interno Obligatorio
        </div>
        <div class="cover-pill">
          <strong>Arquitectura Comercial</strong>
          Multi-Tenant · Multi-Sucursal · PC / iPad / Móvil
        </div>
      </div>
    </div>

    <div class="cover-footer">
      <span><strong>ERP-NEXWAY</strong> — Manual Operativo y Fiscal</span>
      <span>Actualizado: ${generatedDate}</span>
    </div>
  </section>

  <!-- ÍNDICE Y REGLAS GLOBALES -->
  <section>
    <h2 class="section-title">Índice General de Módulos</h2>
    <table class="toc-table">
      <thead>
        <tr>
          <th style="width:45px">#</th>
          <th>Módulo</th>
          <th style="width:110px">Ruta</th>
          <th>Perfil Principal</th>
        </tr>
      </thead>
      <tbody>
        ${modules
          .map(
            (m) => `<tr>
          <td><strong>${m.num}</strong></td>
          <td>${m.name}</td>
          <td><span class="route-chip">${m.route}</span></td>
          <td>${m.audience}</td>
        </tr>`
          )
          .join('')}
      </tbody>
    </table>

    <div class="rules-box">
      <h3>Controles Globales de Seguridad y Productividad</h3>
      <ul>
        <li><strong>PIN de Autorización Interno Unificado:</strong> Se administra en <em>Gerencia → Gestión de Usuarios</em> y es requerido automáticamente en operaciones críticas (tabla abajo).</li>
        <li><strong>Buscadores en Mayúsculas Automáticas:</strong> Los campos de búsqueda de SKUs, productos, clientes y proveedores convierten a MAYÚSCULAS al escribir (sin afectar correos ni contraseñas).</li>
        <li><strong>Sincronización en Tiempo Real (BMS + Red Neuronal):</strong> Cada venta, compra, cobro REC, egreso EGR, traslado o ajuste de insumo vinculable actualiza instantáneamente el Dashboard, CRM y Pronóstico de Liquidez.</li>
        <li><strong>NexBot IA Integrado:</strong> Disponible en toda la plataforma para orientación paso a paso, alertas BMS en vivo, generación de órdenes de pedido y avisos de Nota de Crédito.</li>
      </ul>
      <table class="pin-table">
        <thead>
          <tr>
            <th>Operación Crítica</th>
            <th>Módulo</th>
            <th>Validación Requerida</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Asignar o modificar Límite de Crédito de un cliente</td>
            <td>Directorio (/directorio) y POS (/billing)</td>
            <td>PIN de Seguridad Interno (todos los roles)</td>
          </tr>
          <tr>
            <td>Autorizar Corrida de Pagos a Proveedores (EGR)</td>
            <td>Finanzas → CXP Pro (/finanzas)</td>
            <td>PIN de Seguridad Interno</td>
          </tr>
          <tr>
            <td>Activar MH Pruebas (00) o MH Producción (01)</td>
            <td>Contabilidad → Centro Fiscal DTE v2.0 (/accounting)</td>
            <td>PIN de Seguridad Interno (+ .crt Producción para 01)</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <!-- DETALLE DE CADA MÓDULO -->
  <div class="page-break"></div>
  <h2 class="section-title">Guía Operativa Paso a Paso por Módulo</h2>
  ${modules
    .map(
      (m) => `
  <article class="module-card">
    <div class="module-header">
      <div class="module-header-left">
        <span class="module-num">${m.num}</span>
        <h3 class="module-title">${m.name}</h3>
      </div>
      <span class="module-route">${m.route}</span>
    </div>
    <div class="module-body">
      <div class="audience">Usuarios objetivo: ${m.audience}</div>
      <p class="summary">${m.summary}</p>
      <div class="steps-title">Flujo de Trabajo Paso a Paso</div>
      <ol class="steps">
        ${m.steps.map((s) => `<li>${s}</li>`).join('')}
      </ol>
      <div class="tips">
        <strong>Buenas prácticas y automatizaciones</strong>
        <ul>
          ${m.tips.map((t) => `<li>${t}</li>`).join('')}
        </ul>
      </div>
    </div>
  </article>`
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
console.log(`PDF generado correctamente: ${outPdfPath} (${(stat.size / 1024).toFixed(1)} KB)`);
