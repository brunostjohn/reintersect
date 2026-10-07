import type { JSONContent } from "@tiptap/core";
import type { SlackCard, SlackFileResource, SlackRenderContext } from "./types.ts";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Match, Option, Predicate, pipe, Record, String } from "effect";
import { boldLink, fileSizeLabel, fileTypeLabel, joinDot } from "./format.ts";
import { linkElement } from "./inline.ts";
import { glyphLine, imageElement, richSection, sectionBlock } from "./kit.ts";
import { clipLine, SLACK_CARD_TITLE_MAX_CHARS } from "./limits.ts";
import { escapeMrkdwn } from "./mrkdwn.ts";

export type MediaKind = "image" | "file" | "video";

const HTTPS_URL = /^https:\/\//u;

const stringAttr = (node: JSONContent, name: string) =>
  pipe(
    Option.fromNullable(node.attrs?.[name]),
    Option.filter(Predicate.isString),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
  );

const mediaLabel = (node: JSONContent, kind: MediaKind) =>
  pipe(
    stringAttr(node, "title"),
    Option.orElse(() => (kind === "image" ? stringAttr(node, "alt") : Option.none())),
  );

const fileOf = (context: SlackRenderContext, node: JSONContent) =>
  Option.flatMap(stringAttr(node, "id"), (id) => Record.get(context.resources.files, id));

interface MediaLinkOptions {
  readonly context: SlackRenderContext;
  readonly kind: MediaKind;
  readonly label: string;
  readonly file: Option.Option<SlackFileResource>;
}

const linkTarget = (kind: MediaKind, file: SlackFileResource) =>
  kind === "image" ? file.viewerUrl : file.url;

const linkLine = ({ context, kind, label, file }: MediaLinkOptions) => [
  richSection([
    linkElement(
      Option.getOrElse(
        Option.map(file, (present) => linkTarget(kind, present)),
        () => context.viewUrl,
      ),
      `${kind}: ${label}`,
    ),
  ]),
];

const cardOf = (card: Omit<SlackCard, "key" | "why">): SlackCard => ({
  ...card,
  key: Option.none(),
  why: Option.none(),
});

const imageUrl = (node: JSONContent, file: Option.Option<SlackFileResource>) =>
  Option.orElse(
    Option.map(file, ({ url }) => url),
    () =>
      Option.filter(
        stringAttr(node, "src"),
        (src) => Option.isNone(stringAttr(node, "id")) && HTTPS_URL.test(src),
      ),
  );

const imageCard = (context: SlackRenderContext, node: JSONContent) => {
  const file = fileOf(context, node);
  const label = Option.getOrElse(mediaLabel(node, "image"), () =>
    Option.getOrElse(
      Option.map(file, ({ name }) => name),
      () => "image",
    ),
  );

  return Option.map(
    imageElement({ context, url: imageUrl(node, file), alt: label }),
    ({ image_url, alt_text }) =>
      cardOf({
        blocks: [{ type: "image", image_url, alt_text }],
        collapsed: linkLine({ context, kind: "image", label, file }),
        fallback: escapeMrkdwn(`Image: ${label}`),
      }),
  );
};

const fileCard = (context: SlackRenderContext, node: JSONContent) =>
  Option.map(fileOf(context, node), (file) => {
    const label = Option.getOrElse(mediaLabel(node, "file"), () => file.name);

    return cardOf({
      blocks: [
        glyphLine({
          context,
          glyph: "file",
          text: joinDot([
            boldLink(file.url, clipLine(label, SLACK_CARD_TITLE_MAX_CHARS)),
            escapeMrkdwn(fileTypeLabel(file.name, file.mimeType)),
            fileSizeLabel(file.size),
          ]),
        }),
      ],
      collapsed: linkLine({ context, kind: "file", label, file: Option.some(file) }),
      fallback: escapeMrkdwn(`File: ${label}`),
    });
  });

const videoCard = (context: SlackRenderContext, node: JSONContent) =>
  Option.map(fileOf(context, node), (file) => {
    const label = clipLine(
      Option.getOrElse(mediaLabel(node, "video"), () => file.name),
      SLACK_CARD_TITLE_MAX_CHARS,
    );
    const duration = Option.map(Option.fromNullable(file.durationMs), formatVideoTimestamp);

    return cardOf({
      blocks: [
        glyphLine({
          context,
          glyph: "video",
          text: joinDot(["Video", ...Option.toArray(duration)]),
        }),
        sectionBlock(
          boldLink(file.url, label),
          imageElement({
            context,
            url: Option.fromNullable(file.posterUrl),
            alt: `Video poster for ${label}`,
          }),
        ),
      ],
      collapsed: linkLine({ context, kind: "video", label, file: Option.some(file) }),
      fallback: escapeMrkdwn(`Video: ${label}`),
    });
  });

export interface MediaNodeOptions {
  readonly context: SlackRenderContext;
  readonly node: JSONContent;
  readonly kind: MediaKind;
}

export const mediaCard = ({ context, node, kind }: MediaNodeOptions) =>
  Match.value(kind).pipe(
    Match.when("image", () => imageCard(context, node)),
    Match.when("file", () => fileCard(context, node)),
    Match.when("video", () => videoCard(context, node)),
    Match.exhaustive,
  );

export const mediaFallbackLine = ({ context, node, kind }: MediaNodeOptions) =>
  linkLine({
    context,
    kind,
    label: Option.getOrElse(mediaLabel(node, kind), () => kind),
    file: fileOf(context, node),
  });
