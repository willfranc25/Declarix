import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile, rename } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';

const [folder, mode = 'verify'] = process.argv.slice(2);
if (!folder || !['copy', 'verify'].includes(mode)) {
  throw new Error('Uso: node scripts/archive-originals.mjs <carpeta-local> copy|verify');
}
const root = resolve(folder);
const inventory = JSON.parse(await readFile(resolve(root, 'Inventario.json'), 'utf8'));
const formats = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp',
  'application/pdf': '.pdf', 'application/xml': '.xml', 'text/xml': '.xml' };
const relativePath = ({ bucket, path, mime }) => {
  if (!['documents', 'images'].includes(bucket) ||
      !path.split('/').every(part => /^[a-z0-9][a-z0-9_.-]*$/i.test(part) && !part.endsWith('.'))) {
    throw new Error('Ruta no segura en el inventario.');
  }
  return `Originales/${bucket}/${path}${bucket === 'documents' ? formats[mime] || '.bin' : ''}`;
};
const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const check = (bytes, record, expected) => {
  const hash = digest(bytes);
  if (bytes.length !== record.bytes || (expected && hash !== expected)) {
    throw new Error(`Verificación fallida: ${relativePath(record)}`);
  }
  return hash;
};
const verifiedPath = resolve(root, 'Verificacion.json');
const previous = await readFile(verifiedPath, 'utf8').then(JSON.parse).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (mode === 'verify' && !previous) throw new Error('Falta completar la copia.');
const priorHashes = new Map((previous || []).map(file => [file.file, file.sha256]));
let client;
if (mode === 'copy') {
  const { DECLARIX_ARCHIVE_URL: url, DECLARIX_ARCHIVE_KEY: key } = process.env;
  if (!url || !key) throw new Error('Faltan la URL y la credencial de Storage.');
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { DECLARIX_ARCHIVE_EMAIL: email, DECLARIX_ARCHIVE_PASSWORD: password } = process.env;
  if (email || password) {
    if (!email || !password) throw new Error('Indica el correo y la contraseña de Declarix.');
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error('No se pudo iniciar sesión en Declarix.');
  }
}
const verified = [];
for (const record of inventory.objects) {
  const file = relativePath(record);
  const local = resolve(root, file);
  const expected = priorHashes.get(file) || record.sha256;
  const exists = await stat(local).then(() => true, error => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
  if (mode === 'copy' && (!exists || !expected)) {
    const { data, error } = await client.storage.from(record.bucket).download(record.path);
    if (error) throw new Error(`No se pudo descargar ${file}: ${error.statusCode || error.name}`);
    const bytes = Buffer.from(await data.arrayBuffer());
    check(bytes, record, expected);
    await mkdir(dirname(local), { recursive: true });
    await writeFile(local + '.part', bytes);
    await rename(local + '.part', local);
    verified.push({ file, bytes: bytes.length, sha256: check(await readFile(local), record, digest(bytes)) });
  } else {
    verified.push({ file, bytes: record.bytes, sha256: check(await readFile(local), record, expected) });
  }
  if (verified.length % 25 === 0) console.log(`${verified.length} de ${inventory.objects.length} originales verificados`);
}

if (mode === 'copy') {
  await writeFile(verifiedPath, JSON.stringify(verified, null, 2));
}
const sources = new Map(inventory.objects.map(obj => [obj.job || obj.path, obj]));
const legacyById = new Map(inventory.objects.filter(obj => obj.bucket === 'images')
  .map(obj => [obj.path.split('/').at(-1).split('.')[0], obj]));
const linked = new Set();
const rows = inventory.receipts.map(receipt => {
  const object = sources.get(receipt.job) || sources.get(receipt.path) || legacyById.get(receipt.id);
  if (object) linked.add(object);
  return [receipt.date, receipt.provider, receipt.folio, receipt.deleted ? 'Papelera' : 'Guardado', receipt.id, object];
});
for (const object of inventory.objects) {
  if (!linked.has(object)) {
    rows.push(['', object.name || object.path.split('/').at(-1), '', object.status === 'uploaded' ? 'Pendiente de extracción' : 'Sin comprobante vinculado', object.job || '', object]);
  }
}
const body = rows.map(([date, provider, folio, status, ref, object]) => {
  const values = [date, provider, folio, status, ref].map(value => `<td>${escape(value)}</td>`).join('');
  const link = object ? `<a href="${escape(relativePath(object))}">Abrir archivo</a>` : 'No disponible en el inventario';
  return `<tr>${values}<td>${link}</td></tr>`;
}).join('\n');
await writeFile(resolve(root, 'Abrir archivo de Declarix.html'), `<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Archivo de Declarix</title>
<style>body{font:16px system-ui;margin:2rem;color:#1c2635}table{width:100%;border-collapse:collapse}th,td{text-align:left;border-bottom:1px solid #dadfe7;padding:.6rem}th{background:#edf2f8}td:nth-child(5){overflow-wrap:anywhere;font-size:.85em}a{color:#1d54b7}</style>
<h1>Archivo de Declarix</h1><p>Usa Ctrl + F para buscar por proveedor, folio o referencia.</p>
<table><thead><tr><th>Fecha</th><th>Proveedor o archivo</th><th>Folio</th><th>Estado en Declarix</th><th>Referencia</th><th>Original</th></tr></thead><tbody>${body}</tbody></table>
</html>`, 'utf8');
console.log(`Verificados ${verified.length} archivos, ${verified.reduce((sum, f) => sum + f.bytes, 0)} bytes.`);
