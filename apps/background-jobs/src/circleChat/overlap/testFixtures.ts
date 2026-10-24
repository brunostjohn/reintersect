import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { DetectLayerOptions } from "#circleChat/proactive/detectFixtures";
import type { CardAuthor } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Layer } from "effect";
import { detectTestLayer } from "#circleChat/proactive/detectFixtures";
import { hoursAgo, PROACTIVE_NOW } from "#circleChat/proactive/testFixtures";

export const OVERLAP_NOW = PROACTIVE_NOW;

export const overlapTestLayer = (options: DetectLayerOptions) =>
  Layer.merge(detectTestLayer(options), PosthogTestLayer);

export interface OverlapCircleFixture {
  readonly visibility?: "public" | "private";
  readonly external?: boolean;
  readonly connected?: boolean;
  readonly agentLevel?: CircleAgentLevel;
  readonly memberIds: ReadonlyArray<string>;
}

export const seedOverlapCircle = Effect.fn("test.overlap.circle")(function* ({
  visibility = "public",
  external = false,
  connected = false,
  agentLevel = "high",
  memberIds,
}: OverlapCircleFixture) {
  const db = yield* PrismaService;

  const slug = `overlap-${createId()}`;
  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: slug,
      slug,
      emoji: "💬",
      orgId: REINTERSECT_ORG_ID,
      visibility,
      external,
      agentLevel,
      head: { create: { createdAt: new Date(OVERLAP_NOW) } },
    },
    select: { id: true },
  });

  yield* db.teamMember.createMany({
    data: Array.map(memberIds, (memberId) => ({
      teamId: team.id,
      memberId,
      role: "member" as const,
    })),
  });
  yield* Effect.gen(function* () {
    const connection = yield* db.teamConnection.create({ data: { status: "active" } });

    yield* db.teamConnectionPeer.createMany({
      data: [
        {
          connectionId: connection.id,
          kind: "reintersect",
          role: "host",
          status: "active",
          teamId: team.id,
          displayName: slug,
        },
        {
          connectionId: connection.id,
          kind: "slack",
          role: "peer",
          status: "active",
          displayName: "Acme Slack",
        },
      ],
    });
  }).pipe(Effect.when(() => connected));

  return team.id;
});

export interface OverlapCardFixture {
  readonly teamId: string;
  readonly title: string;
  readonly createdAt: Date;
  readonly authors: ReadonlyArray<CardAuthor>;
  readonly whereStands?: string;
  readonly phase?: ConversationPhase;
  readonly lastMessageAt?: Date;
}

export const seedOverlapCard = Effect.fn("test.overlap.card")(function* ({
  teamId,
  title,
  createdAt,
  authors,
  whereStands,
  phase = "discussing",
  lastMessageAt = hoursAgo(1),
}: OverlapCardFixture) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument(title),
      content: textDocument(title),
      fromChat: true,
      createdAt,
    },
    select: { id: true },
  });

  yield* db.conversationCard.create({
    data: {
      id: post.id,
      teamId,
      titleText: title,
      whereStands: whereStands ?? null,
      phase,
      lastMessageAt,
      createdAt,
    },
  });
  yield* db.conversationMember.createMany({
    data: Array.map(authors, ({ memberId, messageCount }) => ({
      teamId,
      postId: post.id,
      memberId,
      participant: true,
      messageCount,
      lastMessageAt,
    })),
  });

  return post.id;
});

export const seedUsablePool = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceModelPoolStatus.upsert({
    where: { organizationId: REINTERSECT_ORG_ID },
    create: { organizationId: REINTERSECT_ORG_ID, claudeUsable: true },
    update: { claudeUsable: true },
  });
});

export const overlapRows = Effect.fn("test.overlap.rows")(function* (
  teamIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  return yield* db.circleTaskLog.findMany({
    where: { task: "overlap", teamId: { in: [...teamIds] } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      teamId: true,
      pass: true,
      postIds: true,
      input: true,
      output: true,
      outcome: true,
      costUsd: true,
    },
  });
});
