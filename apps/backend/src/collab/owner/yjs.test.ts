import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { STORY_FRAGMENT } from "@reintersect/story-doc";
import {
  BOLD,
  bulletList,
  gated,
  listItem,
  paragraph,
  privateSection,
  storyTestSchema,
  text,
} from "@reintersect/story-doc/testing";
import { updateYFragment } from "@tiptap/y-tiptap";
import { Array, Either } from "effect";
import * as Y from "yjs";
import { isLensOrigin } from "#collab/host/origins";
import { StoryFragmentInvalid } from "#collab/types";
import {
  decodeUpdate,
  encodeState,
  encodeUpdate,
  mergeUpdates,
  readFragment,
  writeFragment,
} from "./yjs";

const schema = storyTestSchema();

const TEAM = circleStoryGate("team1");

const CLIENT_ORIGIN = { source: "connection" };

const storyNode = (closing: string) =>
  schema.nodeFromJSON({
    type: "doc",
    content: [
      { type: "storyTitle", attrs: { emoji: "🧭" }, content: [text("Launch plan")] },
      { type: "heading", attrs: { blockId: "h1", level: 2 }, content: [text("Where it stands")] },
      paragraph("p1", text("We ship "), text("Friday", BOLD), text(closing)),
      bulletList("l1", listItem("i1", paragraph("p2", text("Docs are ready")))),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p3", text("Budget is tight"))),
      paragraph("p4", gated("Only the team sees this", TEAM)),
    ],
  });

const SAMPLE = storyNode(" if QA passes.");

const EDITED = storyNode(" no matter what.");

const readNode = (doc: Y.Doc) => Either.getOrThrow(readFragment({ doc, schema }));

const docWith = (node: Node) => {
  const doc = new Y.Doc();

  writeFragment({ doc, node });

  return doc;
};

const applyClientEdit = (doc: Y.Doc, node: Node) => {
  const client = new Y.Doc();

  Y.applyUpdate(client, Y.encodeStateAsUpdate(doc));

  const before = Y.encodeStateVector(client);

  writeFragment({ doc: client, node });
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(client, before), CLIENT_ORIGIN);
  client.destroy();
};

describe("story fragment writes", () => {
  it("reads back exactly the node it wrote", () => {
    const doc = docWith(SAMPLE);

    expect(readNode(doc).eq(SAMPLE)).toBe(true);
  });

  it("tags every write with the lens origin", () => {
    const doc = new Y.Doc();
    const origins: Array<unknown> = [];

    doc.on("update", (_update, origin) => origins.push(origin));
    writeFragment({ doc, node: SAMPLE });
    writeFragment({ doc, node: EDITED });

    expect(origins).toHaveLength(2);
    expect(Array.every(origins, isLensOrigin)).toBe(true);
  });

  it("restores the same node object after a client edit, because every write maps afresh", () => {
    const doc = docWith(SAMPLE);

    applyClientEdit(doc, EDITED);

    expect(readNode(doc).eq(EDITED)).toBe(true);

    writeFragment({ doc, node: SAMPLE });

    expect(readNode(doc).eq(SAMPLE)).toBe(true);
  });

  it("would keep the client edit if one binding meta were reused across writes", () => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment(STORY_FRAGMENT);
    const meta = { mapping: new Map(), isOMark: new Map() };

    updateYFragment(doc, fragment, SAMPLE, meta);
    applyClientEdit(doc, EDITED);
    updateYFragment(doc, fragment, SAMPLE, meta);

    expect(readNode(doc).eq(EDITED)).toBe(true);
  });

  it("writes nothing when the node already matches the fragment", () => {
    const doc = docWith(SAMPLE);
    const updates: Array<Uint8Array> = [];

    doc.on("update", (update) => updates.push(update));
    writeFragment({ doc, node: SAMPLE });

    expect(updates).toEqual([]);
  });
});

describe("story fragment reads", () => {
  it("reports an empty fragment as its own reason", () => {
    expect(readFragment({ doc: new Y.Doc(), schema })).toEqual(
      Either.left(new StoryFragmentInvalid({ reason: "empty" })),
    );
  });

  it("refuses a node type the schema does not know and leaves it in the fragment", () => {
    const doc = docWith(SAMPLE);
    const fragment = doc.getXmlFragment(STORY_FRAGMENT);
    const updates: Array<Uint8Array> = [];

    fragment.insert(1, [new Y.XmlElement("pollFromTheFuture")]);
    doc.on("update", (update) => updates.push(update));

    expect(readFragment({ doc, schema })).toEqual(
      Either.left(new StoryFragmentInvalid({ reason: "invalidJson" })),
    );
    expect(updates).toEqual([]);
    expect(fragment.length).toBe(SAMPLE.childCount + 1);
    expect(fragment.get(1)).toBeInstanceOf(Y.XmlElement);
    expect(fragment.get(1)).toMatchObject({ nodeName: "pollFromTheFuture" });
  });

  it("refuses content the schema can build but not accept", () => {
    const doc = new Y.Doc();

    doc.getXmlFragment(STORY_FRAGMENT).insert(0, [new Y.XmlElement("paragraph")]);

    expect(readFragment({ doc, schema })).toEqual(
      Either.left(new StoryFragmentInvalid({ reason: "invalidStructure" })),
    );
  });
});

describe("story update encoding", () => {
  it("round-trips an update through base64", () => {
    const update = Y.encodeStateAsUpdate(docWith(SAMPLE));

    expect(decodeUpdate(encodeUpdate(update))).toEqual(Either.right(update));
  });

  it("rejects text that is not base64", () => {
    expect(Either.isLeft(decodeUpdate("not base64!"))).toBe(true);
  });

  it("merges a run of updates into one that rebuilds the same document", () => {
    const doc = new Y.Doc();
    const updates: Array<Uint8Array> = [];

    doc.on("update", (update) => updates.push(update));
    writeFragment({ doc, node: SAMPLE });
    writeFragment({ doc, node: EDITED });

    const rebuilt = new Y.Doc();

    Y.applyUpdate(rebuilt, mergeUpdates(updates));

    expect(updates).toHaveLength(2);
    expect(readNode(rebuilt).eq(EDITED)).toBe(true);
  });

  it("encodes the full document state", () => {
    const rebuilt = new Y.Doc();

    Y.applyUpdate(rebuilt, Either.getOrThrow(decodeUpdate(encodeState(docWith(SAMPLE)))));

    expect(readNode(rebuilt).eq(SAMPLE)).toBe(true);
  });
});
