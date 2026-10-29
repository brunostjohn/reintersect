import type { StoryGate } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import { Buffer } from "node:buffer";
import { expect, layer } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { STORY_FRAGMENT } from "@reintersect/story-doc";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, Either, Layer, Option } from "effect";
import * as Y from "yjs";
import { PostgresTestLayer } from "#__test__/postgres";
import { acquireFence } from "#collab/ownership/fence";
import { encodeStoryRoom, signatureHash } from "#collab/room";
import { flushOwnedStory } from "./flushLoop";
import {
  NoopStoryEditSinkLayer,
  passContext,
  seedCore,
  seedStory,
  TestStorySchemaLayer,
} from "./lifecycleFixtures";
import { ownerStory } from "./state";
import { takeOver } from "./takeover";
import { docOf, P1, P3, schema } from "./testFixtures";
import { registerView } from "./views";
import { appendWal, readWal } from "./wal";
import { decodeUpdate, readFragment, writeFragment } from "./yjs";

const TestLayer = Layer.mergeAll(
  PostgresTestLayer,
  RedisTestLayer,
  TestStorySchemaLayer,
  NoopStoryEditSinkLayer,
);

const OWNER = "local:flush-owner";

const SUCCESSOR = "local:flush-successor";

const CLIENT = { source: "connection" };

const CORE = docOf(P1, P3);

const TYPED_P1 = docOf(paragraph("p1", text("Public plan, typed")), P3);

const TYPED_BOTH = docOf(
  paragraph("p1", text("Public plan, typed")),
  paragraph("p3", text("Ship Monday")),
);

const textOf = (doc: Node, blockId: string) =>
  Option.match(
    Array.findFirst(doc.children, (child) => child.attrs[STORY_BLOCK_ID_ATTR] === blockId),
    { onNone: () => "", onSome: (child) => child.textContent },
  );

const edgeClientOf = (viewDoc: Y.Doc) => {
  const client = new Y.Doc();

  Y.applyUpdate(client, Y.encodeStateAsUpdate(viewDoc));

  return client;
};

const edgeEdit = (viewDoc: Y.Doc, node: Node) => {
  const client = edgeClientOf(viewDoc);
  const before = Y.encodeStateVector(client);

  writeFragment({ doc: client, node });

  const update = Y.encodeStateAsUpdate(client, before);

  client.destroy();

  return update;
};

const edgeDeletion = (viewDoc: Y.Doc) => {
  const client = edgeClientOf(viewDoc);
  const before = Y.encodeStateVector(client);
  const p1 = Array.findFirst(
    client.getXmlFragment(STORY_FRAGMENT).toArray(),
    (child): child is Y.XmlElement =>
      child instanceof Y.XmlElement && child.getAttribute(STORY_BLOCK_ID_ATTR) === "p1",
  );
  const [body] = Option.getOrThrow(p1).toArray();

  if (body instanceof Y.XmlText) body.delete(6, 5);

  const update = Y.encodeStateAsUpdate(client, before);

  client.destroy();

  return update;
};

const walIds = (room: string) =>
  Effect.map(readWal({ room }), (entries) => Array.map(entries, ({ id }) => id));

const ownedWithView = Effect.gen(function* () {
  const { storyId, salt } = yield* seedStory({ title: "Launch", emoji: null });

  yield* seedCore({ storyId, core: CORE });

  const { token } = yield* acquireFence({ storyId, replicaKey: OWNER });
  const coreDoc = new Y.Doc();

  writeFragment({ doc: coreDoc, node: CORE });

  const sigHash = signatureHash({ salt, gates: [] });
  const room = encodeStoryRoom({ storyId, sigHash, epoch: 1 });
  const viewDoc = new Y.Doc({ gc: true });
  const registration = registerView({
    story: ownerStory({ storyId, schema, salt, coreDoc, core: CORE, coreSeq: 1 }),
    room,
    epoch: 1,
    signature: { gates: new Set<StoryGate>(), sigHash },
    ydoc: viewDoc,
    persisted: Option.none(),
  });

  if (registration._tag !== "Registered") return yield* Effect.dieMessage("view not registered");

  const context = yield* passContext(registration.story, [
    { sigHash, gates: [], epoch: 1, persisted: Option.none() },
  ]);

  return { storyId, salt, sigHash, room, viewDoc, context: { ...context, token } };
});

layer(TestLayer, { timeout: "180 seconds" })("story flush write-ahead log trimming", (it) => {
  it.scoped("keeps an edit the owner hasn't received and trims it once a flush holds it", () =>
    Effect.gen(function* () {
      const { room, viewDoc, context } = yield* ownedWithView;
      const typed = edgeEdit(viewDoc, TYPED_P1);

      Y.applyUpdate(viewDoc, typed, CLIENT);

      const unrelayed = edgeEdit(viewDoc, TYPED_BOTH);

      yield* appendWal({ room, update: typed });

      const unrelayedId = yield* appendWal({ room, update: unrelayed });

      yield* flushOwnedStory(context, { seal: false });

      expect(yield* walIds(room)).toEqual([unrelayedId]);

      Y.applyUpdate(viewDoc, unrelayed, CLIENT);

      yield* flushOwnedStory(context, { seal: false });

      expect(yield* walIds(room)).toEqual([]);
    }),
  );

  it.scoped("keeps every entry while the flush leaves the view unchanged", () =>
    Effect.gen(function* () {
      const { room, viewDoc, context } = yield* ownedWithView;

      yield* flushOwnedStory(context, { seal: false });

      const pending = yield* appendWal({ room, update: edgeEdit(viewDoc, TYPED_P1) });

      yield* flushOwnedStory(context, { seal: true });

      expect(yield* walIds(room)).toEqual([pending]);
    }),
  );

  it.scoped("persists and trims a view whose only change is a deletion", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { storyId, sigHash, room, viewDoc, context } = yield* ownedWithView;

      yield* flushOwnedStory(context, { seal: false });

      const vector = Y.encodeStateVector(viewDoc);
      const deletion = edgeDeletion(viewDoc);

      Y.applyUpdate(viewDoc, deletion, CLIENT);

      expect(Buffer.compare(Y.encodeStateVector(viewDoc), vector)).toBe(0);

      yield* appendWal({ room, update: deletion });
      yield* flushOwnedStory(context, { seal: false });

      const row = yield* db.storyView.findUniqueOrThrow({
        where: { storyId_signatureHash: { storyId, signatureHash: sigHash } },
      });
      const persisted = new Y.Doc();

      Y.applyUpdate(persisted, Either.getOrThrow(decodeUpdate(row.stateBase64 ?? "")));

      expect(textOf(Either.getOrThrow(readFragment({ doc: persisted, schema })), "p1")).toBe(
        "Public",
      );
      expect(yield* walIds(room)).toEqual([]);
    }),
  );

  it.scoped("replays an edit the flush kept in the log when the owner dies", () =>
    Effect.gen(function* () {
      const { storyId, salt, room, viewDoc, context } = yield* ownedWithView;
      const typed = edgeEdit(viewDoc, TYPED_P1);

      Y.applyUpdate(viewDoc, typed, CLIENT);

      const unrelayed = edgeEdit(viewDoc, TYPED_BOTH);

      yield* appendWal({ room, update: typed });
      yield* appendWal({ room, update: unrelayed });
      yield* flushOwnedStory(context, { seal: false });

      const fence = yield* acquireFence({ storyId, replicaKey: SUCCESSOR });
      const taken = yield* takeOver({
        storyId,
        token: fence.token,
        clean: fence.clean,
        salt,
        views: fence.views,
      });

      expect(fence.clean).toBe(false);
      expect(textOf(taken.story.core, "p1")).toBe("Public plan, typed");
      expect(textOf(taken.story.core, "p3")).toBe("Ship Monday");
    }),
  );
});
