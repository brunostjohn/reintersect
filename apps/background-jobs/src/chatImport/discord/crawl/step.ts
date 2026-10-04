import type { DiscordCrawlCursor } from "#chatImport/discord/crawl/types";
import { Data, type Record } from "effect";

export type DiscordCrawlStep = Data.TaggedEnum<{
  Next: { readonly cursor: DiscordCrawlCursor };
  Wait: Record.ReadonlyRecord<never, never>;
  Done: Record.ReadonlyRecord<never, never>;
}>;

export const DiscordCrawlStep = Data.taggedEnum<DiscordCrawlStep>();
