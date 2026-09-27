import type { Options } from "docx-preview";
import { Array, Effect } from "effect";
import {
  FilePreviewLibraryLoadError,
  FilePreviewRenderError,
} from "#lib/components/ui/file-preview/errors.js";

export interface DocxContainers {
  body: HTMLElement;
  style: HTMLElement;
}

export interface RenderDocxOptions extends DocxContainers {
  bytes: Uint8Array;
}

const DOCX_RENDER_OPTIONS = {
  inWrapper: true,
  ignoreLastRenderedPageBreak: false,
  renderHeaders: true,
  renderFooters: true,
  renderFootnotes: true,
  useBase64URL: false,
  renderChanges: false,
  experimental: false,
  renderComments: false,
  renderAltChunks: false,
} satisfies Partial<Options>;

const BLOB_URL_PATTERN = /blob:[^\s"')]+/g;

const renderCount = { value: 0 };

const nextClassName = () => {
  renderCount.value += 1;
  return `docx-preview-${renderCount.value}`;
};

export const renderDocx = ({ bytes, body, style }: RenderDocxOptions) =>
  Effect.tryPromise({
    try: () => import("docx-preview"),
    catch: () => new FilePreviewLibraryLoadError({ library: "docx-preview" }),
  }).pipe(
    Effect.flatMap(({ renderAsync }) =>
      Effect.tryPromise({
        try: () =>
          renderAsync(bytes, body, style, {
            ...DOCX_RENDER_OPTIONS,
            className: nextClassName(),
          }),
        catch: () => new FilePreviewRenderError(),
      }),
    ),
    Effect.asVoid,
    Effect.withSpan("filePreview.renderDocx"),
  );

export const clearDocxContainers = ({ body, style }: DocxContainers) => {
  const imageUrls = Array.fromIterable(body.querySelectorAll("img[src^='blob:']")).map(
    (image) => image.getAttribute("src") ?? "",
  );
  const styleUrls = style.textContent?.match(BLOB_URL_PATTERN) ?? [];

  for (const url of new Set([...imageUrls, ...styleUrls])) URL.revokeObjectURL(url);

  body.replaceChildren();
  style.replaceChildren();
};
