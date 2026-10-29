import type { StoryAgentOp } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node } from "@tiptap/pm/model";
import type { StoryCollabRecordedRequest, StoryCollabRecordedWrite } from "#stories/collab/types";
import type { StoryOp } from "#stories/write/contract";
import type { StoryBlockView, StoryPassContext } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_HISTORY_AT_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, DateTime, Effect, Layer, Option } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { StoryCollabClient } from "#stories/collab/client";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { applyWriterPass, storyWriteId } from "#stories/write/apply";
import {
  addHistory,
  block,
  EDITED_AT,
  foldHistory,
  insertChart,
  NOW,
  passContext,
  passResult,
  retitle,
  reviseBlock,
  rewriteNow,
  sentence,
  setStatus,
  titleBlock,
} from "#stories/write/testFixtures";
import {
  seedOutsidePerson,
  seedOutsideWait,
  seedWaitingCard,
} from "#stories/write/waitingTestFixtures";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

type StoryCollabMemory = Effect.Effect.Success<typeof makeStoryCollabClientMemory>;

const marker = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const SEED = storyDocJson(
  "Launch",
  marker("rn", "now"),
  paragraph("n1", text("Old now.")),
  marker("rh", "history"),
);

const nowBlock = (overrides: Partial<StoryBlockView> = {}) =>
  block("n1", { region: "now", sentences: [{ text: "Old now.", cites: [] }], ...overrides });

const HISTORY_IDS = Array.makeBy(10, (index) => `h${index + 1}`);

const entryText = (blockId: string) => `Oct 1, 2026: Entry ${blockId}.`;

const FULL_HISTORY = storyDocJson(
  "Launch",
  marker("rn", "now"),
  paragraph("n1", text("Old now.")),
  marker("rh", "history"),
  ...Array.map(HISTORY_IDS, (blockId) => paragraph(blockId, text(entryText(blockId)))),
);

const HISTORY_BLOCKS = Array.map(HISTORY_IDS, (blockId) =>
  block(blockId, { region: "history", sentences: [{ text: entryText(blockId), cites: [] }] }),
);

const seedStory = (overrides: { readonly phase?: "waiting"; readonly person?: boolean } = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        title: "Launch",
        createdByKind: "agent",
        phase: overrides.phase ?? "discussing",
        phaseSource: overrides.person === true ? "person" : "machine",
        phaseChangedAt: DateTime.toDateUtc(EDITED_AT),
        waitingOnLabel: overrides.person === true ? "the vendor" : null,
      },
      select: { id: true },
    }),
  );

interface WorldOptions {
  readonly memory: StoryCollabMemory;
  readonly storyId: string;
  readonly blocks: ReadonlyArray<StoryBlockView>;
  readonly doc?: StoryNodeJson;
}

const contextFor = ({ memory, storyId, blocks, doc = SEED }: WorldOptions) =>
  Effect.gen(function* () {
    const collab = yield* StoryCollabClient;

    yield* memory.seed({ storyId, doc });

    const read = yield* collab.read({ storyId, request: { gates: [] } });

    return passContext({ storyId, read, blocks: [titleBlock, ...blocks] });
  });

const apply = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOp>) =>
  applyWriterPass({ reason: "scheduled", result: passResult(ctx, ops) });

const isWrite = (request: StoryCollabRecordedRequest): request is StoryCollabRecordedWrite =>
  request._tag === "write";

const writes = (memory: StoryCollabMemory) => Effect.map(memory.requests, Array.filter(isWrite));

const texts = (core: Option.Option<Node>) =>
  Option.match(core, {
    onNone: () => [],
    onSome: (doc) => Array.map(doc.children, (child) => child.textContent),
  });

const withWorld = <A, E, R>(test: (memory: StoryCollabMemory) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(makeStoryCollabClientMemory, (memory) =>
    test(memory).pipe(
      Effect.provide(
        Layer.mergeAll(
          memory.layer,
          createAllDbsLayer({ seed: true }),
          NotificationsTestLayer,
          StorySchedulingTestLayer,
        ),
      ),
    ),
  );

describe("applyWriterPass", () => {
  it.effect(
    "writes the ops through collab and records one revision with an op row each",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const story = yield* seedStory();
          const ctx = yield* contextFor({ memory, storyId: story.id, blocks: [nowBlock()] });

          const applied = yield* apply(ctx, [rewriteNow(), addHistory()]);

          const [write] = yield* writes(memory);
          const revision = yield* db.storyRevision.findFirstOrThrow({
            where: { storyId: story.id },
            include: { ops: { orderBy: { opKind: "desc" } } },
          });
          const core = yield* memory.core(story.id);

          expect(applied.dropped).toStrictEqual([]);
          expect(applied.conflicted).toBe(false);
          expect(Option.getOrNull(applied.revisionId)).toBe(revision.id);
          expect(write?.request.origin).toStrictEqual({
            kind: "agent",
            writeId: storyWriteId(revision.id),
            passGate: null,
            revisionId: revision.id,
            steerId: null,
            requestedByMemberId: null,
          });
          expect(texts(core)).toStrictEqual([
            "Launch",
            "",
            "The launch moved to Friday.",
            "",
            "The launch moved to Friday.",
          ]);
          expect(
            Option.flatMap(core, (doc) =>
              Option.fromNullable(doc.lastChild?.attrs[STORY_HISTORY_AT_ATTR]),
            ),
          ).toStrictEqual(Option.some("2026-10-23"));
          expect(revision).toMatchObject({
            gateKind: "story",
            gateKey: "story",
            actorKind: "agent",
            reason: "scheduled",
            summary: "Now reflects the Friday launch.",
            model: "openai/gpt-6.1-sol",
            promptVersion: "test-prompt",
            costUsd: 0.25,
            latencyMs: 1200,
            steps: 3,
            toolCalls: 1,
            repaired: false,
            throughAt: DateTime.toDateUtc(DateTime.subtract(NOW, { seconds: 30 })),
          });
          expect(
            Array.map(revision.ops, ({ opKind, blockId, why, evidence }) => ({
              opKind,
              blockId: opKind === "RewriteNow" ? blockId : "new",
              why,
              evidence,
            })),
          ).toStrictEqual([
            {
              opKind: "RewriteNow",
              blockId: "n1",
              why: "The launch date changed.",
              evidence: [{ kind: "conversation", id: "post_e1" }],
            },
            {
              opKind: "AddHistory",
              blockId: "new",
              why: null,
              evidence: [{ kind: "conversation", id: "post_e1" }],
            },
          ]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "drops an op whose block a person changed meanwhile, holds throughAt and asks for a requeue",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const collab = yield* StoryCollabClient;

          const story = yield* seedStory();
          const ctx = yield* contextFor({ memory, storyId: story.id, blocks: [nowBlock()] });
          const current = Option.getOrThrow(
            Array.findFirst(ctx.read.blocks, ({ blockId }) => blockId === "n1"),
          );
          const typed: StoryAgentOp = {
            _tag: "replaceBlock",
            blockId: "n1",
            expectedHash: current.hash,
            block: paragraph("n1", text("A person typed this.")),
          };

          yield* collab.write({
            storyId: story.id,
            request: {
              origin: {
                kind: "agent",
                writeId: "person-stand-in",
                passGate: null,
                revisionId: null,
                steerId: null,
                requestedByMemberId: null,
              },
              ops: [typed],
              durability: "applied",
            },
          });

          const applied = yield* apply(ctx, [reviseBlock("n1"), addHistory()]);

          const revisions = yield* db.storyRevision.findMany({
            where: { storyId: story.id },
            select: { throughAt: true },
          });
          const core = yield* memory.core(story.id);

          expect(
            Array.map(applied.dropped, ({ index, reason }) => ({ index, reason })),
          ).toStrictEqual([{ index: 0, reason: "conflict" }]);
          expect(applied.conflicted).toBe(true);
          expect(revisions).toStrictEqual([{ throughAt: null }]);
          expect(texts(core)).toContain("A person typed this.");
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves a title a person changed after the read and asks for a requeue",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const collab = yield* StoryCollabClient;

          const story = yield* seedStory();
          const ctx = yield* contextFor({ memory, storyId: story.id, blocks: [] });

          yield* collab.write({
            storyId: story.id,
            request: {
              origin: {
                kind: "agent",
                writeId: "person-title-stand-in",
                passGate: null,
                revisionId: null,
                steerId: null,
                requestedByMemberId: null,
              },
              ops: [{ _tag: "setTitle", emoji: null, title: "A person's title" }],
              durability: "applied",
            },
          });

          const applied = yield* apply(ctx, [retitle()]);

          const core = yield* memory.core(story.id);

          expect(Array.map(applied.dropped, ({ reason }) => reason)).toStrictEqual(["conflict"]);
          expect(applied.conflicted).toBe(true);
          expect(Array.head(texts(core))).toStrictEqual(Option.some("A person's title"));
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "tells the block's editors once its revision commits when the writer overrode their text",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const notifications = yield* NotificationsTest;

          const story = yield* seedStory();
          const ctx = yield* contextFor({ memory, storyId: story.id, blocks: [nowBlock()] });

          const overrode = yield* apply(ctx, [
            reviseBlock("n1", { overridesHuman: true, contradictingEvidence: ["e2"] }),
          ]);
          const revisionId = Option.getOrThrow(overrode.revisionId);
          const afterOverride = Array.copy(yield* notifications.getScheduledNotifications);

          yield* apply(ctx, [addHistory()]);

          const afterPlainWrite = yield* notifications.getScheduledNotifications;

          expect(
            Array.map(afterOverride, ({ id, idempotencyKey, payload }) => ({
              id,
              idempotencyKey,
              payload,
            })),
          ).toStrictEqual([
            {
              id: "story-agent-updated-your-text",
              idempotencyKey: `${revisionId}-0`,
              payload: {
                storyId: story.id,
                revisionId,
                activityId: expect.any(String),
                blocks: [{ blockId: "n1", gate: null }],
              },
            },
          ]);
          expect(afterPlainWrite).toHaveLength(afterOverride.length);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never sends a rewrite of a block a person wrote",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const story = yield* seedStory();
          const ctx = yield* contextFor({
            memory,
            storyId: story.id,
            blocks: [nowBlock({ owner: "person" })],
          });

          const applied = yield* apply(ctx, [reviseBlock("n1"), rewriteNow()]);

          const sent = yield* writes(memory);
          const core = yield* memory.core(story.id);

          expect(
            Array.map(applied.dropped, ({ index, reason }) => ({ index, reason })),
          ).toStrictEqual([{ index: 0, reason: "owned" }]);
          expect(
            Array.flatMap(sent, ({ request }) =>
              Array.filter(request.ops, (op) => op._tag !== "insertBlocks"),
            ),
          ).toStrictEqual([]);
          expect(texts(core)).toContain("Old now.");
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a person's phase against older evidence and yields to newer evidence",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const story = yield* seedStory({ phase: "waiting", person: true });
          const ctx = passContext({ storyId: story.id });

          const held = yield* apply(ctx, [
            setStatus({
              overridesHuman: true,
              contradictingEvidence: ["e1"],
              whereStands: sentence("The team is building the Friday release.", "e1"),
            }),
          ]);
          const unchanged = yield* db.story.findUniqueOrThrow({
            where: { id: story.id },
            select: { phase: true, phaseSource: true },
          });

          const moved = yield* apply(ctx, [
            setStatus({ overridesHuman: true, contradictingEvidence: ["e2"] }),
          ]);
          const after = yield* db.story.findUniqueOrThrow({
            where: { id: story.id },
            include: { phaseChanges: true, revisions: { include: { ops: true } } },
          });
          const sent = yield* writes(memory);

          expect(Array.map(held.dropped, ({ reason }) => reason)).toStrictEqual(["phaseHeld"]);
          expect(held.phaseMove).toStrictEqual(Option.none());
          expect(unchanged).toStrictEqual({ phase: "waiting", phaseSource: "person" });
          expect(moved.phaseMove).toStrictEqual(Option.some({ from: "waiting", to: "doing" }));
          expect(after).toMatchObject({
            phase: "doing",
            phaseRank: 3,
            phaseSource: "machine",
            phaseChangedAt: DateTime.toDateUtc(NOW),
            waitingOnMemberIds: [],
            waitingOnLabel: null,
            whereStands: "The team is building the Friday release.",
            whereStandsSources: [{ kind: "conversation", id: "post_e2" }],
          });
          expect(
            Array.map(
              after.phaseChanges,
              ({ phase, fromPhase, source, memberId, why, evidence }) => ({
                phase,
                fromPhase,
                source,
                memberId,
                why,
                evidence,
              }),
            ),
          ).toStrictEqual([
            {
              phase: "doing",
              fromPhase: "waiting",
              source: "machine",
              memberId: null,
              why: "The conversation moved to doing.",
              evidence: [{ kind: "conversation", id: "post_e2" }],
            },
          ]);
          expect(
            Array.map(after.revisions, ({ ops }) => Array.map(ops, ({ blockId }) => blockId)),
          ).toStrictEqual([["status"]]);
          expect(sent).toStrictEqual([]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "waits on the outside people of the audience's open card waits, guesses marked",
    () =>
      withWorld(() =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const story = yield* seedStory();
          const postId = yield* seedWaitingCard({ storyId: story.id, gate: null });
          const dana = yield* seedOutsidePerson({ name: "Dana Scully" });

          yield* seedOutsideWait({ postId, personId: dana, minute: 1, probable: true });

          const applied = yield* apply(
            passContext({ storyId: story.id, sourcePhases: ["waiting"] }),
            [
              setStatus({
                phase: "waiting",
                waitingOn: ["member_b"],
                whereStands: sentence("The team waits on the vendor's signature.", "e1"),
              }),
            ],
          );
          const after = yield* db.story.findUniqueOrThrow({
            where: { id: story.id },
            include: { revisions: { include: { ops: true } } },
          });

          expect(applied.phaseMove).toStrictEqual(
            Option.some({ from: "discussing", to: "waiting" }),
          );
          expect(after).toMatchObject({
            phase: "waiting",
            waitingOnMemberIds: ["member_b"],
            waitingOnPersonIds: [dana],
            waitingOnProbablePersonIds: [dana],
          });
          expect(
            Array.flatMap(after.revisions, ({ ops }) =>
              Array.map(ops, ({ afterJson }) => afterJson),
            ),
          ).toMatchObject([
            { phase: "waiting", waitingOnPersonIds: [dana], waitingOnProbablePersonIds: [dana] },
          ]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "charts a metric from activity the pass may count and nothing gated beyond it",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const story = yield* seedStory();
          const ctx = yield* contextFor({ memory, storyId: story.id, blocks: [] });

          yield* db.storyActivityDay.createMany({
            data: [
              { storyId: story.id, day: new Date("2026-10-13T00:00:00.000Z"), count: 3 },
              { storyId: story.id, day: new Date("2026-10-20T00:00:00.000Z"), count: 5 },
              {
                storyId: story.id,
                day: new Date("2026-10-20T00:00:00.000Z"),
                count: 7,
                gateKind: "circle",
                gateKey: circleStoryGate("stories-chart-private"),
              },
            ],
          });

          const applied = yield* apply(ctx, [insertChart("title")]);

          const core = yield* memory.core(story.id);
          const chart = Option.flatMap(core, (doc) =>
            Array.findFirst(doc.children, (child) => child.type.name === STORY_NODE.chart),
          );

          expect(applied.dropped).toStrictEqual([]);
          expect(Option.map(chart, (node) => node.attrs.chart.series)).toStrictEqual(
            Option.some([
              {
                name: "Activity",
                points: [
                  { label: "Oct 12", value: 3 },
                  { label: "Oct 19", value: 5 },
                ],
              },
            ]),
          );
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "adds a History entry that needs a fold's room only after the fold landed, in a second write",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const story = yield* seedStory();
          const ctx = yield* contextFor({
            memory,
            storyId: story.id,
            blocks: HISTORY_BLOCKS,
            doc: FULL_HISTORY,
          });

          const applied = yield* apply(ctx, [foldHistory(["h1", "h2"]), addHistory()]);

          const sent = yield* writes(memory);
          const revisionId = Option.getOrThrow(applied.revisionId);
          const core = yield* memory.core(story.id);

          expect(applied.dropped).toStrictEqual([]);
          expect(Array.map(sent, ({ request }) => request.origin.writeId)).toStrictEqual([
            storyWriteId(revisionId),
            `${storyWriteId(revisionId)}:cleanup`,
            `${storyWriteId(revisionId)}:then`,
          ]);
          expect(texts(core)).toContain("The launch moved to Friday.");
          expect(texts(core)).not.toContain(entryText("h2"));
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "drops the History entry a fold had to make room for when the fold loses to a person",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const collab = yield* StoryCollabClient;

          const story = yield* seedStory();
          const ctx = yield* contextFor({
            memory,
            storyId: story.id,
            blocks: HISTORY_BLOCKS,
            doc: FULL_HISTORY,
          });
          const current = Option.getOrThrow(
            Array.findFirst(ctx.read.blocks, ({ blockId }) => blockId === "h1"),
          );

          yield* collab.write({
            storyId: story.id,
            request: {
              origin: {
                kind: "agent",
                writeId: "person-history-stand-in",
                passGate: null,
                revisionId: null,
                steerId: null,
                requestedByMemberId: null,
              },
              ops: [
                {
                  _tag: "replaceBlock",
                  blockId: "h1",
                  expectedHash: current.hash,
                  block: paragraph("h1", text("Oct 1, 2026: A person kept this entry.")),
                },
              ],
              durability: "applied",
            },
          });

          const applied = yield* apply(ctx, [foldHistory(["h1", "h2"]), addHistory()]);

          const core = yield* memory.core(story.id);

          expect(
            Array.map(applied.dropped, ({ index, reason }) => ({ index, reason })),
          ).toStrictEqual([
            { index: 1, reason: "budgetAfterDrops" },
            { index: 0, reason: "conflict" },
          ]);
          expect(applied.conflicted).toBe(true);
          expect(texts(core)).not.toContain("The launch moved to Friday.");
          expect(Array.filter(texts(core), (line) => line.startsWith("Oct 1, 2026:"))).toHaveLength(
            10,
          );
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips a History entry the document already holds when the same evidence is gathered again",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const story = yield* seedStory();
          const ctx = yield* contextFor({
            memory,
            storyId: story.id,
            blocks: [
              block("hx", {
                region: "history",
                sentences: [{ text: "Oct 23, 2026: The launch moved to Friday.", cites: ["e1"] }],
              }),
            ],
          });

          const applied = yield* apply(ctx, [addHistory()]);

          expect(
            Array.map(applied.dropped, ({ index, reason }) => ({ index, reason })),
          ).toStrictEqual([{ index: 0, reason: "duplicate" }]);
          expect(applied.revisionId).toStrictEqual(Option.none());
          expect(yield* writes(memory)).toStrictEqual([]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );
});
