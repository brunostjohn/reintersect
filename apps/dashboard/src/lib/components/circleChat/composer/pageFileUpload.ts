import type { ChatFileUploadRequest } from "./types";
import { captureException } from "@sentry/sveltekit";
import { Effect } from "effect";
import { uploadFileWithXhr } from "$lib/components/chatSurface/staged/stagedApi";
import { API_URL } from "$lib/constants";
import { ReintersectClientRuntime } from "$lib/effect";
import { getProduct } from "$lib/product";

export const pageFileUpload = ({ file, abortSignal, onProgress }: ChatFileUploadRequest) =>
  uploadFileWithXhr({
    apiOrigin: API_URL,
    product: getProduct(),
    blob: file,
    fileName: file.name,
    onProgress: (progress) => Effect.sync(() => onProgress(progress)),
  }).pipe(
    Effect.map((id) => ({ id })),
    Effect.tapError((error) =>
      Effect.sync(() => captureException(error, { fingerprint: ["uploadFile"] })),
    ),
    Effect.withSpan("chatUpload.file"),
    (upload) => ReintersectClientRuntime.runPromise(upload, { signal: abortSignal }),
  );
