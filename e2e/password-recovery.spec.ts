import { expect, test } from '@playwright/test';

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'usuario@example.test', aud: 'authenticated' };

test('un enlace vencido permite solicitar uno nuevo con la dirección correcta', async ({ page, baseURL }) => {
  await page.route('https://declarix-test.supabase.co/auth/v1/recover?*', async route => {
    expect(new URL(route.request().url()).searchParams.get('redirect_to')).toBe(`${baseURL}/reset-password`);
    expect(route.request().postDataJSON().email).toBe(user.email);
    await route.fulfill({ json: {} });
  });
  await page.goto('/#error=access_denied&error_code=otp_expired');
  await expect(page).toHaveURL(/\/reset-password\?error_code=otp_expired$/);
  await expect(page.getByText('El enlace venció o ya se usó. Pide uno nuevo.')).toBeVisible();
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByRole('button', { name: 'Enviar enlace de recuperación' }).click();
  await expect(page.getByRole('status')).toHaveText(/recibirás un enlace nuevo/);
});

for (const path of ['/', '/reset-password']) {
  test(`acepta una sesión de recuperación recibida en ${path}`, async ({ page, baseURL }) => {
    const updates: unknown[] = [];
    await page.route('https://declarix-test.supabase.co/**', async route => {
      const request = route.request();
      if (new URL(request.url()).pathname === '/auth/v1/user') {
        if (request.method() === 'PUT') updates.push(request.postDataJSON());
        return route.fulfill({ json: user });
      }
      return route.fulfill({ json: [] });
    });
    await page.route('**/api/developer-formats', route => route.fulfill({ json: { allowed: false } }));
    await page.goto(`${path}#access_token=fixture-session&refresh_token=fixture-refresh&expires_in=3600&token_type=bearer&type=recovery`);
    await expect(page).toHaveURL(/\/reset-password#?$/);
    await page.getByLabel('Contraseña nueva', { exact: true }).fill('fixture-password-1');
    await page.getByLabel('Repite la contraseña').fill('fixture-password-2');
    await page.getByRole('button', { name: 'Guardar contraseña nueva' }).click();
    await expect(page.getByRole('alert')).toContainText(/coinciden/);
    expect(updates).toHaveLength(0);
    await page.getByLabel('Repite la contraseña').fill('fixture-password-1');
    await page.getByRole('button', { name: 'Guardar contraseña nueva' }).click();
    await expect(page).toHaveURL(`${baseURL}/`);
    expect(updates).toMatchObject([{ password: 'fixture-password-1' }]);
  });
}
