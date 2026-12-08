import { expect, test, type Locator, type Page } from '@playwright/test';

const userId = '11111111-1111-4111-8111-111111111111';
const companyId = '22222222-2222-4222-8222-222222222222';
const user = { id: userId, email: 'usuario@example.test', aud: 'authenticated' };
const accessToken = 'fixture-session';
const jobs = Array.from({ length: 70 }, (_, index) => ({
  id: '33333333-3333-4333-8333-' + String(index).padStart(12, '0'),
  filename: 'Comprobante-' + (index + 1) + '.jpeg',
  status: 'uploaded', file_bytes: 2048, mime_type: 'image/jpeg',
}));

const pressExtract = (button: Locator, isMobile: boolean) =>
  isMobile ? button.tap() : button.click();

async function openUploads(page: Page, respond: (attempt: number) => Promise<boolean>) {
  const confirmations: unknown[] = [];
  let queued = false;
  await page.addInitScript(({ user, accessToken, companyId }) => {
    // Simulates a mobile engine with AbortController but no throwIfAborted.
    Reflect.deleteProperty(AbortSignal.prototype, 'throwIfAborted');
    localStorage.setItem('sb-declarix-test-auth-token', JSON.stringify({
      access_token: accessToken, refresh_token: 'fixture-refresh',
      expires_at: Math.floor(Date.now() / 1000) + 3600, user,
    }));
    localStorage.setItem('declarix:company:' + user.id, companyId);
  }, { user, accessToken, companyId });
  await page.route('https://declarix-test.supabase.co/**', async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/auth/v1/user') return route.fulfill({ json: user });
    if (pathname === '/rest/v1/organizations') return route.fulfill({ json: [{
      id: companyId, name: 'Empresa de prueba', accountant_id: userId, archived: false,
    }] });
    if (pathname === '/rest/v1/extraction_jobs') return route.fulfill({
      json: jobs.map(job => queued ? { ...job, status: 'queued' } : job),
    });
    if (pathname === '/rest/v1/invoices') return route.fulfill({ json: [] });
    return route.abort();
  });
  await page.route('**/api/developer-formats', route => route.fulfill({ json: { allowed: false } }));
  await page.route('**/api/process-jobs', route => route.fulfill({ json: { worked: false, processed: 0 } }));
  await page.route('**/api/documents', async route => {
    expect(route.request().headers().authorization).toBe('Bearer ' + accessToken);
    confirmations.push(route.request().postDataJSON());
    if (await respond(confirmations.length)) {
      queued = true;
      return route.fulfill({ json: { started: 70 } });
    }
    return route.fulfill({ status: 502, contentType: 'text/html', body: '<p>Gateway unavailable</p>' });
  });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/upload');
  await expect(page.getByRole('heading', { name: 'Cargar documentos' })).toBeVisible();
  return { confirmations, errors };
}

test('confirma 70 archivos con un clic y mantiene el progreso visible', async ({ page, isMobile }) => {
  let confirm!: (ok: boolean) => void;
  const response = new Promise<boolean>(resolve => { confirm = resolve; });
  const { confirmations, errors } = await openUploads(page, () => response);
  const button = page.getByRole('button', { name: 'Extraer (70)' });
  await button.scrollIntoViewIfNeeded();
  const before = await button.boundingBox();
  await pressExtract(button, isMobile);
  const starting = page.getByRole('button', { name: /Confirmando extracción/ });
  await expect(starting).toBeDisabled();
  await expect.poll(() => confirmations.length).toBe(1);
  expect(confirmations[0]).toEqual({ action: 'start', companyId, jobIds: jobs.map(job => job.id) });
  expect(Math.abs((await starting.boundingBox())!.y - before!.y)).toBeLessThan(3);
  confirm(true);
  await expect(page.getByText(/70 en cola/)).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Extraer (70)' })).toHaveCount(0);
  expect(confirmations).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('muestra el fallo junto al botón y permite reintentar el mismo lote', async ({ page, isMobile }) => {
  const { confirmations, errors } = await openUploads(page, async attempt => attempt === 2);
  const button = page.getByRole('button', { name: 'Extraer (70)' });
  await pressExtract(button, isMobile);
  const error = page.getByRole('alert').filter({ hasText: 'No se pudo confirmar la extracción' });
  await expect(error).toBeInViewport();
  await expect(button).toBeEnabled();
  await pressExtract(button, isMobile);
  await expect(page.getByText(/70 en cola/)).toBeInViewport();
  expect(confirmations).toHaveLength(2);
  expect(confirmations[0]).toEqual(confirmations[1]);
  expect(errors).toEqual([]);
});
