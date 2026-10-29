import type { Node } from "@tiptap/pm/model";
import type { StoryEditorsMessage } from "#collab/ownership/events";
import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { paragraph, text } from "@reintersect/story-doc/testing";
import {
  Array,
  Chunk,
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Order,
  Stream,
  TestServices,
} from "effect";
import * as Y from "yjs";
import { docOf, P1, P3 } from "#collab/owner/testFixtures";
import { readWal } from "#collab/owner/wal";
import { writeFragment } from "#collab/owner/yjs";
import { storyEditorMessages } from "#collab/ownership/events";
import { StoryIngress } from "./ingress";

const CORE = docOf(P1, P3);

const TYPED_P1 = docOf(paragraph("p1", text("Public plan, typed")), P3);

const TYPED_BOTH = docOf(
  paragraph("p1", text("Public plan, typed")),
  paragraph("p3", text("Ship Monday")),
);

const connectionOf = (context: object) => ({ source: "connection", connection: { context } });

const ALICE = connectionOf({ memberId: "alice" });

const BOB = connectionOf({ memberId: "bob" });

const QUIET = Duration.seconds(1);

const roomOf = (storyId: string) => `story/${storyId}/v/sigA@1`;

const seededDoc = () => {
  const doc = new Y.Doc({ gc: true });

  writeFragment({ doc, node: CORE });

  return doc;
};

const edit = (doc: Y.Doc, node: Node, origin: unknown) => {
  const client = new Y.Doc();

  Y.applyUpdate(client, Y.encodeStateAsUpdate(doc));

  const before = Y.encodeStateVector(client);

  writeFragment({ doc: client, node });
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(client, before), origin);
  client.destroy();
};

const ingressFor = Layer.build(StoryIngress.Default).pipe(Effect.map(Context.get(StoryIngress)));

const editorsOf = (storyId: string) =>
  Effect.map(storyEditorMessages, (messages) =>
    Stream.filter(messages, (message) => message.storyId === storyId),
  );

const take = (messages: Stream.Stream<StoryEditorsMessage, unknown>, count: number) =>
  messages.pipe(
    Stream.take(count),
    Stream.runCollect,
    Effect.map(Chunk.toReadonlyArray),
    Effect.timeoutOption(Duration.seconds(5)),
    Effect.map(Option.getOrElse(() => Array.empty<StoryEditorsMessage>())),
  );

const blocksOf = (message: StoryEditorsMessage) => Array.sort(message.blockIds, Order.string);

layer(RedisTestLayer, { timeout: "120 seconds" })("story ingress", (it) => {
  it.scoped("appends a client edit to the room's log and names its editor once", () =>
    Effect.gen(function* () {
      const storyId = createId();
      const room = roomOf(storyId);
      const ingress = yield* ingressFor;
      const messages = yield* editorsOf(storyId);
      const doc = seededDoc();
      const updates: Array<Uint8Array> = [];

      doc.on("update", (update: Uint8Array) => updates.push(update));

      yield* ingress.observe({ storyId, room, document: doc });
      yield* Effect.sync(() => {
        edit(doc, TYPED_P1, ALICE);
        edit(doc, TYPED_BOTH, ALICE);
      });

      const received = yield* take(messages, 1);
      const entries = yield* readWal({ room });

      expect(
        Array.map(received, ({ storyId: id, room: at, memberId }) => ({ id, at, memberId })),
      ).toEqual([{ id: storyId, at: room, memberId: "alice" }]);
      expect(Array.map(received, blocksOf)).toEqual([["p1", "p3"]]);
      expect(Array.map(entries, ({ update }) => update)).toEqual(updates);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("names each member who edited in the same window separately", () =>
    Effect.gen(function* () {
      const storyId = createId();
      const room = roomOf(storyId);
      const ingress = yield* ingressFor;
      const messages = yield* editorsOf(storyId);
      const doc = seededDoc();

      yield* ingress.observe({ storyId, room, document: doc });
      yield* Effect.sync(() => {
        edit(doc, TYPED_P1, ALICE);
        edit(doc, TYPED_BOTH, BOB);
      });

      const received = yield* take(messages, 2);

      expect(
        Array.sort(
          Array.map(received, (message) => `${message.memberId}:${blocksOf(message).join(",")}`),
          Order.string,
        ),
      ).toEqual(["alice:p1", "bob:p3"]);
      expect(yield* readWal({ room })).toHaveLength(2);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("ignores lens, relayed, direct-connection and memberless edits", () =>
    Effect.gen(function* () {
      const storyId = createId();
      const room = roomOf(storyId);
      const ingress = yield* ingressFor;
      const messages = yield* editorsOf(storyId);
      const doc = seededDoc();

      yield* ingress.observe({ storyId, room, document: doc });
      yield* Effect.sync(() => {
        writeFragment({ doc, node: TYPED_P1 });
        edit(doc, TYPED_BOTH, { source: "redis" });
        edit(doc, CORE, { source: "local", context: {} });
        edit(doc, TYPED_P1, connectionOf({}));
      });

      const received = yield* messages.pipe(
        Stream.take(1),
        Stream.runCollect,
        Effect.timeoutOption(QUIET),
      );

      expect(received).toEqual(Option.none());
      expect(yield* readWal({ room })).toEqual([]);
    }).pipe(TestServices.provideLive),
  );
});
