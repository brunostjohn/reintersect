import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  type Prisma,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { decisionSourceKey, type StorySourceKind } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";

export const ASSIGN_TEST_TIMEOUT = { timeout: 60_000 };

export const ASSIGN_AT = new Date("2026-10-01T09:00:00.000Z");

export const ASSIGN_LATER = new Date("2026-10-05T09:00:00.000Z");

const ZEROS = Array.makeBy(STORY_EMBEDDING_DIMENSIONS, () => 0);

export const basisVector = (index: number) => Array.replace(ZEROS, index, 1);

export const tiltedVector = (cosine: number) =>
  Array.replace(Array.replace(ZEROS, 0, cosine), 1, Math.sqrt(1 - cosine * cosine));

export interface UnitRowOptions {
  readonly sourceKey: string;
  readonly sourceId: string;
  readonly kind?: StorySourceKind;
  readonly roomKey?: string;
  readonly eligible?: boolean;
  readonly embedding?: ReadonlyArray<number>;
  readonly embeddingModel?: string;
}

export const seedUnits = (rows: ReadonlyArray<UnitRowOptions>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyUnit.createMany({
      data: Array.map(rows, (row) => ({
        organizationId: REINTERSECT_ORG_ID,
        kind: row.kind ?? "conversation",
        sourceKey: row.sourceKey,
        sourceId: row.sourceId,
        gateKey: "story",
        roomKey: row.roomKey ?? STORY_UNIT_WORKSPACE_ROOM,
        eligible: row.eligible ?? true,
        textHash: `hash-${row.sourceKey}`,
        embedding: [...(row.embedding ?? [])],
        embeddingModel: row.embeddingModel ?? STORY_EMBEDDING_DEFAULT_MODEL,
        startedAt: ASSIGN_AT,
        lastActivityAt: ASSIGN_AT,
        participantIds: [],
        entityKeys: [],
        resourceKeys: [],
      })),
    }),
  );

export const seedStory = (id: string, data: Partial<Prisma.StoryUncheckedCreateInput> = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        createdByKind: "agent",
        title: id,
        ...data,
      },
    }),
  );

export interface SourceRowOptions {
  readonly storyId: string;
  readonly sourceKey: string;
  readonly state: "active" | "removed" | "gone";
  readonly postId?: string;
  readonly updatedAt?: Date;
  readonly assignedBy?: "machine" | "person";
}

export const sourceRow = ({
  storyId,
  sourceKey,
  state,
  postId,
  updatedAt,
  assignedBy = "person",
}: SourceRowOptions) => ({
  storyId,
  organizationId: REINTERSECT_ORG_ID,
  kind: "conversation" as const,
  sourceKey,
  postId: postId ?? null,
  assignedBy,
  assignedRule: assignedBy === "person" ? ("person" as const) : ("cluster" as const),
  score: assignedBy === "person" ? null : 0.8,
  state,
  occurredAt: ASSIGN_AT,
  lastActivityAt: ASSIGN_AT,
  updatedAt: updatedAt ?? ASSIGN_AT,
});

export interface PublishDecisionOptions {
  readonly postId: string;
  readonly title: string;
  readonly createdAt: Date;
}

export const publishDecision = Effect.fn("test.assign.publishDecision")(function* ({
  postId,
  title,
  createdAt,
}: PublishDecisionOptions) {
  const db = yield* PrismaService;

  const decisionRunId = createId();
  const decisionId = createId();

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: {
      id: decisionRunId,
      postId,
      requestedByMemberId: BRUNO_MEMBER_ID,
      status: "publishing",
      resultDecisionId: decisionId,
      privateData: { create: { pipelineVersion: "test" } },
    },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId,
      sourceRunId: decisionRunId,
      titleText: title,
      document: textDocument(`${title}.`),
      summaryText: `${title}.`,
      createdAt,
      updatedAt: createdAt,
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { currentDecisionId: decisionId, latestDecisionRunId: decisionRunId },
  });

  return decisionId;
});

export interface DecisionRowOptions {
  readonly storyId: string;
  readonly decisionId: string;
  readonly state: "active" | "removed" | "gone";
  readonly assignedRule?: "derived" | "person";
}

export const decisionRow = ({
  storyId,
  decisionId,
  state,
  assignedRule = "derived",
}: DecisionRowOptions) => ({
  storyId,
  organizationId: REINTERSECT_ORG_ID,
  kind: "decision" as const,
  sourceKey: decisionSourceKey(decisionId),
  decisionId,
  assignedBy: assignedRule === "derived" ? ("machine" as const) : ("person" as const),
  assignedRule,
  state,
  occurredAt: ASSIGN_AT,
  lastActivityAt: ASSIGN_AT,
});
