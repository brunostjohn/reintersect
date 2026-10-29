import type { StoryBriefAccess, StoryBriefStory } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, memberStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option, Order, Redacted } from "effect";
import { briefNeedsPrivacy, briefViewersOf, readableRefsFor, storyBriefKey } from "./viewers.ts";

const SECRET = Option.some(Redacted.make("brief-secret"));

const ORG = "org-1";

const AT = new Date("2026-10-24T09:00:00.000Z");

const PRIVATE = circleStoryGate("circle-private");

const SOLO = memberStoryGate("m1");

const story = (id: string, overrides: Partial<StoryBriefStory> = {}): StoryBriefStory => ({
  id,
  title: id,
  audience: StoryAudience.Workspace(),
  phase: "doing",
  phaseChangedAt: AT,
  waitingOn: [],
  whereStands: Option.none(),
  lastActivityAt: AT,
  docGates: [],
  sources: [],
  phaseChanges: [],
  ...overrides,
});

const ACCESS: StoryBriefAccess = {
  memberIds: ["m1", "m2", "m3"],
  readers: HashMap.make([PRIVATE, HashSet.make("m1", "m2")], [SOLO, HashSet.make("m1")]),
};

const viewersOf = (stories: ReadonlyArray<StoryBriefStory>) =>
  briefViewersOf({ secret: SECRET, organizationId: ORG, stories, access: ACCESS });

const keyOf = (viewers: ReturnType<typeof viewersOf>, memberId: string) =>
  Option.map(
    Array.findFirst(viewers, (viewer) => viewer.memberId === memberId),
    ({ key }) => key,
  );

describe("storyBriefKey", () => {
  it("keys the same stories and gates the same way in any order", () => {
    const key = storyBriefKey({
      secret: SECRET,
      organizationId: ORG,
      storyIds: ["a", "b"],
      gates: [PRIVATE, SOLO],
    });

    expect(
      storyBriefKey({
        secret: SECRET,
        organizationId: ORG,
        storyIds: ["b", "a"],
        gates: [SOLO, PRIVATE],
      }),
    ).toBe(key);
    expect(
      storyBriefKey({ secret: SECRET, organizationId: ORG, storyIds: ["a", "b"], gates: [SOLO] }),
    ).not.toBe(key);
    expect(
      storyBriefKey({
        secret: SECRET,
        organizationId: "org-2",
        storyIds: ["a", "b"],
        gates: [PRIVATE, SOLO],
      }),
    ).not.toBe(key);
    expect(
      storyBriefKey({
        secret: Option.some(Redacted.make("another-secret")),
        organizationId: ORG,
        storyIds: ["a", "b"],
        gates: [PRIVATE, SOLO],
      }),
    ).not.toBe(key);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });

  it("still groups readers with a plain hash when no server secret is configured", () => {
    const unkeyed = storyBriefKey({
      secret: Option.none(),
      organizationId: ORG,
      storyIds: ["a", "b"],
      gates: [PRIVATE],
    });

    expect(
      storyBriefKey({
        secret: Option.none(),
        organizationId: ORG,
        storyIds: ["b", "a"],
        gates: [PRIVATE],
      }),
    ).toBe(unkeyed);
    expect(
      storyBriefKey({ secret: Option.none(), organizationId: ORG, storyIds: ["a"], gates: [] }),
    ).not.toBe(unkeyed);
    expect(
      storyBriefKey({
        secret: SECRET,
        organizationId: ORG,
        storyIds: ["a", "b"],
        gates: [PRIVATE],
      }),
    ).not.toBe(unkeyed);
    expect(unkeyed).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("briefViewersOf", () => {
  it("gives members who read the same stories through the same gates one key", () => {
    const viewers = viewersOf([
      story("workspace"),
      story("private", { audience: StoryAudience.Gated({ gate: PRIVATE }) }),
    ]);

    expect(keyOf(viewers, "m1")).toStrictEqual(keyOf(viewers, "m2"));
    expect(keyOf(viewers, "m3")).not.toStrictEqual(keyOf(viewers, "m1"));
    expect(
      Array.map(
        Array.filter(viewers, ({ memberId }) => memberId === "m3"),
        ({ stories }) => Array.map(stories, ({ id }) => id),
      ),
    ).toStrictEqual([["workspace"]]);
  });

  it("gives a member who passes an extra gate on a story a key of their own", () => {
    const viewers = viewersOf([story("workspace", { docGates: [SOLO, PRIVATE] })]);

    expect(keyOf(viewers, "m1")).not.toStrictEqual(keyOf(viewers, "m2"));
    expect(keyOf(viewers, "m2")).not.toStrictEqual(keyOf(viewers, "m3"));
    expect(
      Array.map(viewers, ({ memberId, gates }) => ({ memberId, gates: [...gates] })),
    ).toStrictEqual([
      { memberId: "m1", gates: [PRIVATE, SOLO] },
      { memberId: "m2", gates: [PRIVATE] },
      { memberId: "m3", gates: [] },
    ]);
  });

  it("counts a gated source as a gate the reader passes", () => {
    const viewers = viewersOf([
      story("workspace", {
        sources: [
          {
            ref: { kind: "conversation", id: "post-private" },
            gate: Option.some(PRIVATE),
            at: AT,
            moment: Option.none(),
          },
        ],
      }),
    ]);

    expect(keyOf(viewers, "m1")).toStrictEqual(keyOf(viewers, "m2"));
    expect(keyOf(viewers, "m1")).not.toStrictEqual(keyOf(viewers, "m3"));
  });

  it("leaves out members who can't read any story", () => {
    const viewers = viewersOf([
      story("private", { audience: StoryAudience.Gated({ gate: PRIVATE }) }),
    ]);

    expect(Array.map(viewers, ({ memberId }) => memberId)).toStrictEqual(["m1", "m2"]);
  });
});

describe("briefNeedsPrivacy", () => {
  it("keeps model traces private for pair, agent chat and personal material only", () => {
    const viewers = viewersOf([
      story("workspace", { docGates: [SOLO, PRIVATE] }),
      story("private", { audience: StoryAudience.Gated({ gate: PRIVATE }) }),
    ]);

    expect(
      Array.map(viewers, (viewer) => ({
        memberId: viewer.memberId,
        privacy: briefNeedsPrivacy(viewer),
      })),
    ).toStrictEqual([
      { memberId: "m1", privacy: true },
      { memberId: "m2", privacy: false },
      { memberId: "m3", privacy: false },
    ]);
  });
});

describe("readableRefsFor", () => {
  it("lists the stories a member reads and only the sources whose gates they pass", () => {
    const stories = [
      story("workspace", {
        sources: [
          {
            ref: { kind: "conversation", id: "post-open" },
            gate: Option.none(),
            at: AT,
            moment: Option.none(),
          },
          {
            ref: { kind: "decision", id: "decision-private" },
            gate: Option.some(PRIVATE),
            at: AT,
            moment: Option.none(),
          },
        ],
      }),
      story("private", { audience: StoryAudience.Gated({ gate: PRIVATE }) }),
    ];

    const outsider = readableRefsFor({ access: ACCESS, stories, memberId: "m3" });
    const insider = readableRefsFor({ access: ACCESS, stories, memberId: "m2" });

    expect(Array.sort(Array.fromIterable(outsider), Order.string)).toStrictEqual([
      "conversation:post-open",
      "story:workspace",
    ]);
    expect(HashSet.has(insider, "decision:decision-private")).toBe(true);
    expect(HashSet.has(insider, "story:private")).toBe(true);
  });
});
