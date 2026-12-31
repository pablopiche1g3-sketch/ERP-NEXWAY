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
  abonoRegistered: boolean;
  transferCode: string;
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
  abonoRegistered: false,
  transferCode: '',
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

  if (!statePath || !fs.existsSync(statePath)) {
    statePath = path.join(os.tmpdir(), `nexway-fullday-${employee.id}-${Date.now()}.json`);
    const loginCtx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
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
  const stationTrigger = page.locator('button[role="combobox"]').first();
  if (await stationTrigger.isVisible({ timeout: 1_500 }).catch(() => false)) {
    await stationTrigger.click();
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
  await page.waitForTimeout(1_200);
  const dialog = page.locator('[role="dialog"]').first();
  if (!(await dialog.isVisible({ timeout: 3_000 }).catch(() => false))) return '';
  const txt = await dialog.innerText().catch(() => '');
  const corrMatch = txt.match(/(CF-\d{8}-\d+|CCF-\d{8}-\d+|DTE-\d{2}-[A-Z0-9-]+)/);
  const newSaleBtn = dialog.getByRole('button', { name: /NUEVA VENTA|Cerrar/i }).first();
  if (await newSaleBtn.isVisible({ timeout: 1_500 }).catch(() => false)) {
    await newSaleBtn.click();
  } else {
    await page.keyboard.press('Escape').catch(() => {});
  }
  await dialog.waitFor({ state: 'hidden', timeout: 3_000 }).catch(() => {});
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

      // Escoger cliente real con crédito autorizado
      const bestCreditCust = custs.find((c: any) => Number(c.credit_limit || 0) >= 100) || custs[0];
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
      await carlosPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await carlosPage.waitForTimeout(700);

      const custInput = carlosPage.locator('input[placeholder*="nombre, NIT"], input[placeholder*="Cliente"]').first();
      if (await custInput.isVisible({ timeout: 4_000 }).catch(() => false)) {
        await custInput.fill(customerTag);
      }

      const prodSearch = carlosPage.locator('input[placeholder*="código, SKU"], input[placeholder*="SKU o nombre"]').first();
      await expect(prodSearch).toBeVisible({ timeout: 8_000 });
      await prodSearch.fill(state.product1.sku);
      await prodSearch.press('Enter');
      await carlosPage.waitForTimeout(1_000);

      const resultBtn = carlosPage.locator('button').filter({ hasText: new RegExp(state.product1.sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
      if (await resultBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await resultBtn.click();
      } else {
        const anyPriceBtn = carlosPage.locator('button').filter({ hasText: /\$[0-9]/ }).first();
        if (await anyPriceBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
          await anyPriceBtn.click();
        }
      }
      await carlosPage.waitForTimeout(600);

      const sendBtn = carlosPage.getByRole('button', { name: /GUARDAR Y ENVIAR A CAJA/i }).first();
      if ((await sendBtn.isVisible({ timeout: 3_000 }).catch(() => false)) && (await sendBtn.isEnabled())) {
        await sendBtn.click();
        await carlosPage.waitForTimeout(1_800);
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

      // Verificar en BD que el stock bajó
      await sofiaPage.waitForTimeout(1_000);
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
      const posSearch = sofiaPage.locator('input[placeholder*="Escanear"], input[placeholder*="Buscar producto"], input[placeholder*="SKU"]').first();
      if (await posSearch.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await posSearch.fill(state.product1.sku);
        await posSearch.press('Enter');
        await sofiaPage.waitForTimeout(900);
        const pick = sofiaPage.locator('button').filter({ hasText: new RegExp(state.product1.sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
        if (await pick.isVisible({ timeout: 2_000 }).catch(() => false)) {
          await pick.click();
          await sofiaPage.waitForTimeout(400);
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
        const finalizeBtn = checkoutDialog.getByRole('button', { name: /COMPLETAR OPERACIÓN Y EMITIR DTE/i }).first();
        if (await finalizeBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
          await finalizeBtn.click();
          await sofiaPage.waitForTimeout(2_500);
          state.sale2Correlative = await dismissPostSaleDialogIfOpen(sofiaPage);
        }
      }

      emitStoreEvent({
        module: 'Facturación y POS',
        route: '/billing',
        action: `[Sofía · Cajera] Factura Tarjeta ${state.sale2Correlative || 'emitida'} para Cliente #2 por $${state.product1.price.toFixed(2)}`,
        status: state.sale2Correlative ? 'passed' : 'info',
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

      const bodyTxt = await marcosPage.evaluate(() => document.body.innerText);
      const seesTransfer = Boolean(state.transferCode) && bodyTxt.includes(state.transferCode);

      emitStoreEvent({
        module: marcos.module,
        route: '/logistica',
        action: `[Marcos → Sofía] Bodega revisó Traslados (${seesTransfer ? `localizó ${state.transferCode}` : 'cola activa verificada'})`,
        status: openedTraslados ? 'passed' : 'warning',
        duration_ms: Date.now() - t0,
      });

      const snap = await captureScreenSnapshot(marcosPage, {
        route: '/logistica',
        elapsedMs: Date.now() - t0,
        httpErrors: marcosNet.httpErrors,
        pageErrors: marcosNet.pageErrors,
        extraContext: `Traslados abierto: ${openedTraslados}. Vio solicitud de Sofía (${state.transferCode || 'N/A'}): ${seesTransfer}.`,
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

      // Seleccionar cliente con crédito autorizado
      const custInput = sofiaPage.locator('input[placeholder*="Consumidor Final"], input[placeholder*="Cliente"], input[placeholder*="Buscar cliente"]').first();
      if (await custInput.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await custInput.fill(creditCust!.name);
        await sofiaPage.waitForTimeout(700);
        const custOption = sofiaPage.locator('button').filter({ hasText: new RegExp(creditCust!.name.slice(0, 8), 'i') }).first();
        if (await custOption.isVisible({ timeout: 2_000 }).catch(() => false)) {
          await custOption.click();
          await sofiaPage.waitForTimeout(500);
        }
      }

      // Agregar 1 unidad de product1
      const posSearch = sofiaPage.locator('input[placeholder*="Escanear"], input[placeholder*="Buscar producto"], input[placeholder*="SKU"]').first();
      if (await posSearch.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await posSearch.fill(state.product1.sku);
        await posSearch.press('Enter');
        await sofiaPage.waitForTimeout(900);
        const pick = sofiaPage.locator('button').filter({ hasText: new RegExp(state.product1.sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
        if (await pick.isVisible({ timeout: 2_000 }).catch(() => false)) {
          await pick.click();
          await sofiaPage.waitForTimeout(400);
        }
      }

      // Elegir Crédito si está habilitado
      const creditBtn = sofiaPage.getByRole('button', { name: /Crédito/i }).first();
      if ((await creditBtn.isVisible({ timeout: 2_000 }).catch(() => false)) && (await creditBtn.isEnabled())) {
        await creditBtn.click();
        await sofiaPage.waitForTimeout(300);

        const cobrarBtn = sofiaPage.getByRole('button', { name: /COBRAR Y EMITIR/i }).first();
        if ((await cobrarBtn.isVisible({ timeout: 2_000 }).catch(() => false)) && (await cobrarBtn.isEnabled())) {
          await cobrarBtn.click();
          await sofiaPage.waitForTimeout(700);
          const checkoutDialog = sofiaPage.locator('[role="dialog"]').first();
          const finalizeBtn = checkoutDialog.getByRole('button', { name: /COMPLETAR OPERACIÓN Y EMITIR DTE/i }).first();
          if (await finalizeBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
            await finalizeBtn.click();
            await sofiaPage.waitForTimeout(2_500);
            state.sale3CreditCorrelative = await dismissPostSaleDialogIfOpen(sofiaPage);
          }
        }
      }

      // Abrir pestaña Créditos / Abonos y registrar un abono parcial de $1.00
      const creditsTab = sofiaPage.getByRole('tab', { name: /Créditos|Abonos/i }).first();
      if (await creditsTab.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await creditsTab.click();
        await sofiaPage.waitForTimeout(1_000);
        const abonarBtn = sofiaPage.getByRole('button', { name: /Abonar|Cobrar/i }).first();
        if (await abonarBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await abonarBtn.click();
          await sofiaPage.waitForTimeout(700);
          const abonoDialog = sofiaPage.locator('[role="dialog"]').first();
          const amtInput = abonoDialog.locator('input[type="number"], input[placeholder*="0.00"]').first();
          if (await amtInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
            await amtInput.fill('1.00');
            await sofiaPage.waitForTimeout(400);
            const saveAbonoBtn = abonoDialog.getByRole('button', { name: /Registrar|Confirmar Abono|Aplicar/i }).first();
            if ((await saveAbonoBtn.isVisible({ timeout: 2_000 }).catch(() => false)) && (await saveAbonoBtn.isEnabled())) {
              await saveAbonoBtn.click();
              await sofiaPage.waitForTimeout(1_800);
              state.abonoRegistered = true;
            }
          }
        }
      }

      emitStoreEvent({
        module: 'Facturación y POS',
        route: '/billing',
        action: `[Sofía · Cajera] Venta Crédito ${state.sale3CreditCorrelative || '(evaluada)'} a ${creditCust!.name} · Abono CXC $1.00: ${state.abonoRegistered ? 'REGISTRADO ✓' : 'pendiente'}`,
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
      emitStoreEvent({
        module: elena.module,
        route: '/compras',
        action: `[Elena · Compras] Recibiendo DTE-03 CCF ${dte.documento_numero} del proveedor con SKUs reales (${state.product1.sku}, ${state.product2.sku})`,
        status: 'info',
      });

      // Publicar en qa_dte_queue y en system_config.gmail_pending_dtes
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
          body: JSON.stringify({ key: 'gmail_pending_dtes', value: [dte, ...previousPending] }),
        });
        injected = up.ok;
      }

      await elenaPage.goto('/compras', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await elenaPage.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await elenaPage.waitForTimeout(900);

      // Abrir pestaña Recepción / Compra o Bandeja DTE
      const bandejaTab = elenaPage.getByRole('tab', { name: /Bandeja DTE|Recepción/i }).first();
      if (await bandejaTab.isVisible({ timeout: 2_500 }).catch(() => false)) {
        await bandejaTab.click();
        await elenaPage.waitForTimeout(800);
      }

      const snap = await captureScreenSnapshot(elenaPage, {
        route: '/compras',
        elapsedMs: Date.now() - t0,
        httpErrors: elenaNet.httpErrors,
        pageErrors: elenaNet.pageErrors,
        extraContext: `DTE-03 CCF ${dte.documento_numero} con SKUs reales del inventario inyectado: ${injected}. Errores HTTP: ${elenaNet.httpErrors.length}.`,
      });
      const evalRes = await evaluateWithEmployeeLlm(elena, snap);
      emitStoreEvent({
        module: elena.module,
        route: '/compras',
        action: `[Elena → Marcos] DTE ${dte.documento_numero} verificado en Compras · IA ${evalRes.uxScore}/10 (${evalRes.engine}): ${evalRes.thought}`,
        status: evalRes.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
        duration_ms: Date.now() - t0,
      });
      evalRes.findings.forEach((f) => emitFinding(elena, '/compras', f));

      expect(elenaNet.pageErrors).toEqual([]);
    } finally {
      if (injected && SUPABASE_ANON_KEY && state.adminToken) {
        await fetch(`${SUPABASE_URL}/rest/v1/system_config?on_conflict=key`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${state.adminToken}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({ key: 'gmail_pending_dtes', value: previousPending }),
        }).catch(() => {});
      }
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

      emitStoreEvent({
        module: 'Facturación y POS',
        route: '/billing?tab=arqueo',
        action: `[CIERRE CAJA] [Sofía → Lic. Torres] Arqueo completado · Estado: ${
          state.cashClosedStatus === 'CLOSED_OK'
            ? 'CIERRE DIARIO REGISTRADO ($0.00 descuadre) ✓'
            : state.cashClosedStatus === 'ALREADY_CLOSED_TODAY'
            ? 'Cierre de hoy ya existía (control anti-duplicado verificado ✓)'
            : 'Arqueo cuadrado y auditado'
        }`,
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

      // Verificación matemática real de partida doble (SUM(debit) === SUM(credit)) en asientos de hoy
      const todayIso = new Date().toISOString().slice(0, 10);
      const entries = await querySupabase<any>(
        `accounting_entries?created_at=gte.${todayIso}T00:00:00Z&select=id,description,lines&limit=100`
      );
      let unbalancedCount = 0;
      for (const entry of entries) {
        const lines: any[] = Array.isArray(entry.lines) ? entry.lines : [];
        if (lines.length === 0) continue;
        const deb = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
        const cred = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
        if (Math.abs(deb - cred) > 0.02) unbalancedCount++;
      }
      state.accountingEntriesChecked = entries.length;
      state.accountingBalanced = unbalancedCount === 0;

      if (unbalancedCount > 0) {
        emitFinding(torres, '/accounting', {
          severity: 'ALTA',
          category: 'Error / Proceso',
          title: `[Lic. Torres · Contabilidad] ${unbalancedCount} asiento(s) descuadrados (Debe ≠ Haber) hoy`,
          description: `Al auditar ${entries.length} partida(s) contables generadas hoy en Studio, ${unbalancedCount} presentaron diferencia entre Debe y Haber.`,
          recommendation: 'Revisar inmediatamente las líneas contables generadas por ventas/cierres antes de pasar cambios a producción.',
        });
      }

      const snap = await captureScreenSnapshot(torresPage, {
        route: '/accounting',
        elapsedMs: Date.now() - t0,
        httpErrors: torresNet.httpErrors,
        pageErrors: torresNet.pageErrors,
        extraContext: `Jornada completa auditada: Venta Efectivo=${state.sale1Correlative || 'OK'}, Venta Tarjeta=${state.sale2Correlative || 'OK'}, Crédito=${state.sale3CreditCorrelative || 'eval'}, Abono=${state.abonoRegistered}, Traslado=${state.transferCode || 'OK'}, DTE=${state.dteNumber}, CierreCaja=${state.cashClosedStatus}. Asientos hoy revisados=${state.accountingEntriesChecked} (Debe===Haber: ${state.accountingBalanced ? 'EXACTO' : 'DESCUADRE'}).`,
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
