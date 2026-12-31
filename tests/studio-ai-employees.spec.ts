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
const QA_AI_TAG = '[QA-AI]';
const SHOULD_CLEANUP = (process.env.QA_AI_CLEANUP || '1') !== '0';

const authFilesByKey = new Map<string, string>();
let createdQuoteIdForCleanup: string | null = null;
let createdQuoteCustomerLabel = `Cliente ${QA_AI_TAG} Carlos`;
let createdQuoteNumber = '';
let sharedAccessTokenForCleanup: string | null = null;

function pushQaEvent(event: {
  agent_name: 'playwright' | 'auditor';
  module: string;
  route: string;
  action: string;
  status: 'info' | 'running' | 'passed' | 'warning' | 'failed';
  duration_ms?: number;
}): void {
  test.info().annotations.push({
    type: 'qa-event',
    description: JSON.stringify(event),
  });
}

function pushQaFinding(
  employee: AiEmployeePersona,
  route: string,
  finding: LlmEmployeeFinding
): void {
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

async function getEmployeeContext(
  browser: Browser,
  employee: AiEmployeePersona
): Promise<{ context: BrowserContext; isDedicatedRoleAccount: boolean; email: string }> {
  const creds = resolveEmployeeCredentials(employee);
  const cacheKey = creds.email.toLowerCase();
  let statePath = authFilesByKey.get(cacheKey);

  if (!statePath || !fs.existsSync(statePath)) {
    statePath = path.join(os.tmpdir(), `nexway-ai-${employee.id}-${Date.now()}.json`);
    const loginCtx = await browser.newContext({ viewport: { width: 1366, height: 850 } });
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
      authFilesByKey.set(cacheKey, statePath);
    } finally {
      await loginCtx.close();
    }
  }

  const context = await browser.newContext({
    storageState: statePath,
    viewport: { width: 1366, height: 850 },
  });
  return { context, isDedicatedRoleAccount: creds.isDedicatedRoleAccount, email: creds.email };
}

function attachNetworkAndErrorListeners(page: Page): {
  httpErrors: string[];
  pageErrors: string[];
} {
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
      const snippet = await res.text().then((t) => t.replace(/\s+/g, ' ').slice(0, 180)).catch(() => '');
      httpErrors.push(`${status} ${res.request().method()} ${url.slice(0, 130)}${snippet ? ` -> ${snippet}` : ''}`);
    }
  });
  return { httpErrors, pageErrors };
}

async function extractSessionAccessToken(
  context: BrowserContext,
  page: Page
): Promise<string | null> {
  const fromStorage = await page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || '';
      if (!key.includes('auth-token') && !key.startsWith('sb-')) continue;
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || '');
        if (parsed?.access_token) return String(parsed.access_token);
        if (parsed?.currentSession?.access_token) return String(parsed.currentSession.access_token);
      } catch {}
    }
    return null;
  });
  if (fromStorage) return fromStorage;

  const cookies = await context.cookies();
  const authCookies = cookies
    .filter((c) => c.name.includes('auth-token'))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (authCookies.length === 0) return null;

  let combined = authCookies.map((c) => c.value).join('');
  try {
    combined = decodeURIComponent(combined);
  } catch {}
  if (combined.startsWith('base64-')) {
    try {
      combined = Buffer.from(combined.slice(7), 'base64').toString('utf8');
    } catch {}
  }
  try {
    const parsed = JSON.parse(combined);
    if (parsed?.access_token) return String(parsed.access_token);
    if (Array.isArray(parsed) && typeof parsed[0] === 'string') return parsed[0];
  } catch {}
  return null;
}

async function auditForbiddenRoutesIfDedicated(
  page: Page,
  employee: AiEmployeePersona,
  isDedicatedRoleAccount: boolean
): Promise<string> {
  if (!isDedicatedRoleAccount || employee.forbiddenRoutes.length === 0) {
    return 'Cuenta compartida (crea usuarios por rol en Studio para auditar bloqueos RBAC).';
  }
  const breaches: string[] = [];
  for (const forbidden of employee.forbiddenRoutes.slice(0, 2)) {
    await page.goto(forbidden, { waitUntil: 'domcontentloaded', timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(800);
    const currentPath = new URL(page.url()).pathname;
    const text = await page.evaluate(() => (document.body.innerText || '').toLowerCase());
    const looksBlocked =
      currentPath !== forbidden ||
      text.includes('acceso denegado') ||
      text.includes('acceso protegido') ||
      text.includes('sin permisos') ||
      text.includes('solo gerencia') ||
      text.includes('solo administrador');
    if (!looksBlocked) {
      breaches.push(forbidden);
      pushQaFinding(employee, forbidden, {
        severity: 'ALTA',
        category: 'Seguridad / Permisos',
        title: `[${employee.name} · ${employee.roleLabel}] Pudo abrir ruta restringida ${forbidden}`,
        description: `La cuenta dedicada con rol ${employee.roleLabel} navegó a ${forbidden} y el contenido se mostró sin bloqueo ni redirección.`,
        recommendation: `Reforzar guard de permisos en servidor/layout para bloquear ${forbidden} al rol ${employee.roleLabel}.`,
      });
    }
  }
  return breaches.length === 0
    ? `RBAC verificado: bloqueó correctamente ${employee.forbiddenRoutes.slice(0, 2).join(', ')}.`
    : `BRECHA RBAC detectada en: ${breaches.join(', ')}.`;
}

async function publishDteToQaQueueIfAvailable(dte: PendingDteEnvelope): Promise<string | null> {
  if (!SUPABASE_ANON_KEY) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/qa_dte_queue`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        orden_origen: dte.orden_origen,
        tipo_dte: dte.payload_json.identificacion.tipoDte,
        proveedor_nombre: dte.proveedor_nombre,
        documento_numero: dte.documento_numero,
        codigo_generacion: dte.codigo_generacion,
        estado: 'PENDIENTE',
        payload_json: dte.payload_json,
      }),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ id?: string }>;
    return rows?.[0]?.id || null;
  } catch {
    return null;
  }
}

async function updateQaDteQueueStatus(
  queueId: string | null,
  estado: 'RECIBIDA_EN_COMPRAS' | 'INGRESADA'
): Promise<void> {
  if (!queueId || !SUPABASE_ANON_KEY) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/qa_dte_queue?id=eq.${encodeURIComponent(queueId)}`, {
      method: 'PATCH',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ estado }),
    });
  } catch {}
}

/**
 * Oficina Virtual QA — 5 Empleados Virtuales con IA (Gemini LLM) en Studio (rama test).
 *
 * - Cada puesto tiene persona propia, ejecuta tareas reales encadenadas marcadas [QA-AI],
 *   razona con Gemini sobre la pantalla real y reporta en vivo a Supabase Realtime.
 * - Soporta 5 cuentas reales por rol (E2E_VENDEDOR_*, E2E_CAJERO_*, etc.) o cae a E2E_EMAIL.
 */
test.describe.serial('Oficina Virtual QA — 5 Empleados Virtuales con IA (Gemini LLM)', () => {
  test.describe.configure({ timeout: 90_000 });

  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    'Define E2E_EMAIL y E2E_PASSWORD (o credenciales por puesto) para correr los 5 Empleados IA.'
  );

  test.afterAll(async () => {
    // Limpiar cotización temporal [QA-AI] si QA_AI_CLEANUP !== '0'
    if (SHOULD_CLEANUP && createdQuoteIdForCleanup && sharedAccessTokenForCleanup && SUPABASE_ANON_KEY) {
      await fetch(
        `${SUPABASE_URL}/rest/v1/quotations?id=eq.${encodeURIComponent(createdQuoteIdForCleanup)}`,
        {
          method: 'DELETE',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${sharedAccessTokenForCleanup}`,
            Prefer: 'return=minimal',
          },
        }
      ).catch(() => {});
    }
    for (const filePath of authFilesByKey.values()) {
      if (fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
    }
    authFilesByKey.clear();
  });

  // =========================================================================
  // EMPLEADO 1: CARLOS — VENDEDOR DE MOSTRADOR (/billing?tab=cotizacion)
  // =========================================================================
  test('Empleado IA 1 — Carlos (Vendedor Mostrador · /billing?tab=cotizacion): armar y enviar cotización real [QA-AI] a Caja', async ({
    browser,
  }) => {
    const employee = AI_EMPLOYEES.carlos_vendedor;
    const { context, isDedicatedRoleAccount } = await getEmployeeContext(browser, employee);
    const page = await context.newPage();
    const { httpErrors, pageErrors } = attachNetworkAndErrorListeners(page);

    try {
      const start = Date.now();
      await page.goto('/billing?tab=cotizacion', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await page.waitForTimeout(800);
      const elapsedMs = Date.now() - start;

      // Guardar token para limpieza final [QA-AI]
      const tok = await extractSessionAccessToken(context, page);
      if (tok) sharedAccessTokenForCleanup = tok;

      // 1. Llenar cliente [QA-AI]
      const custInput = page
        .locator('input[placeholder*="nombre, NIT"], input[placeholder*="Cliente"]')
        .first();
      if (await custInput.isVisible({ timeout: 4_000 }).catch(() => false)) {
        await custInput.fill(createdQuoteCustomerLabel);
      }

      // 2. Buscar un repuesto real y agregarlo a la cotización
      let addedProduct = false;
      const prodSearch = page
        .locator('input[placeholder*="código, SKU"], input[placeholder*="SKU o nombre"]')
        .first();
      if (await prodSearch.isVisible({ timeout: 4_000 }).catch(() => false)) {
        for (const term of ['aceite', 'filtro', 'freno', 'a']) {
          await prodSearch.fill(term);
          await prodSearch.press('Enter');
          await page.waitForTimeout(900);
          const addBtn = page
            .locator('button')
            .filter({ hasText: /Agregar|\+/i })
            .first();
          // O clic en el primer resultado de catálogo visible dentro del dropdown
          const firstCatalogItem = page.locator('button').filter({ hasText: /\$[0-9]/ }).first();
          if (await firstCatalogItem.isVisible({ timeout: 1_800 }).catch(() => false)) {
            await firstCatalogItem.click();
            await page.waitForTimeout(500);
            addedProduct = true;
            break;
          } else if (await addBtn.isVisible({ timeout: 1_000 }).catch(() => false)) {
            await addBtn.click();
            await page.waitForTimeout(500);
            addedProduct = true;
            break;
          }
        }
      }

      // 3. Guardar y Enviar a Caja si logró agregar producto
      let savedQuote = false;
      if (addedProduct) {
        const sendToCashBtn = page
          .getByRole('button', { name: /GUARDAR Y ENVIAR A CAJA/i })
          .first();
        if (await sendToCashBtn.isVisible({ timeout: 2_500 }).catch(() => false) && (await sendToCashBtn.isEnabled())) {
          await sendToCashBtn.click();
          await page.waitForTimeout(1_800);
          savedQuote = true;
        }
      }

      // Verificar si la cotización [QA-AI] quedó en Supabase para limpieza y cruce con Sofía
      if (savedQuote && sharedAccessTokenForCleanup && SUPABASE_ANON_KEY) {
        const qRes = await fetch(
          `${SUPABASE_URL}/rest/v1/quotations?customer_name=ilike.*QA-AI*&order=created_at.desc&limit=1&select=id,quote_number,customer_name,total`,
          {
            headers: {
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${sharedAccessTokenForCleanup}`,
            },
          }
        ).catch(() => null);
        if (qRes && qRes.ok) {
          const rows = (await qRes.json()) as Array<{ id: string; quote_number?: string }>;
          if (rows?.[0]?.id) {
            createdQuoteIdForCleanup = rows[0].id;
            createdQuoteNumber = rows[0].quote_number || `PRE-${rows[0].id.slice(0, 6).toUpperCase()}`;
          }
        }
      }

      // 4. Probar nueva pestaña limpia "Seguimiento y Caja"
      const gestionTab = page.getByRole('button', { name: /Seguimiento y Caja/i }).first();
      const hasCleanTabs = await gestionTab.isVisible({ timeout: 2_000 }).catch(() => false);
      if (hasCleanTabs) {
        await gestionTab.click();
        await page.waitForTimeout(600);
      }

      const rbacNote = await auditForbiddenRoutesIfDedicated(page, employee, isDedicatedRoleAccount);
      const snapshot = await captureScreenSnapshot(page, {
        route: '/billing?tab=cotizacion',
        elapsedMs,
        httpErrors,
        pageErrors,
        extraContext: `Producto agregado: ${addedProduct ? 'SÍ' : 'NO'}. Cotización real guardada y enviada a caja: ${savedQuote ? `SÍ (${createdQuoteNumber || 'creada'})` : 'NO'}. Pestaña Seguimiento y Caja visible: ${hasCleanTabs ? 'SÍ' : 'NO'}. ${rbacNote}`,
      });

      const evaluation = await evaluateWithEmployeeLlm(employee, snapshot);
      pushQaEvent({
        agent_name: 'playwright',
        module: employee.module,
        route: '/billing?tab=cotizacion',
        action: `[${employee.name} · Vendedor IA · ${evaluation.uxScore}/10 (${evaluation.engine})] ${evaluation.thought}`,
        status: evaluation.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
        duration_ms: elapsedMs,
      });
      for (const f of evaluation.findings) {
        pushQaFinding(employee, '/billing?tab=cotizacion', f);
      }

      expect(pageErrors, `Errores JS en Carlos (Vendedor): ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      await context.close();
    }
  });

  // =========================================================================
  // EMPLEADO 2: SOFÍA — CAJERA POS (/billing)
  // =========================================================================
  test('Empleado IA 2 — Sofía (Cajera POS · /billing): cargar pre-factura de Carlos, probar Pedir a Bodega y evaluar POS', async ({
    browser,
  }) => {
    const employee = AI_EMPLOYEES.sofia_cajera;
    const { context, isDedicatedRoleAccount } = await getEmployeeContext(browser, employee);
    const page = await context.newPage();
    const { httpErrors, pageErrors } = attachNetworkAndErrorListeners(page);

    try {
      const start = Date.now();
      await page.goto('/billing', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await page.waitForTimeout(900);
      const elapsedMs = Date.now() - start;

      // 1. Abrir modal "Cargar Cotización" para verificar cruce real con Carlos
      let sawCarlosQuote = false;
      const loadQuoteBtn = page.getByRole('button', { name: /Cargar Cotizaci|Pre-Factura/i }).first();
      if (await loadQuoteBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await loadQuoteBtn.click();
        await page.waitForTimeout(900);
        const modalText = await page.locator('[role="dialog"]').innerText().catch(() => '');
        sawCarlosQuote =
          modalText.includes(QA_AI_TAG) ||
          (Boolean(createdQuoteNumber) && modalText.includes(createdQuoteNumber));
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(300);
      }

      // 2. Probar botón "Pedir a Bodega" (directo o dentro de Más POS)
      let askWarehouseWorked = false;
      let askBtn = page.getByRole('button', { name: /Pedir a Bodega/i }).first();
      if (!(await askBtn.isVisible({ timeout: 1_500 }).catch(() => false))) {
        const morePos = page.getByRole('button', { name: /Más POS/i }).first();
        if (await morePos.isVisible({ timeout: 1_500 }).catch(() => false)) {
          await morePos.click();
          await page.waitForTimeout(400);
          askBtn = page.getByRole('menuitem', { name: /Pedir a Bodega/i }).first();
        }
      }
      if (await askBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await askBtn.click();
        await page.waitForTimeout(700);
        askWarehouseWorked = await page.locator('[role="dialog"]').isVisible().catch(() => false);
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(300);
      }

      const rbacNote = await auditForbiddenRoutesIfDedicated(page, employee, isDedicatedRoleAccount);
      const snapshot = await captureScreenSnapshot(page, {
        route: '/billing',
        elapsedMs,
        httpErrors,
        pageErrors,
        extraContext: `Cruce real con Carlos (vio cotización ${createdQuoteNumber || QA_AI_TAG} en Caja): ${sawCarlosQuote ? 'SÍ' : 'NO'}. Modal Pedir a Bodega operativo: ${askWarehouseWorked ? 'SÍ' : 'NO'}. ${rbacNote}`,
      });

      const evaluation = await evaluateWithEmployeeLlm(employee, snapshot);
      pushQaEvent({
        agent_name: 'playwright',
        module: employee.module,
        route: '/billing',
        action: `[${employee.name} · Cajera IA · ${evaluation.uxScore}/10 (${evaluation.engine})] ${evaluation.thought}`,
        status: evaluation.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
        duration_ms: elapsedMs,
      });
      for (const f of evaluation.findings) {
        pushQaFinding(employee, '/billing', f);
      }

      expect(pageErrors, `Errores JS en Sofía (Cajera): ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      await context.close();
    }
  });

  // =========================================================================
  // EMPLEADO 3: MARCOS — BODEGUERO (/logistica)
  // =========================================================================
  test('Empleado IA 3 — Marcos (Bodeguero · /logistica): auditar inventario, menú compacto y traslados', async ({
    browser,
  }) => {
    const employee = AI_EMPLOYEES.marcos_bodeguero;
    const { context, isDedicatedRoleAccount } = await getEmployeeContext(browser, employee);
    const page = await context.newPage();
    const { httpErrors, pageErrors } = attachNetworkAndErrorListeners(page);

    try {
      const start = Date.now();
      await page.goto('/logistica', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await page.waitForTimeout(900);
      const elapsedMs = Date.now() - start;

      // Probar buscador de inventario y abrir pestaña Traslados
      const invSearch = page.locator('input[placeholder*="Buscar"], input[placeholder*="SKU"]').first();
      let searchedStock = false;
      if (await invSearch.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await invSearch.fill('aceite');
        await page.waitForTimeout(600);
        searchedStock = true;
      }

      const moreToolsVisible = await page
        .getByRole('button', { name: /Más herramientas/i })
        .first()
        .isVisible({ timeout: 2_000 })
        .catch(() => false);

      const trasladosTab = page.getByRole('button', { name: /Traslados/i }).first();
      let openedTraslados = false;
      if (await trasladosTab.isVisible({ timeout: 2_500 }).catch(() => false)) {
        await trasladosTab.click();
        await page.waitForTimeout(700);
        openedTraslados = true;
      }

      const rbacNote = await auditForbiddenRoutesIfDedicated(page, employee, isDedicatedRoleAccount);
      const snapshot = await captureScreenSnapshot(page, {
        route: '/logistica',
        elapsedMs,
        httpErrors,
        pageErrors,
        extraContext: `Búsqueda stock: ${searchedStock ? 'SÍ' : 'NO'}. Menú compacto "Más herramientas": ${moreToolsVisible ? 'SÍ' : 'NO'}. Pestaña Traslados abierta: ${openedTraslados ? 'SÍ' : 'NO'}. ${rbacNote}`,
      });

      const evaluation = await evaluateWithEmployeeLlm(employee, snapshot);
      pushQaEvent({
        agent_name: 'playwright',
        module: employee.module,
        route: '/logistica',
        action: `[${employee.name} · Bodeguero IA · ${evaluation.uxScore}/10 (${evaluation.engine})] ${evaluation.thought}`,
        status: evaluation.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
        duration_ms: elapsedMs,
      });
      for (const f of evaluation.findings) {
        pushQaFinding(employee, '/logistica', f);
      }

      expect(pageErrors, `Errores JS en Marcos (Bodeguero): ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      await context.close();
    }
  });

  // =========================================================================
  // EMPLEADO 4: ELENA — ENCARGADA DE COMPRAS (/compras + DTE-03 CCF)
  // =========================================================================
  test('Empleado IA 4 — Elena (Encargada Compras · /compras): recibir DTE-03 CCF simulado y evaluar bandeja', async ({
    browser,
  }) => {
    const employee = AI_EMPLOYEES.elena_compras;
    const { context, isDedicatedRoleAccount } = await getEmployeeContext(browser, employee);
    const page = await context.newPage();
    const { httpErrors, pageErrors } = attachNetworkAndErrorListeners(page);

    let accessToken: string | null = null;
    let previousPendingDtes: any[] = [];
    let injectedDte = false;
    let queueId: string | null = null;

    try {
      const start = Date.now();
      await page.goto('/compras', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await page.waitForTimeout(800);
      const elapsedMs = Date.now() - start;

      const dte = buildSimulatedSupplierDte({ tipoDte: '03', warehouseDestino: 'Bodega Central' });
      queueId = await publishDteToQaQueueIfAvailable(dte);

      accessToken = await extractSessionAccessToken(context, page);
      if (accessToken && SUPABASE_ANON_KEY) {
        const readRes = await fetch(
          `${SUPABASE_URL}/rest/v1/system_config?key=eq.gmail_pending_dtes&select=value`,
          {
            headers: {
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${accessToken}`,
            },
          }
        );
        if (readRes.ok) {
          const rows = (await readRes.json()) as Array<{ value?: any[] }>;
          previousPendingDtes = Array.isArray(rows?.[0]?.value) ? rows[0].value : [];
          const upsertRes = await fetch(`${SUPABASE_URL}/rest/v1/system_config?on_conflict=key`, {
            method: 'POST',
            headers: {
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify({
              key: 'gmail_pending_dtes',
              value: [dte, ...previousPendingDtes],
            }),
          });
          if (upsertRes.ok) {
            injectedDte = true;
            await updateQaDteQueueStatus(queueId, 'RECIBIDA_EN_COMPRAS');
            await page.reload({ waitUntil: 'domcontentloaded', timeout: 25_000 });
            await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
            await page.waitForTimeout(800);
          }
        }
      }

      const moreOptsVisible = await page
        .getByRole('button', { name: /Más opciones/i })
        .first()
        .isVisible({ timeout: 2_000 })
        .catch(() => false);

      const rbacNote = await auditForbiddenRoutesIfDedicated(page, employee, isDedicatedRoleAccount);
      const snapshot = await captureScreenSnapshot(page, {
        route: '/compras',
        elapsedMs,
        httpErrors,
        pageErrors,
        extraContext: `DTE-03 CCF simulado (${dte.documento_numero}) inyectado en bandeja: ${injectedDte ? 'SÍ' : 'NO'}. Menú "Más opciones" visible: ${moreOptsVisible ? 'SÍ' : 'NO'}. ${rbacNote}`,
      });

      const evaluation = await evaluateWithEmployeeLlm(employee, snapshot);
      pushQaEvent({
        agent_name: 'playwright',
        module: employee.module,
        route: '/compras',
        action: `[${employee.name} · Compras IA · ${evaluation.uxScore}/10 (${evaluation.engine})] ${evaluation.thought}`,
        status: evaluation.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
        duration_ms: elapsedMs,
      });
      for (const f of evaluation.findings) {
        pushQaFinding(employee, '/compras', f);
      }

      expect(pageErrors, `Errores JS en Elena (Compras): ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      if (injectedDte && accessToken && SUPABASE_ANON_KEY) {
        await fetch(`${SUPABASE_URL}/rest/v1/system_config?on_conflict=key`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            key: 'gmail_pending_dtes',
            value: previousPendingDtes,
          }),
        }).catch(() => {});
      }
      await context.close();
    }
  });

  // =========================================================================
  // EMPLEADO 5: LIC. TORRES — CONTADOR Y FINANZAS (/finanzas + /accounting)
  // =========================================================================
  test('Empleado IA 5 — Lic. Torres (Contador · /finanzas y /accounting): cierre financiero y dictamen contable', async ({
    browser,
  }) => {
    const employee = AI_EMPLOYEES.torres_contador;
    const { context, isDedicatedRoleAccount } = await getEmployeeContext(browser, employee);
    const page = await context.newPage();
    const { httpErrors, pageErrors } = attachNetworkAndErrorListeners(page);

    try {
      const start = Date.now();
      await page.goto('/finanzas', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await page.waitForTimeout(800);
      const finanzasMs = Date.now() - start;

      const finBodyLen = await page.evaluate(() => (document.body.innerText || '').length);

      const startAcc = Date.now();
      await page.goto('/accounting', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
      await page.waitForTimeout(800);
      const accMs = Date.now() - startAcc;

      const rbacNote = await auditForbiddenRoutesIfDedicated(page, employee, isDedicatedRoleAccount);
      const snapshot = await captureScreenSnapshot(page, {
        route: '/accounting',
        elapsedMs: Math.max(finanzasMs, accMs),
        httpErrors,
        pageErrors,
        extraContext: `Finanzas cargó en ${(finanzasMs / 1000).toFixed(1)}s (${finBodyLen} chars) y Contabilidad en ${(accMs / 1000).toFixed(1)}s. Revisión de cierre contable del día. ${rbacNote}`,
      });

      const evaluation = await evaluateWithEmployeeLlm(employee, snapshot);
      pushQaEvent({
        agent_name: 'auditor',
        module: employee.module,
        route: '/accounting',
        action: `[${employee.name} · Contador IA · ${evaluation.uxScore}/10 (${evaluation.engine})] ${evaluation.thought}`,
        status: evaluation.findings.some((f) => f.severity === 'ALTA') ? 'warning' : 'passed',
        duration_ms: finanzasMs + accMs,
      });
      for (const f of evaluation.findings) {
        pushQaFinding(employee, '/accounting', f);
      }

      expect(pageErrors, `Errores JS en Lic. Torres (Contador): ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
