import { Effect } from "effect";
import { iworkPreviewPdf } from "#assets/iworkPreview";

export const readIworkPreviewPdf = (bytes: Uint8Array) =>
  iworkPreviewPdf(bytes).pipe(Effect.catchTag("IworkPreviewError", () => Effect.succeedNone));
