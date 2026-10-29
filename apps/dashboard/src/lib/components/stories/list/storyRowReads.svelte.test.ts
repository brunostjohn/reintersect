import type {
  StoryOutsideLabel,
  StoryOutsideRead,
  StoryPersonLabel,
  StoryPersonRead,
  StoryReadRow,
} from "./types";
import { Option } from "effect";
import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { StoryRowReads } from "./storyRowReads.svelte";

const VIEWER = "member_viewer";

const waitingOn = (id: string, memberId: string): StoryReadRow => ({
  id,
  phase: "waiting",
  phaseSource: "machine",
  waitingOnMemberIds: [memberId],
  waitingOnPersonIds: [],
  waitingOnProbablePersonIds: [],
  waitingOnLabel: null,
  participantMemberIds: [],
});

interface WaitingOutsideOptions {
  readonly id: string;
  readonly personIds: ReadonlyArray<string>;
  readonly probablePersonIds?: ReadonlyArray<string>;
}

const waitingOutside = ({
  id,
  personIds,
  probablePersonIds = [],
}: WaitingOutsideOptions): StoryReadRow => ({
  id,
  phase: "waiting",
  phaseSource: "machine",
  waitingOnMemberIds: [],
  waitingOnPersonIds: [...personIds],
  waitingOnProbablePersonIds: [...probablePersonIds],
  waitingOnLabel: null,
  participantMemberIds: [],
});

const doing = (id: string, participantMemberIds: ReadonlyArray<string> = []): StoryReadRow => ({
  id,
  phase: "doing",
  phaseSource: "machine",
  waitingOnMemberIds: [],
  waitingOnPersonIds: [],
  waitingOnProbablePersonIds: [],
  waitingOnLabel: null,
  participantMemberIds: [...participantMemberIds],
});

const named = (name: string): StoryPersonLabel => ({ name, user: null });

const personRead = () => {
  const read = $state<{ card: unknown; label: StoryPersonLabel | null; settled: boolean }>({
    card: undefined,
    label: null,
    settled: false,
  });

  return read satisfies StoryPersonRead;
};

const outsideRead = () => {
  const read = $state<{ card: unknown; label: StoryOutsideLabel | null; settled: boolean }>({
    card: undefined,
    label: null,
    settled: false,
  });

  return read satisfies StoryOutsideRead;
};

const mountReads = (initial: ReadonlyArray<StoryReadRow>) => {
  const state = $state({ rows: initial });
  const holder: { reads?: StoryRowReads<StoryReadRow> } = {};
  const cleanup = $effect.root(() => {
    holder.reads = new StoryRowReads({ rows: () => state.rows, viewerId: () => VIEWER });
  });

  flushSync();
  if (!holder.reads) throw new Error("Expected the row reads");

  return { cleanup, reads: holder.reads, state };
};

describe("StoryRowReads", () => {
  it("shows rows that wait on nobody straight away", () => {
    const { cleanup, reads } = mountReads([doing("s1"), doing("s2")]);

    expect(reads.held.size).toBe(0);
    expect(reads.personIds).toStrictEqual([]);
    cleanup();
  });

  it("holds the arrived page as one unit until the waited-on person is read", () => {
    const { cleanup, reads } = mountReads([doing("s1"), waitingOn("s2", "member_grace")]);
    const grace = personRead();

    expect(reads.personIds).toStrictEqual(["member_grace"]);
    expect([...reads.held]).toStrictEqual(["s1", "s2"]);

    reads.people.register("member_grace", grace);
    flushSync();
    expect([...reads.held]).toStrictEqual(["s1", "s2"]);

    grace.label = named("Grace");
    grace.settled = true;
    flushSync();
    expect(reads.held.size).toBe(0);
    cleanup();
  });

  it("holds only rows that arrive later, never the ones already shown", () => {
    const { cleanup, reads, state } = mountReads([doing("s1")]);
    const mira = personRead();

    flushSync();
    state.rows = [doing("s1"), waitingOn("s2", "member_mira")];
    flushSync();
    expect([...reads.held]).toStrictEqual(["s2"]);

    reads.people.register("member_mira", mira);
    mira.settled = true;
    flushSync();
    expect(reads.held.size).toBe(0);
    cleanup();
  });

  it("names the person from the first paint once the read lands", () => {
    const { cleanup, reads } = mountReads([waitingOn("s1", "member_grace")]);
    const grace = personRead();

    reads.people.register("member_grace", grace);
    grace.label = named("Grace");
    grace.settled = true;
    flushSync();

    expect(reads.chipFor(waitingOn("s1", "member_grace")).firstName).toEqual(Option.some("Grace"));
    cleanup();
  });

  it("keeps a row that settled without a name on Waiting, even when the name arrives later", () => {
    const { cleanup, reads } = mountReads([waitingOn("s1", "member_grace")]);
    const grace = personRead();
    const row = waitingOn("s1", "member_grace");

    reads.people.register("member_grace", grace);
    grace.settled = true;
    flushSync();

    expect(reads.chipFor(row).firstName).toEqual(Option.none());

    grace.label = named("Grace");
    flushSync();

    expect(reads.chipFor(row).firstName).toEqual(Option.none());
    cleanup();
  });

  it("keeps a person unnamed after the row leaves the loaded run and comes back", () => {
    const { cleanup, reads, state } = mountReads([waitingOn("s1", "member_grace")]);
    const grace = personRead();
    const row = waitingOn("s1", "member_grace");

    reads.people.register("member_grace", grace);
    grace.settled = true;
    flushSync();

    expect(reads.chipFor(row).firstName).toEqual(Option.none());

    state.rows = [];
    flushSync();
    grace.label = named("Grace");
    state.rows = [row];
    flushSync();

    expect(reads.held.size).toBe(0);
    expect(reads.chipFor(row).firstName).toEqual(Option.none());
    cleanup();
  });

  it("keeps the painted chip while a live change waits on a new person read", () => {
    const { cleanup, reads, state } = mountReads([doing("s1")]);
    const painted = reads.chipFor(doing("s1"));
    const kai = personRead();

    state.rows = [waitingOn("s1", "member_kai")];
    flushSync();

    expect(reads.held.size).toBe(0);
    expect(reads.chipFor(waitingOn("s1", "member_kai"))).toBe(painted);

    reads.people.register("member_kai", kai);
    kai.label = named("Kai");
    kai.settled = true;
    flushSync();

    const moved = reads.chipFor(waitingOn("s1", "member_kai"));

    expect(moved.phase).toBe("waiting");
    expect(moved.firstName).toEqual(Option.some("Kai"));
    cleanup();
  });

  it("holds a row until the faces it shows are read, then paints them with their pictures", () => {
    const { cleanup, reads } = mountReads([doing("s1", [VIEWER, "member_ada", "member_kai"])]);
    const ada = personRead();
    const kai = personRead();
    const picture = { name: "Ada Byrne", image: "https://example.com/ada.png" };

    expect(reads.personIds).toStrictEqual(["member_ada", "member_kai"]);
    expect([...reads.held]).toStrictEqual(["s1"]);

    reads.people.register("member_ada", ada);
    reads.people.register("member_kai", kai);
    ada.label = { name: "Ada", user: picture };
    ada.settled = true;
    flushSync();
    expect([...reads.held]).toStrictEqual(["s1"]);

    kai.settled = true;
    flushSync();
    expect(reads.held.size).toBe(0);
    expect(reads.facesFor(doing("s1", [VIEWER, "member_ada", "member_kai"]))).toStrictEqual({
      shown: [
        { kind: "member", memberId: "member_ada", user: picture },
        { kind: "member", memberId: "member_kai", user: undefined },
      ],
      count: 2,
    });
    cleanup();
  });

  it("keeps the painted faces while a new participant's read is pending", () => {
    const { cleanup, reads, state } = mountReads([doing("s1")]);
    const painted = reads.facesFor(doing("s1"));
    const mira = personRead();

    state.rows = [doing("s1", ["member_mira"])];
    flushSync();

    expect(reads.held.size).toBe(0);
    expect(reads.facesFor(doing("s1", ["member_mira"]))).toBe(painted);

    reads.people.register("member_mira", mira);
    mira.settled = true;
    flushSync();

    expect(reads.facesFor(doing("s1", ["member_mira"])).shown).toStrictEqual([
      { kind: "member", memberId: "member_mira", user: undefined },
    ]);
    cleanup();
  });

  it("holds a row until the outside people it waits on are read, then names and faces them", () => {
    const row = waitingOutside({
      id: "s1",
      personIds: ["person_dana", "person_sam"],
      probablePersonIds: ["person_sam"],
    });
    const { cleanup, reads } = mountReads([row]);
    const dana = outsideRead();
    const sam = outsideRead();

    expect(reads.outsideIds).toStrictEqual(["person_dana", "person_sam"]);
    expect([...reads.held]).toStrictEqual(["s1"]);

    reads.outside.register("person_dana", dana);
    reads.outside.register("person_sam", sam);
    dana.label = { name: "Dana Whitfield" };
    dana.settled = true;
    flushSync();
    expect([...reads.held]).toStrictEqual(["s1"]);

    sam.label = { name: "Sam Lee" };
    sam.settled = true;
    flushSync();
    expect(reads.held.size).toBe(0);
    expect(reads.chipFor(row).outside).toStrictEqual([
      { personId: "person_dana", name: "Dana Whitfield", probable: false },
      { personId: "person_sam", name: "Sam Lee", probable: true },
    ]);
    expect(reads.facesFor(row)).toStrictEqual({
      shown: [
        { kind: "outside", personId: "person_dana", name: "Dana Whitfield" },
        { kind: "outside", personId: "person_sam", name: "Sam Lee" },
      ],
      count: 2,
    });
    cleanup();
  });

  it("leaves out an outside person whose read settled without a name, even when it arrives later", () => {
    const row = waitingOutside({ id: "s1", personIds: ["person_dana"] });
    const { cleanup, reads } = mountReads([row]);
    const dana = outsideRead();

    reads.outside.register("person_dana", dana);
    dana.settled = true;
    flushSync();

    expect(reads.held.size).toBe(0);
    expect(reads.chipFor(row).outside).toStrictEqual([]);

    dana.label = { name: "Dana Whitfield" };
    flushSync();

    expect(reads.chipFor(row).outside).toStrictEqual([]);
    cleanup();
  });

  it("reads no outside people for a story that stopped waiting", () => {
    const { cleanup, reads } = mountReads([
      { ...waitingOutside({ id: "s1", personIds: ["person_dana"] }), phase: "doing" },
    ]);

    expect(reads.outsideIds).toStrictEqual([]);
    expect(reads.held.size).toBe(0);
    cleanup();
  });

  it("never holds a row that waits on the viewer", () => {
    const { cleanup, reads } = mountReads([waitingOn("s1", VIEWER)]);

    expect(reads.held.size).toBe(0);
    expect(reads.personIds).toStrictEqual([]);
    cleanup();
  });
});
