# Declarix personal y archivo de originales

## Aplicar el cambio sin interrumpir el trabajo

1. La migración conserva las identidades vigentes y rechaza altas nuevas en
   `auth.users`. También se puede desactivar el interruptor de registro en Auth
   para presentar el mensaje nativo de Supabase. Se conservan sesiones y RLS.
2. Verificar el consumo real de la organización en Supabase. La migración elimina
   la cuota interna de preparación, no amplía la cuota de Supabase ni cambia
   los límites por archivo, las cargas en vuelo o el presupuesto de OCR.
3. En datos de prueba, verificar inicio con contraseña, enlace mágico sin alta,
   creación de empresa, carga, extracción, revisión, exportación y descarga.
   El detalle de un comprobante guardado no solicita su imagen al abrirse.
   La cola, revisión, detalle y diagnóstico descargan solo a petición. El
   trabajador ya no genera vistas previas y sigue leyendo los originales.

## Archivo fuera de Supabase

- **Archivo consultable desde celular:** Cloudflare R2 Standard privado. Dentro
  de la franquicia no requiere cuota fija de Supabase Pro; R2 requiere activar
  facturación, y el exceso puede cobrarse. Usar credenciales de servidor acotadas
  al bucket, carga/descarga firmadas con vencimiento corto y sin enlaces públicos.
- **Archivo local:** conservar los originales en una carpeta privada de Windows
  y una segunda copia en un disco independiente. El índice HTML local enlaza cada
  archivo y permite buscar por proveedor, folio o referencia. El script
  `scripts/archive-originals.mjs` copia un inventario privado mediante Storage
  API y verifica cada descarga por tamaño y SHA-256. La carpeta y el inventario
  contienen datos reales y se guardan fuera del repositorio.

  Para copiar, guardar el inventario como `Inventario.json` en la carpeta local
  y ejecutar `node scripts/archive-originals.mjs <carpeta> copy` con
  `DECLARIX_ARCHIVE_URL` y `DECLARIX_ARCHIVE_KEY` en el entorno. La clave puede
  ser publicable si también se proporciona una sesión del propietario mediante
  `DECLARIX_ARCHIVE_EMAIL` y `DECLARIX_ARCHIVE_PASSWORD`; mantener las
  credenciales fuera de Git y de las salidas de terminal. Ejecutar el mismo
  comando con `verify` para comprobar la copia sin conectarse a la nube.
  La ingestión y el OCR siguen usando Supabase temporalmente.

Antes de eliminar objetos de Supabase:

1. Inventariar originales en `documents` e `images` y vincular todas las
   referencias existentes (IDs de comprobante/trabajo, empresa, ruta del objeto).
   Revisar también los objetos de `document-previews`; son derivados, no sustituyen
   a un original. Preservar PDF y XML junto a las fotografías.
2. Copiar, no mover: conservar un manifiesto privado de rutas, tamaños y SHA-256.
   Verificar conteos, tamaños y hashes contra el destino y ensayar restauración.
3. Probar que un comprobante autorizado descarga el original correcto y que
   otra cuenta no puede acceder. Con R2, validar también una boleta nueva:
   carga, lectura por el trabajador de OCR y revisión; actualizar la rutina de
   respaldo para cubrir el nuevo destino. Con archivo manual, acreditar que
   la referencia y copia cifrada permiten recuperar el archivo exacto.
4. Mantener los 70 pendientes sin cambios durante el ensayo. Para vaciar
   Supabase por lotes, empezar por originales ya archivados y comprobados.
   Nunca eliminar originales pendientes de extracción ni objetos de origen
   con referencias sin migrar. Solicitar confirmación del lote exacto y borrar
   mediante Storage API, nunca mediante SQL sobre `storage.objects`.
   No ejecutar `sync --delete` ni vaciar buckets completos.
