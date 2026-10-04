import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
import type { SlackImageElement } from "./types.ts";
import { Option } from "effect";

export const SLACK_GLYPH_NAMES = [
  "linear",
  "github",
  "granola",
  "web",
  "youtube",
  "loom",
  "screen-studio",
  "spotify",
  "apple-music",
  "x",
  "instagram",
  "conversation",
  "decision",
  "call",
  "poll",
  "quote",
  "file",
  "video",
  "why",
] as const;

export type SlackGlyphName = (typeof SLACK_GLYPH_NAMES)[number];

const SLACK_GLYPH_ALT_TEXT: Readonly<Record<SlackGlyphName, string>> = {
  linear: "Linear",
  github: "GitHub",
  granola: "Granola",
  web: "Web page",
  youtube: "YouTube",
  loom: "Loom",
  "screen-studio": "Screen Studio",
  spotify: "Spotify",
  "apple-music": "Apple Music",
  x: "X",
  instagram: "Instagram",
  conversation: "Reintersect",
  decision: "Decision",
  call: "Call",
  poll: "Poll",
  quote: "Quote",
  file: "File",
  video: "Video",
  why: "Why it matters",
};

export const EMBED_GLYPHS: Readonly<Record<EmbedProvider, SlackGlyphName>> = {
  youtube: "youtube",
  loom: "loom",
  screenStudio: "screen-studio",
  spotify: "spotify",
  appleMusic: "apple-music",
  x: "x",
  instagram: "instagram",
};

const TRAILING_SLASHES = /\/+$/u;

export const slackGlyphUrl = (baseUrl: string, name: SlackGlyphName) =>
  `${baseUrl.replace(TRAILING_SLASHES, "")}/${name}.png`;

export interface SlackGlyphResolverOptions {
  readonly baseUrl: string | undefined;
  readonly images: boolean;
}

export const slackGlyphResolver =
  ({ baseUrl, images }: SlackGlyphResolverOptions) =>
  (name: SlackGlyphName) =>
    Option.map(
      Option.filter(Option.fromNullable(baseUrl), () => images),
      (base): SlackImageElement => ({
        type: "image",
        image_url: slackGlyphUrl(base, name),
        alt_text: SLACK_GLYPH_ALT_TEXT[name],
      }),
    );
