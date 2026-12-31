import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, type BrowserContext, type Page, type Request, type Response } from '@playwright/test';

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

interface FailedHttpCall {
  status: number;
  method: string;
  url: string;
  bodySnippet: string;
}

interface FailedNetworkRequest {
  url: string;
  resourceType: string;
  errorText: string;
}

const AUTH_STATE_PATH = path.join(os.tmpdir(), 'nexway-studio-auth.json');

const ERP_MODULES: ModuleAuditTarget[] = [
  { name: 'Panel Principal', route: '/dashboard', maxExpectedLoadMs: 5000 },
  { name: 'Facturación y POS', route: '/billing', maxExpectedLoadMs: 5500 },
  { name: 'Compras y Proveedores', route: '/compras', maxExpectedLoadMs: 5500 },
  { name: 'Logística e Inventario', route: '/logistica', maxExpectedLoadMs: 5500 },
  { name: 'Finanzas y Tesorería', route: '/finanzas', maxExpectedLoadMs: 5500 },
  { name: 'Contabilidad', route: '/accounting', maxExpectedLoadMs: 5500 },
  { name: 'CRM y Cotizaciones', route: '/crm', maxExpectedLoadMs: 5500 },
  { name: 'Directorio', route: '/directorio', maxExpectedLoadMs: 5500 },
  { name: 'Recursos Humanos', route: '/rrhh', maxExpectedLoadMs: 5500 },
  { name: 'Gerencia y Dirección', route: '/management', maxExpectedLoadMs: 5500 },
  { name: 'Institucional', route: '/institutional', maxExpectedLoadMs: 5500 },
  { name: 'Administración', route: '/superadmin', maxExpectedLoadMs: 5500, allowRedirect: true },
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
    lower.includes('chrome-extension://')
  );
}

/**
 * Auditoría integral de solo lectura para NexWay ERP (entorno Studio / rama test).
 *
 * - Inicia sesión UNA sola vez y reutiliza `storageState` aislado por módulo,
 *   de modo que un fallo o lentitud en un módulo NUNCA detiene los módulos restantes.
 * - Captura el cuerpo exacto de errores HTTP 4xx/5xx de Supabase/API y las URLs exactas
 *   de errores de red/SSL (`requestfailed`).
 * - NUNCA crea, edita ni elimina registros (100% seguro con datos reales).
 */
test.describe('NexWay ERP Studio — Auditoría Integral de Solo Lectura', () => {
  test.describe.configure({ mode: 'default', timeout: 60_000 });

  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    'Define E2E_EMAIL y E2E_PASSWORD para ejecutar la auditoría autenticada de solo lectura.'
  );

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 850 },
    });
    const page = await context.newPage();

    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page
      .locator('input[type="email"], input[placeholder*="usuario@"]')
      .first()
      .fill(process.env.E2E_EMAIL!);
    await page.locator('input[type="password"]').fill(process.env.E2E_PASSWORD!);
    await page.getByRole('button', { name: /Iniciar Sesión/i }).click();

    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 25_000 });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});

    await context.storageState({ path: AUTH_STATE_PATH });
    await context.close();
  });

  test.afterAll(() => {
    if (fs.existsSync(AUTH_STATE_PATH)) {
      fs.rmSync(AUTH_STATE_PATH, { force: true });
    }
  });

  for (const mod of ERP_MODULES) {
    test(`Auditar módulo ${mod.name} (${mod.route}) en modo solo lectura`, async ({ browser }) => {
      const context: BrowserContext = await browser.newContext({
        storageState: AUTH_STATE_PATH,
        viewport: { width: 1366, height: 850 },
      });
      const page: Page = await context.newPage();

      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      const failedHttp: FailedHttpCall[] = [];
      const failedNet: FailedNetworkRequest[] = [];
      const pendingBodyReads: Promise<void>[] = [];

      const onPageError = (err: Error) => {
        if (!isIgnorableNoise(err.message)) {
          pageErrors.push(err.message.slice(0, 300));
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

      const onRequestFailed = (req: Request) => {
        const url = req.url();
        const errText = req.failure()?.errorText || 'net::ERR_FAILED';
        if (isIgnorableNoise(url) || errText === 'net::ERR_ABORTED') return;
        failedNet.push({
          url: url.slice(0, 220),
          resourceType: req.resourceType(),
          errorText: errText,
        });
      };

      const onResponse = (res: Response) => {
        const status = res.status();
        const url = res.url();
        if (status < 400 || isIgnorableNoise(url)) return;

        const method = res.request().method();
        const reader = res
          .text()
          .then((body) => {
            failedHttp.push({
              status,
              method,
              url: url.slice(0, 260),
              bodySnippet: body.replace(/\s+/g, ' ').trim().slice(0, 240),
            });
          })
          .catch(() => {
            failedHttp.push({
              status,
              method,
              url: url.slice(0, 260),
              bodySnippet: '',
            });
          });
        pendingBodyReads.push(reader);
      };

      page.on('pageerror', onPageError);
      page.on('console', onConsole);
      page.on('requestfailed', onRequestFailed);
      page.on('response', onResponse);

      try {
        const startTime = Date.now();
        const response = await page.goto(mod.route, { waitUntil: 'domcontentloaded', timeout: 25_000 });
        await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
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
        const maxLoad = mod.maxExpectedLoadMs ?? 5500;
        if (loadMs > maxLoad) {
          recordFinding({
            severity: loadMs > 10_000 ? 'ALTA' : 'MEDIA',
            category: 'Rendimiento / Flujo',
            module: mod.name,
            route: mod.route,
            title: `Carga lenta en ${mod.name} (${(loadMs / 1000).toFixed(1)}s)`,
            description: `El módulo ${mod.route} tardó ${loadMs}ms en estabilizarse (umbral recomendado: ${maxLoad}ms).`,
            recommendation: `Revisar consultas pesadas a Supabase sin paginación o efectos repetidos al montar ${mod.route}.`,
          });
        }

        // 2. Recorrer de forma segura hasta 6 pestañas principales del primer tablist visible
        const primaryTabList = page.locator('[role="tablist"]:visible').first();
        const hasTabList = (await primaryTabList.count()) > 0;
        const tabs = primaryTabList.locator('[role="tab"]:visible');
        const initialTabCount = hasTabList ? Math.min(await tabs.count(), 6) : 0;
        const tabLoopStart = Date.now();
        for (let i = 0; i < initialTabCount; i++) {
          const liveCount = await tabs.count();
          if (i >= liveCount) break;

          if (Date.now() - tabLoopStart > 15_000) {
            recordFinding({
              severity: 'MEDIA',
              category: 'Rendimiento / Pestañas',
              module: mod.name,
              route: mod.route,
              title: `Navegación lenta entre pestañas en ${mod.name}`,
              description: `La exploración de pestañas en ${mod.route} superó 15s al llegar a la pestaña #${i + 1} de ${initialTabCount}.`,
              recommendation: `Optimizar carga diferida (lazy load) de datos pesados al cambiar pestañas en ${mod.route}.`,
            });
            break;
          }

          const tab = tabs.nth(i);
          const isDisabled = await tab.isDisabled({ timeout: 2_000 }).catch(() => true);
          if (isDisabled) continue;
          const label = ((await tab.innerText({ timeout: 2_000 }).catch(() => '')) || `Pestaña ${i + 1}`).trim();
          const t0 = Date.now();
          let clickTimedOut = false;
          await tab.click({ timeout: 4_000 }).catch(() => {
            clickTimedOut = true;
          });
          const clickMs = Date.now() - t0;

          if (clickTimedOut || clickMs > 3_500) {
            recordFinding({
              severity: 'ALTA',
              category: 'Rendimiento / Bloqueo UI',
              module: mod.name,
              route: mod.route,
              title: `Pestaña "${label}" lenta o bloqueada (${clickMs}ms) en ${mod.name}`,
              description: `Al hacer clic en la pestaña "${label}" dentro de ${mod.route}, la interfaz tardó ${clickMs}ms${clickTimedOut ? ' y superó el tiempo de espera' : ''}.`,
              recommendation: `Revisar renders pesados, listas sin virtualización o bloqueos del hilo principal al activar "${label}" en ${mod.route}.`,
            });
            continue;
          }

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

        await Promise.allSettled(pendingBodyReads);

        // 4. Reportar errores HTTP exactos (Supabase / API) con query y mensaje de error
        if (failedHttp.length > 0) {
          const uniqueHttp = Array.from(
            new Map(failedHttp.map((r) => [`${r.status}:${r.method}:${r.url}`, r])).values()
          );
          const has5xx = uniqueHttp.some((r) => r.status >= 500);
          const details = uniqueHttp
            .slice(0, 4)
            .map((r) => `[${r.status} ${r.method}] ${r.url}${r.bodySnippet ? ` => ${r.bodySnippet}` : ''}`)
            .join(' || ');

          recordFinding({
            severity: has5xx ? 'ALTA' : 'MEDIA',
            category: 'API / Base de Datos',
            module: mod.name,
            route: mod.route,
            title: `${uniqueHttp.length} consulta(s) fallida(s) en ${mod.name}`,
            description: details,
            recommendation: `Corregir nombres de tablas/columnas o políticas RLS de las consultas fallidas en ${mod.route}.`,
          });
        }

        // 5. Reportar errores de red/SSL exactos (ej. ERR_CERT_AUTHORITY_INVALID) con la URL culpable
        if (failedNet.length > 0) {
          const uniqueNet = Array.from(
            new Map(failedNet.map((r) => [`${r.errorText}:${r.url}`, r])).values()
          );
          const details = uniqueNet
            .slice(0, 4)
            .map((r) => `[${r.errorText} (${r.resourceType})] ${r.url}`)
            .join(' || ');

          recordFinding({
            severity: 'MEDIA',
            category: 'Red / Certificado SSL',
            module: mod.name,
            route: mod.route,
            title: `${uniqueNet.length} recurso(s) con fallo de red/SSL en ${mod.name}`,
            description: details,
            recommendation: `Reemplazar o corregir el certificado/URL de los recursos bloqueados para eliminar errores en consola.`,
          });
        }

        // 6. Reportar errores de consola no duplicados con red
        const nonRedundantConsole = Array.from(new Set(consoleErrors)).filter(
          (msg) => !msg.startsWith('Failed to load resource:')
        );
        if (nonRedundantConsole.length > 0) {
          recordFinding({
            severity: 'MEDIA',
            category: 'Consola / Estabilidad',
            module: mod.name,
            route: mod.route,
            title: `${nonRedundantConsole.length} error(es) de consola JS en ${mod.name}`,
            description: nonRedundantConsole.slice(0, 3).join(' || '),
            recommendation: `Corregir errores de consola React/JS en ${mod.route}.`,
          });
        }

        // 7. Excepciones JS no capturadas
        expect(
          pageErrors,
          `Excepciones JS no capturadas en ${mod.route}: ${pageErrors.join(' | ')}`
        ).toEqual([]);
      } finally {
        page.off('pageerror', onPageError);
        page.off('console', onConsole);
        page.off('requestfailed', onRequestFailed);
        page.off('response', onResponse);
        await context.close();
      }
    });
  }
});
