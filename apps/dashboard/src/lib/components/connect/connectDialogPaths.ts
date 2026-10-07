import type { ConnectChatPeerCandidate, ConnectChatProvider } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { CONNECT_CHAT_PEER_KINDS, liveChatPeerProvider } from "@reintersect/effect/schema";
import { Array, Match, Option } from "effect";

interface OfferedChatPathsOptions {
  readonly peers: ReadonlyArray<ConnectChatPeerCandidate>;
  readonly discordEnabled: boolean;
}

export const offeredChatPaths = ({ peers, discordEnabled }: OfferedChatPathsOptions) => {
  const enabled = Array.filter(
    CONNECT_CHAT_PEER_KINDS,
    (provider) => provider !== "discord" || discordEnabled,
  );

  return Option.match(liveChatPeerProvider(peers), {
    onNone: () => enabled,
    onSome: (kind) => Array.filter(enabled, (provider) => provider === kind),
  });
};

interface ChatPathsCopy {
  readonly description: () => string;
  readonly emptyBody: () => string;
  readonly connectAction: () => string;
  readonly historyHint: () => string;
}

const BOTH_PATHS_COPY: ChatPathsCopy = {
  description: m.connect_settings_description_chat,
  emptyBody: m.connect_settings_empty_body_chat,
  connectAction: m.connect_settings_connect_action_chat,
  historyHint: m.connect_settings_history_hint_chat,
};

const SLACK_PATH_COPY: ChatPathsCopy = {
  description: m.connect_settings_description,
  emptyBody: m.connect_settings_empty_body,
  connectAction: m.connect_settings_connect_action,
  historyHint: m.connect_settings_history_hint,
};

const DISCORD_PATH_COPY: ChatPathsCopy = {
  description: m.connect_settings_description_discord,
  emptyBody: m.connect_settings_empty_body_discord,
  connectAction: m.connect_settings_connect_action_discord,
  historyHint: m.connect_settings_history_hint_discord,
};

const NO_CHAT_PATH_COPY: ChatPathsCopy = {
  description: m.connect_settings_description_reintersect,
  emptyBody: m.connect_settings_empty_body_reintersect,
  connectAction: m.connect_settings_connect_action_reintersect,
  historyHint: m.connect_settings_history_hint_reintersect,
};

export const chatPathsCopy = (paths: ReadonlyArray<ConnectChatProvider>) =>
  Match.value({
    slack: Array.contains(paths, "slack"),
    discord: Array.contains(paths, "discord"),
  }).pipe(
    Match.when({ slack: true, discord: true }, () => BOTH_PATHS_COPY),
    Match.when({ slack: true }, () => SLACK_PATH_COPY),
    Match.when({ discord: true }, () => DISCORD_PATH_COPY),
    Match.orElse(() => NO_CHAT_PATH_COPY),
  );
