import { Array, Effect, Option, pipe } from "effect";
import { unzipSync } from "fflate";
import { FilePreviewDecodeError } from "#lib/components/ui/file-preview/errors.js";

export type IworkPreview =
  | { readonly _tag: "pdf"; readonly bytes: Uint8Array }
  | { readonly _tag: "image"; readonly blob: Blob };

const IWORK_ENTRY_MAX_BYTES = 25 * 1024 * 1024;

export const IWORK_PREVIEW_ENTRIES = [
  "QuickLook/Preview.pdf",
  "preview.jpg",
  "QuickLook/Thumbnail.jpg",
  "preview-web.jpg",
];

const IWORK_PDF_ENTRY = "QuickLook/Preview.pdf";

export const loadIworkPreview = (bytes: Uint8Array) =>
  Effect.try({
    try: () =>
      unzipSync(bytes, {
        filter: (file) =>
          IWORK_PREVIEW_ENTRIES.includes(file.name) && file.originalSize <= IWORK_ENTRY_MAX_BYTES,
      }),
    catch: () => new FilePreviewDecodeError(),
  }).pipe(
    Effect.flatMap((entries) =>
      pipe(
        IWORK_PREVIEW_ENTRIES,
        Array.findFirst((name) =>
          Option.fromNullable(entries[name]).pipe(Option.map((data) => ({ name, data }))),
        ),
        Option.map(
          ({ name, data }): IworkPreview =>
            name === IWORK_PDF_ENTRY
              ? { _tag: "pdf", bytes: data }
              : { _tag: "image", blob: new Blob([data.slice()], { type: "image/jpeg" }) },
        ),
        Effect.orElseFail(() => new FilePreviewDecodeError()),
      ),
    ),
  );
