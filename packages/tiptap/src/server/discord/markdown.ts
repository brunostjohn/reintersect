import { parseLinkUrl } from "@reintersect/effect/links";
import { Array, Match, Option, String } from "effect";

export const ZERO_WIDTH_SPACE = "\u200b";

const INLINE_METACHARACTERS = /[\\*_~`|[\]<]/gu;
const BROADCAST_MENTION = /@(everyone|here)/giu;
const AUTOLINK = /https?:\/\/[^\s<]+[^<.,:;"')\]\s]/giu;
const BLOCK_MARKER = /^(\s*)([#>-])/u;
const ORDERED_MARKER = /^(\s*\d+)\.(?=\s|$)/u;
const URL_UNSAFE = /[\\()]/gu;
const URL_LIKE_LABEL = /^(?:https?:\/\/|www\.)\S*$/iu;
const URL_SCHEME = /^https?:\/\//u;
const TRAILING_SLASH = /\/+$/u;
const LANGUAGE_ID = /^[a-z0-9_+\-.#]+$/iu;
const FENCE_RUN = /`(?=``)/gu;
const SNOWFLAKE = /^\d{17,20}$/u;
const FENCE = "```";
const MODIFIER_GRAVE = "ˋ";

const escapePlain = (text: string) =>
  text.replace(INLINE_METACHARACTERS, "\\$&").replace(BROADCAST_MENTION, `@${ZERO_WIDTH_SPACE}$1`);

export const escapeDiscordInline = (text: string) => {
  const escaped = Array.reduce(
    Array.fromIterable(text.matchAll(AUTOLINK)),
    { out: "", from: 0 },
    (acc, link) => ({
      out: `${acc.out}${escapePlain(text.slice(acc.from, link.index))}${link[0]}`,
      from: link.index + link[0].length,
    }),
  );

  return `${escaped.out}${escapePlain(text.slice(escaped.from))}`;
};

export const escapeLineStart = (line: string) =>
  line.replace(BLOCK_MARKER, "$1\\$2").replace(ORDERED_MARKER, "$1\\.");

export const escapeDiscordMarkdown = (text: string) =>
  Array.join(Array.map(escapeDiscordInline(text).split("\n"), escapeLineStart), "\n");

export const discordUrl = (href: string) =>
  Option.map(parseLinkUrl(href), (url) =>
    url.href.replace(
      URL_UNSAFE,
      (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
    ),
  );

const withoutScheme = (value: string) =>
  value.trim().toLowerCase().replace(URL_SCHEME, "").replace(TRAILING_SLASH, "");

export const isUrlLikeLabel = (label: string, url: string) =>
  String.isEmpty(label.trim()) ||
  URL_LIKE_LABEL.test(label.trim()) ||
  withoutScheme(label) === withoutScheme(url);

export const discordLink = (url: string, label: string) =>
  Option.match(discordUrl(url), {
    onNone: () => escapeDiscordMarkdown(label),
    onSome: (safe) =>
      isUrlLikeLabel(label, safe) ? `<${safe}>` : `[${escapeDiscordInline(label)}](<${safe}>)`,
  });

export const isDiscordSnowflake = (id: string) => SNOWFLAKE.test(id);

export const userMention = (userId: string) => `<@${userId}>`;

export const codeSpan = (text: string) =>
  Match.value(text.replaceAll("\n", " ")).pipe(
    Match.when(
      (flat) => !flat.includes("`"),
      (flat) => `\`${flat}\``,
    ),
    Match.when(
      (flat) => !flat.includes("``"),
      (flat) => `\`\` ${flat} \`\``,
    ),
    Match.orElse((flat) => `\`${flat.replaceAll("`", MODIFIER_GRAVE)}\``),
  );

interface CodeFenceOptions {
  readonly language: string;
  readonly lines: ReadonlyArray<string>;
}

export const codeFence = ({ language, lines }: CodeFenceOptions) =>
  Array.join(
    [
      `${FENCE}${LANGUAGE_ID.test(language) ? language : ""}`,
      ...Array.map(lines, (line) => line.replace(FENCE_RUN, `\`${ZERO_WIDTH_SPACE}`)),
      FENCE,
    ],
    "\n",
  );
