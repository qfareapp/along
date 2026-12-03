/** Upload rules shared by direct chats and plan group chats. */
import type { NextFunction, Response } from "express";
import crypto from "node:crypto";
import mongoose from "mongoose";
import multer, { MulterError } from "multer";
import type { AuthedRequest } from "./auth.js";
import { removeChatAttachment } from "./chat-storage.js";
import { compressPhoto } from "./compress-photo.js";
import { validateDocument } from "./document-validation.js";
import { fail } from "./onboarding.js";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
// Documents only: executables, scripts and archives are never accepted.
const FILE_TYPES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "text/plain": [".txt"],
  "text/csv": [".csv"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [
    ".docx",
  ],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [
    ".xlsx",
  ],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [
    ".pptx",
  ],
};
const MAX_UPLOAD = 20 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD, files: 1, fields: 3, fieldSize: 8000 },
}).single("file");
export function receiveAttachment(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  upload(req, res, (error: unknown) => {
    if (error instanceof MulterError)
      return next(
        fail(
          error.code === "LIMIT_FILE_SIZE" ? 413 : 400,
          error.code === "LIMIT_FILE_SIZE"
            ? "Choose a file up to 20 MB."
            : "Send one photo or file at a time.",
        ),
      );
    next(error);
  });
}
const cleanName = (name: string) =>
  name
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .trim()
    .slice(-120) || "attachment";

/** Checks type and size, then returns the bytes that are safe to store. */
export async function prepareAttachment(upload: Express.Multer.File) {
  const image = IMAGE_TYPES.includes(upload.mimetype);
  const extension = upload.originalname
    .toLowerCase()
    .match(/\.[a-z0-9]+$/)?.[0];
  if (
    !image &&
    !(extension && FILE_TYPES[upload.mimetype]?.includes(extension))
  )
    throw fail(
      400,
      "You can send photos, PDFs, and Word, Excel, PowerPoint, text or CSV files.",
    );
  let bytes = upload.buffer;
  let name = cleanName(upload.originalname);
  let mimeType = upload.mimetype;
  if (!image) validateDocument(bytes, mimeType);
  if (image) {
    if (bytes.length > 10 * 1024 * 1024)
      throw fail(413, "Choose a photo up to 10 MB.");
    try {
      // Re-encoding strips metadata such as location before anyone sees the photo.
      bytes = await compressPhoto(bytes);
    } catch {
      throw fail(
        400,
        "This photo could not be processed. Choose another image.",
      );
    }
    name = name.replace(/\.[^.]+$/, "") + ".jpg";
    mimeType = "image/jpeg";
  }
  const kind: "image" | "file" = image ? "image" : "file";
  return { bytes, name, mimeType, kind };
}
export const contentHash = (text: string, bytes?: Buffer, replyTo?: string) =>
  crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        text,
        file: bytes
          ? crypto.createHash("sha256").update(bytes).digest("hex")
          : null,
        ...(replyTo ? { replyTo } : {}),
      }),
    )
    .digest("hex");
export async function discardAttachment(asset: string) {
  try {
    await removeChatAttachment(asset);
  } catch {
    try {
      const { queueAsset } = await import("./account-deletion.js");
      await mongoose.connection.transaction((session) =>
        queueAsset(asset, session),
      );
    } catch {
      console.error(
        JSON.stringify({
          event: "orphan_media_cleanup_failed",
          severity: "error",
        }),
      );
    }
  }
}
