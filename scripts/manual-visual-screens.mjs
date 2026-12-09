// Ilustraciones vectoriales HTML/CSS fieles a las pantallas reales de ERP-NEXWAY
// Cada pantalla incluye barra lateral, sucursal activa, pestañas y pines numerados ①②③④⑤

export const SCREEN_STYLES = `
  .erp-window {
    width: 100%;
    height: 85mm;
    background: #0b1120;
    border: 1.5px solid #1e293b;
    border-radius: 10px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    color: #e2e8f0;
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.22);
    margin-bottom: 3.5mm;
  }
  .erp-chrome {
    height: 6.5mm;
    background: #060a14;
    border-bottom: 1px solid #1e293b;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 3.5mm;
    font-size: 6.8pt;
    color: #94a3b8;
    flex-shrink: 0;
  }
  .chrome-left {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .chrome-dots {
    display: flex;
    gap: 3px;
  }
  .chrome-dots span {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    display: inline-block;
  }
  .chrome-route {
    background: #111827;
    border: 1px solid #1f2937;
    padding: 1px 7px;
    border-radius: 4px;
    color: #cbd5e1;
    font-weight: 600;
    font-size: 6.5pt;
  }
  .chrome-right {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .chrome-badge {
    background: #1e293b;
    color: #e2e8f0;
    padding: 1px 6px;
    border-radius: 99px;
    font-size: 6.2pt;
    font-weight: 700;
  }
  .erp-body {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .erp-side {
    width: 34mm;
    background: #080d1a;
    border-right: 1px solid #1e293b;
    padding: 2.2mm 2mm;
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
  }
  .side-brand {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 7.5pt;
    font-weight: 800;
    color: #ffffff;
    margin-bottom: 1.8mm;
  }
  .side-logo-dot {
    width: 11px;
    height: 11px;
    border-radius: 4px;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 6.5pt;
    color: white;
    font-weight: 900;
  }
  .side-branch {
    background: #111827;
    border: 1px solid #1e293b;
    border-radius: 5px;
    padding: 1.2mm 1.8mm;
    margin-bottom: 1.8mm;
  }
  .side-branch-lbl {
    font-size: 5pt;
    color: #64748b;
    font-weight: 700;
    letter-spacing: 0.4px;
  }
  .side-branch-val {
    font-size: 6.5pt;
    color: #f8fafc;
    font-weight: 700;
  }
  .side-nav {
    display: flex;
    flex-direction: column;
    gap: 0.9mm;
  }
  .side-item {
    font-size: 6.1pt;
    color: #94a3b8;
    padding: 1mm 1.5mm;
    border-radius: 4px;
    display: flex;
    align-items: center;
    gap: 4px;
    font-weight: 600;
    white-space: nowrap;
  }
  .side-item.active {
    color: #ffffff;
    font-weight: 800;
    background: rgba(79, 70, 229, 0.25);
    border: 1px solid rgba(99, 102, 241, 0.55);
  }
  .erp-main {
    flex: 1;
    padding: 2.3mm 2.8mm;
    display: flex;
    flex-direction: column;
    gap: 1.8mm;
    min-width: 0;
    background: #0b1120;
    position: relative;
  }
  .erp-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    border-bottom: 1px solid #1e293b;
    padding-bottom: 1.5mm;
    flex-shrink: 0;
  }
  .e-tab {
    font-size: 6pt;
    font-weight: 700;
    padding: 1.5px 6px;
    border-radius: 99px;
    background: #111827;
    color: #94a3b8;
    border: 1px solid #1e293b;
    white-space: nowrap;
  }
  .e-tab.active {
    color: #ffffff;
    border-color: transparent;
  }
  .pin {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: #ef4444;
    color: #ffffff;
    font-size: 7.5pt;
    font-weight: 900;
    border: 1.5px solid #ffffff;
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.55);
    flex-shrink: 0;
    line-height: 1;
    vertical-align: middle;
  }
  .pin.amber { background: #f59e0b; color: #0f172a; }
  .pin.cyan { background: #06b6d4; color: #0f172a; }
  .pin.emerald { background: #10b981; color: #052e16; }
  .pin.abs {
    position: absolute;
    top: -6px;
    right: -5px;
    z-index: 4;
  }
  .ui-row {
    display: flex;
    gap: 2mm;
    align-items: stretch;
  }
  .ui-col {
    display: flex;
    flex-direction: column;
    gap: 1.6mm;
  }
  .ui-card {
    background: #111827;
    border: 1px solid #1e293b;
    border-radius: 6px;
    padding: 1.8mm 2.2mm;
    position: relative;
  }
  .ui-card.highlight {
    border-color: #38bdf8;
    background: #0f1d32;
  }
  .ui-card.soft-green {
    border-color: rgba(16, 185, 129, 0.45);
    background: rgba(6, 78, 59, 0.25);
  }
  .ui-card.soft-amber {
    border-color: rgba(245, 158, 11, 0.45);
    background: rgba(120, 53, 15, 0.22);
  }
  .ui-label {
    font-size: 5.7pt;
    color: #94a3b8;
    font-weight: 700;
    text-transform: uppercase;
    margin-bottom: 1mm;
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .ui-input {
    background: #060a14;
    border: 1px solid #334155;
    border-radius: 4px;
    padding: 1.1mm 2mm;
    font-size: 6.4pt;
    color: #f8fafc;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
  }
  .ui-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 1.2mm 2.4mm;
    border-radius: 5px;
    font-size: 6.3pt;
    font-weight: 800;
    color: #ffffff;
    background: #4f46e5;
    white-space: nowrap;
  }
  .ui-btn.green { background: #059669; }
  .ui-btn.amber { background: #d97706; }
  .ui-btn.blue { background: #0284c7; }
  .ui-btn.rose { background: #e11d48; }
  .ui-btn.slate { background: #1e293b; border: 1px solid #334155; color: #cbd5e1; }
  .ui-pill {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 5px;
    border-radius: 99px;
    font-size: 5.8pt;
    font-weight: 700;
    background: #1e293b;
    color: #cbd5e1;
  }
  .ui-pill.green { background: rgba(16, 185, 129, 0.2); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.4); }
  .ui-pill.amber { background: rgba(245, 158, 11, 0.2); color: #fcd34d; border: 1px solid rgba(245, 158, 11, 0.4); }
  .ui-pill.red { background: rgba(239, 68, 68, 0.2); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.4); }
  .ui-pill.blue { background: rgba(56, 189, 248, 0.2); color: #7dd3fc; border: 1px solid rgba(56, 189, 248, 0.4); }
  .ui-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 6pt;
  }
  .ui-table th {
    text-align: left;
    color: #94a3b8;
    font-weight: 700;
    border-bottom: 1px solid #1e293b;
    padding: 0.9mm 1mm;
    font-size: 5.6pt;
    text-transform: uppercase;
  }
  .ui-table td {
    padding: 1mm 1mm;
    border-bottom: 1px solid #172033;
    color: #e2e8f0;
    vertical-align: middle;
  }
  .ui-kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 1.8mm;
  }
  .ui-kpi {
    background: #111827;
    border: 1px solid #1e293b;
    border-radius: 6px;
    padding: 1.5mm 2mm;
  }
  .ui-kpi-t { font-size: 5.4pt; color: #94a3b8; font-weight: 700; }
  .ui-kpi-v { font-size: 8.5pt; color: #ffffff; font-weight: 900; margin-top: 0.5mm; }
  .ui-bar-track {
    height: 5px;
    background: #1e293b;
    border-radius: 99px;
    overflow: hidden;
    margin-top: 1mm;
  }
  .ui-bar-fill {
    height: 100%;
    border-radius: 99px;
    background: linear-gradient(90deg, #10b981, #f59e0b);
  }
`;

const SIDE_MODULES = [
  { id: 'home', label: '🏠 Inicio' },
  { id: 'billing', label: '🛒 Facturación' },
  { id: 'logistica', label: '📦 Logística' },
  { id: 'compras', label: '🚚 Abastecimiento' },
  { id: 'finanzas', label: '💰 Finanzas' },
  { id: 'crm', label: '✨ CRM Comercial' },
  { id: 'accounting', label: '📊 Contabilidad' },
  { id: 'directorio', label: '👥 Directorio' },
  { id: 'management', label: '👑 Gerencia' },
  { id: 'institutional', label: '🏢 Institucional' }
];

function wrapWindow({ activeModule, route, dateText = '09 Dic 2026', accent, tabs = [], activeTabIndex = 0, bodyHtml }) {
  return `
  <div class="erp-window">
    <div class="erp-chrome">
      <div class="chrome-left">
        <div class="chrome-dots">
          <span style="background:#ef4444;"></span>
          <span style="background:#f59e0b;"></span>
          <span style="background:#10b981;"></span>
        </div>
        <span class="chrome-route">ERP-NEXWAY › ${route}</span>
      </div>
      <div class="chrome-right">
        <span class="chrome-badge">📅 ${dateText}</span>
        <span class="chrome-badge" style="background:${accent}; color:#fff;">🏢 Sucursal: Principal</span>
      </div>
    </div>
    <div class="erp-body">
      <aside class="erp-side">
        <div class="side-brand">
          <span class="side-logo-dot">N</span>
          <span>NexWay ERP</span>
        </div>
        <div class="side-branch">
          <div class="side-branch-lbl">SUCURSAL ACTIVA</div>
          <div class="side-branch-val">Principal ▾</div>
        </div>
        <div class="side-nav">
          ${SIDE_MODULES.map(
            (m) => `<div class="side-item ${m.id === activeModule ? 'active' : ''}" style="${m.id === activeModule ? `border-color:${accent}; background:${accent}33;` : ''}">${m.label}</div>`
          ).join('')}
        </div>
      </aside>
      <main class="erp-main">
        ${
          tabs.length
            ? `<div class="erp-tabs">${tabs
                .map(
                  (t, i) =>
                    `<span class="e-tab ${i === activeTabIndex ? 'active' : ''}" style="${i === activeTabIndex ? `background:${accent};` : ''}">${t}</span>`
                )
                .join('')}</div>`
            : ''
        }
        ${bodyHtml}
      </main>
    </div>
  </div>`;
}

export function renderVisualScreen(screenId, accent = '#4f46e5') {
  switch (screenId) {
    case 'home':
      return wrapWindow({
        activeModule: 'home',
        route: 'Inicio y Centro Operativo',
        accent,
        tabs: [],
        bodyHtml: `
          <div class="ui-row" style="justify-content:space-between; align-items:center;">
            <div>
              <div style="font-size:8.5pt; font-weight:800; color:#fff;">¡Bienvenido de vuelta!</div>
              <div style="font-size:5.8pt; color:#94a3b8;">Centro diario de operaciones ERP-NEXWAY</div>
            </div>
            <div style="display:flex; gap:4px; align-items:center; position:relative;">
              <span class="pin">4</span>
              <span class="ui-btn green">📅 BMS Agenda (3)</span>
              <span class="ui-btn blue">🤖 NexBot</span>
            </div>
          </div>
          <div class="ui-card" style="padding:1.4mm 2mm;">
            <div class="ui-row" style="align-items:center;">
              <span class="pin">1</span>
              <div class="ui-input" style="flex:1;">
                <span>🔍 Búsqueda rápida de producto (Nombre, Código o Barra): SELLADOR ACRILICO</span>
                <span class="ui-pill blue">En bodega: 24 Gal</span>
              </div>
              <span class="ui-btn" style="background:${accent};">Enviar a Caja</span>
            </div>
          </div>
          <div class="ui-card" style="padding:1.4mm 2mm;">
            <div class="ui-row" style="justify-content:space-between; align-items:center;">
              <div style="display:flex; align-items:center; gap:5px; font-size:6.4pt; font-weight:800;">
                <span class="pin">2</span>
                <span>ASISTENTE OPERATIVO</span>
                <span class="ui-pill amber">5 avisos hoy</span>
              </div>
              <div style="display:flex; gap:4px;">
                <span class="ui-pill">Por Pedir: 3</span>
                <span class="ui-pill blue">Traslados: 2</span>
                <span class="ui-pill">Estancados: 4</span>
                <span class="ui-pill red">Créditos por vencer: 2</span>
              </div>
            </div>
          </div>
          <div class="ui-card" style="flex:1; padding:1.6mm 2mm;">
            <div class="ui-label"><span class="pin">3</span> Módulos Principales (clic para entrar)</div>
            <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:1.5mm;">
              <div class="ui-card highlight" style="padding:1.3mm;"><strong style="font-size:6.4pt; color:#7dd3fc;">🛒 Facturación</strong><div style="font-size:5.5pt; color:#94a3b8;">Vender y emitir DTE</div></div>
              <div class="ui-card" style="padding:1.3mm;"><strong style="font-size:6.4pt; color:#fda4af;">📦 Inventario</strong><div style="font-size:5.5pt; color:#94a3b8;">Existencias y fracciones</div></div>
              <div class="ui-card" style="padding:1.3mm;"><strong style="font-size:6.4pt; color:#6ee7b7;">🚚 Compras</strong><div style="font-size:5.5pt; color:#94a3b8;">Pedidos y DTE Gmail</div></div>
              <div class="ui-card" style="padding:1.3mm;"><strong style="font-size:6.4pt; color:#fcd34d;">💰 Finanzas</strong><div style="font-size:5.5pt; color:#94a3b8;">Cobros, pagos y planilla</div></div>
              <div class="ui-card" style="padding:1.3mm;"><strong style="font-size:6.4pt; color:#fdba74;">✨ CRM Comercial</strong><div style="font-size:5.5pt; color:#94a3b8;">Rutas y clientes</div></div>
              <div class="ui-card" style="padding:1.3mm;"><strong style="font-size:6.4pt; color:#93c5fd;">📊 Contabilidad</strong><div style="font-size:5.5pt; color:#94a3b8;">Libros e IVA</div></div>
            </div>
          </div>`
      });

    case 'billing_pos':
      return wrapWindow({
        activeModule: 'billing',
        route: 'Facturación › Venta (Caja POS)',
        accent,
        tabs: ['Venta', 'Historial', 'Ajustes y Devoluciones', 'Arqueo / Cierre', 'Créditos / Abonos', 'Cotización'],
        activeTabIndex: 0,
        bodyHtml: `
          <div class="ui-row" style="flex:1;">
            <div class="ui-col" style="flex:1.45;">
              <div class="ui-card">
                <div class="ui-label"><span class="pin">1</span> Cliente y Tipo de Documento</div>
                <div class="ui-row">
                  <div class="ui-input" style="flex:1.5;">👤 CLIENTE CONSUMIDOR FINAL <span style="color:#64748b;">▾</span></div>
                  <div class="ui-input" style="flex:1;">📄 Factura (CF) / CCF ▾</div>
                </div>
              </div>
              <div class="ui-card">
                <div class="ui-label"><span class="pin">2</span> Buscar Producto, Combo o Fracción</div>
                <div class="ui-row">
                  <div class="ui-input" style="flex:1;">🔍 Escribe código o nombre: PINTURA LATEX BLANCA</div>
                  <span class="ui-pill blue">1/4 Galón</span>
                  <span class="ui-pill green">En stock: 18</span>
                </div>
              </div>
              <div class="ui-card" style="flex:1;">
                <div class="ui-label"><span class="pin">3</span> Productos en esta Venta</div>
                <table class="ui-table">
                  <thead><tr><th>Producto / Medida</th><th>Cant.</th><th>Precio</th><th>Subtotal</th></tr></thead>
                  <tbody>
                    <tr><td>PINTURA LATEX BLANCA (1/4 Gal)</td><td>2</td><td>$8.50</td><td><strong>$17.00</strong></td></tr>
                    <tr><td>BROCHA CERDA FINA 2" (Unidad)</td><td>1</td><td>$3.00</td><td><strong>$3.00</strong></td></tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div class="ui-card highlight" style="width:48mm; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">4</span> Ventana de Cobro</div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:3px; margin-bottom:2mm;">
                  <span class="ui-pill">💵 Efectivo</span>
                  <span class="ui-pill blue">💳 Tarjeta</span>
                  <span class="ui-pill">🏦 Transfer.</span>
                  <span class="ui-pill">🕒 Crédito</span>
                </div>
                <div class="ui-input" style="margin-bottom:1.5mm;"><span>Banco:</span><strong>BAC / Agrícola</strong></div>
                <div class="ui-input"><span>Últimos 4 dígitos:</span><strong>4829</strong></div>
              </div>
              <div>
                <div style="display:flex; justify-content:space-between; font-size:8pt; font-weight:900; color:#fff; margin-bottom:1.5mm;">
                  <span>TOTAL:</span><span style="color:#38bdf8;">$20.00</span>
                </div>
                <div class="ui-btn green" style="width:100%; justify-content:center;">
                  <span class="pin amber">5</span> Cobrar e Imprimir DTE
                </div>
              </div>
            </div>
          </div>`
      });

    case 'billing_quote':
      return wrapWindow({
        activeModule: 'billing',
        route: 'Facturación › Cotización / Pre-Factura',
        accent,
        tabs: ['Venta', 'Historial', 'Ajustes y Devoluciones', 'Arqueo / Cierre', 'Créditos / Abonos', 'Cotización'],
        activeTabIndex: 5,
        bodyHtml: `
          <div class="ui-card">
            <div class="ui-row" style="align-items:center;">
              <div style="flex:1.2;">
                <div class="ui-label"><span class="pin">1</span> Buscador Escrito de Cliente</div>
                <div class="ui-input">🔍 FERRETERIA NORTE → <span class="ui-pill green">Coincidencia lista</span></div>
              </div>
              <div style="flex:1;">
                <div class="ui-label"><span class="pin">2</span> Agregar Productos / Fracciones</div>
                <div class="ui-input">🔍 BARNIZ MARINO (1/8 Gal) <span class="ui-btn blue" style="padding:1px 5px;">+ Agregar</span></div>
              </div>
            </div>
          </div>
          <div class="ui-card" style="flex:1;">
            <div class="ui-label"><span class="pin">3</span> Resumen de Cotización Activa · Vigencia 15 días</div>
            <table class="ui-table">
              <thead><tr><th>Código</th><th>Descripción / Fracción</th><th>Cant.</th><th>Unitario</th><th>Total</th></tr></thead>
              <tbody>
                <tr><td>BM-018</td><td>BARNIZ MARINO BRILLANTE (1/8 Gal)</td><td>4</td><td>$6.25</td><td><strong>$25.00</strong></td></tr>
                <tr><td>LIJ-120</td><td>LIJA DE AGUA GRANO 120</td><td>10</td><td>$0.65</td><td><strong>$6.50</strong></td></tr>
              </tbody>
            </table>
          </div>
          <div class="ui-row" style="justify-content:space-between; align-items:center;">
            <div style="font-size:7pt; color:#94a3b8;">Total cotizado: <strong style="color:#fff; font-size:9pt;">$31.50</strong></div>
            <div style="display:flex; gap:5px; align-items:center;">
              <span class="pin">4</span>
              <span class="ui-btn slate">🖨️ Imprimir Cotización PDF</span>
              <span class="ui-btn green">➡️ Pasar a Caja para Cobrar</span>
            </div>
          </div>`
      });

    case 'billing_history':
      return wrapWindow({
        activeModule: 'billing',
        route: 'Facturación › Historial y Ajustes / Devoluciones',
        accent,
        tabs: ['Venta', 'Historial', 'Ajustes y Devoluciones', 'Arqueo / Cierre', 'Créditos / Abonos', 'Cotización'],
        activeTabIndex: 1,
        bodyHtml: `
          <div class="ui-card">
            <div class="ui-row" style="align-items:center;">
              <span class="pin">1</span>
              <div class="ui-input" style="flex:1;">🔍 Buscar por cliente, número DTE o fecha: 01/12 al 09/12</div>
              <span class="ui-pill green">Estado: Emitidas (18)</span>
            </div>
          </div>
          <div class="ui-card" style="flex:1;">
            <div class="ui-label"><span class="pin">2</span> Ventas Registradas (muestra el nombre real del producto en el PDF)</div>
            <table class="ui-table">
              <thead><tr><th>N° Doc</th><th>Cliente</th><th>Detalle Principal</th><th>Total</th><th>Acciones Rápidas</th></tr></thead>
              <tbody>
                <tr>
                  <td><strong>FAC-0421</strong></td>
                  <td>Cliente Consumidor Final</td>
                  <td>Pintura Látex Blanca + Brocha 2"</td>
                  <td><strong>$20.00</strong></td>
                  <td><span class="pin">3</span> <span class="ui-pill blue">📄 PDF</span> <span class="ui-pill green">✉️ Reenviar</span></td>
                </tr>
                <tr>
                  <td><strong>CCF-0118</strong></td>
                  <td>Constructora Valle S.A.</td>
                  <td>Impermeabilizante Elast. 5 Gal</td>
                  <td><strong>$145.00</strong></td>
                  <td><span class="ui-pill blue">📄 PDF</span> <span class="ui-pill amber">↩️ Nota Crédito</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="ui-card soft-amber" style="padding:1.5mm 2.2mm;">
            <div class="ui-row" style="justify-content:space-between; align-items:center;">
              <div style="font-size:6.1pt;"><span class="pin">4</span> <strong>Pestaña Ajustes y Devoluciones:</strong> Selecciona la factura original, indica motivo y emite Nota de Crédito o Débito.</div>
              <span class="ui-btn amber">Emitir Nota Crédito</span>
            </div>
          </div>`
      });

    case 'billing_arqueo':
      return wrapWindow({
        activeModule: 'billing',
        route: 'Facturación › Arqueo / Cierre e Historial de Cortes',
        accent,
        tabs: ['Venta', 'Historial', 'Ajustes y Devoluciones', 'Arqueo / Cierre', 'Créditos / Abonos', 'Cotización'],
        activeTabIndex: 3,
        bodyHtml: `
          <div class="ui-row" style="flex:1;">
            <div class="ui-col" style="flex:1;">
              <div class="ui-card" style="flex:1;">
                <div class="ui-label"><span class="pin">1</span> Resumen de Ventas de Hoy</div>
                <table class="ui-table">
                  <tbody>
                    <tr><td>💵 Efectivo vendido</td><td style="text-align:right;"><strong>$420.00</strong></td></tr>
                    <tr><td>💳 Cobrado con Tarjeta</td><td style="text-align:right;"><strong>$315.50</strong></td></tr>
                    <tr><td>🏦 Transferencias</td><td style="text-align:right;"><strong>$180.00</strong></td></tr>
                    <tr><td>🕒 Ventas al Crédito</td><td style="text-align:right;"><strong>$250.00</strong></td></tr>
                  </tbody>
                </table>
              </div>
              <div class="ui-card soft-green" style="padding:1.4mm 2mm;">
                <div style="font-size:6pt;"><span class="pin">4</span> <strong>Pestaña Historial de Cortes:</strong> Consulta los cierres de días anteriores aparte sin enredar tu turno de hoy.</div>
              </div>
            </div>
            <div class="ui-col" style="flex:1;">
              <div class="ui-card highlight" style="flex:1; display:flex; flex-direction:column; justify-content:space-between;">
                <div>
                  <div class="ui-label"><span class="pin">2</span> Conteo Físico de Billetes y Monedas</div>
                  <div class="ui-input" style="margin-bottom:1.2mm;"><span>Efectivo contado en gaveta:</span><strong>$420.00</strong></div>
                  <div class="ui-input" style="margin-bottom:1.5mm;"><span>Diferencia detectada:</span><strong style="color:#34d399;">$0.00 · ¡Cuadra exacto!</strong></div>
                </div>
                <div>
                  <div class="ui-btn green" style="width:100%; justify-content:center;">
                    <span class="pin amber">3</span> Cerrar Jornada y Avanzar Fecha
                  </div>
                  <div style="font-size:5.5pt; color:#94a3b8; margin-top:1mm; text-align:center;">Al cerrar, la caja queda lista con la fecha del siguiente día hábil.</div>
                </div>
              </div>
            </div>
          </div>`
      });

    case 'billing_credits':
      return wrapWindow({
        activeModule: 'billing',
        route: 'Facturación › Créditos y Abonos de Clientes',
        accent,
        tabs: ['Venta', 'Historial', 'Ajustes y Devoluciones', 'Arqueo / Cierre', 'Créditos / Abonos', 'Cotización'],
        activeTabIndex: 4,
        bodyHtml: `
          <div class="ui-card">
            <div class="ui-row" style="align-items:center;">
              <span class="pin">1</span>
              <div class="ui-input" style="flex:1;">🔍 Escribir nombre del cliente: TALLER EL PROGRESO</div>
              <span class="ui-pill blue">2 facturas con saldo</span>
            </div>
          </div>
          <div class="ui-card highlight">
            <div class="ui-row" style="justify-content:space-between; align-items:center;">
              <div>
                <div class="ui-label"><span class="pin">2</span> Uso de Crédito Autorizado</div>
                <strong style="font-size:7.5pt; color:#fff;">Usado: $650.00 de $1,000.00 límite (65%)</strong>
              </div>
              <span class="ui-pill green">Disponible: $350.00</span>
            </div>
            <div class="ui-bar-track"><div class="ui-bar-fill" style="width:65%;"></div></div>
          </div>
          <div class="ui-card" style="flex:1;">
            <table class="ui-table">
              <thead><tr><th>Factura</th><th>Vencimiento</th><th>Saldo Pendiente</th><th>Acciones</th></tr></thead>
              <tbody>
                <tr><td>CCF-0092</td><td><span class="ui-pill amber">Vence en 3 días</span></td><td><strong>$400.00</strong></td><td><span class="pin">3</span> <span class="ui-btn green">💵 Registrar Abono</span></td></tr>
                <tr><td>CCF-0105</td><td><span class="ui-pill green">Al día</span></td><td><strong>$250.00</strong></td><td><span class="pin">4</span> <span class="ui-btn blue">📤 Enviar Estado de Cuenta</span></td></tr>
              </tbody>
            </table>
          </div>`
      });

    case 'log_inventory':
      return wrapWindow({
        activeModule: 'logistica',
        route: 'Logística › Inventario, Bodegas y Precios',
        accent,
        tabs: ['Inventario', 'Bodegas', 'Fraccionamiento', 'Producción / Combos', 'Traslados', 'Kardex'],
        activeTabIndex: 0,
        bodyHtml: `
          <div class="ui-card">
            <div class="ui-row" style="align-items:center;">
              <span class="pin">1</span>
              <div class="ui-input" style="flex:1;">🔍 Buscar producto o escanear: ESMALTE INDUSTRIAL</div>
              <span class="ui-pill blue">Vista: Todas las bodegas ▾</span>
            </div>
          </div>
          <div class="ui-row" style="flex:1;">
            <div class="ui-card" style="flex:1.25;">
              <div class="ui-label"><span class="pin">2</span> Existencias Actuales</div>
              <table class="ui-table">
                <thead><tr><th>Producto</th><th>Stock</th><th>Mínimo</th><th>Precio</th></tr></thead>
                <tbody>
                  <tr><td>ESMALTE ROJO (Gal)</td><td><strong>14</strong></td><td>5</td><td>$28.00</td></tr>
                  <tr><td>ENVASE PLÁSTICO 1/4</td><td><strong>96</strong></td><td>20</td><td>$1.00</td></tr>
                </tbody>
              </table>
            </div>
            <div class="ui-card highlight" style="width:52mm;">
              <div class="ui-label"><span class="pin">3</span> Editor de Precios y Medidas</div>
              <div class="ui-input" style="margin-bottom:1.2mm;"><span>Medida base:</span><strong>1/4, 1/8, 1/16, 1/32 ▾</strong></div>
              <div class="ui-input" style="margin-bottom:1.2mm;"><span>Precio Venta ($):</span><strong>$1.00</strong></div>
              <div class="ui-card soft-green" style="padding:1.2mm;">
                <span class="pin">4</span> <strong style="font-size:5.8pt; color:#6ee7b7;">☑️ Producto vinculable como Envase / Insumo</strong>
              </div>
            </div>
          </div>`
      });

    case 'log_fractions':
      return wrapWindow({
        activeModule: 'logistica',
        route: 'Logística › Fraccionamiento (En 2 Pasos)',
        accent,
        tabs: ['Inventario', 'Bodegas', 'Fraccionamiento', 'Producción / Combos', 'Traslados', 'Kardex'],
        activeTabIndex: 2,
        bodyHtml: `
          <div class="ui-card">
            <div class="ui-label"><span class="pin">1</span> Paso 1: Elige el Producto Grande que vas a Fraccionar</div>
            <div class="ui-input">🛢️ PINTURA ACRÍLICA BLANCA (Galón Completo — Costo $24.00 · Stock: 12 Gal)</div>
          </div>
          <div class="ui-card highlight" style="flex:1;">
            <div class="ui-label"><span class="pin">2</span> Paso 2: Activa Medidas y Vincula Envases / Extras</div>
            <table class="ui-table">
              <thead><tr><th>Fracción</th><th>Envase Vinculado</th><th>Extra (Tapa/Etiq.)</th><th>Precio Venta (PVP)</th></tr></thead>
              <tbody>
                <tr><td><strong>1/4 Galón</strong></td><td>ENVASE 1/4 ($1.00)</td><td>TAPA + ETIQ.</td><td><span class="pin">3</span> <strong>$7.50</strong></td></tr>
                <tr><td><strong>1/8 Galón</strong></td><td>ENVASE 1/8 ($0.75)</td><td>TAPA + ETIQ.</td><td><strong>$4.25</strong></td></tr>
                <tr><td><strong>1/32 Galón</strong></td><td>ENVASE 1/32 ($0.40)</td><td>TAPA + ETIQ.</td><td><strong>$1.50</strong></td></tr>
              </tbody>
            </table>
          </div>
          <div class="ui-row" style="justify-content:space-between; align-items:center;">
            <span class="ui-pill green">✅ Regla exacta: 1 fracción vendida descuenta exactamente 1 envase</span>
            <span class="ui-btn green"><span class="pin amber">4</span> Guardar y Mostrar en Caja</span>
          </div>`
      });

    case 'log_production':
      return wrapWindow({
        activeModule: 'logistica',
        route: 'Logística › Producción Interna y Combos',
        accent,
        tabs: ['Inventario', 'Bodegas', 'Fraccionamiento', 'Producción / Combos', 'Traslados', 'Kardex'],
        activeTabIndex: 3,
        bodyHtml: `
          <div class="ui-row" style="flex:1;">
            <div class="ui-card" style="flex:1; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">1</span> Producción / Consumo Interno</div>
                <div class="ui-pill amber" style="margin-bottom:1.5mm;">🏷️ Uso Interno (No sale para pedir a proveedores)</div>
                <div class="ui-label" style="margin-top:1mm;"><span class="pin">2</span> Ingredientes que se Descuentan</div>
                <div class="ui-input" style="margin-bottom:1mm;">• Base Blanca (2 Gal)</div>
                <div class="ui-input">• Tinte Azul Industrial (200 ml)</div>
              </div>
              <span class="ui-btn blue">Registrar Lote Producido</span>
            </div>
            <div class="ui-card highlight" style="flex:1; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">3</span> Armar Combo para Vender</div>
                <div style="font-size:6pt; color:#cbd5e1; margin-bottom:1.2mm;">Puedes mezclar productos completos y fracciones ya creadas:</div>
                <div class="ui-input" style="margin-bottom:1mm;">+ 1x Sellador (1/4 Galón Fraccionado)</div>
                <div class="ui-input">+ 1x Rodillo Felpa 9"</div>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>Combo: $11.50</strong>
                <span class="ui-btn green"><span class="pin amber">4</span> Guardar Combo</span>
              </div>
            </div>
          </div>`
      });

    case 'log_transfers':
      return wrapWindow({
        activeModule: 'logistica',
        route: 'Logística › Traslados, Reabastecimiento y Kardex',
        accent,
        tabs: ['Inventario', 'Bodegas', 'Fraccionamiento', 'Producción / Combos', 'Traslados', 'Kardex'],
        activeTabIndex: 4,
        bodyHtml: `
          <div class="ui-card">
            <div class="ui-row" style="justify-content:space-between; align-items:center;">
              <div style="font-size:6.2pt;"><span class="pin">1</span> <strong>Reabastecer Inteligente:</strong> Detectó 4 productos bajos en Sucursal Norte y envía pedido al Asistente.</div>
              <span class="ui-btn amber">⚡ Sugerir Reabastecimiento</span>
            </div>
          </div>
          <div class="ui-card highlight" style="flex:1;">
            <div class="ui-label"><span class="pin">2</span> Despacho y Chequeo de Mercadería (se guarda solo si sales)</div>
            <table class="ui-table">
              <thead><tr><th>Traslado TR-084</th><th>Origen → Destino</th><th>Cant.</th><th>Chequeo</th></tr></thead>
              <tbody>
                <tr><td>THINNER ACRÍLICO (Gal)</td><td>Bodega Central → Tienda Norte</td><td>12</td><td><span class="ui-pill green">☑️ Listo</span></td></tr>
                <tr><td>RODILLO 9" ECONÓMICO</td><td>Bodega Central → Tienda Norte</td><td>24</td><td><span class="ui-pill green">☑️ Listo</span></td></tr>
              </tbody>
            </table>
          </div>
          <div class="ui-row" style="justify-content:space-between; align-items:center;">
            <div style="font-size:6pt;"><span class="pin">4</span> <strong>Pestaña Kardex:</strong> Muestra cada entrada y salida histórica por producto.</div>
            <span class="ui-btn blue"><span class="pin">3</span> Imprimir Guía / Nota de Remisión</span>
          </div>`
      });

    case 'compras_orders':
      return wrapWindow({
        activeModule: 'compras',
        route: 'Abastecimiento › Órdenes y Registro de Compra',
        accent,
        tabs: ['Registro de Compra', 'Órdenes de Compra', 'Bandeja Gmail DTE', 'Otros DTE (FSE / Ret.)'],
        activeTabIndex: 1,
        bodyHtml: `
          <div class="ui-card">
            <div class="ui-label"><span class="pin">1</span> Paso 1: Elige Proveedor y Bodega que Recibe</div>
            <div class="ui-row">
              <div class="ui-input" style="flex:1.5;">🏭 QUÍMICOS DEL SUR S.A. DE C.V.</div>
              <div class="ui-input" style="flex:1;">🏢 Bodega Central ▾</div>
            </div>
          </div>
          <div class="ui-card highlight" style="flex:1;">
            <div class="ui-label"><span class="pin">2</span> Paso 2: Coloca el Código, Cantidad y Costo Unitario</div>
            <table class="ui-table">
              <thead><tr><th>Código</th><th>Producto</th><th>Cantidad</th><th>Costo Unit.</th><th>Subtotal</th></tr></thead>
              <tbody>
                <tr><td>SOL-01</td><td>SOLVENTE MINERAL (Galón)</td><td><span class="ui-pill blue">20</span></td><td><span class="ui-pill blue">$6.50</span></td><td><strong>$130.00</strong></td></tr>
                <tr><td>MAS-04</td><td>MASILLA AUTOMOTRIZ (Cuarto)</td><td><span class="ui-pill blue">15</span></td><td><span class="ui-pill blue">$4.00</span></td><td><strong>$60.00</strong></td></tr>
              </tbody>
            </table>
          </div>
          <div class="ui-row" style="justify-content:space-between; align-items:center;">
            <div style="font-size:6pt;"><span class="pin">4</span> Al recibir: elige <strong>Contado o Crédito</strong> en Registro de Compra (suma stock y deuda).</div>
            <div style="display:flex; gap:5px; align-items:center;">
              <span class="pin">3</span>
              <span class="ui-btn slate">📄 Imprimir Orden PDF</span>
              <span class="ui-btn green">✅ Convertir en Compra</span>
            </div>
          </div>`
      });

    case 'compras_gmail':
      return wrapWindow({
        activeModule: 'compras',
        route: 'Abastecimiento › Bandeja Gmail (Facturas Recibidas)',
        accent,
        tabs: ['Registro de Compra', 'Órdenes de Compra', 'Bandeja Gmail DTE', 'Otros DTE (FSE / Ret.)'],
        activeTabIndex: 2,
        bodyHtml: `
          <div class="ui-row" style="justify-content:space-between; align-items:center;">
            <div style="font-size:6.5pt; color:#cbd5e1;">Facturas electrónicas que llegaron directo a tu correo de compras:</div>
            <span class="ui-btn rose"><span class="pin amber">1</span> 🔄 Sincronizar Correo</span>
          </div>
          <div class="ui-card" style="flex:1;">
            <div class="ui-label"><span class="pin">2</span> Lista de Facturas Listas para Ingresar</div>
            <table class="ui-table">
              <thead><tr><th>Fecha</th><th>Proveedor</th><th>N° Documento</th><th>Total</th><th>¿Qué hacer?</th></tr></thead>
              <tbody>
                <tr>
                  <td>09/12</td>
                  <td>DISTRIBUIDORA INDUSTRIAL</td>
                  <td>DTE-03-00419</td>
                  <td><strong>$384.20</strong></td>
                  <td>
                    <span class="pin">3</span> <span class="ui-btn green">📥 Ingresar Compra</span>
                    <span class="pin amber">4</span> <span class="ui-btn slate">🗑️ Quitar</span>
                  </td>
                </tr>
                <tr>
                  <td>08/12</td>
                  <td>PINTURAS CENTROAMÉRICA</td>
                  <td>DTE-03-00982</td>
                  <td><strong>$1,120.00</strong></td>
                  <td><span class="ui-btn green">📥 Ingresar Compra</span> <span class="ui-btn slate">🗑️ Quitar</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="ui-card soft-green" style="padding:1.4mm 2mm;">
            <div style="font-size:6pt;">💡 Al tocar <strong>Ingresar Compra</strong>, se cargan todos los productos y precios sin digitarlos a mano.</div>
          </div>`
      });

    case 'compras_special':
      return wrapWindow({
        activeModule: 'compras',
        route: 'Abastecimiento › Otros DTE (Sujeto Excluido, Retención 1%, Export.)',
        accent,
        tabs: ['Registro de Compra', 'Órdenes de Compra', 'Bandeja Gmail DTE', 'Otros DTE (FSE / Ret.)'],
        activeTabIndex: 3,
        bodyHtml: `
          <div class="ui-card">
            <div class="ui-label"><span class="pin">1</span> Elige el Documento Fiscal Especial</div>
            <div style="display:flex; gap:5px;">
              <span class="ui-btn amber">👤 Sujeto Excluido (FSE)</span>
              <span class="ui-btn slate">🧾 Retención 1% IVA</span>
              <span class="ui-btn slate">✈️ Exportación</span>
            </div>
          </div>
          <div class="ui-row" style="flex:1;">
            <div class="ui-card" style="flex:1.2;">
              <div class="ui-label"><span class="pin">2</span> Datos de la Persona o Servicio Recibido</div>
              <div class="ui-input" style="margin-bottom:1.2mm;"><span>Nombre / DUI:</span><strong>CARLOS MÉNDEZ · 04582190-2</strong></div>
              <div class="ui-input"><span>Concepto:</span><strong>Flete y descarga de mercadería ($100.00)</strong></div>
            </div>
            <div class="ui-card highlight" style="width:52mm; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">3</span> Cálculo Automático</div>
                <div style="font-size:6.3pt; display:flex; justify-content:space-between;"><span>Monto Bruto:</span><strong>$100.00</strong></div>
                <div style="font-size:6.3pt; display:flex; justify-content:space-between; color:#fbbf24;"><span>Retención Renta (10%):</span><strong>-$10.00</strong></div>
                <div style="font-size:7.5pt; display:flex; justify-content:space-between; color:#34d399; margin-top:1mm;"><span>Total a Pagar:</span><strong>$90.00</strong></div>
              </div>
              <span class="ui-btn green" style="width:100%; justify-content:center;"><span class="pin amber">4</span> Emitir e Imprimir PDF</span>
            </div>
          </div>`
      });

    case 'fin_cxc':
      return wrapWindow({
        activeModule: 'finanzas',
        route: 'Finanzas › Cuentas por Cobrar (CXC)',
        accent,
        tabs: ['Cuentas por Cobrar', 'Cuentas por Pagar', 'Quedan', 'Bancos', 'Flujo de Caja', 'Nómina'],
        activeTabIndex: 0,
        bodyHtml: `
          <div class="ui-kpi-grid">
            <div class="ui-kpi"><div class="ui-kpi-t"><span class="pin">1</span> En Bancos</div><div class="ui-kpi-v" style="color:#34d399;">$14,820</div></div>
            <div class="ui-kpi"><div class="ui-kpi-t">Por Cobrar Hoy</div><div class="ui-kpi-v" style="color:#38bdf8;">$3,450</div></div>
            <div class="ui-kpi"><div class="ui-kpi-t">Por Pagar Semana</div><div class="ui-kpi-v" style="color:#fbbf24;">$2,100</div></div>
            <div class="ui-kpi"><div class="ui-kpi-t">Saldo Proyectado</div><div class="ui-kpi-v">$16,170</div></div>
          </div>
          <div class="ui-card" style="padding:1.4mm 2mm;">
            <div class="ui-row" style="align-items:center;">
              <span class="pin">2</span>
              <div class="ui-input" style="flex:1;">🔍 Escribe el cliente para ver sus facturas y abonos: CONSTRUCTORA SOL</div>
            </div>
          </div>
          <div class="ui-card" style="flex:1;">
            <table class="ui-table">
              <thead><tr><th>Sel.</th><th>Factura</th><th>Atraso</th><th>Saldo</th><th>Gestión</th></tr></thead>
              <tbody>
                <tr><td>☑️</td><td>CCF-0081</td><td><span class="ui-pill red">12 días vencida</span></td><td><strong>$450.00</strong></td><td><span class="pin">3</span> <span class="ui-pill green">💬 WhatsApp</span> <span class="ui-pill blue">📅 Promesa</span></td></tr>
                <tr><td>☑️</td><td>CCF-0094</td><td><span class="ui-pill green">Al día</span></td><td><strong>$320.00</strong></td><td><span class="ui-pill">Historial abonos visible aquí</span></td></tr>
              </tbody>
            </table>
          </div>
          <div class="ui-row" style="justify-content:space-between; align-items:center;">
            <span style="font-size:6.5pt;">Seleccionado para cobrar: <strong style="color:#34d399;">$770.00</strong></span>
            <span class="ui-btn green"><span class="pin amber">4</span> Registrar Cobro y Emitir Recibo (REC)</span>
          </div>`
      });

    case 'fin_cxp':
      return wrapWindow({
        activeModule: 'finanzas',
        route: 'Finanzas › Cuentas por Pagar (CXP) y Quedan',
        accent,
        tabs: ['Cuentas por Cobrar', 'Cuentas por Pagar', 'Quedan', 'Bancos', 'Flujo de Caja', 'Nómina'],
        activeTabIndex: 1,
        bodyHtml: `
          <div class="ui-row" style="flex:1;">
            <div class="ui-col" style="flex:1.25;">
              <div class="ui-card" style="flex:1;">
                <div class="ui-label"><span class="pin">1</span> Selecciona Facturas del Proveedor a Pagar</div>
                <table class="ui-table">
                  <thead><tr><th>Sel.</th><th>Proveedor</th><th>Factura</th><th>Vence</th><th>Monto</th></tr></thead>
                  <tbody>
                    <tr><td>☑️</td><td>QUÍMICOS DEL SUR</td><td>FAC-991</td><td>Hoy</td><td><strong>$520.00</strong></td></tr>
                    <tr><td>☑️</td><td>QUÍMICOS DEL SUR</td><td>FAC-998</td><td>En 2d</td><td><strong>$280.00</strong></td></tr>
                  </tbody>
                </table>
              </div>
              <div class="ui-card soft-amber" style="padding:1.4mm 2mm;">
                <div style="font-size:6pt;"><span class="pin">4</span> <strong>Pestaña Quedan:</strong> Elige facturas del proveedor de la lista e imprime el documento Quedan oficial.</div>
              </div>
            </div>
            <div class="ui-card highlight" style="width:52mm; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">2</span> Autorización con PIN</div>
                <div class="ui-input" style="margin-bottom:1.2mm;"><span>Cuenta Bancaria:</span><strong>Agrícola #0041</strong></div>
                <div class="ui-input" style="margin-bottom:1.2mm;"><span>Total a Pagar:</span><strong>$800.00</strong></div>
                <div class="ui-input"><span>PIN Interno:</span><strong>••••</strong></div>
              </div>
              <span class="ui-btn amber" style="width:100%; justify-content:center;">
                <span class="pin">3</span> Autorizar Pago y Generar Egreso (EGR)
              </span>
            </div>
          </div>`
      });

    case 'fin_payroll':
      return wrapWindow({
        activeModule: 'finanzas',
        route: 'Finanzas › Flujo de Caja y Nómina (Boleta de Pago)',
        accent,
        tabs: ['Cuentas por Cobrar', 'Cuentas por Pagar', 'Quedan', 'Bancos', 'Flujo de Caja', 'Nómina'],
        activeTabIndex: 5,
        bodyHtml: `
          <div class="ui-card" style="padding:1.4mm 2mm;">
            <div class="ui-row" style="justify-content:space-between; align-items:center;">
              <div style="font-size:6pt;"><span class="pin">1</span> <strong>Pestaña Flujo de Caja:</strong> Proyección automática de entradas y salidas a 30, 60 y 90 días.</div>
              <span class="ui-pill blue">Planilla Quincena 1 · Dic 2026</span>
            </div>
          </div>
          <div class="ui-row" style="flex:1;">
            <div class="ui-card" style="flex:1.4;">
              <div class="ui-label"><span class="pin">2</span> Cálculo Automático de Planilla (ISSS, AFP, Renta)</div>
              <table class="ui-table">
                <thead><tr><th>Colaborador</th><th>Sueldo</th><th>ISSS/AFP</th><th>Neto</th><th>Recibo</th></tr></thead>
                <tbody>
                  <tr><td>MARÍA LÓPEZ</td><td>$450.00</td><td>-$46.12</td><td><strong>$403.88</strong></td><td><span class="pin">3</span> <span class="ui-btn green">📄 Boleta</span></td></tr>
                  <tr><td>JOSÉ HERNÁNDEZ</td><td>$520.00</td><td>-$53.30</td><td><strong>$466.70</strong></td><td><span class="ui-btn green">📄 Boleta</span></td></tr>
                </tbody>
              </table>
            </div>
            <div class="ui-card highlight" style="width:45mm;">
              <div class="ui-label"><span class="pin">4</span> Vista Previa de Boleta</div>
              <div style="background:#fff; color:#0f172a; border-radius:4px; padding:1.5mm; font-size:5.5pt; line-height:1.35;">
                <strong>BOLETA DE PAGO · ERP-NEXWAY</strong><br>
                Empleado: María López<br>
                Devengado: $450.00 | Desc: -$46.12<br>
                <strong>Neto Recibido: $403.88</strong><br>
                Firma: ___________________
              </div>
            </div>
          </div>`
      });

    case 'crm_pipeline':
      return wrapWindow({
        activeModule: 'crm',
        route: 'CRM Comercial › Embudo Kanban y Stock Estancado',
        accent,
        tabs: ['1. Agenda Diaria', '2. Promociones IA', '3. Embudo Kanban', '4. Stock Estancado', '5. Retención', '6. Mapa Rutas'],
        activeTabIndex: 2,
        bodyHtml: `
          <div class="ui-row" style="flex:1;">
            <div class="ui-col" style="flex:1.35;">
              <div class="ui-label"><span class="pin">1</span> Embudo Visual de Oportunidades</div>
              <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:1.5mm; flex:1;">
                <div class="ui-card" style="padding:1.2mm;"><strong style="font-size:5.8pt; color:#94a3b8;">NUEVO</strong><div class="ui-card" style="margin-top:1mm; padding:1mm; font-size:5.6pt;">Taller Alfa<br><strong>$480</strong></div></div>
                <div class="ui-card highlight" style="padding:1.2mm;"><strong style="font-size:5.8pt; color:#38bdf8;"><span class="pin">2</span> COTIZADO</strong><div class="ui-card" style="margin-top:1mm; padding:1mm; font-size:5.6pt;">Pinturas Sur<br><strong>$1,250</strong></div></div>
                <div class="ui-card soft-green" style="padding:1.2mm;"><strong style="font-size:5.8pt; color:#6ee7b7;">GANADO ✓</strong><div class="ui-card" style="margin-top:1mm; padding:1mm; font-size:5.6pt;">Obra Norte<br><strong>$2,900</strong></div></div>
              </div>
            </div>
            <div class="ui-card soft-amber" style="width:52mm; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">3</span> Pestaña Stock Estancado (+30 días)</div>
                <div style="font-size:5.7pt; color:#cbd5e1; margin-bottom:1mm;">Excluye envases e insumos vinculados:</div>
                <div class="ui-input" style="margin-bottom:1mm;"><span>Impermeab. Gris (42 días)</span><strong>$340</strong></div>
                <div class="ui-input"><span>Brocha 4" (35 días)</span><strong>$128</strong></div>
              </div>
              <span class="ui-btn amber" style="width:100%; justify-content:center;"><span class="pin">4</span> Crear Promo / Oferta</span>
            </div>
          </div>`
      });

    case 'crm_retention':
      return wrapWindow({
        activeModule: 'crm',
        route: 'CRM Comercial › Retención de Clientes y Mapa de Rutas',
        accent,
        tabs: ['1. Agenda Diaria', '2. Promociones IA', '3. Embudo Kanban', '4. Stock Estancado', '5. Retención', '6. Mapa Rutas'],
        activeTabIndex: 4,
        bodyHtml: `
          <div class="ui-card" style="padding:1.4mm 2mm;">
            <div class="ui-row" style="align-items:center;">
              <span class="pin">1</span>
              <span style="font-size:6pt; font-weight:700;">Ver clientes que dejaron de comprar hace:</span>
              <span class="ui-pill blue">30 días</span>
              <span class="ui-pill amber">60 días</span>
              <span class="ui-pill red">90+ días</span>
            </div>
          </div>
          <div class="ui-row" style="flex:1;">
            <div class="ui-card" style="flex:1.25;">
              <div class="ui-label"><span class="pin">2</span> Contactar con 1 Clic</div>
              <table class="ui-table">
                <thead><tr><th>Cliente</th><th>Sin comprar</th><th>Acción Directa</th></tr></thead>
                <tbody>
                  <tr><td>FERRETERÍA SAN JOSÉ</td><td>48 días</td><td><span class="ui-btn green">💬 WhatsApp</span></td></tr>
                  <tr><td>TALLER MODERNO</td><td>65 días</td><td><span class="ui-btn blue">✉️ Enviar Correo</span></td></tr>
                </tbody>
              </table>
            </div>
            <div class="ui-card highlight" style="width:50mm; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">3</span> Pestaña 6: Mapa de Rutas</div>
                <div style="background:#0f1d32; border:1px dashed #38bdf8; border-radius:5px; height:22mm; display:flex; align-items:center; justify-content:center; font-size:6pt; color:#7dd3fc;">
                  📍 Zona Centro · 📍 Zona Norte · 📍 Zona Sur
                </div>
              </div>
              <span class="ui-btn blue" style="width:100%; justify-content:center;"><span class="pin amber">4</span> Abrir Ruta en Maps / Waze</span>
            </div>
          </div>`
      });

    case 'acc_books':
      return wrapWindow({
        activeModule: 'accounting',
        route: 'Contabilidad › Libros Automáticos e IVA + Asistente IA',
        accent,
        tabs: ['1. Libro Diario', '2. Caja Chica', '3. Auditoría', '4. Balance Comprobación', 'Centro Fiscal Hacienda'],
        activeTabIndex: 0,
        bodyHtml: `
          <div class="ui-row" style="flex:1;">
            <div class="ui-col" style="flex:1.35;">
              <div class="ui-card" style="padding:1.3mm 2mm;">
                <div class="ui-row" style="justify-content:space-between; align-items:center;">
                  <div style="display:flex; gap:4px; align-items:center;"><span class="pin">1</span><span class="ui-pill blue">Mes: Diciembre 2026</span></div>
                  <div style="display:flex; gap:4px; align-items:center;"><span class="pin">3</span><span class="ui-btn green">📊 Libros IVA F-07 / Excel</span></div>
                </div>
              </div>
              <div class="ui-card" style="flex:1;">
                <div class="ui-label"><span class="pin">2</span> Asientos Generados Solos (Debe = Haber)</div>
                <table class="ui-table">
                  <thead><tr><th>Fecha</th><th>Concepto Automático</th><th>Debe</th><th>Haber</th></tr></thead>
                  <tbody>
                    <tr><td>09/12</td><td>Venta POS FAC-0421</td><td>$20.00</td><td>$20.00</td></tr>
                    <tr><td>09/12</td><td>Pago Proveedor EGR-055</td><td>$800.00</td><td>$800.00</td></tr>
                    <tr><td>09/12</td><td>Compra DTE-03-00419</td><td>$384.20</td><td>$384.20</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div class="ui-card highlight" style="width:46mm; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">4</span> Asistente Contable Lateral</div>
                <div style="background:#060a14; border-radius:5px; padding:1.4mm; font-size:5.7pt; color:#cbd5e1; margin-bottom:1.2mm;">
                  <strong>Tú:</strong> "¿Qué significa asentar?"<br>
                  <strong style="color:#7dd3fc;">Asistente:</strong> "Es dejar anotado oficialmente un movimiento en tu Libro Diario..."
                </div>
              </div>
              <div class="ui-input">Escribe tu duda aquí... <span class="ui-pill blue">Enviar</span></div>
            </div>
          </div>`
      });

    case 'acc_hacienda':
      return wrapWindow({
        activeModule: 'accounting',
        route: 'Contabilidad › Centro Fiscal Hacienda y Certificación',
        accent,
        tabs: ['1. Libro Diario', '4. Balance', 'Centro Fiscal Hacienda', 'Asistente Certificación'],
        activeTabIndex: 2,
        bodyHtml: `
          <div class="ui-row" style="flex:1;">
            <div class="ui-col" style="flex:1.15;">
              <div class="ui-card">
                <div class="ui-label"><span class="pin">1</span> Ficha Fiscal de la Empresa</div>
                <div class="ui-input" style="margin-bottom:1mm;"><span>NIT / NRC:</span><strong>0614-180495-102-3 · NRC 194820-1</strong></div>
                <div class="ui-input"><span>Certificado de Firma:</span><span class="ui-pill green">🔒 Cargado y Protegido</span></div>
              </div>
              <div class="ui-card highlight">
                <div class="ui-label"><span class="pin">2</span> Cambiar Ambiente de Envío</div>
                <div style="display:flex; gap:4px; margin-bottom:1.2mm;">
                  <span class="ui-pill">Simulador</span>
                  <span class="ui-pill amber">Pruebas MH</span>
                  <span class="ui-pill green">Producción Oficial</span>
                </div>
                <div class="ui-card soft-amber" style="padding:1.2mm;">
                  <span class="pin">3</span> <strong style="font-size:5.8pt;">Exige PIN Interno</strong> antes de activar Pruebas o Producción.
                </div>
              </div>
            </div>
            <div class="ui-card" style="flex:1; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">4</span> Asistente de Certificación (Para Clientes Nuevos)</div>
                <div style="font-size:5.8pt; color:#cbd5e1; line-height:1.4;">
                  ☑️ 1. Probar Facturas y CCF<br>
                  ☑️ 2. Probar Notas de Crédito y Sujeto Excluido<br>
                  ☑️ 3. Probar Anulación y Contingencia<br>
                  ☑️ 4. Descargar Acta de Resultados en Excel
                </div>
              </div>
              <span class="ui-btn green" style="width:100%; justify-content:center;">▶ Ejecutar Pruebas Mínimas</span>
            </div>
          </div>`
      });

    case 'directory':
      return wrapWindow({
        activeModule: 'directorio',
        route: 'Directorio › Clientes y Proveedores',
        accent,
        tabs: ['Clientes', 'Proveedores'],
        activeTabIndex: 0,
        bodyHtml: `
          <div class="ui-card">
            <div class="ui-row" style="justify-content:space-between; align-items:center;">
              <div style="display:flex; align-items:center; gap:5px; flex:1;">
                <span class="pin">1</span>
                <div class="ui-input" style="flex:1;">🔍 Buscar por nombre, NIT, DUI o teléfono (MAYÚSCULAS)</div>
              </div>
              <span class="ui-btn green"><span class="pin amber">2</span> + Nuevo Cliente</span>
            </div>
          </div>
          <div class="ui-row" style="flex:1;">
            <div class="ui-card" style="flex:1.2;">
              <table class="ui-table">
                <thead><tr><th>Nombre / Empresa</th><th>Documento</th><th>Teléfono</th><th>Crédito</th></tr></thead>
                <tbody>
                  <tr><td>CONSTRUCTORA SOL S.A.</td><td>NRC 201451-8</td><td>2245-8810</td><td><span class="ui-pill green">$1,000</span></td></tr>
                  <tr><td>CARLOS MENDOZA</td><td>DUI 04129011-3</td><td>7812-3300</td><td><span class="ui-pill">Contado</span></td></tr>
                </tbody>
              </table>
            </div>
            <div class="ui-card soft-amber" style="width:52mm; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">3</span> Habilitar Crédito (Con PIN)</div>
                <div style="font-size:5.8pt; color:#cbd5e1; margin-bottom:1.2mm;">Para autorizar límite de crédito a cualquier cliente, incluso siendo gerente, el sistema pide tu <strong>PIN Interno</strong>.</div>
                <div class="ui-input"><span>PIN de Seguridad:</span><strong>••••</strong></div>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span class="pin">4</span>
                <span class="ui-btn blue" style="width:100%; justify-content:center; margin-left:4px;">📥 Exportar Lista a Excel</span>
              </div>
            </div>
          </div>`
      });

    case 'mgmt_bms':
      return wrapWindow({
        activeModule: 'management',
        route: 'Gerencia › Centro BMS y Análisis Profundo',
        accent,
        tabs: ['Métricas Rápidas', 'Centro BMS', 'Análisis Profundo CRM/BMS', 'Aprobaciones'],
        activeTabIndex: 2,
        bodyHtml: `
          <div class="ui-card soft-green" style="padding:1.3mm 2mm;">
            <div style="font-size:5.9pt;"><span class="pin">1</span> <strong>Guía arriba de cada pestaña:</strong> Explica en palabras simples qué revisar y qué decisión tomar aquí.</div>
          </div>
          <div class="ui-card" style="padding:1.4mm 2mm;">
            <div class="ui-row" style="justify-content:space-between; align-items:center;">
              <div style="font-size:6.1pt;"><span class="pin">2</span> <strong>Centro BMS:</strong> Une en un solo lugar faltantes de stock, pedidos pendientes, traslados y cobros vencidos.</div>
              <span class="ui-btn blue">Ver Alertas Coordinadas</span>
            </div>
          </div>
          <div class="ui-row" style="flex:1;">
            <div class="ui-card highlight" style="flex:1;">
              <div class="ui-label"><span class="pin">3</span> Rotación de Inventario</div>
              <div style="display:flex; gap:4px; margin-bottom:1.2mm;">
                <span class="ui-pill blue">Vista Global</span>
                <span class="ui-pill">Por Bodega ▾</span>
              </div>
              <div style="font-size:6pt; color:#cbd5e1;">• Rápido movimiento: <strong>68%</strong><br>• Movimiento lento: <strong>19%</strong></div>
            </div>
            <div class="ui-card" style="flex:1.1;">
              <div class="ui-label"><span class="pin">4</span> Semáforo de Impago y Liquidez</div>
              <div style="font-size:6pt; margin-bottom:1mm;"><span class="ui-pill green">Riesgo Bajo: 18</span> <span class="ui-pill red">Riesgo Alto: 2</span></div>
              <div class="ui-input"><span>Pronóstico dinero 7d / 30d:</span><strong style="color:#34d399;">+$4,850</strong></div>
            </div>
          </div>`
      });

    case 'mgmt_users_print':
      return wrapWindow({
        activeModule: 'management',
        route: 'Gerencia › Usuarios, PIN y Diseñador de Impresión',
        accent,
        tabs: ['Perfil Empresa', 'Sucursales y Cajas', 'Diseñador Impresión', 'Usuarios y Permisos'],
        activeTabIndex: 3,
        bodyHtml: `
          <div class="ui-row" style="flex:1;">
            <div class="ui-card" style="flex:1.1; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">1</span> Gestión de Usuarios, Claves y PIN</div>
                <table class="ui-table">
                  <thead><tr><th>Usuario / Puesto</th><th>PIN</th><th>Acciones</th></tr></thead>
                  <tbody>
                    <tr><td>ANA GÓMEZ · Cajera</td><td>1940</td><td><span class="ui-pill blue">✏️ Editar</span> <span class="ui-pill red">🗑️ Borrar</span></td></tr>
                    <tr><td>LUIS RUIZ · Admin</td><td>8821</td><td><span class="ui-pill blue">✏️ Editar</span> <span class="ui-pill red">🗑️ Borrar</span></td></tr>
                  </tbody>
                </table>
              </div>
              <div class="ui-card soft-green" style="padding:1.1mm; margin-top:1mm;">
                <span class="pin">2</span> <strong style="font-size:5.6pt;">Permisos:</strong> ☑️ Facturación ☑️ Inventario ☐ Finanzas
              </div>
            </div>
            <div class="ui-card highlight" style="flex:1.1; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">3</span> Diseñador de Impresión (10 Formatos)</div>
                <div class="ui-input" style="margin-bottom:1.2mm;"><span>Formato:</span><strong>Factura / CCF / Sujeto Excluido / Boleta ▾</strong></div>
                <div style="font-size:5.7pt; color:#cbd5e1;"><span class="pin">4</span> Sube tu logo, cambia colores, título y pie de página viendo el resultado al instante.</div>
              </div>
              <span class="ui-btn green" style="width:100%; justify-content:center;">💾 Guardar Diseño del Documento</span>
            </div>
          </div>`
      });

    case 'inst_nexbot':
      return wrapWindow({
        activeModule: 'institutional',
        route: 'Institucional › Proyectos y Ayuda con NexBot IA',
        accent,
        tabs: ['Resumen', 'Venta Inst.', 'Proyectos', 'Cargar Costos', 'Consolidación', 'Lista de Precios'],
        activeTabIndex: 2,
        bodyHtml: `
          <div class="ui-row" style="flex:1;">
            <div class="ui-col" style="flex:1.25;">
              <div class="ui-card" style="padding:1.3mm 2mm;">
                <div class="ui-label"><span class="pin">1</span> Control de Proyectos y Licitaciones</div>
                <div style="font-size:6pt; color:#cbd5e1;">Separa costos reales, materiales y ventas por cada proyecto institucional.</div>
              </div>
              <div class="ui-card" style="flex:1;">
                <div class="ui-label"><span class="pin">2</span> Presupuesto vs Costo Real</div>
                <table class="ui-table">
                  <thead><tr><th>Proyecto / Contrato</th><th>Presupuesto</th><th>Gastado</th><th>Margen</th></tr></thead>
                  <tbody>
                    <tr><td>PINTURA ESCUELA CENTRAL</td><td>$4,500</td><td>$2,950</td><td><span class="ui-pill green">34.4% ✓</span></td></tr>
                    <tr><td>MANTENIMIENTO ALCALDÍA</td><td>$8,200</td><td>$5,410</td><td><span class="ui-pill green">34.0% ✓</span></td></tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div class="ui-card highlight" style="width:52mm; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="ui-label"><span class="pin">3</span> Botón Morado NexBot (Siempre Visible)</div>
                <div style="background:#060a14; border-radius:5px; padding:1.4mm; font-size:5.7pt; color:#cbd5e1;">
                  <span class="pin">4</span> <strong>Pregúntale con tus palabras:</strong><br>
                  • "¿Cómo paso una cotización a caja?"<br>
                  • "¿Dónde descargo los libros de IVA?"<br>
                  • "¿Por qué me pide PIN interno?"
                </div>
              </div>
              <span class="ui-btn" style="background:#7c3aed; width:100%; justify-content:center;">🤖 Abrir Ayuda NexBot</span>
            </div>
          </div>`
      });

    default:
      return '';
  }
}
