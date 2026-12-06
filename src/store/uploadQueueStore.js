import { create } from "zustand";
import {
  requireCompany,
  getWorkspaceGeneration,
} from "../services/organizationService";
import {
  listJobs,
  listInvoiceKeys,
  uploadDocument,
  patchReview,
  documentRequest,
  wakeExtractionQueue,
} from "../services/jobService";
import { supabase } from "../services/supabaseClient";
import { documentKey, normalizeDocumentType, withVoucherFolio } from "../utils/documentRules";
import useInvoiceStore from "./invoiceStore";
import { documentMimeType } from "../utils/uploadLimits";
import { deriveRowsFromQueue } from "../utils/batchReview";
let epoch = 0;
let hydrationSequence = 0;
const pendingReviews = new Map();
const useUploadQueueStore = create((set, get) => ({
  queue: [],
  knownInvoiceKeys: [],
  isProcessing: false,
  isHydrated: false,
  lastBatchSummary: null,
  error: null,
  uploadProgress: null,
  isStarting: false,
  startError: null,
  uploadErrors: [],
  reset() {
    epoch++;
    pendingReviews.clear();
    set({
      queue: [],
      knownInvoiceKeys: [],
      isProcessing: false,
      isHydrated: false,
      lastBatchSummary: null,
      error: null,
      uploadProgress: null,
      isStarting: false,
      startError: null,
      uploadErrors: [],
    });
  },
  async hydrate() {
    const company = requireCompany(),
      version = epoch,
      generation = getWorkspaceGeneration();
    const read = ++hydrationSequence;
    try {
      const [jobs, savedInvoices] = await Promise.all([listJobs(company.id), listInvoiceKeys(company.id)]);
      const sourceRows = [];
      // Sources include soft-deleted invoices: a saved result should never reappear.
      const readyIds = jobs
        .filter((j) => j.status === "ready")
        .map((j) => j.id);
      for (let from = 0; readyIds.length; from += 500) {
        const sources = await supabase
          .from("invoices")
          .select("source_job_id,source_index")
          .eq("organization_id", company.id)
          .in("source_job_id", readyIds)
          .range(from, from + 499);
        if (sources.error) throw sources.error;
        sourceRows.push(...sources.data);
        if (sources.data.length < 500) break;
      }
      const saved = new Set(
        sourceRows.map((s) => s.source_job_id + ":" + s.source_index),
      );
      const invoiceKeys = new Set(
        [...savedInvoices, ...useInvoiceStore.getState().invoices].map(documentKey).filter(Boolean),
      );
      const queue = [];
      for (const j of jobs) {
        const base = {
          jobId: j.id,
          name: j.filename,
          size: Number(j.file_bytes),
          mimeType: j.mime_type,
          objectPath: j.object_path,
          file: null,
          serverStatus: j.status,
        };
        if (j.status === "ready") {
          (j.result?.documents || []).forEach((data, index) => {
            const id = j.id + ":" + index;
            if (saved.has(id) || j.review?.[index]?._dismissed) return;
            const review =
              pendingReviews.get(id)?.patch || j.review?.[index] || {};
            const original = withVoucherFolio({
              ...data,
              rutConfirmation: null,
              documentType: normalizeDocumentType(data.documentType),
              imagePath: j.object_path,
              source_job_id: j.id,
              source_index: index,
              extracted_original: data,
            });
            queue.push({
              ...base,
              id,
              index,
              status: "done",
              extractedData: original,
              review,
              isDuplicate: invoiceKeys.has(documentKey(withVoucherFolio({ ...data, ...review }))),
            });
          });
        } else
          queue.push({
            ...base,
            id: j.id,
            status:
              j.status === "uploaded" ? "uploaded" : j.status === "failed" || j.status === "uploading"
                ? "error"
                : j.status === "processing"
                  ? "processing"
                  : "waiting",
            error:
              j.status === "uploading"
                ? "Carga pendiente: reintenta para finalizar, o cancela y vuelve a subir el archivo."
                : j.error_message || j.error_code,
          });
      }
      if (version !== epoch || generation !== getWorkspaceGeneration() || read !== hydrationSequence) return;
      const marked = new Map(deriveRowsFromQueue(queue, [], [...invoiceKeys]).map(row => [row.id, row.isDuplicate]));
      for (const row of queue) if (marked.has(row.id)) row.isDuplicate = marked.get(row.id);
      if (get().isHydrated && !get().error && JSON.stringify(get().queue) === JSON.stringify(queue) &&
          JSON.stringify(get().knownInvoiceKeys) === JSON.stringify([...invoiceKeys])) return;
      const wasProcessing = get().isProcessing;
      const processing = queue.some((q) =>
        ["pending", "processing", "waiting"].includes(q.status),
      );
      set({
        queue,
        knownInvoiceKeys: [...invoiceKeys],
        isHydrated: true,
        isProcessing: processing,
        error: null,
        ...(wasProcessing && !processing
          ? {
              lastBatchSummary: {
                at: Date.now(),
                done: queue.filter((q) => q.status === "done").length,
                errors: queue.filter((q) => q.status === "error").length,
                duplicates: queue.filter((q) => q.isDuplicate).length,
              },
            }
          : {}),
      });
    } catch (err) {
      if (version === epoch && read === hydrationSequence) set({ error: err.message, isHydrated: true });
    }
  },
  async addFiles(files) {
    if (get().uploadProgress || get().isStarting) {
      set({ error: "Espera a que termine la carga actual." });
      return 0;
    }
    const company = requireCompany(),
      version = epoch;
    set({ uploadProgress: { done: 0, total: files.length }, uploadErrors: [], error: null });
    let added = 0;
    let nextFile = 0;
    const uploadNext = async () => {
      while (version === epoch && nextFile < files.length) {
        const file = files[nextFile++];
        try {
          const jobId = await uploadDocument(file, company.id);
          added++;
          if (version === epoch) hydrationSequence++;
          if (version === epoch) set(state => ({ queue: state.queue.some(row => row.jobId === jobId) ? state.queue : [...state.queue, {
            id: jobId, jobId, name: file.name, size: file.size, mimeType: documentMimeType(file),
            status: "uploaded", serverStatus: "uploaded", objectPath: null, file: null,
          }] }));
        } catch (err) {
          if (version === epoch) set(state => ({ uploadErrors: [...state.uploadErrors, { name: file.name, message: err.message }] }));
        }
        if (version === epoch)
          set((state) => ({
            uploadProgress: {
              done: state.uploadProgress.done + 1,
              total: files.length,
            },
          }));
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, files.length) }, uploadNext));
    if (version === epoch) {
      // uploadDocument has already confirmed each original on the server.
      // An unrelated invoice refresh must not keep Extraer disabled.
      set({ uploadProgress: null });
      void get().hydrate();
    }
    return added;
  },
  async startUploaded() {
    if (get().uploadProgress || get().isStarting) return false;
    const version = epoch;
    const jobIds = [...new Set(get().queue.filter(item => item.status === "uploaded").map(item => item.jobId))];
    if (!jobIds.length) { set({ startError: "No hay archivos pendientes de extraer. Actualiza la página para revisar la cola." }); return false; }
    set({ isStarting: true, error: null, startError: null });
    try {
      const company = requireCompany();
      await documentRequest("start", { companyId: company.id, jobIds });
      // Prompt dispatch immediately; the scheduled worker is the durable fallback.
      void wakeExtractionQueue().catch(() => {});
      if (version !== epoch) return false;
      hydrationSequence++;
      // Accepted work must appear immediately; a slow invoice refresh should
      // not make a successful confirmation look unresponsive.
      set(state => ({ isProcessing: true, queue: state.queue.map(item =>
        jobIds.includes(item.jobId) && item.status === "uploaded"
          ? { ...item, status: "waiting", serverStatus: "queued" } : item) }));
      void get().hydrate();
      return true;
    } catch (err) {
      if (version === epoch) set({ error: err.message, startError: err.message });
      return false;
    } finally {
      if (version === epoch) set({ isStarting: false });
    }
  },
  updateReview(id, patch) {
    const item = get().queue.find((q) => q.id === id);
    if (!item) return;
    const merged = { ...item.review, ...patch };
    set((state) => ({
      queue: state.queue.map((q) =>
        q.id === id ? { ...q, review: merged } : q,
      ),
    }));
    const previous = pendingReviews.get(id);
    const version = epoch;
    const promise = (previous?.promise || Promise.resolve())
      .catch(() => {})
      .then(() => patchReview(item.jobId, item.index, patch));
    pendingReviews.set(id, { promise, patch: merged });
    promise
      .then(() => {
        if (pendingReviews.get(id)?.promise === promise)
          pendingReviews.delete(id);
      })
      .catch(() => {
        if (version === epoch)
          set({
            error:
              "No se guardó una corrección en la nube. Mantén esta pantalla abierta y vuelve a editar el campo.",
          });
      });
  },
  async flushReviews() {
    await Promise.all([...pendingReviews.values()].map((p) => p.promise));
  },
  async removeItem(id) {
    if (get().isStarting || get().uploadProgress) return;
    const item = get().queue.find((q) => q.id === id);
    if (!item) return;
    try {
      if (item.status === "done")
        await patchReview(item.jobId, item.index, { _dismissed: true });
      else await documentRequest("cancel", { jobId: item.jobId });
      await get().hydrate();
    } catch (err) {
      set({ error: err.message });
    }
  },
  async removeItems(ids) {
    for (const id of ids) await get().removeItem(id);
  },
  async clearQueue() {
    for (const item of [...get().queue])
      if (item.status !== "processing") await get().removeItem(item.id);
  },
  async retryItem(id) {
    const item = get().queue.find((q) => q.id === id);
    if (!item) return;
    try {
      await documentRequest(
        item.serverStatus === "uploading" ? "complete" : "retry",
        { jobId: item.jobId },
      );
      await get().hydrate();
    } catch (err) {
      set({ error: err.message });
    }
  },
  async retryFailed() {
    for (const item of [...get().queue])
      if (item.status === "error") await get().retryItem(item.id);
  },
}));
export default useUploadQueueStore;
