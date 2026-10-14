import type { JSONContent } from "@tiptap/core";
import type { ViewFileResource, ViewResources } from "./types";
import { Array, Option, Order, pipe, Record } from "effect";
import { assetInlineUrl } from "./viewerNodeData";

export const ALBUM_VISIBLE_MAX = 4;

const SINGLE_ASPECT_MIN = 3 / 4;

const SINGLE_ASPECT_MAX = 16 / 9;

const SINGLE_ASPECT_FALLBACK = 4 / 3;

const SINGLE_MAX_HEIGHT = "20rem";

const PICTURE_TYPES = { avif: "image/avif", webp: "image/webp" } as const;

type PictureFormat = keyof typeof PICTURE_TYPES;

const PICTURE_FORMATS: ReadonlyArray<PictureFormat> = ["avif", "webp"];

export type AlbumShape = "single" | "pair" | "trio" | "quad";

const ALBUM_SHAPES: ReadonlyArray<AlbumShape> = ["single", "pair", "trio", "quad"];

export interface ChatTrayFile {
  readonly id: string;
  readonly file: ViewFileResource;
}

export const chatTrayFiles = (resources: ViewResources, fileIds: ReadonlyArray<string>) => {
  const files = Array.filterMap(Array.dedupe(fileIds), (id) =>
    Option.map(Record.get(resources.files, id), (file): ChatTrayFile => ({ id, file })),
  );
  const [rest, photos] = Array.partition(files, ({ file }) => file.kind === "image");

  return { photos, rest };
};

const trayNode = ({ id, file }: ChatTrayFile, resources: ViewResources): JSONContent =>
  file.kind === "video"
    ? {
        type: "video",
        attrs: {
          id,
          title: file.name,
          size: file.size,
          type: file.mimeType,
          durationMs: Option.getOrNull(
            Option.flatMapNullable(
              Record.get(resources.videos, id),
              ({ durationMs }) => durationMs,
            ),
          ),
          aspectRatio: Option.getOrNull(
            Option.flatMapNullable(
              Record.get(resources.videos, id),
              ({ aspectRatio }) => aspectRatio,
            ),
          ),
        },
      }
    : {
        type: "file",
        attrs: {
          id,
          title: file.name,
          type: file.mimeType,
          size: file.size,
          preview: file.preview ?? null,
        },
      };

export const chatTrayDocument = (
  files: ReadonlyArray<ChatTrayFile>,
  resources: ViewResources,
): JSONContent => ({
  type: "doc",
  content: Array.map(files, (entry) => trayNode(entry, resources)),
});

export const albumLayout = (count: number) => {
  const visible = Math.min(count, ALBUM_VISIBLE_MAX);

  return {
    shape: ALBUM_SHAPES[visible - 1] ?? "quad",
    visible,
    overflow: Math.max(0, count - ALBUM_VISIBLE_MAX),
  };
};

const knownAspect = ({ width, height }: Pick<ViewFileResource, "width" | "height">) =>
  width !== undefined && height !== undefined && width > 0 && height > 0
    ? Option.some(width / height)
    : Option.none<number>();

export const singleAspect = (file: Pick<ViewFileResource, "width" | "height">) =>
  Option.match(knownAspect(file), {
    onNone: () => SINGLE_ASPECT_FALLBACK,
    onSome: (aspect) => Math.min(SINGLE_ASPECT_MAX, Math.max(SINGLE_ASPECT_MIN, aspect)),
  });

export const singleWidth = (file: Pick<ViewFileResource, "width" | "height">) =>
  `min(100%, calc(${SINGLE_MAX_HEIGHT} * ${singleAspect(file)}))`;

export interface AlbumPictureOptions {
  readonly file: ViewFileResource;
  readonly resolve: (url: string) => string;
}

const byWidth = Order.mapInput(Order.number, ({ width }: { readonly width: number }) => width);

export const albumPicture = ({ file, resolve }: AlbumPictureOptions) => {
  const variants = Array.sort(file.variants ?? [], byWidth);
  const srcsetOf = (format: string) =>
    pipe(
      Array.filter(variants, (variant) => variant.format === format),
      Array.map(
        // i18n-ignore: srcset descriptor
        ({ url, width }) => `${resolve(url)} ${width}w`,
      ),
      Array.join(", "),
    );
  const original = resolve(assetInlineUrl(file.url));

  return {
    href: original,
    src: pipe(
      Array.last(Array.filter(variants, ({ format }) => format === "webp")),
      Option.map(({ url }) => resolve(url)),
      Option.getOrElse(() => original),
    ),
    sources: Array.filterMap(PICTURE_FORMATS, (format) =>
      Option.map(
        Option.liftPredicate(srcsetOf(format), (srcset) => srcset !== ""),
        (srcset) => ({ type: PICTURE_TYPES[format], srcset }),
      ),
    ),
  };
};
