import type { JSONContent } from "@tiptap/core";
import type { JudgeCandidate } from "#memory/postLinkJudge";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { vi } from "vitest";
import { bindRelatedResources, RELATED_RESOURCE_LIMIT } from "#memory/connectorRelated";
import { AiGenerationTestLayer } from "#testFixtures/aiGeneration";

const SOURCE_POST_ID = "connector-related-source-post";

const ISSUE_REF = "linear:issue:REI-512";

const OTHER_REF = "linear:issue:REI-513";

const judge = vi.hoisted(() => ({ confidence: new Map<string, number>() }));

vi.mock("#memory/postLinkJudge", async (importOriginal) => {
  const original = await importOriginal<typeof import("#memory/postLinkJudge")>();
  const { Array: EffectArray, Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    judgePostLinks: ({
      candidates,
      limit,
    }: {
      candidates: ReadonlyArray<JudgeCandidate>;
      limit?: number;
    }) =>
      EffectRuntime.succeedSome(
        original.selectJudgedLinks({
          candidates,
          limit,
          verdicts: EffectArray.map(candidates, ({ postId }) => ({
            id: postId,
            related: true,
            confidence: judge.confidence.get(postId) ?? 0.9,
            explanation: "Names the digest window this conversation asks about",
          })),
        }),
      ),
  };
});

const paragraph = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const sourcePost = {
  id: SOURCE_POST_ID,
  authorId: BRUNO_MEMBER_ID,
  teamId: ALL_HANDS_TEAM_ID,
  content: paragraph("Where did we land on the digest window?"),
  title: paragraph("The digest window"),
  comments: [],
  team: { orgId: REINTERSECT_ORG_ID },
};

interface SeedRecordOptions {
  readonly externalRef: string;
  readonly synced?: boolean;
}

const seedRecord = Effect.fn("test.seedRecord")(function* ({
  externalRef,
  synced = true,
}: SeedRecordOptions) {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      externalRef,
      url: `https://linear.app/reintersect/issue/${externalRef}`,
      title: synced ? "Move the digest window to Friday" : `Linear issue ${externalRef}`,
      description: "The digest window moves to Friday so the recap lands before the weekend.",
      details: { _tag: "linear", identifier: externalRef },
      syncedAt: synced ? new Date() : null,
    },
  });
});

const seedSourcePost = Effect.fn("test.seedSourcePost")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: SOURCE_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: sourcePost.title,
      content: sourcePost.content,
    },
  });
});

interface SeedSharedMemoryOptions {
  readonly externalRef: string;
  readonly teamId?: string;
}

const seedSharedMemory = Effect.fn("test.seedSharedMemory")(function* ({
  externalRef,
  teamId,
}: SeedSharedMemoryOptions) {
  const db = yield* PrismaService;

  const scope =
    teamId === undefined
      ? {
          scopeKind: "circle" as const,
          scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
          teamId: ALL_HANDS_TEAM_ID,
        }
      : { scopeKind: "circle" as const, scopeKey: `circle:${teamId}`, teamId };

  const memory = yield* db.agentMemory.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      ...scope,
      kind: "knowledge",
      text: "The digest window moves to Friday.",
      contentHash: `shared-${externalRef}`,
      provenance: {
        create: [
          {
            sourceKind: "post",
            sourceKey: SOURCE_POST_ID,
            postId: SOURCE_POST_ID,
            observedAt: new Date(),
          },
          { sourceKind: "connector", sourceKey: externalRef, externalRef, observedAt: new Date() },
        ],
      },
    },
    select: { id: true },
  });

  return memory;
});

const relatedRows = Effect.fn("test.relatedRows")(function* () {
  const db = yield* PrismaService;

  return yield* db.postResource.findMany({
    where: { postId: SOURCE_POST_ID },
    select: { externalRef: true, boundBy: true, reason: true, score: true, dismissedAt: true },
    orderBy: { externalRef: "asc" },
  });
});

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), AiGenerationTestLayer);

const seedMemberMemory = Effect.fn("test.seedMemberMemory")(function* (externalRef: string) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "member",
      scopeKey: `member:${BRUNO_MEMBER_ID}`,
      memberId: BRUNO_MEMBER_ID,
      kind: "knowledge",
      text: "The digest window moves to Friday.",
      contentHash: `member-${externalRef}`,
      provenance: {
        create: [
          {
            sourceKind: "post",
            sourceKey: SOURCE_POST_ID,
            postId: SOURCE_POST_ID,
            observedAt: new Date(),
          },
          { sourceKind: "connector", sourceKey: externalRef, externalRef, observedAt: new Date() },
        ],
      },
    },
  });
});

describe("bindRelatedResources", () => {
  it.effect(
    "stores a judged row for a reference a shared memory reaches and skips an unread record",
    () =>
      Effect.gen(function* () {
        yield* seedSourcePost();
        yield* seedRecord({ externalRef: ISSUE_REF });
        yield* seedRecord({ externalRef: OTHER_REF, synced: false });
        yield* seedSharedMemory({ externalRef: ISSUE_REF });
        yield* seedSharedMemory({ externalRef: OTHER_REF });

        yield* bindRelatedResources(sourcePost);

        expect(yield* relatedRows()).toStrictEqual([
          {
            externalRef: ISSUE_REF,
            boundBy: "related",
            reason: "Names the digest window this conversation asks about",
            score: expect.any(Number),
            dismissedAt: null,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );

  it.effect(
    "replaces its own rows on a second pass without touching a dismissal or another binding",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedSourcePost();
        yield* seedRecord({ externalRef: ISSUE_REF });
        yield* seedRecord({ externalRef: OTHER_REF });
        yield* seedSharedMemory({ externalRef: ISSUE_REF });
        yield* seedSharedMemory({ externalRef: OTHER_REF });
        yield* db.postResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: SOURCE_POST_ID,
            provider: "Linear",
            externalRef: OTHER_REF,
            boundBy: "related",
            dismissedAt: new Date(),
          },
        });

        yield* bindRelatedResources(sourcePost);
        yield* bindRelatedResources(sourcePost);

        expect(yield* relatedRows()).toMatchObject([
          { externalRef: ISSUE_REF, boundBy: "related", dismissedAt: null },
          { externalRef: OTHER_REF, boundBy: "related", dismissedAt: expect.any(Date) },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );
  it.effect(
    "never turns a memory another circle owns into a row on this conversation",
    () =>
      Effect.gen(function* () {
        yield* seedSourcePost();
        yield* seedRecord({ externalRef: ISSUE_REF });
        yield* seedSharedMemory({ externalRef: ISSUE_REF, teamId: FRENS_TEAM_ID });

        yield* bindRelatedResources(sourcePost);

        expect(yield* relatedRows()).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );
  it.effect(
    "never turns a memory only one member can read into a row",
    () =>
      Effect.gen(function* () {
        yield* seedSourcePost();
        yield* seedRecord({ externalRef: ISSUE_REF });
        yield* seedMemberMemory(ISSUE_REF);

        yield* bindRelatedResources(sourcePost);

        expect(yield* relatedRows()).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );

  it.effect(
    "keeps three rows at most and drops anything the judge is unsure of",
    () =>
      Effect.gen(function* () {
        const refs = Array.map(Array.range(1, 6), (index) => `linear:issue:REI-6${index}`);
        const unsure = Array.take(refs, 2);

        judge.confidence.clear();

        for (const ref of unsure) judge.confidence.set(ref, 0.79);

        yield* seedSourcePost();
        yield* Effect.forEach(
          refs,
          (externalRef) =>
            seedRecord({ externalRef }).pipe(Effect.andThen(seedSharedMemory({ externalRef }))),
          { discard: true },
        );

        yield* bindRelatedResources(sourcePost);

        const stored = yield* relatedRows();

        expect(stored).toHaveLength(RELATED_RESOURCE_LIMIT);
        expect(stored.map(({ externalRef }) => externalRef)).toEqual(
          expect.not.arrayContaining(unsure),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 180_000 },
  );
});
