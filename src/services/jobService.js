import { uploadResumable } from "./resumableUpload";
import { documentMimeType } from "../utils/uploadLimits";
import { supabase } from "./supabaseClient";
let processingQueue;
export async function documentRequest(action, payload) {
  if (action === "start") {
    const controller = new AbortController();
    const timeoutMessage = "La confirmación tardó demasiado. Revisa la cola y pulsa Extraer nuevamente; no necesitas volver a subir los archivos.";
    let timer;
    try {
      return await Promise.race([
        sendDocumentRequest(action, payload, controller.signal),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error(timeoutMessage));
          }, 30_000);
        }),
      ]);
    } catch (err) {
      if (controller.signal.aborted) throw new Error(timeoutMessage, { cause: err });
      throw err;
    } finally { clearTimeout(timer); }
  }
  return sendDocumentRequest(action, payload);
}
async function sendDocumentRequest(action, payload, signal) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  // Some mobile browsers support AbortController without throwIfAborted().
  if (signal?.aborted) throw new Error("Solicitud cancelada.");
  if (!session) throw new Error("Inicia sesión nuevamente.");
  const response = await fetch("/api/documents", {
    signal,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + session.access_token,
    },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw Object.assign(new Error(data?.error || (action === "start"
      ? "No se pudo confirmar la extracción. Pulsa Extraer para reintentar."
      : "No se pudo completar la operación.")), { code: data?.code });
  if (action === "start" && (!Number.isInteger(data?.started) || data.started < 0))
    throw new Error("No se pudo verificar la confirmación. Pulsa Extraer para reintentar.");
  return data;
}
export async function downloadJobOriginal(jobId) {
  const { url } = await documentRequest("download", { jobId });
  const response = await fetch(url);
  if (!response.ok) throw new Error("No se pudo descargar el original.");
  return response.blob();
}
export async function uploadDocument(file, companyId) {
  const mimeType = documentMimeType(file);
  const prepared = await documentRequest("prepare", {
    companyId,
    name: file.name,
    mimeType,
    size: file.size,
  });
  try {
    if (file.size > 6 * 1024 * 1024) {
      await uploadResumable(file, prepared, mimeType);
    } else {
      const { error } = await supabase.storage
        .from("documents")
        .uploadToSignedUrl(prepared.path, prepared.token, file, {
          contentType: mimeType,
        });
      if (error) throw error;
    }
    await documentRequest("complete", { jobId: prepared.jobId });
    return prepared.jobId;
  } catch (err) {
    if (err.code === 'DUPLICATE_FILE') throw err;
    // A failed validation remains visible and can be retried without uploading again.
    throw new Error(
      err.message + " El archivo pendiente aparecerá en la cola.",
      { cause: err },
    );
  }
}
export function wakeExtractionQueue() {
  if (processingQueue) return processingQueue;
  processingQueue = (async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return;
    for (let i = 0; i < 20; i++) {
      const response = await fetch("/api/process-jobs", {
        method: "POST",
        headers: { Authorization: "Bearer " + session.access_token },
      });
      if (!response.ok) return;
      const result = await response.json();
      if (!result.worked || result.processed < 25) return;
    }
  })().finally(() => {
    processingQueue = null;
  });
  return processingQueue;
}
export async function listJobs(companyId) {
  const rows = [];
  for (let from = 0; ; from += 100) {
    const { data, error } = await supabase
      .from("extraction_jobs")
      .select("id,filename,file_bytes,mime_type,status,result,review,object_path,error_message,error_code,created_at,updated_at")
      .eq("organization_id", companyId)
      .not("status", "in", "(cancelled,saved)")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + 99);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 100) return rows;
  }
}
export async function listInvoiceKeys(companyId) {
  const rows = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabase.from("invoices")
      .select("providerRut,documentNumber,documentType,referenceNumber,date,totalAmount")
      .eq("organization_id", companyId).eq("deleted", false).order("id")
      .range(from, from + 499);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}
export async function patchReview(jobId, index, patch) {
  const { error } = await supabase.rpc("patch_job_review", {
    p_job: jobId,
    p_index: index,
    p_patch: patch,
  });
  if (error) throw error;
}

