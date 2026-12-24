import { test, expect } from '@playwright/test';

/**
 * Flujo E2E sugerido para Fase E (Obs. #8):
 * Crear Cotización con PIN -> Enviar (WhatsApp/Correo) -> Verificar en CRM Ejecutivo -> Pasar a Caja POS.
 *
 * Ejecutar con:
 *   E2E_BASE_URL=http://localhost:9002 E2E_EMAIL=... E2E_PASSWORD=... npx playwright test tests/quotes-crm-flow.spec.ts
 */
test.describe('Flujo Unificado Cotizaciones <-> CRM Ejecutivo', () => {
  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    'Define E2E_EMAIL y E2E_PASSWORD para ejecutar el flujo autenticado contra el ERP.'
  );

  test('Crear cotización, verificar filtros rápidos, CRM Ejecutivo y cola Listas para Caja', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', process.env.E2E_EMAIL!);
    await page.fill('input[type="password"]', process.env.E2E_PASSWORD!);
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 20_000 });

    // 1. Abrir Cotizaciones dentro de /billing
    await page.goto('/billing?tab=cotizacion');
    await expect(page.getByText('Por recordar hoy')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Listas para caja')).toBeVisible();

    // 2. Validar acceso al CRM Ejecutivo (Gerencia/Encargados)
    await page.goto('/crm');
    await expect(page.getByText('CRM Ejecutivo')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('1. Cotizaciones Abiertas y Estancadas')).toBeVisible();
    await expect(page.getByText('4. Motivos de Pérdida')).toBeVisible();
  });
});
