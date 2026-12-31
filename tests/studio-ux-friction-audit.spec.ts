import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';

interface UxFinding {
  severity: 'ALTA' | 'MEDIA' | 'BAJA';
  category: 'Botones o Funciones Duplicadas' | 'Acortar Proceso / UX';
  module: string;
  route: string;
  title: string;
  description: string;
  recommendation: string;
}

const AUTH_STATE_PATH = path.join(os.tmpdir(), 'nexway-studio-ux-auth.json');

const MODULES = [
  { name: 'Panel Principal', route: '/dashboard' },
  { name: 'Facturación y POS', route: '/billing' },
  { name: 'Compras y Proveedores', route: '/compras' },
  { name: 'Logística e Inventario', route: '/logistica' },
  { name: 'Finanzas y Tesorería', route: '/finanzas' },
  { name: 'Contabilidad', route: '/accounting' },
  { name: 'CRM y Cotizaciones', route: '/crm' },
  { name: 'Directorio', route: '/directorio' },
  { name: 'Recursos Humanos', route: '/rrhh' },
  { name: 'Gerencia y Dirección', route: '/management' },
  { name: 'Institucional', route: '/institutional' },
];

const IGNORED_BUTTON_LABELS = new Set([
  'ver',
  'editar',
  'eliminar',
  'borrar',
  'cerrar',
  'cancelar',
  'guardar',
  'imprimir',
  'descargar',
  'copiar',
  'detalle',
  'detalles',
  'abrir',
  'seleccionar',
  'todos',
  'todas',
  'siguiente',
  'anterior',
  'hoy',
  'mes',
  'año',
  'semana',
  'filtrar',
  'limpiar',
  'buscar',
  'ok',
  'sí',
  'no',
]);

function recordUxFinding(finding: UxFinding): void {
  test.info().annotations.push({
    type: 'qa-finding',
    description: JSON.stringify(finding),
  });
}

function normalizeLabel(raw: string): string {
  return raw
    .replace(/\(\d+\)/g, '')
    .replace(/\d+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Auditor automático de botones duplicados, funciones repetidas entre módulos
 * y fricción/sobrecarga de procesos en NexWay ERP (Studio / rama test).
 * 100% solo lectura y 0 tokens de IA.
 */
test.describe('NexWay ERP Studio — Auditoría de Duplicados y Simplificación UX', () => {
  test.describe.configure({ mode: 'default', timeout: 60_000 });

  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    'Define E2E_EMAIL y E2E_PASSWORD para ejecutar la auditoría UX.'
  );

  const globalTabMap = new Map<string, { label: string; modules: Set<string> }>();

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

  for (const mod of MODULES) {
    test(`Analizar duplicados y fricción UX en ${mod.name} (${mod.route})`, async ({ browser }) => {
      const context = await browser.newContext({
        storageState: AUTH_STATE_PATH,
        viewport: { width: 1366, height: 850 },
      });
      const page = await context.newPage();

      try {
        const res = await page.goto(mod.route, { waitUntil: 'domcontentloaded', timeout: 25_000 });
        await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
        await page.waitForTimeout(700);

        expect(res).not.toBeNull();
        expect(res!.status()).toBeLessThan(400);

        const metrics = await page.evaluate(() => {
          const isVisible = (el: Element): boolean => {
            const rect = el.getBoundingClientRect();
            const style = window.getComputedStyle(el);
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              style.display !== 'none' &&
              style.visibility !== 'hidden' &&
              style.opacity !== '0'
            );
          };

          const mainArea = document.querySelector('main') || document.body;

          // 1. Botones visibles fuera de filas de tablas (tbody/tr) y fuera del sidebar (nav/aside)
          const allButtons = Array.from(mainArea.querySelectorAll('button, [role="button"]')).filter((el) => {
            if (!isVisible(el)) return false;
            if (el.closest('aside, nav, tbody')) return false;
            if (el.getAttribute('role') === 'tab') return false;
            return true;
          });

          const buttonLabels = allButtons
            .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
            .filter((txt) => txt.length >= 3 && txt.length <= 48);

          // 2. Pestañas visibles en el módulo
          const allTabs = Array.from(mainArea.querySelectorAll('[role="tab"]'))
            .filter(isVisible)
            .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
            .filter((txt) => txt.length >= 2);

          // 3. Total de inputs visibles en pantalla inicial (mide sobrecarga de formulario)
          const visibleInputs = Array.from(
            mainArea.querySelectorAll('input:not([type="hidden"]), select, textarea')
          ).filter((el) => isVisible(el) && !el.closest('aside, nav')).length;

          return {
            buttonLabels,
            totalActionButtons: allButtons.length,
            allTabs,
            visibleInputs,
          };
        });

        // Registrar pestañas para análisis cruzado entre módulos
        for (const tabLabel of metrics.allTabs) {
          const key = normalizeLabel(tabLabel);
          if (key.length < 4) continue;
          const entry = globalTabMap.get(key) || { label: tabLabel, modules: new Set<string>() };
          entry.modules.add(`${mod.name} (${mod.route})`);
          globalTabMap.set(key, entry);
        }

        // A. Detectar botones duplicados dentro de la misma pantalla
        const counts = new Map<string, { raw: string; count: number }>();
        for (const raw of metrics.buttonLabels) {
          const norm = normalizeLabel(raw);
          if (norm.length < 4 || IGNORED_BUTTON_LABELS.has(norm)) continue;
          const prev = counts.get(norm) || { raw, count: 0 };
          prev.count += 1;
          counts.set(norm, prev);
        }

        const duplicatedButtons = Array.from(counts.values()).filter((entry) => entry.count >= 2);
        if (duplicatedButtons.length > 0) {
          const summary = duplicatedButtons
            .slice(0, 6)
            .map((d) => `"${d.raw}" (×${d.count})`)
            .join(', ');

          recordUxFinding({
            severity: duplicatedButtons.length >= 3 ? 'MEDIA' : 'BAJA',
            category: 'Botones o Funciones Duplicadas',
            module: mod.name,
            route: mod.route,
            title: `${duplicatedButtons.length} botón(es) duplicado(s) en ${mod.name}`,
            description: `En la pantalla inicial de ${mod.route} aparecen acciones repetidas fuera de tablas: ${summary}.`,
            recommendation: `Unificar cada acción repetida en un solo botón principal en la barra superior de ${mod.route} para reducir confusión visual.`,
          });
        }

        // B. Detectar sobrecarga de pestañas o exceso de botones en pantalla
        if (metrics.allTabs.length >= 8) {
          recordUxFinding({
            severity: 'MEDIA',
            category: 'Acortar Proceso / UX',
            module: mod.name,
            route: mod.route,
            title: `Sobrecarga de ${metrics.allTabs.length} pestañas visibles en ${mod.name}`,
            description: `El módulo ${mod.route} expone ${metrics.allTabs.length} pestañas simultáneas (${metrics.allTabs.slice(0, 8).join(', ')}...), lo que alarga la curva de aprendizaje y los clics diarios.`,
            recommendation: `Agrupar sub-vistas secundarias en un menú "Más opciones" o consolidar pestañas poco usadas para dejar máximo 4–5 pestañas principales en ${mod.route}.`,
          });
        }

        if (metrics.totalActionButtons >= 22) {
          recordUxFinding({
            severity: 'MEDIA',
            category: 'Acortar Proceso / UX',
            module: mod.name,
            route: mod.route,
            title: `Demasiados botones visibles (${metrics.totalActionButtons}) en ${mod.name}`,
            description: `La vista inicial de ${mod.route} muestra ${metrics.totalActionButtons} botones interactivos simultáneos y ${metrics.visibleInputs} campos visibles.`,
            recommendation: `Destacar 1–2 acciones primarias del puesto y mover herramientas secundarias (exportar, modo ligero, configuración) a un menú compacto.`,
          });
        }

        // C. Revisión rápida en móvil: detectar botones demasiado pequeños para uso táctil
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(250);
        const tinyTapTargets = await page.evaluate(() => {
          const mainArea = document.querySelector('main') || document.body;
          return Array.from(mainArea.querySelectorAll('button, [role="tab"]'))
            .filter((el) => {
              if (el.closest('aside, nav, tbody')) return false;
              const r = el.getBoundingClientRect();
              const txt = (el.textContent || '').trim();
              return r.width > 0 && r.height > 0 && r.height < 28 && txt.length >= 2;
            })
            .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
            .slice(0, 5);
        });

        if (tinyTapTargets.length >= 3) {
          recordUxFinding({
            severity: 'BAJA',
            category: 'Acortar Proceso / UX',
            module: mod.name,
            route: mod.route,
            title: `Botones muy pequeños en móvil (<28px) en ${mod.name}`,
            description: `En pantalla móvil (390px) hay ${tinyTapTargets.length}+ controles muy delgados difíciles de tocar: ${tinyTapTargets.join(', ')}.`,
            recommendation: `Aumentar altura mínima a h-9 / min-h-[36px] en los botones principales de ${mod.route} para uso táctil rápido.`,
          });
        }
      } finally {
        await context.close();
      }
    });
  }

  test('Resumen cruzado: detectar funciones o pestañas repetidas entre distintos módulos', async () => {
    const crossModuleDupes = Array.from(globalTabMap.values()).filter((entry) => entry.modules.size >= 2);
    for (const dupe of crossModuleDupes.slice(0, 8)) {
      const modsList = Array.from(dupe.modules).join(' ↔ ');
      recordUxFinding({
        severity: 'MEDIA',
        category: 'Botones o Funciones Duplicadas',
        module: 'Arquitectura ERP',
        route: '/dashboard',
        title: `Función/pestaña "${dupe.label}" repetida en ${dupe.modules.size} módulos`,
        description: `La misma pestaña o función ("${dupe.label}") aparece duplicada en: ${modsList}.`,
        recommendation: `Definir un único módulo dueño para "${dupe.label}" y dejar solo un acceso directo en el resto para evitar duplicación de trabajo y confusión del personal.`,
      });
    }
    expect(true).toBe(true);
  });
});
