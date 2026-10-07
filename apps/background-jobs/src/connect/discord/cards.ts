import { m } from "@reintersect/copy/messages";
import { escapeDiscordMarkdown } from "@reintersect/tiptap/server";
import { Array, Option } from "effect";
import { botRendering } from "#connect/discord/botMessage";
import { clipText, singleLine } from "#connect/discord/names";

export const DISCORD_EMBED_TITLE_MAX_CHARS = 256;

export const DISCORD_EMBED_DESCRIPTION_MAX_CHARS = 4096;

const RESOLUTION_LINE_MAX_CHARS = 600;

const resolutionLine = (text: string) =>
  Option.map(singleLine(text), (line) =>
    escapeDiscordMarkdown(clipText(line, RESOLUTION_LINE_MAX_CHARS)),
  );

export interface ResolvedCardOptions {
  readonly title: string;
  readonly summary: string;
  readonly viewUrl: string;
}

export const renderResolvedCard = ({ title, summary, viewUrl }: ResolvedCardOptions) => {
  const lines = [
    ...Array.map(Option.toArray(resolutionLine(title)), (line) => `**${line}**`),
    ...Option.toArray(resolutionLine(summary)),
  ];

  return botRendering(
    [
      {
        title: m.connect_discord_resolved_heading(),
        ...Array.match(lines, {
          onEmpty: () => ({}),
          onNonEmpty: (present) => ({ description: Array.join(present, "\n") }),
        }),
      },
    ],
    [{ label: m.connect_discord_view_decision(), url: viewUrl }],
  );
};

export const renderReopenedCard = (viewUrl: string) =>
  botRendering(
    [{ title: m.connect_discord_reopened() }],
    [{ label: m.connect_discord_view_in_full(), url: viewUrl }],
  );
