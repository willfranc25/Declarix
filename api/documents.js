import { uploadLimit } from "../src/utils/uploadLimits.js";
import { randomUUID } from "node:crypto";
import {
  adminClient,
  authenticate,
  checked,
  uuid,
  respondError,
} from "../server/admin.js";
import { inspectDocument, MIME_TYPES } from "../server/documentInput.js";
export const createDocumentsHandler = (getDb = adminClient) => async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Usa POST" });
  let db, user, uploadingJobId;
  try {
    db = getDb();
    user = await authenticate(req, db);
    const body = req.body || {};
    if (body.action === "prepare") {
      if (
        !uuid(body.companyId) ||
        !MIME_TYPES.includes(body.mimeType) ||
        !Number.isSafeInteger(body.size) ||
        body.size < 1 ||
        body.size > uploadLimit(body.mimeType) ||
        typeof body.name !== "string" ||
        body.name.length > 240
      )
        throw new Error("INVALID_FILE");
      const job = checked(
        await db.rpc("prepare_extraction", {
          p_user: user.id,
          p_company: body.companyId,
          p_id: randomUUID(),
          p_name: body.name,
          p_mime: body.mimeType,
          p_bytes: body.size,
        }),
      );
      const signed = await db.storage
        .from("documents")
        .createSignedUploadUrl(job.object_path);
      if (signed.error) {
        await db.rpc("cancel_extraction", { p_user: user.id, p_job: job.id });
        throw signed.error;
      }
      return res
        .status(201)
        .json({
          jobId: job.id,
          path: job.object_path,
          token: signed.data.token,
        });
    }
    if (body.action === "start") {
      if (!uuid(body.companyId) || !Array.isArray(body.jobIds) ||
          body.jobIds.length < 1 || body.jobIds.length > 1000 || !body.jobIds.every(uuid))
        throw new Error("INVALID_BATCH");
      const started = checked(await db.rpc("start_uploaded_extractions", {
        p_user: user.id, p_company: body.companyId, p_jobs: [...new Set(body.jobIds)],
      }));
      console.info("[documents] extraction confirmed", { requested: new Set(body.jobIds).size, started });
      return res.status(200).json({ started });
    }
    if (!uuid(body.jobId)) throw new Error("JOB_NOT_FOUND");
    const job = checked(
      await db
        .from("extraction_jobs")
        .select("*")
        .eq("id", body.jobId)
        .eq("user_id", user.id)
        .single(),
    );
    if (!job) throw new Error("JOB_NOT_FOUND");
    if (body.action === "download") {
      if (!["uploaded", "queued", "processing", "ready", "saved", "failed"].includes(job.status))
        return res.status(404).json({ error: "El original todavía no está disponible." });
      const signed = checked(await db.storage.from("documents").createSignedUrl(job.object_path, 120, {
        download: job.filename,
      }));
      return res.status(200).json({ url: signed.signedUrl });
    }
    // Older cached clients use "enqueue" after uploading. It now only stages
    // the validated original; only the explicit "start" action queues work.
    if (body.action === "complete" || body.action === "enqueue") {
      if (job.status !== "uploading")
        return res.status(200).json({ jobId: job.id, status: job.status });
      uploadingJobId = job.id;
      const blob = checked(
        await db.storage.from("documents").download(job.object_path),
      );
      const bytes = Buffer.from(await blob.arrayBuffer());
      if (bytes.length !== Number(job.file_bytes))
        throw new Error("INVALID_FILE");
      const input = await inspectDocument(bytes, job.mime_type);
      const result = checked(
        await db.rpc("enqueue_extraction", {
          p_user: user.id,
          p_job: job.id,
          p_hash: input.hash,
          p_pages: input.pages,
        }),
      );
      return res.status(200).json({ jobId: job.id, status: result.status });
    }
    if (body.action === "retry") {
      checked(
        await db.rpc("retry_extraction", { p_user: user.id, p_job: job.id }),
      );
      return res.status(200).json({ jobId: job.id });
    }
    if (body.action === "cancel") {
      // Keep the object until its signed upload token expires. The janitor deletes it later.
      checked(
        await db.rpc("cancel_extraction", { p_user: user.id, p_job: job.id }),
      );
      return res.status(200).json({ jobId: job.id });
    }
    return res.status(400).json({ error: "Acción inválida" });
  } catch (err) {
    if (err.code === '23505' && uploadingJobId && user) {
      // The hash constraint rejected this copy before extraction. Release only
      // its own reservation; retain the original and the existing job.
      try {
        checked(await db.rpc('cancel_extraction', { p_user: user.id, p_job: uploadingJobId }));
      } catch { console.error('[documents] duplicate cleanup failed', { code: 'DUPLICATE_CLEANUP_FAILED' }); }
    }
    // Diagnose failures without logging tokens, filenames, object paths or SQL.
    const action = ["prepare", "complete", "enqueue", "start", "retry", "cancel", "download"].includes(req.body?.action) ? req.body.action : "unknown";
    if (err.status !== 401) console.error("[documents] request failed", {
      action, code: /^[A-Z0-9_]{1,40}$/i.test(err.code || "") ? err.code : "REQUEST_FAILED",
    });
    return respondError(res, err);
  }
};
export default createDocumentsHandler();
