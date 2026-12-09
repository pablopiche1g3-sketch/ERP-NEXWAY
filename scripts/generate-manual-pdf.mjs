import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { renderVisualScreen, SCREEN_STYLES } from './manual-visual-screens.mjs';

const rootDir = process.cwd();
const outPdfPath = path.join(rootDir, 'docs', 'Manual_de_Uso_ERP_NEXWAY.pdf');
const tmpHtmlPath = path.join(rootDir, 'docs', '_manual_visual_tmp.html');
const keepHtml = process.argv.includes('--keep-html');

const lessons = [
  {
    pageNum: 3,
    moduleNum: '01',
    moduleName: 'Inicio y Tablero Diario',
    tabName: 'Inicio · Buscador, Asistente y Agenda',
    subtitle: 'Cómo revisar en 2 minutos qué productos faltan, qué traslados hay y entrar rápido a trabajar.',
    who: 'Todos los puestos (especialmente Gerentes y Encargados)',
    route: 'Inicio',
    color: '#4f46e5',
    softBg: '#eef2ff',
    screenId: 'home',
    steps: [
      { n: 1, title: 'Busca cualquier producto al instante', desc: 'Escribe el nombre o código en la barra superior (se pone en MAYÚSCULAS solo). Verás cuántas unidades hay por tienda y podrás enviarlo directo a Facturación.' },
      { n: 2, title: 'Lee la barra del Asistente Operativo', desc: 'Mira los contadores de colores: Productos por Pedir, Traslados entre tiendas, Stock Estancado y Créditos por vencer (los créditos ya pagados se quitan solos).' },
      { n: 3, title: 'Entra directo a tu módulo de trabajo', desc: 'Haz clic en las tarjetas iluminadas del centro (Facturación, Inventario, Compras, Finanzas, CRM o Contabilidad) según las tareas de tu puesto.' },
      { n: 4, title: 'Abre la Agenda Diaria o pide ayuda a NexBot', desc: 'Arriba a la derecha revisa tus pendientes urgentes en BMS Agenda, o presiona NexBot si necesitas preguntar cómo hacer un proceso.' }
    ],
    autoFlow: ['Abres Inicio al llegar', 'Ves avisos rojos y naranjas arriba', 'Resuelves con un clic sin buscar'],
    pitfall: 'Olvidar revisar arriba a la izquierda en qué Sucursal entraste. Antes de facturar o contar inventario, confirma que dice tu tienda correcta.'
  },
  {
    pageNum: 4,
    moduleNum: '02',
    moduleName: 'Facturación y Caja',
    tabName: '1. Venta (Caja POS)',
    subtitle: 'Cómo atender a un cliente en mostrador, elegir fracciones y cobrar sin equivocarte.',
    who: 'Cajeros y Vendedores de mostrador',
    route: 'Facturación › Venta',
    color: '#0284c7',
    softBg: '#e0f2fe',
    screenId: 'billing_pos',
    steps: [
      { n: 1, title: 'Elige al cliente y el tipo de factura', desc: 'Si es venta rápida sin datos fiscales deja "Cliente Consumidor Final". Si pide Crédito Fiscal (CCF), escribe su nombre para seleccionarlo con su NIT y NRC.' },
      { n: 2, title: 'Busca el producto o su medida fraccionada', desc: 'Escribe el código o nombre del producto. Si se vende por partes (como 1/4 o 1/8 de galón), elige la fracción exacta antes de sumarlo.' },
      { n: 3, title: 'Revisa cantidades y precios en el carrito', desc: 'Confirma en la tabla central que la cantidad, medida y precio total coincidan con lo que el cliente lleva en mano.' },
      { n: 4, title: 'Elige la forma de pago en la ventana de cobro', desc: 'Selecciona Efectivo, Tarjeta, Transferencia o Crédito. Solo al cobrar con Tarjeta o Transferencia el sistema te pedirá el banco y los últimos 4 dígitos.' },
      { n: 5, title: 'Presiona "Cobrar e Imprimir DTE"', desc: 'La venta queda guardada al instante, se imprime el comprobante o se envía al correo del cliente y la caja queda lista para el siguiente cliente.' }
    ],
    autoFlow: ['Descuenta producto y envase de bodega', 'Suma el dinero a tu arqueo del turno', 'Anota la venta en Contabilidad'],
    pitfall: 'Elegir Factura de Consumidor Final cuando una empresa necesita Crédito Fiscal (CCF). Siempre pregunta primero si requiere CCF antes de presionar Cobrar.'
  },
  {
    pageNum: 5,
    moduleNum: '02',
    moduleName: 'Facturación y Caja',
    tabName: '6. Cotización / Pre-Factura',
    subtitle: 'Cómo armar presupuestos escritos para clientes y pasarlos a caja cuando confirmen la compra.',
    who: 'Vendedores, Cotizadores y Cajeros',
    route: 'Facturación › Cotización',
    color: '#0284c7',
    softBg: '#e0f2fe',
    screenId: 'billing_quote',
    steps: [
      { n: 1, title: 'Busca al cliente escribiendo su nombre', desc: 'Usa el buscador escrito de la parte superior: conforme escribes salen las coincidencias y con Enter seleccionas al cliente o usas Cliente Consumidor Final.' },
      { n: 2, title: 'Agrega productos completos, combos o fracciones', desc: 'Busca cada artículo y selecciona también sus fracciones (1/4, 1/8, etc.) igual que en Facturación, sin afectar todavía el inventario.' },
      { n: 3, title: 'Verifica la fecha activa y los totales', desc: 'En la parte superior siempre ves la fecha del día de trabajo y los días de vigencia del presupuesto para evitar confusiones con el cliente.' },
      { n: 4, title: 'Imprime la cotización o pásala a Caja', desc: 'Haz clic en "Imprimir Cotización PDF" para entregarla o enviarla. Cuando el cliente regrese a comprar, presiona "Pasar a Caja" para cobrar sin digitar de nuevo.' }
    ],
    autoFlow: ['Guarda el presupuesto con número propio', 'No rebaja stock hasta pasar a Caja', 'Al pasar a Caja valida existencias reales'],
    pitfall: 'Crear una nueva factura desde cero cuando el cliente ya trae cotización. Usa "Pasar a Caja" para ahorrar tiempo y conservar exactamente los precios acordados.'
  },
  {
    pageNum: 6,
    moduleNum: '02',
    moduleName: 'Facturación y Caja',
    tabName: '2. Historial y 3. Ajustes / Devoluciones',
    subtitle: 'Cómo reimprimir facturas pasadas, reenviar correos o hacer devoluciones con Nota de Crédito.',
    who: 'Cajeros, Servicio al Cliente y Encargados',
    route: 'Facturación › Historial / Ajustes y Devoluciones',
    color: '#0284c7',
    softBg: '#e0f2fe',
    screenId: 'billing_history',
    steps: [
      { n: 1, title: 'Filtra por fecha o escribe nombre / número', desc: 'En Historial elige el rango de días o busca el nombre del cliente para encontrar rápido la factura emitida.' },
      { n: 2, title: 'Revisa los productos reales vendidos', desc: 'En cada documento verás el detalle real de los artículos facturados (nunca nombres genéricos) y su monto total.' },
      { n: 3, title: 'Reimprime el PDF o reenvía el correo', desc: 'Usa los botones de acción de la derecha para volver a descargar la factura en PDF o enviarla otra vez al correo del cliente.' },
      { n: 4, title: 'Haz devoluciones en "Ajustes y Devoluciones"', desc: 'Si el cliente devuelve mercadería o hubo un error en monto, abre la pestaña Ajustes y Devoluciones, elige la factura original, anota el motivo y emite la Nota de Crédito.' }
    ],
    autoFlow: ['Reenvía PDF al instante al cliente', 'La Nota de Crédito devuelve stock a bodega', 'Ajusta saldo por cobrar y libros IVA'],
    pitfall: 'Intentar borrar una factura ya emitida cuando hay devolución. Nunca se borran documentos fiscales: siempre se emite una Nota de Crédito vinculada.'
  },
  {
    pageNum: 7,
    moduleNum: '02',
    moduleName: 'Facturación y Caja',
    tabName: '4. Arqueo / Cierre e Historial de Cortes',
    subtitle: 'Cómo contar el dinero al terminar tu turno, cuadrar la caja y avanzar la fecha correctamente.',
    who: 'Cajeros y Supervisores de Tienda',
    route: 'Facturación › Arqueo / Cierre',
    color: '#0284c7',
    softBg: '#e0f2fe',
    screenId: 'billing_arqueo',
    steps: [
      { n: 1, title: 'Revisa el resumen automático del día', desc: 'A la izquierda ves cuánto se vendió en tu turno desglosado por Efectivo, Tarjeta, Transferencias y Ventas al Crédito.' },
      { n: 2, title: 'Cuenta tu dinero físico y escríbelo', desc: 'Cuenta billetes y monedas de la gaveta, anota el total en "Efectivo contado" y confirma en verde que la diferencia sea $0.00.' },
      { n: 3, title: 'Presiona "Cerrar Jornada y Avanzar Fecha"', desc: 'Al confirmar el cierre, tu turno queda sellado y la fecha de caja avanza automáticamente al siguiente día para que mañana empieces limpio.' },
      { n: 4, title: 'Consulta cierres pasados en Historial de Cortes', desc: 'Si necesitas revisar o reimprimir el corte de ayer o la semana pasada, abre la pestaña aparte de "Historial de Cortes" sin mezclar el cuadre de hoy.' }
    ],
    autoFlow: ['Sella el turno con hora y usuario', 'Guarda el corte en Historial de Cortes', 'Avanza la fecha de trabajo automáticamente'],
    pitfall: 'Dejar la jornada sin cerrar al irse a casa. Si no haces el cierre al terminar el día, al día siguiente seguirás facturando con la fecha de ayer.'
  },
  {
    pageNum: 8,
    moduleNum: '02',
    moduleName: 'Facturación y Caja',
    tabName: '5. Créditos y Abonos desde Caja',
    subtitle: 'Cómo consultar cuánto debe un cliente, ver cuánto límite le queda y recibir un abono en mostrador.',
    who: 'Cajeros y Vendedores',
    route: 'Facturación › Créditos / Abonos',
    color: '#0284c7',
    softBg: '#e0f2fe',
    screenId: 'billing_credits',
    steps: [
      { n: 1, title: 'Escribe el nombre del cliente en el buscador', desc: 'Apenas escribes las primeras letras, aparecen los clientes coincidentes para que selecciones al instante quién vino a abonar o preguntar su saldo.' },
      { n: 2, title: 'Mira la barra visual de consumo de crédito', desc: 'Arriba ves cuánto crédito tiene ocupado versus su límite aprobado (verde si está tranquilo, ámbar/rojo si está cerca de llenarse).' },
      { n: 3, title: 'Recibe el abono tocando "Registrar Abono"', desc: 'Elige la factura pendiente, escribe cuánto está pagando hoy (efectivo, tarjeta o transferencia) y confirma para descontar el saldo al instante.' },
      { n: 4, title: 'Comparte su Estado de Cuenta', desc: 'Con un clic en "Enviar Estado de Cuenta" puedes entregarle el resumen impreso o enviárselo por WhatsApp con sus facturas pendientes.' }
    ],
    autoFlow: ['Libera cupo disponible al cliente', 'Actualiza Finanzas (CXC) al instante', 'Quita alertas de deuda si queda en cero'],
    pitfall: 'Cobrar en efectivo como si fuera una venta nueva cuando el cliente solo vino a abonar una factura anterior. Los abonos siempre entran en "Créditos / Abonos".'
  },
  {
    pageNum: 9,
    moduleNum: '03',
    moduleName: 'Logística e Inventario',
    tabName: '1. Inventario, Bodegas y Editor de Precios',
    subtitle: 'Cómo ver existencias por bodega, cambiar precios y medidas, y marcar envases vinculables.',
    who: 'Bodegueros, Encargados de Tienda y Compras',
    route: 'Logística › Inventario',
    color: '#e11d48',
    softBg: '#ffe4e6',
    screenId: 'log_inventory',
    steps: [
      { n: 1, title: 'Busca por nombre o código y elige la vista', desc: 'Escribe en el buscador (todo se pasa a MAYÚSCULAS) y cambia el selector para ver solo tu tienda o todas las bodegas juntas.' },
      { n: 2, title: 'Revisa existencia actual y stock mínimo', desc: 'La tabla muestra cuántas unidades quedan. Si un producto baja del mínimo permitido, se marca para reabastecer.' },
      { n: 3, title: 'Abre el Editor de Precios y Unidades de Medida', desc: 'Haz clic en editar precio para ajustar costo, precio de venta (incluso de envases de $1.00) o cambiar su unidad (Galón, 1/4, 1/8, 1/16, 1/32, Metro, etc.).' },
      { n: 4, title: 'Marca si es "Envase / Insumo Vinculable"', desc: 'Si el producto es un bote, tapa, bolsa o etiqueta que se usa dentro de fracciones o producción, activa esa casilla para que no estorbe como stock quieto en CRM.' }
    ],
    autoFlow: ['Cambia el precio al instante en Caja', 'Pasa la nueva medida a Fraccionamiento', 'Oculta envases de las alertas de stock quieto'],
    pitfall: 'Dejar un envase vacío sin marcar como "vinculable". Si no lo marcas, el área comercial creerá que tienes envases estancados sin vender.'
  },
  {
    pageNum: 10,
    moduleNum: '03',
    moduleName: 'Logística e Inventario',
    tabName: '2. Fraccionamiento y Envases (En 2 Pasos)',
    subtitle: 'Cómo dividir un producto grande (como 1 galón o saco) para venderlo por partes con su envase.',
    who: 'Bodeguero y Encargado de Precios',
    route: 'Logística › Fraccionamiento',
    color: '#e11d48',
    softBg: '#ffe4e6',
    screenId: 'log_fractions',
    steps: [
      { n: 1, title: 'Paso 1: Elige el producto grande principal', desc: 'Busca y selecciona el producto entero que vas a vender fraccionado (por ejemplo, un Galón de pintura, rollo o saco).' },
      { n: 2, title: 'Paso 2: Enciende las fracciones y vincula el envase', desc: 'Activa las medidas que necesitas (1/4, 1/8, 1/16, 1/32...) y en esa misma tabla selecciona qué envase, tapa o bolsa usa cada fracción.' },
      { n: 3, title: 'Ajusta el Precio de Venta (PVP) de cada parte', desc: 'Revisa el precio sugerido y cámbialo al valor comercial exacto al que lo vas a vender en mostrador.' },
      { n: 4, title: 'Guarda para que aparezca listo en Caja y Cotizaciones', desc: 'Haz clic en "Guardar y Mostrar en Caja". Desde ese instante, al vender 1 unidad de 1/32 o 1/4 en Caja, descuenta solo 1 envase (1 a 1), nunca 32.' }
    ],
    autoFlow: ['Activa selección rápida en Venta y Cotización', 'Descuenta fracción proporcional del grande', 'Descuenta 1 envase exacto por cada unidad vendida'],
    pitfall: 'Creer que hay que llenar pasos extra manuales: todo se hace en Paso 1 (elegir producto) y Paso 2 (armar fracciones, envases y precios).'
  },
  {
    pageNum: 11,
    moduleNum: '03',
    moduleName: 'Logística e Inventario',
    tabName: '3. Producción Interna y Combos',
    subtitle: 'Cómo registrar mezclas o kits armados usando productos enteros y también fracciones ya creadas.',
    who: 'Bodeguero, Taller de Mezclas y Ventas',
    route: 'Logística › Producción / Combos',
    color: '#e11d48',
    softBg: '#ffe4e6',
    screenId: 'log_production',
    steps: [
      { n: 1, title: 'Usa "Consumo / Producción Interna" cuando fabriques algo', desc: 'Los códigos creados aquí llevan el distintivo de "Uso Interno" para que el Asistente nunca sugiera comprarlos a un proveedor.' },
      { n: 2, title: 'Define los insumos que consume la receta', desc: 'Agrega las cantidades exactas de materia prima o envases que se gastan cada vez que produces un lote interno.' },
      { n: 3, title: 'Arma Combos con productos normales o fraccionados', desc: 'En la zona de Combos puedes incluir tanto artículos completos como fracciones ya configuradas (ej. 1/4 de sellador + 1 rodillo).' },
      { n: 4, title: 'Guarda el combo con su precio promocional', desc: 'Al presionar "Guardar Combo", los vendedores ya lo encuentran listo por su nombre en Facturación y Cotizaciones.' }
    ],
    autoFlow: ['Al vender un combo descuenta cada pieza', 'Separa insumos internos de compras externas', 'Calcula el costo real de la mezcla o paquete'],
    pitfall: 'Crear un producto de mezcla interna como producto normal de compra: siempre hazlo en Producción para que lleve la marca de Uso Interno.'
  },
  {
    pageNum: 12,
    moduleNum: '03',
    moduleName: 'Logística e Inventario',
    tabName: '4. Traslados, Reabastecimiento y 5. Kardex',
    subtitle: 'Cómo mover mercadería entre tiendas sin perder tu avance, emitir Nota de Remisión y auditar movimientos.',
    who: 'Bodegueros y Choferes / Despachadores',
    route: 'Logística › Traslados y Kardex',
    color: '#e11d48',
    softBg: '#ffe4e6',
    screenId: 'log_transfers',
    steps: [
      { n: 1, title: 'Usa "Reabastecer" para saber qué necesita cada tienda', desc: 'El botón de sugerencia detecta los productos agotados o bajos y los envía ordenados al Asistente Operativo para pedir o trasladar a tiempo.' },
      { n: 2, title: 'Prepara el traslado y marca tu lista de chequeo', desc: 'Elige bodega que envía y tienda que recibe. Mientras preparas cajas, ve marcando cada producto; si te sales de pantalla, tu chequeo queda guardado.' },
      { n: 3, title: 'Imprime la Guía o emite Nota de Remisión oficial', desc: 'Antes de que salga el camión o motorizado, imprime la guía de traslado o emite la Nota de Remisión oficial (DTE-04) para respaldo en carretera.' },
      { n: 4, title: 'Revisa el Kardex si algún número de stock te genera duda', desc: 'En la pestaña "Kardex" buscas un producto y ves fila por fila cada compra, venta, traslado o fracción con fecha, hora y usuario.' }
    ],
    autoFlow: ['Rebaja bodega origen al despachar', 'Suma tienda destino al confirmar recibido', 'Deja todo anotado en el Kardex'],
    pitfall: 'Enviar mercadería entre tiendas "de palabra" sin registrar el traslado. Siempre crea el traslado en sistema para que ambas bodegas cuadren.'
  },
  {
    pageNum: 13,
    moduleNum: '04',
    moduleName: 'Compras y Proveedores',
    tabName: '1. Registro de Compra y 2. Órdenes de Compra',
    subtitle: 'Cómo hacer pedidos ordenados a tus proveedores e ingresar la mercadería cuando llega a bodega.',
    who: 'Encargado de Compras y Bodeguero',
    route: 'Abastecimiento › Órdenes y Registro de Compra',
    color: '#059669',
    softBg: '#d1fae5',
    screenId: 'compras_orders',
    steps: [
      { n: 1, title: 'Paso 1: Elige al proveedor y la bodega destino', desc: 'En Órdenes de Compra selecciona a qué proveedor le vas a pedir y en qué sucursal o bodega se recibirá la mercadería.' },
      { n: 2, title: 'Paso 2: Escribe código, cantidad y costo unitario', desc: 'Al buscar el código del producto verás claras las casillas de Cantidad y Costo Unitario para llenar tu lista rápida sin confundir columnas.' },
      { n: 3, title: 'Imprime la Orden o conviértela en Compra al llegar', desc: 'Descarga la Orden de Compra en PDF para mandársela al proveedor por WhatsApp o correo. Cuando llegue el camión, presiona "Convertir en Compra".' },
      { n: 4, title: 'En Registro de Compra indica Contado o Crédito', desc: 'Si la factura se paga después, márcala como Crédito para que aparezca de una vez en Finanzas → Cuentas por Pagar.' }
    ],
    autoFlow: ['Suma unidades nuevas al inventario', 'Actualiza el costo del producto', 'Si es Crédito crea la deuda en Finanzas'],
    pitfall: 'Ingresar una compra con costo en cero o en la bodega equivocada. Revisa siempre la columna "Bodega Destino" y "Costo Unitario" antes de guardar.'
  },
  {
    pageNum: 14,
    moduleNum: '04',
    moduleName: 'Compras y Proveedores',
    tabName: '3. Bandeja Gmail DTE (Facturas del Correo)',
    subtitle: 'Cómo leer automático las facturas electrónicas que envían tus proveedores y limpiar las que no aplican.',
    who: 'Encargado de Compras y Contabilidad',
    route: 'Abastecimiento › Bandeja Gmail DTE',
    color: '#059669',
    softBg: '#d1fae5',
    screenId: 'compras_gmail',
    steps: [
      { n: 1, title: 'Haz clic en "Sincronizar Correo"', desc: 'El sistema revisa el buzón conectado y trae en segundos las facturas electrónicas recientes enviadas por tus proveedores.' },
      { n: 2, title: 'Revisa proveedor, fecha y monto en la lista', desc: 'Verás una fila por cada factura recibida para decidir cuáles corresponden a compras reales de mercadería.' },
      { n: 3, title: 'Presiona "Ingresar Compra" en 1 clic', desc: 'Al elegirla, se abre el registro con el proveedor, número de factura, productos y montos ya llenos; solo eliges bodega y guardas.' },
      { n: 4, title: 'Usa "Quitar / Descartar" en facturas viejas o erróneas', desc: 'Si aparece una factura que ya habías metido a mano o que decidiste no ingresar, presiona Quitar para mantener tu bandeja siempre limpia.' }
    ],
    autoFlow: ['Evita digitar 20 o 50 líneas a mano', 'Carga el monto exacto con IVA y totales', 'Limpia la bandeja al ingresar o descartar'],
    pitfall: 'Ingresar una factura a mano en Registro de Compra y luego volverla a ingresar desde Gmail. Si ya la metiste a mano, usa el botón "Quitar" en Gmail.'
  },
  {
    pageNum: 15,
    moduleNum: '04',
    moduleName: 'Compras y Proveedores',
    tabName: '4. Otros Documentos Fiscales (Sujeto Excluido, Retención 1%, Exportación)',
    subtitle: 'Cómo emitir documentos especiales para servicios sin factura, retenciones IVA y ventas al exterior.',
    who: 'Compras, Contabilidad y Exportaciones',
    route: 'Abastecimiento › Otros DTE (FSE / Ret.)',
    color: '#059669',
    softBg: '#d1fae5',
    screenId: 'compras_special',
    steps: [
      { n: 1, title: 'Elige arriba el tipo de documento que necesitas', desc: 'Selecciona Sujeto Excluido (para personas que no emiten factura), Retención 1% IVA (cuando retienes IVA al proveedor) o Exportación (fuera del país).' },
      { n: 2, title: 'Llena los datos de la persona/empresa y el detalle', desc: 'Escribe nombre completo, DUI o NIT, descripción del servicio o mercadería comprada/exportada y el monto.' },
      { n: 3, title: 'Verifica el cálculo automático de retención', desc: 'En Sujeto Excluido calcula solo el 10% de Renta y te dice el neto exacto a entregar; en Retención calcula el 1% de IVA sobre el neto.' },
      { n: 4, title: 'Presiona "Emitir e Imprimir PDF"', desc: 'Genera el documento listo para firma e impresión con el diseño personalizado de tu empresa, y deja el asiento contable guardado.' }
    ],
    autoFlow: ['Calcula 10% Renta o 1% IVA sin errores', 'Genera PDF con el diseño oficial de tu negocio', 'Registra automáticamente la retención contable'],
    pitfall: 'Usar una compra normal para un fletero o albañil que no tiene facturas. Para ellos siempre se debe emitir Factura de Sujeto Excluido (FSE).'
  },
  {
    pageNum: 16,
    moduleNum: '05',
    moduleName: 'Finanzas y Tesorería',
    tabName: '1. Cuentas por Cobrar (CXC) y Barra Semanal',
    subtitle: 'Cómo controlar quién te debe, cobrar varias facturas juntas y entregar su Recibo Oficial.',
    who: 'Tesorería, Cobros y Administración',
    route: 'Finanzas › Cuentas por Cobrar',
    color: '#d97706',
    softBg: '#fef3c7',
    screenId: 'fin_cxc',
    steps: [
      { n: 1, title: 'Mira primero los 4 cuadros de liquidez arriba', desc: 'En un vistazo sabes cuánto hay en bancos, cuánto debes cobrar esta semana, cuánto pagar y tu saldo proyectado.' },
      { n: 2, title: 'Busca al cliente por nombre antes de gestionar', desc: 'Para no saturar la pantalla con abonos viejos, escribe el nombre del cliente: solo ahí se despliegan sus facturas y su historial de abonos.' },
      { n: 3, title: 'Envía recordatorio por WhatsApp o anota promesa', desc: 'Si lleva días vencido, presiona WhatsApp para mandarle un mensaje cordial ya redactado o guarda la fecha en que prometió pagar.' },
      { n: 4, title: 'Marca varias facturas y cobra con Recibo (REC)', desc: 'Si el cliente paga 2 o 3 facturas de un solo, márcalas con cheque, elige el banco donde depositó y emite el Recibo Oficial (REC) en PDF.' }
    ],
    autoFlow: ['Suma el dinero a tu cuenta bancaria', 'Actualiza la barra de crédito del cliente', 'Quita al cliente del Asistente si queda saldado'],
    pitfall: 'Aplicar un depósito bancario sin elegir a qué facturas corresponde. Selecciona las facturas exactas para que queden canceladas en contabilidad.'
  },
  {
    pageNum: 17,
    moduleNum: '05',
    moduleName: 'Finanzas y Tesorería',
    tabName: '2. Cuentas por Pagar (CXP), 3. Quedan y 4. Bancos',
    subtitle: 'Cómo autorizar pagos a proveedores usando tu PIN de seguridad, generar Egreso y emitir Quedan.',
    who: 'Tesorería, Gerencia y Contabilidad',
    route: 'Finanzas › Cuentas por Pagar / Quedan',
    color: '#d97706',
    softBg: '#fef3c7',
    screenId: 'fin_cxp',
    steps: [
      { n: 1, title: 'Marca las facturas del proveedor que vas a pagar', desc: 'En Cuentas por Pagar busca al proveedor, revisa fechas de vencimiento y marca con cheque las facturas incluidas en este pago.' },
      { n: 2, title: 'Elige el banco de salida e ingresa tu PIN Interno', desc: 'Selecciona de qué cuenta bancaria sale el dinero y escribe tu PIN secreto de usuario. Sin PIN válido el sistema nunca deja liberar dinero.' },
      { n: 3, title: 'Autoriza y descarga el Comprobante de Egreso (EGR)', desc: 'Al confirmar, el sistema descuenta el saldo del banco, marca las facturas como pagadas y entrega el comprobante EGR listo para archivo.' },
      { n: 4, title: 'Emite Quedan rápido eligiendo facturas de la lista', desc: 'En la pestaña Quedan solo seleccionas al proveedor, marcas sus facturas pendientes en pantalla y generas el documento Quedan para entregar.' }
    ],
    autoFlow: ['Exige PIN para evitar pagos por error', 'Rebaja el saldo en la pestaña Bancos', 'Anota la partida contable de pago'],
    pitfall: 'Confundir entregar un Quedan (promesa de pago a fecha) con pagar la factura. El Quedan no saca dinero del banco; el pago real se hace en CXP con PIN.'
  },
  {
    pageNum: 18,
    moduleNum: '05',
    moduleName: 'Finanzas y Tesorería',
    tabName: '5. Flujo de Caja y 6. Nómina (Boleta de Pago)',
    subtitle: 'Cómo proyectar tu dinero futuro, calcular planilla automática e imprimir la Boleta de cada empleado.',
    who: 'Administración, Recursos Humanos y Gerencia',
    route: 'Finanzas › Flujo de Caja / Nómina',
    color: '#d97706',
    softBg: '#fef3c7',
    screenId: 'fin_payroll',
    steps: [
      { n: 1, title: 'Consulta Flujo de Caja antes de hacer gastos grandes', desc: 'Mira cómo quedará tu efectivo a 30, 60 y 90 días cruzando tus cobros pendientes contra tus compromisos con proveedores.' },
      { n: 2, title: 'En Nómina revisa sueldos, bonos, ISSS, AFP y Renta', desc: 'Selecciona quincena o mes: el sistema calcula solo los descuentos de ley, comisiones de venta y adelantos aprobados de cada trabajador.' },
      { n: 3, title: 'Haz clic en el botón "Boleta" junto a cada persona', desc: 'En cada fila de la tabla encontrarás el botón verde Boleta para abrir al instante el comprobante individual de pago.' },
      { n: 4, title: 'Imprime la Boleta PDF para firma de recibido', desc: 'La Boleta sale limpia con el desglose de ingresos, descuentos, neto a pagar y las líneas de firma de empresa y colaborador.' }
    ],
    autoFlow: ['Calcula ISSS, AFP e ISR según ley', 'Descuenta adelantos y préstamos internos', 'Asienta el gasto de planilla al confirmar'],
    pitfall: 'Olvidar registrar un bono o descuento antes de generar la planilla del período. Revisa primero horas extra y adelantos y luego imprime las boletas.'
  },
  {
    pageNum: 19,
    moduleNum: '06',
    moduleName: 'CRM Comercial',
    tabName: '1–4. Agenda, Promos IA, Embudo y Stock Estancado',
    subtitle: 'Cómo dar seguimiento a ventas grandes y detectar mercadería que lleva más de 30 días sin moverse.',
    who: 'Vendedores, Telemercadeo y Jefe Comercial',
    route: 'CRM Comercial › Embudo y Stock Estancado',
    color: '#ea580c',
    softBg: '#ffedd5',
    screenId: 'crm_pipeline',
    steps: [
      { n: 1, title: 'Revisa el Embudo Comercial por columnas', desc: 'Cada oportunidad de venta pasa de Nuevo → Cotizado → Negociación → Ganado para que ningún cliente interesado quede olvidado.' },
      { n: 2, title: 'Abre la ficha del cliente y actualiza su avance', desc: 'Anota el monto estimado y la fecha del próximo seguimiento; la Agenda Diaria te recordará llamarlo justo ese día.' },
      { n: 3, title: 'Visita "Foco de Venta — Stock Estancado"', desc: 'Aquí aparecen solo los productos comerciales que llevan más de 30 días sin venderse (los envases e insumos vinculados ya se excluyen solos).' },
      { n: 4, title: 'Crea una promo o paquete para mover ese stock', desc: 'Con la pestaña Promociones IA o presionando Crear Oferta puedes sacar descuentos rápidos y convertir mercadería dormida en dinero.' }
    ],
    autoFlow: ['Ordena llamadas del día para vendedores', 'Calcula cuánto dinero está parado en bodega', 'Mide qué vendedor cerró más negocios'],
    pitfall: 'Dejar cotizaciones grandes en la memoria sin subirlas al Embudo. Si las apuntas aquí, todo el equipo comercial sabe cuándo dar seguimiento.'
  },
  {
    pageNum: 20,
    moduleNum: '06',
    moduleName: 'CRM Comercial',
    tabName: '5. Retención de Clientes y 6. Mapa de Rutas',
    subtitle: 'Cómo recuperar clientes frecuentes que dejaron de comprar y trazar visitas en Google Maps o Waze.',
    who: 'Vendedores de Ruta y Gerente Comercial',
    route: 'CRM Comercial › Retención y Mapa de Rutas',
    color: '#ea580c',
    softBg: '#ffedd5',
    screenId: 'crm_retention',
    steps: [
      { n: 1, title: 'Filtra clientes según cuántos días llevan sin comprar', desc: 'Elige 30, 60, 90 o más días sin compras para descubrir quién solía comprarte cada mes y dejó de hacerlo.' },
      { n: 2, title: 'Escríbeles con 1 clic por WhatsApp o Correo', desc: 'Sin copiar números ni redactar desde cero, toca el botón verde de WhatsApp o azul de Correo para retomar contacto.' },
      { n: 3, title: 'Abre la pestaña 6 "Mapa de Rutas"', desc: 'Visualiza dónde están ubicados tus clientes sobre el mapa agrupados por zona para planear tu salida de campo.' },
      { n: 4, title: 'Toca "Abrir Ruta en Maps / Waze"', desc: 'Desde tu celular o tablet, te lleva directo a la navegación GPS hasta la puerta del cliente para aprovechar cada vuelta.' }
    ],
    autoFlow: ['Detecta fugas de clientes automáticamente', 'Prepara mensaje cordial listo para enviar', 'Ordena entregas y visitas por zona'],
    pitfall: 'Salir a visitar clientes al azar gastando gasolina de más. Revisa el Mapa de Rutas por la mañana y agrupa 4 o 5 clientes del mismo sector.'
  },
  {
    pageNum: 21,
    moduleNum: '07',
    moduleName: 'Contabilidad y Reportes',
    tabName: 'Libros Contables, IVA y Asistente Contable IA',
    subtitle: 'Cómo revisar asientos automáticos, descargar tus libros de IVA mensuales y aclarar dudas con el chat.',
    who: 'Contador, Auxiliar Contable y Gerencia',
    route: 'Contabilidad › Libro Diario / Libros IVA',
    color: '#2563eb',
    softBg: '#dbeafe',
    screenId: 'acc_books',
    steps: [
      { n: 1, title: 'Elige el mes y navega por los libros arriba', desc: 'Selecciona mes y año; cambia entre Libro Diario, Caja Chica, Auditoría y Balance de Comprobación según lo que necesites revisar.' },
      { n: 2, title: 'Confirma que tus partidas cuadraron solas', desc: 'Cada venta, compra, cobro, pago o planilla genera su asiento de partida doble (Debe igual al Haber) sin digitarlo dos veces.' },
      { n: 3, title: 'Exporta los Libros de IVA (F-07 / F-14) en Excel', desc: 'Al cierre de mes presiona el botón de exportación para bajar Ventas Consumidor, Ventas CCF, Compras y el Paquete del Contador listos.' },
      { n: 4, title: 'Usa el Asistente Contable lateral si tienes dudas', desc: 'Es un chat compacto a un lado (no tapa tus tablas): pregúntale "¿cómo asentar un gasto?" o "¿qué cuenta uso?" y te guía paso a paso.' }
    ],
    autoFlow: ['Cada operación diaria asienta su partida', 'Agrupa automáticamente créditos y débitos IVA', 'Cierra el mes para evitar cambios por error'],
    pitfall: 'Dejar el período abierto después de declarar impuestos. Cuando ya presentaste tu mes a Hacienda, usa el candado de Cierre de Período.'
  },
  {
    pageNum: 22,
    moduleNum: '07',
    moduleName: 'Contabilidad y Reportes',
    tabName: 'Centro Fiscal Hacienda y Asistente de Certificación',
    subtitle: 'Cómo gestionar tus credenciales fiscales, cambiar entre Pruebas y Producción con PIN y certificar clientes.',
    who: 'Dueño, Gerente Administrativo y Contador',
    route: 'Contabilidad › Centro Fiscal Hacienda',
    color: '#2563eb',
    softBg: '#dbeafe',
    screenId: 'acc_hacienda',
    steps: [
      { n: 1, title: 'Completa la ficha fiscal y sube el certificado de firma', desc: 'Ingresa NIT, NRC, correo oficial y el archivo de certificado de tu empresa. Todo queda guardado bajo llave sin mostrarse en pantalla.' },
      { n: 2, title: 'Selecciona el modo: Simulador, Pruebas MH o Producción', desc: 'Usa Simulador para capacitar empleados sin costo fiscal, Pruebas MH para completar las pruebas de Hacienda y Producción al recibir autorización.' },
      { n: 3, title: 'Ingresa tu PIN Interno para cambiar de ambiente', desc: 'Por seguridad, cada vez que entres a Modo Pruebas MH o Producción MH el sistema te pedirá tu PIN Interno para evitar envíos accidentales.' },
      { n: 4, title: 'Corre el Asistente de Certificación en 1 clic', desc: 'Para empresas nuevas que van a certificarse ante Hacienda, ejecuta las pruebas mínimas de Factura, CCF, Notas, Anulación y descarga el Acta Excel.' }
    ],
    autoFlow: ['Mantiene aislados tus documentos de prueba', 'Evita cambios accidentales mediante PIN', 'Documenta todas las pruebas en Excel'],
    pitfall: 'Capacitar a un cajero nuevo mientras el interruptor está en Producción Oficial. Para prácticas de entrenamiento, deja siempre activo el modo Simulador.'
  },
  {
    pageNum: 23,
    moduleNum: '08',
    moduleName: 'Directorio (Clientes y Proveedores)',
    tabName: 'Clientes y Proveedores · Alta y Límite de Crédito con PIN',
    subtitle: 'Cómo crear fichas completas de clientes o proveedores y habilitar créditos de forma segura.',
    who: 'Vendedores, Compras y Encargados',
    route: 'Directorio › Clientes / Proveedores',
    color: '#0d9488',
    softBg: '#ccfbf1',
    screenId: 'directory',
    steps: [
      { n: 1, title: 'Cambia entre Clientes o Proveedores y busca en mayúsculas', desc: 'Escribe parte del nombre, teléfono, DUI o NRC en el buscador superior para revisar si la persona o empresa ya existe antes de crearla.' },
      { n: 2, title: 'Crea un registro nuevo con "+ Nuevo Cliente"', desc: 'Completa nombre comercial, NIT/DUI, NRC, giro y correo electrónico (indispensable para que le lleguen sus facturas automáticas).' },
      { n: 3, title: 'Autoriza límite y días de crédito usando tu PIN', desc: 'Si deseas activarle crédito al cliente, el sistema siempre exige el PIN Interno de autorización, sin importar si eres cajero o administrador.' },
      { n: 4, title: 'Configura proveedores y exporta a Excel', desc: 'En la pestaña Proveedores indica si son gran contribuyente (retención/percepción 1%) y exporta toda tu agenda a Excel cuando lo necesites.' }
    ],
    autoFlow: ['Llena los datos solos al emitir CCF', 'Envía facturas por correo sin volver a pedirlo', 'Protege créditos con PIN obligatorio'],
    pitfall: 'Crear dos veces al mismo cliente porque primero lo escribiste diferente. Busca siempre por DUI o NIT antes de presionar "+ Nuevo Cliente".'
  },
  {
    pageNum: 24,
    moduleNum: '09',
    moduleName: 'Gerencia y Control Total',
    tabName: 'Métricas Rápidas, Centro BMS y Análisis Profundo',
    subtitle: 'Cómo ver la salud del negocio por tienda o global, coordinar faltantes y detectar clientes en riesgo.',
    who: 'Dueños y Gerentes Generales',
    route: 'Gerencia › Centro BMS / Análisis Profundo',
    color: '#7c3aed',
    softBg: '#ede9fe',
    screenId: 'mgmt_bms',
    steps: [
      { n: 1, title: 'Lee la franja de guía arriba de cada pestaña', desc: 'Cada sección de Gerencia inicia con un mensaje breve explicando para qué sirve ese tablero y qué número debes vigilar primero.' },
      { n: 2, title: 'Coordina toda la operación desde "Centro BMS"', desc: 'Une en un mismo panel los productos por pedir, pedidos pendientes, traslados sugeridos entre bodegas y créditos que requieren cobro.' },
      { n: 3, title: 'Alterna entre Vista Global o Por Bodega en Rotación', desc: 'En Análisis Profundo decide si quieres ver cómo rota tu inventario en toda la empresa o analizar una sucursal específica.' },
      { n: 4, title: 'Vigila el semáforo de impago y liquidez 7 / 30 días', desc: 'Revisa qué clientes tienen señales de atraso y cuánto dinero entrará vs saldrá la próxima semana y el próximo mes.' }
    ],
    autoFlow: ['Cruza datos de ventas, stock y bancos', 'Detecta a tiempo productos quietos o agotados', 'Te da claridad sin pedir reportes manuales'],
    pitfall: 'Analizar la rotación de una tienda pensando que es toda la empresa (o al revés). Revisa siempre el filtro "Vista Global vs Por Bodega".'
  },
  {
    pageNum: 25,
    moduleNum: '09',
    moduleName: 'Gerencia y Control Total',
    tabName: 'Control de Usuarios (PIN) y Diseñador Visual de Impresión',
    subtitle: 'Cómo crear usuarios con permisos por puesto, actualizar correos o claves sin duplicar y diseñar tus PDF.',
    who: 'Administradores y Dueño del Negocio',
    route: 'Gerencia › Usuarios / Diseñador Impresión',
    color: '#7c3aed',
    softBg: '#ede9fe',
    screenId: 'mgmt_users_print',
    steps: [
      { n: 1, title: 'Crea, edita o elimina usuarios sin duplicarlos', desc: 'En Usuarios, Sucursales y Cajas puedes asignar rol, cambiar correo, contraseña y definir el PIN secreto de 4 dígitos de cada persona, o borrar usuarios viejos.' },
      { n: 2, title: 'Activa solo los módulos de su puesto', desc: 'Marca o desmarca las casillas de acceso para cada empleado (por ejemplo, que un cajero vea Facturación pero no Contabilidad ni Gerencia).' },
      { n: 3, title: 'Elige cualquiera de los 10 formatos en Diseñador Impresión', desc: 'Personaliza Factura, CCF, Ticket, Cotización, Sujeto Excluido, Nota de Remisión, Retención 1%, Exportación, Quedan y Boleta de Pago.' },
      { n: 4, title: 'Ajusta logo, colores y textos viendo la muestra en vivo', desc: 'Sube el logo de tu empresa, cambia colores y encabezados en el panel izquierdo y mira de inmediato cómo quedará el PDF al imprimirse.' }
    ],
    autoFlow: ['Aplica permisos nuevos al iniciar sesión', 'Guarda el PIN para autorizar Créditos y Pagos', 'Actualiza el diseño de todos tus PDF al instante'],
    pitfall: 'Dar a todos los usuarios permiso de Administrador o compartir el mismo PIN entre empleados. Cada colaborador debe tener su propio usuario y PIN personal.'
  },
  {
    pageNum: 26,
    moduleNum: '10',
    moduleName: 'Institucional y Ayuda NexBot',
    tabName: 'Proyectos / Licitaciones y Asistente NexBot en Todo Momento',
    subtitle: 'Cómo controlar presupuestos de contratos grandes y pedir ayuda paso a paso a NexBot cuando te trabes.',
    who: 'Encargados de Proyectos y Cualquier Usuario con Dudas',
    route: 'Institucional + Botón Flotante NexBot',
    color: '#334155',
    softBg: '#f1f5f9',
    screenId: 'inst_nexbot',
    steps: [
      { n: 1, title: 'Usa las pestañas de Institucional para obras o contratos', desc: 'Separa tus ventas institucionales, lista de precios especial y consolidación de materiales por cada proyecto o cliente corporativo.' },
      { n: 2, title: 'Carga los costos para comparar contra el presupuesto', desc: 'Cada material o gasto cargado se resta del presupuesto acordado y te muestra la ganancia real que va dejando el proyecto.' },
      { n: 3, title: 'Haz clic en el botón morado "NexBot" cuando tengas duda', desc: 'Está disponible abajo a la derecha en todo el sistema para acompañarte si olvidaste dónde queda un botón o cómo hacer un proceso.' },
      { n: 4, title: 'Pregúntale con palabras simples y naturales', desc: 'Escribe cosas como "¿cómo devuelvo un producto?" o "¿por qué no me deja pagar sin PIN?" y NexBot te responderá guiándote paso a paso.' }
    ],
    autoFlow: ['Mide rentabilidad por obra o contrato', 'Mantiene precios pactados separados del POS', 'NexBot responde según este mismo manual'],
    pitfall: 'Mezclar gastos de una obra o contrato grande como si fueran gastos diarios de tienda. Regístralos en Cargar Costos del proyecto para saber tu margen real.'
  }
];

const roleGuide = [
  { role: '🛒 Cajero / Vendedor de Tienda', pages: 'Págs. 3, 4–8 y 23', focus: 'Inicio, Venta POS, Cotizaciones, Historial/Devoluciones, Arqueo, Abonos y Directorio.' },
  { role: '📦 Bodeguero / Inventario', pages: 'Págs. 3, 9–12', focus: 'Existencias, Envases vinculables, Fraccionamiento en 2 pasos, Combos, Traslados y Kardex.' },
  { role: '🚚 Compras y Abastecimiento', pages: 'Págs. 13–15 y 23', focus: 'Órdenes de Compra, Registro Contado/Crédito, Bandeja Gmail DTE y Otros Documentos (FSE/Ret.).' },
  { role: '💰 Tesorería / Finanzas', pages: 'Págs. 16–18', focus: 'Liquidez semanal, CXC con Recibo (REC), Pagos CXP con PIN (EGR), Quedan y Nómina (Boletas).' },
  { role: '✨ Vendedor de Ruta / CRM', pages: 'Págs. 5, 19–20', focus: 'Cotizaciones, Embudo Kanban, Stock Estancado, Retención por WhatsApp y Mapa de Rutas.' },
  { role: '📊 Contador / Fiscal', pages: 'Págs. 21–22 y 15', focus: 'Libros automáticos, Libros IVA F-07/F-14, Asistente Contable IA, Centro Hacienda y Certificación.' },
  { role: '👑 Gerente / Administrador', pages: 'Todo el manual (en especial Págs. 24–26)', focus: 'Centro BMS, Análisis Global vs Bodega, Usuarios/PIN, Diseñador de Impresión y Proyectos.' }
];

const glossary = [
  { term: 'Factura (CF)', def: 'Comprobante de venta normal para cualquier persona o consumidor final que no necesita crédito fiscal.' },
  { term: 'Crédito Fiscal (CCF)', def: 'Factura especial para negocios o empresas registradas con NIT y NRC para que puedan declarar su IVA.' },
  { term: 'Sujeto Excluido (FSE)', def: 'Documento que tú emites cuando compras un servicio o producto a alguien que no entrega facturas (aplica 10% Renta).' },
  { term: 'Nota de Remisión (DTE-04)', def: 'Documento oficial que acompaña la mercadería cuando viaja entre tus bodegas o hacia un cliente sin ser factura de cobro todavía.' },
  { term: 'Retención 1% IVA', def: 'Descuento del 1% del IVA que ciertas empresas deben retener o percibir según la ley tributaria al comprar o vender.' },
  { term: 'Quedan', def: 'Comprobante firmado que se entrega al proveedor confirmando que recibiste sus facturas y la fecha en que pasarán a cobro.' },
  { term: 'Arqueo y Cierre de Caja', def: 'Conteo físico del dinero al terminar el turno para confirmar que cuadra con las ventas y avanzar la fecha de trabajo.' },
  { term: 'Fraccionamiento', def: 'Dividir un producto grande (ej. galón, rollo o saco) para venderlo por partes (1/4, 1/8, 1/32) junto con su envase exacto.' },
  { term: 'Kardex', def: 'Bitácora histórica que muestra cada entrada y salida de un producto con fecha, motivo y cantidad resultante.' },
  { term: 'Asentar (Contabilidad)', def: 'Dejar anotado oficialmente un movimiento económico en los libros contables (en ERP-NEXWAY ocurre solo en cada venta, compra o pago).' },
  { term: 'Recibo (REC) y Egreso (EGR)', def: 'REC es el comprobante oficial cuando un cliente te paga un abono; EGR es el comprobante oficial cuando tú le pagas a un proveedor.' },
  { term: 'PIN Interno de Seguridad', def: 'Clave personal de 4 dígitos exigida en acciones delicadas: dar crédito en Directorio, pagar a proveedores en Finanzas y entrar a Hacienda Pruebas/Producción.' }
];

const indexRows = lessons.map((l) => ({
  page: l.pageNum,
  mod: `${l.moduleNum} · ${l.moduleName}`,
  tab: l.tabName,
  color: l.color
}));

const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Manual Visual Paso a Paso — ERP-NEXWAY</title>
  <style>
    @page {
      size: letter;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      color: #0f172a;
      background: #ffffff;
    }
    .page {
      width: 215.9mm;
      height: 279.4mm;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
      position: relative;
      display: flex;
      flex-direction: column;
    }
    .page:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    /* PORTADA (PAGINA 1) */
    .cover {
      background: linear-gradient(155deg, #060b19 0%, #111c3a 58%, #312e81 100%);
      color: #ffffff;
      padding: 13mm 14mm 11mm 14mm;
      justify-content: space-between;
    }
    .cover-pill {
      display: inline-block;
      background: rgba(56, 189, 248, 0.16);
      border: 1px solid rgba(56, 189, 248, 0.45);
      color: #7dd3fc;
      padding: 4px 12px;
      border-radius: 99px;
      font-size: 8pt;
      font-weight: 800;
      letter-spacing: 0.7px;
      text-transform: uppercase;
    }
    .cover-h1 {
      font-size: 27pt;
      font-weight: 900;
      line-height: 1.08;
      margin: 4mm 0 2.5mm 0;
      letter-spacing: -0.5px;
    }
    .cover-sub {
      font-size: 10.5pt;
      color: #cbd5e1;
      line-height: 1.45;
      max-width: 175mm;
      margin: 0;
    }
    .cover-promises {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 3mm;
      margin: 4mm 0;
    }
    .promise-box {
      background: rgba(255, 255, 255, 0.07);
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 8px;
      padding: 2.8mm 3.2mm;
    }
    .promise-box strong {
      display: block;
      font-size: 8.5pt;
      color: #ffffff;
      margin-bottom: 1mm;
    }
    .promise-box span {
      font-size: 7.5pt;
      color: #cbd5e1;
      line-height: 1.3;
      display: block;
    }
    .index-box {
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.28);
      border-radius: 10px;
      padding: 3.5mm 4mm;
    }
    .index-title {
      font-size: 8.5pt;
      font-weight: 800;
      color: #93c5fd;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      margin: 0 0 2.5mm 0;
    }
    .index-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 1.4mm 4mm;
    }
    .idx-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 7.2pt;
      padding: 1mm 1.5mm;
      border-bottom: 1px dashed rgba(148, 163, 184, 0.22);
      gap: 5px;
      min-width: 0;
      overflow: hidden;
    }
    .idx-left {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .idx-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .idx-txt {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: #e2e8f0;
    }
    .idx-pg {
      font-weight: 800;
      color: #7dd3fc;
      white-space: nowrap;
    }
    .cover-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 1px solid rgba(255, 255, 255, 0.16);
      padding-top: 2.5mm;
      font-size: 8pt;
      color: #cbd5e1;
    }

    /* PÁGINA 2: TU PRIMER DÍA */
    .content-pad {
      padding: 10mm 12mm 8mm 12mm;
      background: #ffffff;
    }
    .banner-top {
      background: linear-gradient(135deg, #0f172a 0%, #312e81 100%);
      color: #ffffff;
      border-radius: 10px;
      padding: 4.5mm 5.5mm;
      margin-bottom: 4mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .banner-top h2 {
      margin: 0 0 1mm 0;
      font-size: 15.5pt;
      font-weight: 900;
    }
    .banner-top p {
      margin: 0;
      font-size: 8.5pt;
      color: #cbd5e1;
    }
    .day1-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 3.5mm;
      margin-bottom: 4mm;
    }
    .day1-card {
      border: 1.5px solid #e2e8f0;
      border-radius: 9px;
      padding: 3.5mm 4mm;
      background: #f8fafc;
    }
    .day1-card h3 {
      margin: 0 0 1.5mm 0;
      font-size: 9.5pt;
      font-weight: 800;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .day1-card p {
      margin: 0;
      font-size: 8.2pt;
      line-height: 1.42;
      color: #334155;
    }
    .pin-section {
      border: 1.5px solid #fcd34d;
      background: #fffbeb;
      border-radius: 9px;
      padding: 3.5mm 4.2mm;
      margin-bottom: 4mm;
    }
    .pin-section-title {
      font-size: 9.5pt;
      font-weight: 900;
      color: #92400e;
      margin: 0 0 2.5mm 0;
    }
    .pin-cards {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 3mm;
    }
    .pin-mini {
      background: #ffffff;
      border: 1px solid #fde68a;
      border-radius: 7px;
      padding: 2.5mm 3mm;
    }
    .pin-mini-title {
      display: block;
      font-size: 8.2pt;
      font-weight: 800;
      color: #78350f;
      margin-bottom: 1mm;
    }
    .pin-mini-desc {
      display: block;
      font-size: 7.4pt;
      color: #475569;
      line-height: 1.38;
      margin: 0;
    }
    .roles-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8pt;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
    }
    .roles-table th {
      background: #0f172a;
      color: #ffffff;
      text-align: left;
      padding: 2.2mm 3mm;
      font-size: 7.8pt;
    }
    .roles-table td {
      padding: 2.1mm 3mm;
      border-bottom: 1px solid #e2e8f0;
      color: #1e293b;
      vertical-align: top;
    }
    .roles-table tr:nth-child(even) td {
      background: #f8fafc;
    }

    /* PÁGINAS DE LECCIÓN (3 A 26) */
    .lesson-page {
      padding: 8.5mm 11mm 7mm 11mm;
      background: #ffffff;
      justify-content: space-between;
    }
    .lesson-header {
      border-radius: 9px;
      padding: 3.2mm 4.5mm;
      color: #ffffff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 4mm;
      margin-bottom: 3mm;
      flex-shrink: 0;
    }
    .lh-left {
      min-width: 0;
      flex: 1;
    }
    .lh-kicker {
      font-size: 7.2pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.7px;
      opacity: 0.9;
      margin-bottom: 0.5mm;
    }
    .lh-title {
      margin: 0;
      font-size: 13.5pt;
      font-weight: 900;
      line-height: 1.15;
    }
    .lh-sub {
      margin: 1mm 0 0 0;
      font-size: 8pt;
      opacity: 0.94;
      line-height: 1.3;
    }
    .lh-badges {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 1.2mm;
      flex-shrink: 0;
    }
    .lh-badge {
      background: rgba(255, 255, 255, 0.16);
      border: 1px solid rgba(255, 255, 255, 0.3);
      border-radius: 6px;
      padding: 1.1mm 2.5mm;
      font-size: 7pt;
      font-weight: 700;
      white-space: nowrap;
    }

    .steps-heading {
      font-size: 9pt;
      font-weight: 900;
      color: #0f172a;
      margin: 0 0 2.2mm 0;
      display: flex;
      align-items: center;
      gap: 6px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .steps-list {
      display: flex;
      flex-direction: column;
      gap: 2mm;
      flex: 1;
      justify-content: flex-start;
    }
    .step-item {
      display: flex;
      align-items: flex-start;
      gap: 2.8mm;
      border: 1.2px solid #e2e8f0;
      border-radius: 8px;
      padding: 2.2mm 3mm;
      background: #f8fafc;
    }
    .step-num {
      width: 21px;
      height: 21px;
      border-radius: 50%;
      color: #ffffff;
      font-size: 9.5pt;
      font-weight: 900;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
      box-shadow: 0 2px 4px rgba(15, 23, 42, 0.2);
    }
    .step-body {
      flex: 1;
    }
    .step-body strong {
      display: block;
      font-size: 8.8pt;
      font-weight: 800;
      color: #0f172a;
      margin-bottom: 0.6mm;
    }
    .step-body span {
      display: block;
      font-size: 8pt;
      color: #334155;
      line-height: 1.38;
    }

    .bottom-strip {
      display: grid;
      grid-template-columns: 1.15fr 0.95fr;
      gap: 3mm;
      margin-top: 2.5mm;
      flex-shrink: 0;
    }
    .auto-box {
      border-radius: 8px;
      padding: 2.5mm 3mm;
      border: 1.2px solid #cbd5e1;
    }
    .auto-title {
      font-size: 7.8pt;
      font-weight: 900;
      color: #0f172a;
      margin: 0 0 1.6mm 0;
    }
    .auto-chain {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .auto-node {
      flex: 1;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 1.5mm 2mm;
      font-size: 7.1pt;
      font-weight: 700;
      color: #1e293b;
      text-align: center;
      line-height: 1.25;
    }
    .auto-arrow {
      font-size: 9pt;
      font-weight: 900;
      color: #475569;
      flex-shrink: 0;
    }
    .pitfall-box {
      border-radius: 8px;
      padding: 2.5mm 3.2mm;
      background: #fffbeb;
      border: 1.2px solid #fcd34d;
    }
    .pitfall-title {
      font-size: 7.8pt;
      font-weight: 900;
      color: #92400e;
      margin: 0 0 1mm 0;
    }
    .pitfall-box p {
      margin: 0;
      font-size: 7.5pt;
      line-height: 1.35;
      color: #78350f;
    }

    .page-footer {
      margin-top: 2.2mm;
      padding-top: 1.5mm;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 7.2pt;
      color: #64748b;
      font-weight: 600;
      flex-shrink: 0;
    }

    /* GLOSARIO (PAGINA 27) */
    .glossary-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2.8mm;
      flex: 1;
    }
    .gloss-card {
      border: 1.2px solid #e2e8f0;
      background: #f8fafc;
      border-radius: 8px;
      padding: 2.6mm 3.2mm;
    }
    .gloss-card strong {
      display: block;
      font-size: 8.6pt;
      font-weight: 900;
      color: #312e81;
      margin-bottom: 0.8mm;
    }
    .gloss-card span {
      display: block;
      font-size: 7.7pt;
      color: #334155;
      line-height: 1.36;
    }
    .nexbot-cta {
      margin-top: 3mm;
      background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
      color: #ffffff;
      border-radius: 9px;
      padding: 3.5mm 4.5mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 4mm;
    }
    .nexbot-cta-title {
      display: block;
      font-size: 9.8pt;
      font-weight: 800;
      margin-bottom: 1mm;
    }
    .nexbot-cta-desc {
      font-size: 8pt;
      line-height: 1.38;
      opacity: 0.95;
      margin: 0;
    }

    ${SCREEN_STYLES}
  </style>
</head>
<body>

  <!-- PÁGINA 1: PORTADA DE CAPACITACIÓN -->
  <section class="page cover">
    <div>
      <span class="cover-pill">📘 Guía Visual de Capacitación · Edición Paso a Paso</span>
      <h1 class="cover-h1">Manual Visual de Uso<br/>ERP-NEXWAY</h1>
      <p class="cover-sub">
        Aprende a usar cada módulo y cada pestaña viendo la pantalla del sistema, siguiendo los números del <strong>1 al 5</strong> y evitando los errores más comunes desde tu primer día de trabajo.
      </p>

      <div class="cover-promises">
        <div class="promise-box">
          <strong>🖥️ Con Pantallas Ilustradas</strong>
          <span>Cada lección muestra la pantalla exacta de ERP-NEXWAY con pines numerados señalando dónde hacer clic.</span>
        </div>
        <div class="promise-box">
          <strong>👣 Paso a Paso en Orden</strong>
          <span>Instrucciones claras del 1 al 4/5 escritas en lenguaje cotidiano, sin palabras técnicas complicadas.</span>
        </div>
        <div class="promise-box">
          <strong>⚠️ Cero Errores de Principiante</strong>
          <span>Incluye qué hace el sistema automáticamente y qué debes cuidar para no equivocarte en tu turno.</span>
        </div>
      </div>
    </div>

    <div class="index-box">
      <div class="index-title">Índice Visual de Lecciones (Busca tu Módulo y Pestaña)</div>
      <div class="index-grid">
        <div class="idx-item">
          <div class="idx-left"><span class="idx-dot" style="background:#38bdf8;"></span><span class="idx-txt"><strong>00 ·</strong> Tu Primer Día en ERP-NEXWAY (Reglas de Oro)</span></div>
          <span class="idx-pg">Pág. 2</span>
        </div>
        ${indexRows
          .map(
            (r) => `
        <div class="idx-item">
          <div class="idx-left"><span class="idx-dot" style="background:${r.color};"></span><span class="idx-txt"><strong>${r.mod.split(' · ')[0]} ·</strong> ${r.tab}</span></div>
          <span class="idx-pg">Pág. ${r.page}</span>
        </div>`
          )
          .join('')}
        <div class="idx-item">
          <div class="idx-left"><span class="idx-dot" style="background:#a855f7;"></span><span class="idx-txt"><strong>Fin ·</strong> Glosario Rápido en Palabras Simples</span></div>
          <span class="idx-pg">Pág. 27</span>
        </div>
      </div>
    </div>

    <div class="cover-footer">
      <span><strong>ERP-NEXWAY</strong> · Manual Completo para Equipos Operativos, Ventas, Bodega y Administración</span>
      <span><strong>27 Páginas</strong> · 24 Pantallas Ilustradas</span>
    </div>
  </section>

  <!-- PÁGINA 2: TU PRIMER DÍA EN ERP-NEXWAY -->
  <section class="page content-pad" style="justify-content:space-between;">
    <div>
      <div class="banner-top">
        <div>
          <h2>👋 Tu Primer Día en ERP-NEXWAY (Antes de Empezar)</h2>
          <p>4 cosas rápidas que debes conocer antes de tocar tu primera factura, traslado o cobro.</p>
        </div>
        <div style="font-size:8pt; font-weight:800; background:rgba(255,255,255,0.14); padding:2mm 3.5mm; border-radius:8px;">
          Lectura: 2 minutos
        </div>
      </div>

      <div class="day1-grid">
        <div class="day1-card">
          <h3>🏢 1. Mira siempre tu Sucursal arriba a la izquierda</h3>
          <p>Debajo del logo <strong>NexWay ERP</strong> dice <strong>SUCURSAL ACTIVA</strong>. Antes de facturar o mover inventario, confirma que muestra tu tienda o bodega correcta para no descontar productos de otra sede.</p>
        </div>
        <div class="day1-card">
          <h3>⌨️ 2. Escribe en los buscadores (se ponen en MAYÚSCULAS)</h3>
          <p>Cuando busques un cliente, proveedor o producto, empieza a escribir parte de su nombre o código: el sistema lo pasa a mayúsculas y te muestra coincidencias al instante. Con <strong>Enter</strong> lo eliges rápido.</p>
        </div>
        <div class="day1-card">
          <h3>📅 3. Revisa la Fecha Activa y haz Cierre al salir</h3>
          <p>En Facturación y Cotización verás la fecha del día arriba. Si ayer olvidaron cerrar caja en Arqueo, verás la fecha anterior hasta que cierren el turno pendiente.</p>
        </div>
        <div class="day1-card">
          <h3>🤖 4. ¿Olvidaste dónde está algo? Pregunta a NexBot</h3>
          <p>En la esquina inferior derecha siempre tienes el botón morado <strong>NexBot</strong>. Escríbele con tus palabras (ej. "¿cómo paso una cotización a caja?") y te guiará sin esperar a soporte.</p>
        </div>
      </div>

      <div class="pin-section">
        <div class="pin-section-title">🔐 Las 3 Acciones Protegidas con tu PIN Interno de 4 Dígitos</div>
        <div class="pin-cards">
          <div class="pin-mini">
            <div class="pin-mini-title">1. Dar Crédito a un Cliente</div>
            <p class="pin-mini-desc">En <strong>Directorio</strong>, activar límite y días de crédito siempre exige el PIN, sin importar si eres cajero o administrador.</p>
          </div>
          <div class="pin-mini">
            <div class="pin-mini-title">2. Pagar a un Proveedor</div>
            <p class="pin-mini-desc">En <strong>Finanzas → Cuentas por Pagar</strong>, para confirmar la salida de dinero del banco te pide tu PIN y evita clics por error.</p>
          </div>
          <div class="pin-mini">
            <div class="pin-mini-title">3. Entrar a Modo Pruebas / Producción</div>
            <p class="pin-mini-desc">En <strong>Contabilidad → Centro Fiscal</strong>, activar el envío real a Hacienda requiere PIN para evitar transmitir pruebas por error.</p>
          </div>
        </div>
      </div>

      <table class="roles-table">
        <thead>
          <tr>
            <th style="width:28%;">Según tu Puesto de Trabajo</th>
            <th style="width:17%;">Páginas Clave</th>
            <th>Lo que más usarás todos los días</th>
          </tr>
        </thead>
        <tbody>
          ${roleGuide
            .map(
              (r) => `
          <tr>
            <td><strong>${r.role}</strong></td>
            <td><strong>${r.pages}</strong></td>
            <td>${r.focus}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <div class="page-footer">
      <span>ERP-NEXWAY · Manual Visual de Capacitación</span>
      <span>Introducción · Primer Día</span>
      <span>Página 2 de 27</span>
    </div>
  </section>

  <!-- PÁGINAS 3 A 26: LAS 24 LECCIONES PASO A PASO CON PANTALLA ILUSTRADA -->
  ${lessons
    .map(
      (l) => `
  <section class="page lesson-page">
    <div>
      <div class="lesson-header" style="background: linear-gradient(135deg, ${l.color} 0%, #0f172a 145%);">
        <div class="lh-left">
          <div class="lh-kicker">Módulo ${l.moduleNum} · ${l.moduleName}</div>
          <h2 class="lh-title">${l.tabName}</h2>
          <p class="lh-sub">${l.subtitle}</p>
        </div>
        <div class="lh-badges">
          <span class="lh-badge">👤 Para: ${l.who}</span>
          <span class="lh-badge">🧭 Menú › ${l.route}</span>
        </div>
      </div>

      ${renderVisualScreen(l.screenId, l.color)}

      <div class="steps-heading">
        <span style="background:${l.color}; color:#fff; padding:1.5px 7px; border-radius:5px; font-size:7.5pt;">GUÍA</span>
        Cómo hacerlo paso a paso (sigue los números de la pantalla)
      </div>

      <div class="steps-list">
        ${l.steps
          .map(
            (s) => `
        <div class="step-item">
          <div class="step-num" style="background:${l.color};">${s.n}</div>
          <div class="step-body">
            <strong>${s.title}</strong>
            <span>${s.desc}</span>
          </div>
        </div>`
          )
          .join('')}
      </div>
    </div>

    <div>
      <div class="bottom-strip">
        <div class="auto-box" style="background:${l.softBg};">
          <div class="auto-title">⚡ ¿Qué hace el sistema automáticamente?</div>
          <div class="auto-chain">
            <div class="auto-node">${l.autoFlow[0]}</div>
            <div class="auto-arrow">➜</div>
            <div class="auto-node">${l.autoFlow[1]}</div>
            <div class="auto-arrow">➜</div>
            <div class="auto-node">${l.autoFlow[2]}</div>
          </div>
        </div>
        <div class="pitfall-box">
          <div class="pitfall-title">⚠️ Error típico al empezar (y cómo evitarlo)</div>
          <p>${l.pitfall}</p>
        </div>
      </div>

      <div class="page-footer">
        <span>ERP-NEXWAY · Manual Visual de Capacitación</span>
        <span>Módulo ${l.moduleNum} · ${l.tabName}</span>
        <span>Página ${l.pageNum} de 27</span>
      </div>
    </div>
  </section>`
    )
    .join('\n')}

  <!-- PÁGINA 27: GLOSARIO EN PALABRAS SIMPLES -->
  <section class="page content-pad" style="justify-content:space-between;">
    <div>
      <div class="banner-top" style="background: linear-gradient(135deg, #312e81 0%, #4f46e5 100%); margin-bottom:3.5mm;">
        <div>
          <h2>📖 Glosario Fácil en Palabras Simples</h2>
          <p>Significado rápido de las palabras que verás en caja, bodega, finanzas y contabilidad.</p>
        </div>
        <div style="font-size:8pt; font-weight:800; background:rgba(255,255,255,0.16); padding:2mm 3.5mm; border-radius:8px;">
          Consulta Rápida
        </div>
      </div>

      <div class="glossary-grid">
        ${glossary
          .map(
            (g) => `
        <div class="gloss-card">
          <strong>${g.term}</strong>
          <span>${g.def}</span>
        </div>`
          )
          .join('')}
      </div>
    </div>

    <div>
      <div class="nexbot-cta">
        <div>
          <div class="nexbot-cta-title">🤖 ¿Te quedaste con una duda mientras atiendes a un cliente o cierras tu turno?</div>
          <p class="nexbot-cta-desc">Haz clic en el botón morado <strong>NexBot</strong> (esquina inferior derecha en cualquier pantalla) y pregúntale con tus propias palabras: está entrenado con todo este manual.</p>
        </div>
        <div style="background:#ffffff; color:#4f46e5; font-weight:900; font-size:9pt; padding:2.5mm 4mm; border-radius:7px; white-space:nowrap;">
          ERP-NEXWAY ✓
        </div>
      </div>

      <div class="page-footer">
        <span>ERP-NEXWAY · Manual Visual de Capacitación</span>
        <span>Glosario Rápido para Nuevos Usuarios</span>
        <span>Página 27 de 27</span>
      </div>
    </div>
  </section>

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

if (!keepHtml) {
  try {
    fs.unlinkSync(tmpHtmlPath);
  } catch {
    // ignore cleanup error
  }
}

const stat = fs.statSync(outPdfPath);
console.log(`Manual Visual PDF generado: ${outPdfPath} (${(stat.size / 1024).toFixed(1)} KB)`);
