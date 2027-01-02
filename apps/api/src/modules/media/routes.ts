import {
  listMediaQuerySchema,
  publicMediaQuerySchema,
  updateMediaSchema,
  uploadDetailsSchema,
} from "@app/shared";
import busboy from "busboy";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { MEDIA_POLICY } from "../../config/media.js";
import { AppError } from "../../lib/errors.js";
import { parse } from "../../lib/validate.js";
import { getAuthContext, requirePermission } from "../../middleware/session.js";
import type { MediaActor, MediaService, UploadedFile } from "./service.js";

const idParams = z.object({ id: z.string().min(1).max(64) }).strict();

function actorOf(req: Request, res: Response): MediaActor {
  return {
    id: getAuthContext(res).user.id,
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}

const MAX_UPLOAD_BYTES = Math.max(MEDIA_POLICY.imageMaxBytes, MEDIA_POLICY.documentMaxBytes);

/**
 * Reads one uploaded file (and the text fields beside it) from a multipart form. The size cap is
 * enforced while the file streams in, so an oversized upload is stopped, not buffered. The file is
 * held in memory and never written to disk by this code.
 */
function readUpload(req: Request): Promise<{ file: UploadedFile; fields: Record<string, string> }> {
  return new Promise((resolve, reject) => {
    if (!req.is("multipart/form-data")) {
      return reject(new AppError(415, "invalid_upload", "Send the file as a form upload."));
    }
    const fields: Record<string, string> = {};
    let file: UploadedFile | null = null;
    let tooLarge = false;
    let failed = false;
    const fail = (error: AppError) => {
      if (failed) return;
      failed = true;
      reject(error);
    };

    let form: busboy.Busboy;
    try {
      form = busboy({
        headers: req.headers,
        limits: { files: 1, fileSize: MAX_UPLOAD_BYTES, fields: 10, fieldSize: 20_000, parts: 12 },
      });
    } catch {
      return reject(new AppError(400, "invalid_upload", "That upload could not be read."));
    }

    form.on("file", (name, stream, info) => {
      if (name !== "file") {
        stream.resume();
        return;
      }
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("limit", () => {
        tooLarge = true;
      });
      stream.on("end", () => {
        file = { buffer: Buffer.concat(chunks), filename: info.filename ?? "" };
      });
    });
    form.on("field", (name, value) => {
      fields[name] = value;
    });
    form.on("filesLimit", () =>
      fail(new AppError(400, "invalid_upload", "Upload one file at a time.")),
    );
    form.on("error", () =>
      fail(new AppError(400, "invalid_upload", "That upload could not be read.")),
    );
    form.on("close", () => {
      if (tooLarge) {
        const mb = Math.round(MAX_UPLOAD_BYTES / 1024 / 1024);
        return fail(
          new AppError(
            413,
            "file_too_large",
            `That file is too large. The most allowed is ${mb} MB.`,
          ),
        );
      }
      if (!file || file.buffer.length === 0) {
        return fail(new AppError(400, "invalid_upload", "Choose a file to upload."));
      }
      resolve({ file, fields });
    });
    req.pipe(form);
  });
}

// Mounted behind requireSession and the trusted-origin check. Deny by default: media:manage.
export function mediaAdminRouter(service: MediaService) {
  const router = Router();
  router.use(requirePermission("media:manage"));

  router.get("/", async (req, res) => {
    const query = parse(listMediaQuerySchema, req.query);
    res.json({ items: await service.list(query) });
  });

  router.get("/storage", async (_req, res) => {
    res.json(await service.storage());
  });

  router.get("/:id", async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json(await service.get(id));
  });

  router.post("/", async (req, res) => {
    const { file, fields } = await readUpload(req);
    const details = parse(uploadDetailsSchema, fields);
    res.status(201).json(await service.upload(actorOf(req, res), file, details));
  });

  router.post("/:id/replace", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const { file } = await readUpload(req);
    res.json(await service.replace(actorOf(req, res), id, file));
  });

  router.patch("/:id", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const patch = parse(updateMediaSchema, req.body);
    res.json(await service.update(actorOf(req, res), id, patch));
  });

  router.delete("/:id", async (req, res) => {
    const { id } = parse(idParams, req.params);
    await service.remove(actorOf(req, res), id);
    res.status(204).end();
  });

  return router;
}

// Mounted at /api/v1/public. No session: only what a page needs to show the item.
export function mediaPublicRouter(service: MediaService) {
  const router = Router();
  // One call for every picture a page needs (at most 50).
  router.get("/media", async (req, res) => {
    const { ids } = parse(publicMediaQuerySchema, req.query);
    res.json({ items: await service.getPublicMany(ids) });
  });

  router.get("/media/:id", async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json(await service.getPublic(id));
  });
  return router;
}
