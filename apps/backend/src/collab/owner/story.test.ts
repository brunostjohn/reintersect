import type { ProjectOptions } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { OwnedStoryContext } from "#collab/owner/types";
import { expect, layer } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { blockHash, STORY_FRAGMENT } from "@reintersect/story-doc";
import { bulletList, listItem, paragraph, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import {
  Array,
  Duration,
  Effect,
  Either,
  Fiber,
  Layer,
  Option,
  Queue,
  Ref,
  Stream,
  TestClock,
  TestServices,
} from "effect";
import { vi } from "vitest";
import * as Y from "yjs";
import { PostgresTestLayer } from "#__test__/postgres";
import { provenance } from "#collab/owner/citationFixtures";
import {
  NoopStoryEditSinkLayer,
  ownStory,
  passContext,
  seedCore,
  seedStory,
  TEST_REPLICA_KEY,
  TestStorySchemaLayer,
  testReplicaLayer,
  withRoomHost,
  writeRequest,
} from "#collab/owner/lifecycleFixtures";
import { passLoop, runOwnerPass } from "#collab/owner/passLoop";
import { loadCore } from "#collab/owner/persistence";
import { attachRoom } from "#collab/owner/rooms";
import { STORY_VIEW_FAILURE_LIMIT } from "#collab/owner/state";
import { STORY_INIT_WRITE_PREFIX } from "#collab/owner/writes";
import { readFragment } from "#collab/owner/yjs";
import { storyOwnerEvents } from "#collab/ownership/events";
import { StoryLease } from "#collab/ownership/lease";
import { StoryPresence } from "#collab/ownership/presence";
import { signatureHash } from "#collab/room";
import {
  CLIENT_ORIGIN,
  CORE,
  docOf,
  editDoc,
  insertAfter,
  P1,
  P3,
  PUBLIC,
  roomOf,
  SECTION,
  SECTION_ANCHOR,
  schema,
  storyOf,
  TEAM,
} from "./testFixtures";

vi.mock("@reintersect/story-doc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@reintersect/story-doc")>();
  const effect = await import("effect");

  return {
    ...actual,
    project: (core: Node, options: ProjectOptions) =>
      options.signature.gates.size === 0 && core.textContent.includes("LEAK-CANARY")
        ? effect.Either.left(new actual.LeakViolation({ reason: "foreignGate" }))
        : actual.project(core, options),
  };
});

const TestLayer = Layer.mergeAll(StoryLease.Default, StoryPresence.Default).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      PostgresTestLayer,
      RedisTestLayer,
      NoopStoryEditSinkLayer,
      TestStorySchemaLayer,
      testReplicaLayer(TEST_REPLICA_KEY),
    ),
  ),
);

const PUBLIC_ROW = { sigHash: PUBLIC.sigHash, gates: [], epoch: 1, persisted: Option.none() };

const UNGATED_CORE = docOf(P1, P3);

const revisedP1 = (suffix: string) => paragraph("p1", text(`Public plan, ${suffix}`));

const textOf = (doc: Node, blockId: string) =>
  Option.match(
    Array.findFirst(doc.children, (child) => child.attrs.blockId === blockId),
    { onNone: () => "", onSome: (child) => child.textContent },
  );

const coreOf = (context: OwnedStoryContext) =>
  Effect.map(Ref.get(context.ledger), ({ story }) => story.core);

const settle = (millis: number) =>
  TestClock.adjust(Duration.millis(millis)).pipe(Effect.zipRight(Effect.yieldNow()));

const attachedPublic = Effect.gen(function* () {
  const context = yield* passContext(storyOf(CORE), [PUBLIC_ROW]);
  const doc = new Y.Doc();

  yield* attachRoom(context, { room: roomOf(PUBLIC), doc, pinned: true });
  yield* Queue.takeAll(context.wake);

  return { context, doc };
});

const insertParagraph = (after: string, blockId: string, body: string) =>
  insertAfter({ after, block: paragraph(blockId, text(body)), gate: null });

const blockIdsOf = (doc: Node) =>
  Array.filterMap(doc.children, (child) => Option.fromNullable(child.attrs.blockId));

const persistedCore = (storyId: string) =>
  Effect.flatMap(loadCore({ storyId }), ({ ydoc }) =>
    Effect.sync(() => Either.getOrThrow(readFragment({ doc: ydoc, schema }))),
  );

layer(TestLayer, { timeout: "180 seconds" })("owned story", (it) => {
  it.scoped("waits out the 30 ms debounce before folding a client edit", () =>
    withRoomHost(() =>
      Effect.gen(function* () {
        const { context, doc } = yield* attachedPublic;

        yield* Effect.fork(passLoop(context));
        yield* settle(0);
        yield* Effect.sync(() => editDoc(doc, docOf(revisedP1("revised"), SECTION_ANCHOR, P3)));
        yield* settle(29);

        expect(textOf(yield* coreOf(context), "p1")).toBe("Public plan");

        yield* settle(1);

        expect(textOf(yield* coreOf(context), "p1")).toBe("Public plan, revised");
      }),
    ),
  );

  it.scoped("caps the debounce at 50 ms while edits keep arriving", () =>
    withRoomHost(() =>
      Effect.gen(function* () {
        const { context, doc } = yield* attachedPublic;
        const edit = (suffix: string) =>
          Effect.sync(() => editDoc(doc, docOf(revisedP1(suffix), SECTION_ANCHOR, P3)));

        yield* Effect.fork(passLoop(context));
        yield* settle(0);
        yield* edit("first");
        yield* settle(20);
        yield* edit("second");
        yield* settle(20);
        yield* edit("third");
        yield* settle(9);

        expect(textOf(yield* coreOf(context), "p1")).toBe("Public plan");

        yield* settle(1);

        expect(textOf(yield* coreOf(context), "p1")).toBe("Public plan, third");
      }),
    ),
  );

  it.scoped("folds a client edit that lands right before a pass instead of overwriting it", () =>
    withRoomHost(() =>
      Effect.gen(function* () {
        const { context, doc } = yield* attachedPublic;
        const write = writeRequest({
          writeId: "w-agent",
          op: insertParagraph("p3", "p4", "Agent note"),
          durability: "applied",
        });

        yield* Effect.sync(() => editDoc(doc, docOf(revisedP1("revised"), SECTION_ANCHOR, P3)));
        yield* Ref.update(context.ledger, (ledger) => ({
          ...ledger,
          story: {
            ...ledger.story,
            writes: [
              {
                request: write,
                passGateCovers: () => true,
                absorbSource: () => Option.none(),
              },
            ],
          },
        }));
        yield* runOwnerPass(context);

        const core = yield* coreOf(context);
        const view = Either.getOrThrow(readFragment({ doc, schema }));

        expect(textOf(core, "p1")).toBe("Public plan, revised");
        expect(textOf(core, "p4")).toBe("Agent note");
        expect(textOf(view, "p1")).toBe("Public plan, revised");
        expect(textOf(view, "p4")).toBe("Agent note");
      }),
    ),
  );

  it.scoped(
    "keeps passing while a view stays dirty, then holds its edits after three failures",
    () =>
      withRoomHost(() =>
        Effect.gen(function* () {
          const { context, doc } = yield* attachedPublic;

          yield* Effect.fork(passLoop(context));
          yield* settle(0);
          yield* Effect.sync(() =>
            doc.transact(
              () =>
                doc
                  .getXmlFragment(STORY_FRAGMENT)
                  .insert(1, [new Y.XmlElement("pollFromTheFuture")]),
              CLIENT_ORIGIN,
            ),
          );
          yield* settle(30);

          const afterFirst = yield* Ref.get(context.ledger);

          expect(
            Option.map(Array.head(Array.fromIterable(afterFirst.story.views)), ([, first]) => ({
              dirty: first.dirty,
              failures: first.failures,
            })),
          ).toEqual(Option.some({ dirty: true, failures: 1 }));

          yield* settle(30);
          yield* settle(30);

          const held = yield* Ref.get(context.ledger);

          expect(
            Option.map(Array.head(Array.fromIterable(held.story.views)), ([, each]) => ({
              dirty: each.dirty,
              failures: each.failures,
              held: Option.isSome(each.heldBase),
            })),
          ).toEqual(Option.some({ dirty: false, failures: STORY_VIEW_FAILURE_LIMIT, held: true }));
          expect(doc.getXmlFragment(STORY_FRAGMENT).get(1)).toMatchObject({
            nodeName: "pollFromTheFuture",
          });

          yield* settle(30);

          const quiet = yield* Ref.get(context.ledger);

          expect(
            Option.map(
              Array.head(Array.fromIterable(quiet.story.views)),
              ([, each]) => each.failures,
            ),
          ).toEqual(Option.some(STORY_VIEW_FAILURE_LIMIT));
        }),
      ),
  );

  it.scoped("resolves an applied write after its pass and a persisted one after its flush", () =>
    TestServices.provideLive(
      withRoomHost(() =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const seeded = yield* seedStory({ title: "Launch", emoji: null });

          yield* seedCore({ storyId: seeded.storyId, core: UNGATED_CORE });

          const owned = yield* ownStory(seeded);
          const applied = yield* owned.submitWrite(
            writeRequest({
              writeId: "w-applied",
              op: insertParagraph("p1", "p2", "Applied note"),
              durability: "applied",
            }),
          );
          const persisted = yield* owned.submitWrite(
            writeRequest({
              writeId: "w-persisted",
              op: insertParagraph("p3", "p4", "Persisted note"),
              durability: "persisted",
            }),
          );
          const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId: seeded.storyId } });
          const core = yield* persistedCore(seeded.storyId);

          expect(Array.map(applied.results, ({ _tag }) => _tag)).toEqual(["applied"]);
          expect(applied.coreSeq).toBe(1);
          expect(Array.map(persisted.results, ({ _tag }) => _tag)).toEqual(["applied"]);
          expect(persisted.coreSeq).toBeGreaterThan(1);
          expect(doc.updateSeq).toBe(persisted.coreSeq);
          expect(blockIdsOf(core)).toEqual(["p1", "p2", "p3", "p4"]);
        }),
      ),
    ),
  );

  it.scoped("answers a repeated write id with the original result and applies it once", () =>
    TestServices.provideLive(
      withRoomHost(() =>
        Effect.gen(function* () {
          const seeded = yield* seedStory({ title: "Launch", emoji: null });

          yield* seedCore({ storyId: seeded.storyId, core: UNGATED_CORE });

          const owned = yield* ownStory(seeded);
          const first = yield* owned.submitWrite(
            writeRequest({
              writeId: "w-once",
              op: insertParagraph("p1", "p2", "Once"),
              durability: "applied",
            }),
          );
          const repeated = yield* owned.submitWrite(
            writeRequest({
              writeId: "w-once",
              op: insertParagraph("p3", "p9", "Never"),
              durability: "applied",
            }),
          );
          const read = yield* owned.read({ gates: null });

          expect(repeated).toEqual(first);
          expect(Array.map(read.blocks, ({ blockId }) => blockId)).toEqual(["p1", "p2", "p3"]);
        }),
      ),
    ),
  );

  it.scoped("runs a rejected write id again on retry", () =>
    TestServices.provideLive(
      withRoomHost(() =>
        Effect.gen(function* () {
          const seeded = yield* seedStory({ title: "Launch", emoji: null });

          yield* seedCore({ storyId: seeded.storyId, core: UNGATED_CORE });

          const owned = yield* ownStory(seeded);
          const replaceP1 = (expectedHash: string) =>
            writeRequest({
              writeId: "w-retried",
              op: {
                _tag: "replaceBlock",
                blockId: "p1",
                expectedHash,
                block: revisedP1("retried"),
              },
              durability: "persisted",
            });

          const refused = yield* owned.submitWrite(replaceP1("stale-hash"));
          const current = yield* owned.read({ gates: null });
          const p1 = Option.getOrThrow(
            Array.findFirst(current.blocks, ({ blockId }) => blockId === "p1"),
          );
          const retried = yield* owned.submitWrite(replaceP1(p1.hash));
          const read = yield* owned.read({ gates: null });

          expect(refused.results).toEqual([
            { _tag: "rejected", opIndex: 0, reason: "blockChanged" },
          ]);
          expect(Array.map(retried.results, ({ _tag }) => _tag)).toEqual(["applied"]);
          expect(textOf(schema.nodeFromJSON(read.doc), "p1")).toBe("Public plan, retried");
        }),
      ),
    ),
  );

  it.scoped("stores a gate only a citation uses so its members' signatures can include it", () =>
    TestServices.provideLive(
      withRoomHost(() =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const seeded = yield* seedStory({ title: "Launch", emoji: null });

          yield* seedCore({ storyId: seeded.storyId, core: UNGATED_CORE });

          const owned = yield* ownStory(seeded);
          const cited = paragraph(
            "p4",
            text(
              "Budget moved",
              provenance({ kind: "chat_message", ref: "m1", quote: null, gate: TEAM }),
            ),
          );

          yield* owned.submitWrite(
            writeRequest({
              writeId: "w-cited",
              op: insertAfter({ after: "p1", block: cited, gate: null }),
              durability: "persisted",
            }),
          );

          const gates = yield* db.storyGate.findMany({ where: { storyId: seeded.storyId } });
          const member = yield* owned.read({ gates: [TEAM] });
          const outsider = yield* owned.read({ gates: [] });

          expect(Array.map(gates, ({ gate }) => gate)).toEqual([TEAM]);
          expect(JSON.stringify(member.doc)).toContain("Budget moved");
          expect(JSON.stringify(outsider.doc)).not.toContain("Budget moved");
        }),
      ),
    ),
  );

  it.scoped("reads blocks in pre-order with section gates, regions and core hashes", () =>
    TestServices.provideLive(
      withRoomHost(() =>
        Effect.gen(function* () {
          const seeded = yield* seedStory({ title: "Launch", emoji: null });
          const list = bulletList("l1", listItem("li1", paragraph("p5", text("Nested"))));
          const core = docOf(P1, SECTION, list);

          yield* seedCore({ storyId: seeded.storyId, core });

          const owned = yield* ownStory(seeded);
          const unprojected = yield* owned.read({ gates: null });
          const projected = yield* owned.read({ gates: [] });
          const coreBlock = (blockId: string) =>
            Option.getOrThrow(
              Array.findFirst(
                Array.flatMap(core.children, (child) => [child, ...child.children]),
                (node) => node.attrs.blockId === blockId,
              ),
            );

          expect(
            Array.map(unprojected.blocks, ({ blockId, gate, region }) => ({
              blockId,
              gate,
              region,
            })),
          ).toEqual([
            { blockId: "p1", gate: null, region: "body" },
            { blockId: "s1", gate: TEAM, region: "body" },
            { blockId: "p2", gate: TEAM, region: "body" },
            { blockId: "l1", gate: null, region: "body" },
            { blockId: "li1", gate: null, region: "body" },
            { blockId: "p5", gate: null, region: "body" },
          ]);
          expect(Option.map(Array.head(unprojected.blocks), ({ hash }) => hash)).toEqual(
            Option.some(blockHash(coreBlock("p1"))),
          );
          expect(schema.nodeFromJSON(unprojected.doc).eq(core)).toBe(true);
          expect(Array.map(projected.blocks, ({ blockId }) => blockId)).toEqual([
            "p1",
            "l1",
            "li1",
            "p5",
          ]);
          expect(
            Array.map(projected.doc.content ?? [], ({ type }) => type).includes(
              STORY_NODE.hiddenBlock,
            ),
          ).toBe(true);
          expect(JSON.stringify(projected.doc)).not.toContain("Budget is tight");
        }),
      ),
    ),
  );

  it.scoped("seeds an empty core with initStory from the story row", () =>
    TestServices.provideLive(
      withRoomHost(() =>
        Effect.gen(function* () {
          const seeded = yield* seedStory({ title: "Launch plan", emoji: "🚀" });
          const owned = yield* ownStory(seeded);

          const seeding = yield* owned.submitWrite(
            writeRequest({
              writeId: `${STORY_INIT_WRITE_PREFIX}${seeded.storyId}`,
              op: {
                _tag: "initStory",
                emoji: null,
                title: "Ignored",
                regions: { now: [], history: [] },
              },
              durability: "applied",
            }),
          );
          const read = yield* owned.read({ gates: null });
          const title = Option.fromNullable(read.doc.content?.[0]);

          expect(Array.map(seeding.results, ({ _tag }) => _tag)).toEqual(["applied"]);
          expect(Option.map(title, ({ type, attrs }) => ({ type, emoji: attrs?.emoji }))).toEqual(
            Option.some({ type: STORY_NODE.title, emoji: "🚀" }),
          );
          expect(JSON.stringify(read.doc)).toContain("Launch plan");
          expect(Array.dedupe(Array.map(read.blocks, ({ region }) => region))).toEqual(
            expect.arrayContaining(["now", "history"]),
          );
        }),
      ),
    ),
  );

  it.scoped("serves the seeded title on the very first read after owning an empty story", () =>
    withRoomHost(() =>
      Effect.gen(function* () {
        const seeded = yield* seedStory({ title: "Decisions feature", emoji: "💬" });
        const owned = yield* ownStory(seeded);

        const read = yield* owned.read({ gates: null });

        expect(JSON.stringify(read.doc)).toContain("Decisions feature");
        expect(Array.dedupe(Array.map(read.blocks, ({ region }) => region))).toEqual(
          expect.arrayContaining(["now", "history"]),
        );
      }),
    ),
  );

  it.scoped("quarantines a view whose projection would leak and moves it to a new epoch", () =>
    TestServices.provideLive(
      withRoomHost((host) =>
        Effect.gen(function* () {
          const seeded = yield* seedStory({ title: "Launch", emoji: null });

          yield* seedCore({ storyId: seeded.storyId, core: UNGATED_CORE });

          const owned = yield* ownStory(seeded);
          const signature = { gates: [], sigHash: signatureHash({ salt: seeded.salt, gates: [] }) };
          const view = yield* owned.ensureView({ signature });

          yield* owned.loadView({ room: view.room });

          const events = yield* storyOwnerEvents;
          const stale = yield* Effect.fork(Stream.runHead(events));

          yield* owned.submitWrite(
            writeRequest({
              writeId: "w-leak",
              op: insertParagraph("p1", "p2", "LEAK-CANARY"),
              durability: "applied",
            }),
          );

          expect(yield* Fiber.join(stale)).toEqual(
            Option.some({ _tag: "RoomsStale", storyId: seeded.storyId, rooms: [view.room] }),
          );

          const moved = yield* owned.ensureView({ signature });
          const room = Option.getOrThrow(yield* host.docOf(view.room));
          const served = Either.getOrThrow(readFragment({ doc: room, schema }));

          expect(yield* Ref.get(host.closed)).toContain(view.room);
          expect(moved.epoch).toBeGreaterThan(view.epoch);
          expect(served.textContent).not.toContain("LEAK-CANARY");
        }),
      ).pipe(Effect.timeout(Duration.seconds(20))),
    ),
  );

  it.scoped("refuses a stale room and reports the owner's rooms as current", () =>
    TestServices.provideLive(
      withRoomHost(() =>
        Effect.gen(function* () {
          const seeded = yield* seedStory({ title: "Launch", emoji: null });

          yield* seedCore({ storyId: seeded.storyId, core: UNGATED_CORE });

          const owned = yield* ownStory(seeded);
          const signature = { gates: [], sigHash: signatureHash({ salt: seeded.salt, gates: [] }) };
          const view = yield* owned.ensureView({ signature });
          const again = yield* owned.ensureView({ signature });
          const stale = yield* owned
            .loadView({ room: view.room.replace(/@\d+$/, "@99") })
            .pipe(Effect.flip);
          const loaded = yield* owned.loadView({ room: view.room });
          const replica = new Y.Doc();

          yield* Effect.sync(() => Y.applyUpdate(replica, loaded.state));

          expect(again).toEqual(view);
          expect(stale._tag).toBe("StoryViewStaleError");
          expect(Either.getOrThrow(readFragment({ doc: replica, schema })).eq(UNGATED_CORE)).toBe(
            true,
          );
        }),
      ),
    ),
  );
});
