import type { WebReferenceDetails } from "@reintersect/effect/schema";
import type { ReferenceImagePictureSource } from "#svelte/nodes/externalReference/webImages.ts";
import type { VideoEmbedTarget } from "./types";
import { Array, Match, Option } from "effect";
import { SvelteSet } from "svelte/reactivity";
import { referenceImageSources } from "#svelte/nodes/externalReference/webImages.ts";
import { API_URL } from "#svelte/nodes/utils.ts";
import { EMBED_PORTRAIT_MAX_HEIGHT } from "./frame";

export type ScreenStudioMedia = "video" | "poster";

export interface EmbedPosterImage {
  readonly src: string;
  readonly srcset: string | undefined;
  readonly sizes: string | undefined;
  readonly sources: ReadonlyArray<ReferenceImagePictureSource>;
  readonly minNaturalWidth: number;
  readonly scale: number;
}

interface PlainPosterOptions {
  readonly minNaturalWidth?: number;
  readonly scale?: number;
}

interface EmbedPosterOptions {
  readonly target: VideoEmbedTarget;
  readonly details: WebReferenceDetails | undefined;
  readonly aspect: number;
}

const LANDSCAPE_POSTER_SIZES = "(max-width: 639px) calc(100vw - 32px), 720px";

const YOUTUBE_THUMBNAILS = {
  video: ["maxresdefault", "hq720", "mqdefault"],
  short: ["oardefault", "hq720", "mqdefault"],
} as const satisfies Record<"video" | "short", ReadonlyArray<string>>;

const YOUTUBE_LETTERBOXED_THUMBNAIL = "hqdefault";

const YOUTUBE_PLACEHOLDER_WIDTH = 120;

const LETTERBOXED_IMAGE_ASPECT = 4 / 3;

const LETTERBOXED_CONTENT_ASPECT = 16 / 9;

const failedPosterSrcs = new SvelteSet<string>();

export const screenStudioMediaUrl = (id: string, media: ScreenStudioMedia) =>
  `${API_URL}/link/embed/screen-studio/${encodeURIComponent(id)}/${media}`;

const plainPoster = (
  src: string,
  { minNaturalWidth = 0, scale = 1 }: PlainPosterOptions = {},
): EmbedPosterImage => ({
  src,
  srcset: undefined,
  sizes: undefined,
  sources: [],
  minNaturalWidth,
  scale,
});

const youtubeThumbnail = (id: string, name: string) => `https://i.ytimg.com/vi/${id}/${name}.jpg`;

const letterboxScale = (aspect: number) =>
  Math.max(
    1,
    Math.min(
      LETTERBOXED_CONTENT_ASPECT / LETTERBOXED_IMAGE_ASPECT,
      LETTERBOXED_CONTENT_ASPECT / aspect,
    ),
  );

const crawledPoster = (details: WebReferenceDetails | undefined, sizes: string) =>
  Option.fromNullable(details).pipe(
    Option.filter(({ crawlStatus }) => crawlStatus === "ready"),
    Option.flatMap(({ image, webPageId }) =>
      Option.map(Option.fromNullable(image), (present) =>
        referenceImageSources({ webPageId, image: present, layout: "hero" }),
      ),
    ),
    Option.map(({ sources, src, srcset }) => ({
      src,
      srcset,
      sizes,
      sources,
      minNaturalWidth: 0,
      scale: 1,
    })),
    Option.toArray,
  );

const providerPosters = (target: VideoEmbedTarget, aspect: number) =>
  Match.value(target).pipe(
    Match.tagsExhaustive({
      youtube: ({ id, shape }) =>
        Array.append(
          Array.map(YOUTUBE_THUMBNAILS[shape], (name) =>
            plainPoster(youtubeThumbnail(id, name), {
              minNaturalWidth: YOUTUBE_PLACEHOLDER_WIDTH + 1,
            }),
          ),
          plainPoster(youtubeThumbnail(id, YOUTUBE_LETTERBOXED_THUMBNAIL), {
            minNaturalWidth: YOUTUBE_PLACEHOLDER_WIDTH + 1,
            scale: letterboxScale(aspect),
          }),
        ),
      loom: ({ id }) => [plainPoster(`https://cdn.loom.com/sessions/thumbnails/${id}-00001.jpg`)],
      screenStudio: ({ id }) => [plainPoster(screenStudioMediaUrl(id, "poster"))],
    }),
  );

export const embedPosterImages = ({ target, details, aspect }: EmbedPosterOptions) => {
  const sizes =
    aspect < 1 ? `${Math.ceil(EMBED_PORTRAIT_MAX_HEIGHT * aspect)}px` : LANDSCAPE_POSTER_SIZES;

  return Array.appendAll(crawledPoster(details, sizes), providerPosters(target, aspect));
};

export const firstLivePoster = (images: ReadonlyArray<EmbedPosterImage>) =>
  Array.findFirst(images, (image) => !failedPosterSrcs.has(image.src));

export const markPosterFailed = (src: string) => {
  failedPosterSrcs.add(src);
};
