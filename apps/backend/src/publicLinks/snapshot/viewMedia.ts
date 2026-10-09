import type { ConnectViewResources } from "@reintersect/effect/schema";
import type { PublicLinkMedia } from "@reintersect/effect/types";
import { Array, Record } from "effect";

type ViewFileKind = ConnectViewResources["files"][string]["kind"];

const MEDIA_KINDS = {
  image: "image",
  file: "file",
  video: "videoPoster",
} as const satisfies Record.ReadonlyRecord<ViewFileKind, PublicLinkMedia["kind"]>;

export const publicLinkMedia = (bundles: ReadonlyArray<ConnectViewResources>) =>
  Array.dedupeWith(
    Array.flatMap(bundles, ({ files, videos }) => [
      ...Array.map(
        Record.toEntries(files),
        ([fileId, { kind, name, size }]): PublicLinkMedia => ({
          fileId,
          kind: MEDIA_KINDS[kind],
          name,
          size,
        }),
      ),
      ...Array.map(
        Record.keys(videos),
        (fileId): PublicLinkMedia => ({ fileId, kind: "videoPoster" }),
      ),
    ]),
    (left: PublicLinkMedia, right: PublicLinkMedia) => left.fileId === right.fileId,
  );

export const withoutVideoPlayback = (resources: ConnectViewResources) => ({
  ...resources,
  videos: Record.map(resources.videos, (video) => ({
    ...video,
    playbackId: null,
    tokens: null,
    expiresAt: null,
  })),
});
