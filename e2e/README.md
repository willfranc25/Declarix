# Tests E2E (Playwright)

## Navegador con datos de prueba

```bash
VITE_SUPABASE_URL=https://declarix-test.supabase.co VITE_SUPABASE_ANON_KEY=fixture-public-key pnpm exec vite build
pnpm exec playwright test
```

La integración continua ejecuta escritorio y móvil con Chromium. El flujo de
extracción también se prueba con WebKit en un perfil de iPhone. Además del
acceso privado, la suite confirma 70 archivos desde la pantalla real de carga,
comprueba que el toque no mueva el botón y verifica el reintento tras un fallo.
Las respuestas de sesión, cola y extracción se simulan en el navegador.

## Flujo completo (staging) — requieren infraestructura

El flujo crítico completo (login → subir boleta → revisar → exportar) necesita:

1. Un proyecto Supabase de **staging** con las migraciones aplicadas.
2. Un usuario de prueba (`e2e@test.com`) creado en ese proyecto.
3. Variables al correr:
   ```bash
   VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... npm run build
   E2E_USER=e2e@test.com E2E_PASSWORD=... npx playwright test
   ```
4. Mock del endpoint de IA (`page.route('/api/extract', ...)`) para no gastar
   cuota real del proveedor.

Estos specs se agregan en `e2e/flows/` cuando exista el proyecto de staging;
no deben correr contra producción.
