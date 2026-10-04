import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { Option } from "effect";
import type {
  AnnounceDiscordOptions,
  DiscordAnnounceFailure,
} from "$lib/components/chatImport/discord/types";
import type { ChatImportRow } from "$lib/components/chatImport/types";

export type DiscordAnnounceChannelRow = QueryResultType<
  typeof queries.chatImports.discordChannelsForAnnounce
>[number];

export interface DiscordAnnounceActions {
  readonly announceDiscord: (options: AnnounceDiscordOptions) => void;
  readonly skipDiscordAnnouncement: (importId: string) => void;
}

export interface DiscordAnnouncePanelProps {
  row: ChatImportRow;
  actions: DiscordAnnounceActions;
  reviewing: boolean;
  onContinue: () => void;
  onBack: () => void;
}

export interface DiscordAnnounceMutationSnapshot {
  readonly status: "idle" | "pending" | "success" | "error";
  readonly variables: unknown;
  readonly data: unknown;
  readonly error: unknown;
}

export type DiscordAnnounceOutcome =
  | {
      readonly kind: "idle" | "sending" | DiscordAnnounceFailure;
      readonly channelId: Option.Option<string>;
    }
  | {
      readonly kind: "sent";
      readonly channelId: Option.Option<string>;
      readonly messageUrl: Option.Option<string>;
    };
