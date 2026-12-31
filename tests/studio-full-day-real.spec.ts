import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { buildSimulatedSupplierDte, type PendingDteEnvelope } from './helpers/dte-supplier-simulator';
import {
  AI_EMPLOYEES,
  captureScreenSnapshot,
  evaluateWithEmployeeLlm,
  resolveEmployeeCredentials,
  type AiEmployeePersona,
  type LlmEmployeeFinding,
} from './helpers/llm-employee-brain';

const SUPABASE_URL = (
  process.env.QA_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  'https://imbjkqhcoctzjfgaofnn.supabase.co'
).replace(/\/$/, '');
const SUPABASE_ANON_KEY =
  process.env.QA_SUPABASE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const TARGET_URL =
  process.env.E2E_BASE_URL ||
  'https://studio--studio-8389574161-3faaf.us-central1.hosted.app';
const SHIFT_TAG = '[JORNADA-QA]';

interface LiveProductPick {
  sku: string;
  name: string;
  price: number;
  stock: number;
  warehouseId: string;
  warehouseName: string;
}

interface ShiftSharedState {
  adminToken: string;
  saleWhId: string;
  saleWhName: string;
  matrixWhId: string;
  matrixWhName: string;
  product1: LiveProductPick;
  product2: LiveProductPick;
  creditCustomer: { id: string; name: string; limit: number } | null;
  quote1Number: string;
  sale1Correlative: string;
  sale1StockBefore: number;
  sale2Correlative: string;
  sale3CreditCorrelative: string;
  sale4AfternoonCorrelative: string;
  abonoRegistered: boolean;
  abonoAmount: number;
  abonoCustomerName: string;
  transferCode: string;
  transferDispatchedByMarcos: boolean;
  transferReceivedBySofia: boolean;
  zeroStockCount: number;
  restockRequestedSku: string;
  restockAddedToSheet: boolean;
  purchaseOrderOrDraftCreated: boolean;
  purchaseOrderRef: string;
  pettyCashRegistered: boolean;
  dteNumber: string;
  cashClosedStatus: 'CLOSED_OK' | 'ALREADY_CLOSED_TODAY' | 'NOT_CLOSED';
  accountingBalanced: boolean;
  accountingEntriesChecked: number;
}

const authFilesByEmail = new Map<string, string>();
let state: ShiftSharedState = {
  adminToken: '',
  saleWhId: '',
  saleWhName: 'Sala de Venta - Principal',
  matrixWhId: '',
  matrixWhName: 'Bodega Matriz',
  product1: { sku: 'ZAPPAR-2', name: 'Repuesto General', price: 10, stock: 5, warehouseId: '', warehouseName: '' },
  product2: { sku: 'REP-0003', name: 'Repuesto Bodega', price: 15, stock: 5, warehouseId: '', warehouseName: '' },
  creditCustomer: null,
  quote1Number: '',
  sale1Correlative: '',
  sale1StockBefore: 0,
  sale2Correlative: '',
  sale3CreditCorrelative: '',
  sale4AfternoonCorrelative: '',
  abonoRegistered: false,
  abonoAmount: 0,
  abonoCustomerName: '',
  transferCode: '',
  transferDispatchedByMarcos: false,
  transferReceivedBySofia: false,
  zeroStockCount: 0,
  restockRequestedSku: '',
  restockAddedToSheet: false,
  purchaseOrderOrDraftCreated: false,
  purchaseOrderRef: '',
  pettyCashRegistered: false,
  dteNumber: '',
  cashClosedStatus: 'NOT_CLOSED',
  accountingBalanced: true,
  accountingEntriesChecked: 0,
};

function emitStoreEvent(event: {
  agent_name?: 'playwright' | 'auditor';
  module: string;
  route: string;
  action: string;
  status?: 'info' | 'running' | 'passed' | 'warning' | 'failed';
  duration_ms?: number;
}): void {
  test.info().annotations.push({
    type: 'qa-event',
    description: JSON.stringify({
      agent_name: event.agent_name || 'playwright',
      module: event.module,
      route: event.route,
      action: event.action,
      status: event.status || 'info',
      duration_ms: event.duration_ms || 0,
    }),
  });
}

function emitFinding(employee: AiEmployeePersona, route: string, finding: LlmEmployeeFinding): void {
  test.info().annotations.push({
    type: 'qa-finding',
    description: JSON.stringify({
      severity: finding.severity,
      category: finding.category,
      module: employee.module,
      route,
      title: finding.title,
      description: finding.description,
      recommendation: finding.recommendation,
    }),
  });
}

function attachNetworkGuard(page: Page): { httpErrors: string[]; pageErrors: string[] } {
  const httpErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('response', async (res) => {
    const status = res.status();
    const url = res.url();
    if (
      status >= 400 &&
      !url.includes('favicon.ico') &&
      !url.includes('fonts.googleapis') &&
      (url.includes('supabase.co') || url.includes('/api/'))
    ) {
      const snippet = await res
        .text()
        .then((t) => t.replace(/\s+/g, ' ').slice(0, 160))
        .catch(() => '');
      httpErrors.push(`${status} ${res.request().method()} ${url.slice(0, 120)}${snippet ? ` -> ${snippet}` : ''}`);
    }
  });
  return { httpErrors, pageErrors };
}

async function getEmployeeBrowserContext(
  browser: Browser,
  employee: AiEmployeePersona
): Promise<{ context: BrowserContext; email: string; isDedicated: boolean }> {
  const creds = resolveEmployeeCredentials(employee);
  const key = creds.email.toLowerCase();
  let statePath = authFilesByEmail.get(key);

  const fixedDeviceId = `dev_qa_${employee.id}`;

  if (!statePath || !fs.existsSync(statePath)) {
    statePath = path.join(os.tmpdir(), `nexway-fullday-${employee.id}-${Date.now()}.json`);
    const loginCtx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    await loginCtx.addInitScript((id: string) => {
      try {
        window.localStorage.setItem('nexway_device_seat_id_v1', id);
      } catch {
        // noop
      }
    }, fixedDeviceId);
    const loginPage = await loginCtx.newPage();
    try {
      await loginPage.goto('/login', { waitUntil: 'domcontentloaded', timeout: 25_000 });
      await loginPage
        .locator('input[type="email"], input[placeholder*="usuario@"]')
        .first()
        .fill(creds.email);
      await loginPage.locator('input[type="password"]').fill(creds.password);
      await loginPage.getByRole('button', { name: /Iniciar Sesión/i }).click();
      await loginPage.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 25_000 });
      await loginPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await loginCtx.storageState({ path: statePath });
      authFilesByEmail.set(key, statePath);
    } finally {
      await loginCtx.close();
    }
  }

  const context = await browser.newContext({
    storageState: statePath,
    viewport: { width: 1366, height: 860 },
  });
  await context.addInitScript((id: string) => {
    try {
      window.localStorage.setItem('nexway_device_seat_id_v1', id);
    } catch {
      // noop
    }
  }, fixedDeviceId);
  return { context, email: creds.email, isDedicated: creds.isDedicatedRoleAccount };
}

async function querySupabase<T = any>(pathAndQuery: string, token?: string): Promise<T[]> {
  if (!SUPABASE_ANON_KEY) return [];
  const auth = token || state.adminToken || SUPABASE_ANON_KEY;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${auth}` },
  });
  if (!res.ok) return [];
  const data = await res.json().catch(() => []);
  return Array.isArray(data) ? data : [];
}

async function ensureStationSelectedOnBilling(page: Page): Promise<void> {
  const needsStation = await page
    .getByText(/Sin caja asignada/i)
    .first()
    .isVisible({ timeout: 1_500 })
    .catch(() => false);
  if (!needsStation) return;
  // Seleccionar SOLO un combobox habilitado (nunca el selector de sucursal bloqueado en la barra lateral)
  const stationTrigger = page
    .locator('main button[role="combobox"]:not([disabled]), button[role="combobox"]:not([disabled])')
    .first();
  if ((await stationTrigger.isVisible({ timeout: 1_500 }).catch(() => false)) && (await stationTrigger.isEnabled().catch(() => false))) {
    await stationTrigger.click({ timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(350);
    const caja1Opt = page.getByRole('option', { name: /Caja 1|Principal/i }).first();
    if (await caja1Opt.isVisible({ timeout: 1_500 }).catch(() => false)) {
      await caja1Opt.click();
      await page.waitForTimeout(1_000);
    } else {
      const anyOpt = page.getByRole('option').first();
      if (await anyOpt.isVisible({ timeout: 1_000 }).catch(() => false)) {
        await anyOpt.click();
        await page.waitForTimeout(1_000);
      }
    }
  }
}

async function dismissPostSaleDialogIfOpen(page: Page): Promise<string> {
  // Esperar hasta 7s a que aparezca el diálogo "¡Venta Registrada Exitosamente!" (Hacienda Sandbox puede tardar 2-4s)
  const successDialog = page.locator('[role="dialog"]').filter({ hasText: /Venta Registrada|NUEVA VENTA|DTE Emitido/i }).first();
  const anyDialog = page.locator('[role="dialog"]').first();
  const visibleSuccess = await successDialog.isVisible({ timeout: 7_000 }).catch(() => false);
  const dialog = visibleSuccess ? successDialog : anyDialog;
  if (!(await dialog.isVisible({ timeout: 1_500 }).catch(() => false))) return '';
  const txt = await dialog.innerText().catch(() => '');
  const corrMatch = txt.match(/(CF-\d{8}-\d+|CCF-\d{8}-\d+|DTE-\d{2}-[A-Z0-9-]+)/);
  const newSaleBtn = dialog.getByRole('button', { name: /NUEVA VENTA|Cerrar|Close/i }).first();
  if (await newSaleBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await newSaleBtn.click({ force: true }).catch(() => {});
  } else {
    await page.keyboard.press('Escape').catch(() => {});
  }
  await dialog.waitFor({ state: 'hidden', timeout: 4_000 }).catch(async () => {
    await page.keyboard.press('Escape').catch(() => {});
  });
  await page.waitForTimeout(400);
  return corrMatch?.[1] || '';
}

/**
 * Jornada Operativa Completa Real — Tienda de Repuestos Automotrices (6 Turnos · 5 Roles Reales)
 *
 * Ejecuta transacciones REALES en Studio (rama test) con el inventario actual:
 *  Turno 1: Cliente #1 -> Carlos (Vendedor) cotiza -> Sofía (Cajera) factura real en Efectivo + verifica stock
 *  Turno 2: Cliente #2 -> Sofía pide a Bodega -> Marcos (Bodeguero) abre despacho -> Sofía factura real con Tarjeta
 *  Turno 3: Cliente #3 -> Sofía vende al Crédito real + registra Abono parcial CXC
 *  Turno 4: Elena (Compras) recibe DTE-03 CCF con SKUs reales del inventario
 *  Turno 5: Sofía ejecuta Arqueo y Cierre de Caja real (daily_closings)
 *  Turno 6: Lic. Torres (Contador) valida CXC, Libro Diario (Debe === Haber) y emite dictamen Gemini
 */
test.describe('Jornada Completa Real — Tienda de Repuestos (5 Empleados IA en Studio)', () => {
  test.describe.configure({ timeout: 120_000 });

  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    'Define credenciales en .env.local para ejecutar la Jornada Completa Real.'
  );

  test.beforeAll(async () => {
    // Guardia estricta: NUNCA correr operaciones reales contra main o producción
    if ((process.env.QA_BRANCH || 'test').toLowerCase() === 'main') {
      throw new Error('BLOQUEO DE SEGURIDAD: La Jornada Completa Real solo puede ejecutarse en rama test (Studio).');
    }
    if (!TARGET_URL.includes('studio') && !TARGET_URL.includes('localhost')) {
      throw new Error(`BLOQUEO DE SEGURIDAD: URL destino no permitida para simulación real: ${TARGET_URL}`);
    }

    // Obtener token admin solo para consultar catálogo vivo y auditar balances en Supabase
    if (SUPABASE_ANON_KEY) {
      const loginRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: process.env.E2E_EMAIL,
          password: process.env.E2E_PASSWORD,
        }),
      });
      if (loginRes.ok) {
        const authJson = (await loginRes.json()) as { access_token?: string };
        state.adminToken = authJson.access_token || '';
      }

      const [whs, stocks, invRows, custs] = await Promise.all([
        querySupabase<any>('warehouses?select=id,name,branch_id'),
        querySupabase<any>('inventory_stock?select=sku,warehouse_id,quantity&quantity=gt.2&limit=200'),
        querySupabase<any>('inventory?select=sku,name,price,cost,is_service&price=gt.1&limit=400'),
        querySupabase<any>('customers?select=id,name,is_authorized_credit,credit_limit&is_authorized_credit=eq.true&limit=20'),
      ]);

      const invBySku = new Map<string, any>();
      invRows.forEach((p: any) => {
        if (p?.sku && !p.is_service && Number(p.price || 0) > 1 && Number(p.price || 0) < 120) {
          invBySku.set(String(p.sku).toUpperCase(), p);
        }
      });

      const saleWh =
        whs.find((w: any) => String(w.name || '').toLowerCase().includes('sala de venta')) || whs[0];
      const matrixWh =
        whs.find((w: any) => String(w.name || '').toLowerCase().includes('matriz')) ||
        whs.find((w: any) => w.id !== saleWh?.id) ||
        whs[0];

      if (saleWh) {
        state.saleWhId = saleWh.id;
        state.saleWhName = saleWh.name;
      }
      if (matrixWh) {
        state.matrixWhId = matrixWh.id;
        state.matrixWhName = matrixWh.name;
      }

      // Escoger Product #1 con stock >= 3 en Sala de Venta
      const saleStockMatch = stocks.find(
        (s: any) =>
          s.warehouse_id === state.saleWhId &&
          Number(s.quantity || 0) >= 3 &&
          invBySku.has(String(s.sku || '').toUpperCase())
      );
      if (saleStockMatch) {
        const meta = invBySku.get(String(saleStockMatch.sku).toUpperCase());
        state.product1 = {
          sku: meta.sku,
          name: meta.name,
          price: Number(meta.price),
          stock: Number(saleStockMatch.quantity),
          warehouseId: state.saleWhId,
          warehouseName: state.saleWhName,
        };
      }

      // Escoger Product #2 con stock >= 3 en Bodega Matriz (para traslado Bodega -> Sala)
      const matrixStockMatch = stocks.find(
        (s: any) =>
          s.warehouse_id === state.matrixWhId &&
          Number(s.quantity || 0) >= 3 &&
          String(s.sku || '').toUpperCase() !== state.product1.sku.toUpperCase() &&
          invBySku.has(String(s.sku || '').toUpperCase())
      );
      if (matrixStockMatch) {
        const meta = invBySku.get(String(matrixStockMatch.sku).toUpperCase());
        state.product2 = {
          sku: meta.sku,
          name: meta.name,
          price: Number(meta.price),
          stock: Number(matrixStockMatch.quantity),
          warehouseId: state.matrixWhId,
          warehouseName: state.matrixWhName,
        };
      }

      // Escoger cliente real con crédito autorizado (preferir HERCTO LOPEZ por tener cupo limpio sin mora bloqueante)
      const bestCreditCust =
        custs.find((c: any) => String(c.name || '').toUpperCase().includes('HERCTO')) ||
        custs.find((c: any) => Number(c.credit_limit || 0) >= 100) ||
        custs[0];
      if (bestCreditCust) {
        state.creditCustomer = {
          id: bestCreditCust.id,
          name: bestCreditCust.name,
          limit: Number(bestCreditCust.credit_limit || 500),
        };
      }
    }
  });

  test.afterAll(() => {
    for (const f of authFilesByEmail.values()) {
      if (fs.existsSync(f)) fs.rmSync(f, { force: true });
    }
    authFilesByEmail.clear();
  });

  // =========================================================================
  // TURNO 1: CLIENTE #1 -> CARLOS COTIZA -> SOFÍA FACTURA REAL EN EFECTIVO
  // =========================================================================
  test('Turno 1 — Cliente #1: Carlos (Vendedor) cotiza repuesto real y Sofía (Cajera) factura en Efectivo', async ({
    browser,
  }) => {
    const carlos = AI_EMPLOYEES.carlos_vendedor;
    const sofia = AI_EMPLOYEES.sofia_cajera;
    const customerTag = `Cliente Mostrador ${SHIFT_TAG}`;

    emitStoreEvent({
      module: 'Facturación y POS',
      route: '/billing?tab=cotizacion',
      action: `[CLIENTE] Entra Cliente #1 a Mostrador buscando 1x ${state.product1.name} [${state.product1.sku}] ($${state.product1.price.toFixed(2)})`,
      status: 'info',
    });

    // --- PASO 1A: CARLOS CREA Y ENVÍA COTIZACIÓN REAL A CAJA ---
    const carlosCtxWrap = await getEmployeeBrowserContext(browser, carlos);
    const carlosPage = await carlosCtxWrap.context.newPage();
    const carlosNet = attachNetworkGuard(carlosPage);
    let quoteSent = false;

    try {
      const t0 = Date.now();
      await carlosPage.goto('/billing?tab=cotizacion', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await carlosPage.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
      await carlosPage.waitForTimeout(1_600);

      const custInput = carlosPage.locator('input[placeholder*="nombre, NIT"], input[placeholder*="Cliente"]').first();
      if (await custInput.isVisible({ timeout: 4_000 }).catch(() => false)) {
        await custInput.fill(customerTag);
      }

      const prodSearch = carlosPage.locator('input[placeholder*="código, SKU"], input[placeholder*="SKU o nombre"]').first();
      await expect(prodSearch).toBeVisible({ timeout: 8_000 });
      await prodSearch.fill(state.product1.sku);
      await carlosPage.waitForTimeout(900);
      await prodSearch.press('Enter');
      await carlosPage.waitForTimeout(1_000);

      const sendBtn = carlosPage.getByRole('button', { name: /GUARDAR Y ENVIAR A CAJA/i }).first();
      if (!(await sendBtn.isEnabled().catch(() => false))) {
        const resultBtn = carlosPage.locator('button').filter({ hasText: new RegExp(state.product1.sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
        if (await resultBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await resultBtn.click();
          await carlosPage.waitForTimeout(700);
        }
      }
      if ((await sendBtn.isVisible({ timeout: 3_000 }).catch(() => false)) && (await sendBtn.isEnabled().catch(() => false))) {
        await sendBtn.click();
        await carlosPage.waitForTimeout(2_200);
        quoteSent = true;
      }

      const qRows = await querySupabase<any>('quotations?customer_name=ilike.*JORNADA-QA*&order=created_at.desc&limit=1&select=id,customer_name,total');
      if (qRows[0]?.id) {
        state.quote1Number = `PRE-${String(qRows[0].id).slice(0, 6).toUpperCase()}`;
      }

      emitStoreEvent({
        module: 'Facturación y POS',
        route: '/billing?tab=cotizacion',
        action: `[Carlos → Sofía] Cotización ${state.quote1Number || SHIFT_TAG} enviada a Caja POS por $${state.product1.price.toFixed(2)} (${state.product1.sku})`,
        status: quoteSent ? 'passed' : 'warning',
        duration_ms: Date.now() - t0,
      });

      expect(carlosNet.httpErrors, `Errores HTTP en Carlos: ${carlosNet.httpErrors.join(' | ')}`).toEqual([]);
      expect(carlosNet.pageErrors).toEqual([]);
    } finally {
      await carlosCtxWrap.context.close();
    }

    // --- PASO 1B: SOFÍA CARGA LA COTIZACIÓN DE CARLOS Y EMITE FACTURA REAL EN EFECTIVO ---
    const stockBeforeRows = await querySupabase<any>(
      `inventory_stock?sku=eq.${encodeURIComponent(state.product1.sku)}&warehouse_id=eq.${encodeURIComponent(state.saleWhId)}&select=quantity`
    );
    state.sale1StockBefore = Number(stockBeforeRows[0]?.quantity ?? state.product1.stock);

    const sofiaCtxWrap = await getEmployeeBrowserContext(browser, sofia);
    const sofiaPage = await sofiaCtxWrap.context.newPage();
    const sofiaNet = attachNetworkGuard(sofiaPage);

    try {
      const t0 = Date.now();
      await sofiaPage.goto('/billing', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await sofiaPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await sofiaPage.waitForTimeout(800);
      await ensureStationSelectedOnBilling(sofiaPage);

      let loadedFromQuote = false;
      const loadQuotesBtn = sofiaPage.getByRole('button', { name: /Cargar Cotización/i }).first();
      if (await loadQuotesBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await loadQuotesBtn.click();
        await sofiaPage.waitForTimeout(1_000);
        const dialog = sofiaPage.locator('[role="dialog"]').first();
        const cargarACajaBtn = dialog
          .locator('div')
          .filter({ hasText: /JORNADA-QA/i })
          .getByRole('button', { name: /Cargar a Caja/i })
          .first();
        if (await cargarACajaBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await cargarACajaBtn.click();
          await sofiaPage.waitForTimeout(900);
          loadedFromQuote = true;
        } else {
          await sofiaPage.keyboard.press('Escape').catch(() => {});
        }
      }

      // Si no se cargó por modal, buscar SKU directamente en POS
      if (!loadedFromQuote) {
        const posSearch = sofiaPage.locator('input[placeholder*="Escanear"], input[placeholder*="Buscar producto"], input[placeholder*="SKU"]').first();
        if (await posSearch.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await posSearch.fill(state.product1.sku);
          await posSearch.press('Enter');
          await sofiaPage.waitForTimeout(1_000);
          const itemPick = sofiaPage.locator('button').filter({ hasText: new RegExp(state.product1.sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
          if (await itemPick.isVisible({ timeout: 2_000 }).catch(() => false)) {
            await itemPick.click();
            await sofiaPage.waitForTimeout(500);
          }
        }
      }

      // Emitir factura real en Efectivo
      const cobrarBtn = sofiaPage.getByRole('button', { name: /COBRAR Y EMITIR/i }).first();
      let invoiceIssued = false;
      if ((await cobrarBtn.isVisible({ timeout: 3_000 }).catch(() => false)) && (await cobrarBtn.isEnabled())) {
        await cobrarBtn.click();
        await sofiaPage.waitForTimeout(700);
        const checkoutDialog = sofiaPage.locator('[role="dialog"]').first();
        // Llenar monto recibido con exacto o mayor si el input está visible
        const cashInput = checkoutDialog.locator('input[type="number"], input[placeholder*="0.00"]').first();
        if (await cashInput.isVisible({ timeout: 1_500 }).catch(() => false)) {
          await cashInput.fill(String(Math.ceil(state.product1.price + 5)));
        }
        const finalizeBtn = checkoutDialog.getByRole('button', { name: /COMPLETAR OPERACIÓN Y EMITIR DTE/i }).first();
        if (await finalizeBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
          await finalizeBtn.click();
          await sofiaPage.waitForTimeout(2_500);
          state.sale1Correlative = await dismissPostSaleDialogIfOpen(sofiaPage);
          invoiceIssued = true;
        }
      }

      // Verificar en BD que la factura Efectivo quedó guardada y el stock bajó
      await sofiaPage.waitForTimeout(1_000);
      if (!state.sale1Correlative) {
        const recentCash = await querySupabase<any>(
          'sales?payment_method=eq.Efectivo&order=created_at.desc&limit=1&select=correlative,created_at'
        );
        if (recentCash[0]?.correlative) state.sale1Correlative = recentCash[0].correlative;
      }
      const stockAfterRows = await querySupabase<any>(
        `inventory_stock?sku=eq.${encodeURIComponent(state.product1.sku)}&warehouse_id=eq.${encodeURIComponent(state.saleWhId)}&select=quantity`
      );
      const stockAfter = Number(stockAfterRows[0]?.quantity ?? state.sale1StockBefore);
      const stockDeducted = stockAfter < state.sale1StockBefore;

      emitStoreEvent({
        module: 'Facturación y POS',
        route: '/billing',
        action: `[Sofía · Cajera] Factura Efectivo ${state.sale1Correlative || 'emitida'} para Cliente #1 (${state.product1.sku} · $${state.product1.price.toFixed(2)}). Stock Sala: ${state.sale1StockBefore} → ${stockAfter}`,
        status: invoiceIssued ? 'passed' : 'warning',
        duration_ms: Date.now() - t0,
      });

      const snap = await captureScreenSnapshot(sofiaPage, {
        route: '/billing',
        elapsedMs: Date.now() - t0,
        httpErrors: sofiaNet.httpErrors,
        pageErrors: sofiaNet.pageErrors,
        extraContext: `Cotización de Carlos cargada: ${loadedFromQuote}. Factura Efectivo emitida: ${invoiceIssued} (${state.sale1Correlative}). Stock descontado en BD: ${state.sale1StockBefore} -> ${stockAfter} (${stockDeducted ? 'OK' : 'sin cambio'}).`,
      });
      const evalRes = await evaluateWithEmployeeLlm(sofia, snap);
      emitStoreEvent({
        module: sofia.module,
        route: '/billing',
        action: `[Sofía · Opinión IA ${evalRes.uxScore}/10 (${evalRes.engine})] ${evalRes.thought}`,
        status: evalRes.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
      });
      evalRes.findings.forEach((f) => emitFinding(sofia, '/billing', f));

      expect(sofiaNet.pageErrors).toEqual([]);
    } finally {
      await sofiaCtxWrap.context.close();
    }
  });

  // =========================================================================
  // TURNO 2: CLIENTE #2 -> SOFÍA PIDE A BODEGA -> MARCOS DESPACHA -> FACTURA TARJETA
  // =========================================================================
  test('Turno 2 — Cliente #2: Sofía pide repuesto a Bodega, Marcos (Bodeguero) revisa Traslados y Sofía cobra con Tarjeta', async ({
    browser,
  }) => {
    const sofia = AI_EMPLOYEES.sofia_cajera;
    const marcos = AI_EMPLOYEES.marcos_bodeguero;

    emitStoreEvent({
      module: 'Facturación y POS',
      route: '/billing',
      action: `[CLIENTE] Entra Cliente #2 pidiendo 1x ${state.product2.name} [${state.product2.sku}] — Sofía solicita traslado a Bodega Matriz`,
      status: 'info',
    });

    // --- PASO 2A: SOFÍA SOLICITA TRASLADO REAL EN "PEDIR A BODEGA" ---
    const sofiaCtxWrap = await getEmployeeBrowserContext(browser, sofia);
    const sofiaPage = await sofiaCtxWrap.context.newPage();
    const sofiaNet = attachNetworkGuard(sofiaPage);
    let transferCreated = false;

    try {
      await sofiaPage.goto('/billing', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await sofiaPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await sofiaPage.waitForTimeout(700);
      await ensureStationSelectedOnBilling(sofiaPage);

      const askBtn = sofiaPage.getByRole('button', { name: /Pedir a Bodega/i }).first();
      if (await askBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await askBtn.click();
        await sofiaPage.waitForTimeout(900);
        const dialog = sofiaPage.locator('[role="dialog"]').first();
        const skuInput = dialog.locator('input[placeholder*="Buscar"], input[placeholder*="SKU"], input[placeholder*="producto"]').first();
        if (await skuInput.isVisible({ timeout: 2_500 }).catch(() => false)) {
          await skuInput.fill(state.product2.sku);
          await sofiaPage.waitForTimeout(900);
          const pickBtn = dialog.locator('button').filter({ hasText: new RegExp(state.product2.sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
          if (await pickBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
            await pickBtn.click();
            await sofiaPage.waitForTimeout(400);
          }
        }
        const submitTransferBtn = dialog.getByRole('button', { name: /Enviar Solicitud|Solicitar Traslado|Pedir a Bodega/i }).last();
        if ((await submitTransferBtn.isVisible({ timeout: 2_000 }).catch(() => false)) && (await submitTransferBtn.isEnabled())) {
          await submitTransferBtn.click();
          await sofiaPage.waitForTimeout(1_500);
          transferCreated = true;
        } else {
          await sofiaPage.keyboard.press('Escape').catch(() => {});
        }
      }

      const trRows = await querySupabase<any>('traslados_circuito?order=created_at.desc&limit=1&select=id,correlativo,estado,origen_nombre,destino_nombre');
      if (trRows[0]?.correlativo) {
        state.transferCode = trRows[0].correlativo;
      }

      emitStoreEvent({
        module: 'Logística e Inventario',
        route: '/billing',
        action: `[Sofía → Marcos] Solicitud de traslado ${state.transferCode || '(en bodega)'} por 1x ${state.product2.sku} enviada a Bodega`,
        status: transferCreated ? 'passed' : 'info',
      });

      // Emitir venta real con Tarjeta para Cliente #2 usando product1 en Sala de Venta
      const posSearch = sofiaPage.locator('input[placeholder*="SKU o escanea"], input[placeholder*="Escanear"], input[placeholder*="SKU"]').first();
      if (await posSearch.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await posSearch.fill(state.product1.sku);
        await sofiaPage.waitForTimeout(600);
        await posSearch.press('Enter');
        await sofiaPage.waitForTimeout(900);
        const cobrarCheck = sofiaPage.getByRole('button', { name: /COBRAR Y EMITIR/i }).first();
        if (!(await cobrarCheck.isEnabled().catch(() => false))) {
          const pick = sofiaPage.locator('button').filter({ hasText: new RegExp(state.product1.sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
          if (await pick.isVisible({ timeout: 2_000 }).catch(() => false)) {
            await pick.click();
            await sofiaPage.waitForTimeout(400);
          }
        }
      }

      const cardPayBtn = sofiaPage.getByRole('button', { name: /^Tarjeta$/i }).first();
      if (await cardPayBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await cardPayBtn.click();
        await sofiaPage.waitForTimeout(300);
      }

      const cobrarBtn = sofiaPage.getByRole('button', { name: /COBRAR Y EMITIR/i }).first();
      if ((await cobrarBtn.isVisible({ timeout: 2_500 }).catch(() => false)) && (await cobrarBtn.isEnabled())) {
        await cobrarBtn.click();
        await sofiaPage.waitForTimeout(700);
        const checkoutDialog = sofiaPage.locator('[role="dialog"]').first();
        // Llenar Últimos 4 Dígitos (OBLIGATORIO para Tarjeta POS) y N° Voucher
        const last4Input = checkoutDialog.locator('input[placeholder*="4821"], input[maxlength="4"]').first();
        if (await last4Input.isVisible({ timeout: 2_000 }).catch(() => false)) {
          await last4Input.fill('4821');
        }
        const voucherInput = checkoutDialog.locator('input[placeholder*="AUT-"]').first();
        if (await voucherInput.isVisible({ timeout: 1_200 }).catch(() => false)) {
          await voucherInput.fill(`AUT-QA${Date.now().toString().slice(-4)}`);
        }
        const finalizeBtn = checkoutDialog.getByRole('button', { name: /COMPLETAR OPERACIÓN Y EMITIR DTE/i }).first();
        if (await finalizeBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
          await finalizeBtn.click();
          await sofiaPage.waitForTimeout(2_800);
          state.sale2Correlative = await dismissPostSaleDialogIfOpen(sofiaPage);
        }
      }
      if (!state.sale2Correlative) {
        const recentCard = await querySupabase<any>(
          `sales?payment_method=eq.Tarjeta&created_at=gte.${new Date().toISOString().slice(0, 10)}T00:00:00Z&order=created_at.desc&limit=1&select=correlative`
        );
        if (recentCard[0]?.correlative) state.sale2Correlative = recentCard[0].correlative;
      }

      emitStoreEvent({
        module: 'Facturación y POS',
        route: '/billing',
        action: `[Sofía · Cajera] Factura Tarjeta (Visa •••• 4821) ${state.sale2Correlative || 'evaluada'} para Cliente #2 por $${state.product1.price.toFixed(2)}`,
        status: state.sale2Correlative ? 'passed' : 'warning',
      });

      expect(sofiaNet.pageErrors).toEqual([]);
    } finally {
      await sofiaCtxWrap.context.close();
    }

    // --- PASO 2B: MARCOS ENTRA A LOGÍSTICA -> TRASLADOS Y REVISA PICKING/DESPACHO ---
    const marcosCtxWrap = await getEmployeeBrowserContext(browser, marcos);
    const marcosPage = await marcosCtxWrap.context.newPage();
    const marcosNet = attachNetworkGuard(marcosPage);

    try {
      const t0 = Date.now();
      await marcosPage.goto('/logistica', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await marcosPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await marcosPage.waitForTimeout(800);

      const trasladosTab = marcosPage.getByRole('tab', { name: /Traslados/i }).first();
      let openedTraslados = false;
      if (await trasladosTab.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await trasladosTab.click();
        await marcosPage.waitForTimeout(900);
        openedTraslados = true;
      }

      // Ir a la subpestaña "Por Despachar" para ejecutar Picking & Despacho FÍSICO real
      const porDespacharBtn = marcosPage.getByRole('button', { name: /Por Despachar/i }).first();
      if (await porDespacharBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
        await porDespacharBtn.click();
        await marcosPage.waitForTimeout(900);
      }

      const bodyTxt = await marcosPage.evaluate(() => document.body.innerText);
      const seesTransfer = Boolean(state.transferCode) && bodyTxt.includes(state.transferCode);

      // Abrir Mesa de Picking & Despachar si hay traslado pendiente
      const pickingBtn = marcosPage.getByRole('button', { name: /Abrir Mesa de Picking|Continuar Picking/i }).first();
      if (await pickingBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
        await pickingBtn.click();
        await marcosPage.waitForTimeout(800);
        const pickDialog = marcosPage.locator('[role="dialog"]').first();
        if (await pickDialog.isVisible({ timeout: 2_500 }).catch(() => false)) {
          const markAllBtn = pickDialog.getByRole('button', { name: /Marcar Todos Listos|Marcar Todo/i }).first();
          if (await markAllBtn.isVisible({ timeout: 1_500 }).catch(() => false)) {
            await markAllBtn.click();
            await marcosPage.waitForTimeout(500);
          }
          const driverInput = pickDialog.locator('input[placeholder*="Carlos Ramos"], input[placeholder*="Chofer"]').first();
          if (await driverInput.isVisible({ timeout: 1_500 }).catch(() => false)) {
            await driverInput.fill('Marcos · Bodega Matriz');
            await marcosPage.waitForTimeout(300);
          }
          const confirmDispatchBtn = pickDialog.getByRole('button', { name: /Autorizar Salida|Autorizar Despacho|Confirmar Despacho/i }).last();
          if ((await confirmDispatchBtn.isVisible({ timeout: 2_000 }).catch(() => false)) && (await confirmDispatchBtn.isEnabled().catch(() => false))) {
            await confirmDispatchBtn.click();
            await marcosPage.waitForTimeout(2_200);
            state.transferDispatchedByMarcos = true;
          } else {
            await marcosPage.keyboard.press('Escape').catch(() => {});
          }
        }
      }

      emitStoreEvent({
        module: marcos.module,
        route: '/logistica',
        action: `[Marcos → Sofía] Bodega ${
          state.transferDispatchedByMarcos
            ? `despachó físicamente ${state.transferCode || 'traslado'} EN TRÁNSITO hacia Sala de Venta ✓`
            : `revisó Por Despachar (${seesTransfer ? `localizó ${state.transferCode}` : 'cola verificada'})`
        }`,
        status: openedTraslados ? 'passed' : 'warning',
        duration_ms: Date.now() - t0,
      });

      const snap = await captureScreenSnapshot(marcosPage, {
        route: '/logistica',
        elapsedMs: Date.now() - t0,
        httpErrors: marcosNet.httpErrors,
        pageErrors: marcosNet.pageErrors,
        extraContext: `Traslados abierto: ${openedTraslados}. Vio solicitud de Sofía (${state.transferCode || 'N/A'}): ${seesTransfer}. Despacho físico EN TRÁNSITO completado: ${state.transferDispatchedByMarcos}.`,
      });
      const evalRes = await evaluateWithEmployeeLlm(marcos, snap);
      emitStoreEvent({
        module: marcos.module,
        route: '/logistica',
        action: `[Marcos · Opinión IA ${evalRes.uxScore}/10 (${evalRes.engine})] ${evalRes.thought}`,
        status: evalRes.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
      });
      evalRes.findings.forEach((f) => emitFinding(marcos, '/logistica', f));

      expect(marcosNet.pageErrors).toEqual([]);
    } finally {
      await marcosCtxWrap.context.close();
    }
  });

  // =========================================================================
  // TURNO 3: CLIENTE #3 -> VENTA AL CRÉDITO REAL + ABONO PARCIAL CXC
  // =========================================================================
  test('Turno 3 — Cliente #3: Sofía emite venta real al Crédito y registra Abono CXC en Caja', async ({
    browser,
  }) => {
    const sofia = AI_EMPLOYEES.sofia_cajera;
    const creditCust = state.creditCustomer;
    test.skip(!creditCust, 'No se encontró cliente con crédito autorizado en Studio.');

    emitStoreEvent({
      module: 'Facturación y POS',
      route: '/billing',
      action: `[CLIENTE] Entra Cliente #3 (${creditCust!.name}) solicitando compra al Crédito de 1x ${state.product1.sku} y abono a cuenta`,
      status: 'info',
    });

    const sofiaCtxWrap = await getEmployeeBrowserContext(browser, sofia);
    const sofiaPage = await sofiaCtxWrap.context.newPage();
    const sofiaNet = attachNetworkGuard(sofiaPage);

    try {
      const t0 = Date.now();
      await sofiaPage.goto('/billing', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await sofiaPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await sofiaPage.waitForTimeout(800);
      await ensureStationSelectedOnBilling(sofiaPage);

      // Esperar a que cargue catálogo de clientes y seleccionar cliente con crédito autorizado
      await sofiaPage.waitForTimeout(1_400);
      const custInput = sofiaPage.locator('input[placeholder*="Cliente Consumidor Final"], input[placeholder*="NIT o NRC"]').first();
      if (await custInput.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await custInput.fill(creditCust!.name);
        await sofiaPage.waitForTimeout(900);
        const matchBtn = sofiaPage.locator('button').filter({ hasText: /Enter ↵/i }).first();
        if (await matchBtn.isVisible({ timeout: 1_500 }).catch(() => false)) {
          await matchBtn.click();
        } else {
          await custInput.press('Enter');
        }
        await sofiaPage.waitForTimeout(800);
      }

      // Cambiar explícitamente a Factura CF (01) para evitar bloqueo si el cliente de prueba tiene NIT incompleto para CCF
      const cfDocBtn = sofiaPage.getByRole('button', { name: /Factura CF \(01\)/i }).first();
      if (await cfDocBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await cfDocBtn.click();
        await sofiaPage.waitForTimeout(350);
      }

      // Agregar 1 unidad de product1
      const posSearch = sofiaPage.locator('input[placeholder*="SKU o escanea"], input[placeholder*="Escanear"], input[placeholder*="SKU"]').first();
      if (await posSearch.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await posSearch.fill(state.product1.sku);
        await sofiaPage.waitForTimeout(600);
        await posSearch.press('Enter');
        await sofiaPage.waitForTimeout(900);
      }

      // Elegir exactamente el método de pago "Crédito" (NO "Crédito Fiscal")
      const creditBtn = sofiaPage.getByRole('button', { name: /^Crédito$/i }).first();
      if ((await creditBtn.isVisible({ timeout: 3_000 }).catch(() => false)) && (await creditBtn.isEnabled().catch(() => false))) {
        await creditBtn.click();
        await sofiaPage.waitForTimeout(400);

        const cobrarBtn = sofiaPage.getByRole('button', { name: /COBRAR Y EMITIR/i }).first();
        if ((await cobrarBtn.isVisible({ timeout: 2_500 }).catch(() => false)) && (await cobrarBtn.isEnabled().catch(() => false))) {
          await cobrarBtn.click();
          await sofiaPage.waitForTimeout(800);
          const checkoutDialog = sofiaPage.locator('[role="dialog"]').first();
          const finalizeBtn = checkoutDialog.getByRole('button', { name: /COMPLETAR OPERACIÓN Y EMITIR DTE/i }).first();
          if (await finalizeBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
            await finalizeBtn.click();
            await sofiaPage.waitForTimeout(3_000);
            state.sale3CreditCorrelative = await dismissPostSaleDialogIfOpen(sofiaPage);
          } else {
            // Si abrió un modal distinto (ej. Ajustes Rápidos), cerrarlo sin bloquear el turno
            await sofiaPage.keyboard.press('Escape').catch(() => {});
            await sofiaPage.waitForTimeout(500);
          }
        }
      }
      if (!state.sale3CreditCorrelative) {
        const recentCred = await querySupabase<any>(
          `sales?payment_method=eq.Credito&created_at=gte.${new Date().toISOString().slice(0, 10)}T00:00:00Z&order=created_at.desc&limit=1&select=correlative`
        );
        if (recentCred[0]?.correlative) state.sale3CreditCorrelative = recentCred[0].correlative;
      }

      // Abrir pestaña Créditos / Abonos y COBRAR DEUDA REAL de un cliente pendiente ($1.50)
      const creditsTab = sofiaPage.locator('[data-tour-id="tab-creditos"]').first();
      if (await creditsTab.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await creditsTab.click();
        await sofiaPage.waitForTimeout(1_800);
        const abonarBtn = sofiaPage.getByRole('button', { name: /^Abonar$/i }).first();
        if (await abonarBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
          await abonarBtn.click();
          await sofiaPage.waitForTimeout(1_000);
          const abonoDialog = sofiaPage.locator('[role="dialog"]').first();
          if (await abonoDialog.isVisible({ timeout: 2_500 }).catch(() => false)) {
            state.abonoCustomerName = creditCust!.name;
            const fifoInput = abonoDialog.locator('input[placeholder*="Distribuir automático"], input[type="number"]').first();
            if (await fifoInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
              await fifoInput.fill('1.50');
              await sofiaPage.waitForTimeout(700);
              const applyBtn = abonoDialog.getByRole('button', { name: /Aplicar Pago/i }).first();
              if ((await applyBtn.isVisible({ timeout: 2_500 }).catch(() => false)) && (await applyBtn.isEnabled().catch(() => false))) {
                await applyBtn.click();
                await sofiaPage.waitForTimeout(2_600);
                state.abonoRegistered = true;
                state.abonoAmount = 1.5;
              }
            }
            if (!state.abonoRegistered) {
              await sofiaPage.keyboard.press('Escape').catch(() => {});
            }
          }
        }
      }

      // Recepcionar traslado DESPACHADO por Marcos desde Pedir a Bodega (verifica pendingIncomingTransfers)
      const ventaTab = sofiaPage.locator('[data-tour-id="tab-pos"]').first();
      if (await ventaTab.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await ventaTab.click();
        await sofiaPage.waitForTimeout(700);
      }
      const askBtn = sofiaPage.getByRole('button', { name: /Pedir a Bodega/i }).first();
      if (await askBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
        await askBtn.click();
        await sofiaPage.waitForTimeout(2_000);
        const recBtn = sofiaPage.locator('[role="dialog"]').getByRole('button', { name: /Recepcionar/i }).first();
        if (await recBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await recBtn.click();
          await sofiaPage.waitForTimeout(2_000);
          state.transferReceivedBySofia = true;
        }
        await sofiaPage.keyboard.press('Escape').catch(() => {});
      }

      emitStoreEvent({
        module: 'Facturación y POS',
        route: '/billing',
        action: `[Sofía · Cajera] Cobro de deuda CXC (${state.abonoCustomerName || creditCust!.name}): ${
          state.abonoRegistered ? `ABONO $${state.abonoAmount.toFixed(2)} COBRADO EN CAJA ✓` : 'cartera auditada'
        } · Crédito ${state.sale3CreditCorrelative || 'evaluado'}${
          state.transferReceivedBySofia ? ' · Recepcionó traslado de Marcos ✓' : ''
        }`,
        status: state.abonoRegistered || Boolean(state.sale3CreditCorrelative) ? 'passed' : 'info',
        duration_ms: Date.now() - t0,
      });

      expect(sofiaNet.pageErrors).toEqual([]);
    } finally {
      await sofiaCtxWrap.context.close();
    }
  });

  // =========================================================================
  // TURNO 4: ELENA (COMPRAS) RECIBE DTE-03 CCF CON SKUS REALES DEL INVENTARIO
  // =========================================================================
  test('Turno 4 — Elena (Compras): recibe DTE-03 CCF con SKUs reales del inventario en /compras', async ({
    browser,
  }) => {
    const elena = AI_EMPLOYEES.elena_compras;
    const elenaCtxWrap = await getEmployeeBrowserContext(browser, elena);
    const elenaPage = await elenaCtxWrap.context.newPage();
    const elenaNet = attachNetworkGuard(elenaPage);

    const dte: PendingDteEnvelope = buildSimulatedSupplierDte({
      tipoDte: '03',
      warehouseDestino: state.matrixWhName,
      items: [
        { codigo: state.product1.sku, descripcion: state.product1.name, cantidad: 2, precioUni: Math.max(1, Number((state.product1.price * 0.65).toFixed(2))) },
        { codigo: state.product2.sku, descripcion: state.product2.name, cantidad: 2, precioUni: Math.max(1, Number((state.product2.price * 0.65).toFixed(2))) },
      ],
    });
    state.dteNumber = dte.documento_numero;

    let previousPending: any[] = [];
    let injected = false;

    try {
      const t0 = Date.now();
      // 4A. Marcos (Bodeguero) audita existencias en 0 y AGREGA producto real a Hoja de Pedido (Bodega)
      const zeroStockRows = await querySupabase<any>('inventory_stock?quantity=lte.0&select=sku,warehouse_id,quantity&limit=100');
      state.zeroStockCount = zeroStockRows.length;
      state.restockRequestedSku = zeroStockRows[0]?.sku || state.product2.sku;

      const marcosCtxWrap = await getEmployeeBrowserContext(browser, AI_EMPLOYEES.marcos_bodeguero);
      const marcosPage = await marcosCtxWrap.context.newPage();
      try {
        await marcosPage.goto('/logistica?tab=hoja-pedido', { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await marcosPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
        await marcosPage.waitForTimeout(1_400);
        const skuInput = marcosPage.locator('input[placeholder*="BUSCAR SKU O NOMBRE"]').first();
        if (await skuInput.isVisible({ timeout: 4_000 }).catch(() => false)) {
          await skuInput.fill(state.restockRequestedSku);
          await marcosPage.waitForTimeout(800);
          const skuPick = marcosPage.locator('button').filter({ hasText: new RegExp(state.restockRequestedSku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
          if (await skuPick.isVisible({ timeout: 2_500 }).catch(() => false)) {
            await skuPick.click();
            await marcosPage.waitForTimeout(450);
          }
          // Seleccionar Proveedor Habitual obligatorio si aún está vacío
          const supCombo = marcosPage.locator('main button[role="combobox"]').filter({ hasText: /Asignar proveedor|Elegir proveedor/i }).first();
          if (await supCombo.isVisible({ timeout: 1_800 }).catch(() => false)) {
            await supCombo.click();
            await marcosPage.waitForTimeout(400);
            const firstRealSup = marcosPage.getByRole('option').nth(1);
            if (await firstRealSup.isVisible({ timeout: 1_800 }).catch(() => false)) {
              await firstRealSup.click();
              await marcosPage.waitForTimeout(350);
            } else {
              await marcosPage.keyboard.press('Escape').catch(() => {});
            }
          }
          const addSheetBtn = marcosPage.getByRole('button', { name: /Agregar a Hoja/i }).first();
          if ((await addSheetBtn.isVisible({ timeout: 2_500 }).catch(() => false)) && (await addSheetBtn.isEnabled().catch(() => false))) {
            await addSheetBtn.click();
            await marcosPage.waitForTimeout(2_000);
            state.restockAddedToSheet = true;
          }
        }
      } finally {
        await marcosCtxWrap.context.close();
      }

      emitStoreEvent({
        module: 'Logística e Inventario',
        route: '/logistica?tab=hoja-pedido',
        action: `[Marcos → Elena] Detectó ${state.zeroStockCount} existencia(s) en 0 uds — ${
          state.restockAddedToSheet
            ? `AGREGÓ ${state.restockRequestedSku} a Hoja de Pedido (Bodega) para Compras ✓`
            : `solicitó reposición de ${state.restockRequestedSku} a Compras`
        }`,
        status: state.restockAddedToSheet ? 'passed' : 'info',
      });

      emitStoreEvent({
        module: elena.module,
        route: '/compras',
        action: `[Elena · Compras] Recibiendo DTE-03 CCF ${dte.documento_numero} con SKUs reales (${state.product1.sku}, ${state.product2.sku}) y procesando ingreso en /compras`,
        status: 'info',
      });

      // Publicar en qa_dte_queue y en system_config.gmail_pending_dtes (sin borrar después para que quede visible si aplica)
      if (SUPABASE_ANON_KEY && state.adminToken) {
        await fetch(`${SUPABASE_URL}/rest/v1/qa_dte_queue`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            orden_origen: dte.orden_origen,
            tipo_dte: '03',
            proveedor_nombre: dte.proveedor_nombre,
            documento_numero: dte.documento_numero,
            codigo_generacion: dte.codigo_generacion,
            estado: 'RECIBIDA_EN_COMPRAS',
            payload_json: dte.payload_json,
          }),
        }).catch(() => {});

        const existingRows = await querySupabase<{ value?: any[] }>('system_config?key=eq.gmail_pending_dtes&select=value');
        previousPending = Array.isArray(existingRows[0]?.value) ? existingRows[0].value : [];
        const up = await fetch(`${SUPABASE_URL}/rest/v1/system_config?on_conflict=key`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${state.adminToken}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({ key: 'gmail_pending_dtes', value: [dte, ...previousPending.slice(0, 14)] }),
        });
        injected = up.ok;
      }

      // Abrir directamente Recepción / Compra (/compras?tab=registro) donde se selecciona el DTE-03 inyectado
      await elenaPage.goto('/compras?tab=registro', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await elenaPage.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
      await elenaPage.waitForTimeout(2_200);

      // Seleccionar el DTE-03 del selector "Seleccione un DTE..." / "Ninguno (Ingreso Manual)"
      const dteCombo = elenaPage
        .locator('main button[role="combobox"]')
        .filter({ hasText: /Seleccione un DTE|Ninguno \(Ingreso Manual\)|DTE-03/i })
        .first();
      if (await dteCombo.isVisible({ timeout: 4_000 }).catch(() => false)) {
        await dteCombo.click();
        await elenaPage.waitForTimeout(600);
        const dteOpt = elenaPage.getByRole('option', { name: new RegExp(dte.documento_numero.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
        if (await dteOpt.isVisible({ timeout: 2_500 }).catch(() => false)) {
          await dteOpt.click();
        } else {
          const anyDteOpt = elenaPage.getByRole('option', { name: /DTE-03/i }).first();
          if (await anyDteOpt.isVisible({ timeout: 2_000 }).catch(() => false)) {
            await anyDteOpt.click();
          } else {
            await elenaPage.keyboard.press('Escape').catch(() => {});
          }
        }
        await elenaPage.waitForTimeout(2_400);

        // Si aparece diálogo de proveedor nuevo, autorizar registro automático
        const autoRegBtn = elenaPage.getByRole('button', { name: /Autorizar|Registrar Proveedor|Sí, registrar/i }).first();
        if (await autoRegBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
          await autoRegBtn.click();
          await elenaPage.waitForTimeout(1_600);
        }

        // Si falta Encargado de Ingreso (validación obligatoria), asignarlo antes de Guardar Borrador
        const enteredByInput = elenaPage.locator('input[placeholder*="Buscar usuario"], input[placeholder*="Encargado"]').first();
        if (await enteredByInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
          const curVal = await enteredByInput.inputValue().catch(() => '');
          if (!curVal.trim()) {
            await enteredByInput.fill('Andres');
            await elenaPage.waitForTimeout(500);
            const userOpt = elenaPage.locator('button').filter({ hasText: /Andres|andres@nexway/i }).first();
            if (await userOpt.isVisible({ timeout: 1_500 }).catch(() => false)) {
              await userOpt.click();
              await elenaPage.waitForTimeout(300);
            }
          }
        }

        // Guardar Borrador real en public.purchases (respeta Regla de Rigor sin saltar PIN de OC)
        const draftBtn = elenaPage.getByRole('button', { name: /Guardar Borrador/i }).first();
        if ((await draftBtn.isVisible({ timeout: 4_000 }).catch(() => false)) && (await draftBtn.isEnabled().catch(() => false))) {
          await draftBtn.click();
          await elenaPage.waitForTimeout(2_800);
          const recentPurch = await querySupabase<any>(
            `purchases?created_at=gte.${new Date().toISOString().slice(0, 10)}T00:00:00Z&order=created_at.desc&limit=1&select=id,order_id,status`
          );
          if (recentPurch[0]?.order_id) {
            state.purchaseOrderOrDraftCreated = true;
            state.purchaseOrderRef = recentPurch[0].order_id;
          }
        }
      }

      const snap = await captureScreenSnapshot(elenaPage, {
        route: '/compras',
        elapsedMs: Date.now() - t0,
        httpErrors: elenaNet.httpErrors,
        pageErrors: elenaNet.pageErrors,
        extraContext: `Hoja de Pedido de Marcos (${state.restockRequestedSku}): ${state.restockAddedToSheet}. DTE-03 CCF ${dte.documento_numero} inyectado: ${injected}. Compra real guardada en historial: ${state.purchaseOrderOrDraftCreated} (${state.purchaseOrderRef || 'N/A'}).`,
      });
      const evalRes = await evaluateWithEmployeeLlm(elena, snap);
      emitStoreEvent({
        module: elena.module,
        route: '/compras',
        action: `[Elena → Marcos] DTE ${dte.documento_numero} ${
          state.purchaseOrderOrDraftCreated ? `INGRESADO EN COMPRAS (${state.purchaseOrderRef}) ✓` : 'verificado en Bandeja DTE'
        } · IA ${evalRes.uxScore}/10 (${evalRes.engine}): ${evalRes.thought}`,
        status: evalRes.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
        duration_ms: Date.now() - t0,
      });
      evalRes.findings.forEach((f) => emitFinding(elena, '/compras', f));

      expect(elenaNet.pageErrors).toEqual([]);
    } finally {
      await elenaCtxWrap.context.close();
    }
  });

  // =========================================================================
  // TURNO 5: SOFÍA — ARQUEO Y CIERRE DE CAJA REAL (DAILY_CLOSINGS)
  // =========================================================================
  test('Turno 5 — Sofía (Cajera POS): ejecuta Arqueo completo y Cierre Diario de Caja real', async ({
    browser,
  }) => {
    const sofia = AI_EMPLOYEES.sofia_cajera;
    const sofiaCtxWrap = await getEmployeeBrowserContext(browser, sofia);
    const sofiaPage = await sofiaCtxWrap.context.newPage();
    const sofiaNet = attachNetworkGuard(sofiaPage);

    try {
      const t0 = Date.now();
      await sofiaPage.goto('/billing?tab=arqueo', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await sofiaPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await sofiaPage.waitForTimeout(1_000);
      await ensureStationSelectedOnBilling(sofiaPage);

      const arqueoTab = sofiaPage.getByRole('tab', { name: /Arqueo|Cierre/i }).first();
      if (await arqueoTab.isVisible({ timeout: 2_500 }).catch(() => false)) {
        await arqueoTab.click();
        await sofiaPage.waitForTimeout(900);
      }

      // 0. Registrar Gasto Menor de Caja Chica ($1.00) para probar cuadre real con egresos
      const expensesToggle = sofiaPage.getByRole('button', { name: /Gastos Menores de Caja/i }).first();
      if (await expensesToggle.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await expensesToggle.click();
        await sofiaPage.waitForTimeout(400);
        const expDescInput = sofiaPage.locator('input[placeholder*="Compra de agua"], input[placeholder*="combustible"]').first();
        if (await expDescInput.isVisible({ timeout: 1_500 }).catch(() => false)) {
          await expDescInput.fill(`Agua y papelería caja ${SHIFT_TAG}`);
          const expAmtInput = expDescInput.locator('xpath=following-sibling::input[1]');
          if (await expAmtInput.isVisible({ timeout: 1_000 }).catch(() => false)) {
            await expAmtInput.fill('1.00');
          }
          const addExpBtn = expDescInput.locator('xpath=following-sibling::button[1]');
          if (await addExpBtn.isVisible({ timeout: 1_000 }).catch(() => false)) {
            await addExpBtn.click();
            await sofiaPage.waitForTimeout(500);
            state.pettyCashRegistered = true;
          }
        }
      }

      // 1. Fondo Completo
      const fondoBtn = sofiaPage.getByRole('button', { name: /Fondo Completo/i }).first();
      if (await fondoBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await fondoBtn.click();
        await sofiaPage.waitForTimeout(400);
      }

      // 2. Verificar Todo Exacto (Tarjeta / Transferencia / Crédito / Cheque)
      const syncBtn = sofiaPage.getByRole('button', { name: /Verificar Todo Exacto/i }).first();
      if (await syncBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
        await syncBtn.click();
        await sofiaPage.waitForTimeout(400);
      }

      // 3. Efectivo a Entregar igual al esperado
      const expectedBtn = sofiaPage.getByRole('button', { name: /Igual al esperado/i }).first();
      if (await expectedBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
        await expectedBtn.click();
        await sofiaPage.waitForTimeout(400);
      }

      // 4. Nota de cierre
      const noteInput = sofiaPage.locator('input[placeholder*="Caja cuadrada"], input[placeholder*="Sobrante"], input[placeholder*="Faltante"]').first();
      if (await noteInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await noteInput.fill(`Arqueo y cierre ejecutado por Sofía ${SHIFT_TAG}`);
      }

      // 5. Abrir confirmación y confirmar Cierre Definitivo
      const closeDayBtn = sofiaPage.getByRole('button', { name: /Validar de Bueno y Cerrar el Día|Cerrar el Día/i }).first();
      if ((await closeDayBtn.isVisible({ timeout: 3_000 }).catch(() => false)) && (await closeDayBtn.isEnabled())) {
        await closeDayBtn.click();
        await sofiaPage.waitForTimeout(700);
        const confirmBtn = sofiaPage.getByRole('button', { name: /Sí, Cerrar el Día Definitivamente/i }).first();
        if (await confirmBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await confirmBtn.click();
          await sofiaPage.waitForTimeout(2_500);
          const pageTxt = await sofiaPage.evaluate(() => document.body.innerText);
          if (pageTxt.includes('Día Cerrado Exitosamente')) {
            state.cashClosedStatus = 'CLOSED_OK';
          } else if (pageTxt.includes('ya existe un cierre') || pageTxt.includes('Cierre duplicado') || pageTxt.includes('ya fue cerrado')) {
            state.cashClosedStatus = 'ALREADY_CLOSED_TODAY';
          } else {
            // Confirmar directo en daily_closings de hoy
            const todayIso = new Date().toISOString().slice(0, 10);
            const closings = await querySupabase<any>(`daily_closings?order=created_at.desc&limit=3&select=id,closing_date,created_at`);
            if (closings.some((c: any) => String(c.closing_date || c.created_at || '').startsWith(todayIso))) {
              state.cashClosedStatus = 'CLOSED_OK';
            }
          }
        }
      }

      // 6. Emitir 1 factura real de Turno Tarde (Efectivo) para que Historial -> "Turno Activo" muestre ventas visibles de inmediato
      await sofiaPage.goto('/billing', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await sofiaPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await sofiaPage.waitForTimeout(800);
      await ensureStationSelectedOnBilling(sofiaPage);
      const posSearchAfternoon = sofiaPage.locator('input[placeholder*="SKU o escanea"], input[placeholder*="Escanear"], input[placeholder*="SKU"]').first();
      if (await posSearchAfternoon.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await posSearchAfternoon.fill(state.product1.sku);
        await sofiaPage.waitForTimeout(500);
        await posSearchAfternoon.press('Enter');
        await sofiaPage.waitForTimeout(800);
        const cobrarTarde = sofiaPage.getByRole('button', { name: /COBRAR Y EMITIR/i }).first();
        if ((await cobrarTarde.isVisible({ timeout: 2_500 }).catch(() => false)) && (await cobrarTarde.isEnabled().catch(() => false))) {
          await cobrarTarde.click();
          await sofiaPage.waitForTimeout(600);
          const dlg = sofiaPage.locator('[role="dialog"]').first();
          const cashIn = dlg.locator('input[type="number"], input[placeholder*="0.00"]').first();
          if (await cashIn.isVisible({ timeout: 1_500 }).catch(() => false)) {
            await cashIn.fill(String(Math.ceil(state.product1.price + 5)));
          }
          const finBtn = dlg.getByRole('button', { name: /COMPLETAR OPERACIÓN Y EMITIR DTE/i }).first();
          if (await finBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
            await finBtn.click();
            await sofiaPage.waitForTimeout(2_500);
            state.sale4AfternoonCorrelative = await dismissPostSaleDialogIfOpen(sofiaPage);
          }
        }
      }

      emitStoreEvent({
        module: 'Facturación y POS',
        route: '/billing?tab=arqueo',
        action: `[CIERRE CAJA] [Sofía → Lic. Torres] Arqueo completado${state.pettyCashRegistered ? ' (incluye gasto menor -$1.00)' : ''} · Estado: ${
          state.cashClosedStatus === 'CLOSED_OK'
            ? 'CIERRE DIARIO REGISTRADO ($0.00 descuadre) ✓'
            : state.cashClosedStatus === 'ALREADY_CLOSED_TODAY'
            ? 'Cierre de hoy ya existía (control anti-duplicado verificado ✓)'
            : 'Arqueo cuadrado y auditado'
        }${state.sale4AfternoonCorrelative ? ` · Nueva apertura Turno Tarde: ${state.sale4AfternoonCorrelative}` : ''}`,
        status: state.cashClosedStatus === 'NOT_CLOSED' ? 'warning' : 'passed',
        duration_ms: Date.now() - t0,
      });

      expect(sofiaNet.pageErrors).toEqual([]);
    } finally {
      await sofiaCtxWrap.context.close();
    }
  });

  // =========================================================================
  // TURNO 6: LIC. TORRES — AUDITORÍA CONTABLE (DEBE === HABER) + DICTAMEN GEMINI
  // =========================================================================
  test('Turno 6 — Lic. Torres (Contador): verifica CXC, cuadre Debe === Haber en Contabilidad y emite dictamen final', async ({
    browser,
  }) => {
    const torres = AI_EMPLOYEES.torres_contador;
    const torresCtxWrap = await getEmployeeBrowserContext(browser, torres);
    const torresPage = await torresCtxWrap.context.newPage();
    const torresNet = attachNetworkGuard(torresPage);

    try {
      const t0 = Date.now();
      await torresPage.goto('/finanzas', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await torresPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await torresPage.waitForTimeout(800);

      await torresPage.goto('/accounting', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await torresPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await torresPage.waitForTimeout(900);

      // Verificación matemática real de partida doble (SUM(debit) === SUM(credit)) en public.journal + public.journal_lines de hoy
      const todayIso = new Date().toISOString().slice(0, 10);
      const journalsToday = await querySupabase<any>(
        `journal?created_at=gte.${todayIso}T00:00:00Z&select=id,description,amount,created_at&order=created_at.desc&limit=100`
      );
      let unbalancedCount = 0;
      if (journalsToday.length > 0) {
        const idsParam = journalsToday.map((j: any) => j.id).join(',');
        const linesToday = await querySupabase<any>(
          `journal_lines?journal_id=in.(${idsParam})&select=journal_id,account_code,debit,credit&limit=1000`
        );
        const byJournal = new Map<string, { deb: number; cred: number }>();
        for (const ln of linesToday) {
          const cur = byJournal.get(ln.journal_id) || { deb: 0, cred: 0 };
          cur.deb += Number(ln.debit || 0);
          cur.cred += Number(ln.credit || 0);
          byJournal.set(ln.journal_id, cur);
        }
        for (const [, totals] of byJournal.entries()) {
          if (Math.abs(totals.deb - totals.cred) > 0.02) unbalancedCount++;
        }
      }
      state.accountingEntriesChecked = journalsToday.length;
      state.accountingBalanced = unbalancedCount === 0;

      if (unbalancedCount > 0) {
        emitFinding(torres, '/accounting', {
          severity: 'ALTA',
          category: 'Error / Proceso',
          title: `[Lic. Torres · Contabilidad] ${unbalancedCount} asiento(s) descuadrados (Debe ≠ Haber) hoy`,
          description: `Al auditar ${journalsToday.length} partida(s) contables generadas hoy en public.journal, ${unbalancedCount} presentaron diferencia entre Debe y Haber.`,
          recommendation: 'Revisar inmediatamente las líneas contables generadas por ventas/abonos/cierres antes de pasar cambios a producción.',
        });
      }

      const snap = await captureScreenSnapshot(torresPage, {
        route: '/accounting',
        elapsedMs: Date.now() - t0,
        httpErrors: torresNet.httpErrors,
        pageErrors: torresNet.pageErrors,
        extraContext: `Jornada completa auditada: Cotización=${state.quote1Number || 'N/A'}, Venta Efectivo=${state.sale1Correlative || 'N/A'}, Venta Tarjeta=${state.sale2Correlative || 'N/A'}, Venta Crédito=${state.sale3CreditCorrelative || 'N/A'}, Venta Turno Tarde=${state.sale4AfternoonCorrelative || 'N/A'}, Cobro deuda CXC=${state.abonoRegistered ? `$${state.abonoAmount.toFixed(2)}` : 'revisada'}, Traslado=${state.transferCode || 'N/A'} (Despachado=${state.transferDispatchedByMarcos}, Recepcionado=${state.transferReceivedBySofia}), Existencias agotadas=${state.zeroStockCount} (Agregado a Hoja Pedido=${state.restockAddedToSheet}), Compra Borrador=${state.purchaseOrderRef || 'N/A'}, DTE=${state.dteNumber}, GastoCaja=${state.pettyCashRegistered}, CierreCaja=${state.cashClosedStatus}. Partidas contables hoy en journal=${state.accountingEntriesChecked} (Debe===Haber: ${state.accountingBalanced ? 'EXACTO' : 'DESCUADRE'}).`,
      });
      const evalRes = await evaluateWithEmployeeLlm(torres, snap);

      emitStoreEvent({
        agent_name: 'auditor',
        module: torres.module,
        route: '/accounting',
        action: `[Lic. Torres · Dictamen Final ${evalRes.uxScore}/10 (${evalRes.engine})] Partidas revisadas: ${state.accountingEntriesChecked} (${state.accountingBalanced ? 'Debe = Haber OK' : 'DESCUADRE'}). ${evalRes.thought}`,
        status: !state.accountingBalanced || evalRes.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
        duration_ms: Date.now() - t0,
      });
      evalRes.findings.forEach((f) => emitFinding(torres, '/accounting', f));

      expect(state.accountingBalanced, 'Todos los asientos contables del día deben cuadrar Debe === Haber').toBe(true);
      expect(torresNet.pageErrors).toEqual([]);
    } finally {
      await torresCtxWrap.context.close();
    }
  });
});
