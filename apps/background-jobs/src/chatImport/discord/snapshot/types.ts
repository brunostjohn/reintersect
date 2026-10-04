import type { ChatImportChannelKind } from "@reintersect/chat-import";
import type {
  DiscordChannel,
  DiscordGuild,
  DiscordMember,
  DiscordMessage,
  DiscordThread,
} from "@reintersect/effect/services";
import type { HashMap, Option } from "effect";

export interface ImportedChannel {
  readonly channel: DiscordChannel;
  readonly kind: ChatImportChannelKind;
}

export interface DiscordGuildRead {
  readonly guild: DiscordGuild;
  readonly channels: ReadonlyArray<DiscordChannel>;
  readonly threads: ReadonlyArray<DiscordThread>;
  readonly members: Option.Option<ReadonlyArray<DiscordMember>>;
  readonly samples: HashMap.HashMap<string, ReadonlyArray<DiscordMessage>>;
  readonly windowStartMs: number;
}
