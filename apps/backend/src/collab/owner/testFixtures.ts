import type { StoryGate } from "@reintersect/effect/schema";
import type { PendingWrite, Signature, StoryAgentOp } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import {
  gated,
  paragraph,
  privateSection,
  storyDoc,
  storyTestSchema,
  text,
} from "@reintersect/story-doc/testing";
import {
  STORY_ANCHOR_ID_ATTR,
  STORY_BLOCK_ID_ATTR,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, HashMap, Option } from "effect";
import * as Y from "yjs";
import { LOAD_ORIGIN } from "#collab/host/origins";
import { anchorIdFor } from "#collab/owner/anchorIds";
import { type OwnerStory, ownerStory } from "#collab/owner/state";
import { markViewDirty, registerView } from "#collab/owner/views";
import { readFragment, writeFragment } from "#collab/owner/yjs";
import { signatureHash } from "#collab/room";

interface ClientEditOptions {
  readonly story: OwnerStory;
  readonly signature: Signature;
  readonly node: Node;
}

interface InsertAfterOptions {
  readonly after: string;
  readonly block: StoryNodeJson;
  readonly gate: StoryGate | null;
}

export const schema = storyTestSchema();

const SALT = "owner-pass-salt";

export const TEAM = circleStoryGate("team1");

export const PAIR = pairStoryGate("alice", "bob");

export const CLIENT_ORIGIN = { source: "connection" };

export const REDIS_ORIGIN = { source: "redis" };

export const SECRET = "Budget is tight";

const signatureOf = (...gates: ReadonlyArray<StoryGate>) => ({
  gates: new Set(gates),
  sigHash: signatureHash({ salt: SALT, gates }),
});

export const PUBLIC = signatureOf();

export const TEAM_VIEW = signatureOf(TEAM);

export const anchorOf = (signature: Signature, regionKey: string) =>
  anchorIdFor({ salt: SALT, sigHash: signature.sigHash })(regionKey);

const hiddenBlock = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenBlock,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

export const hiddenInline = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenInline,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

export const P1 = paragraph("p1", text("Public plan"));

export const SECTION = privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text(SECRET)));

export const P3 = paragraph("p3", text("Ship Friday"));

export const docOf = (...blocks: ReadonlyArray<StoryNodeJson>) => storyDoc("Launch", ...blocks);

export const CORE = docOf(P1, SECTION, P3);

export const SECTION_ANCHOR = hiddenBlock(anchorOf(PUBLIC, "b:s1"));

export const SHIP_P3 = paragraph("p3", text("Ship "), gated("Friday", TEAM));

export const SHIP_CORE = docOf(P1, SECTION, SHIP_P3);

export const SHIP_P3_VIEW = paragraph(
  "p3",
  text("Ship "),
  hiddenInline(anchorOf(PUBLIC, "i:p3:0")),
);

export const movedAboveSection = (p1: StoryNodeJson) => docOf(SHIP_P3_VIEW, p1, SECTION_ANCHOR);

export const storyOf = (core: Node) => {
  const coreDoc = new Y.Doc();

  writeFragment({ doc: coreDoc, node: core });

  return ownerStory({ storyId: "story1", schema, salt: SALT, coreDoc, core, coreSeq: 1 });
};

export const roomOf = (signature: Signature) => `story/story1/v/${signature.sigHash}@1`;

export const registered = (story: OwnerStory, signature: Signature) => {
  const result = registerView({
    story,
    room: roomOf(signature),
    epoch: 1,
    signature,
    ydoc: new Y.Doc(),
    persisted: Option.none(),
  });

  if (result._tag !== "Registered") throw new Error(`Expected a registered view: ${result._tag}`);

  return result.story;
};

export const viewOf = (story: OwnerStory, signature: Signature) =>
  Option.getOrThrow(HashMap.get(story.views, signature.sigHash));

export const readView = (story: OwnerStory, signature: Signature) =>
  Either.getOrThrow(readFragment({ doc: viewOf(story, signature).ydoc, schema }));

export const loadedDoc = (node: Node) => {
  const seed = new Y.Doc();
  const doc = new Y.Doc();

  writeFragment({ doc: seed, node });
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(seed), LOAD_ORIGIN);
  seed.destroy();

  return doc;
};

export const editDoc = (doc: Y.Doc, node: Node) => {
  const client = new Y.Doc();

  Y.applyUpdate(client, Y.encodeStateAsUpdate(doc));

  const before = Y.encodeStateVector(client);

  writeFragment({ doc: client, node });
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(client, before), CLIENT_ORIGIN);
  client.destroy();
};

export const clientEdit = ({ story, signature, node }: ClientEditOptions) => {
  editDoc(viewOf(story, signature).ydoc, node);

  return markViewDirty(story, signature.sigHash);
};

export const updatesOf = (doc: Y.Doc) => {
  const updates: Array<Uint8Array> = [];

  doc.on("update", (update: Uint8Array) => updates.push(update));

  return updates;
};

export const bytesText = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

export const blockIds = () => {
  const ids = Array.range(1, 10_000).values();

  return () => `new${ids.next().value}`;
};

export const childIds = (doc: Node) =>
  Array.map(doc.children, (child) => child.attrs[STORY_BLOCK_ID_ATTR] ?? null);

export const insertAfter = ({ after, block, gate }: InsertAfterOptions): StoryAgentOp => ({
  _tag: "insertBlocks",
  after: { blockId: after },
  blocks: [block],
  gate,
});

export const agentWrite = (writeId: string, op: StoryAgentOp): PendingWrite => ({
  request: {
    origin: {
      kind: "agent",
      writeId,
      passGate: null,
      revisionId: null,
      steerId: null,
      requestedByMemberId: null,
    },
    ops: [op],
    durability: "applied",
  },
  passGateCovers: () => true,
  absorbSource: () => Option.none(),
});
