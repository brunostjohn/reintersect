import type { ConnectChatProvider } from "@reintersect/effect/schema";
import { Duration, Schema } from "effect";

const CHAT_INSTALL_STATE_TTL = Duration.minutes(10);

const CHAT_INSTALL_HANDOFF_TTL = Duration.minutes(30);

const ChatInstallStateSchema = Schema.Struct({
  inviteToken: Schema.String,
  connectionId: Schema.String,
});

const ChatInstallHandoffSchema = Schema.Struct({
  installationId: Schema.String,
  inviteToken: Schema.String,
  installerUserId: Schema.String,
});

export const chatInstallStateStore = (provider: ConnectChatProvider) => ({
  name: `${provider}-state`,
  schema: ChatInstallStateSchema,
  ttl: CHAT_INSTALL_STATE_TTL,
});

export const chatInstallHandoffStore = (provider: ConnectChatProvider) => ({
  name: `${provider}-handoff`,
  schema: ChatInstallHandoffSchema,
  ttl: CHAT_INSTALL_HANDOFF_TTL,
});
