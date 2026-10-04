// i18n-ignore-file: storybook playground

import type { RpcRoute } from "./rpcFraming";
import type { FlowWorld } from "./world.svelte";
import {
  ChatImportRPC,
  DiscordAnnounceChannelGoneError,
  DiscordAnnounceMissingAccessError,
  DiscordInstallHandoffInvalidError,
} from "@reintersect/backend/client";
import { ChatImportNotFoundError, SlackExportUploadMissingError } from "@reintersect/effect/errors";
import { Array, Effect, Option, Record } from "effect";
import {
  allowPeopleInto,
  announcementPermalink,
  connectServer,
  discordJoinUrl,
  skipAnnouncementInto,
} from "./discordTransitions";
import { rpcRoute } from "./rpcFraming";
import { startCircleCreation } from "./slackCircles";
import { activeImport, stateError } from "./slackExportParts";
import { newImportFields } from "./slackRows";
import { confirmOptionsInto } from "./slackTransitions";

export const DISCORD_CONSENT_HASH = "#discord-consent";
export const DISCORD_FAKE_HANDOFF = "storydiscordhandoff";
export const DISCORD_EXPIRED_HANDOFF = "storydiscordexpired";

const SHARED_RPC_OVERRIDES = [
  "ConfirmChatImportOptions",
  "CompleteChatImportExportPart",
  "RetryChatImport",
] as const;

const RECONNECT_CODES = ["botRemoved", "missingPermissions", "authRevoked"] as const;

const ensureDiscordImport = (world: FlowWorld, source: "oauth" | "export") => {
  const { slack } = world;
  const { fields } = slack;

  if (fields !== null && fields.status === "active") return fields;

  const created = {
    ...newImportFields(slack.ids.make("discordimport"), source),
    provider: "discord" as const,
  };

  slack.reset();
  slack.fields = created;

  return created;
};

const completeDiscordPart = (world: FlowWorld, partId: string) =>
  Effect.gen(function* () {
    const part = Option.getOrUndefined(world.slack.findPart(partId));

    if (part === undefined) return yield* new ChatImportNotFoundError();

    const fields = yield* activeImport(world, part.importId);

    if (part.status !== "reserved" && part.status !== "uploaded") {
      return { partId, status: part.status };
    }
    if (fields.status !== "active") return yield* stateError("active");
    if (!Array.contains(world.slack.uploadedParts, partId)) {
      return yield* new SlackExportUploadMissingError();
    }

    world.slack.patchPart(partId, { status: "uploaded", uploadedAt: Date.now() });
    world.discord.inspectPart(partId);

    return { partId, status: "uploaded" as const };
  });

const discordRoute = (world: FlowWorld) =>
  rpcRoute(ChatImportRPC)({
    BeginDiscordImport: ({ source }) =>
      Effect.gen(function* () {
        const fields = ensureDiscordImport(world, source);
        const atConnect = fields.wizardStep === "connect";

        if (!atConnect && (source === "oauth" || fields.provider !== "discord")) {
          return yield* stateError("connect");
        }
        if (atConnect) world.slack.patch({ provider: "discord", source });

        return {
          importId: fields.id,
          installUrl: source === "oauth" ? Option.some(DISCORD_CONSENT_HASH) : Option.none(),
        };
      }),
    ReconnectDiscordImport: ({ importId }) =>
      Effect.gen(function* () {
        const fields = yield* activeImport(world, importId);

        if (fields.status !== "failed" || fields.source !== "oauth") {
          return yield* stateError("reconnect");
        }

        return { importId, installUrl: DISCORD_CONSENT_HASH };
      }),
    CompleteDiscordInstall: ({ handoff }) =>
      Effect.gen(function* () {
        const { slack } = world;
        const { fields } = slack;

        if (handoff !== DISCORD_FAKE_HANDOFF) return yield* new DiscordInstallHandoffInvalidError();
        if (fields === null) return yield* new ChatImportNotFoundError();
        if (fields.status === "failed") {
          world.discord.resumeAfterReconnect();
          return { importId: fields.id };
        }
        if (fields.status !== "active" || fields.wizardStep !== "connect") {
          return yield* stateError("connect");
        }

        connectServer(slack);
        slack.patch({ wizardStep: "circles" });
        world.discord.startSnapshot();

        return { importId: fields.id };
      }),
    ConfirmDiscordPeople: ({ importId, allowPersonIds, emails, memberMatches }) =>
      activeImport(world, importId).pipe(
        Effect.map(() => allowPeopleInto(world.slack, { allowPersonIds, emails, memberMatches })),
      ),
    AnnounceDiscordImport: ({ importId, channelId }) =>
      Effect.gen(function* () {
        const { slack } = world;

        yield* activeImport(world, importId);

        const channel = Option.getOrUndefined(
          Array.findFirst(slack.channels, (candidate) => candidate.id === channelId),
        );

        if (channel === undefined) return yield* new DiscordAnnounceChannelGoneError();
        if (channel.kind === "announcement") return yield* new DiscordAnnounceMissingAccessError();

        const permalink = announcementPermalink(slack, channel.sourceChannelId);

        slack.patch({
          announcedAt: Date.now(),
          announcementPermalink: permalink,
          ...(slack.fields?.wizardStep === "announce" ? { wizardStep: "extras" as const } : {}),
        });

        return { messageUrl: Option.some(permalink) };
      }),
    SkipDiscordAnnouncement: ({ importId }) =>
      activeImport(world, importId).pipe(
        Effect.map(() => {
          skipAnnouncementInto(world.slack);

          return { importId };
        }),
      ),
    UpdateDiscordJoinLink: ({ importId, enabled }) =>
      Effect.gen(function* () {
        const fields = yield* activeImport(world, importId);

        if (fields.joinToken === null) return yield* stateError("join link");

        world.slack.patch({ joinLinkDisabledAt: enabled ? null : Date.now() });

        return { importId, enabled, joinUrl: discordJoinUrl(fields.joinToken) };
      }),
    AllowDiscordPeople: ({ importId, personIds }) =>
      Effect.gen(function* () {
        const fields = yield* activeImport(world, importId);

        if (fields.joinToken === null) return yield* stateError("join link");

        for (const person of world.slack.people) {
          if (Array.contains(personIds, person.id)) {
            Object.assign(person, { inviteDecision: "invite" });
          }
        }

        return { allowed: personIds.length, joinUrl: discordJoinUrl(fields.joinToken) };
      }),
    ConfirmChatImportOptions: ({ importId, ...options }) =>
      activeImport(world, importId).pipe(
        Effect.map((fields) => {
          if (fields.optionsConfirmedAt !== null) return { importId };
          if (confirmOptionsInto(world.slack, options)) world.worker.startExtras();

          world.discord.startHistory();

          return { importId };
        }),
      ),
    CompleteChatImportExportPart: ({ partId }) => completeDiscordPart(world, partId),
    RetryChatImport: ({ importId }) =>
      Effect.gen(function* () {
        const fields = yield* activeImport(world, importId);

        if (fields.status !== "failed") return yield* stateError("failed");
        if (Array.some(RECONNECT_CODES, (code) => code === fields.failureCode)) {
          return yield* stateError("reconnect");
        }

        const resumed = { status: "active", failedStage: null, failureCode: null } as const;

        if (fields.failedStage === "circles") {
          world.slack.patch({ ...resumed, circlesStatus: "queued" });
          startCircleCreation(world.slack, world.pace);
          return { importId };
        }

        world.slack.patch(resumed);
        if (fields.failedStage === "snapshot") world.discord.startSnapshot();
        if (fields.failedStage === "messages") world.discord.startHistory();

        return { importId };
      }),
  });

export const withDiscordImport = (world: FlowWorld, base: RpcRoute): RpcRoute => {
  const discord = discordRoute(world);
  const forProvider = (tag: string) => (payload: unknown) => {
    const handler = (world.slack.fields?.provider === "discord" ? discord : base).handlers[tag];

    return handler === undefined
      ? Effect.die(`The story backend has no handler for ${tag}.`)
      : handler(payload);
  };

  return {
    requests: base.requests,
    handlers: {
      ...base.handlers,
      ...discord.handlers,
      ...Record.fromEntries(Array.map(SHARED_RPC_OVERRIDES, (tag) => [tag, forProvider(tag)])),
    },
  };
};
