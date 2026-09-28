import type { CircleDraftChannel, CircleDraftGroupSource, CirclesDraftSource } from "./types";
import { isCuid } from "@paralleldrive/cuid2";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { CirclesDraft } from "./circlesDraft.svelte";

const GENERAL_TEAM_ID = "cgeneralteam0000000000001";

const channel = (id: string, overrides: Partial<CircleDraftChannel> = {}): CircleDraftChannel => ({
  id,
  name: id,
  topic: "",
  purpose: "",
  memberSlackIds: [],
  groupId: null,
  skipReason: null,
  isPrivate: false,
  isGeneral: false,
  decision: overrides.groupId ? "keep" : "skip",
  proposedReason: null,
  ...overrides,
});

const GROUPS: readonly CircleDraftGroupSource[] = [
  {
    id: "group-general",
    name: "General",
    emoji: "🌀",
    isGeneral: true,
    proposedReason: null,
    teamId: GENERAL_TEAM_ID,
  },
  {
    id: "group-eng",
    name: "Engineering",
    emoji: "🛠️",
    isGeneral: false,
    proposedReason: "Build and deploy talk",
    teamId: null,
  },
  {
    id: "group-design",
    name: "Design",
    emoji: "🎨",
    isGeneral: false,
    proposedReason: null,
    teamId: null,
  },
];

const CHANNELS: readonly CircleDraftChannel[] = [
  channel("general", {
    groupId: "group-general",
    memberSlackIds: ["U1", "U2", "U3"],
    isGeneral: true,
  }),
  channel("eng", { groupId: "group-eng", memberSlackIds: ["U1", "U2"] }),
  channel("deploys", { groupId: "group-eng", memberSlackIds: ["U2", "U4"] }),
  channel("design", { groupId: "group-design", memberSlackIds: ["U3"] }),
  channel("random", { skipReason: "empty", memberSlackIds: ["U1"] }),
  channel("old-launch", { skipReason: "archived" }),
];

interface Harness {
  readonly draft: CirclesDraft;
  readonly setSource: (source: CirclesDraftSource) => void;
}

const disposers: Array<() => void> = [];

const mount = (initial: CirclesDraftSource = { groups: GROUPS, channels: CHANNELS }): Harness => {
  const state = $state({ source: initial });
  const created: { draft?: CirclesDraft } = {};

  disposers.push(
    $effect.root(() => {
      created.draft = new CirclesDraft(() => state.source);
    }),
  );
  flushSync();

  const { draft } = created;

  if (draft === undefined) throw new Error("circles draft was not created");

  return {
    draft,
    setSource: (source) => {
      state.source = source;
      flushSync();
    },
  };
};

const groupNamed = (draft: CirclesDraft, key: string) => {
  const group = draft.groups.find((candidate) => candidate.key === key);

  if (group === undefined) throw new Error(`missing group ${key}`);
  return group;
};

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
});

describe("CirclesDraft", () => {
  it("seeds groups, assignments and skipped reasons from the rows", () => {
    const { draft } = mount();

    expect(draft.groups.map(({ key }) => key)).toEqual([
      "group-general",
      "group-eng",
      "group-design",
    ]);
    expect(draft.channelsFor("group-eng").map(({ id }) => id)).toEqual(["eng", "deploys"]);
    expect(draft.skippedByReason).toEqual([
      { reason: "archived", channels: [CHANNELS[5]] },
      { reason: "empty", channels: [CHANNELS[4]] },
    ]);
    expect(draft.dirty).toBe(false);
  });

  it("counts the union of channel members per group", () => {
    const { draft } = mount();

    expect(draft.memberCountFor("group-eng")).toBe(3);
    expect(draft.memberCountFor("group-general")).toBe(3);
  });

  it("builds a confirmation that places every channel exactly once", () => {
    const { draft } = mount();
    const { groups, skippedChannelIds, createdAt } = draft.confirmation;

    expect(Number.isInteger(createdAt)).toBe(true);
    expect(groups.map(({ groupId }) => groupId)).toEqual([
      "group-general",
      "group-eng",
      "group-design",
    ]);
    expect(groups[0]?.target).toEqual({ _tag: "existing", teamId: GENERAL_TEAM_ID });
    expect(groups[1]?.target).toMatchObject({
      _tag: "create",
      slug: "engineering",
      visibility: "public",
    });
    expect(skippedChannelIds).toEqual(["random", "old-launch"]);

    const target = groups[1]?.target;

    if (target?._tag !== "create") throw new Error("expected a create target");
    expect(isCuid(target.teamId)).toBe(true);
    expect(isCuid(target.teamMemberId)).toBe(true);
    expect(draft.confirmation.groups[1]?.target).toEqual(target);
  });

  it("makes create slugs unique within the draft", () => {
    const { draft } = mount();

    draft.rename("group-eng", "Design");
    draft.rename("group-design", "General");

    const slugs = draft.confirmation.groups.flatMap(({ target }) =>
      target._tag === "create" ? [target.slug] : [],
    );

    expect(slugs).toEqual(["design", "general"]);
  });

  it("sends the channels of an unchecked group to skipped", () => {
    const { draft } = mount();

    draft.toggleInclude("group-eng");

    expect(draft.included.map(({ key }) => key)).toEqual(["group-general", "group-design"]);
    expect(draft.confirmation.skippedChannelIds).toEqual([
      "eng",
      "deploys",
      "random",
      "old-launch",
    ]);
  });

  it("keeps the General group locked", () => {
    const { draft } = mount();

    draft.toggleInclude("group-general");
    draft.rename("group-general", "Lobby");
    draft.setEmoji("group-general", "🔥");

    expect(groupNamed(draft, "group-general")).toMatchObject({
      name: "General",
      emoji: "🌀",
      included: true,
    });
  });

  it("shows a private skip reason as the user's own skip", () => {
    const { draft } = mount({
      groups: GROUPS,
      channels: [...CHANNELS, channel("legal", { skipReason: "private", isPrivate: true })],
    });

    expect(draft.skippedByReason.map(({ reason }) => reason)).toEqual([
      "archived",
      "empty",
      "user",
    ]);
  });

  it("removes a channel into skipped with the user reason", () => {
    const { draft } = mount();

    draft.removeChannel("deploys");

    expect(draft.channelsFor("group-eng").map(({ id }) => id)).toEqual(["eng"]);
    expect(draft.skippedByReason.at(-1)).toEqual({ reason: "user", channels: [CHANNELS[2]] });
    expect(draft.memberCountFor("group-eng")).toBe(2);
  });

  it("moves a channel between groups and hides groups left empty", () => {
    const { draft } = mount();

    draft.moveChannel("design", "group-eng");

    expect(draft.channelsFor("group-eng").map(({ id }) => id)).toEqual([
      "eng",
      "deploys",
      "design",
    ]);
    expect(draft.groups.map(({ key }) => key)).toEqual(["group-general", "group-eng"]);
    expect(draft.moveTargetsFor("eng").map(({ key }) => key)).toEqual(["group-general"]);
  });

  it("ignores moves to unknown groups", () => {
    const { draft } = mount();

    draft.moveChannel("eng", "group-missing");

    expect(draft.channelsFor("group-eng").map(({ id }) => id)).toEqual(["eng", "deploys"]);
  });

  it("includes a skipped channel as its own circle", () => {
    const { draft } = mount();

    draft.includeAsOwn("old-launch");

    expect(groupNamed(draft, "own:old-launch")).toMatchObject({
      name: "Old Launch",
      emoji: "💬",
      included: true,
    });
    expect(draft.skipped.map(({ id }) => id)).toEqual(["random"]);

    const own = draft.confirmation.groups.at(-1);

    expect(own?.channelIds).toEqual(["old-launch"]);
    expect(own?.target).toMatchObject({ _tag: "create", slug: "old-launch" });
    expect(isCuid(own?.groupId ?? "")).toBe(true);
  });

  it("reuses the own circle when a channel is included again", () => {
    const { draft } = mount();

    draft.includeAsOwn("random");

    const first = groupNamed(draft, "own:random");

    draft.removeChannel("random");
    draft.includeAsOwn("random");

    expect(draft.groups.filter(({ key }) => key === "own:random")).toEqual([first]);
  });

  it("is invalid while an included circle has a blank name", () => {
    const { draft } = mount();

    draft.rename("group-design", "   ");
    expect(draft.valid).toBe(false);

    draft.toggleInclude("group-design");
    expect(draft.valid).toBe(true);
  });

  it("re-seeds from new rows until the user edits, then keeps the draft", () => {
    const { draft, setSource } = mount({ groups: [], channels: [] });

    expect(draft.groups).toEqual([]);

    setSource({ groups: GROUPS, channels: CHANNELS });
    expect(draft.groups.map(({ key }) => key)).toEqual([
      "group-general",
      "group-eng",
      "group-design",
    ]);

    draft.rename("group-eng", "Platform");
    setSource({
      groups: GROUPS.map((group) => ({ ...group, name: `${group.name} renamed` })),
      channels: CHANNELS,
    });

    expect(groupNamed(draft, "group-eng").name).toBe("Platform");
    expect(groupNamed(draft, "group-design").name).toBe("Design");
    expect(draft.dirty).toBe(true);
  });

  it("re-seeds when the synced row gains groups in place", () => {
    const row = $state<{ groups: CircleDraftGroupSource[]; channels: CircleDraftChannel[] }>({
      groups: [],
      channels: CHANNELS.map((source) => ({ ...source, groupId: null })),
    });
    const created: { draft?: CirclesDraft } = {};

    disposers.push(
      $effect.root(() => {
        created.draft = new CirclesDraft(() => ({ groups: row.groups, channels: row.channels }));
      }),
    );
    flushSync();

    row.groups.push(...GROUPS);
    row.channels.splice(0, row.channels.length, ...CHANNELS);
    flushSync();

    const { draft } = created;

    expect(draft?.groups.map(({ key }) => key)).toEqual([
      "group-general",
      "group-eng",
      "group-design",
    ]);
    expect(draft?.channelsFor("group-eng").map(({ id }) => id)).toEqual(["eng", "deploys"]);
    expect(draft?.skippedByReason.map(({ reason }) => reason)).toEqual(["archived", "empty"]);
  });

  it("keeps generated ids stable across re-seeds", () => {
    const { draft, setSource } = mount();
    const before = draft.confirmation.groups[1]?.target;

    setSource({ groups: [...GROUPS], channels: [...CHANNELS] });

    expect(draft.confirmation.groups[1]?.target).toEqual(before);
  });
});

const FOLDED_CHANNELS: readonly CircleDraftChannel[] = [
  ...CHANNELS,
  channel("sev1-db", { groupId: "group-eng", decision: "fold", proposedReason: "Outage" }),
  channel("incident-api", { groupId: "group-eng", decision: "fold" }),
  channel("rfc-colors", { groupId: "group-design", decision: "fold" }),
];

const foldedIds = (draft: CirclesDraft) =>
  draft.folds.map(({ channel: folded, group }) => [folded.id, group.key]);

describe("CirclesDraft folds", () => {
  it("seeds folds by circle position, then channel name", () => {
    const { draft } = mount({ groups: GROUPS, channels: FOLDED_CHANNELS });

    expect(foldedIds(draft)).toEqual([
      ["incident-api", "group-eng"],
      ["sev1-db", "group-eng"],
      ["rfc-colors", "group-design"],
    ]);
    expect(draft.channelsFor("group-eng").map(({ id }) => id)).toEqual(["eng", "deploys"]);
    expect(draft.skipped.map(({ id }) => id)).toEqual(["random", "old-launch"]);
    expect(draft.included).toHaveLength(3);
  });

  it("confirms folds apart from the circle's own channels", () => {
    const { draft } = mount({ groups: GROUPS, channels: FOLDED_CHANNELS });
    const { groups, folds, skippedChannelIds } = draft.confirmation;

    expect(groups.map(({ groupId, channelIds }) => [groupId, channelIds])).toEqual([
      ["group-general", ["general"]],
      ["group-eng", ["eng", "deploys"]],
      ["group-design", ["design"]],
    ]);
    expect(folds).toEqual([
      { channelId: "incident-api", groupId: "group-eng" },
      { channelId: "sev1-db", groupId: "group-eng" },
      { channelId: "rfc-colors", groupId: "group-design" },
    ]);
    expect(skippedChannelIds).toEqual(["random", "old-launch"]);
  });

  it("folds a channel into its circle and moves the fold to another circle", () => {
    const { draft } = mount();

    expect(draft.foldKeyFor("deploys")).toBe("group-eng");

    draft.foldInto("deploys", "group-eng");

    expect(draft.dirty).toBe(true);
    expect(draft.channelsFor("group-eng").map(({ id }) => id)).toEqual(["eng"]);
    expect(foldedIds(draft)).toEqual([["deploys", "group-eng"]]);
    expect(draft.foldTargetsFor("deploys").map(({ key }) => key)).toEqual([
      "group-general",
      "group-design",
    ]);

    draft.foldInto("deploys", "group-design");

    expect(foldedIds(draft)).toEqual([["deploys", "group-design"]]);
    expect(draft.confirmation.folds).toEqual([{ channelId: "deploys", groupId: "group-design" }]);
  });

  it("refuses to fold a circle's last own channel or the General channel", () => {
    const { draft } = mount();

    expect(draft.foldKeyFor("design")).toBeNull();
    expect(draft.foldKeyFor("general")).toBeNull();

    draft.foldInto("design", "group-design");
    draft.foldInto("general", "group-eng");

    expect(draft.folds).toEqual([]);
    expect(draft.dirty).toBe(false);
    expect(draft.channelsFor("group-design").map(({ id }) => id)).toEqual(["design"]);
    expect(draft.confirmation.groups.map(({ groupId }) => groupId)).toContain("group-design");
  });

  it("stops offering the fold once only one own channel is left", () => {
    const { draft } = mount();

    draft.foldInto("deploys", "group-eng");

    expect(draft.foldKeyFor("eng")).toBeNull();

    draft.foldInto("eng", "group-eng");

    expect(draft.channelsFor("group-eng").map(({ id }) => id)).toEqual(["eng"]);
  });

  it("moves, skips and includes folded channels like any other", () => {
    const { draft } = mount({ groups: GROUPS, channels: FOLDED_CHANNELS });

    draft.moveChannel("sev1-db", "group-design");
    draft.removeChannel("incident-api");
    draft.includeAsOwn("rfc-colors");

    expect(draft.folds).toEqual([]);
    expect(draft.channelsFor("group-design").map(({ id }) => id)).toEqual(["design", "sev1-db"]);
    expect(draft.skipped.map(({ id }) => id)).toContain("incident-api");
    expect(draft.channelsFor("own:rfc-colors").map(({ id }) => id)).toEqual(["rfc-colors"]);
    expect(draft.confirmation.folds).toEqual([]);
  });

  it("keeps a circle whose own channels leave by turning its folds into members", () => {
    const { draft } = mount({ groups: GROUPS, channels: FOLDED_CHANNELS });

    draft.removeChannel("design");

    expect(draft.groups.map(({ key }) => key)).toContain("group-design");
    expect(draft.channelsFor("group-design").map(({ id }) => id)).toEqual(["rfc-colors"]);
    expect(draft.confirmation.folds.map(({ channelId }) => channelId)).toEqual([
      "incident-api",
      "sev1-db",
    ]);
  });

  it("skips the folds of an excluded circle and counts only circles", () => {
    const { draft } = mount({ groups: GROUPS, channels: FOLDED_CHANNELS });

    draft.toggleInclude("group-eng");

    expect(draft.included.map(({ key }) => key)).toEqual(["group-general", "group-design"]);
    expect(draft.confirmation.folds).toEqual([
      { channelId: "rfc-colors", groupId: "group-design" },
    ]);
    expect(draft.confirmation.skippedChannelIds).toEqual([
      "eng",
      "deploys",
      "random",
      "old-launch",
      "sev1-db",
      "incident-api",
    ]);
  });
});
