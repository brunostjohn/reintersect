import { Effect } from "effect";
import {
  FilePreviewDecodeError,
  FilePreviewLibraryLoadError,
} from "#lib/components/ui/file-preview/errors.js";

const loadLibraries = Effect.all(
  [
    Effect.tryPromise({
      try: () => import("odf-kit/odt-reader"),
      catch: () => new FilePreviewLibraryLoadError({ library: "odf-kit" }),
    }),
    Effect.tryPromise({
      try: () => import("dompurify"),
      catch: () => new FilePreviewLibraryLoadError({ library: "dompurify" }),
    }),
  ],
  { concurrency: "unbounded" },
);

export const loadOdtHtml = (bytes: Uint8Array) =>
  loadLibraries.pipe(
    Effect.flatMap(([{ odtToHtml }, { default: DOMPurify }]) =>
      Effect.try({
        try: () =>
          DOMPurify.sanitize(odtToHtml(bytes, { fragment: true }), {
            USE_PROFILES: { html: true },
          }),
        catch: () => new FilePreviewDecodeError(),
      }),
    ),
    Effect.withSpan("filePreview.loadOdtHtml"),
  );
