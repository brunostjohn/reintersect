import type { AgentAssetRef, AssetView, RenderContext } from "./types.ts";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Option, pipe, Schema } from "effect";
import {
  formatFileSize,
  voiceMemoAttrsOption,
  voiceMemoPendingMarker,
  voiceMemoText,
} from "#isomorphic/index.ts";
import {
  bodyTag,
  capBody,
  escapeClosingTags,
  firstPresent,
  presentText,
  selfClosingTag,
  userText,
} from "./tags.ts";

const MS_PER_SECOND = 1000;

const OptionalText = Schema.optional(Schema.NullOr(Schema.String));

const OptionalNumber = Schema.optional(Schema.NullOr(Schema.Number));

const ImageAttrs = Schema.Struct({ id: Schema.NonEmptyTrimmedString, title: OptionalText });

const VideoAttrs = Schema.Struct({
  id: Schema.NonEmptyTrimmedString,
  title: OptionalText,
  durationMs: OptionalNumber,
});

const FileAttrs = Schema.Struct({
  id: Schema.NonEmptyTrimmedString,
  title: OptionalText,
  type: OptionalText,
  size: OptionalNumber,
  pages: OptionalNumber,
});

const VideoMomentAttrs = Schema.Struct({
  assetId: Schema.NonEmptyTrimmedString,
  timeMs: Schema.NonNegative.pipe(Schema.finite()),
  label: Schema.optional(Schema.Trim),
});

const assetView = ({ lookups }: RenderContext, ref: AgentAssetRef) =>
  Option.flatMap(Option.fromNullable(lookups.asset), (find) => find(ref));

const viewText = (view: Option.Option<AssetView>, read: (live: AssetView) => string | undefined) =>
  Option.getOrUndefined(Option.flatMap(view, (live) => Option.fromNullable(read(live))));

const viewNumber = (
  view: Option.Option<AssetView>,
  read: (live: AssetView) => number | undefined,
) => Option.flatMap(view, (live) => Option.fromNullable(read(live)));

const positiveNumber = (live: Option.Option<number>, stored: number | null | undefined) =>
  pipe(
    live,
    Option.orElse(() => Option.fromNullable(stored)),
    Option.filter((value) => Number.isFinite(value) && value > 0),
  );

export const imageTag = (attrs: unknown, ctx: RenderContext) =>
  Option.match(Schema.decodeUnknownOption(ImageAttrs)(attrs), {
    onNone: () => "",
    onSome: ({ id, title }) => {
      const view = assetView(ctx, { kind: "image", id });

      return selfClosingTag("Image", {
        assetId: id,
        title: firstPresent([viewText(view, (live) => live.title), title]),
      });
    },
  });

export const videoTag = (attrs: unknown, ctx: RenderContext) =>
  Option.match(Schema.decodeUnknownOption(VideoAttrs)(attrs), {
    onNone: () => "",
    onSome: ({ id, title, durationMs }) => {
      const view = assetView(ctx, { kind: "video", id });
      const liveDurationMs = Option.map(
        viewNumber(view, (live) => live.durationSeconds),
        (seconds) => seconds * MS_PER_SECOND,
      );

      return selfClosingTag("Video", {
        assetId: id,
        title: firstPresent([viewText(view, (live) => live.title), title]),
        duration: pipe(
          positiveNumber(liveDurationMs, durationMs),
          Option.map(formatVideoTimestamp),
          Option.getOrUndefined,
        ),
        status: viewText(view, (live) => live.videoStatus),
        transcript: viewText(view, (live) => live.transcript),
      });
    },
  });

export const fileTag = (attrs: unknown, ctx: RenderContext) =>
  Option.match(Schema.decodeUnknownOption(FileAttrs)(attrs), {
    onNone: () => "",
    onSome: ({ id, title, type, size, pages }) => {
      const view = assetView(ctx, { kind: "file", id });
      const summary = viewText(view, (live) => live.summary);

      return bodyTag({
        name: "FileDownload",
        attributes: {
          attachmentId: id,
          label: firstPresent([viewText(view, (live) => live.title), title]),
          mime: firstPresent([viewText(view, (live) => live.mimeType), type]),
          size: pipe(
            positiveNumber(
              viewNumber(view, (live) => live.sizeBytes),
              size,
            ),
            Option.map(formatFileSize),
            Option.getOrUndefined,
          ),
          pages: pipe(
            positiveNumber(
              viewNumber(view, (live) => live.pageCount),
              pages,
            ),
            Option.map((count) => `${count}`),
            Option.getOrUndefined,
          ),
        },
        body: summary === undefined ? "" : escapeClosingTags(capBody(summary)),
      });
    },
  });

export const voiceMemoBlock = (attrs: unknown, ctx: RenderContext) =>
  Option.match(voiceMemoAttrsOption(attrs), {
    onNone: () => "",
    onSome: (memo) =>
      Option.match(Option.fromNullable(ctx.lookups.voiceMemo), {
        onNone: () => voiceMemoText(memo),
        onSome: (find) =>
          Option.match(find(memo.id), {
            onNone: () => voiceMemoPendingMarker(memo),
            onSome: (text) => userText(ctx, text),
          }),
      }),
  });

export const assetRefTag = (attrs: unknown) =>
  Option.match(Schema.decodeUnknownOption(VideoMomentAttrs)(attrs), {
    onNone: () => "",
    onSome: ({ assetId, timeMs, label }) =>
      selfClosingTag("AssetRef", {
        assetId,
        time: `${Math.floor(timeMs / MS_PER_SECOND)}`,
        label: presentText(label),
      }),
  });
