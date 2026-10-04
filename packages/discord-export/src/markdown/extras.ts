import type { DiscordEmbed, DiscordMessage } from "#types";
import type { BlockNode, InlineNode } from "./types.ts";
import { Array } from "effect";
import { parseBlocks } from "./blocks.ts";

const plain = (text: string): ReadonlyArray<InlineNode> => [{ type: "text", text }];

const paragraph = (content: ReadonlyArray<InlineNode>): BlockNode => ({
  type: "paragraph",
  content,
});

const quote = (blocks: ReadonlyArray<BlockNode>): ReadonlyArray<BlockNode> =>
  Array.isNonEmptyReadonlyArray(blocks) ? [{ type: "quote", blocks }] : [];

const nonBlank = (text: string | null) => (text ?? "").trim().length > 0;

const forwardedBlocks = (message: DiscordMessage) =>
  Array.flatMap(message.forwarded, (forward) => quote(parseBlocks(forward.content)));

const stickerBlocks = (message: DiscordMessage) =>
  Array.map(message.stickers, (sticker) =>
    paragraph([{ type: "styled", style: "italic", children: plain(sticker.name) }]),
  );

const pollBlocks = (message: DiscordMessage): ReadonlyArray<BlockNode> =>
  message.poll === null
    ? []
    : [
        paragraph(plain(message.poll.question)),
        {
          type: "list",
          items: Array.map(message.poll.answers, (answer) => ({
            ordered: false,
            indent: 0,
            content: plain(answer),
          })),
        },
      ];

const embedBlocks = (embed: DiscordEmbed) =>
  quote([
    ...Array.filter(
      [paragraph([{ type: "styled", style: "bold", children: plain(embed.title ?? "") }])],
      () => nonBlank(embed.title),
    ),
    ...parseBlocks(embed.description ?? ""),
  ]);

interface MessageBlocksOptions {
  readonly message: DiscordMessage;
  readonly includeEmbeds: boolean;
}

export const messageBlocks = ({ message, includeEmbeds }: MessageBlocksOptions) => [
  ...parseBlocks(message.content),
  ...forwardedBlocks(message),
  ...stickerBlocks(message),
  ...pollBlocks(message),
  ...(includeEmbeds ? Array.flatMap(message.embeds, embedBlocks) : []),
];
