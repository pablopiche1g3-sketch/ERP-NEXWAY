import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { SCREEN_STYLES } from './manual-visual-screens.mjs';

const rootDir = process.cwd();
const outHtmlPath = path.join(rootDir, 'docs', 'Manual_Visual_Contabilidad_ERP_NEXWAY.html');
const outPdfPath = path.join(rootDir, 'docs', 'Manual_Contabilidad_ERP_NEXWAY.pdf');

const TOTAL_PAGES = 13;

function pin(n, variant = '') {
  return `<span class="pin ${variant}">${n}</span>`;
}

function erpFrame({ routeTitle, tabs, activeTab, accent = '#4f46e5', bodyHtml }) {
  const sidebarItems = [
    { icon: '🏠', label: 'Inicio', active: false },
    { icon: '🛒', label: 'Facturación', active: false },
    { icon: '📦', label: 'Logística', active: false },
    { icon: '🚚', label: 'Compras', active: false },
    { icon: '💰', label: 'Finanzas', active: false },
    { icon: '✨', label: 'CRM Comercial', active: false },
    { icon: '📊', label: 'Contabilidad', active: true },
    { icon: '👥', label: 'Directorio', active: false },
    { icon: '👑', label: 'Gerencia', active: false },
    { icon: '🏢', label: 'Institucional', active: false },
  ];

  return `
  <div class="erp-window">
    <div class="erp-chrome">
      <div class="chrome-left">
        <div class="chrome-dots">
          <span style="background:#ef4444;"></span>
          <span style="background:#f59e0b;"></span>
          <span style="background:#10b981;"></span>
        </div>
        <span class="chrome-route">ERP-NEXWAY › ${routeTitle}</span>
      </div>
      <div class="chrome-right">
        <span class="chrome-badge">📅 Período: Dic 2026</span>
        <span class="chrome-badge" style="background:rgba(79,70,229,0.28); color:#c7d2fe;">🏢 Sucursal: Principal</span>
      </div>
    </div>
    <div class="erp-body">
      <div class="erp-side">
        <div class="side-brand">
          <span class="side-logo-dot">N</span>
          <span>NexWay ERP</span>
        </div>
        <div class="side-branch">
          <div class="side-branch-lbl">PERFIL FISCAL</div>
          <div class="side-branch-val">Contribuyente MH ▾</div>
        </div>
        <div class="side-nav">
          ${sidebarItems
            .map(
              (s) =>
                `<div class="side-item ${s.active ? 'active' : ''}" ${
                  s.active ? `style="background:${accent}33; border-color:${accent};"` : ''
                }><span>${s.icon}</span><span>${s.label}</span></div>`
            )
            .join('')}
        </div>
      </div>
      <div class="erp-main">
        ${
          tabs && tabs.length
            ? `<div class="erp-tabs">${tabs
                .map(
                  (t) =>
                    `<span class="e-tab ${t === activeTab ? 'active' : ''}" ${
                      t === activeTab ? `style="background:${accent};"` : ''
                    }>${t}</span>`
                )
                .join('')}</div>`
            : ''
        }
        ${bodyHtml}
      </div>
    </div>
  </div>`;
}

const ACC_TABS = [
  'Libro Diario',
  'Auditoría',
  'Balanza',
  'Libros IVA',
  'F-07 / F-14',
  'Consumos',
  'Estados Fin.',
  'Centro MH',
];

function renderAccountingScreen(screenId, accent) {
  switch (screenId) {
    case 'acc_diario':
      return erpFrame({
        routeTitle: 'Contabilidad › Libro Diario, Partidas Manuales y Mayor',
        tabs: ACC_TABS,
        activeTab: 'Libro Diario',
        accent,
        bodyHtml: `
        <div class="ui-row" style="align-items:center; justify-content:space-between;">
          <div style="display:flex; gap:4px; align-items:center;">
            ${pin(1)}
            <span class="e-tab active" style="background:${accent};">Movimientos</span>
            <span class="e-tab">Libro Mayor por Cuenta</span>
            <span class="e-tab">Catálogo (21)</span>
          </div>
          <div style="display:flex; gap:5px; align-items:center;">
            <span class="ui-btn" style="background:#1e293b; color:#cbd5e1;">🔒 Período: Dic 2026 (Abierto)</span>
            ${pin(2, 'emerald')}
            <span class="ui-btn" style="background:#10b981; color:#052e16;">+ Nueva Partida Manual</span>
          </div>
        </div>
        <div class="ui-row" style="flex:1;">
          <div class="ui-card" style="flex:1.45; display:flex; flex-direction:column; gap:1.5mm;">
            <div class="ui-label">${pin(3, 'cyan')} ASIENTOS AUTOMÁTICOS Y MANUALES (PARTIDA DOBLE)</div>
            <table class="mini-tbl">
              <thead><tr><th>FECHA</th><th>CONCEPTO / REFERENCIA</th><th>CUENTAS</th><th style="text-align:right;">DEBE / HABER</th></tr></thead>
              <tbody>
                <tr><td>14/12</td><td>Venta POS [CCF-0142] · Crédito</td><td><span class="chip-b">1103</span> / <span class="chip-g">4101·2102</span></td><td style="text-align:right; color:#34d399;">$452.00 ✓</td></tr>
                <tr><td>14/12</td><td>Compra DTE-03-0881 · Químicos</td><td><span class="chip-b">1105·1104</span> / <span class="chip-a">2101</span></td><td style="text-align:right; color:#34d399;">$1,130.00 ✓</td></tr>
                <tr><td>14/12</td><td>Remesa Bancaria [REM-1214-001]</td><td><span class="chip-b">1102</span> / <span class="chip-a">1101</span></td><td style="text-align:right; color:#34d399;">$1,850.00 ✓</td></tr>
                <tr><td>13/12</td><td>Planilla Quincena 1 · Dic 2026</td><td><span class="chip-b">6103</span> / <span class="chip-a">2105·1102</span></td><td style="text-align:right; color:#34d399;">$2,400.00 ✓</td></tr>
              </tbody>
            </table>
          </div>
          <div class="ui-card highlight" style="flex:0.85; display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div class="ui-label">${pin(4, 'amber')} LIBRO MAYOR (SALDO CORRIDO)</div>
              <div class="ui-input" style="margin-bottom:1.5mm;"><span>1102 · Bancos Locales</span><span>▾</span></div>
              <div style="font-size:6pt; color:#cbd5e1; line-height:1.5;">
                <div>• Remesa REM-001: <strong style="color:#34d399;">+$1,850.00</strong></div>
                <div>• Pago Prov. EGR-044: <strong style="color:#fb7185;">-$620.00</strong></div>
                <div>• Venta POS Tarjeta: <strong style="color:#34d399;">+$315.50</strong></div>
              </div>
            </div>
            <div style="border-top:1px solid #334155; padding-top:1.5mm; display:flex; justify-content:space-between; font-size:6.6pt; font-weight:800;">
              <span>Saldo Mayor 1102:</span>
              <span style="color:#38bdf8;">$14,820.50</span>
            </div>
          </div>
        </div>`
      });

    case 'acc_auditoria':
      return erpFrame({
        routeTitle: 'Contabilidad › Auditoría de Documentos e IVA en Vivo',
        tabs: ACC_TABS,
        activeTab: 'Auditoría',
        accent,
        bodyHtml: `
        <div class="ui-row">
          <div class="ui-card" style="flex:1; border-color:rgba(244,63,94,0.4);">
            <div class="ui-label">${pin(1)} IVA DÉBITO FISCAL (2102)</div>
            <div style="font-size:10.5pt; font-weight:900; color:#fb7185;">$1,618.50</div>
            <div style="font-size:5.6pt; color:#94a3b8;">Ventas CF + CCF del período</div>
          </div>
          <div class="ui-card" style="flex:1; border-color:rgba(16,185,129,0.4);">
            <div class="ui-label">IVA CRÉDITO FISCAL (1104)</div>
            <div style="font-size:10.5pt; font-weight:900; color:#34d399;">$1,124.20</div>
            <div style="font-size:5.6pt; color:#94a3b8;">Compras + Servicios CCF</div>
          </div>
          <div class="ui-card highlight" style="flex:1;">
            <div class="ui-label">SALDO ESTIMADO F-07</div>
            <div style="font-size:10.5pt; font-weight:900; color:#38bdf8;">$494.30</div>
            <div style="font-size:5.6pt; color:#cbd5e1;">Por pagar (Débito − Crédito)</div>
          </div>
        </div>
        <div class="ui-row" style="align-items:center; justify-content:space-between;">
          <div style="display:flex; gap:4px; align-items:center;">
            ${pin(2, 'cyan')}
            <span class="e-tab active" style="background:${accent};">Todos (48)</span>
            <span class="e-tab">Cuadradas (46)</span>
            <span class="e-tab" style="color:#fbbf24; border-color:#f59e0b;">Pendientes (2)</span>
            <span class="e-tab" style="color:#fb7185;">Descuadradas (0)</span>
          </div>
          <span class="ui-btn" style="background:#065f46; color:#a7f3d0;">${pin(4, 'emerald')} Exportar Auditoría CSV</span>
        </div>
        <div class="ui-card" style="flex:1;">
          <table class="mini-tbl">
            <thead><tr><th>DOCUMENTO</th><th>TERCERO</th><th>DEBE</th><th>HABER</th><th>ESTADO</th><th>ACCIÓN</th></tr></thead>
            <tbody>
              <tr><td>CCF-0142</td><td>Constructora Sol S.A.</td><td>$452.00</td><td>$452.00</td><td><span class="chip-g">CUADRADA ✓</span></td><td style="color:#94a3b8;">Ver asiento</td></tr>
              <tr><td>DTE-03-0881</td><td>Químicos del Sur</td><td>$1,130.00</td><td>$1,130.00</td><td><span class="chip-g">CUADRADA ✓</span></td><td style="color:#94a3b8;">Ver asiento</td></tr>
              <tr><td>FAC-0499</td><td>Cliente Mostrador</td><td>$0.00</td><td>$0.00</td><td><span class="chip-a">PENDIENTE</span></td><td>${pin(3, 'amber')} <span class="ui-btn" style="background:#4f46e5; color:#fff; padding:1px 6px;">Contabilizar</span></td></tr>
            </tbody>
          </table>
        </div>`
      });

    case 'acc_consumos':
      return erpFrame({
        routeTitle: 'Contabilidad › Facturas de Consumo y Servicios Básicos',
        tabs: ACC_TABS,
        activeTab: 'Consumos',
        accent,
        bodyHtml: `
        <div class="ui-row" style="flex:1;">
          <div class="ui-card highlight" style="flex:1.05; display:flex; flex-direction:column; gap:1.5mm;">
            <div class="ui-label">${pin(1)} CARGA RÁPIDA POR .JSON DTE O MANUAL</div>
            <div style="border:1.2px dashed #38bdf8; border-radius:6px; padding:2.2mm; text-align:center; background:rgba(56,189,248,0.08);">
              <div style="font-size:7pt; font-weight:800; color:#7dd3fc;">📄 Subir archivo .JSON de CAESS, ANDA, Claro, Tigo...</div>
              <div style="font-size:5.7pt; color:#94a3b8;">Detecta automáticamente proveedor, categoría, neto e IVA 13%</div>
            </div>
            <div class="ui-row">
              <div style="flex:1;"><div class="ui-label">${pin(2, 'cyan')} CATEGORÍA / CUENTA</div><div class="ui-input"><span>⚡ Luz (6104 Servicios)</span><span>▾</span></div></div>
              <div style="flex:1;"><div class="ui-label">TIPO DTE</div><div class="ui-input"><span>CCF (03) · Con Crédito Fiscal</span></div></div>
            </div>
            <div class="ui-row">
              <div style="flex:1;"><div class="ui-label">FORMA DE PAGO</div><div class="ui-input"><span>🏦 Banco (1102)</span><span>▾</span></div></div>
              <div style="flex:1; display:flex; align-items:flex-end;">
                <span class="ui-btn" style="width:100%; background:#10b981; color:#052e16;">${pin(3, 'emerald')} Registrar y Asentar</span>
              </div>
            </div>
          </div>
          <div class="ui-card" style="flex:1.15; display:flex; flex-direction:column; gap:1.5mm;">
            <div class="ui-label">${pin(4, 'amber')} SERVICIOS DEL MES (INTEGRADOS AL LIBRO DE COMPRAS)</div>
            <table class="mini-tbl">
              <thead><tr><th>SERVICIO</th><th>PROVEEDOR</th><th>CUENTA</th><th>IVA 1104</th><th style="text-align:right;">TOTAL</th></tr></thead>
              <tbody>
                <tr><td>⚡ Luz</td><td>AES CAESS</td><td><span class="chip-b">6104</span></td><td style="color:#34d399;">$36.40</td><td style="text-align:right;">$316.40</td></tr>
                <tr><td>🌐 Internet</td><td>Tigo Business</td><td><span class="chip-b">6104</span></td><td style="color:#34d399;">$11.70</td><td style="text-align:right;">$101.70</td></tr>
                <tr><td>🏢 Alquiler</td><td>Inmob. Centro</td><td><span class="chip-b">6105</span></td><td style="color:#34d399;">$104.00</td><td style="text-align:right;">$904.00</td></tr>
                <tr><td>💧 Agua</td><td>ANDA</td><td><span class="chip-b">6104</span></td><td style="color:#94a3b8;">$0.00 (CF)</td><td style="text-align:right;">$28.50</td></tr>
              </tbody>
            </table>
          </div>
        </div>`
      });

    case 'acc_libros_iva':
      return erpFrame({
        routeTitle: 'Contabilidad › Libros Legales de IVA (Ministerio de Hacienda)',
        tabs: ACC_TABS,
        activeTab: 'Libros IVA',
        accent,
        bodyHtml: `
        <div class="ui-row" style="align-items:center; justify-content:space-between;">
          <div style="display:flex; gap:5px; align-items:center;">
            ${pin(1)}
            <span class="ui-input" style="padding:1mm 2.5mm;">📅 Mes: <strong>Diciembre</strong> ▾</span>
            <span class="ui-input" style="padding:1mm 2.5mm;">Año: <strong>2026</strong> ▾</span>
          </div>
          <div style="display:flex; gap:4px; align-items:center;">
            ${pin(4, 'emerald')}
            <span class="ui-btn" style="background:#059669; color:#fff;">📥 CSV Oficial DGII (;) · Sin Encab.</span>
          </div>
        </div>
        <div class="ui-row">
          <div class="ui-card highlight" style="flex:1;">
            <div class="ui-label">${pin(2, 'cyan')} ANEXO 1 &amp; 2 · VENTAS (CF / CCF)</div>
            <div style="font-size:6.2pt; color:#cbd5e1;">CF (01): <strong>$6,420</strong> · CCF (03): <strong>$6,030</strong></div>
            <div style="font-size:6.2pt; color:#38bdf8;">IVA Débito: <strong>$1,618.50</strong> · Ret 1%: <strong>$18.50</strong></div>
          </div>
          <div class="ui-card soft-green" style="flex:1;">
            <div class="ui-label">${pin(3, 'amber')} ANEXO 3 · COMPRAS (+4 CÓD. MH)</div>
            <div style="font-size:6.2pt; color:#cbd5e1;">Mercadería + Servicios CCF: <strong>$8,647.69</strong></div>
            <div style="font-size:6.2pt; color:#34d399;">IVA Crédito: <strong>$1,124.20</strong> · MH <code>1-1-2-5</code></div>
          </div>
          <div class="ui-card" style="flex:0.9; border-color:rgba(20,184,166,0.55);">
            <div class="ui-label" style="color:#2dd4bf;">ANEXO 5 · SUJETO EXCL. (DTE-14)</div>
            <div style="font-size:6.2pt; color:#cbd5e1;">FSE Emitidas: <strong>$400.00</strong></div>
            <div style="font-size:6.2pt; color:#a5b4fc;">Ret. 10% ISR (F-14): <strong>$40.00</strong></div>
          </div>
        </div>
        <div class="ui-card" style="flex:1;">
          <table class="mini-tbl">
            <thead><tr><th>FECHA</th><th>DOCUMENTO</th><th>PROVEEDOR / SUJETO</th><th>CLASIF. RENTA MH</th><th style="text-align:right;">GRAVADO</th><th style="text-align:right;">IVA 13%</th><th style="text-align:right;">TOTAL</th></tr></thead>
            <tbody>
              <tr><td>14/12</td><td>DTE-03-M001-000142</td><td>Distribuidora Sol S.A.</td><td><span class="chip-b">1-1-2-5</span></td><td style="text-align:right;">$400.00</td><td style="text-align:right;">$52.00</td><td style="text-align:right;">$452.00</td></tr>
              <tr><td>13/12</td><td>DTE-03-M001-000141</td><td>CAESS · Energía (Consumo)</td><td><span class="chip-b">1-2-4-2</span></td><td style="text-align:right;">$215.00</td><td style="text-align:right;">$27.95</td><td style="text-align:right;">$242.95</td></tr>
              <tr><td>12/12</td><td>DTE-14-M001-000019</td><td>FSE · Servicio Técnico</td><td><span class="chip-a">1-2-4-2</span></td><td style="text-align:right;">$400.00</td><td style="text-align:right;">$0.00</td><td style="text-align:right;">$400.00</td></tr>
            </tbody>
          </table>
        </div>`
      });

    case 'acc_mh_forms':
      return erpFrame({
        routeTitle: 'Contabilidad › Formularios Tributarios MH (F-07 y F-14)',
        tabs: ACC_TABS,
        activeTab: 'F-07 / F-14',
        accent,
        bodyHtml: `
        <div class="ui-row" style="flex:1;">
          <div class="ui-card soft-green" style="flex:1; display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div class="ui-label">${pin(1)} DECLARACIÓN MENSUAL IVA · F-07</div>
              <table class="mini-tbl">
                <tbody>
                  <tr><td>Ventas Netas Gravadas (CF + CCF)</td><td style="text-align:right; font-weight:800;">$12,450.00</td></tr>
                  <tr><td>(+) Débito Fiscal 13% (Cuenta 2102)</td><td style="text-align:right; color:#fb7185; font-weight:800;">$1,618.50</td></tr>
                  <tr><td>(−) Crédito Fiscal 13% (Cuenta 1104)</td><td style="text-align:right; color:#34d399; font-weight:800;">-$1,124.20</td></tr>
                  <tr><td>(−) Retención 1% IVA Recibida</td><td style="text-align:right; color:#38bdf8;">-$18.50</td></tr>
                </tbody>
              </table>
            </div>
            <div style="border-top:1px solid rgba(16,185,129,0.4); padding-top:2mm; display:flex; justify-content:space-between; font-size:7.5pt; font-weight:900;">
              <span>IMP. IVA ESTIMADO F-07:</span>
              <span style="color:#34d399;">$475.80</span>
            </div>
          </div>

          <div class="ui-card highlight" style="flex:1; display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div class="ui-label">${pin(2, 'cyan')} PAGO A CUENTA Y RETENCIONES · F-14</div>
              <table class="mini-tbl">
                <tbody>
                  <tr><td>Base Imponible Mensual (Ventas Netas)</td><td style="text-align:right; font-weight:800;">$12,450.00</td></tr>
                  <tr><td>Tasa Pago a Cuenta (Ajustes: 1.75%)</td><td style="text-align:right; color:#a5b4fc; font-weight:800;">$217.88</td></tr>
                  <tr><td>Retenciones ISR Planilla (2105)</td><td style="text-align:right; color:#fbbf24;">$145.00</td></tr>
                  <tr><td>Retención 10% Sujeto Excluido (FSE)</td><td style="text-align:right; color:#fbbf24;">$40.00</td></tr>
                </tbody>
              </table>
            </div>
            <div style="border-top:1px solid #334155; padding-top:2mm; display:flex; justify-content:space-between; font-size:7.5pt; font-weight:900;">
              <span>TOTAL DECLARACIÓN F-14:</span>
              <span style="color:#38bdf8;">$402.88</span>
            </div>
          </div>
        </div>
        <div class="ui-card soft-green" style="display:flex; align-items:center; justify-content:space-between;">
          <span style="font-size:6.2pt; color:#a7f3d0;">${pin(3, 'amber')} <strong>Normativa MH 2026 Aplicada:</strong> Retención 1% IVA se acredita en F-07; F-14 suma Pago a Cuenta + ISR Planilla (Decreto 10) + 10% FSE.</span>
          <span class="ui-btn" style="background:#10b981; color:#052e16;">${pin(4, 'emerald')} 5 CSV DGII (;) ✓</span>
        </div>`
      });

    case 'acc_estados':
      return erpFrame({
        routeTitle: 'Contabilidad › Balanza de Comprobación, P&L y Balance General',
        tabs: ACC_TABS,
        activeTab: 'Estados Fin.',
        accent,
        bodyHtml: `
        <div class="ui-row" style="flex:1;">
          <div class="ui-card" style="flex:1.1; display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div class="ui-label">${pin(1)} BALANZA DE COMPROBACIÓN (CUADRE)</div>
              <table class="mini-tbl">
                <thead><tr><th>CTA</th><th>DESCRIPCIÓN</th><th style="text-align:right;">DEBE</th><th style="text-align:right;">HABER</th></tr></thead>
                <tbody>
                  <tr><td>1101</td><td>Efectivo y Equiv.</td><td style="text-align:right;">$3,240</td><td style="text-align:right;">—</td></tr>
                  <tr><td>1102</td><td>Bancos Locales</td><td style="text-align:right;">$14,820</td><td style="text-align:right;">—</td></tr>
                  <tr><td>2101</td><td>Proveedores C/P</td><td style="text-align:right;">—</td><td style="text-align:right;">$5,610</td></tr>
                  <tr><td>4101</td><td>Ventas Gravadas</td><td style="text-align:right;">—</td><td style="text-align:right;">$12,450</td></tr>
                </tbody>
              </table>
            </div>
            <div style="background:rgba(16,185,129,0.16); border:1px solid rgba(16,185,129,0.4); border-radius:5px; padding:1.4mm 2mm; display:flex; justify-content:space-between; font-size:6.3pt; font-weight:900; color:#34d399;">
              <span>${pin(2, 'emerald')} CUADRE GLOBAL:</span>
              <span>DEBE = HABER ($0.00 Dif.) ✓</span>
            </div>
          </div>

          <div class="ui-col" style="flex:1;">
            <div class="ui-card highlight" style="flex:1;">
              <div class="ui-label">${pin(3, 'cyan')} ESTADO DE RESULTADOS (P&amp;L)</div>
              <div style="font-size:6.3pt; line-height:1.55;">
                <div style="display:flex; justify-content:space-between;"><span>Ingresos Operacionales (4101–4103)</span><strong>$12,450.00</strong></div>
                <div style="display:flex; justify-content:space-between; color:#fbbf24;"><span>(−) Costo de Ventas (5101)</span><strong>-$7,120.00</strong></div>
                <div style="display:flex; justify-content:space-between; color:#fb7185;"><span>(−) Gastos Operativos (6101–6105)</span><strong>-$3,280.00</strong></div>
                <div style="border-top:1px solid #334155; margin-top:1mm; padding-top:1mm; display:flex; justify-content:space-between; color:#34d399; font-weight:900;"><span>UTILIDAD NETA DEL EJERCICIO</span><span>$2,050.00</span></div>
              </div>
            </div>
            <div class="ui-card soft-green" style="flex:0.85;">
              <div class="ui-label">${pin(4, 'amber')} BALANCE GENERAL (ECUACIÓN)</div>
              <div style="font-size:6.2pt; display:flex; justify-content:space-between; color:#e2e8f0;">
                <span>Activo Total: <strong style="color:#38bdf8;">$38,400</strong></span>
                <span>=</span>
                <span>Pasivo + Patrim. + Res.: <strong style="color:#34d399;">$38,400 ✓</strong></span>
              </div>
            </div>
          </div>
        </div>`
      });

    case 'acc_finanzas_bridge':
      return erpFrame({
        routeTitle: 'Puente Finanzas ↔ Contabilidad (Remesas, Conciliación 1102 y Planilla)',
        tabs: ['Remesas de Caja', 'Conciliación Bancaria (1102)', 'Nómina / Planilla', 'Reporte Gerencia'],
        activeTab: 'Remesas de Caja',
        accent,
        bodyHtml: `
        <div class="ui-row" style="flex:1;">
          <div class="ui-card highlight" style="flex:1.1; display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div class="ui-label">${pin(1)} REMESAS BANCARIAS (BLOQUES CADA 2 DÍAS)</div>
              <div style="font-size:6pt; color:#cbd5e1; margin-bottom:1.5mm;">Cierres Lun–Mar agrupados (Efectivo + Cheques; sin mezclar POS):</div>
              <div class="ui-input" style="margin-bottom:1.2mm;"><span>Boleta #BOL-88412 · Banco Agrícola</span><strong style="color:#34d399;">$1,850.00</strong></div>
              <div style="font-size:5.9pt; color:#93c5fd;">Asiento automático: <strong>Debe 1102 Bancos / Haber 1101 Caja</strong></div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #334155; padding-top:1.5mm;">
              <span class="chip-g">${pin(2, 'emerald')} Visto Bueno Gerencia ✓</span>
              <span style="font-size:5.8pt; color:#94a3b8;">Oculto para Cajeros</span>
            </div>
          </div>

          <div class="ui-col" style="flex:1;">
            <div class="ui-card" style="flex:1;">
              <div class="ui-label">${pin(3, 'cyan')} CONCILIACIÓN BANCARIA (1102)</div>
              <div style="font-size:6pt; color:#cbd5e1; line-height:1.5;">
                <div>☑ Remesa REM-001 (+$1,850.00)</div>
                <div>☑ Cobro CXC REC-082 (+$770.00)</div>
                <div>☑ Pago Prov. EGR-055 (-$800.00)</div>
              </div>
            </div>
            <div class="ui-card soft-amber" style="flex:1;">
              <div class="ui-label">${pin(4, 'amber')} PLANILLA AMARRADA A CONTABILIDAD</div>
              <div style="font-size:6pt; color:#fde68a; line-height:1.45;">
                Debe <strong>6103</strong> Bruto · Haber <strong>2105</strong> ISSS/AFP/ISR · <strong>1103</strong> Préstamos · <strong>1102</strong> Neto Pagado.
              </div>
            </div>
          </div>
        </div>`
      });

    case 'acc_mh_cierre':
      return erpFrame({
        routeTitle: 'Contabilidad › Centro Fiscal Hacienda (DTE v2.0), Cierre de Mes e IA',
        tabs: ACC_TABS,
        activeTab: 'Centro MH',
        accent,
        bodyHtml: `
        <div class="ui-row" style="flex:1;">
          <div class="ui-col" style="flex:1.15;">
            <div class="ui-card highlight">
              <div class="ui-label">${pin(1)} AMBIENTE HACIENDA (DTE V2.0 PROTEGIDO CON PIN)</div>
              <div style="display:flex; gap:5px; margin:1.2mm 0;">
                <span class="e-tab active" style="background:#059669;">Simulador MH v2.0</span>
                <span class="e-tab" style="border-color:#f59e0b; color:#fbbf24;">Pruebas MH (PIN)</span>
                <span class="e-tab" style="border-color:#ef4444; color:#fca5a5;">Producción Oficial (PIN)</span>
              </div>
              <div style="font-size:5.9pt; color:#cbd5e1;">DTE v2.0 (Dic 2026): incluye <strong>distrito</strong> (44 municipios), plazo legal de invalidación y <strong>Evento de Retorno</strong>.</div>
            </div>
            <div class="ui-card soft-amber" style="flex:1; display:flex; flex-direction:column; justify-content:space-between;">
              <div class="ui-label">${pin(2, 'amber')} CANDADO DE CIERRE DE MES TRIBUTARIO</div>
              <div style="font-size:6.1pt; color:#fde68a;">Al cerrar <strong>2026-12</strong> se bloquean nuevas partidas manuales, facturas de consumo y planillas retroactivas.</div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-top:1.5mm;">
                <span class="chip-g">Nov 2026: CERRADO 🔒</span>
                <span class="ui-btn" style="background:#dc2626; color:#fff;">${pin(3, 'cyan')} Cerrar Mes Actual</span>
              </div>
            </div>
          </div>
          <div class="ui-card" style="flex:0.95; display:flex; flex-direction:column; justify-content:space-between; border-color:rgba(139,92,246,0.55);">
            <div>
              <div class="ui-label">${pin(4, 'emerald')} ASISTENTE CONTABLE IA (EN VIVO)</div>
              <div style="background:#060a14; border:1px solid #1e293b; border-radius:5px; padding:2mm; font-size:5.9pt; color:#cbd5e1; line-height:1.45;">
                <div style="color:#a78bfa; font-weight:800;">Contador:</div>
                <div>"Resúmeme el F-07 y F-14 de este mes"</div>
                <div style="color:#34d399; font-weight:800; margin-top:1.2mm;">Asistente IA:</div>
                <div>"Débito IVA $1,618.50 − Crédito $1,124.20 = $494.30. Balanza cuadrada ($0.00 dif.)."</div>
              </div>
            </div>
            <div class="ui-input"><span>Consultar cuenta o cuadre...</span><span style="color:#a78bfa; font-weight:800;">Enviar</span></div>
          </div>
        </div>`
      });

    default:
      return '';
  }
}

const lessons = [
  {
    id: 'lec-01',
    pageNum: 3,
    code: '01',
    title: 'Libro Diario, Partidas Manuales y Libro Mayor',
    subtitle: 'Cómo revisar las partidas automáticas, registrar ajustes manuales cuadrados y consultar el saldo corrido de cada cuenta.',
    who: 'Contador Público y Auxiliar Contable',
    route: 'Contabilidad › Libro Diario',
    color: '#4338ca',
    softBg: '#eef2ff',
    screenId: 'acc_diario',
    steps: [
      { n: 1, title: 'Navega entre Movimientos, Libro Mayor y Catálogo', desc: 'En la barra superior alternas entre el detalle cronológico del Libro Diario, el Libro Mayor por cuenta individual y las 21 cuentas base del Catálogo.' },
      { n: 2, title: 'Registra ajustes en "+ Nueva Partida Manual"', desc: 'Sirve para depreciaciones, aperturas, provisiones o reclasificaciones. El sistema bloquea el guardado si Total Debe no es exactamente igual al Total Haber.' },
      { n: 3, title: 'Verifica las partidas generadas automáticamente', desc: 'Cada venta POS, compra, remesa bancaria, cobro CXC, pago CXP o planilla queda asentada con su referencia y código de documento sin digitación doble.' },
      { n: 4, title: 'Consulta el Libro Mayor con saldo corrido', desc: 'Elige cualquier cuenta (ej. 1102 Bancos o 2101 Proveedores) para auditar cada cargo, abono y saldo acumulado, con descarga inmediata a Excel.' }
    ],
    autoFlow: ['POS, Compras y Finanzas operan', 'Asientan partida doble al instante', 'Alimenta Mayor y Balanza en vivo'],
    pitfall: 'Registrar a mano una venta o compra que ya fue ingresada en POS o Compras: eso duplicaría el ingreso o gasto. Usa Partida Manual solo para ajustes contables.'
  },
  {
    id: 'lec-02',
    pageNum: 4,
    code: '02',
    title: 'Auditoría Contable e IVA en Tiempo Real',
    subtitle: 'Cómo auditar el cuadre documento por documento y verificar en vivo IVA Débito, IVA Crédito y Saldo F-07.',
    who: 'Contador y Auditor Interno',
    route: 'Contabilidad › Auditoría',
    color: '#059669',
    softBg: '#ecfdf5',
    screenId: 'acc_auditoria',
    steps: [
      { n: 1, title: 'Revisa los 3 KPIs de IVA en la cabecera', desc: 'Ves en tiempo real el IVA Débito Fiscal (2102), el IVA Crédito Fiscal de compras y consumos (1104) y el saldo estimado a pagar o remanente del F-07.' },
      { n: 2, title: 'Filtra por "Pendientes" o "Descuadradas"', desc: 'El auditor cruza cada venta, compra y gasto contra el Libro Diario y clasifica al instante cuáles están CUADRADAS, PENDIENTES o DESCUADRADAS.' },
      { n: 3, title: 'Contabiliza cualquier registro pendiente en 1 clic', desc: 'Si algún documento antiguo quedó sin partida asociada, presionas "Contabilizar" y el sistema construye y guarda el asiento cuadrado automáticamente.' },
      { n: 4, title: 'Exporta el papel de trabajo a CSV / Excel', desc: 'Con un clic descargas toda la sábana de auditoría con montos, cuentas y estado de cuadre para archivo contable mensual.' }
    ],
    autoFlow: ['Cruza Ventas, Compras y Gastos', 'Calcula Débito y Crédito IVA', 'Detecta diferencias antes del cierre'],
    pitfall: 'Llegar al día 10 de declaración sin correr esta auditoría semanal. Revisar los filtros Pendientes y Descuadradas evita diferencias en el F-07.'
  },
  {
    id: 'lec-03',
    pageNum: 5,
    code: '03',
    title: 'Facturas de Consumo y Servicios Básicos',
    subtitle: 'Cómo ingresar recibos de Luz, Agua, Internet, Alquiler o Combustible mediante .JSON DTE o registro manual.',
    who: 'Auxiliar Contable y Administración',
    route: 'Contabilidad › Caja Chica / Consumos',
    color: '#0284c7',
    softBg: '#e0f2fe',
    screenId: 'acc_consumos',
    steps: [
      { n: 1, title: 'Sube el archivo .JSON DTE del proveedor de servicio', desc: 'Arrastra o selecciona el .json enviado por CAESS, DELSUR, ANDA, Claro, Tigo o arrendador: el sistema lee NIT, NRC, neto, exento e IVA 13% automáticamente.' },
      { n: 2, title: 'Confirma categoría contable, CCF (03) y los 4 códigos MH de Renta', desc: 'Asigna automáticamente la cuenta de gasto (6104 Servicios Básicos, 6105 Alquileres, 6102 Combustible o 6101 Admin) y auto-sugiere los 4 códigos obligatorios MH (Tipo Op., Clasif., Sector, Costo/Gasto) editables antes de guardar.' },
      { n: 3, title: 'Elige forma de pago y presiona "Registrar y Asentar"', desc: 'Indica si se pagó con Caja (1101), Banco (1102) o queda Pendiente en Proveedores (2101); el asiento de partida doble se genera al instante.' },
      { n: 4, title: 'Verifica su incorporación automática al Libro de Compras', desc: 'Todas las facturas de consumo marcadas como CCF (03) aparecen automáticamente sumadas en el Libro de Compras del mes sin doble ingreso.' }
    ],
    autoFlow: ['Lee .json DTE del servicio', 'Asienta Gasto + IVA 1104', 'Lo suma al Libro de Compras MH'],
    pitfall: 'Marcar una factura de Consumidor Final (01) como CCF: si el proveedor emitió CF (01), debe entrar completa al gasto sin acreditar IVA 1104.'
  },
  {
    id: 'lec-04',
    pageNum: 6,
    code: '04',
    title: 'Libros Legales de IVA (Anexos 1, 2, 3 y 5 — DGII)',
    subtitle: 'Cómo filtrar el período mensual, revisar los 4 códigos MH de Renta y exportar los anexos oficiales CSV (;).',
    who: 'Contador Público',
    route: 'Contabilidad › Libros IVA',
    color: '#d97706',
    softBg: '#fffbeb',
    screenId: 'acc_libros_iva',
    steps: [
      { n: 1, title: 'Selecciona el Mes y Año tributario', desc: 'Arriba eliges el mes que vas a declarar (ej. Diciembre 2026); los 4 anexos (Anexo 1 CCF, Anexo 2 CF, Anexo 3 Compras y Anexo 5 Sujetos Excluidos) se recalculan al instante.' },
      { n: 2, title: 'Revisa Ventas CF (Anexo 2) y Contribuyentes CCF (Anexo 1)', desc: 'Separa automáticamente DTE-01 y DTE-03, excluye documentos anulados y calcula Débito Fiscal 13% y Retención 1% IVA de Grandes Contribuyentes.' },
      { n: 3, title: 'Valida Anexo 3 (Compras + Consumos) y Anexo 5 (Sujetos Excluidos DTE-14)', desc: 'Cada fila muestra sus 4 códigos obligatorios de Renta MH (ej. 1-1-2-5 o 1-2-4-2). Si deseas ajustar alguno, haz clic sobre el código para editarlo y guardarlo.' },
      { n: 4, title: 'Descarga "CSV Oficial DGII (;)" listo para el portal MH', desc: 'Genera el archivo CSV exacto exigido por Hacienda: delimitado por punto y coma (;), sin fila de encabezados y con codificación UTF-8 lista para cargar.' }
    ],
    autoFlow: ['Separa Anexos 1, 2, 3 y 5 (DTE-14)', 'Aplica 4 códigos Renta MH', 'Exporta CSV oficial DGII (;)'],
    pitfall: 'Dejar facturas de compra en la Bandeja DTE sin ingresar antes de generar el Libro de Compras: confirma siempre que la bandeja esté al día.'
  },
  {
    id: 'lec-05',
    pageNum: 7,
    code: '05',
    title: 'Formularios Tributarios MH (F-07 y F-14)',
    subtitle: 'Cómo revisar las casillas consolidadas de IVA (F-07) y Pago a Cuenta / Retenciones de Renta (F-14).',
    who: 'Contador Público y Gerencia',
    route: 'Contabilidad › Formularios MH',
    color: '#b45309',
    softBg: '#fef3c7',
    screenId: 'acc_mh_forms',
    steps: [
      { n: 1, title: 'Revisa el resumen vivo del F-07 (IVA Mensual)', desc: 'Muestra Ventas Netas Gravadas, Débito Fiscal 13% (2102), Crédito Fiscal 13% (1104), Retención 1% IVA acreditable y el impuesto neto a pagar o remanente.' },
      { n: 2, title: 'Revisa el resumen vivo del F-14 (Pago a Cuenta + Retenciones ISR)', desc: 'Consolida Pago a Cuenta (default 1.75%), retenciones reales de ISR de Planilla (Decreto 10: exento hasta $550) y 10% de Sujetos Excluidos (DTE-14).' },
      { n: 3, title: 'Confirma la separación tributaria F-07 vs. F-14 (Normativa MH 2026)', desc: 'La Retención 1% IVA sufrida en CCF se descuenta exclusivamente en el F-07 (IVA), mientras el F-14 agrupa únicamente obligaciones de Impuesto Sobre la Renta.' },
      { n: 4, title: 'Descarga los 5 anexos oficiales DGII en 1 clic', desc: 'Desde las tarjetas superiores descargas en formato oficial ";" los archivos Anexo 1 (CCF), Anexo 2 (CF), Anexo 3 (Compras), Anexo 5 (FSE) y F-14 (Retenciones ISR).' }
    ],
    autoFlow: ['F-07: Débito − Crédito − Ret. 1%', 'F-14: Pago Cta + ISR Planilla + 10% FSE', '5 CSV oficiales DGII (;) en 1 clic'],
    pitfall: 'Tener mal configurado el Perfil Tributario (ej. Gran vs Mediano Contribuyente), pues de ese ajuste depende el cálculo automático de retención 1%.'
  },
  {
    id: 'lec-06',
    pageNum: 8,
    code: '06',
    title: 'Balanza de Comprobación, P&L y Balance General',
    subtitle: 'Cómo verificar el cuadre contable global y generar los estados financieros mensuales para Gerencia.',
    who: 'Contador Público y Gerencia General',
    route: 'Contabilidad › Balanza / Estados Financieros',
    color: '#0f766e',
    softBg: '#f0fdfa',
    screenId: 'acc_estados',
    steps: [
      { n: 1, title: 'Inspecciona cada cuenta en Balanza de Comprobación', desc: 'Muestra acumulados de Debe, Haber y Saldo Final por cuenta desde todas las líneas reales de journal_lines.' },
      { n: 2, title: 'Confirma el indicador verde de Cuadre Global', desc: 'Verifica que Total Debe = Total Haber con diferencia $0.00 antes de emitir reportes gerenciales o cerrar el período.' },
      { n: 3, title: 'Analiza el Estado de Resultados (P&L)', desc: 'Compara Ingresos (4101–4103), Costo de Ventas (5101) y Gastos Operativos (6101–6105) para obtener Utilidad Bruta y Utilidad Neta.' },
      { n: 4, title: 'Verifica la ecuación patrimonial en Balance General', desc: 'Confirma en pantalla que Activo Total = Pasivo + Patrimonio + Resultado del Ejercicio.' }
    ],
    autoFlow: ['Suma journal_lines por cuenta', 'Calcula Utilidad del Ejercicio', 'Valida Ecuación Patrimonial'],
    pitfall: 'Evaluar la Utilidad Bruta sin haber definido si el Costo de Ventas (5101) se llevará por asiento perpetuo en POS o mediante ajuste mensual (ver Checklist #1).'
  },
  {
    id: 'lec-07',
    pageNum: 9,
    code: '07',
    title: 'Integración con Finanzas: Remesas, Bancos y Planilla',
    subtitle: 'Cómo los cierres de caja, remesas bancarias cada 2 días y la planilla de sueldos alimentan Contabilidad sin retrabajo.',
    who: 'Contador, Tesorería y Gerencia',
    route: 'Finanzas › Bancos (Remesas / Conciliación) y Nómina',
    color: '#7c3aed',
    softBg: '#f5f3ff',
    screenId: 'acc_finanzas_bridge',
    steps: [
      { n: 1, title: 'Remesas de Caja agrupan cierres (ej. cada 2 días)', desc: 'Finanzas agrupa Efectivo + Cheques de los arqueos (separando tarjetas/transferencias) y registra la boleta bancaria. Eso asienta Debe 1102 / Haber 1101.' },
      { n: 2, title: 'Gerencia da Visto Bueno al Corte de Remesas', desc: 'En Gerencia → Corte y Remesas se audita Arqueado vs. Depositado al banco (los cajeros nunca ven saldos pendientes de remesar por control interno).' },
      { n: 3, title: 'Conciliación Bancaria filtra automáticamente la cuenta 1102', desc: 'Todos los depósitos, remesas, cobros CXC y pagos CXP vía banco aparecen listos para tildar contra el estado de cuenta bancario.' },
      { n: 4, title: 'Planilla, Préstamos y Comisiones se contabilizan solos', desc: 'Al emitir planilla se genera el asiento Debe 6103 / Haber 2105, 1103 y 1101/1102, respetando las tablas vigentes de ISSS, AFP e ISR.' }
    ],
    autoFlow: ['Remesa acredita 1102 vs 1101', 'Conciliación cruza líneas 1102', 'Planilla asienta 6103 y retenciones'],
    pitfall: 'Registrar un depósito de remesa manualmente en Libro Diario cuando ya fue ingresado en Finanzas → Remesas de Caja (duplicaría el saldo en 1102).'
  },
  {
    id: 'lec-08',
    pageNum: 10,
    code: '08',
    title: 'Centro Fiscal Hacienda (DTE), Cierre de Mes e IA',
    subtitle: 'Cómo controlar el ambiente MH v2.0 con PIN, cerrar el mes tributario para evitar cambios y usar el Asistente Contable IA.',
    who: 'Contador Público y Administrador',
    route: 'Contabilidad › Centro Fiscal / Cierre de Período',
    color: '#312e81',
    softBg: '#eef2ff',
    screenId: 'acc_mh_cierre',
    steps: [
      { n: 1, title: 'Controla el ambiente DTE v2.0 (Simulador, Pruebas o Producción)', desc: 'El motor DTE v2.0 ya incluye campo distrito (44 municipios), semáforo de plazo legal de invalidación (3 meses CF / 10 días hábiles CCF) y Evento de Retorno. Cambiar a Pruebas o Producción exige PIN.' },
      { n: 2, title: 'Usa el candado de Cierre del Mes Tributario', desc: 'Una vez presentados F-07 y F-14, cierra el período (ej. 2026-12) para bloquear cualquier partida manual, gasto de consumo o planilla en ese mes.' },
      { n: 3, title: 'Reapertura controlada solo para Administradores', desc: 'Si por rectificación se requiere reabrir un mes cerrado, únicamente un Administrador puede hacerlo quedando registro en la Bitácora de Auditoría.' },
      { n: 4, title: 'Apóyate en el Asistente Contable IA lateral', desc: 'El chat exclusivo de Contabilidad lee en vivo tus saldos de F-07, F-14 y Balanza para responder dudas de cuadre sin modificar ni alterar asientos.' }
    ],
    autoFlow: ['Protege Hacienda con PIN', 'Bloquea meses declarados', 'Asistente IA consulta saldos reales'],
    pitfall: 'Olvidar cerrar el período después de presentar las declaraciones mensuales al MH, dejando abierta la puerta a cambios accidentales en meses ya declarados.'
  }
];

const catalogRows = [
  ['1101', 'Efectivo y Equivalentes de Efectivo', 'Activo', 'Deudora', 'Ventas efectivo/cheque, caja general, pagos efectivo y contrapartida de remesas.'],
  ['1102', 'Bancos e Instituciones Financieras', 'Activo', 'Deudora', 'Ventas tarjeta/transf., remesas bancarias, cobros/pagos banco y conciliación.'],
  ['1103', 'Cuentas por Cobrar Clientes', 'Activo', 'Deudora', 'Ventas al crédito, ND, cobros CXC y (actualmente compartida) préstamos a empleados.'],
  ['1104', 'IVA Crédito Fiscal (13%)', 'Activo', 'Deudora', 'IVA 13% de compras CCF y facturas de servicios básicos con CCF (03).'],
  ['1105', 'Inventarios de Mercadería', 'Activo', 'Deudora', 'Base neta de compras de mercadería y devoluciones en NC proveedor.'],
  ['1201', 'Propiedad, Planta y Equipo', 'Activo', 'Deudora', 'Activos fijos y equipo (registro mediante partida manual).'],
  ['2101', 'Proveedores Locales C/P', 'Pasivo', 'Acreedora', 'Compras al crédito, servicios pendientes, pagos CXP y NC de proveedores.'],
  ['2102', 'IVA Débito Fiscal (13%)', 'Pasivo', 'Acreedora', 'IVA 13% de ventas CF/CCF y ND; reversado en Notas de Crédito (DTE-05).'],
  ['2103', 'Retenciones de IVA por Pagar (1%)', 'Pasivo', 'Acreedora', 'Cuenta reservada para retención 1% de IVA (ver Checklist #6).'],
  ['2104', 'Pago a Cuenta por Pagar', 'Pasivo', 'Acreedora', 'Provisión mensual de Pago a Cuenta de Renta (F-14).'],
  ['2105', 'Retención Renta por Pagar', 'Pasivo', 'Acreedora', 'Retenciones laborales de planilla (actualmente agrupa ISSS + AFP + ISR; Checklist #2).'],
  ['3101', 'Capital Social Capitalizado', 'Patrimonio', 'Acreedora', 'Capital inicial y aportes de socios (partida manual).'],
  ['3102', 'Reserva Legal Obligatoria', 'Patrimonio', 'Acreedora', 'Reserva legal anual (7% utilidades El Salvador — partida manual).'],
  ['3103', 'Utilidades Acumuladas', 'Patrimonio', 'Acreedora', 'Resultados acumulados de ejercicios anteriores.'],
  ['4101', 'Ventas de Mercadería Gravadas', 'Ingresos', 'Acreedora', 'Base gravada neta sin IVA de ventas POS, ND y reversión en NC.'],
  ['4102', 'Ventas de Mercadería Exentas', 'Ingresos', 'Acreedora', 'Ventas exentas de IVA.'],
  ['4103', 'Otros Ingresos Operacionales', 'Ingresos', 'Acreedora', 'Ingresos varios y otras deducciones/recuperaciones en planilla.'],
  ['5101', 'Costo de Ventas', 'Costos', 'Deudora', 'Costo de mercadería vendida y rebajas globales sobre compras (Checklist #1).'],
  ['6101', 'Gastos de Administración', 'Gastos', 'Deudora', 'Gastos administrativos, caja chica y servicios en categoría "Otros".'],
  ['6102', 'Gastos de Venta y Distribución', 'Gastos', 'Deudora', 'Comisiones/bonos pagados a vendedores y combustible de flota.'],
  ['6103', 'Sueldos y Prestaciones (Planilla)', 'Gastos', 'Deudora', 'Total de sueldos brutos contabilizados al emitir planilla.'],
  ['6104', 'Servicios Básicos', 'Gastos', 'Deudora', 'Energía eléctrica (Luz), Agua potable e Internet/Telefonía.'],
  ['6105', 'Arrendamientos y Alquileres', 'Gastos', 'Deudora', 'Alquiler de locales comerciales y bodegas.'],
];

const groupPillClass = {
  Activo: 'pill-activo',
  Pasivo: 'pill-pasivo',
  Patrimonio: 'pill-patrimonio',
  Ingresos: 'pill-ingresos',
  Costos: 'pill-costos',
  Gastos: 'pill-gastos',
};

const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Manual Visual de Contabilidad — ERP NEXWAY (Para Contador Público)</title>
  <style>
    @page {
      size: letter portrait;
      margin: 0;
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #cbd5e1;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    /* BARRA DE NAVEGACIÓN INTERACTIVA (SOLO EN PANTALLA WEB, OCULTA AL IMPRIMIR PDF) */
    .web-toolbar {
      position: sticky;
      top: 0;
      z-index: 999;
      background: #0f172a;
      color: #f8fafc;
      border-bottom: 1px solid #334155;
      padding: 8px 16px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      box-shadow: 0 4px 14px rgba(0,0,0,0.25);
    }
    .web-brand {
      font-size: 12px;
      font-weight: 900;
      display: flex;
      align-items: center;
      gap: 8px;
      color: #ffffff;
    }
    .web-brand span.dot {
      width: 22px; height: 22px; border-radius: 6px;
      background: linear-gradient(135deg, #4f46e5, #06b6d4);
      display: inline-flex; align-items: center; justify-content: center; font-weight: 900;
    }
    .web-nav {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      align-items: center;
    }
    .web-nav a {
      text-decoration: none;
      color: #cbd5e1;
      font-size: 11px;
      font-weight: 700;
      padding: 4px 9px;
      border-radius: 99px;
      background: #1e293b;
      border: 1px solid #334155;
      transition: all 0.15s;
    }
    .web-nav a:hover {
      background: #4f46e5;
      color: #ffffff;
      border-color: #6366f1;
    }
    .btn-print-pdf {
      background: linear-gradient(135deg, #10b981, #059669);
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 6px 13px;
      font-size: 11.5px;
      font-weight: 800;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      box-shadow: 0 2px 8px rgba(16,185,129,0.35);
    }
    .btn-print-pdf:hover { filter: brightness(1.08); }

    .pages-wrap {
      padding: 16px 0 32px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16px;
    }

    @media print {
      body { background: #ffffff; }
      .web-toolbar { display: none !important; }
      .pages-wrap { padding: 0; gap: 0; display: block; }
      .page { box-shadow: none !important; margin: 0 !important; }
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
      background: #ffffff;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.25);
    }
    .page:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    /* PORTADA */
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
      font-size: 26pt;
      font-weight: 900;
      line-height: 1.08;
      margin: 4mm 0 2.5mm 0;
      letter-spacing: -0.5px;
    }
    .cover-sub {
      font-size: 10.2pt;
      color: #cbd5e1;
      line-height: 1.45;
      max-width: 178mm;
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
      line-height: 1.32;
      display: block;
    }
    .index-box {
      background: rgba(15, 23, 42, 0.74);
      border: 1px solid rgba(148, 163, 184, 0.28);
      border-radius: 10px;
      padding: 3.8mm 4.5mm;
    }
    .index-title {
      font-size: 8.5pt;
      font-weight: 800;
      color: #93c5fd;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      margin: 0 0 2.8mm 0;
    }
    .index-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 1.6mm 5mm;
    }
    .idx-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 7.6pt;
      padding: 1.4mm 1.8mm;
      border-bottom: 1px dashed rgba(148, 163, 184, 0.24);
      gap: 6px;
      min-width: 0;
      overflow: hidden;
      text-decoration: none;
      color: #e2e8f0;
      border-radius: 4px;
    }
    .idx-item:hover { background: rgba(99,102,241,0.22); }
    .idx-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .idx-dot {
      width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0;
    }
    .idx-txt {
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #e2e8f0;
    }
    .idx-pg {
      font-weight: 800; color: #7dd3fc; white-space: nowrap;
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

    /* CONTENIDO Y LECCIONES */
    .content-pad {
      padding: 9.5mm 11.5mm 7.5mm 11.5mm;
      background: #ffffff;
      justify-content: space-between;
    }
    .banner-top {
      background: linear-gradient(135deg, #0f172a 0%, #312e81 100%);
      color: #ffffff;
      border-radius: 10px;
      padding: 4mm 5mm;
      margin-bottom: 3.5mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .banner-top h2 { margin: 0 0 1mm 0; font-size: 14.5pt; font-weight: 900; }
    .banner-top p { margin: 0; font-size: 8.3pt; color: #cbd5e1; }

    .day1-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 3mm;
      margin-bottom: 3.5mm;
    }
    .day1-card {
      border: 1.4px solid #e2e8f0;
      border-radius: 9px;
      padding: 3mm 3.6mm;
      background: #f8fafc;
    }
    .day1-card h3 {
      margin: 0 0 1.2mm 0;
      font-size: 9pt;
      font-weight: 800;
      color: #0f172a;
    }
    .day1-card p {
      margin: 0;
      font-size: 7.9pt;
      line-height: 1.4;
      color: #334155;
    }
    .pin-section {
      border: 1.4px solid #fcd34d;
      background: #fffbeb;
      border-radius: 9px;
      padding: 3mm 3.8mm;
      margin-bottom: 3.5mm;
    }
    .pin-section-title {
      font-size: 9pt; font-weight: 900; color: #92400e; margin: 0 0 2mm 0;
    }
    .pin-cards {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 2.5mm;
    }
    .pin-mini {
      background: #ffffff; border: 1px solid #fde68a; border-radius: 7px; padding: 2.2mm 2.8mm;
    }
    .pin-mini-title { font-size: 8pt; font-weight: 800; color: #78350f; margin-bottom: 0.8mm; }
    .pin-mini-desc { font-size: 7.3pt; color: #475569; line-height: 1.35; margin: 0; }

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
    .lh-left { min-width: 0; flex: 1; }
    .lh-kicker {
      font-size: 7.2pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.7px; opacity: 0.9; margin-bottom: 0.5mm;
    }
    .lh-title { margin: 0; font-size: 13.2pt; font-weight: 900; line-height: 1.15; }
    .lh-sub { margin: 1mm 0 0 0; font-size: 7.9pt; opacity: 0.94; line-height: 1.3; }
    .lh-badges { display: flex; flex-direction: column; align-items: flex-end; gap: 1.2mm; flex-shrink: 0; }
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
      font-size: 8.8pt;
      font-weight: 900;
      color: #0f172a;
      margin: 0 0 2mm 0;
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
      width: 21px; height: 21px; border-radius: 50%;
      color: #ffffff; font-size: 9.2pt; font-weight: 900;
      display: flex; align-items: center; justify-content: center;
      flex-shrink: 0; margin-top: 1px;
      box-shadow: 0 2px 4px rgba(15, 23, 42, 0.2);
    }
    .step-body { flex: 1; }
    .step-body strong { display: block; font-size: 8.7pt; font-weight: 800; color: #0f172a; margin-bottom: 0.5mm; }
    .step-body span { display: block; font-size: 7.9pt; color: #334155; line-height: 1.38; }

    .bottom-strip {
      display: grid;
      grid-template-columns: 1.15fr 0.95fr;
      gap: 3mm;
      margin-top: 2.4mm;
      flex-shrink: 0;
    }
    .auto-box { border-radius: 8px; padding: 2.4mm 3mm; border: 1.2px solid #cbd5e1; }
    .auto-title { font-size: 7.7pt; font-weight: 900; color: #0f172a; margin: 0 0 1.5mm 0; }
    .auto-chain { display: flex; align-items: center; gap: 4px; }
    .auto-node {
      flex: 1; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px;
      padding: 1.4mm 1.8mm; font-size: 7pt; font-weight: 700; color: #1e293b; text-align: center; line-height: 1.24;
    }
    .auto-arrow { font-size: 8.8pt; font-weight: 900; color: #475569; flex-shrink: 0; }
    .pitfall-box {
      border-radius: 8px; padding: 2.4mm 3mm; background: #fffbeb; border: 1.2px solid #fcd34d;
    }
    .pitfall-title { font-size: 7.7pt; font-weight: 900; color: #92400e; margin: 0 0 0.8mm 0; }
    .pitfall-box p { margin: 0; font-size: 7.4pt; line-height: 1.34; color: #78350f; }

    .page-footer {
      margin-top: 2mm;
      padding-top: 1.5mm;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 7.2pt;
      color: #64748b;
      font-weight: 600;
      flex-shrink: 0;
    }

    /* TABLAS ANEXOS TÉCNICOS */
    .tech-tbl {
      width: 100%;
      border-collapse: collapse;
      font-size: 7.4pt;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
    }
    .tech-tbl th {
      background: #0f172a;
      color: #ffffff;
      text-align: left;
      padding: 1.8mm 2.4mm;
      font-size: 7pt;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    .tech-tbl td {
      padding: 1.45mm 2.3mm;
      border-bottom: 1px solid #e2e8f0;
      color: #1e293b;
      vertical-align: top;
      line-height: 1.3;
    }
    .tech-tbl tr:nth-child(even) td { background: #f8fafc; }

    .code-badge {
      font-family: Consolas, monospace; font-weight: 900; font-size: 7.6pt;
      background: #eef2ff; color: #3730a3; border: 1px solid #c7d2fe;
      padding: 0.5px 4px; border-radius: 4px; display: inline-block;
    }
    .pill { display: inline-block; padding: 1px 5px; border-radius: 99px; font-size: 6.8pt; font-weight: 800; white-space: nowrap; }
    .pill-activo { background: #dbeafe; color: #1d4ed8; }
    .pill-pasivo { background: #fef3c7; color: #b45309; }
    .pill-patrimonio { background: #f3e8ff; color: #7e22ce; }
    .pill-ingresos { background: #dcfce7; color: #15803d; }
    .pill-costos { background: #ffedd5; color: #c2410c; }
    .pill-gastos { background: #ffe4e6; color: #be123c; }

    .entry-d { display: block; color: #065f46; font-weight: 700; margin-bottom: 1px; }
    .entry-h { display: block; color: #9f1239; font-weight: 700; margin-bottom: 1px; }
    .tag-d { background: #d1fae5; color: #065f46; font-family: Consolas, monospace; font-weight: 900; font-size: 6.9pt; padding: 0 3px; border-radius: 3px; margin-right: 3px; }
    .tag-h { background: #ffe4e6; color: #9f1239; font-family: Consolas, monospace; font-weight: 900; font-size: 6.9pt; padding: 0 3px; border-radius: 3px; margin-right: 3px; }
    .sec-kicker { font-size: 7.8pt; font-weight: 900; color: #4338ca; text-transform: uppercase; letter-spacing: 0.4px; margin: 2.2mm 0 1mm; }

    .chk-label {
      display: inline-flex; align-items: center; gap: 4px; font-size: 7.2pt; font-weight: 800; color: #1e293b; cursor: pointer; margin-bottom: 2px;
    }
    .chk-label input { width: 11px; height: 11px; accent-color: #4f46e5; margin: 0; }
    .sign-box {
      margin-top: 3mm; border: 1.2px solid #cbd5e1; border-radius: 9px; padding: 3mm 4mm; background: #f8fafc;
    }
    .notes-area {
      width: 100%; height: 16mm; border: 1px dashed #94a3b8; border-radius: 6px; background: #ffffff;
      padding: 2mm; font-family: inherit; font-size: 7.8pt; resize: none;
    }
    .sign-grid {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; margin-top: 7mm; text-align: center;
    }
    .sign-grid div { border-top: 1px solid #475569; padding-top: 1.5mm; font-size: 7.3pt; font-weight: 700; color: #334155; }

    /* Estilos internos de tablas miniatura dentro de ventanas ERP */
    .mini-tbl { width: 100%; border-collapse: collapse; font-size: 5.9pt; color: #e2e8f0; }
    .mini-tbl th { text-align: left; color: #94a3b8; font-size: 5.3pt; padding: 1mm 1.2mm; border-bottom: 1px solid #1e293b; }
    .mini-tbl td { padding: 1mm 1.2mm; border-bottom: 1px solid rgba(30,41,59,0.7); }
    .chip-g { background: rgba(16,185,129,0.2); color: #34d399; padding: 0.5px 4px; border-radius: 4px; font-weight: 800; font-size: 5.4pt; }
    .chip-a { background: rgba(245,158,11,0.2); color: #fbbf24; padding: 0.5px 4px; border-radius: 4px; font-weight: 800; font-size: 5.4pt; }
    .chip-b { background: rgba(56,189,248,0.2); color: #38bdf8; padding: 0.5px 4px; border-radius: 4px; font-weight: 800; font-size: 5.4pt; }

    ${SCREEN_STYLES}
  </style>
</head>
<body>

  <!-- BARRA INTERACTIVA PARA NAVEGADOR WEB (SE OCULTA AL IMPRIMIR PDF) -->
  <div class="web-toolbar">
    <div class="web-brand">
      <span class="dot">N</span>
      <span>Manual Visual de Contabilidad · ERP-NEXWAY (Contador Público)</span>
    </div>
    <div class="web-nav">
      <a href="#portada">Portada</a>
      <a href="#arquitectura">Arquitectura</a>
      <a href="#lec-01">01 Diario</a>
      <a href="#lec-02">02 Auditoría</a>
      <a href="#lec-03">03 Consumos</a>
      <a href="#lec-04">04 Libros IVA</a>
      <a href="#lec-05">05 F-07/F-14</a>
      <a href="#lec-06">06 Estados Fin.</a>
      <a href="#lec-07">07 Remesas/Planilla</a>
      <a href="#lec-08">08 MH/Cierre</a>
      <a href="#catalogo">Catálogo</a>
      <a href="#partidas">Partidas</a>
      <a href="#checklist" style="background:#b45309; color:#fff; border-color:#f59e0b;">✓ Checklist</a>
      <button type="button" class="btn-print-pdf" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
    </div>
  </div>

  <div class="pages-wrap">

    <!-- ==================== PÁGINA 1: PORTADA VISUAL ==================== -->
    <section id="portada" class="page cover">
      <div>
        <span class="cover-pill">📘 Manual Visual Especializado · Módulo de Contabilidad (El Salvador)</span>
        <h1 class="cover-h1">Manual Visual Contable<br/>ERP-NEXWAY</h1>
        <p class="cover-sub">
          Guía ilustrada paso a paso para el <strong>Contador Público</strong>: recorre cada pantalla del módulo de Contabilidad siguiendo los pines numerados del <strong>1 al 4</strong>, audita el catálogo, revisa las partidas automáticas y marca tus recomendaciones en el Checklist final.
        </p>

        <div class="cover-promises">
          <div class="promise-box">
            <strong>🖥️ 8 Pantallas Ilustradas</strong>
            <span>Cada pestaña de Contabilidad muestra su interfaz real con pines numerados señalando botones, filtros y reportes.</span>
          </div>
          <div class="promise-box">
            <strong>📒 Partida Doble Real</strong>
            <span>Incluye el Catálogo de 21 cuentas vigentes y la matriz completa de cargos y abonos automáticos por módulo.</span>
          </div>
          <div class="promise-box">
            <strong>✅ Checklist para Dictamen</strong>
            <span>En la última página incluye 8 puntos técnicos clave con casillas para validar qué cambios desea aplicar.</span>
          </div>
        </div>
      </div>

      <div class="index-box">
        <div class="index-title">Índice Visual de Contabilidad (Clic para saltar en versión HTML)</div>
        <div class="index-grid">
          <a href="#arquitectura" class="idx-item">
            <div class="idx-left"><span class="idx-dot" style="background:#38bdf8;"></span><span class="idx-txt"><strong>00 ·</strong> Arquitectura Integrada y Reglas Contables</span></div>
            <span class="idx-pg">Pág. 2</span>
          </a>
          ${lessons
            .map(
              (l) => `
          <a href="#${l.id}" class="idx-item">
            <div class="idx-left"><span class="idx-dot" style="background:${l.color};"></span><span class="idx-txt"><strong>${l.code} ·</strong> ${l.title}</span></div>
            <span class="idx-pg">Pág. ${l.pageNum}</span>
          </a>`
            )
            .join('')}
          <a href="#catalogo" class="idx-item">
            <div class="idx-left"><span class="idx-dot" style="background:#0ea5e9;"></span><span class="idx-txt"><strong>Anexo A ·</strong> Catálogo Completo de 21 Cuentas Base</span></div>
            <span class="idx-pg">Pág. 11</span>
          </a>
          <a href="#partidas" class="idx-item">
            <div class="idx-left"><span class="idx-dot" style="background:#10b981;"></span><span class="idx-txt"><strong>Anexo B ·</strong> Matriz de Partidas Automáticas (Debe/Haber)</span></div>
            <span class="idx-pg">Pág. 12</span>
          </a>
          <a href="#checklist" class="idx-item">
            <div class="idx-left"><span class="idx-dot" style="background:#f59e0b;"></span><span class="idx-txt"><strong>Anexo C ·</strong> Checklist de Dictamen del Contador (8 Puntos)</span></div>
            <span class="idx-pg">Pág. 13</span>
          </a>
        </div>
      </div>

      <div class="cover-footer">
        <span><strong>ERP-NEXWAY</strong> · Edición de Revisión Contable y Tributaria (El Salvador — MH)</span>
        <span><strong>${TOTAL_PAGES} Páginas</strong> · 8 Pantallas Ilustradas + Anexos Técnicos</span>
      </div>
    </section>

    <!-- ==================== PÁGINA 2: ARQUITECTURA Y REGLAS CONTABLES ==================== -->
    <section id="arquitectura" class="page content-pad">
      <div>
        <div class="banner-top">
          <div>
            <h2>⚙️ Cómo Funciona la Contabilidad Integrada en ERP-NEXWAY</h2>
            <p>Visión general de dónde nacen los asientos automáticos, controles internos y el ciclo mensual.</p>
          </div>
          <div style="font-size:8pt; font-weight:800; background:rgba(255,255,255,0.14); padding:2mm 3.5mm; border-radius:8px;">
            Normativa MH · SV
          </div>
        </div>

        <div class="day1-grid">
          <div class="day1-card">
            <h3>🔄 1. Contabilidad en Tiempo Real (Sin Redigitar)</h3>
            <p>Cada factura en <strong>POS</strong>, compra en <strong>Bandeja DTE</strong>, cobro <strong>CXC</strong>, pago <strong>CXP</strong>, <strong>Remesa Bancaria</strong> o <strong>Planilla</strong> inserta automáticamente su partida doble en <code>journal</code> + <code>journal_lines</code>.</p>
          </div>
          <div class="day1-card">
            <h3>⚖️ 2. Cuadre Obligatorio al Centavo</h3>
            <p>Las partidas manuales validan <code>|Debe − Haber| &lt; $0.01</code> antes de guardar. Además, la pestaña <strong>Auditoría</strong> detecta al instante cualquier documento pendiente o descuadrado.</p>
          </div>
          <div class="day1-card">
            <h3>🧾 3. Libros de IVA y Servicios Integrados</h3>
            <p>Las facturas de <strong>Luz, Agua, Internet y Alquiler</strong> subidas como CCF (<code>.json</code> o manual) acreditan IVA <code>1104</code> y se integran automáticamente al <strong>Libro de Compras</strong> del mes.</p>
          </div>
          <div class="day1-card">
            <h3>🔒 4. Candado de Cierre Mensual Tributario</h3>
            <p>Al cerrar un período (ej. <code>2026-12</code>), el ERP bloquea nuevas partidas manuales, gastos de consumo y planillas en ese mes. Solo un Administrador puede reabrirlo con rastro en Bitácora.</p>
          </div>
        </div>

        <div class="pin-section">
          <div class="pin-section-title">🔐 Controles de Seguridad y Separación de Funciones</div>
          <div class="pin-cards">
            <div class="pin-mini">
              <div class="pin-mini-title">1. Ambiente Hacienda con PIN</div>
              <p class="pin-mini-desc">Cambiar de Simulador a <strong>Pruebas MH</strong> o <strong>Producción Oficial</strong> exige PIN interno para evitar envíos accidentales.</p>
            </div>
            <div class="pin-mini">
              <div class="pin-mini-title">2. Remesas Ocultas a Cajeros</div>
              <p class="pin-mini-desc">Los cajeros solo hacen arqueo diario. Los acumulados y remesas bancarias (cada 2 días) solo los ven <strong>Finanzas y Gerencia</strong>.</p>
            </div>
            <div class="pin-mini">
              <div class="pin-mini-title">3. Pagos CXP Protegidos</div>
              <p class="pin-mini-desc">Aprobar salidas de banco hacia proveedores exige PIN y registra automáticamente el comprobante <strong>EGR</strong> y su partida.</p>
            </div>
          </div>
        </div>

        <table class="tech-tbl">
          <thead>
            <tr>
              <th style="width:24%;">Momento del Ciclo</th>
              <th style="width:26%;">Pestaña a Usar</th>
              <th>Actividad Principal del Contador / Auxiliar</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>Diario (Automático)</strong></td><td>POS / Compras / Finanzas</td><td>Las áreas operativas facturan, compran y remesan; el Libro Diario recibe las partidas en vivo.</td></tr>
            <tr><td><strong>Diario / Semanal</strong></td><td>Contabilidad › Consumos</td><td>Subir <code>.json</code> DTE de Luz, Agua, Internet, Alquiler y Combustible (asiento + Libro de Compras).</td></tr>
            <tr><td><strong>Semanal / Pre-Cierre</strong></td><td>Contabilidad › Auditoría</td><td>Filtrar <code>PENDIENTE</code> / <code>DESCUADRADA</code> y verificar KPIs de IVA Débito (2102) vs Crédito (1104).</td></tr>
            <tr><td><strong>Mensual (Días 1–10)</strong></td><td>Libros IVA y F-07 / F-14</td><td>Exportar Ventas CF, Ventas CCF y Compras; revisar F-07, F-14 y conciliar Bancos <code>1102</code>.</td></tr>
            <tr><td><strong>Cierre de Mes</strong></td><td>Balanza, P&amp;L y Cierre</td><td>Validar <code>Debe = Haber</code>, entregar P&amp;L y Balance General a Gerencia y activar <strong>Cerrar Período</strong>.</td></tr>
          </tbody>
        </table>
      </div>

      <div class="page-footer">
        <span>ERP-NEXWAY · Manual Visual del Módulo de Contabilidad</span>
        <span>00 · Arquitectura Integrada y Ciclo Contable</span>
        <span>Página 2 de ${TOTAL_PAGES}</span>
      </div>
    </section>

    <!-- ==================== PÁGINAS 3 A 10: 8 LECCIONES CON PANTALLA ILUSTRADA ==================== -->
    ${lessons
      .map(
        (l) => `
    <section id="${l.id}" class="page lesson-page">
      <div>
        <div class="lesson-header" style="background: linear-gradient(135deg, ${l.color} 0%, #0f172a 145%);">
          <div class="lh-left">
            <div class="lh-kicker">Contabilidad · Lección ${l.code}</div>
            <h2 class="lh-title">${l.title}</h2>
            <p class="lh-sub">${l.subtitle}</p>
          </div>
          <div class="lh-badges">
            <span class="lh-badge">👤 Para: ${l.who}</span>
            <span class="lh-badge">🧭 Menú › ${l.route}</span>
          </div>
        </div>

        ${renderAccountingScreen(l.screenId, l.color)}

        <div class="steps-heading">
          <span style="background:${l.color}; color:#fff; padding:1.5px 7px; border-radius:5px; font-size:7.5pt;">PASO A PASO</span>
          Sigue los números marcados en la pantalla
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
            <div class="pitfall-title">⚠️ Qué cuidar / Punto de control</div>
            <p>${l.pitfall}</p>
          </div>
        </div>

        <div class="page-footer">
          <span>ERP-NEXWAY · Manual Visual del Módulo de Contabilidad</span>
          <span>Lección ${l.code} · ${l.title}</span>
          <span>Página ${l.pageNum} de ${TOTAL_PAGES}</span>
        </div>
      </div>
    </section>`
      )
      .join('\n')}

    <!-- ==================== PÁGINA 11: ANEXO A — CATÁLOGO DE CUENTAS ==================== -->
    <section id="catalogo" class="page content-pad">
      <div>
        <div class="banner-top" style="background: linear-gradient(135deg, #0284c7 0%, #0f172a 135%); margin-bottom:2.8mm; padding:3.5mm 4.5mm;">
          <div>
            <h2>📒 Anexo Técnico A · Catálogo de Cuentas Vigente (21 Cuentas)</h2>
            <p>Estructura actual en <code>DEFAULT_CATALOG</code> con grupo contable, naturaleza y alimentación automática.</p>
          </div>
          <div style="font-size:7.8pt; font-weight:800; background:rgba(255,255,255,0.16); padding:1.8mm 3mm; border-radius:7px;">
            Editable según dictamen
          </div>
        </div>

        <table class="tech-tbl">
          <thead>
            <tr>
              <th style="width:48px;">Cód.</th>
              <th style="width:180px;">Nombre de la Cuenta</th>
              <th style="width:66px;">Grupo</th>
              <th style="width:58px;">Naturaleza</th>
              <th>Uso y Alimentación Actual en ERP-NEXWAY</th>
            </tr>
          </thead>
          <tbody>
            ${catalogRows
              .map(
                ([code, name, grp, nat, use]) => `
            <tr>
              <td><span class="code-badge">${code}</span></td>
              <td><strong>${name}</strong></td>
              <td><span class="pill ${groupPillClass[grp]}">${grp}</span></td>
              <td>${nat}</td>
              <td>${use}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="page-footer">
        <span>ERP-NEXWAY · Manual Visual del Módulo de Contabilidad</span>
        <span>Anexo Técnico A · Catálogo de Cuentas</span>
        <span>Página 11 de ${TOTAL_PAGES}</span>
      </div>
    </section>

    <!-- ==================== PÁGINA 12: ANEXO B — MATRIZ DE PARTIDAS AUTOMÁTICAS ==================== -->
    <section id="partidas" class="page content-pad">
      <div>
        <div class="banner-top" style="background: linear-gradient(135deg, #059669 0%, #0f172a 135%); margin-bottom:2.5mm; padding:3.5mm 4.5mm;">
          <div>
            <h2>⚡ Anexo Técnico B · Matriz de Partidas Automáticas</h2>
            <p>Cargos (Debe) y Abonos (Haber) exactos que genera cada operación en el Libro Diario.</p>
          </div>
          <div style="font-size:7.8pt; font-weight:800; background:rgba(255,255,255,0.16); padding:1.8mm 3mm; border-radius:7px;">
            Partida Doble Real
          </div>
        </div>

        <div class="sec-kicker">A. Facturación / POS y Ajustes a Clientes (/billing)</div>
        <table class="tech-tbl">
          <thead><tr><th style="width:140px;">Operación</th><th style="width:190px;">Cuentas al DEBE</th><th style="width:190px;">Cuentas al HABER</th><th>Nota</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>Venta POS Contado</strong> (Efec./Cheque)</td>
              <td><span class="entry-d"><span class="tag-d">1101</span> Efectivo y Equivalentes (Total)</span></td>
              <td><span class="entry-h"><span class="tag-h">4101</span> Ventas Gravadas (Neto)</span><span class="entry-h"><span class="tag-h">2102</span> IVA Débito Fiscal (13%)</span></td>
              <td>Mixto prorratea Debe en 1101/1102/1103.</td>
            </tr>
            <tr>
              <td><strong>Venta POS Tarjeta / Transf.</strong></td>
              <td><span class="entry-d"><span class="tag-d">1102</span> Bancos Locales (Total)</span></td>
              <td><span class="entry-h"><span class="tag-h">4101</span> Ventas Gravadas (Neto)</span><span class="entry-h"><span class="tag-h">2102</span> IVA Débito Fiscal (13%)</span></td>
              <td>Va directo a Conciliación 1102.</td>
            </tr>
            <tr>
              <td><strong>Venta POS al Crédito</strong></td>
              <td><span class="entry-d"><span class="tag-d">1103</span> CXC Clientes (Total)</span></td>
              <td><span class="entry-h"><span class="tag-h">4101</span> Ventas Gravadas (Neto)</span><span class="entry-h"><span class="tag-h">2102</span> IVA Débito Fiscal (13%)</span></td>
              <td>Abre saldo en Finanzas CXC.</td>
            </tr>
            <tr>
              <td><strong>Nota de Crédito Cliente (05)</strong></td>
              <td><span class="entry-d"><span class="tag-d">4101</span> Ventas Gravadas (Neto)</span><span class="entry-d"><span class="tag-d">2102</span> IVA Débito Fiscal (13%)</span></td>
              <td><span class="entry-h"><span class="tag-h">1103</span> CXC ó <span class="tag-h">1101</span> Caja</span></td>
              <td>Reversa ingreso e IVA Débito.</td>
            </tr>
            <tr>
              <td><strong>Nota de Débito Cliente (06)</strong></td>
              <td><span class="entry-d"><span class="tag-d">1103</span> CXC Clientes (Total)</span></td>
              <td><span class="entry-h"><span class="tag-h">4101</span> Ventas (Neto) + <span class="tag-h">2102</span> IVA 13%</span></td>
              <td>Incrementa saldo por cobrar.</td>
            </tr>
          </tbody>
        </table>

        <div class="sec-kicker">B. Compras de Mercadería y Facturas de Consumo (/compras y /accounting)</div>
        <table class="tech-tbl">
          <thead><tr><th style="width:140px;">Operación</th><th style="width:190px;">Cuentas al DEBE</th><th style="width:190px;">Cuentas al HABER</th><th>Nota</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>Compra a Proveedor</strong></td>
              <td><span class="entry-d"><span class="tag-d">1105</span> Inventarios (Neto)</span><span class="entry-d"><span class="tag-d">1104</span> IVA Crédito Fiscal (13%)</span></td>
              <td><span class="entry-h"><span class="tag-h">2101</span> Proveedores ó <span class="tag-h">1102</span>/<span class="tag-h">1101</span></span></td>
              <td>Manual o desde Bandeja DTE (.json).</td>
            </tr>
            <tr>
              <td><strong>Nota de Crédito Proveedor</strong></td>
              <td><span class="entry-d"><span class="tag-d">2101</span> Proveedores Locales (Total)</span></td>
              <td><span class="entry-h"><span class="tag-h">1104</span> IVA Crédito (13%)</span><span class="entry-h"><span class="tag-h">1105</span> Inventarios (ó <span class="tag-h">5101</span>)</span></td>
              <td>Reduce deuda CXP e IVA Crédito.</td>
            </tr>
            <tr>
              <td><strong>Facturas de Consumo</strong> (Luz, Agua, Internet, Alquiler)</td>
              <td><span class="entry-d"><span class="tag-d">6104</span>/<span class="tag-d">6105</span>/<span class="tag-d">6102</span>/<span class="tag-d">6101</span> Gasto</span><span class="entry-d"><span class="tag-d">1104</span> IVA Crédito (si CCF 03)</span></td>
              <td><span class="entry-h"><span class="tag-h">1101</span> Caja / <span class="tag-h">1102</span> Banco / <span class="tag-h">2101</span> CXP</span></td>
              <td>Si es CCF 03 entra al Libro Compras.</td>
            </tr>
          </tbody>
        </table>

        <div class="sec-kicker">C. Tesorería, Remesas Bancarias y Nómina (/finanzas)</div>
        <table class="tech-tbl">
          <thead><tr><th style="width:140px;">Operación</th><th style="width:190px;">Cuentas al DEBE</th><th style="width:190px;">Cuentas al HABER</th><th>Nota</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>Cobro CXC / Pago CXP</strong></td>
              <td><span class="entry-d"><span class="tag-d">1101</span>/<span class="tag-d">1102</span> (Cobro CXC)</span><span class="entry-d"><span class="tag-d">2101</span> Proveedores (Pago CXP)</span></td>
              <td><span class="entry-h"><span class="tag-h">1103</span> CXC (Cobro)</span><span class="entry-h"><span class="tag-h">1101</span>/<span class="tag-h">1102</span> (Pago CXP)</span></td>
              <td>Genera recibo REC o egreso EGR.</td>
            </tr>
            <tr>
              <td><strong>Remesa Bancaria de Caja</strong></td>
              <td><span class="entry-d"><span class="tag-d">1102</span> Bancos — Cuenta Destino</span></td>
              <td><span class="entry-h"><span class="tag-h">1101</span> Caja General (Cierres)</span></td>
              <td>Acredita banco + revisión Gerencia.</td>
            </tr>
            <tr>
              <td><strong>Emisión de Planilla</strong></td>
              <td><span class="entry-d"><span class="tag-d">6103</span> Sueldos y Prestaciones</span></td>
              <td><span class="entry-h"><span class="tag-h">2105</span> ISSS/AFP/ISR · <span class="tag-h">1103</span> Prést.</span><span class="entry-h"><span class="tag-h">4103</span> Otros · <span class="tag-h">1101</span>/<span class="tag-h">1102</span> Neto</span></td>
              <td>Bloqueada si mes está cerrado.</td>
            </tr>
            <tr>
              <td><strong>Préstamo / Comisión Directa</strong></td>
              <td><span class="entry-d"><span class="tag-d">1103</span> Préstamo · <span class="tag-d">6102</span> Comisión</span></td>
              <td><span class="entry-h"><span class="tag-h">1101</span> Caja ó <span class="tag-h">1102</span> Bancos</span></td>
              <td>Abonos extra acreditan 1103.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="page-footer">
        <span>ERP-NEXWAY · Manual Visual del Módulo de Contabilidad</span>
        <span>Anexo Técnico B · Matriz de Partidas Automáticas</span>
        <span>Página 12 de ${TOTAL_PAGES}</span>
      </div>
    </section>

    <!-- ==================== PÁGINA 13: ANEXO C — CHECKLIST INTERACTIVO / IMPRIMIBLE ==================== -->
    <section id="checklist" class="page content-pad">
      <div>
        <div class="banner-top" style="background: linear-gradient(135deg, #b45309 0%, #0f172a 135%); margin-bottom:2.8mm; padding:3.5mm 4.5mm;">
          <div>
            <h2>✅ Anexo Técnico C · Checklist de Dictamen del Contador</h2>
            <p>8 puntos técnicos identificados en el sistema actual. Marca tu decisión (en HTML puedes tildar e imprimir).</p>
          </div>
          <div style="font-size:7.8pt; font-weight:800; background:rgba(255,255,255,0.16); padding:1.8mm 3mm; border-radius:7px;">
            Evaluación CPA
          </div>
        </div>

        <table class="tech-tbl">
          <thead>
            <tr>
              <th style="width:22px; text-align:center;">#</th>
              <th style="width:140px;">Tema / Cuenta</th>
              <th>Comportamiento Actual y Pregunta al Contador</th>
              <th style="width:128px;">Decisión</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="text-align:center; font-weight:900;">1</td>
              <td><strong>Costo de Ventas Auto</strong><br/><code>5101 / 1105</code></td>
              <td>Cada venta POS contabiliza ingreso e IVA, pero no genera la 2ª partida perpetua de Costo de Ventas (<code>Debe 5101 / Haber 1105</code>) desde el kárdex.</td>
              <td>
                <label class="chk-label"><input type="checkbox" /> Automático POS</label><br/>
                <label class="chk-label"><input type="checkbox" /> Mensual Manual</label>
              </td>
            </tr>
            <tr>
              <td style="text-align:center; font-weight:900;">2</td>
              <td><strong>Subcuentas Planilla</strong><br/><code>Cuenta 2105</code></td>
              <td>ISSS laboral (3%), AFP laboral (7.25%) e ISR retenido se acreditan juntos en <code>2105</code>. Se recomienda separar en 3 subcuentas independientes.</td>
              <td>
                <label class="chk-label"><input type="checkbox" /> Separar cuentas</label><br/>
                <label class="chk-label"><input type="checkbox" /> Dejar agrupada</label>
              </td>
            </tr>
            <tr>
              <td style="text-align:center; font-weight:900;">3</td>
              <td><strong>Cuota Patronal</strong><br/><code>ISSS 7.5% · AFP 8.75%</code></td>
              <td>Al emitir planilla no se provisiona automáticamente la cuota patronal (ISSS 7.5%, AFP 8.75%, INSAFORP 1%). ¿Activar partida automática?</td>
              <td>
                <label class="chk-label"><input type="checkbox" /> Activar auto</label><br/>
                <label class="chk-label"><input type="checkbox" /> Registro manual</label>
              </td>
            </tr>
            <tr>
              <td style="text-align:center; font-weight:900;">4</td>
              <td><strong>Préstamos Empleados</strong><br/><code>Cuenta 1103</code></td>
              <td>Los préstamos a colaboradores usan <code>1103 CXC Clientes</code>. Se recomienda crear <code>1106 CXC Empleados</code> para separar cartera comercial.</td>
              <td>
                <label class="chk-label"><input type="checkbox" /> Crear 1106</label><br/>
                <label class="chk-label"><input type="checkbox" /> Dejar en 1103</label>
              </td>
            </tr>
            <tr style="background:#ecfdf5 !important;">
              <td style="text-align:center; font-weight:900; color:#047857;">5</td>
              <td><strong style="color:#047857;">Fórmula F-07 vs F-14</strong><br/><span style="color:#065f46; font-weight:800;">✓ APLICADO MH 2026</span></td>
              <td><strong>Ya corregido en el sistema:</strong> Retención 1% IVA se acredita en <strong>F-07</strong>, y <strong>F-14</strong> suma Pago a Cuenta + ISR Planilla (Decreto 10 · exento $550) + 10% FSE.</td>
              <td>
                <label class="chk-label"><input type="checkbox" checked /> Aprobado CPA</label><br/>
                <label class="chk-label"><input type="checkbox" /> Ajustar tasa</label>
              </td>
            </tr>
            <tr>
              <td style="text-align:center; font-weight:900;">6</td>
              <td><strong>Asiento Ret. 1% en POS</strong><br/><code>Grandes Contrib.</code></td>
              <td>El POS calcula retención 1% en CCF ≥ $100 a Grandes Contribuyentes, pero la partida del Diario aún no separa la línea de <code>IVA Retenido 1%</code>.</td>
              <td>
                <label class="chk-label"><input type="checkbox" /> Sí separar</label><br/>
                <label class="chk-label"><input type="checkbox" /> No aplica</label>
              </td>
            </tr>
            <tr>
              <td style="text-align:center; font-weight:900;">7</td>
              <td><strong>Catálogo NIIF PYMES</strong><br/><code>21 cuentas base</code></td>
              <td>¿Conservar este catálogo base de 21 cuentas (4 dígitos) o habilitar editor libre de cuentas y subcuentas para cargar su catálogo NIIF?</td>
              <td>
                <label class="chk-label"><input type="checkbox" /> Editor NIIF</label><br/>
                <label class="chk-label"><input type="checkbox" /> Conservar base</label>
              </td>
            </tr>
            <tr style="background:#ecfdf5 !important;">
              <td style="text-align:center; font-weight:900; color:#047857;">8</td>
              <td><strong style="color:#047857;">Anexos CSV DGII + DTE 2.0</strong><br/><span style="color:#065f46; font-weight:800;">✓ APLICADO MH 2026</span></td>
              <td><strong>Ya implementado:</strong> 5 CSV oficiales (<code>;</code> sin encabezados) con los 4 códigos de Renta, Anexo 5 (DTE-14), <code>distrito</code> (44 mun.), plazos de invalidación y Evento de Retorno.</td>
              <td>
                <label class="chk-label"><input type="checkbox" checked /> Aprobado CPA</label><br/>
                <label class="chk-label"><input type="checkbox" /> Personalizar</label>
              </td>
            </tr>
          </tbody>
        </table>

        <div class="sign-box">
          <div style="font-size:8.2pt; font-weight:900; color:#0f172a; margin-bottom:1.5mm; text-transform:uppercase;">
            Observaciones Adicionales del Contador Público
          </div>
          <textarea class="notes-area" placeholder="Escribe aquí cuentas adicionales, políticas fiscales especiales (exentas, exportaciones, Sujeto Excluido DTE-14, percepciones) o cambios prioritarios..."></textarea>
          <div class="sign-grid">
            <div>Nombre y Firma del Contador Público</div>
            <div>Nº Inscripción CVPCPA / Sello</div>
            <div>Fecha de Revisión</div>
          </div>
        </div>
      </div>

      <div class="page-footer">
        <span>ERP-NEXWAY · Manual Visual del Módulo de Contabilidad</span>
        <span>Anexo Técnico C · Checklist de Validación Contable</span>
        <span>Página 13 de ${TOTAL_PAGES}</span>
      </div>
    </section>

  </div>
</body>
</html>`;

fs.mkdirSync(path.dirname(outHtmlPath), { recursive: true });
fs.writeFileSync(outHtmlPath, html, 'utf8');

const browserCandidates = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const browserExe = browserCandidates.find((p) => fs.existsSync(p));
if (!browserExe) {
  throw new Error('No se encontró Chrome ni Edge para generar el PDF.');
}

const fileUrl = `file:///${outHtmlPath.replace(/\\/g, '/')}`;
execFileSync(
  browserExe,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-pdf-header-footer',
    `--print-to-pdf=${outPdfPath}`,
    fileUrl,
  ],
  { stdio: 'inherit' }
);

const htmlStat = fs.statSync(outHtmlPath);
const pdfStat = fs.statSync(outPdfPath);
console.log(`Manual Visual HTML generado: ${outHtmlPath} (${(htmlStat.size / 1024).toFixed(1)} KB)`);
console.log(`Manual Visual PDF generado:  ${outPdfPath} (${(pdfStat.size / 1024).toFixed(1)} KB)`);
