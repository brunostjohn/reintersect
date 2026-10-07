import type { JSONContent } from "@tiptap/core";
import type { MentionAttrs } from "#isomorphic/index.ts";
import type {
  DiscordRenderContext,
  DiscordRendering,
  DiscordRenderResources,
  DiscordReplyTarget,
  TiptapToDiscordOptions,
} from "./types.ts";
import { Array, Option, String } from "effect";
import { nodeUnits } from "./blocks.ts";
import { SUBTEXT_PREFIX } from "./cards.ts";
import { combine, flattenInline, personSegment, rendered } from "./inline.ts";
import { discordUrl } from "./markdown.ts";
import { textSegment, withBold } from "./segments.ts";
import { fitUnits, GAPS, inlineUnits, renderUnit, unitUserIds } from "./units.ts";

export const DISCORD_MAX_CONTENT_CHARS = 2000;

export const DISCORD_BODY_MAX_CHARS = 1850;

export const DISCORD_MAX_ALLOWED_MENTIONS = 100;

const EMPTY_TEXT = "(empty)";

const ELLIPSIS_LINE = "…";

const AT_MENTION_TYPES: ReadonlyArray<string> = ["person", "reintersect"];

export const EMPTY_DISCORD_RESOURCES: DiscordRenderResources = {
  references: {},
  decisions: {},
  calls: {},
  files: {},
};

const defaultMentionLabel = ({ itemType, text }: MentionAttrs) =>
  Array.contains(AT_MENTION_TYPES, itemType) ? `@${text ?? ""}` : (text ?? "");

const noDiscordUser = () => Option.none<string>();

interface TailOptions {
  readonly viewUrl: string;
  readonly lossy: boolean;
  readonly truncated: boolean;
}

const tail = ({ viewUrl, lossy, truncated }: TailOptions) => {
  const url = Option.getOrElse(discordUrl(viewUrl), () => viewUrl);
  const footer = lossy
    ? `-# Some of this only renders in Reintersect · [View in full](<${url}>)`
    : `-# [View in full on Reintersect](<${url}>)`;

  return truncated ? `${ELLIPSIS_LINE}\n${footer}` : footer;
};

const titleUnits = (title: JSONContent | undefined, context: DiscordRenderContext) =>
  Option.match(Option.fromNullable(title), {
    onNone: () => rendered([]),
    onSome: (document) => {
      const inline = flattenInline(document.content, context);

      return rendered(
        inlineUnits({ gap: "paragraph", segments: Array.map(inline.items, withBold) }),
        inline.unsupported,
      );
    },
  });

const replyUnits = ({ name, userId }: DiscordReplyTarget) =>
  inlineUnits({
    gap: "line",
    prefix: SUBTEXT_PREFIX,
    segments: [textSegment("Replying to "), personSegment({ label: name, userId })],
  });

export const tiptapToDiscord = ({
  content,
  title,
  viewUrl,
  mentionLabel = defaultMentionLabel,
  discordUserId = noDiscordUser,
  replyingTo,
  resources = EMPTY_DISCORD_RESOURCES,
}: TiptapToDiscordOptions): DiscordRendering => {
  const context: DiscordRenderContext = { viewUrl, mentionLabel, discordUserId, resources };
  const reply = Option.match(Option.fromNullable(replyingTo), {
    onNone: () => [],
    onSome: replyUnits,
  });
  const heading = titleUnits(title, context);
  const body = combine(Array.map(content.content ?? [], (node) => nodeUnits(node, context)));

  const lead = Array.join(
    Array.map(reply, (unit) => `${renderUnit(unit)}${GAPS.line}`),
    "",
  );
  const budget =
    Math.min(
      DISCORD_BODY_MAX_CHARS,
      DISCORD_MAX_CONTENT_CHARS -
        GAPS.paragraph.length -
        tail({ viewUrl, lossy: true, truncated: true }).length,
    ) - lead.length;
  const titled = fitUnits({ units: heading.items, budget });
  const fitted = fitUnits({
    units: titled.truncated ? [] : body.items,
    budget:
      budget - titled.text.length - (String.isNonEmpty(titled.text) ? GAPS.paragraph.length : 0),
  });

  const main = Array.join(
    Array.filter([titled.text, fitted.text], String.isNonEmpty),
    GAPS.paragraph,
  );
  const truncated = titled.truncated || fitted.truncated;
  const lossy =
    truncated ||
    Array.isNonEmptyReadonlyArray(heading.unsupported) ||
    Array.isNonEmptyReadonlyArray(body.unsupported);
  const userIds = Array.dedupe(
    Array.flatMap([...reply, ...titled.units, ...fitted.units], unitUserIds),
  );
  const shown = String.isNonEmpty(main) ? main : EMPTY_TEXT;

  return {
    content: `${lead}${shown}${GAPS.paragraph}${tail({ viewUrl, lossy, truncated })}`,
    allowedMentionUserIds: Array.take(userIds, DISCORD_MAX_ALLOWED_MENTIONS),
    lossy,
    truncated,
  };
};
