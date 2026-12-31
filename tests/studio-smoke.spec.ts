import { test, expect } from '@playwright/test';

/**
 * Verificación inicial (Smoke Test) contra el entorno publicado de Studio.
 * No modifica datos ni crea registros; sirve para confirmar que Playwright,
 * el navegador Chromium y la URL de Studio responden correctamente antes de
 * ejecutar los flujos completos de procesos de la oficina virtual de 2 agentes.
 */
test.describe('NexWay ERP Studio — Smoke Check', () => {
  test('La pantalla /login carga correctamente con formulario corporativo y sin errores fatales', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const response = await page.goto('/login', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response!.status()).toBeLessThan(400);

    await expect(page.getByRole('heading', { name: /NexWay ERP/i })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Acceso Corporativo Protegido/i)).toBeVisible();
    await expect(page.locator('input[type="email"], input[placeholder*="usuario@"]').first()).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.getByRole('button', { name: /Iniciar Sesión/i })).toBeVisible();

    expect(pageErrors, `Errores JS no capturados en /login: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Rutas protegidas (/billing) redirigen a /login sin sesión activa', async ({ page }) => {
    await page.goto('/billing', { waitUntil: 'domcontentloaded' });
    await page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 20_000 });
    await expect(page.getByRole('button', { name: /Iniciar Sesión/i })).toBeVisible();
  });
});
