import type { JSONContent } from "@tiptap/core";
import type { DiscordFileResource, DiscordRenderContext, LinePrefix } from "./types.ts";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Array, Either, Match, Option, Predicate, pipe, Record, Schema, String } from "effect";
import { decodeIntegrationBlockAttrs, PollAttrsSchema } from "#isomorphic/index.ts";
import { elementsPlainText } from "#server/slack/fallback.ts";
import { fileSizeLabel, fileTypeLabel, joinDot } from "#server/slack/format.ts";
import {
  clipLine,
  SLACK_CARD_DESCRIPTION_MAX_CHARS,
  SLACK_CARD_TITLE_MAX_CHARS,
} from "#server/slack/limits.ts";
import { tableElements } from "#server/slack/table.ts";
import { rendered } from "./inline.ts";
import { BOLD, linkedSegment, textSegment } from "./segments.ts";
import { DiscordUnit, inlineUnits } from "./units.ts";

type MediaKind = "image" | "file" | "video";

const MEDIA_LABEL_MAX_CHARS = 150;

const HTTPS_URL = /^https:\/\//u;

const KIND_LABELS: Readonly<Record<MediaKind, string>> = {
  image: "Image",
  file: "File",
  video: "Video",
};

const VOTING_NOTE = "Voting happens in Reintersect. Reply in this thread to share your pick.";

export const SUBTEXT_PREFIX: LinePrefix = { first: "-# ", rest: "-# " };

const BULLET_PREFIX: LinePrefix = { first: "- ", rest: "  " };

const stringAttr = (node: JSONContent, name: string) =>
  pipe(
    Option.fromNullable(node.attrs?.[name]),
    Option.filter(Predicate.isString),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
  );

const nonEmpty = (value: string) => Option.liftPredicate(String.trim(value), String.isNonEmpty);

const mediaLabel = (node: JSONContent, kind: MediaKind) =>
  pipe(
    stringAttr(node, "title"),
    Option.orElse(() => (kind === "image" ? stringAttr(node, "alt") : Option.none())),
  );

const mediaSuffix = (kind: MediaKind, file: Option.Option<DiscordFileResource>) =>
  Option.match(file, {
    onNone: () => KIND_LABELS[kind],
    onSome: ({ name, mimeType, size, durationMs }) =>
      Match.value(kind).pipe(
        Match.when("file", () => joinDot([fileTypeLabel(name, mimeType), fileSizeLabel(size)])),
        Match.when("video", () =>
          joinDot([
            KIND_LABELS.video,
            ...Option.toArray(Option.map(Option.fromNullable(durationMs), formatVideoTimestamp)),
          ]),
        ),
        Match.orElse(() => KIND_LABELS[kind]),
      ),
  });

interface MediaUnitsOptions {
  readonly context: DiscordRenderContext;
  readonly node: JSONContent;
  readonly kind: MediaKind;
}

export const mediaUnits = ({ context, node, kind }: MediaUnitsOptions) => {
  const file = Option.flatMap(stringAttr(node, "id"), (id) =>
    Record.get(context.resources.files, id),
  );
  const label = pipe(
    mediaLabel(node, kind),
    Option.orElse(() => Option.map(file, ({ name }) => name)),
    Option.getOrElse(() => KIND_LABELS[kind]),
  );
  const url = pipe(
    Option.map(file, (present) => present.url),
    Option.orElse(() =>
      Option.filter(
        stringAttr(node, "src"),
        (src) => kind === "image" && Option.isNone(stringAttr(node, "id")) && HTTPS_URL.test(src),
      ),
    ),
    Option.getOrElse(() => context.viewUrl),
  );
  const suffix = mediaSuffix(kind, file);

  return rendered(
    inlineUnits({
      gap: "paragraph",
      segments: [
        linkedSegment({ label: clipLine(label, MEDIA_LABEL_MAX_CHARS), url, marks: [BOLD] }),
        ...(suffix === label ? [] : [textSegment(` · ${suffix}`)]),
      ],
    }),
  );
};

export const pollUnits = (node: JSONContent) =>
  pipe(
    Schema.decodeUnknownOption(PollAttrsSchema)(node.attrs),
    Option.flatMap(({ question, options, allowMultiple }) =>
      Option.map(nonEmpty(question), (asked) => {
        const labels = Array.filterMap(options, ({ label }) => nonEmpty(label));

        return rendered(
          [
            ...inlineUnits({
              gap: "paragraph",
              prefix: SUBTEXT_PREFIX,
              segments: [
                textSegment(
                  allowMultiple ? "Poll · Choose one or more answers" : "Poll · Choose one answer",
                ),
              ],
            }),
            ...inlineUnits({ gap: "line", segments: [textSegment(asked, [BOLD])] }),
            ...Array.flatMap(labels, (label) =>
              inlineUnits({ gap: "line", prefix: BULLET_PREFIX, segments: [textSegment(label)] }),
            ),
            ...inlineUnits({
              gap: "paragraph",
              prefix: SUBTEXT_PREFIX,
              segments: [textSegment(VOTING_NOTE)],
            }),
          ],
          ["poll"],
        );
      }),
    ),
  );

export const integrationBlockUnits = (node: JSONContent, context: DiscordRenderContext) =>
  Option.map(Either.getRight(decodeIntegrationBlockAttrs(node.attrs)), ({ title, summary }) =>
    rendered([
      ...inlineUnits({
        gap: "paragraph",
        segments: [
          linkedSegment({
            label: clipLine(title, SLACK_CARD_TITLE_MAX_CHARS),
            url: context.viewUrl,
            marks: [BOLD],
          }),
        ],
      }),
      ...Option.match(nonEmpty(summary), {
        onNone: () => [],
        onSome: (text) =>
          inlineUnits({
            gap: "line",
            segments: [textSegment(clipLine(text, SLACK_CARD_DESCRIPTION_MAX_CHARS))],
          }),
      }),
    ]),
  );

export const tableUnits = (node: JSONContent) => {
  const grid = tableElements(node);
  const text = elementsPlainText(grid.items);

  return rendered(
    String.isNonEmpty(text)
      ? [DiscordUnit.Fence({ gap: "paragraph", language: "", lines: text.split("\n") })]
      : [],
    grid.unsupported,
  );
};
