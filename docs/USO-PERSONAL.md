# Declarix personal y archivo de originales

## Aplicar el cambio sin interrumpir el trabajo

1. Confirmar las identidades vigentes que conservarán acceso. Desactivar el registro
   público en el dashboard de Auth del proyecto alojado antes de quitar la cuota
   comercial en producción; `supabase/config.toml` solo configura el entorno local.
   Mantener las sesiones, RLS y roles. No borrar usuarios ni empresas.
2. Verificar el consumo real de la organización en Supabase. La migración elimina
   la cuota interna de preparación, no amplía la cuota de Supabase ni cambia
   los límites por archivo, las cargas en vuelo o el presupuesto de OCR.
   Posponer la aplicación en producción si no hay espacio físico suficiente.
3. En datos de prueba, verificar inicio con contraseña, enlace mágico sin alta,
   creación de empresa, carga, extracción, revisión, exportación y descarga.
   El detalle de un comprobante guardado no solicita su imagen al abrirse.
   Las imágenes operativas de la cola y revisión siguen disponibles; no quitar
   las fuentes que usan el OCR y la revisión antes del traspaso.

## Archivo fuera de Supabase

- **Archivo consultable desde celular:** Cloudflare R2 Standard privado. Dentro
  de la franquicia no requiere cuota fija de Supabase Pro; R2 requiere activar
  facturación, y el exceso puede cobrarse. Usar credenciales de servidor acotadas
  al bucket, carga/descarga firmadas con vencimiento corto y sin enlaces públicos.
- **Sin activar facturación:** conservar originales en un archivo local cifrado,
  más una segunda copia independiente (disco externo o carpeta privada de Drive
  para la copia cifrada si hay espacio). En Declarix permanece la referencia
  de archivo; se abre manualmente. Esta opción no mueve por sí sola la ingestión
  u OCR: seguir usando un área temporal de Supabase para cargas nuevas.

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
