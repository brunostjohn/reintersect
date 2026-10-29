import type { StoryOpResult } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate, memberStoryGate } from "@reintersect/effect/schema";
import { paragraph, storyDoc, storyTestSchema, text } from "@reintersect/story-doc/testing";
import { Array, Effect, Either, Exit, Layer, Option, Order, Ref } from "effect";
import * as Y from "yjs";
import { PostgresTestLayer } from "#__test__/postgres";
import {
  STORY_COLLAB_COMPACT_UPDATE_BYTES,
  STORY_COLLAB_COMPACT_UPDATE_COUNT,
} from "#collab/config";
import { StoryEditSink } from "#collab/owner/editSink";
import { makeMemoryEditSink, NoopStoryEditSinkLayer } from "#collab/owner/lifecycleFixtures";
import { acquireFence, ensureStoryDoc } from "#collab/ownership/fence";
import {
  FlushBlockOrigin,
  type FlushOptions,
  type FlushView,
  StoryFencedError,
  StoryNotFoundError,
} from "#collab/types";
import { flush, loadCore } from "./persistence";
import { decodeUpdate, encodeUpdate, readFragment, writeFragment } from "./yjs";

const schema = storyTestSchema();

const REPLICA_A = "local:replica-a";

const REPLICA_B = "local:replica-b";

const TEAM = circleStoryGate("team1");

const OTHER_TEAM = circleStoryGate("team2");

const SOLO = memberStoryGate("member1");

const ACTIVE_AT = new Date("2026-10-01T00:00:00.000Z");

const LATER = new Date("2026-10-02T09:30:00.000Z");

const draft = (body: string) => storyDoc("Launch plan", paragraph("p1", text(body)));

const readNode = (doc: Y.Doc) => Either.getOrThrow(readFragment({ doc, schema }));

const edit = (doc: Y.Doc, node: Node) => {
  const before = Y.encodeStateVector(doc);

  writeFragment({ doc, node });

  return Y.encodeStateAsUpdate(doc, before);
};

const docOf = (node: Node) => {
  const doc = new Y.Doc();

  writeFragment({ doc, node });

  return doc;
};

const viewOf = (overrides: Partial<FlushView> & Pick<FlushView, "signatureHash" | "base">) => ({
  gates: [TEAM],
  epoch: 1,
  state: Y.encodeStateAsUpdate(docOf(overrides.base)),
  lensVersion: 1,
  lastActiveAt: ACTIVE_AT,
  ...overrides,
});

interface OwnedStory {
  readonly storyId: string;
  readonly token: number;
}

const emptyFlush = ({ storyId, token }: OwnedStory): FlushOptions => ({
  storyId,
  token,
  coreUpdates: [],
  memberIds: [],
  appliedWrites: [],
  views: [],
  gates: Option.none(),
  blockOrigins: [],
  citations: [],
  title: Option.none(),
  lastMemberEdit: Option.none(),
  seal: false,
});

const seedOwnedStory = Effect.gen(function* () {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
    },
  });

  yield* ensureStoryDoc({ storyId: story.id, lensVersion: 1, schemaFingerprint: "fp" });

  const { token } = yield* acquireFence({ storyId: story.id, replicaKey: REPLICA_A });

  return { storyId: story.id, token };
});

const gatesOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) => db.storyGate.findMany({ where: { storyId } })).pipe(
    Effect.map((rows) =>
      Array.sort(
        Array.map(rows, ({ gate }) => gate),
        Order.string,
      ),
    ),
  );

const seedUpdates = Effect.fn("test.seedUpdates")(function* (
  { storyId, token }: OwnedStory,
  updates: ReadonlyArray<Uint8Array>,
) {
  const db = yield* PrismaService;

  yield* db.storyDocUpdate.createMany({
    data: Array.map(updates, (update, index) => ({
      storyId,
      seq: index + 1,
      updateBase64: encodeUpdate(update),
      fenceToken: token,
    })),
  });
  yield* db.storyDoc.update({ where: { storyId }, data: { updateSeq: updates.length } });
});

const APPLIED_P1: StoryOpResult = {
  _tag: "applied",
  opIndex: 0,
  blockIds: ["p1"],
  before: [],
  after: [paragraph("p1", text("one two"))],
  inverse: [],
};

const WRITE1_MEMO = {
  writeId: "write1",
  coreSeq: 1,
  results: [{ _tag: "applied", opIndex: 0, blockIds: ["p1"] }],
};

const AGENT_ORIGIN = FlushBlockOrigin.AgentCreated({
  blockId: "p1",
  writeId: "write1",
  requestedByMemberId: null,
  at: ACTIVE_AT.getTime(),
});

const originOf = (storyId: string, blockId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyBlockOrigin.findUniqueOrThrow({ where: { storyId_blockId: { storyId, blockId } } }),
  );

const PersistenceTestLayer = Layer.merge(PostgresTestLayer, NoopStoryEditSinkLayer);

layer(PersistenceTestLayer, { timeout: "180 seconds" })("story persistence", (it) => {
  it.effect("appends one merged update per flush and bumps the sequence", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedOwnedStory;
      const core = new Y.Doc();
      const updates = [edit(core, draft("one")), edit(core, draft("one two"))];
      const result = yield* flush({
        ...emptyFlush(owned),
        coreUpdates: updates,
        memberIds: ["member1", "member1", "member2"],
        appliedWrites: [{ writeId: "write1", results: [APPLIED_P1] }],
      });
      const rows = yield* db.storyDocUpdate.findMany({ where: { storyId: owned.storyId } });
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId: owned.storyId } });
      const state = yield* db.storyState.findUniqueOrThrow({ where: { storyId: owned.storyId } });
      const loaded = yield* loadCore({ storyId: owned.storyId });

      expect(result).toEqual({ updateSeq: 1, compacted: false, copiedOrigins: [] });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        seq: 1,
        fenceToken: owned.token,
        memberIds: ["member1", "member2"],
        agentWriteIds: ["write1"],
      });
      expect(doc).toMatchObject({ updateSeq: 1, snapshotSeq: 0, sealed: false });
      expect(doc.appliedWrites).toEqual([WRITE1_MEMO]);
      expect(doc.lastFlushedAt).not.toBeNull();
      expect(state.docRevision).toBe(1);
      expect(loaded).toMatchObject({ updateSeq: 1, snapshotSeq: 0, writeMemo: [WRITE1_MEMO] });
      expect(readNode(loaded.ydoc).eq(draft("one two"))).toBe(true);
    }),
  );

  it.effect(
    "keeps the applied write memo across flushes, even one that leaves the core alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const owned = yield* seedOwnedStory;
        const core = new Y.Doc();
        const partly: ReadonlyArray<StoryOpResult> = [
          { _tag: "rejected", opIndex: 0, reason: "blockChanged" },
          { ...APPLIED_P1, opIndex: 1 },
        ];

        yield* flush({
          ...emptyFlush(owned),
          coreUpdates: [edit(core, draft("one"))],
          appliedWrites: [{ writeId: "write1", results: [APPLIED_P1] }],
        });
        yield* flush({
          ...emptyFlush(owned),
          appliedWrites: [{ writeId: "write2", results: partly }],
        });

        const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId: owned.storyId } });

        expect(doc.appliedWrites).toEqual([
          WRITE1_MEMO,
          {
            writeId: "write2",
            coreSeq: 1,
            results: [
              { _tag: "rejected", opIndex: 0, reason: "blockChanged" },
              { _tag: "applied", opIndex: 1, blockIds: ["p1"] },
            ],
          },
        ]);
        expect(yield* db.storyDocUpdate.count({ where: { storyId: owned.storyId } })).toBe(1);
      }),
  );

  it.effect("skips the update log when the core did not change", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedOwnedStory;
      const core = new Y.Doc();

      yield* flush({ ...emptyFlush(owned), coreUpdates: [edit(core, draft("one"))] });

      const result = yield* flush(emptyFlush(owned));
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId: owned.storyId } });

      expect(result).toEqual({ updateSeq: 1, compacted: false, copiedOrigins: [] });
      expect(yield* db.storyDocUpdate.count({ where: { storyId: owned.storyId } })).toBe(1);
      expect(doc.updateSeq).toBe(1);
    }),
  );

  it.effect("fences out a zombie owner and writes nothing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedOwnedStory;
      const { storyId } = owned;

      yield* acquireFence({ storyId, replicaKey: REPLICA_B });

      const exit = yield* Effect.exit(
        flush({
          ...emptyFlush(owned),
          coreUpdates: [edit(new Y.Doc(), draft("zombie"))],
          views: [viewOf({ signatureHash: "sig-a", base: draft("zombie") })],
          gates: Option.some([TEAM]),
          blockOrigins: [AGENT_ORIGIN],
          title: Option.some({ emoji: null, title: "Zombie", source: "machine" }),
          lastMemberEdit: Option.some({ memberId: "member1", at: LATER }),
          seal: true,
        }),
      );
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });
      const story = yield* db.story.findUniqueOrThrow({ where: { id: storyId } });

      expect(exit).toEqual(Exit.fail(new StoryFencedError({ storyId, fenceToken: owned.token })));
      expect(doc).toMatchObject({ updateSeq: 0, sealed: false, ownerReplicaKey: REPLICA_B });
      expect(story.title).toBe("");
      expect(yield* db.storyDocUpdate.count({ where: { storyId } })).toBe(0);
      expect(yield* db.storyView.count({ where: { storyId } })).toBe(0);
      expect(yield* db.storyGate.count({ where: { storyId } })).toBe(0);
      expect(yield* db.storyBlockOrigin.count({ where: { storyId } })).toBe(0);
      expect(yield* db.storyState.findUnique({ where: { storyId } })).toBeNull();
    }),
  );

  it.effect("upserts each view by its signature and stamps the core sequence it matches", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedOwnedStory;
      const { storyId } = owned;
      const core = new Y.Doc();

      yield* flush({
        ...emptyFlush(owned),
        coreUpdates: [edit(core, draft("one"))],
        views: [viewOf({ signatureHash: "sig-a", base: draft("one") })],
      });

      const first = yield* db.storyView.findUniqueOrThrow({
        where: { storyId_signatureHash: { storyId, signatureHash: "sig-a" } },
      });

      yield* flush({
        ...emptyFlush(owned),
        views: [
          viewOf({ signatureHash: "sig-a", base: draft("one two"), lastActiveAt: LATER }),
          viewOf({
            signatureHash: "sig-b",
            gates: [TEAM, SOLO],
            epoch: 2,
            base: draft("one"),
          }),
        ],
      });

      const views = yield* db.storyView.findMany({ where: { storyId }, orderBy: { epoch: "asc" } });
      const [sigA, sigB] = views;
      const restored = new Y.Doc();

      Y.applyUpdate(
        restored,
        Either.getOrThrow(decodeUpdate(Option.getOrThrow(Option.fromNullable(sigA.stateBase64)))),
      );

      expect(first).toMatchObject({
        gates: [TEAM],
        epoch: 1,
        coreSeq: 1,
        lensVersion: 1,
        fenceToken: owned.token,
        lastActiveAt: ACTIVE_AT,
      });
      expect(first.base).toEqual(draft("one").toJSON());
      expect(views).toHaveLength(2);
      expect(sigA.id).toBe(first.id);
      expect(sigA).toMatchObject({ coreSeq: 1, lastActiveAt: LATER });
      expect(sigA.base).toEqual(draft("one two").toJSON());
      expect(readNode(restored).eq(draft("one two"))).toBe(true);
      expect(sigB).toMatchObject({ signatureHash: "sig-b", gates: [TEAM, SOLO], epoch: 2 });
    }),
  );

  it.effect(
    "asks for a search sync after a flush that wrote updates or gates, never an empty one",
    () =>
      Effect.gen(function* () {
        const owned = yield* seedOwnedStory;
        const sink = yield* makeMemoryEditSink;
        const core = new Y.Doc();
        const recordedFlush = (options: FlushOptions) =>
          flush(options).pipe(Effect.provideService(StoryEditSink, sink.service));

        yield* recordedFlush(emptyFlush(owned));

        expect(yield* Ref.get(sink.searchSyncs)).toStrictEqual([]);

        yield* recordedFlush({ ...emptyFlush(owned), coreUpdates: [edit(core, draft("one"))] });
        yield* recordedFlush({ ...emptyFlush(owned), gates: Option.some([TEAM]) });

        expect(yield* Ref.get(sink.searchSyncs)).toStrictEqual([owned.storyId, owned.storyId]);
      }),
  );

  it.effect("syncs gate rows to the given set and leaves them alone when none is given", () =>
    Effect.gen(function* () {
      const owned = yield* seedOwnedStory;
      const { storyId } = owned;

      yield* flush({ ...emptyFlush(owned), gates: Option.some([TEAM, OTHER_TEAM]) });

      expect(yield* gatesOf(storyId)).toEqual([TEAM, OTHER_TEAM]);

      yield* flush({ ...emptyFlush(owned), gates: Option.some([OTHER_TEAM, SOLO]) });

      expect(yield* gatesOf(storyId)).toEqual([OTHER_TEAM, SOLO]);

      yield* flush(emptyFlush(owned));

      expect(yield* gatesOf(storyId)).toEqual([OTHER_TEAM, SOLO]);

      yield* flush({ ...emptyFlush(owned), gates: Option.some([]) });

      expect(yield* gatesOf(storyId)).toEqual([]);
    }),
  );

  it.effect("mirrors the title onto the story only when it changed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedOwnedStory;
      const { storyId } = owned;

      yield* flush({
        ...emptyFlush(owned),
        title: Option.some({ emoji: "🧭", title: "Launch plan", source: "person" }),
      });

      const named = yield* db.story.findUniqueOrThrow({ where: { id: storyId } });

      yield* flush({
        ...emptyFlush(owned),
        title: Option.some({ emoji: "🧭", title: "Launch plan", source: "machine" }),
      });

      const unchanged = yield* db.story.findUniqueOrThrow({ where: { id: storyId } });

      yield* flush({
        ...emptyFlush(owned),
        title: Option.some({ emoji: null, title: "Launch plan", source: "machine" }),
      });

      const renamed = yield* db.story.findUniqueOrThrow({ where: { id: storyId } });

      expect(named).toMatchObject({ emoji: "🧭", title: "Launch plan", titleSource: "person" });
      expect(unchanged.titleSource).toBe("person");
      expect(unchanged.updatedAt).toEqual(named.updatedAt);
      expect(renamed).toMatchObject({ emoji: null, title: "Launch plan", titleSource: "machine" });
    }),
  );

  it.effect("stamps the story state with the revision and the last member edit", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedOwnedStory;
      const { storyId } = owned;
      const core = new Y.Doc();

      yield* flush({
        ...emptyFlush(owned),
        coreUpdates: [edit(core, draft("one"))],
        lastMemberEdit: Option.some({ memberId: "member1", at: LATER }),
      });
      yield* flush({ ...emptyFlush(owned), coreUpdates: [edit(core, draft("one two"))] });

      expect(yield* db.storyState.findUniqueOrThrow({ where: { storyId } })).toMatchObject({
        docRevision: 2,
        lastEditedAt: LATER,
        lastEditedByMemberId: "member1",
      });
    }),
  );

  it.effect("records an agent block and keeps how it was created through later edits", () =>
    Effect.gen(function* () {
      const owned = yield* seedOwnedStory;
      const { storyId } = owned;

      yield* flush({ ...emptyFlush(owned), blockOrigins: [AGENT_ORIGIN] });

      const created = yield* originOf(storyId, "p1");

      yield* flush({
        ...emptyFlush(owned),
        blockOrigins: [
          FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: LATER.getTime() }),
          FlushBlockOrigin.Editors({
            blockId: "p1",
            memberIds: ["member1"],
            createdByMemberId: "member1",
          }),
        ],
      });

      const edited = yield* originOf(storyId, "p1");

      expect(created).toMatchObject({
        createdByKind: "agent",
        createdByAgentWriteId: "write1",
        owner: "writer",
        humanAuthored: false,
        lastHumanEditAt: null,
        lastAgentEditAt: ACTIVE_AT,
        lastAgentWriteId: "write1",
        removedAt: null,
      });
      expect(edited).toMatchObject({
        createdByKind: "agent",
        createdByMemberId: null,
        createdByAgentWriteId: "write1",
        owner: "writer",
        humanAuthored: false,
        lastHumanEditAt: LATER,
        lastHumanEditorIds: ["member1"],
        lastAgentEditAt: ACTIVE_AT,
        lastAgentWriteId: "write1",
      });
    }),
  );

  it.effect("records a requested block as the requester's edit and the agent's write", () =>
    Effect.gen(function* () {
      const owned = yield* seedOwnedStory;
      const { storyId } = owned;

      yield* flush({
        ...emptyFlush(owned),
        blockOrigins: [
          FlushBlockOrigin.AgentCreated({
            blockId: "p1",
            writeId: "ask1",
            requestedByMemberId: "member2",
            at: ACTIVE_AT.getTime(),
          }),
        ],
      });
      yield* flush({
        ...emptyFlush(owned),
        blockOrigins: [
          FlushBlockOrigin.AgentUpdated({
            blockId: "p1",
            writeId: "ask2",
            requestedByMemberId: "member1",
            at: LATER.getTime(),
          }),
        ],
      });

      expect(yield* originOf(storyId, "p1")).toMatchObject({
        createdByKind: "agent",
        createdByAgentWriteId: "ask1",
        owner: "requested",
        requestedByMemberId: "member2",
        humanAuthored: false,
        lastHumanEditAt: LATER,
        lastHumanEditorIds: ["member1", "member2"],
        lastAgentEditAt: LATER,
        lastAgentWriteId: "ask2",
      });
    }),
  );

  it.effect("records a person's block, its removal and its restore", () =>
    Effect.gen(function* () {
      const owned = yield* seedOwnedStory;
      const { storyId } = owned;

      yield* flush({
        ...emptyFlush(owned),
        blockOrigins: [FlushBlockOrigin.PersonCreated({ blockId: "p2", at: ACTIVE_AT.getTime() })],
      });
      yield* flush({
        ...emptyFlush(owned),
        blockOrigins: [FlushBlockOrigin.Removed({ blockId: "p2", at: LATER.getTime() })],
      });

      const removed = yield* originOf(storyId, "p2");

      yield* flush({
        ...emptyFlush(owned),
        blockOrigins: [FlushBlockOrigin.PersonCreated({ blockId: "p2", at: LATER.getTime() })],
      });

      expect(removed).toMatchObject({
        createdByKind: "person",
        owner: "person",
        humanAuthored: true,
        lastHumanEditAt: ACTIVE_AT,
        removedAt: LATER,
      });
      expect(yield* originOf(storyId, "p2")).toMatchObject({
        createdByKind: "person",
        humanAuthored: true,
        lastHumanEditAt: LATER,
        removedAt: null,
      });
    }),
  );

  it.effect("fills who created a block only while it is still unknown and caps its editors", () =>
    Effect.gen(function* () {
      const owned = yield* seedOwnedStory;
      const { storyId } = owned;
      const editors = Array.map(Array.range(1, 10), (index) => `member${index}`);

      yield* flush({
        ...emptyFlush(owned),
        blockOrigins: [
          FlushBlockOrigin.PersonCreated({ blockId: "p2", at: ACTIVE_AT.getTime() }),
          FlushBlockOrigin.Editors({ blockId: "p2", memberIds: [], createdByMemberId: null }),
        ],
      });
      yield* flush({
        ...emptyFlush(owned),
        blockOrigins: [
          FlushBlockOrigin.Editors({
            blockId: "p2",
            memberIds: editors.slice(0, 2),
            createdByMemberId: "member1",
          }),
          FlushBlockOrigin.Editors({
            blockId: "p2",
            memberIds: editors.slice(2),
            createdByMemberId: "member3",
          }),
        ],
      });

      const origin = yield* originOf(storyId, "p2");

      expect(origin.createdByMemberId).toBe("member1");
      expect(origin.lastHumanEditorIds).toEqual(editors.slice(2, 10));
    }),
  );

  it.effect("copies an absorbed block's origin from its source story", () =>
    Effect.gen(function* () {
      const source = yield* seedOwnedStory;
      const target = yield* seedOwnedStory;

      yield* flush({
        ...emptyFlush(source),
        blockOrigins: [
          FlushBlockOrigin.PersonCreated({ blockId: "p7", at: ACTIVE_AT.getTime() }),
          FlushBlockOrigin.Editors({
            blockId: "p7",
            memberIds: ["member1"],
            createdByMemberId: "member1",
          }),
        ],
      });

      const result = yield* flush({
        ...emptyFlush(target),
        blockOrigins: [
          FlushBlockOrigin.Copied({
            blockId: "p7",
            fromStoryId: source.storyId,
            writeId: "absorb1",
            at: LATER.getTime(),
          }),
          FlushBlockOrigin.Copied({
            blockId: "s9",
            fromStoryId: source.storyId,
            writeId: "absorb1",
            at: LATER.getTime(),
          }),
        ],
      });

      expect(yield* originOf(target.storyId, "p7")).toMatchObject({
        createdByKind: "person",
        createdByMemberId: "member1",
        owner: "person",
        humanAuthored: true,
        lastHumanEditAt: ACTIVE_AT,
        lastHumanEditorIds: ["member1"],
        removedAt: null,
      });
      expect(yield* originOf(target.storyId, "s9")).toMatchObject({
        createdByKind: "agent",
        createdByAgentWriteId: "absorb1",
        owner: "writer",
        lastAgentWriteId: "absorb1",
      });
      expect(
        Array.map(result.copiedOrigins, ({ blockId, origin }) => [blockId, origin.owner]),
      ).toEqual([
        ["p7", "person"],
        ["s9", "writer"],
      ]);
    }),
  );

  it.effect("compacts once the updates since the snapshot pass the count threshold", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedOwnedStory;
      const { storyId } = owned;
      const core = new Y.Doc();
      const seeded = Array.map(Array.range(1, STORY_COLLAB_COMPACT_UPDATE_COUNT - 1), (index) =>
        edit(core, draft(`draft ${index}`)),
      );

      yield* seedUpdates(owned, seeded);

      const atThreshold = yield* flush({
        ...emptyFlush(owned),
        coreUpdates: [edit(core, draft("at the threshold"))],
      });
      const before = yield* loadCore({ storyId });
      const past = yield* flush({
        ...emptyFlush(owned),
        coreUpdates: [edit(core, draft("past the threshold"))],
      });
      const snapshot = yield* db.storyDocSnapshot.findUniqueOrThrow({ where: { storyId } });
      const compactedDoc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });
      const after = yield* loadCore({ storyId });

      expect(atThreshold).toEqual({
        updateSeq: STORY_COLLAB_COMPACT_UPDATE_COUNT,
        compacted: false,
        copiedOrigins: [],
      });
      expect(readNode(before.ydoc).eq(draft("at the threshold"))).toBe(true);
      expect(past).toEqual({
        updateSeq: STORY_COLLAB_COMPACT_UPDATE_COUNT + 1,
        compacted: true,
        copiedOrigins: [],
      });
      expect(snapshot).toMatchObject({
        seq: STORY_COLLAB_COMPACT_UPDATE_COUNT + 1,
        fenceToken: owned.token,
      });
      expect(compactedDoc).toMatchObject({
        updateSeq: STORY_COLLAB_COMPACT_UPDATE_COUNT + 1,
        snapshotSeq: STORY_COLLAB_COMPACT_UPDATE_COUNT + 1,
      });
      expect(yield* db.storyDocUpdate.count({ where: { storyId } })).toBe(0);
      expect(after).toMatchObject({
        updateSeq: STORY_COLLAB_COMPACT_UPDATE_COUNT + 1,
        snapshotSeq: STORY_COLLAB_COMPACT_UPDATE_COUNT + 1,
      });
      expect(readNode(after.ydoc).eq(readNode(core))).toBe(true);
      expect(readNode(after.ydoc).eq(draft("past the threshold"))).toBe(true);

      const next = yield* flush({
        ...emptyFlush(owned),
        coreUpdates: [edit(core, draft("after the snapshot"))],
      });
      const reloaded = yield* loadCore({ storyId });

      expect(next).toEqual({
        updateSeq: STORY_COLLAB_COMPACT_UPDATE_COUNT + 2,
        compacted: false,
        copiedOrigins: [],
      });
      expect(yield* db.storyDocUpdate.count({ where: { storyId } })).toBe(1);
      expect(readNode(reloaded.ydoc).eq(draft("after the snapshot"))).toBe(true);
    }),
  );

  it.effect("compacts a single update whose encoding passes the byte threshold", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedOwnedStory;
      const { storyId } = owned;
      const core = new Y.Doc();
      const large = draft("x".repeat(STORY_COLLAB_COMPACT_UPDATE_BYTES));
      const result = yield* flush({ ...emptyFlush(owned), coreUpdates: [edit(core, large)] });
      const loaded = yield* loadCore({ storyId });

      expect(result).toEqual({ updateSeq: 1, compacted: true, copiedOrigins: [] });
      expect(yield* db.storyDocUpdate.count({ where: { storyId } })).toBe(0);
      expect(loaded).toMatchObject({ updateSeq: 1, snapshotSeq: 1 });
      expect(readNode(loaded.ydoc).eq(large)).toBe(true);
    }),
  );

  it.effect("seals on the final flush so the next owner takes over cleanly", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedOwnedStory;
      const { storyId } = owned;

      yield* flush({ ...emptyFlush(owned), seal: true });

      const sealed = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });
      const takeover = yield* acquireFence({ storyId, replicaKey: REPLICA_B });

      expect(sealed).toMatchObject({ sealed: true, ownerReplicaKey: null });
      expect(takeover.clean).toBe(true);
    }),
  );

  it.effect("refuses to load a story without a doc", () =>
    Effect.gen(function* () {
      const storyId = createId();
      const exit = yield* Effect.exit(loadCore({ storyId }));

      expect(exit).toEqual(Exit.fail(new StoryNotFoundError({ storyId })));
    }),
  );
});
