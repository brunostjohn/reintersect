// i18n-ignore-file: storybook playground

import type { FlowWorld } from "./world.svelte";
import { ChatImportRPC } from "@reintersect/backend/client";
import { ChatImportNotFoundError, SlackOAuthHandoffInvalidError } from "@reintersect/effect/errors";
import { Effect } from "effect";
import { rpcRoute } from "./rpcFraming";
import { startCircleCreation } from "./slackCircles";
import {
  activeImport,
  completeExportPart,
  reserveExportPart,
  stateError,
} from "./slackExportParts";
import { confirmPartnersInto, partnerCirclesReady } from "./slackPartners";
import { newImportFields } from "./slackRows";
import {
  announceInto,
  confirmOptionsInto,
  connectTeam,
  invitePeopleInto,
} from "./slackTransitions";

export const SLACK_CONSENT_HASH = "#slack-consent";
export const FAKE_HANDOFF = "storyhandoff";
export const EXPIRED_HANDOFF = "storyexpired";

const MAX_PROPOSAL_REQUESTS = 3;

const ensureImport = (world: FlowWorld, source: "oauth" | "export") => {
  const { slack } = world;
  const { fields } = slack;

  if (fields !== null && fields.status === "active") return fields;

  const created = newImportFields(slack.ids.make("slackimport"), source);

  slack.reset();
  slack.fields = created;

  return created;
};

export const chatImportRoute = (world: FlowWorld) =>
  rpcRoute(ChatImportRPC)({
    BeginChatImport: ({ source }) =>
      Effect.gen(function* () {
        const fields = ensureImport(world, source);
        const atConnect = fields.wizardStep === "connect";

        if (source === "oauth" && !atConnect) return yield* stateError("connect");
        if (atConnect) world.slack.patch({ source });

        return {
          importId: fields.id,
          authorizeUrl: source === "oauth" ? SLACK_CONSENT_HASH : null,
        };
      }),
    CompleteSlackOAuth: ({ handoff }) =>
      Effect.gen(function* () {
        const { slack } = world;
        const { fields } = slack;

        if (handoff !== FAKE_HANDOFF) return yield* new SlackOAuthHandoffInvalidError();
        if (fields === null) return yield* new ChatImportNotFoundError();
        if (fields.status !== "active" || fields.wizardStep !== "connect") {
          return yield* stateError("connect");
        }

        connectTeam(slack);
        slack.patch({ wizardStep: "circles", slackBotConnected: true });
        world.worker.startSnapshot();

        return { importId: fields.id };
      }),
    ReserveChatImportExportPart: (payload) => reserveExportPart(world, payload),
    CompleteChatImportExportPart: ({ partId }) => completeExportPart(world, partId),
    RetryChatImportCircleProposal: ({ importId }) =>
      Effect.gen(function* () {
        const { slack } = world;

        const fields = yield* activeImport(world, importId);

        if (fields.status !== "active" || fields.circlesConfirmedAt !== null) {
          return yield* stateError("circles");
        }
        if (slack.proposalRequestCount >= MAX_PROPOSAL_REQUESTS) {
          return yield* stateError("proposal retries remaining");
        }

        slack.proposalRequestCount = Math.max(slack.proposalRequestCount, 1) + 1;
        world.worker.startProposal();

        return { importId };
      }),
    InviteChatImportPeople: ({ importId, personIds }) =>
      activeImport(world, importId).pipe(
        Effect.map(() => invitePeopleInto(world.slack, personIds)),
      ),
    ConfirmChatImportPartners: ({ importId, connectChannelIds }) =>
      Effect.gen(function* () {
        const fields = yield* activeImport(world, importId);

        if (fields.status !== "active") return yield* stateError("active");
        if (fields.circlesConfirmedAt === null) return yield* stateError("partners");
        if (!partnerCirclesReady(world.slack, connectChannelIds)) {
          return yield* stateError("circlesCreated");
        }

        return confirmPartnersInto(world.slack, connectChannelIds);
      }),
    AnnounceChatImport: ({ importId, channelIds, partnerChannelIds }) =>
      activeImport(world, importId).pipe(
        Effect.map(() => ({
          results: announceInto(world.slack, { channelIds, partnerChannelIds }),
        })),
      ),
    ConfirmChatImportOptions: ({ importId, ...options }) =>
      activeImport(world, importId).pipe(
        Effect.map((fields) => {
          if (fields.optionsConfirmedAt !== null) return { importId };

          if (confirmOptionsInto(world.slack, options)) world.worker.startExtras();

          world.worker.startMessages();

          return { importId };
        }),
      ),
    RetryChatImport: ({ importId }) =>
      Effect.gen(function* () {
        const fields = yield* activeImport(world, importId);

        if (fields.status !== "failed") return yield* stateError("failed");

        const resumed = { status: "active", failedStage: null, failureCode: null } as const;

        if (fields.failedStage === "circles") {
          world.slack.patch({ ...resumed, circlesStatus: "queued" });
          startCircleCreation(world.slack, world.pace);
          return { importId };
        }

        world.slack.patch(resumed);
        world.worker.startMessages();

        return { importId };
      }),
    CancelChatImport: ({ importId }) =>
      activeImport(world, importId).pipe(
        Effect.map(() => {
          world.pace.clear();
          world.slack.patch({ status: "cancelled", activeOrganizationId: null });

          return { importId };
        }),
      ),
    DismissChatImport: ({ importId }) =>
      Effect.gen(function* () {
        const fields = yield* activeImport(world, importId);

        if (fields.status !== "completed" && fields.status !== "failed") {
          return yield* stateError("completed");
        }

        world.slack.patch({ dismissedAt: Date.now() });

        return { importId };
      }),
    UpdateChatImportRetention: ({ importId, keepExport }) =>
      activeImport(world, importId).pipe(
        Effect.map(() => {
          world.slack.patch({ keepExport });

          return { importId };
        }),
      ),
  });
