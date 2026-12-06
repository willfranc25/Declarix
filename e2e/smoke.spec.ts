import { test, expect } from '@playwright/test';

/**
 * Smoke tests del shell de la aplicación (sin backend).
 * Sin credenciales Supabase la app opera en modo local y las rutas
 * protegidas redirigen a /login: eso es exactamente lo que se valida.
 */

test('la raíz abre el acceso privado sin inscripción pública', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('heading', { name: 'Acceso a Declarix' })).toBeVisible();
  await expect(page.getByText(/Regístrate|Crear cuenta|suscripción/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Iniciar con enlace mágico' }).click();
  await expect(page.getByLabel('Correo electrónico')).toBeVisible();
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Enviar enlace a mi correo' })).toBeVisible();
});

test('las páginas legales son públicas', async ({ page }) => {
  await page.goto('/terminos');
  await expect(page.locator('h1')).toContainText('Términos');
  await page.goto('/privacidad');
  await expect(page.locator('h1')).toContainText('privacidad');
});

test('la página de login muestra la marca y el formulario', async ({ page }, testInfo) => {
  await page.goto('/login');

  await expect(page).toHaveTitle(/Declarix/);
  await expect(page.getByRole('heading', { name: 'Acceso a Declarix' })).toBeVisible();
  // En móvil el panel de marca se oculta para dejar espacio al formulario.
  if (testInfo.project.name !== 'mobile')
    await expect(page.locator('.login-brand-logo')).toContainText('Declarix');
  await expect(page.locator('input[type="email"]').first()).toBeVisible();
  await expect(page.locator('input[type="password"]').first()).toBeVisible();
  await expect(page.locator('button[type="submit"]').first()).toBeVisible();

  // Sin restos del branding anterior
  await expect(page.locator('body')).not.toContainText('Saludent');
});

test('las rutas protegidas exigen sesión', async ({ page }) => {
  for (const route of ['/upload', '/reports', '/settings']) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login/);
  }
});

test('no hay errores de consola al cargar el login', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
});
