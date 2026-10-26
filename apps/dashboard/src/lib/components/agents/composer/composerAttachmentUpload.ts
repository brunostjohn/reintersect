import type { Effect } from "effect";
import type { AgentAttachmentMediaCategory } from "$lib/analytics/types";
import { ReintersectClientRuntime } from "$lib/effect";
import { pathlessBlob } from "$lib/uploadBody";

export type UploadFailureCategory = "cancelled" | "network" | "rejected" | "storage" | "unknown";

export const mediaCategory = (mimeType: string): AgentAttachmentMediaCategory => {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType === "application/pdf" || mimeType.startsWith("text/")) return "document";
  return "other";
};

export const apiEffect = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  ReintersectClientRuntime.runPromise(effect as Effect.Effect<A, E, never>);

export const uploadFailureCategory = (error: unknown): UploadFailureCategory => {
  if (!(error instanceof Error)) return "unknown";
  if (error.message === "network") return "network";
  if (error.message === "storage") return "storage";
  if (error.message === "cancelled") return "cancelled";
  if (error.message === "rejected") return "rejected";
  return "unknown";
};

interface PutFileOptions {
  readonly url: string;
  readonly file: File;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number) => void;
}

export const putFile = ({ url, file, signal, onProgress }: PutFileOptions) =>
  new Promise<string>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    const abort = () => request.abort();
    signal.addEventListener("abort", abort, { once: true });
    request.onloadend = () => signal.removeEventListener("abort", abort);
    request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      if (lengthComputable) onProgress(Math.round((loaded / total) * 100));
    };
    request.onerror = () => reject(new Error("network"));
    request.onabort = () => reject(new Error("cancelled"));
    request.onload = () => {
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(request.status >= 500 ? "storage" : "rejected"));
        return;
      }
      resolve(request.getResponseHeader("etag")?.replaceAll('"', "") ?? "");
    };
    if (signal.aborted) {
      signal.removeEventListener("abort", abort);
      reject(new Error("cancelled"));
      return;
    }
    request.send(pathlessBlob(file));
  });
