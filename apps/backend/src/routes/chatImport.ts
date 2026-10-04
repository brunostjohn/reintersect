import { Effect } from "effect";
import { announceDiscordImport, skipDiscordAnnouncement } from "#chatImport/discord/announce";
import {
  beginDiscordImport,
  completeDiscordInstall,
  reconnectDiscordImport,
} from "#chatImport/discord/install";
import { updateDiscordJoinLink } from "#chatImport/discord/joinLink";
import { allowDiscordPeople, confirmDiscordPeople } from "#chatImport/discord/people";
import { completeChatImportExportPart, reserveChatImportExportPart } from "#chatImport/exportParts";
import { claimDiscordJoin } from "#chatImport/join/claim";
import { getDiscordJoin } from "#chatImport/join/info";
import { startDiscordJoin } from "#chatImport/join/intent";
import { getDiscordJoinPreview } from "#chatImport/join/preview";
import {
  cancelChatImport,
  confirmChatImportOptions,
  dismissChatImport,
  retryChatImportCircleProposal,
} from "#chatImport/options";
import { inviteChatImportPeople } from "#chatImport/people";
import { updateChatImportRetention } from "#chatImport/retention";
import { retryChatImport } from "#chatImport/retry";
import { announceSlackImport } from "#chatImport/slack/announce";
import { beginSlackImport, completeSlackOAuth } from "#chatImport/slack/oauth";
import { confirmSlackImportPartners } from "#chatImport/slack/partners";
import { ChatImportJoinRPC, ChatImportRPC } from "#rpc";

const logFailure =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logError(`Failed to handle chatImport.${operation}`, { cause }),
      ),
    );

export const ChatImportRPCLive = ChatImportRPC.toLayer({
  BeginChatImport: (payload) => beginSlackImport(payload).pipe(logFailure("begin")),
  CompleteSlackOAuth: ({ handoff }) =>
    completeSlackOAuth(handoff).pipe(logFailure("completeOAuth")),
  ReserveChatImportExportPart: (payload) =>
    reserveChatImportExportPart(payload).pipe(logFailure("reserveExportPart")),
  CompleteChatImportExportPart: ({ partId }) =>
    completeChatImportExportPart(partId).pipe(logFailure("completeExportPart")),
  RetryChatImportCircleProposal: ({ importId }) =>
    retryChatImportCircleProposal(importId).pipe(logFailure("retryCircleProposal")),
  InviteChatImportPeople: (payload, { headers }) =>
    inviteChatImportPeople({ ...payload, headers }).pipe(logFailure("invitePeople")),
  ConfirmChatImportPartners: (payload) =>
    confirmSlackImportPartners(payload).pipe(logFailure("confirmPartners")),
  AnnounceChatImport: (payload) => announceSlackImport(payload).pipe(logFailure("announce")),
  ConfirmChatImportOptions: (payload) =>
    confirmChatImportOptions(payload).pipe(logFailure("confirmOptions")),
  RetryChatImport: ({ importId }) => retryChatImport(importId).pipe(logFailure("retry")),
  CancelChatImport: ({ importId }) => cancelChatImport(importId).pipe(logFailure("cancel")),
  DismissChatImport: ({ importId }) => dismissChatImport(importId).pipe(logFailure("dismiss")),
  UpdateChatImportRetention: (payload) =>
    updateChatImportRetention(payload).pipe(logFailure("updateRetention")),
  BeginDiscordImport: (payload) => beginDiscordImport(payload).pipe(logFailure("discord.begin")),
  ReconnectDiscordImport: (payload) =>
    reconnectDiscordImport(payload).pipe(logFailure("discord.reconnect")),
  CompleteDiscordInstall: ({ handoff }) =>
    completeDiscordInstall(handoff).pipe(logFailure("discord.completeInstall")),
  ConfirmDiscordPeople: (payload, { headers }) =>
    confirmDiscordPeople({ ...payload, headers }).pipe(logFailure("discord.confirmPeople")),
  AnnounceDiscordImport: (payload) =>
    announceDiscordImport(payload).pipe(logFailure("discord.announce")),
  SkipDiscordAnnouncement: ({ importId }) =>
    skipDiscordAnnouncement(importId).pipe(logFailure("discord.skipAnnouncement")),
  UpdateDiscordJoinLink: (payload) =>
    updateDiscordJoinLink(payload).pipe(logFailure("discord.updateJoinLink")),
  AllowDiscordPeople: (payload) =>
    allowDiscordPeople(payload).pipe(logFailure("discord.allowPeople")),
});

export const ChatImportJoinRPCLive = ChatImportJoinRPC.toLayer({
  GetDiscordJoin: ({ token }) => getDiscordJoin(token).pipe(logFailure("join.info")),
  StartDiscordJoin: ({ token }) => startDiscordJoin(token).pipe(logFailure("join.start")),
  GetDiscordJoinPreview: ({ token }) =>
    getDiscordJoinPreview(token).pipe(logFailure("join.preview")),
  ClaimDiscordJoin: ({ token }, { headers }) =>
    claimDiscordJoin({ token, headers }).pipe(logFailure("join.claim")),
});
