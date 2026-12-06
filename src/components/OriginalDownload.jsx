import { useEffect, useRef, useState } from 'react';
import { getStorageProvider } from '../services/storage/StorageProvider';
import { downloadJobOriginal } from '../services/jobService';

const extensions = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'application/pdf': 'pdf', 'application/xml': 'xml', 'text/xml': 'xml',
};

export default function OriginalDownload({ id, jobId, filename, compact = false }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  useEffect(() => () => { request.current = null; }, [id, jobId]);

  async function download() {
    if (request.current) return;
    const token = {};
    request.current = token;
    setLoading(true);
    setError('');
    try {
      const blob = jobId
        ? await downloadJobOriginal(jobId)
        : await getStorageProvider().getImage(id);
      if (request.current !== token) return;
      if (!blob) {
        setError('Este comprobante no tiene un original disponible.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename || `comprobante-${id}.${extensions[blob.type.split(';')[0]] || 'bin'}`;
      document.body.appendChild(link);
      try { link.click(); }
      finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    } catch {
      if (request.current === token) setError('No se pudo descargar el original. Vuelve a intentarlo.');
    } finally {
      if (request.current === token) {
        request.current = null;
        setLoading(false);
      }
    }
  }

  return <div className={compact ? undefined : 'card'}>
    {!compact && <>
      <h3 className="card-title">Archivo original</h3>
      <p className="text-muted mb-3">{filename || 'Descárgalo para abrirlo fuera de Declarix.'}</p>
      {id && <p className="text-xs text-muted mb-3" style={{ overflowWrap: 'anywhere' }}>Referencia de archivo <code>{id}</code></p>}
    </>}
    <button type="button" className="btn btn-secondary" onClick={download} disabled={loading}>
      {loading ? 'Descargando…' : 'Descargar original'}
    </button>
    {error && <p role="alert" className="text-muted mt-4">{error}</p>}
  </div>;
}
