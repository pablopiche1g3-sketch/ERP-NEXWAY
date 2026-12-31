import { test, expect, type BrowserContext, type Page } from '@playwright/test';

interface ModuleAuditTarget {
  name: string;
  route: string;
  maxExpectedLoadMs?: number;
  allowRedirect?: boolean;
}

interface AdvisoryFinding {
  severity: 'ALTA' | 'MEDIA' | 'BAJA';
  category: string;
  module: string;
  route: string;
  title: string;
  description: string;
  recommendation: string;
}

const ERP_MODULES: ModuleAuditTarget[] = [
  { name: 'Panel Principal', route: '/dashboard', maxExpectedLoadMs: 4500 },
  { name: 'Facturación y POS', route: '/billing', maxExpectedLoadMs: 5000 },
  { name: 'Compras y Proveedores', route: '/compras', maxExpectedLoadMs: 5000 },
  { name: 'Logística e Inventario', route: '/logistica', maxExpectedLoadMs: 5000 },
  { name: 'Finanzas y Tesorería', route: '/finanzas', maxExpectedLoadMs: 5000 },
  { name: 'Contabilidad', route: '/accounting', maxExpectedLoadMs: 5000 },
  { name: 'CRM y Cotizaciones', route: '/crm', maxExpectedLoadMs: 5000 },
  { name: 'Directorio', route: '/directorio', maxExpectedLoadMs: 5000 },
  { name: 'Recursos Humanos', route: '/rrhh', maxExpectedLoadMs: 5000 },
  { name: 'Gerencia y Dirección', route: '/management', maxExpectedLoadMs: 5000 },
  { name: 'Institucional', route: '/institutional', maxExpectedLoadMs: 5000 },
  { name: 'Administración', route: '/superadmin', maxExpectedLoadMs: 5000, allowRedirect: true },
];

function recordFinding(finding: AdvisoryFinding): void {
  test.info().annotations.push({
    type: 'qa-finding',
    description: JSON.stringify(finding),
  });
}

function isIgnorableNoise(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('favicon.ico') ||
    lower.includes('fonts.googleapis.com') ||
    lower.includes('fonts.gstatic.com') ||
    lower.includes('resizeobserver loop') ||
    lower.includes('extension')
  );
}

/**
 * Auditoría integral de solo lectura para NexWay ERP (entorno Studio / rama test).
 *
 * - Inicia sesión UNA sola vez con credenciales por variables de entorno (E2E_EMAIL / E2E_PASSWORD).
 * - NUNCA crea, edita ni elimina registros (seguro con datos reales).
 * - Recorre todos los módulos y sus pestañas visibles (`role="tab"`), midiendo tiempos de carga,
 *   detectando errores JS, llamadas fallidas a Supabase/API y desbordes visuales en móvil/escritorio.
 * - Transmite eventos y recomendaciones en tiempo real a la Oficina Virtual QA vía SupabaseQaReporter.
 */
test.describe.serial('NexWay ERP Studio — Auditoría Integral de Solo Lectura', () => {
  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    'Define E2E_EMAIL y E2E_PASSWORD para ejecutar la auditoría autenticada de solo lectura.'
  );

  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({
      viewport: { width: 1366, height: 850 },
    });
    page = await context.newPage();

    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('input[type="email"], input[placeholder*="usuario@"]').first().fill(process.env.E2E_EMAIL!);
    await page.locator('input[type="password"]').fill(process.env.E2E_PASSWORD!);
    await page.getByRole('button', { name: /Iniciar Sesión/i }).click();

    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 25_000 });
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
  });

  test.afterAll(async () => {
    if (context) {
      await context.close();
    }
  });

  for (const mod of ERP_MODULES) {
    test(`Auditar módulo ${mod.name} (${mod.route}) en modo solo lectura`, async () => {
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      const failedRequests: Array<{ url: string; status: number; method: string }> = [];

      const onPageError = (err: Error) => {
        if (!isIgnorableNoise(err.message)) {
          pageErrors.push(err.message);
        }
      };
      const onConsole = (msg: { type: () => string; text: () => string }) => {
        if (msg.type() === 'error') {
          const text = msg.text();
          if (!isIgnorableNoise(text)) {
            consoleErrors.push(text.slice(0, 300));
          }
        }
      };
      const onResponse = (res: { url: () => string; status: () => number; request: () => { method: () => string } }) => {
        const status = res.status();
        const url = res.url();
        if (status >= 400 && !isIgnorableNoise(url)) {
          failedRequests.push({
            url: url.replace(/\?.*$/, ''),
            status,
            method: res.request().method(),
          });
        }
      };

      page.on('pageerror', onPageError);
      page.on('console', onConsole);
      page.on('response', onResponse);

      try {
        await page.setViewportSize({ width: 1366, height: 850 });
        const startTime = Date.now();
        const response = await page.goto(mod.route, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => {});
        await page.waitForTimeout(800);
        const loadMs = Date.now() - startTime;

        expect(response, `Sin respuesta HTTP en ${mod.route}`).not.toBeNull();
        expect(response!.status(), `Error HTTP ${response!.status()} en ${mod.route}`).toBeLessThan(400);

        const currentPath = new URL(page.url()).pathname;

        // Si el usuario no tiene permiso para /superadmin y redirige limpiamente, es comportamiento esperado
        if (mod.allowRedirect && currentPath !== mod.route && !currentPath.includes('/login')) {
          return;
        }

        if (currentPath.includes('/login')) {
          recordFinding({
            severity: 'ALTA',
            category: 'Seguridad / Sesión',
            module: mod.name,
            route: mod.route,
            title: `Sesión perdida o bloqueo inesperado al abrir ${mod.route}`,
            description: `Al navegar autenticado hacia ${mod.route}, el sistema redirigió de vuelta a /login.`,
            recommendation: `Verificar permisos del rol y persistencia de cookies de Supabase Auth para la ruta ${mod.route}.`,
          });
          throw new Error(`Redirigido inesperadamente a /login al abrir ${mod.route}`);
        }

        const bodyText = await page.evaluate(() => (document.body?.innerText || '').trim());
        expect(bodyText.length, `Pantalla en blanco o sin contenido en ${mod.route}`).toBeGreaterThan(30);

        if (
          bodyText.includes('Application error: a client-side exception') ||
          bodyText.includes('Unhandled Runtime Error') ||
          bodyText.includes('This page could not be found')
        ) {
          recordFinding({
            severity: 'ALTA',
            category: 'Error Crítico UI',
            module: mod.name,
            route: mod.route,
            title: `Pantalla de error fatal detectada en ${mod.route}`,
            description: `El módulo mostró un mensaje de error de aplicación o página no encontrada.`,
            recommendation: `Revisar el componente React y logs del servidor en ${mod.route} antes de promover a main.`,
          });
          throw new Error(`Error de aplicación visible en ${mod.route}`);
        }

        // 1. Evaluar rendimiento de carga inicial
        const maxLoad = mod.maxExpectedLoadMs ?? 5000;
        if (loadMs > maxLoad) {
          recordFinding({
            severity: loadMs > 9000 ? 'ALTA' : 'MEDIA',
            category: 'Rendimiento / Flujo',
            module: mod.name,
            route: mod.route,
            title: `Carga lenta en ${mod.name} (${(loadMs / 1000).toFixed(1)}s)`,
            description: `El módulo ${mod.route} tardó ${loadMs}ms en estabilizarse (umbral recomendado: ${maxLoad}ms).`,
            recommendation: `Revisar consultas pesadas a Supabase sin paginación o efectos repetidos al montar ${mod.route}.`,
          });
        }

        // 2. Recorrer de forma segura hasta 6 pestañas visibles (solo lectura: role="tab")
        const tabs = page.locator('[role="tab"]:visible');
        const tabCount = Math.min(await tabs.count(), 6);
        for (let i = 0; i < tabCount; i++) {
          const tab = tabs.nth(i);
          const isDisabled = await tab.isDisabled().catch(() => true);
          if (isDisabled) continue;
          const label = ((await tab.innerText().catch(() => '')) || `Pestaña ${i + 1}`).trim();
          await tab.click({ timeout: 5_000 }).catch(() => {});
          await page.waitForTimeout(450);

          const tabErrorVisible = await page
            .getByText(/Application error|Unhandled Runtime Error/i)
            .isVisible()
            .catch(() => false);
          if (tabErrorVisible) {
            recordFinding({
              severity: 'ALTA',
              category: 'Error en Pestaña',
              module: mod.name,
              route: mod.route,
              title: `Error al abrir pestaña "${label}" en ${mod.name}`,
              description: `Al cambiar a la pestaña "${label}" dentro de ${mod.route}, apareció un error de renderizado.`,
              recommendation: `Validar datos nulos o estados iniciales dentro de la pestaña "${label}" de ${mod.route}.`,
            });
          }
        }

        // 3. Revisión visual de desborde horizontal en escritorio (1366px) y móvil (390px)
        const desktopOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        if (desktopOverflow > 12) {
          recordFinding({
            severity: 'BAJA',
            category: 'Mejora Visual / UX',
            module: mod.name,
            route: mod.route,
            title: `Desborde horizontal en escritorio (+${desktopOverflow}px) en ${mod.name}`,
            description: `En resolución 1366px el contenido excede el ancho de pantalla por ${desktopOverflow}px.`,
            recommendation: `Envolver tablas anchas con overflow-x-auto y ajustar anchos fijos en ${mod.route}.`,
          });
        }

        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(300);
        const mobileOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        if (mobileOverflow > 16) {
          recordFinding({
            severity: 'MEDIA',
            category: 'Mejora Visual / Móvil',
            module: mod.name,
            route: mod.route,
            title: `Desborde horizontal en móvil (+${mobileOverflow}px) en ${mod.name}`,
            description: `En pantalla móvil (390px) el módulo ${mod.route} sobresale horizontalmente ${mobileOverflow}px, dificultando el uso táctil.`,
            recommendation: `Ajustar grillas responsive, botones o contenedores con overflow-x-auto en ${mod.route}.`,
          });
        }

        // 4. Reportar errores de red (Supabase / API) detectados durante la visita
        if (failedRequests.length > 0) {
          const uniqueFailed = Array.from(
            new Map(failedRequests.map((r) => [`${r.status}:${r.method}:${r.url}`, r])).values()
          );
          const has5xx = uniqueFailed.some((r) => r.status >= 500);
          const summary = uniqueFailed
            .slice(0, 5)
            .map((r) => `[${r.status} ${r.method}] ${r.url}`)
            .join(' | ');

          recordFinding({
            severity: has5xx ? 'ALTA' : 'MEDIA',
            category: 'API / Base de Datos',
            module: mod.name,
            route: mod.route,
            title: `${uniqueFailed.length} petición(es) fallida(s) en ${mod.name}`,
            description: `Durante la carga/navegación de ${mod.route} fallaron llamadas HTTP: ${summary}`,
            recommendation: `Revisar permisos RLS, columnas faltantes o endpoints en Supabase/Next.js invocados por ${mod.route}.`,
          });
        }

        // 5. Reportar errores de consola React/JS
        if (consoleErrors.length > 0) {
          const uniqueConsole = Array.from(new Set(consoleErrors)).slice(0, 3);
          recordFinding({
            severity: 'MEDIA',
            category: 'Consola / Estabilidad',
            module: mod.name,
            route: mod.route,
            title: `${consoleErrors.length} error(es) de consola en ${mod.name}`,
            description: uniqueConsole.join(' | '),
            recommendation: `Corregir errores/advertencias de consola en ${mod.route} para evitar fallos intermitentes en el flujo.`,
          });
        }

        // 6. Errores fatales JS no capturados -> fallan el test y crean hallazgo ALTA
        expect(
          pageErrors,
          `Excepciones JS no capturadas en ${mod.route}: ${pageErrors.join(' | ')}`
        ).toEqual([]);
      } finally {
        page.off('pageerror', onPageError);
        page.off('console', onConsole);
        page.off('response', onResponse);
      }
    });
  }
});
