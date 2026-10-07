import type { CircleDraftChannel, CircleDraftGroupSource, CirclesDraftSource } from "./types";
import { isCuid } from "@paralleldrive/cuid2";
import { CHAT_IMPORT_FOLDS_MAX, CHAT_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { Option } from "effect";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { circleKeyOf, DEFAULT_CIRCLE_EMOJI } from "./circleDraftGroup";
import { CirclesDraft } from "./circlesDraft.svelte";
import { largeWorkspace } from "./circlesLargeFixture";
import { connectNote } from "./connectNote";
import { pickerTargets, suggestedTargets } from "./pickerModel";
import { SeededRandom } from "./seededRandom";

const WINDOW_DAYS = 90;

const LONG_AGO = Date.UTC(2020, 0, 1);

const GENERAL_TEAM_ID = "cgeneralteam0000000000001";

const channel = (id: string, overrides: Partial<CircleDraftChannel> = {}): CircleDraftChannel => ({
  id,
  sourceChannelId: id,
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
  group("group-general", {
    name: "General",
    emoji: "🌀",
    isGeneral: true,
    teamId: GENERAL_TEAM_ID,
  }),
  group("group-eng", { name: "Engineering", emoji: "🛠️", proposedReason: "Build and deploy" }),
  group("group-design", { name: "Design", emoji: "🎨" }),
];

const CHANNELS: readonly CircleDraftChannel[] = [
  channel("general", {
    groupId: "group-general",
    memberSourceIds: ["U1", "U2", "U3"],
    isGeneral: true,
  }),
  channel("eng", { groupId: "group-eng", memberSourceIds: ["U1", "U2"] }),
  channel("deploys", { groupId: "group-eng", memberSourceIds: ["U2", "U4"] }),
  channel("design", { groupId: "group-design", memberSourceIds: ["U3"] }),
  channel("random", { skipReason: "empty", memberSourceIds: ["U1"] }),
  channel("old-launch", { skipReason: "archived" }),
];

const FOLDED_CHANNELS: readonly CircleDraftChannel[] = [
  ...CHANNELS,
  channel("sev1-db", { groupId: "group-eng", decision: "fold", proposedReason: "Outage" }),
  channel("incident-api", { groupId: "group-eng", decision: "fold" }),
  channel("rfc-colors", { groupId: "group-design", decision: "fold" }),
];

const source = (channels: readonly CircleDraftChannel[] = CHANNELS, groups = GROUPS) => ({
  groups,
  channels,
  windowDays: WINDOW_DAYS,
});

interface Harness {
  readonly draft: CirclesDraft;
  readonly setSource: (next: CirclesDraftSource) => void;
}

const disposers: Array<() => void> = [];

const mount = (initial: CirclesDraftSource = source()): Harness => {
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
    setSource: (next) => {
      state.source = next;
      flushSync();
    },
  };
};

const ids = (channels: readonly { readonly id: string }[]) => channels.map(({ id }) => id);

const circleKeys = (draft: CirclesDraft) => draft.overview.circles.map(({ key }) => key);

const channelsIn = (draft: CirclesDraft, key: string) => ids(draft.overview.channelsIn(key));

const foldsIn = (draft: CirclesDraft, key: string) => ids(draft.overview.foldsIn(key));

const staying = (draft: CirclesDraft) =>
  draft.overview.staying.map(({ reason, channels }) => [reason, ids(channels)]);

const circleNamed = (draft: CirclesDraft, key: string) =>
  Option.getOrThrow(draft.overview.circle(key));

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
});

describe("CirclesDraft connect notes", () => {
  const SHARED_GROUPS: readonly CircleDraftGroupSource[] = [
    ...GROUPS,
    group("group-partner", { name: "Partner launch" }),
  ];

  const SHARED_CHANNELS: readonly CircleDraftChannel[] = [
    ...CHANNELS,
    channel("ext-partner", { groupId: "group-partner", sharedWithTeamIds: ["TPARTNER"] }),
    channel("ext-vendor", { groupId: "group-eng", sharedWithTeamIds: ["TVENDOR"] }),
    channel("ext-named-only", { groupId: "group-design" }),
  ];

  const sharedDraft = () => mount(source(SHARED_CHANNELS, SHARED_GROUPS)).draft;

  const noteFor = (draft: CirclesDraft, id: string) => connectNote(draft.overview, id);

  it("leaves a shared channel alone in its own circle without a note", () => {
    const draft = sharedDraft();

    expect(noteFor(draft, "ext-partner")).toEqual(Option.none());
    expect(noteFor(draft, "ext-named-only")).toEqual(Option.none());
    expect(noteFor(draft, "eng")).toEqual(Option.none());
  });

  it("notes a shared channel that shares its circle with other channels", () => {
    const draft = sharedDraft();

    expect(noteFor(draft, "ext-vendor")).toEqual(Option.some("shares"));

    draft.moveChannels(["design"], "group-partner");

    expect(noteFor(draft, "ext-partner")).toEqual(Option.some("shares"));

    draft.undo();

    expect(noteFor(draft, "ext-partner")).toEqual(Option.none());
  });

  it("notes a shared channel moved into the General circle", () => {
    const draft = sharedDraft();

    draft.moveChannels(["ext-partner"], "group-general");

    expect(noteFor(draft, "ext-partner")).toEqual(Option.some("shares"));
  });

  it("notes a shared channel that is folded or left in Slack", () => {
    const draft = sharedDraft();

    draft.foldChannel("ext-vendor", "group-eng");
    draft.leaveBehind(["ext-partner"]);

    expect(noteFor(draft, "ext-vendor")).toEqual(Option.some("folded"));
    expect(noteFor(draft, "ext-partner")).toEqual(Option.some("left"));
  });

  it("notes a shared channel whose circle is left out", () => {
    const draft = sharedDraft();

    draft.setIncluded("group-partner", false);

    expect(noteFor(draft, "ext-partner")).toEqual(Option.some("left"));
  });

  it("leaves Connect choices out of the circles confirmation", () => {
    const draft = sharedDraft();

    expect(draft.overview.confirmation).not.toHaveProperty("reconnectChannelIds");
  });
});

describe("CirclesDraft seeding", () => {
  it("seeds circles, placements and the channels left in Slack", () => {
    const { draft } = mount();

    expect(circleKeys(draft)).toEqual(["group-general", "group-eng", "group-design"]);
    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "eng"]);
    expect(draft.overview.placementOf("eng")).toEqual(
      Option.some({ kind: "circle", key: "group-eng" }),
    );
    expect(staying(draft)).toEqual([
      ["archived", ["old-launch"]],
      ["empty", ["random"]],
    ]);
    expect(draft.dirty).toBe(false);
    expect(draft.undo()).toBe(false);
  });

  it("counts people per circle and summarises the draft", () => {
    const { draft } = mount();

    expect(draft.overview.peopleIn("group-eng")).toBe(3);
    expect(draft.overview.peopleIn("group-general")).toBe(3);
    expect(draft.overview.circles.map(({ people }) => people)).toEqual([3, 3, 1]);
    expect(draft.overview.summary).toEqual({
      channels: 6,
      circles: 2,
      conversations: 0,
      staying: 2,
      stayingByReason: { archived: 1, empty: 1, botFeed: 0, inactive: 0, user: 0 },
    });
    expect(draft.overview.createCount).toBe(2);
  });

  it("orders circles by General, then size, then name", () => {
    const { draft } = mount(
      source(
        [...CHANNELS, channel("brand", { groupId: "group-alpha" })],
        [...GROUPS, group("group-alpha", { name: "Alpha" })],
      ),
    );

    expect(circleKeys(draft)).toEqual([
      "group-general",
      "group-eng",
      "group-alpha",
      "group-design",
    ]);
  });

  it("shows a private skip reason as the reviewer's own", () => {
    const { draft } = mount(
      source([...CHANNELS, channel("legal", { skipReason: "private", isPrivate: true })]),
    );

    expect(staying(draft).map(([reason]) => reason)).toEqual(["archived", "empty", "user"]);
  });

  it("turns a fold whose circle has no channels of its own into a channel", () => {
    const { draft } = mount(
      source(
        [...CHANNELS, channel("incident-solo", { groupId: "group-solo", decision: "fold" })],
        [...GROUPS, group("group-solo")],
      ),
    );

    expect(channelsIn(draft, "group-solo")).toEqual(["incident-solo"]);
    expect(draft.overview.folds).toEqual([]);
  });

  it("re-seeds from new rows until the first edit, then keeps the draft", () => {
    const { draft, setSource } = mount(source([], []));

    expect(circleKeys(draft)).toEqual([]);

    setSource(source());
    expect(circleKeys(draft)).toEqual(["group-general", "group-eng", "group-design"]);

    draft.rename("group-eng", "Platform");
    setSource(
      source(
        CHANNELS,
        GROUPS.map((seed) => ({ ...seed, name: `${seed.name} renamed` })),
      ),
    );

    expect(circleNamed(draft, "group-eng").name).toBe("Platform");
    expect(circleNamed(draft, "group-design").name).toBe("Design");
    expect(draft.dirty).toBe(true);
  });

  it("keeps placements across syncs after the first edit and places new channels", () => {
    const { draft, setSource } = mount();

    draft.moveChannels(["design"], "group-eng");
    setSource(
      source([
        ...CHANNELS.filter(({ id }) => id !== "old-launch"),
        channel("brand-new", { groupId: "group-design" }),
        channel("lost", { groupId: "group-gone" }),
      ]),
    );

    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "design", "eng"]);
    expect(channelsIn(draft, "group-design")).toEqual(["brand-new"]);
    expect(staying(draft)).toEqual([
      ["empty", ["random"]],
      ["user", ["lost"]],
    ]);
    expect(draft.undo()).toBe(true);
    expect(channelsIn(draft, "group-design")).toEqual(["brand-new", "design"]);
  });

  it("re-seeds when the synced row gains groups in place", () => {
    const row = $state<{ groups: CircleDraftGroupSource[]; channels: CircleDraftChannel[] }>({
      groups: [],
      channels: CHANNELS.map((seed) => ({ ...seed, groupId: null })),
    });
    const created: { draft?: CirclesDraft } = {};

    disposers.push(
      $effect.root(() => {
        created.draft = new CirclesDraft(() => ({
          groups: row.groups,
          channels: row.channels,
          windowDays: WINDOW_DAYS,
        }));
      }),
    );
    flushSync();

    row.groups.push(...GROUPS);
    row.channels.splice(0, row.channels.length, ...CHANNELS);
    flushSync();

    const { draft } = created;

    if (draft === undefined) throw new Error("circles draft was not created");

    expect(circleKeys(draft)).toEqual(["group-general", "group-eng", "group-design"]);
    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "eng"]);
    expect(staying(draft).map(([reason]) => reason)).toEqual(["archived", "empty"]);
  });
});

describe("CirclesDraft confirmation", () => {
  it("places every channel exactly once", () => {
    const { draft } = mount();
    const { groups, folds, skippedChannelIds, createdAt } = draft.overview.confirmation;

    expect(Number.isInteger(createdAt)).toBe(true);
    expect(groups.map(({ groupId, channelIds }) => [groupId, channelIds])).toEqual([
      ["group-general", ["general"]],
      ["group-eng", ["deploys", "eng"]],
      ["group-design", ["design"]],
    ]);
    expect(groups[0]?.target).toEqual({ _tag: "existing", teamId: GENERAL_TEAM_ID });
    expect(groups[1]?.target).toEqual({
      _tag: "create",
      slug: "engineering",
      visibility: "public",
    });
    expect(folds).toEqual([]);
    expect(skippedChannelIds).toEqual(["random", "old-launch"]);
  });

  it("makes create slugs unique within the draft", () => {
    const { draft } = mount();

    draft.rename("group-eng", "Design");
    draft.rename("group-design", "General");

    expect(
      draft.overview.confirmation.groups.flatMap(({ target }) =>
        target._tag === "create" ? [target.slug] : [],
      ),
    ).toEqual(["design", "general"]);
  });

  it("confirms folds apart from the circle's own channels", () => {
    const { draft } = mount(source(FOLDED_CHANNELS));
    const { groups, folds, skippedChannelIds } = draft.overview.confirmation;

    expect(groups.map(({ groupId, channelIds }) => [groupId, channelIds])).toEqual([
      ["group-general", ["general"]],
      ["group-eng", ["deploys", "eng"]],
      ["group-design", ["design"]],
    ]);
    expect(folds).toEqual([
      { channelId: "incident-api", groupId: "group-eng" },
      { channelId: "sev1-db", groupId: "group-eng" },
      { channelId: "rfc-colors", groupId: "group-design" },
    ]);
    expect(skippedChannelIds).toEqual(["random", "old-launch"]);
    expect(draft.overview.summary.conversations).toBe(3);
  });

  it("drops a merged circle and sends its channels and folds to the target", () => {
    const { draft } = mount(source(FOLDED_CHANNELS));

    draft.mergeCircle("group-design", "group-eng");

    const { groups, folds } = draft.overview.confirmation;

    expect(groups.map(({ groupId, channelIds }) => [groupId, channelIds])).toEqual([
      ["group-general", ["general"]],
      ["group-eng", ["deploys", "design", "eng"]],
    ]);
    expect(folds.map(({ channelId, groupId }) => [channelId, groupId])).toEqual([
      ["incident-api", "group-eng"],
      ["rfc-colors", "group-eng"],
      ["sev1-db", "group-eng"],
    ]);
  });

  it("creates new circles with a fresh id and a create target", () => {
    const { draft } = mount();
    const key = Option.getOrThrow(draft.createCircle(["deploys", "design"], "Platform"));
    const created = draft.overview.confirmation.groups.find(({ groupId }) => groupId === key);

    expect(isCuid(key)).toBe(true);
    expect(created).toEqual({
      groupId: key,
      name: "Platform",
      emoji: DEFAULT_CIRCLE_EMOJI,
      channelIds: ["deploys", "design"],
      target: { _tag: "create", slug: "platform", visibility: "public" },
      widenedChannelIds: [],
    });
    expect(draft.overview.confirmation.groups.map(({ groupId }) => groupId)).not.toContain(
      "group-design",
    );
  });

  it("places brought-back channels and skips everything in an excluded circle", () => {
    const { draft } = mount();

    draft.bringBack("old-launch", "group-design");
    draft.setIncluded("group-eng", false);

    const { groups, skippedChannelIds } = draft.overview.confirmation;

    expect(groups.map(({ groupId, channelIds }) => [groupId, channelIds])).toEqual([
      ["group-general", ["general"]],
      ["group-design", ["design", "old-launch"]],
    ]);
    expect(skippedChannelIds).toEqual(["eng", "deploys", "random"]);
    expect(draft.overview.summary.stayingByReason.user).toBe(2);
    expect(staying(draft)).toEqual([
      ["empty", ["random"]],
      ["user", ["deploys", "eng"]],
    ]);
  });

  it("is invalid while an included circle has a blank name", () => {
    const { draft } = mount();

    draft.rename("group-design", "   ");
    expect(draft.overview.valid).toBe(false);

    draft.setIncluded("group-design", false);
    expect(draft.overview.valid).toBe(true);
  });

  it("keeps the confirmed targets stable across re-seeds", () => {
    const { draft, setSource } = mount();
    const before = draft.overview.confirmation.groups;

    setSource(source([...CHANNELS], [...GROUPS]));

    expect(draft.overview.confirmation.groups).toEqual(before);
  });
});

describe("CirclesDraft moves and undo", () => {
  it("moves channels in bulk and undoes the whole move", () => {
    const { draft } = mount();

    expect(draft.moveChannels(["design", "random", "missing"], "group-eng")).toBe(true);
    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "design", "eng", "random"]);
    expect(circleKeys(draft)).toEqual(["group-general", "group-eng"]);
    expect(staying(draft)).toEqual([["archived", ["old-launch"]]]);

    expect(draft.undo()).toBe(true);
    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "eng"]);
    expect(channelsIn(draft, "group-design")).toEqual(["design"]);
    expect(staying(draft).map(([reason]) => reason)).toEqual(["archived", "empty"]);
    expect(draft.undo()).toBe(false);
  });

  it("ignores moves that change nothing without spending the undo", () => {
    const { draft } = mount();

    expect(draft.moveChannels(["eng"], "group-missing")).toBe(false);
    expect(draft.moveChannels(["eng"], "group-eng")).toBe(false);
    expect(draft.undo()).toBe(false);
    expect(draft.dirty).toBe(false);
  });

  it("folds a channel and refuses the last own channel or the general channel", () => {
    const { draft } = mount();

    expect(draft.canFold("deploys", "group-eng")).toBe(true);
    expect(draft.foldChannel("deploys", "group-eng")).toBe(true);
    expect(channelsIn(draft, "group-eng")).toEqual(["eng"]);
    expect(foldsIn(draft, "group-eng")).toEqual(["deploys"]);
    expect(draft.overview.folds.map(({ circle, channels }) => [circle.key, ids(channels)])).toEqual(
      [["group-eng", ["deploys"]]],
    );

    expect(draft.canFold("eng", "group-eng")).toBe(false);
    expect(draft.foldChannel("eng", "group-eng")).toBe(false);
    expect(draft.canFold("general", "group-eng")).toBe(false);
    expect(draft.foldChannel("deploys", "group-design")).toBe(true);
    expect(draft.overview.confirmation.folds).toEqual([
      { channelId: "deploys", groupId: "group-design" },
    ]);
  });

  it("turns a circle's folds into channels when its last own channel leaves", () => {
    const { draft } = mount(source(FOLDED_CHANNELS));

    draft.leaveBehind(["design"]);

    expect(channelsIn(draft, "group-design")).toEqual(["rfc-colors"]);
    expect(foldsIn(draft, "group-design")).toEqual([]);

    draft.undo();

    expect(channelsIn(draft, "group-design")).toEqual(["design"]);
    expect(foldsIn(draft, "group-design")).toEqual(["rfc-colors"]);
  });

  it("leaves channels in Slack as the reviewer's choice unless the proposal said why", () => {
    const { draft } = mount(
      source([...CHANNELS, channel("github", { skipReason: "botFeed", botNames: ["GitHub"] })]),
    );

    draft.bringBack("github");
    draft.leaveBehind(["eng", "github"]);

    expect(staying(draft)).toEqual([
      ["archived", ["old-launch"]],
      ["empty", ["random"]],
      ["botFeed", ["github"]],
      ["user", ["eng"]],
    ]);
    expect(draft.review.evidenceFor("eng")).toEqual({ kind: "user" });
  });
});

describe("CirclesDraft bring back", () => {
  it("returns a channel to the circle the proposal gave it", () => {
    const { draft } = mount(source(FOLDED_CHANNELS));

    draft.leaveBehind(["eng", "sev1-db"]);
    draft.bringBack("eng");
    draft.bringBack("sev1-db");

    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "eng"]);
    expect(foldsIn(draft, "group-eng")).toEqual(["incident-api", "sev1-db"]);
  });

  it("picks the circle sharing the most people, then General", () => {
    const { draft } = mount(
      source([
        ...CHANNELS,
        channel("github", { skipReason: "botFeed", memberSourceIds: ["U2", "U4"] }),
        channel("lonely", { skipReason: "inactive", memberSourceIds: ["U9"] }),
      ]),
    );

    draft.bringBack("github");
    draft.bringBack("lonely");

    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "eng", "github"]);
    expect(channelsIn(draft, "group-general")).toEqual(["general", "lonely"]);
  });

  it("brings a channel into the circle the reviewer chose", () => {
    const { draft } = mount();

    draft.bringBack("old-launch", "group-design");

    expect(channelsIn(draft, "group-design")).toEqual(["design", "old-launch"]);
  });

  it("brings a channel back as its own circle when no circle exists", () => {
    const { draft } = mount(source([channel("old-launch", { skipReason: "archived" })], []));

    expect(draft.bringBack("old-launch")).toBe(true);
    expect(draft.overview.circles.map(({ name, emoji }) => [name, emoji])).toEqual([
      ["Old Launch", DEFAULT_CIRCLE_EMOJI],
    ]);
  });
});

describe("CirclesDraft circles", () => {
  it("creates a circle from a selection and undoes it", () => {
    const { draft } = mount();
    const key = Option.getOrThrow(draft.createCircle(["deploys", "design"], "Platform"));

    expect(circleNamed(draft, key)).toMatchObject({
      name: "Platform",
      emoji: DEFAULT_CIRCLE_EMOJI,
      included: true,
      isGeneral: false,
    });
    expect(channelsIn(draft, key)).toEqual(["deploys", "design"]);
    expect(circleKeys(draft)).not.toContain("group-design");

    draft.undo();

    expect(Option.isNone(draft.overview.circle(key))).toBe(true);
    expect(channelsIn(draft, "group-design")).toEqual(["design"]);
  });

  it("names a new circle after its first channel when the name is blank", () => {
    const { draft } = mount();

    expect(Option.isNone(draft.createCircle(["missing"], "Nothing"))).toBe(true);

    const key = Option.getOrThrow(draft.createCircle(["old-launch"], "  "));

    expect(circleNamed(draft, key).name).toBe("Old Launch");
  });

  it("merges a circle into another and undoes the merge", () => {
    const { draft } = mount(source(FOLDED_CHANNELS));

    expect(draft.mergeCircle("group-design", "group-eng")).toBe(true);
    expect(Option.isNone(draft.overview.circle("group-design"))).toBe(true);
    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "design", "eng"]);

    draft.undo();

    expect(circleNamed(draft, "group-design").name).toBe("Design");
    expect(channelsIn(draft, "group-design")).toEqual(["design"]);
    expect(foldsIn(draft, "group-design")).toEqual(["rfc-colors"]);
    expect(draft.overview.confirmation.groups.map(({ groupId }) => groupId)).toEqual([
      "group-general",
      "group-eng",
      "group-design",
    ]);
  });

  it("never merges General away or a circle into itself", () => {
    const { draft } = mount();

    expect(draft.mergeCircle("group-general", "group-eng")).toBe(false);
    expect(draft.mergeCircle("group-eng", "group-eng")).toBe(false);
    expect(draft.mergeCircle("group-eng", "group-missing")).toBe(false);
    expect(draft.undo()).toBe(false);
  });

  it("excludes and re-includes a circle but never General", () => {
    const { draft } = mount();

    expect(draft.setIncluded("group-general", false)).toBe(false);
    expect(draft.setIncluded("group-eng", false)).toBe(true);
    expect(draft.overview.createCount).toBe(1);

    draft.undo();

    expect(circleNamed(draft, "group-eng").included).toBe(true);
    expect(draft.overview.createCount).toBe(2);
  });

  it("keeps General locked", () => {
    const { draft } = mount();

    draft.rename("group-general", "Lobby");
    draft.setEmoji("group-general", "🔥");

    expect(circleNamed(draft, "group-general")).toMatchObject({
      name: "General",
      emoji: "🌀",
      included: true,
    });
  });

  it("keeps renames and emoji out of the undo", () => {
    const { draft } = mount();

    draft.moveChannels(["design"], "group-eng");
    draft.rename("group-eng", "Platform");
    draft.setEmoji("group-eng", "🚀");

    expect(draft.undo()).toBe(true);

    expect(circleNamed(draft, "group-eng")).toMatchObject({ name: "Platform", emoji: "🚀" });
    expect(channelsIn(draft, "group-design")).toEqual(["design"]);
  });

  it("resets to the proposal and undoes the reset", () => {
    const { draft } = mount();
    const proposed = draft.overview.confirmation;

    draft.rename("group-eng", "Platform");
    draft.mergeCircle("group-design", "group-eng");
    const key = Option.getOrThrow(draft.createCircle(["random"], "Social"));

    draft.resetToProposal();

    expect(draft.overview.confirmation.groups).toEqual(proposed.groups);
    expect(draft.overview.confirmation.skippedChannelIds).toEqual(proposed.skippedChannelIds);
    expect(Option.isNone(draft.overview.circle(key))).toBe(true);

    draft.undo();

    expect(circleNamed(draft, "group-eng").name).toBe("Platform");
    expect(channelsIn(draft, key)).toEqual(["random"]);
    expect(Option.isNone(draft.overview.circle("group-design"))).toBe(true);
  });

  it("counts the included circles still missing a name", () => {
    const { draft } = mount();

    draft.rename("group-eng", "  ");
    draft.rename("group-design", "");

    expect(draft.overview.unnamed).toBe(2);
    expect(draft.overview.valid).toBe(false);

    draft.setIncluded("group-design", false);
    draft.rename("group-eng", "Platform");

    expect(draft.overview.unnamed).toBe(0);
    expect(draft.overview.valid).toBe(true);
  });
});

const REVIEW_CHANNELS: readonly CircleDraftChannel[] = [
  ...CHANNELS,
  channel("alpha", {
    groupId: "group-eng",
    needsReview: true,
    memberSourceIds: ["U1", "U2", "U5", "U6"],
    recentMessageCount: 10,
  }),
  channel("beta", { groupId: "group-design", needsReview: true, memberSourceIds: ["U3", "U7"] }),
  channel("gamma", {
    groupId: "group-eng",
    needsReview: true,
    memberSourceIds: ["U1", "U8"],
    recentMessageCount: 20,
  }),
  channel("delta", { skipReason: "inactive", needsReview: true, memberSourceIds: ["U1"] }),
];

describe("CirclesDraft worth a look", () => {
  it("orders flagged channels by people times activity, then name", () => {
    const { draft } = mount(source(REVIEW_CHANNELS));

    expect(ids(draft.review.worthALook.top)).toEqual(["alpha", "gamma", "beta"]);
    expect(draft.review.worthALook.total).toBe(3);
    expect(draft.review.isFlagged("alpha")).toBe(true);
    expect(draft.review.isFlagged("eng")).toBe(false);
  });

  it("drops channels marked as looking right, moved, or in an excluded circle", () => {
    const { draft } = mount(source(REVIEW_CHANNELS));

    draft.review.acceptLooksRight("gamma");
    expect(ids(draft.review.worthALook.all)).toEqual(["alpha", "beta"]);

    draft.moveChannels(["alpha"], "group-design");
    expect(ids(draft.review.worthALook.all)).toEqual(["beta"]);

    draft.undo();
    expect(ids(draft.review.worthALook.all)).toEqual(["alpha", "beta"]);

    draft.setIncluded("group-design", false);
    expect(ids(draft.review.worthALook.all)).toEqual(["alpha"]);
  });

  it("keeps looks right when undoing an unrelated edit", () => {
    const { draft } = mount(source(REVIEW_CHANNELS));

    draft.moveChannels(["design"], "group-eng");
    draft.review.acceptLooksRight("gamma");
    draft.undo();

    expect(ids(draft.review.worthALook.all)).toEqual(["alpha", "beta"]);
  });

  it("shows the top 25 and counts the rest", () => {
    const flagged = Array.from({ length: 30 }, (_, index) =>
      channel(`flagged-${String(index).padStart(2, "0")}`, {
        groupId: "group-eng",
        needsReview: true,
        memberSourceIds: ["U1"],
      }),
    );
    const { draft } = mount(source([...CHANNELS, ...flagged]));

    expect(draft.review.worthALook.top).toHaveLength(25);
    expect(draft.review.worthALook.all).toHaveLength(30);
    expect(draft.review.worthALook.total).toBe(30);
  });
});

const SEARCH_CHANNELS: readonly CircleDraftChannel[] = [
  ...CHANNELS,
  channel("platform-api", { groupId: "group-eng" }),
  channel("api-gateway", { groupId: "group-eng", decision: "fold" }),
  channel("old-platform", { skipReason: "archived" }),
];

describe("CirclesDraft search", () => {
  it("ranks prefix matches first across every destination", () => {
    const { draft } = mount(source(SEARCH_CHANNELS));

    expect(
      draft.review.search("PLAT").map(({ channel: found, placement }) => [found.id, placement]),
    ).toEqual([
      ["platform-api", { kind: "circle", key: "group-eng" }],
      ["old-platform", { kind: "skipped", reason: "archived" }],
    ]);
    expect(ids(draft.review.search("#api").map(({ channel: found }) => found))).toEqual([
      "api-gateway",
      "platform-api",
    ]);
    expect(draft.review.search("  #  ")).toEqual([]);
  });

  it("keeps the selection while searching and editing", () => {
    const { draft } = mount();

    draft.selection.selectMany(["eng", "design"]);
    draft.review.search("e");
    draft.selection.toggle("random");
    draft.selection.toggle("eng");

    expect([...draft.selection.selected]).toEqual(["design", "random"]);
    expect(draft.selection.has("design")).toBe(true);

    draft.moveChannels(draft.selection.selected, "group-eng");
    draft.selection.clear();

    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "design", "eng", "random"]);
    expect(draft.selection.size).toBe(0);
  });
});

describe("CirclesDraft evidence", () => {
  it("explains placed channels by shared people or a name prefix", () => {
    const { draft } = mount(
      source([
        ...CHANNELS,
        channel("platform-api", { groupId: "group-design", memberSourceIds: ["U7"] }),
        channel("platform-web", { groupId: "group-design", memberSourceIds: ["U8"] }),
      ]),
    );

    expect(draft.review.evidenceFor("eng")).toEqual({
      kind: "sharedPeople",
      shared: 1,
      total: 2,
      circleKey: "group-eng",
    });
    expect(draft.review.evidenceFor("platform-api")).toEqual({
      kind: "namePrefix",
      prefix: "platform",
    });
    expect(draft.review.evidenceFor("design")).toEqual({ kind: "none" });
    expect(draft.review.evidenceFor("missing")).toEqual({ kind: "none" });
  });

  it("says a channel alone in its circle becomes its own circle", () => {
    const { draft } = mount();

    expect(channelsIn(draft, "group-design")).toEqual(["design"]);
    expect(draft.review.evidenceFor("design")).toEqual({ kind: "ownCircle" });

    draft.placeInto(["eng"], "group-design");

    expect(draft.review.evidenceFor("design")).toEqual({ kind: "none" });
  });

  it("names Slack's channel for everyone and never calls General a circle of its own", () => {
    const { draft } = mount();

    expect(channelsIn(draft, "group-general")).toEqual(["general"]);
    expect(draft.review.evidenceFor("general")).toEqual({ kind: "everyoneChannel" });

    draft.placeInto(["design"], "group-general");
    draft.leaveBehind(["general"]);

    expect(channelsIn(draft, "group-general")).toEqual(["design"]);
    expect(draft.review.evidenceFor("design")).not.toEqual({ kind: "ownCircle" });
  });

  it("explains channels left in Slack from their evidence", () => {
    const { draft } = mount(
      source([
        ...CHANNELS,
        channel("github", { skipReason: "botFeed", botNames: ["GitHub", "Sentry"] }),
        channel("old-proj", {
          skipReason: "inactive",
          newestMessageAt: Date.UTC(2026, 2, 14),
          activityCoveredSince: LONG_AGO,
        }),
        channel("silent", { skipReason: "inactive", activityCoveredSince: LONG_AGO }),
      ]),
    );

    expect(draft.review.evidenceFor("github")).toEqual({
      kind: "apps",
      names: ["GitHub", "Sentry"],
    });
    expect(draft.review.evidenceFor("old-proj")).toEqual({
      kind: "lastMessage",
      at: Date.UTC(2026, 2, 14),
    });
    expect(draft.review.evidenceFor("silent")).toEqual({
      kind: "noMessagesSince",
      since: LONG_AGO,
    });
    expect(draft.review.evidenceFor("old-launch")).toEqual({ kind: "archived" });
    expect(draft.review.evidenceFor("random")).toEqual({ kind: "empty" });

    draft.setIncluded("group-eng", false);

    expect(draft.review.evidenceFor("eng")).toEqual({ kind: "user" });
  });
});

const SUGGESTED_CHANNELS: readonly CircleDraftChannel[] = [
  channel("quiet-one", {
    groupId: "group-eng",
    recentMessageCount: 0,
    activityCoveredSince: LONG_AGO,
  }),
  channel("ci-bot", {
    groupId: "group-design",
    sampledMessageCount: 50,
    botMessageCount: 48,
    humanAuthorCount: 1,
    botNames: ["CircleCI"],
  }),
  channel("chatty-alerts", {
    groupId: "group-design",
    sampledMessageCount: 50,
    botMessageCount: 48,
    humanAuthorCount: 3,
  }),
  channel("lobby", {
    groupId: "group-general",
    recentMessageCount: 0,
    activityCoveredSince: LONG_AGO,
  }),
];

const SUGGESTION_CHANNELS: readonly CircleDraftChannel[] = [...CHANNELS, ...SUGGESTED_CHANNELS];

describe("CirclesDraft live suggestions", () => {
  it("suggests proven inactive channels and feeds still where the proposal put them", () => {
    const { draft } = mount(source(SUGGESTION_CHANNELS));

    expect(ids(draft.review.suggestions.inactive)).toEqual(["lobby", "quiet-one"]);
    expect(ids(draft.review.suggestions.feeds)).toEqual(["ci-bot"]);

    draft.moveChannels(["lobby"], "group-eng");

    expect(ids(draft.review.suggestions.inactive)).toEqual(["quiet-one"]);
  });

  it("leaves accepted suggestions in Slack with their reason and undoes it", () => {
    const { draft } = mount(source(SUGGESTION_CHANNELS));

    expect(draft.acceptSuggestions()).toBe(true);
    expect(staying(draft)).toEqual([
      ["archived", ["old-launch"]],
      ["empty", ["random"]],
      ["botFeed", ["ci-bot"]],
      ["inactive", ["lobby", "quiet-one"]],
    ]);
    expect(draft.review.suggestions).toEqual({ inactive: [], feeds: [], people: [] });

    draft.undo();

    expect(ids(draft.review.suggestions.feeds)).toEqual(["ci-bot"]);
  });

  it("never suggests leaving a conversation behind for being inactive", () => {
    const { draft } = mount(source(SUGGESTION_CHANNELS));
    const key = Option.getOrThrow(
      Option.flatMap(draft.overview.placementOf("quiet-one"), circleKeyOf),
    );

    expect(draft.foldChannel("quiet-one", key)).toBe(true);
    expect(ids(draft.review.suggestions.inactive)).toEqual(["lobby"]);
  });

  it("dismisses suggestions without touching the draft", () => {
    const { draft } = mount(source(SUGGESTION_CHANNELS));

    draft.review.dismissSuggestions();

    expect(draft.review.suggestions).toEqual({ inactive: [], feeds: [], people: [] });
    expect(draft.undo()).toBe(false);
  });

  it("picks up evidence that arrives after the first edit", () => {
    const { draft, setSource } = mount();

    draft.rename("group-eng", "Platform");
    setSource(
      source(
        CHANNELS.map((seed) =>
          seed.id === "deploys"
            ? { ...seed, recentMessageCount: 0, activityCoveredSince: LONG_AGO }
            : seed,
        ),
      ),
    );

    expect(ids(draft.review.suggestions.inactive)).toEqual(["deploys"]);
  });
});

describe("CirclesDraft reset", () => {
  it("returns the review list and the suggestions to the proposal, and undoes both", () => {
    const { draft } = mount(source([...REVIEW_CHANNELS, ...SUGGESTED_CHANNELS]));

    draft.review.acceptLooksRight("gamma");
    draft.review.dismissSuggestions();
    draft.moveChannels(["design"], "group-eng");

    expect(ids(draft.review.worthALook.all)).toEqual(["alpha", "beta"]);
    expect(draft.review.suggestions).toEqual({ inactive: [], feeds: [], people: [] });

    draft.resetToProposal();

    expect(ids(draft.review.worthALook.all)).toEqual(["alpha", "gamma", "beta"]);
    expect(ids(draft.review.suggestions.inactive)).toEqual(["lobby", "quiet-one"]);
    expect(ids(draft.review.suggestions.feeds)).toEqual(["ci-bot"]);
    expect(channelsIn(draft, "group-design")).toContain("design");

    draft.undo();

    expect(ids(draft.review.worthALook.all)).toEqual(["alpha", "beta"]);
    expect(draft.review.suggestions).toEqual({ inactive: [], feeds: [], people: [] });
    expect(channelsIn(draft, "group-eng")).toContain("design");
  });
});

const WRITTEN_IN = { sampledMessageCount: 40, botMessageCount: 4, humanAuthorCount: 6 } as const;

const PEOPLE_CHANNELS: readonly CircleDraftChannel[] = [
  ...CHANNELS,
  channel("eng-help", { skipReason: "botFeed", memberSourceIds: ["U1", "U2"], ...WRITTEN_IN }),
  channel("standup", { skipReason: "botFeed", memberSourceIds: ["U9"], ...WRITTEN_IN }),
  channel("ci", {
    skipReason: "botFeed",
    sampledMessageCount: 40,
    botMessageCount: 40,
    humanAuthorCount: 0,
    botNames: ["CircleCI"],
  }),
  channel("unprobed-feed", { skipReason: "botFeed" }),
  channel("old-chat", { skipReason: "inactive", ...WRITTEN_IN }),
];

describe("CirclesDraft people channels left out as feeds", () => {
  it("lists feeds the proposal left out that people turned out to write in", () => {
    const { draft } = mount(source(PEOPLE_CHANNELS));

    expect(ids(draft.review.suggestions.people)).toEqual(["eng-help", "standup"]);
    expect(draft.review.evidenceFor("eng-help")).toEqual({ kind: "people" });
    expect(draft.review.evidenceFor("ci")).toEqual({ kind: "apps", names: ["CircleCI"] });

    draft.bringBack("eng-help");
    expect(ids(draft.review.suggestions.people)).toEqual(["standup"]);

    draft.leaveBehind(["eng-help"]);
    expect(ids(draft.review.suggestions.people)).toEqual(["eng-help", "standup"]);
  });

  it("brings them all back to their best fit as one undo step", () => {
    const { draft } = mount(source(PEOPLE_CHANNELS));

    expect(draft.bringBackPeople()).toBe(true);
    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "eng", "eng-help"]);
    expect(channelsIn(draft, "group-general")).toEqual(["general", "standup"]);
    expect(draft.review.suggestions.people).toEqual([]);

    expect(draft.undo()).toBe(true);
    expect(ids(draft.review.suggestions.people)).toEqual(["eng-help", "standup"]);
    expect(staying(draft)).toContainEqual([
      "botFeed",
      ["ci", "eng-help", "standup", "unprobed-feed"],
    ]);
    expect(draft.undo()).toBe(false);
  });

  it("never brings them back without being asked", () => {
    const { draft } = mount(source(PEOPLE_CHANNELS));

    expect(draft.acceptSuggestions()).toBe(false);
    expect(draft.overview.summary.stayingByReason.botFeed).toBe(4);
    expect(draft.dirty).toBe(false);
  });

  it("dismisses them without touching the draft, until a reset", () => {
    const { draft } = mount(source(PEOPLE_CHANNELS));

    draft.review.dismissPeople();

    expect(draft.review.suggestions.people).toEqual([]);
    expect(draft.overview.summary.stayingByReason.botFeed).toBe(4);
    expect(draft.undo()).toBe(false);
    expect(draft.bringBackPeople()).toBe(false);

    draft.resetToProposal();

    expect(ids(draft.review.suggestions.people)).toEqual(["eng-help", "standup"]);
  });
});

const manyCircles = (count: number) => {
  const groups = Array.from({ length: count }, (_, index) => group(`group-extra-${index}`));
  const channels = groups.map(({ id }, index) => channel(`extra-${index}`, { groupId: id }));

  return source([...CHANNELS, ...channels], [...GROUPS, ...groups]);
};

describe("CirclesDraft limits", () => {
  it("stays within limits at exactly the cap", () => {
    const { draft } = mount(manyCircles(CHAT_IMPORT_GROUPS_MAX - GROUPS.length));

    expect(draft.overview.confirmation.groups).toHaveLength(CHAT_IMPORT_GROUPS_MAX);
    expect(draft.overview.excess).toEqual({ circles: 0, folds: 0 });
    expect(draft.overview.withinLimits).toBe(true);
  });

  it("counts the circles over the cap until edits bring it back", () => {
    const { draft } = mount(manyCircles(CHAT_IMPORT_GROUPS_MAX - GROUPS.length + 2));

    expect(draft.overview.excess).toEqual({ circles: 2, folds: 0 });
    expect(draft.overview.withinLimits).toBe(false);

    draft.setIncluded("group-extra-0", false);
    draft.mergeCircle("group-extra-1", "group-eng");

    expect(draft.overview.withinLimits).toBe(true);
    expect(draft.overview.confirmation.groups).toHaveLength(CHAT_IMPORT_GROUPS_MAX);
  });

  it("counts the folds over the cap and ignores folds of excluded circles", () => {
    const folds = Array.from({ length: CHAT_IMPORT_FOLDS_MAX + 1 }, (_, index) =>
      channel(`fold-${index}`, { groupId: "group-eng", decision: "fold" }),
    );
    const { draft } = mount(source([...CHANNELS, ...folds]));

    expect(draft.overview.excess).toEqual({ circles: 0, folds: 1 });

    draft.leaveBehind(["fold-0"]);
    expect(draft.overview.withinLimits).toBe(true);

    draft.foldChannel("fold-0", "group-eng");
    expect(draft.overview.excess.folds).toBe(1);

    draft.setIncluded("group-eng", false);
    expect(draft.overview.excess.folds).toBe(0);
  });
});

const EDIT_MEDIAN_BUDGET_MS = 64;

const median = (values: readonly number[]) =>
  [...values].sort((left, right) => left - right)[Math.floor(values.length / 2)] ?? 0;

describe("CirclesDraft at scale", () => {
  it("builds the deterministic 905-channel story workspace", () => {
    const workspace = largeWorkspace();
    const count = (predicate: (row: CircleDraftChannel) => boolean) =>
      workspace.channels.filter(predicate).length;

    expect(largeWorkspace()).toEqual(workspace);
    expect(workspace.channels).toHaveLength(905);
    expect(workspace.groups).toHaveLength(49);
    expect(new Set(workspace.channels.map(({ name }) => name)).size).toBe(905);
    expect(count(({ decision }) => decision === "fold")).toBe(60);
    expect(count(({ skipReason }) => skipReason !== null)).toBe(300);
    expect(count(({ skipReason }) => skipReason === "botFeed")).toBe(85);
    expect(count(({ needsReview }) => needsReview)).toBe(30);

    const { draft } = mount(workspace);
    const { summary, circles } = draft.overview;
    const inCircles = circles.reduce((total, { channels }) => total + channels.length, 0);

    expect(circles).toHaveLength(49);
    expect(summary.circles).toBe(48);
    expect(summary.conversations).toBe(60);
    expect(inCircles + summary.conversations + summary.staying).toBe(905);
    expect(draft.review.worthALook.total).toBe(30);
    expect(draft.review.suggestions.inactive.length).toBeGreaterThan(0);
    expect(draft.review.suggestions.feeds.length).toBeGreaterThan(0);
  });

  it("keeps edits far from a full rescan at 5,000 channels and 200 circles", () => {
    const workspace = largeWorkspace({ seed: 5000, channels: 5000, circles: 199, people: 1500 });
    const { draft } = mount(workspace);
    const random = new SeededRandom(7);
    const channelIds = workspace.channels.map(({ id }) => id);
    const someIds = (most: number) => random.sample(channelIds, random.between(1, most));
    const someId = () => someIds(1)[0] ?? "";
    const someKey = () => {
      const keys = draft.overview.circles.map(({ key }) => key);

      return keys[random.int(keys.length)] ?? "";
    };
    const render = () => [
      draft.overview.summary,
      draft.overview.circles,
      draft.overview.folds,
      draft.overview.staying,
      draft.overview.excess,
      draft.overview.valid,
      draft.review.worthALook,
      draft.review.suggestions,
    ];
    const actions: ReadonlyArray<() => () => unknown> = [
      () => {
        const [moved, key] = [someIds(50), someKey()];

        return () => draft.moveChannels(moved, key);
      },
      () => {
        const left = someIds(30);

        return () => draft.leaveBehind(left);
      },
      () => {
        const id = someId();

        return () => draft.bringBack(id);
      },
      () => {
        const [id, key] = [someId(), someKey()];

        return () => draft.foldChannel(id, key);
      },
      () => {
        const picked = someIds(10);

        return () => draft.createCircle(picked, "Picked");
      },
      () => {
        const [from, into] = [someKey(), someKey()];

        return () => draft.mergeCircle(from, into);
      },
      () => {
        const [key, included] = [someKey(), random.chance(0.5)];

        return () => draft.setIncluded(key, included);
      },
      () => {
        const key = someKey();

        return () => draft.rename(key, "Renamed");
      },
      () => {
        const id = someId();

        return () => draft.review.acceptLooksRight(id);
      },
      () => () => draft.undo(),
      () => () => draft.resetToProposal(),
      () => () => draft.acceptSuggestions(),
      () => () => draft.bringBackPeople(),
      () => {
        const query = ["plat", "#pay", "a", "incident"][random.int(4)] ?? "a";

        return () => draft.review.search(query);
      },
    ];

    render();

    const durations = Array.from({ length: 100 }, () => {
      const run = actions[random.int(actions.length)]?.() ?? (() => undefined);
      const started = performance.now();

      run();
      render();
      return performance.now() - started;
    });

    expect(median(durations)).toBeLessThan(EDIT_MEDIAN_BUDGET_MS);
  }, 60_000);
});

const NEW_CIRCLE = { name: "Launch", emoji: DEFAULT_CIRCLE_EMOJI, visibility: "public" } as const;

describe("CirclesDraft circles made by hand", () => {
  it("makes an empty circle that stays listed but out of the confirmation", () => {
    const { draft } = mount();
    const key = draft.addCircle({ ...NEW_CIRCLE, name: "  Launch  " });

    expect(circleNamed(draft, key)).toMatchObject({
      name: "Launch",
      emoji: DEFAULT_CIRCLE_EMOJI,
      included: true,
      origin: "user",
    });
    expect(circleKeys(draft)).toContain(key);
    expect(draft.overview.createCount).toBe(2);
    expect(draft.overview.confirmation.groups.map(({ groupId }) => groupId)).not.toContain(key);
    expect(draft.overview.valid).toBe(true);

    expect(draft.undo()).toBe(true);
    expect(Option.isNone(draft.overview.circle(key))).toBe(true);
  });

  it("counts a hand-made circle once it has channels and keeps it listed when emptied", () => {
    const { draft } = mount();
    const key = draft.addCircle(NEW_CIRCLE);

    expect(draft.placeInto(["design", "random"], key)).toBe(true);
    expect(channelsIn(draft, key)).toEqual(["design", "random"]);
    expect(draft.overview.createCount).toBe(2);
    expect(draft.overview.confirmation.groups.map(({ groupId }) => groupId)).toContain(key);

    draft.leaveBehind(["design", "random"]);

    expect(circleKeys(draft)).toContain(key);
    expect(circleKeys(draft)).not.toContain("group-design");
    expect(draft.overview.createCount).toBe(1);
  });

  it("removes only an empty hand-made circle, and undoes the removal", () => {
    const { draft } = mount();
    const key = draft.addCircle(NEW_CIRCLE);

    draft.placeInto(["random"], key);

    expect(draft.removeCircle(key)).toBe(false);
    expect(draft.removeCircle("group-general")).toBe(false);

    draft.leaveBehind(["random"]);

    expect(draft.removeCircle(key)).toBe(true);
    expect(Option.isNone(draft.overview.circle(key))).toBe(true);
    expect(draft.undo()).toBe(true);
    expect(circleKeys(draft)).toContain(key);
  });
});

describe("CirclesDraft circle visibility", () => {
  const createTargets = (draft: CirclesDraft) =>
    draft.overview.confirmation.groups.flatMap(({ groupId, emoji, target }) =>
      target._tag === "create" ? [[groupId, emoji, target.visibility]] : [],
    );

  it("keeps every proposed circle public and takes a hand-made circle's emoji and visibility", () => {
    const { draft } = mount();
    const key = draft.addCircle({ name: "Board", emoji: "🔒", visibility: "private" });

    expect(circleNamed(draft, "group-eng").visibility).toBe("public");
    expect(circleNamed(draft, key)).toMatchObject({ emoji: "🔒", visibility: "private" });

    draft.placeInto(["random"], key);

    expect(createTargets(draft)).toEqual([
      ["group-eng", "🛠️", "public"],
      ["group-design", "🎨", "public"],
      [key, "🔒", "private"],
    ]);
  });

  it("switches a hand-made circle between private and public as one undo step", () => {
    const { draft } = mount();
    const key = draft.addCircle(NEW_CIRCLE);

    expect(draft.setVisibility(key, "public")).toBe(false);
    expect(draft.setVisibility(key, "private")).toBe(true);
    expect(circleNamed(draft, key).visibility).toBe("private");

    expect(draft.undo()).toBe(true);
    expect(circleNamed(draft, key).visibility).toBe("public");
  });

  it("leaves the visibility of proposed circles alone", () => {
    const { draft } = mount();

    expect(draft.setVisibility("group-eng", "private")).toBe(false);
    expect(draft.setVisibility("group-general", "private")).toBe(false);
    expect(draft.dirty).toBe(false);
  });
});

describe("CirclesDraft drops", () => {
  it("keeps the proposal's circle order while drops change sizes, and lists new circles last", () => {
    const { draft } = mount();

    expect(draft.placeInto(["eng"], "group-design")).toBe(true);
    expect(channelsIn(draft, "group-design")).toEqual(["design", "eng"]);
    expect(circleKeys(draft)).toEqual(["group-general", "group-eng", "group-design"]);

    const key = draft.addCircle(NEW_CIRCLE);

    expect(circleKeys(draft)).toEqual(["group-general", "group-eng", "group-design", key]);
  });

  it("drops channels into a circle as one undo step, keeping conversations as conversations", () => {
    const { draft } = mount(source(FOLDED_CHANNELS));

    expect(draft.canPlaceInto(["design", "sev1-db", "old-launch"], "group-general")).toBe(true);
    expect(draft.placeInto(["design", "sev1-db", "old-launch"], "group-general")).toBe(true);
    expect(channelsIn(draft, "group-general")).toEqual(["design", "general", "old-launch"]);
    expect(foldsIn(draft, "group-general")).toEqual(["sev1-db"]);

    expect(draft.undo()).toBe(true);
    expect(channelsIn(draft, "group-general")).toEqual(["general"]);
    expect(foldsIn(draft, "group-eng")).toEqual(["incident-api", "sev1-db"]);
  });

  it("turns a dropped conversation into a channel when the circle has no channels yet", () => {
    const { draft } = mount(source(FOLDED_CHANNELS));
    const key = draft.addCircle(NEW_CIRCLE);

    draft.placeInto(["sev1-db"], key);

    expect(channelsIn(draft, key)).toEqual(["sev1-db"]);
    expect(foldsIn(draft, key)).toEqual([]);
  });

  it("refuses drops that change nothing or land in a circle that won't be created", () => {
    const { draft } = mount(source(FOLDED_CHANNELS));

    expect(draft.canPlaceInto(["eng", "sev1-db"], "group-eng")).toBe(false);
    expect(draft.placeInto(["eng"], "group-eng")).toBe(false);

    draft.setIncluded("group-design", false);

    expect(draft.canPlaceInto(["eng"], "group-design")).toBe(false);
    expect(draft.placeInto(["eng"], "group-design")).toBe(false);
  });

  it("folds dropped channels into their own circles only where folding is allowed", () => {
    const { draft } = mount(source(FOLDED_CHANNELS));

    expect(draft.canFoldInPlace(["design"])).toBe(false);
    expect(draft.canFoldInPlace(["general", "random", "sev1-db"])).toBe(false);
    expect(draft.canFoldInPlace(["eng", "deploys"])).toBe(true);
    expect(draft.foldInPlace(["eng", "deploys", "design"])).toBe(true);
    expect(channelsIn(draft, "group-eng")).toEqual(["deploys"]);
    expect(foldsIn(draft, "group-eng")).toEqual(["eng", "incident-api", "sev1-db"]);
    expect(channelsIn(draft, "group-design")).toEqual(["design"]);

    expect(draft.undo()).toBe(true);
    expect(channelsIn(draft, "group-eng")).toEqual(["deploys", "eng"]);
  });

  it("leaves only channels that are in a circle being created", () => {
    const { draft } = mount();

    expect(draft.canLeave(["random", "old-launch"])).toBe(false);
    expect(draft.canLeave(["random", "eng"])).toBe(true);

    draft.setIncluded("group-design", false);

    expect(draft.canLeave(["design"])).toBe(false);
  });
});

describe("CirclesDraft picker suggestions", () => {
  it("suggests the circles that share the most people, never General", () => {
    const { draft } = mount(
      source([
        ...CHANNELS,
        channel("ops", { groupId: "group-design", memberSourceIds: ["U2", "U4"] }),
      ]),
    );
    const request = { kind: "move", ids: ["deploys"], mode: "channels", bulk: false } as const;
    const targets = pickerTargets(draft, request);

    expect(targets.map(({ key }) => key)).toEqual(["group-general", "group-design"]);
    expect(suggestedTargets(draft, request, targets).map(({ key }) => key)).toEqual([
      "group-design",
    ]);
    expect(draft.sharedPeople("deploys", "group-design")).toBe(2);
  });

  it("suggests nothing for a merge or when no circle shares anyone", () => {
    const { draft } = mount();
    const move = { kind: "move", ids: ["design"], mode: "channels", bulk: false } as const;
    const merge = { kind: "merge", key: "group-eng" } as const;

    expect(suggestedTargets(draft, move, pickerTargets(draft, move))).toEqual([]);
    expect(suggestedTargets(draft, merge, pickerTargets(draft, merge))).toEqual([]);
  });
});
