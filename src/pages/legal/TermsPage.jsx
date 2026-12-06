import LegalLayout from './LegalLayout';

export default function TermsPage() {
  return (
    <LegalLayout title="Términos de servicio" updated="11 de julio de 2026">
      <p>
        Estos términos regulan el uso de Declarix, un servicio de gestión de
        comprobantes tributarios de uso personal en Chile. El acceso es privado.
      </p>

      <h2>1. El servicio</h2>
      <p>
        Declarix permite digitalizar boletas, facturas y otros comprobantes
        mediante fotografías, extraer sus datos con inteligencia artificial,
        revisarlos y exportarlos a planillas de rendición.
      </p>
      <p>
        <strong>Declarix no presta asesoría tributaria ni contable.</strong> La
        extracción automática puede contener errores: eres responsable de revisar
        los datos antes de usarlos en declaraciones, rendiciones o cualquier
        trámite ante el Servicio de Impuestos Internos u otros organismos.
      </p>

      <h2>2. Acceso privado</h2>
      <p>Mantén la contraseña en privado y usa el espacio para tus comprobantes autorizados.</p>

      <h2>3. Contenido y datos</h2>
      <p>
        Los comprobantes, imágenes y datos que subes son tuyos. Nos otorgas
        únicamente el permiso necesario para procesarlos y prestarte el servicio
        (incluido el envío de las imágenes al proveedor de IA para su lectura).
        El tratamiento de datos personales se describe en la{' '}
        <a href="/privacidad">Política de Privacidad</a>.
      </p>

      <h2>4. Uso aceptable</h2>
      <ul>
        <li>No uses el servicio para actividades ilícitas ni para procesar documentos de terceros sin autorización.</li>
        <li>No intentes vulnerar la seguridad ni acceder a datos de otras organizaciones.</li>
      </ul>

      <h2>5. Disponibilidad y garantías</h2>
      <p>
        El servicio se entrega "tal cual". Trabajamos por mantenerlo disponible y
        respaldado, pero no garantizamos disponibilidad ininterrumpida.
      </p>

      <h2>6. Ley aplicable</h2>
      <p>
        Estos términos se rigen por las leyes de la República de Chile. Cualquier
        controversia será conocida por los tribunales ordinarios de justicia de
        Chile.
      </p>

      <h2>Contacto</h2>
      <p>
        Dudas sobre estos términos: <a href="mailto:soporte@declarix.cl">soporte@declarix.cl</a>.
      </p>

    </LegalLayout>
  );
}
