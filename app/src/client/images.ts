"use client";
import type { Result } from "./api";
import type { ApiError } from "@/lib/api-types";

// Picture uploads (sangh logo, profile photo, announcement picture): cropped in the browser
// (Cropper.tsx), then the bytes are sent.

/** Uploads raw bytes (fetch, not api(), because the body isn't JSON). */
export async function upload<T>(path: string, body: Blob): Promise<Result<T>> {
  try {
    const res = await fetch(path, { method: "POST", body, headers: { "content-type": body.type || "application/octet-stream" }, credentials: "same-origin" });
    const json = await res.json().catch(() => ({ error: "server_error" }));
    return res.ok ? { ok: true, data: json as T } : { ok: false, err: json as ApiError };
  } catch {
    return { ok: false, err: { error: "offline" } };
  }
}
