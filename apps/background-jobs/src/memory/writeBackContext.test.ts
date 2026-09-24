import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect } from "effect";
import { writeBackContext } from "#memory/writeBackContext";

const EXTERNAL_REF = "linear:issue:REI-42";

const testLayer = createAllDbsLayer({ seed: true });

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedPostOptions {
  readonly aiGeneratedTitle?: string;
  readonly postId: string;
  readonly teamId?: string;
  readonly title: string;
}

const seedPost = Effect.fn("test.seedPost")(function* ({
  aiGeneratedTitle,
  postId,
  teamId = ALL_HANDS_TEAM_ID,
  title,
}: SeedPostOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      aiGeneratedTitle,
      title: doc(title),
      content: doc("We keep arguing about digest windows."),
    },
  });
});

const seedResource = Effect.fn("test.seedResource")(function* (postId: string) {
  const db = yield* PrismaService;

  yield* db.connectorResource.upsert({
    where: {
      organizationId_externalRef: {
        organizationId: REINTERSECT_ORG_ID,
        externalRef: EXTERNAL_REF,
      },
    },
    create: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      externalRef: EXTERNAL_REF,
      url: "https://linear.app/reintersect/issue/REI-42",
      title: "REI-42",
      description: "",
      details: { _tag: "linear", identifier: "REI-42" },
    },
    update: {},
  });

  yield* db.postResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId,
      provider: "Linear",
      externalRef: EXTERNAL_REF,
      boundBy: "post",
    },
  });
});

interface SeedMemoryOptions {
  readonly memoryId: string;
  readonly sources: ReadonlyArray<{ readonly decisionId?: string; readonly postId?: string }>;
}

const seedMemory = Effect.fn("test.seedMemory")(function* ({
  memoryId,
  sources,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id: memoryId,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "knowledge",
      text: "The circle digests new conversations every four hours.",
      contentHash: memoryId,
    },
  });
  yield* Effect.forEach(
    sources,
    (source, index) =>
      db.agentMemoryProvenance.create({
        data: {
          memoryId,
          sourceKind: source.decisionId ? "decision" : "post",
          sourceKey: `${memoryId}-${index}`,
          observedAt: new Date("2026-09-17T09:00:00.000Z"),
          ...source,
        },
      }),
    { discard: true },
  );
});

const seedDecision = Effect.fn("test.seedDecision")(function* (postId: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: `${postId}-run`, postId, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: `${postId}-decision`,
      postId,
      sourceRunId: `${postId}-run`,
      titleText: "Digest windows are four hours",
      summaryText: "Circles over ten digest new conversations on four hour windows.",
      document: doc("Circles over ten digest new conversations on four hour windows."),
      resolvedById: FABIA_MEMBER_ID,
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { currentDecisionId: `${postId}-decision` },
  });
});

const contextItems = (memoryIds: ReadonlyArray<string>) =>
  writeBackContext({
    externalRef: EXTERNAL_REF,
    linkedTeamIds: [ALL_HANDS_TEAM_ID],
    memoryIds,
    organizationId: REINTERSECT_ORG_ID,
  });

describe("writeBackContext", () => {
  it.effect(
    "prefers the explicitly bound posts over provenance",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ aiGeneratedTitle: "Bound thread", postId: "wb-bound", title: "Bound" });
        yield* seedPost({ postId: "wb-provenance", title: "Digest window length" });
        yield* seedResource("wb-bound");
        yield* seedMemory({ memoryId: "wb-memory-bound", sources: [{ postId: "wb-provenance" }] });

        const items = yield* contextItems(["wb-memory-bound"]);

        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
          kind: "thread",
          postId: "wb-bound",
          title: "Bound thread",
          owner: "Bruno St John",
        });
        expect(items[0]?.url).toContain("/circles/all-hands/conversation/wb-bound");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a bound post whose circle is not linked",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          aiGeneratedTitle: "Private thread",
          postId: "wb-bound-unlinked",
          teamId: BRUNO_TEAM_ID,
          title: "Private",
        });
        yield* seedResource("wb-bound-unlinked");

        const items = yield* contextItems([]);

        expect(items).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the provenance arm inside the linked circles",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ postId: "wb-linked", title: "Digest window length" });
        yield* seedPost({
          aiGeneratedTitle: "Unlinked thread",
          postId: "wb-unlinked",
          teamId: BRUNO_TEAM_ID,
          title: "Unlinked",
        });
        yield* seedMemory({
          memoryId: "wb-memory-scope",
          sources: [{ postId: "wb-linked" }, { postId: "wb-unlinked" }],
        });

        const items = yield* contextItems(["wb-memory-scope"]);

        expect(items.map(({ postId }) => postId)).toEqual(["wb-linked"]);
        expect(items[0]?.title).toBe("Digest window length");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "returns nothing without a binding or usable provenance",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          aiGeneratedTitle: "Lonely thread",
          postId: "wb-lonely",
          title: "Lonely",
        });
        yield* seedMemory({ memoryId: "wb-memory-empty", sources: [] });

        const withoutMemories = yield* contextItems([]);
        const withoutSources = yield* contextItems(["wb-memory-empty"]);

        expect(withoutMemories).toEqual([]);
        expect(withoutSources).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "labels a decided post as a decision with its resolver and lists it first",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ postId: "wb-decided", title: "Digest window length" });
        yield* seedPost({ aiGeneratedTitle: "Alpha thread", postId: "wb-open", title: "Alpha" });
        yield* seedDecision("wb-decided");
        yield* seedResource("wb-decided");
        yield* seedResource("wb-open");

        const items = yield* contextItems([]);

        expect(items).toHaveLength(2);
        expect(items[0]).toMatchObject({
          kind: "decision",
          postId: "wb-decided",
          title: "Digest windows are four hours",
          owner: "Fabia Becaus",
        });
        expect(items[1]).toMatchObject({
          kind: "thread",
          postId: "wb-open",
          owner: "Bruno St John",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
