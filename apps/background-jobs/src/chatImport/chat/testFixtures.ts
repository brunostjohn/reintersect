import type { ChatCircleStep } from "#chatImport/chat/run";
import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { ensureMemberActor, PrismaClientService, PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import {
  MeilisearchTestLayer,
  PosthogTestLayer,
  RedisTestLayer,
  S3TestLayer,
} from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { runChatCircleStep } from "#chatImport/chat/run";
import { ChatImportSchedulingTest } from "#chatImport/scheduling";
import { CardTaskModel } from "#circleChat/cards/model";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { CircleChatPeriodicSchedulingTest } from "#circleChat/periodicScheduling";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTestLayer } from "#testFixtures/notifications";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

export const CHAT_IMPORT_ID = "chat-import-into-chat";

export const CHAT_WORKSPACE_ID = "T_ACME";

export const CHAT_CHANNEL = "C_ENG";

export const MEMBER_PERSON = "chat-person-member";

export const GUEST_PERSON = "chat-person-guest";

export const BOT_PERSON = "chat-person-bot";

const SilentCardModel = Layer.succeed(
  CardTaskModel,
  new CardTaskModel({
    generate: <A, I extends Record<string, unknown>>(_request: CardModelRequest<A, I>) =>
      Effect.succeed<CardModelResponse<A>>({ value: Option.none(), costUsd: Option.none() }),
  }),
);

export const ChatImportServicesTest = Layer.mergeAll(
  RedisTestLayer,
  MeilisearchTestLayer,
  S3TestLayer,
  AiObservabilityDisabled,
  SilentCardModel,
  TypeSafeUnconfiguredTestLayer,
  CircleChatPeriodicSchedulingTest,
  BackgroundJobsTestLayer,
);

export const ChatImportTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  PosthogTestLayer,
  ChatImportServicesTest,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  Layer.succeed(DormantCardSearch, new DormantCardSearch({ search: () => Effect.succeed([]) })),
  ChatImportSchedulingTest,
  NotificationsTestLayer,
);

export interface ArchiveSeed {
  readonly id: string;
  readonly ts: string;
  readonly text: string;
  readonly kind?: "message" | "threadParent" | "threadReply" | "broadcast";
  readonly authorId?: string;
  readonly sourceThreadId?: string;
  readonly replyTo?: string;
  readonly channel?: string;
  readonly provider?: "slack" | "discord";
  readonly reactions?: ReadonlyArray<{
    readonly name: string;
    readonly unicode: string | null;
    readonly count: number;
    readonly sourceUserIds: ReadonlyArray<string>;
  }>;
  readonly editedAt?: Date;
  readonly outsideWindow?: boolean;
  readonly importId?: string;
  readonly teamId: string;
}

export const archiveSeed = ({
  id,
  ts,
  text,
  kind = "message",
  authorId = GUEST_PERSON,
  sourceThreadId,
  replyTo,
  channel = CHAT_CHANNEL,
  provider = "slack",
  reactions = [],
  editedAt,
  outsideWindow = false,
  importId = CHAT_IMPORT_ID,
  teamId,
}: ArchiveSeed) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId,
  teamId,
  sourceChannelId: channel,
  provider,
  sourceChannelName: "eng",
  sourceMessageId: ts,
  sourceThreadId: sourceThreadId ?? (kind === "threadParent" ? ts : null),
  replyToSourceMessageId: replyTo ?? null,
  kind,
  authorId,
  content: textDocument(text),
  plainText: text,
  reactions: [...reactions],
  editedAt: editedAt ?? null,
  outsideWindow,
  createdAt: new Date(Number(ts) * 1000),
});

export interface ChannelSeed {
  readonly sourceChannelId: string;
  readonly name: string;
  readonly decision?: "keep" | "merge" | "fold";
  readonly kind?: "text" | "announcement" | "forum";
  readonly proposedKind?: "chat" | "posts";
}

export interface SeedChatImportOptions {
  readonly teamId: string;
  readonly importId?: string;
  readonly provider?: "slack" | "discord";
  readonly historyMode?: "archive" | "chat";
  readonly windowStartAt?: Date;
  readonly channels?: ReadonlyArray<ChannelSeed>;
}

export const seedChatImport = Effect.fn("test.seedChatImport")(function* ({
  teamId,
  importId = CHAT_IMPORT_ID,
  provider = "slack",
  historyMode = "chat",
  windowStartAt,
  channels = [{ sourceChannelId: CHAT_CHANNEL, name: "eng" }],
}: SeedChatImportOptions) {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  const suffix = importId === CHAT_IMPORT_ID ? "" : `-${importId}`;

  yield* db.chatImport.create({
    data: {
      id: importId,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider,
      source: "export",
      sourceWorkspaceId: CHAT_WORKSPACE_ID,
      historyMode,
      messagesStatus: "completed",
      windowStartAt: windowStartAt ?? null,
    },
  });
  yield* db.user.upsert({
    where: { id: "chat-user-lin" },
    create: {
      id: "chat-user-lin",
      email: "lin.chat@example.test",
      emailVerified: true,
      name: "Lin Park",
    },
    update: {},
  });

  const member = yield* db.member.upsert({
    where: { id: "chat-member-lin" },
    create: {
      id: "chat-member-lin",
      organizationId: REINTERSECT_ORG_ID,
      userId: "chat-user-lin",
      role: "member",
    },
    update: {},
  });

  yield* Effect.promise(() => ensureMemberActor(client, member));
  yield* db.chatImportPerson.createMany({
    data: [
      {
        id: `${MEMBER_PERSON}${suffix}`,
        importId,
        sourceUserId: "U_LIN",
        displayName: "lin",
        matchedUserId: "chat-user-lin",
        matchedMemberId: "chat-member-lin",
        inviteDecision: "existing",
      },
      { id: `${GUEST_PERSON}${suffix}`, importId, sourceUserId: "U_KAI", displayName: "Kai" },
      {
        id: `${BOT_PERSON}${suffix}`,
        importId,
        sourceUserId: "B_CI",
        displayName: "CI",
        isBot: true,
      },
    ],
  });

  const group = yield* db.chatImportGroup.create({
    data: {
      importId,
      name: "Engineering",
      emoji: "🛠️",
      position: 0,
      confirmed: true,
      teamId,
      kind: "chat",
    },
    select: { id: true },
  });

  yield* db.chatImportChannel.createMany({
    data: channels.map(({ sourceChannelId, name, decision, kind, proposedKind }) => ({
      importId,
      sourceChannelId,
      name,
      decision: decision ?? "keep",
      kind: kind ?? "text",
      proposedKind: proposedKind ?? "chat",
      groupId: group.id,
    })),
  });

  return yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });
});

export interface RunCircleOptions {
  readonly importId?: string;
  readonly teamId: string;
}

const MAX_STEPS = 20;

interface CircleRun {
  readonly step: ChatCircleStep;
  readonly runs: number;
}

export const runCircleToEnd = Effect.fn("test.runCircleToEnd")(function* ({
  importId = CHAT_IMPORT_ID,
  teamId,
}: RunCircleOptions) {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });
  const start: CircleRun = {
    step: { _tag: "Continue", phase: "messages", after: Option.none(), threadAfter: Option.none() },
    runs: 0,
  };

  return yield* Effect.iterate(start, {
    while: ({ step, runs }) => step._tag === "Continue" && runs < MAX_STEPS,
    body: ({ step, runs }) =>
      step._tag === "Continue"
        ? runChatCircleStep({
            chatImport,
            teamId,
            phase: step.phase,
            after: step.after,
            threadAfter: step.threadAfter,
          }).pipe(Effect.map((next): CircleRun => ({ step: next, runs: runs + 1 })))
        : Effect.succeed<CircleRun>({ step, runs }),
  }).pipe(Effect.map(({ step }) => step._tag));
});
