import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node } from "@tiptap/pm/model";
import type { HumanChange } from "./attribution";
import type { EditorWindow, EditSessions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { gated, paragraph, privateSection, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashMap, Option, Order } from "effect";
import { FlushBlockOrigin } from "#collab/types";
import { indexBlocks } from "./blockIndex";
import { noteEditors } from "./editorWindow";
import {
  closeSessions,
  fillSessions,
  placeSessions,
  sessionRecord,
  trackHumanChanges,
} from "./editSessions";
import { docOf, P1, P3, PAIR, SECRET, schema, TEAM } from "./testFixtures";

const START = 1_800_000_000_000;

const VIEW = { room: "story/story1/v/sigA@1", sigHash: "sigA" };

const OTHER_ROOM = "story/story1/v/sigB@1";

interface ChangeOptions {
  readonly blockId: string;
  readonly before: Node;
  readonly after: Node;
  readonly kind: HumanChange["kind"];
  readonly fromScratch?: boolean;
}

const changeOf = ({ blockId, before, after, kind, fromScratch = false }: ChangeOptions) => ({
  blockId,
  kind,
  fromScratch,
  before: HashMap.get(indexBlocks(before), blockId),
  after: HashMap.get(indexBlocks(after), blockId),
  sources: [VIEW],
});

interface SeenOptions {
  readonly memberId: string;
  readonly blockIds: ReadonlyArray<string>;
  readonly at?: number;
  readonly room?: string;
}

const seen =
  ({ memberId, blockIds, at = START, room = VIEW.room }: SeenOptions) =>
  (window: EditorWindow) =>
    noteEditors(window, { room, memberId, blockIds, now: at });

const EMPTY_WINDOW: EditorWindow = HashMap.empty();

const windowOf = (...notes: ReadonlyArray<(window: EditorWindow) => EditorWindow>) =>
  Array.reduce(notes, EMPTY_WINDOW, (window, note) => note(window));

const jsonOf = (block: StoryNodeJson) => schema.nodeFromJSON(block).toJSON();

const NO_SESSIONS: EditSessions = HashMap.empty();

const BEFORE = docOf(P1, P3);

const TYPED = docOf(paragraph("p1", text("Public plan, typed")), P3);

interface TrackOptions {
  readonly window: EditorWindow;
  readonly change: HumanChange;
  readonly sessions?: EditSessions;
  readonly now?: number;
}

const track = ({ window, change, sessions = NO_SESSIONS, now = START }: TrackOptions) =>
  trackHumanChanges({ sessions, changes: [change], window, now });

const sessionOf = (sessions: EditSessions, blockId: string) =>
  Option.getOrThrow(HashMap.get(sessions, blockId));

interface CloseInOptions {
  readonly sessions: EditSessions;
  readonly core: Node;
  readonly now: number;
  readonly all: boolean;
}

const closeIn = ({ sessions, core, now, all }: CloseInOptions) =>
  placeSessions(closeSessions({ sessions, now, all }).closed, core);

const marker = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

describe("edit sessions", () => {
  it("attributes a change exactly to the members who touched the block", () => {
    const step = track({
      window: windowOf(
        seen({ memberId: "alice", blockIds: ["p1"] }),
        seen({ memberId: "bob", blockIds: ["p3"] }),
      ),
      change: changeOf({ blockId: "p1", before: BEFORE, after: TYPED, kind: "updated" }),
    });

    expect(sessionOf(step.sessions, "p1").editors).toEqual(
      Option.some({ memberIds: ["alice"], attribution: "exact" }),
    );
    expect(step.patches).toEqual([
      FlushBlockOrigin.Editors({ blockId: "p1", memberIds: ["alice"], createdByMemberId: null }),
    ]);
    expect(step.edits).toEqual([{ memberId: "alice", at: START, gate: null }]);
  });

  it("falls back to everyone recently editing the room when no message names the block", () => {
    const step = track({
      window: windowOf(
        seen({ memberId: "bob", blockIds: ["p3"] }),
        seen({ memberId: "carol", blockIds: [], at: START, room: OTHER_ROOM }),
      ),
      change: changeOf({ blockId: "p1", before: BEFORE, after: TYPED, kind: "updated" }),
    });

    expect(sessionOf(step.sessions, "p1").editors).toEqual(
      Option.some({ memberIds: ["bob"], attribution: "viewWindow" }),
    );
  });

  it("opens without editors and fills them, once, from a message that lands later", () => {
    const opened = track({
      window: windowOf(),
      change: changeOf({
        blockId: "p5",
        before: BEFORE,
        after: docOf(P1, P3, paragraph("p5", text("Mine"))),
        kind: "created",
        fromScratch: true,
      }),
    });
    const filled = fillSessions({
      sessions: opened.sessions,
      window: windowOf(seen({ memberId: "alice", blockIds: ["p5"], at: START + 200 })),
      now: START + 200,
    });
    const refilled = fillSessions({
      sessions: filled.sessions,
      window: windowOf(seen({ memberId: "alice", blockIds: ["p5"], at: START + 400 })),
      now: START + 400,
    });

    expect(opened.patches).toEqual([]);
    expect(sessionOf(opened.sessions, "p5").editors).toEqual(Option.none());
    expect(filled.patches).toEqual([
      FlushBlockOrigin.Editors({ blockId: "p5", memberIds: ["alice"], createdByMemberId: "alice" }),
    ]);
    expect(filled.edits).toEqual([{ memberId: "alice", at: START, gate: null }]);
    expect(refilled.patches).toEqual([]);
  });

  it("prefers exact editors over a room guess once a message names the block", () => {
    const guessed = track({
      window: windowOf(seen({ memberId: "bob", blockIds: [] })),
      change: changeOf({ blockId: "p1", before: BEFORE, after: TYPED, kind: "updated" }),
    });
    const exact = fillSessions({
      sessions: guessed.sessions,
      window: windowOf(
        seen({ memberId: "bob", blockIds: [] }),
        seen({ memberId: "alice", blockIds: ["p1"], at: START + 100 }),
      ),
      now: START + 100,
    });

    expect(sessionOf(exact.sessions, "p1").editors).toEqual(
      Option.some({ memberIds: ["alice"], attribution: "exact" }),
    );
    expect(exact.patches).toEqual([]);
  });

  it("closes a session after 10 seconds without a change to its block", () => {
    const opened = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p1"] })),
      change: changeOf({ blockId: "p1", before: BEFORE, after: TYPED, kind: "updated" }),
    });
    const early = closeSessions({ sessions: opened.sessions, now: START + 9999, all: false });
    const idle = closeSessions({ sessions: opened.sessions, now: START + 10_000, all: false });

    expect(early.closed).toEqual([]);
    expect(Array.map(idle.closed, ({ blockId }) => blockId)).toEqual(["p1"]);
    expect(HashMap.isEmpty(idle.sessions)).toBe(true);
    expect(idle.patches).toEqual([
      FlushBlockOrigin.Editors({ blockId: "p1", memberIds: ["alice"], createdByMemberId: null }),
    ]);
  });

  it("keeps a session open while its block keeps changing", () => {
    const opened = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p1"] })),
      change: changeOf({ blockId: "p1", before: BEFORE, after: TYPED, kind: "updated" }),
    });
    const later = docOf(paragraph("p1", text("Public plan, typed more")), P3);
    const extended = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p1"], at: START + 8000 })),
      change: changeOf({ blockId: "p1", before: TYPED, after: later, kind: "updated" }),
      sessions: opened.sessions,
      now: START + 8000,
    });
    const session = sessionOf(extended.sessions, "p1");

    expect(
      closeSessions({ sessions: extended.sessions, now: START + 10_000, all: false }).closed,
    ).toEqual([]);
    expect(session.startedAt).toBe(START);
    expect(session.lastChangeAt).toBe(START + 8000);
    expect(session.before).toEqual(jsonOf(paragraph("p1", text("Public plan"))));
    expect(session.after).toEqual(jsonOf(paragraph("p1", text("Public plan, typed more"))));
  });

  it("closes every open session when the story seals or steps down", () => {
    const opened = trackHumanChanges({
      sessions: NO_SESSIONS,
      changes: [
        changeOf({ blockId: "p1", before: BEFORE, after: TYPED, kind: "updated" }),
        changeOf({ blockId: "p3", before: BEFORE, after: docOf(P1), kind: "removed" }),
      ],
      window: windowOf(),
      now: START,
    });
    const sealed = closeSessions({ sessions: opened.sessions, now: START + 1, all: true });

    expect(
      Array.sort(
        Array.map(sealed.closed, ({ blockId }) => blockId),
        Order.string,
      ),
    ).toEqual(["p1", "p3"]);
    expect(HashMap.isEmpty(sealed.sessions)).toBe(true);
  });

  it("records a session a member wrote from scratch with who wrote it", () => {
    const after = docOf(P1, P3, paragraph("p5", text("Mine")));
    const opened = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p5"] })),
      change: changeOf({
        blockId: "p5",
        before: BEFORE,
        after,
        kind: "created",
        fromScratch: true,
      }),
    });
    const [closed] = closeIn({
      sessions: opened.sessions,
      core: after,
      now: START + 10_000,
      all: false,
    });

    expect(sessionRecord("story1", closed)).toEqual(
      Option.some({
        storyId: "story1",
        blockId: "p5",
        memberIds: ["alice"],
        attribution: "exact",
        sigHash: VIEW.sigHash,
        gate: null,
        region: "body",
        startedAt: START,
        endedAt: START,
        before: null,
        after: jsonOf(paragraph("p5", text("Mine"))),
        createdFromScratch: true,
      }),
    );
  });

  it("drops a session whose block ends where it started", () => {
    const opened = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p1"] })),
      change: changeOf({ blockId: "p1", before: BEFORE, after: TYPED, kind: "updated" }),
    });
    const reverted = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p1"], at: START + 500 })),
      change: changeOf({ blockId: "p1", before: TYPED, after: BEFORE, kind: "updated" }),
      sessions: opened.sessions,
      now: START + 500,
    });
    const [closed] = closeIn({
      sessions: reverted.sessions,
      core: BEFORE,
      now: START + 20_000,
      all: true,
    });

    expect(sessionRecord("story1", closed)).toEqual(Option.none());
  });

  it("never records a session nobody is known to have edited", () => {
    const opened = track({
      window: windowOf(),
      change: changeOf({ blockId: "p1", before: BEFORE, after: TYPED, kind: "updated" }),
    });
    const [closed] = closeIn({ sessions: opened.sessions, core: TYPED, now: START, all: true });

    expect(sessionRecord("story1", closed)).toEqual(Option.none());
  });

  it("places a session in its block's top-level region, and nowhere once the block is gone", () => {
    const nested = privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Team")));
    const before = docOf(P1, marker("rNow", "now"), paragraph("n1", text("Now.")), nested, P3);
    const after = docOf(
      P1,
      marker("rNow", "now"),
      paragraph("n1", text("Now, typed.")),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Team, typed"))),
    );
    const opened = trackHumanChanges({
      sessions: NO_SESSIONS,
      changes: [
        changeOf({ blockId: "n1", before, after, kind: "updated" }),
        changeOf({ blockId: "p2", before, after, kind: "updated" }),
        changeOf({ blockId: "p3", before, after, kind: "removed" }),
      ],
      window: windowOf(),
      now: START,
    });
    const placed = closeIn({ sessions: opened.sessions, core: after, now: START, all: true });

    expect(
      Array.sort(
        Array.map(placed, ({ blockId, region }) => `${blockId}:${region}`),
        Order.string,
      ),
    ).toEqual(["n1:now", "p2:body", "p3:null"]);
  });

  it("keeps text gated narrower than the block's own gate out of the payload", () => {
    const before = docOf(P1, P3);
    const after = docOf(paragraph("p1", text("Public plan "), gated(SECRET, TEAM)), P3);
    const opened = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p1"] })),
      change: changeOf({ blockId: "p1", before, after, kind: "updated" }),
    });
    const [closed] = closeIn({ sessions: opened.sessions, core: after, now: START, all: true });
    const record = Option.getOrThrow(sessionRecord("story1", closed));

    expect(JSON.stringify(record)).not.toContain(SECRET);
    expect(record.after).toEqual(jsonOf(paragraph("p1", text("Public plan "))));
    expect(record.gate).toBeNull();
  });

  it("keeps a section's own gated text but drops text gated narrower inside it", () => {
    const section = (...content: ReadonlyArray<StoryNodeJson>) =>
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", ...content));
    const before = docOf(P1, section(text("Team plan")));
    const after = docOf(
      P1,
      section(text("Team plan "), gated("for the team", TEAM), gated(" only us", PAIR)),
    );
    const opened = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p2"] })),
      change: changeOf({ blockId: "p2", before, after, kind: "updated" }),
    });
    const [closed] = closeIn({ sessions: opened.sessions, core: after, now: START, all: true });
    const record = Option.getOrThrow(sessionRecord("story1", closed));

    expect(record.gate).toBe(TEAM);
    expect(record.region).toBe("body");
    expect(JSON.stringify(record.after)).toContain("for the team");
    expect(JSON.stringify(record)).not.toContain("only us");
  });

  it("closes a session and opens a fresh one when its block's gate changes", () => {
    const opened = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p1"] })),
      change: changeOf({ blockId: "p1", before: BEFORE, after: TYPED, kind: "updated" }),
    });
    const gatedBefore = docOf(
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p1", text("Public plan, typed"))),
      P3,
    );
    const gatedAfter = docOf(
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p1", text("Team only now"))),
      P3,
    );
    const moved = track({
      window: windowOf(seen({ memberId: "alice", blockIds: ["p1"], at: START + 100 })),
      change: changeOf({ blockId: "p1", before: gatedBefore, after: gatedAfter, kind: "updated" }),
      sessions: opened.sessions,
      now: START + 100,
    });

    expect(Array.map(moved.closed, ({ gate }) => gate)).toEqual([null]);
    expect(sessionOf(moved.sessions, "p1").gate).toBe(TEAM);
    expect(sessionOf(moved.sessions, "p1").startedAt).toBe(START + 100);
  });
});
