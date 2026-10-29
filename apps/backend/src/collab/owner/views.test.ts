import type { StoryGate } from "@reintersect/effect/schema";
import type { ProjectOptions } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { LENS_VERSION, STORY_FRAGMENT } from "@reintersect/story-doc";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { Either, HashMap, Option } from "effect";
import { vi } from "vitest";
import * as Y from "yjs";
import { LENS_ORIGIN, LOAD_ORIGIN, MIRROR_ORIGIN } from "#collab/host/origins";
import { type OwnerStory, projectView } from "#collab/owner/state";
import { readFragment } from "#collab/owner/yjs";
import {
  CLIENT_ORIGIN,
  CORE,
  docOf,
  editDoc,
  loadedDoc,
  movedAboveSection,
  P1,
  P3,
  PUBLIC,
  REDIS_ORIGIN,
  registered,
  roomOf,
  SECTION,
  SECTION_ANCHOR,
  SHIP_CORE,
  SHIP_P3,
  schema,
  storyOf,
  TEAM_VIEW,
  updatesOf,
  viewOf,
} from "./testFixtures";
import { markViewDirty, registerView, unregisterView, viewDirtyMarker } from "./views";

vi.mock("@reintersect/story-doc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@reintersect/story-doc")>();
  const effect = await import("effect");

  return {
    ...actual,
    project: (core: Node, options: ProjectOptions) =>
      options.signature.sigHash === "leaky-signature" && core.textContent.includes("LEAK")
        ? effect.Either.left(new actual.LeakViolation({ reason: "foreignGate" }))
        : actual.project(core, options),
  };
});

interface RegisterOptions {
  readonly story: OwnerStory;
  readonly ydoc: Y.Doc;
  readonly base: Option.Option<Node>;
}

const P4 = paragraph("p4", text("Added by the agent"));

const NEXT_CORE = docOf(P1, SECTION, P3, P4);

const LEAKY = { gates: new Set<StoryGate>(), sigHash: "leaky-signature" };

const projectionOf = (story: OwnerStory, core: Node) =>
  Either.getOrThrow(projectView({ story, core, signature: PUBLIC }));

const register = ({ story, ydoc, base }: RegisterOptions) =>
  registerView({
    story,
    room: roomOf(PUBLIC),
    epoch: 1,
    signature: PUBLIC,
    ydoc,
    persisted: Option.map(base, (node) => ({ base: node, lensVersion: LENS_VERSION })),
  });

const registeredStory = (result: ReturnType<typeof registerView>) => {
  if (result._tag !== "Registered") throw new Error(`Expected a registered view: ${result._tag}`);

  return result;
};

const readDoc = (doc: Y.Doc) => Either.getOrThrow(readFragment({ doc, schema }));

describe("registerView", () => {
  it("initialises a view without persisted state from the current projection", () => {
    const story = storyOf(CORE);
    const ydoc = new Y.Doc();
    const result = registeredStory(register({ story, ydoc, base: Option.none() }));
    const view = viewOf(result.story, PUBLIC);

    expect(result.registration).toBe("initialised");
    expect(readDoc(ydoc).eq(docOf(P1, SECTION_ANCHOR, P3))).toBe(true);
    expect(view.projection.doc.eq(readDoc(ydoc))).toBe(true);
    expect(view.projectedFrom).toBe(story.core);
    expect(view.dirty).toBe(false);
    expect(view.room).toBe(roomOf(PUBLIC));
  });

  it("asks for a new epoch when the persisted lens version differs, touching nothing", () => {
    const story = storyOf(CORE);
    const ydoc = loadedDoc(docOf(P1, SECTION_ANCHOR, P3));
    const updates = updatesOf(ydoc);
    const result = registerView({
      story,
      room: roomOf(PUBLIC),
      epoch: 1,
      signature: PUBLIC,
      ydoc,
      persisted: Option.some({
        base: projectionOf(story, CORE).doc,
        lensVersion: LENS_VERSION + 1,
      }),
    });

    expect(result._tag).toBe("NeedsNewEpoch");
    expect(updates).toEqual([]);
  });

  it("resumes a view whose persisted base is the current projection without writing", () => {
    const story = storyOf(CORE);
    const base = projectionOf(story, CORE).doc;
    const ydoc = loadedDoc(base);
    const updates = updatesOf(ydoc);
    const result = registeredStory(register({ story, ydoc, base: Option.some(base) }));

    expect(result.registration).toBe("resumed");
    expect(viewOf(result.story, PUBLIC).dirty).toBe(false);
    expect(updates).toEqual([]);
  });

  it("resumes a view with unsaved edits as dirty and keeps the edits", () => {
    const story = storyOf(CORE);
    const base = projectionOf(story, CORE).doc;
    const edited = docOf(P1, SECTION_ANCHOR, paragraph("p3", text("Ship Friday morning")));
    const ydoc = loadedDoc(base);

    editDoc(ydoc, edited);

    const result = registeredStory(register({ story, ydoc, base: Option.some(base) }));

    expect(result.registration).toBe("resumed");
    expect(viewOf(result.story, PUBLIC).dirty).toBe(true);
    expect(readDoc(ydoc).eq(edited)).toBe(true);
  });

  it("catches up a view that missed core changes by re-projecting it", () => {
    const story = storyOf(NEXT_CORE);
    const base = projectionOf(story, CORE).doc;
    const ydoc = loadedDoc(base);
    const result = registeredStory(register({ story, ydoc, base: Option.some(base) }));
    const view = viewOf(result.story, PUBLIC);

    expect(result.registration).toBe("caughtUp");
    expect(readDoc(ydoc).eq(docOf(P1, SECTION_ANCHOR, P3, P4))).toBe(true);
    expect(view.projection.doc.eq(readDoc(ydoc))).toBe(true);
    expect(view.projectedFrom).toBe(story.core);
    expect(view.dirty).toBe(false);
  });

  it("reconciles edits made against an older base onto the current projection", () => {
    const story = storyOf(NEXT_CORE);
    const base = projectionOf(story, CORE).doc;
    const ydoc = loadedDoc(base);

    editDoc(ydoc, docOf(paragraph("p1", text("Public plan, revised")), SECTION_ANCHOR, P3));

    const result = registeredStory(register({ story, ydoc, base: Option.some(base) }));
    const view = viewOf(result.story, PUBLIC);

    expect(result.registration).toBe("reconciled");
    expect(
      readDoc(ydoc).eq(
        docOf(paragraph("p1", text("Public plan, revised")), SECTION_ANCHOR, P3, P4),
      ),
    ).toBe(true);
    expect(view.projection.doc.eq(docOf(P1, SECTION_ANCHOR, P3, P4))).toBe(true);
    expect(view.projectedFrom).toBe(story.core);
    expect(view.dirty).toBe(true);
  });

  it("holds saved edits it can't reconcile onto the current projection instead of dropping them", () => {
    const story = storyOf(docOf(P1, SECTION, SHIP_P3, P4));
    const base = projectionOf(story, SHIP_CORE).doc;
    const moved = movedAboveSection(paragraph("p1", text("Public plan, revised")));
    const ydoc = loadedDoc(base);

    editDoc(ydoc, moved);

    const updates = updatesOf(ydoc);
    const result = registeredStory(register({ story, ydoc, base: Option.some(base) }));
    const view = viewOf(result.story, PUBLIC);

    expect(result.registration).toBe("held");
    expect(readDoc(ydoc).eq(moved)).toBe(true);
    expect(updates).toEqual([]);
    expect(view.dirty).toBe(false);
    expect(Option.exists(view.heldBase, (held) => held.eq(base))).toBe(true);
  });

  it("holds persisted state that no longer parses instead of replacing it", () => {
    const story = storyOf(CORE);
    const base = projectionOf(story, CORE).doc;
    const ydoc = loadedDoc(base);

    ydoc.getXmlFragment(STORY_FRAGMENT).insert(1, [new Y.XmlElement("pollFromTheFuture")]);

    const updates = updatesOf(ydoc);
    const result = registeredStory(register({ story, ydoc, base: Option.some(base) }));
    const view = viewOf(result.story, PUBLIC);

    expect(result.registration).toBe("held");
    expect(updates).toEqual([]);
    expect(ydoc.getXmlFragment(STORY_FRAGMENT).get(1)).toMatchObject({
      nodeName: "pollFromTheFuture",
    });
    expect(view.dirty).toBe(false);
    expect(Option.exists(view.heldBase, (held) => held.eq(base))).toBe(true);
  });

  it("replaces an empty persisted fragment with the projection", () => {
    const story = storyOf(CORE);
    const base = projectionOf(story, CORE).doc;
    const ydoc = loadedDoc(base);
    const fragment = ydoc.getXmlFragment(STORY_FRAGMENT);

    fragment.delete(0, fragment.length);

    const result = registeredStory(register({ story, ydoc, base: Option.some(base) }));

    expect(result.registration).toBe("replaced");
    expect(readDoc(ydoc).eq(base)).toBe(true);
    expect(viewOf(result.story, PUBLIC).dirty).toBe(false);
  });

  it("refuses a view whose projection fails the leak guard and writes nothing", () => {
    const story = storyOf(docOf(paragraph("p1", text("LEAK")), SECTION, P3));
    const ydoc = new Y.Doc();
    const updates = updatesOf(ydoc);
    const result = registerView({
      story,
      room: "story/story1/v/leaky-signature@1",
      epoch: 1,
      signature: LEAKY,
      ydoc,
      persisted: Option.none(),
    });

    expect(result).toEqual(expect.objectContaining({ _tag: "LeakRefused", reason: "foreignGate" }));
    expect(updates).toEqual([]);
  });
});

describe("view bookkeeping", () => {
  it("unregisters only the named view", () => {
    const story = registered(registered(storyOf(CORE), PUBLIC), TEAM_VIEW);
    const remaining = unregisterView(story, PUBLIC.sigHash);

    expect(HashMap.has(remaining.views, PUBLIC.sigHash)).toBe(false);
    expect(HashMap.has(remaining.views, TEAM_VIEW.sigHash)).toBe(true);
  });

  it("marks only the named view dirty", () => {
    const story = markViewDirty(
      registered(registered(storyOf(CORE), PUBLIC), TEAM_VIEW),
      TEAM_VIEW.sigHash,
    );

    expect(viewOf(story, TEAM_VIEW).dirty).toBe(true);
    expect(viewOf(story, PUBLIC).dirty).toBe(false);
  });

  it("signals client and relayed edits, never the lens's own or loading writes", () => {
    const signals: Array<string> = [];
    const marker = viewDirtyMarker(() => signals.push("dirty"));
    const update = new Uint8Array();

    for (const origin of [LENS_ORIGIN, LOAD_ORIGIN, CLIENT_ORIGIN, REDIS_ORIGIN, MIRROR_ORIGIN]) {
      marker(update, origin);
    }

    expect(signals).toHaveLength(3);
  });

  it("is attachable to a view doc's update event", () => {
    const signals: Array<string> = [];
    const ydoc = loadedDoc(docOf(P1, SECTION_ANCHOR, P3));

    ydoc.on(
      "update",
      viewDirtyMarker(() => signals.push("dirty")),
    );
    editDoc(ydoc, docOf(P1, SECTION_ANCHOR, paragraph("p3", text("Ship Monday"))));

    expect(signals).toEqual(["dirty"]);
  });
});
