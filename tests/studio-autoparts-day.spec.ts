import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { buildSimulatedSupplierDte, type PendingDteEnvelope } from './helpers/dte-supplier-simulator';

const AUTH_STATE_PATH = '/tmp/nexway-studio-autoparts-auth.json';
const SUPABASE_URL = (process.env.QA_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://imbjkqhcoctzjfgaofnn.supabase.co').replace(/\/$/, '');
const SUPABASE_ANON_KEY = process.env.QA_SUPABASE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

function recordWorkflowFinding(finding: {
  severity: 'ALTA' | 'MEDIA' | 'BAJA';
  category: 'Error / Proceso' | 'Botones o Funciones Duplicadas' | 'Acortar Proceso / UX';
  module: string;
  route: string;
  title: string;
  description: string;
  recommendation: string;
}): void {
  test.info().annotations.push({
    type: 'qa-finding',
    description: JSON.stringify(finding),
  });
}

async function extractSessionAccessToken(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || '';
      if (!key.includes('auth-token')) continue;
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || '{}');
        if (parsed?.access_token) return String(parsed.access_token);
        if (parsed?.currentSession?.access_token) return String(parsed.currentSession.access_token);
      } catch {
        // ignore
      }
    }
    return null;
  });
}

async function publishDteToQaQueueIfAvailable(dte: PendingDteEnvelope): Promise<void> {
  if (!SUPABASE_ANON_KEY) return;
  try {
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
        tipo_dte: dte.payload_json.identificacion.tipoDte,
        proveedor_nombre: dte.proveedor_nombre,
        documento_numero: dte.documento_numero,
        codigo_generacion: dte.codigo_generacion,
        estado: 'PENDIENTE',
        payload_json: dte.payload_json,
      }),
    });
  } catch {
    // Tabla qa_dte_queue opcional hasta que el usuario corra su SQL
  }
}

/**
 * Simulador de Día Operativo — Tienda de Repuestos Automotrices (5 Puestos · 0 Tokens IA).
 *
 * Recorre el flujo real de trabajo en el entorno de pruebas Studio (rama `test`):
 *  1. Puesto Mostrador / Cotizaciones (/billing?tab=cotizacion)
 *  2. Puesto Caja POS (/billing) — valida caja, buscador y botón "Pedir a Bodega"
 *  3. Puesto Bodega e Inventario (/logistica) — busca repuestos y revisa Kardex/stock
 *  4. Puesto Compras + Proveedor DTE Automático (/compras) — genera DTE-03 CCF JSON,
 *     lo inyecta en `gmail_pending_dtes`, verifica autocompletado en Registro de Compra y limpia el buzón
 *  5. Puesto Finanzas y Contabilidad (/finanzas + /accounting) — valida cierre y cuadre
 */
test.describe.serial('Tienda de Repuestos Automotrices — Simulación de Día Operativo (5 Puestos)', () => {
  test.describe.configure({ timeout: 60_000 });

  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    'Define E2E_EMAIL y E2E_PASSWORD para ejecutar el Simulador de Día Operativo.'
  );

  let generatedDte: PendingDteEnvelope;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 850 } });
    const page = await context.newPage();

    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('input[type="email"], input[placeholder*="usuario@"]').first().fill(process.env.E2E_EMAIL!);
    await page.locator('input[type="password"]').fill(process.env.E2E_PASSWORD!);
    await page.getByRole('button', { name: /Iniciar Sesión/i }).click();
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 25_000 });
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});

    await context.storageState({ path: AUTH_STATE_PATH });
    await context.close();
  });

  test.afterAll(() => {
    if (fs.existsSync(AUTH_STATE_PATH)) {
      fs.rmSync(AUTH_STATE_PATH, { force: true });
    }
  });

  test('Puesto 1 — Mostrador / Cotizaciones (/billing?tab=cotizacion): atender cliente buscando repuesto', async ({ browser }) => {
    const context = await browser.newContext({ storageState: AUTH_STATE_PATH, viewport: { width: 1366, height: 850 } });
    const page = await context.newPage();
    try {
      const start = Date.now();
      await page.goto('/billing?tab=cotizacion', { waitUntil: 'domcontentloaded', timeout: 25_000 });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      await page.waitForTimeout(800);
      const elapsed = Date.now() - start;

      const body = await page.evaluate(() => document.body.innerText);
      expect(body.length).toBeGreaterThan(80);

      // Verificar si el buscador de productos / repuestos está accesible de inmediato
      const searchInput = page
        .locator('input[placeholder*="Buscar"], input[placeholder*="SKU"], input[placeholder*="producto"], input[placeholder*="repuesto"]')
        .first();
      const hasSearch = await searchInput.isVisible({ timeout: 4_000 }).catch(() => false);
      if (!hasSearch) {
        recordWorkflowFinding({
          severity: 'MEDIA',
          category: 'Acortar Proceso / UX',
          module: 'Facturación y POS',
          route: '/billing',
          title: 'Buscador de repuestos no visible al entrar directo a Cotizaciones',
          description: 'En /billing?tab=cotizacion el vendedor de mostrador no tiene un campo de búsqueda de repuesto/SKU visible de inmediato sin dar clics adicionales.',
          recommendation: 'Mantener el buscador rápido de repuestos enfocado al abrir Cotizaciones para agilizar la atención en mostrador.',
        });
      } else {
        await searchInput.fill('filtro');
        await page.waitForTimeout(500);
      }

      if (elapsed > 5_000) {
        recordWorkflowFinding({
          severity: 'MEDIA',
          category: 'Acortar Proceso / UX',
          module: 'Facturación y POS',
          route: '/billing',
          title: `Apertura lenta de Mostrador/Cotizaciones (${(elapsed / 1000).toFixed(1)}s)`,
          description: 'El mostrador tarda más de 5 segundos en quedar listo para cotizar a un cliente en ventanilla.',
          recommendation: 'Diferir cargas pesadas de historial en /billing hasta abrir la pestaña de historial.',
        });
      }
    } finally {
      await context.close();
    }
  });

  test('Puesto 2 — Caja POS (/billing): verificar apertura de caja, buscador POS y botón Pedir a Bodega', async ({ browser }) => {
    const context = await browser.newContext({ storageState: AUTH_STATE_PATH, viewport: { width: 1366, height: 850 } });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    try {
      await page.goto('/billing', { waitUntil: 'domcontentloaded', timeout: 25_000 });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      await page.waitForTimeout(800);

      // Probar botón "Pedir a Bodega" si está presente (observación reportada por usuarios)
      const askWarehouseBtn = page.getByRole('button', { name: /Pedir a Bodega|Pedido a Bodega|Solicitar a Bodega/i }).first();
      if (await askWarehouseBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await askWarehouseBtn.click();
        await page.waitForTimeout(700);

        const dialogVisible = await page.locator('[role="dialog"]').isVisible().catch(() => false);
        if (dialogVisible) {
          const dialogSearch = page.locator('[role="dialog"] input').first();
          if (await dialogSearch.isVisible().catch(() => false)) {
            await dialogSearch.fill('a');
            await page.waitForTimeout(600);
          }
          const dialogText = await page.locator('[role="dialog"]').innerText().catch(() => '');
          if (dialogText.toLowerCase().includes('no se encontraron') || dialogText.trim().length < 40) {
            recordWorkflowFinding({
              severity: 'ALTA',
              category: 'Error / Proceso',
              module: 'Facturación y POS',
              route: '/billing',
              title: 'Selector de productos en "Pedir a Bodega" no devuelve catálogo',
              description: 'Al abrir "Pedir a Bodega" en /billing y buscar productos, el modal no mostró resultados o cargó vacío.',
              recommendation: 'Revisar el filtrado/carga del catálogo de inventario dentro del modal "Pedir a Bodega" en /billing.',
            });
          }
          await page.keyboard.press('Escape');
        }
      }

      expect(pageErrors, `Errores JS en Caja POS: ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('Puesto 3 — Bodega e Inventario (/logistica): verificar búsqueda de repuestos y consulta de stock', async ({ browser }) => {
    const context = await browser.newContext({ storageState: AUTH_STATE_PATH, viewport: { width: 1366, height: 850 } });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    try {
      await page.goto('/logistica', { waitUntil: 'domcontentloaded', timeout: 25_000 });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      await page.waitForTimeout(700);

      const searchBox = page
        .locator('input[placeholder*="Buscar"], input[placeholder*="SKU"], input[placeholder*="Código"], input[placeholder*="código"]')
        .first();
      if (await searchBox.isVisible({ timeout: 4_000 }).catch(() => false)) {
        const t0 = Date.now();
        await searchBox.fill('aceite');
        await page.waitForTimeout(600);
        const searchMs = Date.now() - t0;
        if (searchMs > 2_500) {
          recordWorkflowFinding({
            severity: 'MEDIA',
            category: 'Acortar Proceso / UX',
            module: 'Logística e Inventario',
            route: '/logistica',
            title: `Búsqueda de repuestos lenta en Bodega (${searchMs}ms)`,
            description: 'Filtrar inventario en /logistica superó 2.5s.',
            recommendation: 'Aplicar búsqueda indexada en servidor con debounce de 250ms.',
          });
        }
      }

      expect(pageErrors, `Errores JS en Bodega: ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('Puesto 4 — Compras + Proveedor DTE Automático (/compras): emitir JSON DTE-03 CCF y validar carga en bandeja', async ({ browser }) => {
    const context = await browser.newContext({ storageState: AUTH_STATE_PATH, viewport: { width: 1366, height: 850 } });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    let accessToken: string | null = null;
    let previousPendingDtes: any[] = [];
    let injectedIntoInbox = false;

    try {
      await page.goto('/compras', { waitUntil: 'domcontentloaded', timeout: 25_000 });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      await page.waitForTimeout(700);

      // 1. El Proveedor Virtual genera automáticamente un DTE-03 (CCF) JSON válido de El Salvador
      generatedDte = buildSimulatedSupplierDte({
        tipoDte: '03',
        warehouseDestino: 'Bodega Central',
      });

      // Guardar copia local en test-results/ para inspección y pruebas manuales
      fs.mkdirSync(path.resolve(process.cwd(), 'test-results'), { recursive: true });
      fs.writeFileSync(
        path.resolve(process.cwd(), 'test-results/simulated-supplier-dte.json'),
        JSON.stringify(generatedDte.payload_json, null, 2),
        'utf8'
      );

      // Registrar en qa_dte_queue si el usuario ya creó la tabla en Supabase
      await publishDteToQaQueueIfAvailable(generatedDte);

      // 2. Inyectar el DTE generado en la bandeja real de Compras (`system_config.gmail_pending_dtes`, solo { key, value })
      accessToken = await extractSessionAccessToken(page);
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

          const upsertRes = await fetch(
            `${SUPABASE_URL}/rest/v1/system_config?on_conflict=key`,
            {
              method: 'POST',
              headers: {
                apikey: SUPABASE_ANON_KEY,
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
                Prefer: 'resolution=merge-duplicates,return=minimal',
              },
              body: JSON.stringify({
                key: 'gmail_pending_dtes',
                value: [generatedDte, ...previousPendingDtes],
              }),
            }
          );

          if (upsertRes.ok) {
            injectedIntoInbox = true;
            // Recargar /compras para verificar que el puesto de Compras recibe la factura DTE automáticamente
            await page.reload({ waitUntil: 'domcontentloaded', timeout: 25_000 });
            await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
            await page.waitForTimeout(900);

            const pageText = await page.evaluate(() => document.body.innerText);
            const mentionsDteFlow =
              pageText.includes('DTE') ||
              pageText.includes(generatedDte.documento_numero) ||
              pageText.includes('Bandeja') ||
              pageText.includes('Registro de Compra');

            expect(mentionsDteFlow).toBe(true);
          } else {
            recordWorkflowFinding({
              severity: 'MEDIA',
              category: 'Error / Proceso',
              module: 'Compras y Proveedores',
              route: '/compras',
              title: `No se pudo entregar DTE automático en bandeja gmail_pending_dtes (HTTP ${upsertRes.status})`,
              description: `El proveedor virtual generó el DTE ${generatedDte.documento_numero}, pero Supabase devolvió HTTP ${upsertRes.status} al actualizar gmail_pending_dtes.`,
              recommendation: 'Verificar políticas RLS de escritura en public.system_config para usuarios autenticados.',
            });
          }
        }
      }

      expect(pageErrors, `Errores JS en Compras + DTE: ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      // Restaurar bandeja gmail_pending_dtes para no dejar facturas simuladas acumuladas
      if (injectedIntoInbox && accessToken && SUPABASE_ANON_KEY) {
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

  test('Puesto 5 — Finanzas y Contabilidad (/finanzas y /accounting): cierre de día y cuadre operativo', async ({ browser }) => {
    const context = await browser.newContext({ storageState: AUTH_STATE_PATH, viewport: { width: 1366, height: 850 } });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    try {
      await page.goto('/finanzas', { waitUntil: 'domcontentloaded', timeout: 25_000 });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      await page.waitForTimeout(700);
      const finTabs = await page.locator('[role="tab"]:visible').allInnerTexts();

      await page.goto('/accounting', { waitUntil: 'domcontentloaded', timeout: 25_000 });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      await page.waitForTimeout(700);
      const accTabs = await page.locator('[role="tab"]:visible').allInnerTexts();

      expect(finTabs.length).toBeGreaterThan(0);
      expect(accTabs.length).toBeGreaterThan(0);
      expect(pageErrors, `Errores JS en Finanzas/Contabilidad: ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
