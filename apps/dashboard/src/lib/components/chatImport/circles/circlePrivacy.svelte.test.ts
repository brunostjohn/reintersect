import type { CircleDraftChannel, CircleDraftGroupSource, CirclesDraftSource } from "./types";
import { isCuid } from "@paralleldrive/cuid2";
import { Option } from "effect";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { sourceNames } from "./circlePrivacy";
import { CirclesDraft } from "./circlesDraft.svelte";

const GENERAL_TEAM_ID = "cgeneralteam0000000000001";

const channel = (id: string, overrides: Partial<CircleDraftChannel> = {}): CircleDraftChannel => ({
  id,
  sourceChannelId: `S-${id}`,
  sourceParentId: null,
  kind: "text",
  name: id,
  categoryName: null,
  postCount: null,
  topic: "",
  purpose: "",
  memberSourceIds: [],
  groupId: null,
  skipReason: null,
  isPrivate: false,
  isGeneral: false,
  decision: overrides.groupId ? "keep" : "skip",
  proposedReason: null,
  needsReview: false,
  membersUnknown: false,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSince: null,
  newestMessageAt: null,
  recentMessageCount: null,
  activeDaysInWindow: null,
  activityProbedAt: null,
  sharedWithTeamIds: [],
  ...overrides,
});

const thread = (id: string, overrides: Partial<CircleDraftChannel> = {}) =>
  channel(id, {
    kind: "privateThread",
    isPrivate: true,
    skipReason: "private",
    decision: "skip",
    ...overrides,
  });

const group = (id: string, overrides: Partial<CircleDraftGroupSource> = {}) => ({
  id,
  name: id,
  emoji: "💬",
  isGeneral: false,
  proposedReason: null,
  teamId: null,
  createVisibility: null,
  ...overrides,
});

const GROUPS: readonly CircleDraftGroupSource[] = [
  group("group-general", { name: "General", isGeneral: true, teamId: GENERAL_TEAM_ID }),
  group("group-eng", { name: "Engineering" }),
  group("group-design", { name: "Design" }),
];

const CHANNELS: readonly CircleDraftChannel[] = [
  channel("general", { groupId: "group-general", isGeneral: true }),
  channel("eng", { groupId: "group-eng", memberSourceIds: ["U1", "U2"] }),
  channel("leads", { groupId: "group-eng", isPrivate: true, memberSourceIds: ["U1"] }),
  channel("design", { groupId: "group-design", memberSourceIds: ["U3"] }),
  channel("hr", { isPrivate: true, skipReason: "user", memberSourceIds: ["U4"] }),
  channel("random", { skipReason: "user" }),
];

const THREADS: readonly CircleDraftChannel[] = [
  thread("hiring", {
    name: "Q4 hiring plan",
    sourceParentId: "S-leads",
    memberSourceIds: ["U1", "U2"],
  }),
  thread("budget", { name: "Offsite budget", sourceParentId: "S-gone" }),
];

const disposers: Array<() => void> = [];

const mount = (source: CirclesDraftSource) => {
  const state = $state({ source });
  const created: { draft?: CirclesDraft } = {};

  disposers.push(
    $effect.root(() => {
      created.draft = new CirclesDraft(() => state.source);
    }),
  );
  flushSync();

  if (created.draft === undefined) throw new Error("circles draft was not created");

  return created.draft;
};

const draftOf = (channels: readonly CircleDraftChannel[] = CHANNELS, groups = GROUPS) =>
  mount({ groups, channels, windowDays: 90 });

const circleView = (draft: CirclesDraft, key: string) =>
  Option.getOrThrow(
    Option.fromNullable(draft.overview.circles.find((circle) => circle.key === key)),
  );

const groupOf = (draft: CirclesDraft, key: string) =>
  draft.overview.confirmation.groups.find(({ groupId }) => groupId === key);

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
});

describe("private sources keep a circle private", () => {
  it("makes a proposed circle with a private channel private and says which channel", () => {
    const draft = draftOf();
    const engineering = circleView(draft, "group-eng");

    expect(engineering.visibility).toBe("private");
    expect(engineering.unwidened.map(({ id }) => id)).toEqual(["leads"]);
    expect(circleView(draft, "group-design").visibility).toBe("public");
    expect(groupOf(draft, "group-eng")).toMatchObject({
      target: { _tag: "create", visibility: "private" },
      widenedChannelIds: [],
    });
  });

  it("counts a private circle's people as those who could read every private channel", () => {
    const draft = draftOf();

    expect(circleView(draft, "group-eng")).toMatchObject({ visibility: "private", people: 1 });

    draft.widen("group-eng");
    flushSync();

    expect(circleView(draft, "group-eng")).toMatchObject({ visibility: "public", people: 2 });
  });

  it("counts a folded private channel as a private source", () => {
    const draft = draftOf([
      ...CHANNELS,
      channel("secret-fold", { groupId: "group-design", decision: "fold", isPrivate: true }),
    ]);

    expect(circleView(draft, "group-design").visibility).toBe("private");
    expect(groupOf(draft, "group-design")).toMatchObject({
      target: { _tag: "create", visibility: "private" },
      widenedChannelIds: [],
    });
  });

  it("widens only on an explicit confirm, as one undo step", () => {
    const draft = draftOf();

    expect(draft.setVisibility("group-eng", "public")).toBe(false);
    expect(draft.widen("group-eng")).toBe(true);
    expect(circleView(draft, "group-eng").visibility).toBe("public");
    expect(groupOf(draft, "group-eng")).toMatchObject({
      target: { _tag: "create", visibility: "public" },
      widenedChannelIds: ["leads"],
    });

    expect(draft.undo()).toBe(true);
    expect(circleView(draft, "group-eng").visibility).toBe("private");
  });

  it("turns a widened circle private again when another private channel joins it", () => {
    const draft = draftOf();

    draft.widen("group-eng");
    draft.bringBack("hr", "group-eng");

    expect(circleView(draft, "group-eng").visibility).toBe("private");
    expect(circleView(draft, "group-eng").unwidened.map(({ id }) => id)).toEqual(["hr"]);
    expect(groupOf(draft, "group-eng")).toMatchObject({
      target: { _tag: "create", visibility: "private" },
      widenedChannelIds: [],
    });
  });

  it("never widens through a merge", () => {
    const draft = draftOf();

    draft.widen("group-eng");
    draft.mergeCircle("group-eng", "group-design");

    expect(circleView(draft, "group-design").visibility).toBe("private");
    expect(groupOf(draft, "group-design")).toMatchObject({
      target: { _tag: "create", visibility: "private" },
      widenedChannelIds: [],
    });
  });

  it("takes a widened proposed circle back to private", () => {
    const draft = draftOf();

    draft.widen("group-eng");

    expect(draft.setVisibility("group-eng", "private")).toBe(true);
    expect(circleView(draft, "group-eng").visibility).toBe("private");
  });

  it("keeps a circle made from a private channel private until it is widened", () => {
    const draft = draftOf();
    const key = Option.getOrThrow(draft.createCircle(["hr"], "People"));

    expect(circleView(draft, key).visibility).toBe("private");
    expect(draft.setVisibility(key, "public")).toBe(false);
    expect(draft.widen(key)).toBe(true);
    expect(groupOf(draft, key)).toMatchObject({
      target: { _tag: "create", visibility: "public" },
      widenedChannelIds: ["hr"],
    });
  });

  it("asks before private channels go into General and sends only what was widened", () => {
    const draft = draftOf();

    draft.moveChannels(["leads"], "group-general");

    expect(circleView(draft, "group-general").visibility).toBe("public");
    expect(Option.isSome(draft.overview.generalToWiden)).toBe(true);
    expect(groupOf(draft, "group-general")).toMatchObject({
      target: { _tag: "existing", teamId: GENERAL_TEAM_ID },
      widenedChannelIds: [],
    });

    draft.widen("group-general");

    expect(Option.isNone(draft.overview.generalToWiden)).toBe(true);
    expect(groupOf(draft, "group-general")?.widenedChannelIds).toEqual(["leads"]);
  });

  it("shows a circle the server created public as widened", () => {
    const draft = draftOf(CHANNELS, [
      group("group-general", { name: "General", isGeneral: true, teamId: GENERAL_TEAM_ID }),
      group("group-eng", { name: "Engineering", createVisibility: "public" }),
      group("group-design", { name: "Design", createVisibility: "private" }),
    ]);

    expect(circleView(draft, "group-eng").visibility).toBe("public");
    expect(circleView(draft, "group-design").visibility).toBe("private");
  });
});

describe("private threads", () => {
  it("keeps threads out of the channels, the left-out lists and search", () => {
    const draft = draftOf([...CHANNELS, ...THREADS]);

    expect(draft.overview.summary.channels).toBe(CHANNELS.length);
    expect(draft.overview.staying.flatMap(({ channels }) => channels.map(({ id }) => id))).toEqual([
      "hr",
      "random",
    ]);
    expect(draft.review.search("hiring")).toEqual([]);
    expect(
      draft.overview.threads.map((entry) => [
        entry.channel.id,
        Option.getOrNull(entry.parent),
        Option.isSome(entry.circle),
      ]),
    ).toEqual([
      ["budget", null, false],
      ["hiring", "#leads", false],
    ]);
  });

  it("leaves threads out of the confirmation by default", () => {
    const draft = draftOf([...CHANNELS, ...THREADS]);
    const { groups, skippedChannelIds } = draft.overview.confirmation;

    expect(groups.flatMap(({ channelIds }) => channelIds)).not.toContain("hiring");
    expect(skippedChannelIds).toEqual(expect.arrayContaining(["hiring", "budget"]));
  });

  it("brings a thread over as its own private circle and undoes it", () => {
    const draft = draftOf([...CHANNELS, ...THREADS]);
    const before = draft.overview.createCount;

    expect(draft.bringThreadOver("hiring")).toBe(true);
    expect(draft.bringThreadOver("hiring")).toBe(false);

    const circle = Option.getOrThrow(
      Option.flatMap(
        Option.fromNullable(draft.overview.threads.find((entry) => entry.channel.id === "hiring")),
        ({ circle: own }) => own,
      ),
    );
    const confirmed = groupOf(draft, circle.key);

    expect(isCuid(circle.key)).toBe(true);
    expect(draft.overview.createCount).toBe(before + 1);
    expect(confirmed).toMatchObject({
      name: "Q4 hiring plan",
      channelIds: ["hiring"],
      target: { _tag: "create", visibility: "private" },
      widenedChannelIds: [],
    });
    expect(draft.overview.confirmation.skippedChannelIds).not.toContain("hiring");
    expect(draft.overview.confirmation.folds.map(({ groupId }) => groupId)).not.toContain(
      circle.key,
    );
    expect(draft.overview.circles.map(({ key }) => key)).not.toContain(circle.key);

    expect(draft.undo()).toBe(true);
    expect(draft.overview.confirmation.skippedChannelIds).toContain("hiring");
    expect(draft.overview.createCount).toBe(before);
  });

  it("leaves a brought-over thread out again", () => {
    const draft = draftOf([...CHANNELS, ...THREADS]);

    draft.bringThreadOver("budget");

    expect(draft.leaveThreadOut("budget")).toBe(true);
    expect(draft.leaveThreadOut("budget")).toBe(false);
    expect(draft.overview.confirmation.skippedChannelIds).toContain("budget");
  });

  it("seeds a thread the server already placed as its own circle", () => {
    const draft = draftOf(
      [...CHANNELS, thread("hiring", { name: "Q4 hiring plan", groupId: "group-thread" })],
      [...GROUPS, group("group-thread", { name: "Q4 hiring plan", createVisibility: "private" })],
    );

    expect(draft.overview.circles.map(({ key }) => key)).not.toContain("group-thread");
    expect(groupOf(draft, "group-thread")).toMatchObject({
      channelIds: ["hiring"],
      target: { _tag: "create", visibility: "private" },
    });
  });
});

describe("sourceNames", () => {
  const more = (count: number) => `${count} more`;

  it("lists up to four names and folds the rest", () => {
    expect(sourceNames({ names: ["#a"], more })).toBe("#a");
    expect(sourceNames({ names: ["#a", "#b"], more })).toBe("#a and #b");
    expect(sourceNames({ names: ["#a", "#b", "#c", "#d"], more })).toBe("#a, #b, #c and #d");
    expect(sourceNames({ names: ["#a", "#b", "#c", "#d", "#e"], more })).toBe(
      "#a, #b, #c and 2 more",
    );
  });
});
