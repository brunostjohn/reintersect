import type {
  CircleDraftChannel,
  CircleDraftGroupSource,
  CirclesDraftSource,
  DraftCircle,
  ExistingCircle,
} from "./types";
import { Option } from "effect";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { CirclesDraft } from "./circlesDraft.svelte";
import { createBlockers } from "./createBlockers";
import { destinationNotes, pickableCircles } from "./destinationNotes";
import { existingCirclesOf } from "./existingCircles";
import { kindHint, kindReason, shownKind } from "./kindReason";
import { SOURCE_COPY } from "./sourceCopy";

const GENERAL_TEAM_ID = "cgeneralteam0000000000001";

const DESIGN_CIRCLE: ExistingCircle = {
  id: "cteamdesign00000000000001",
  name: "Design",
  emoji: "🎨",
  visibility: "public",
  kind: "chat",
  joined: true,
};

const LEADERSHIP_CIRCLE: ExistingCircle = {
  id: "cteamleadership0000000001",
  name: "Leadership",
  emoji: "🧭",
  visibility: "private",
  kind: "chat",
  joined: true,
};

const NOTES_CIRCLE: ExistingCircle = {
  id: "cteamnotes000000000000001",
  name: "Release notes",
  emoji: "📣",
  visibility: "public",
  kind: "posts",
  joined: false,
};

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
  proposedKind: "chat",
  kindSource: "shape",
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
  kind: "chat" as const,
  ...overrides,
});

const teamOf = ({ id, name, emoji, visibility, kind }: ExistingCircle) => ({
  id,
  name,
  emoji,
  visibility,
  kind,
});

const GROUPS: readonly CircleDraftGroupSource[] = [
  group("group-general", {
    name: "General",
    isGeneral: true,
    teamId: GENERAL_TEAM_ID,
    kind: null,
    team: {
      id: GENERAL_TEAM_ID,
      name: "General",
      emoji: "🌀",
      visibility: "public",
      kind: "posts",
    },
  }),
  group("group-eng", { name: "Engineering" }),
  group("group-design", {
    name: "Design team",
    teamId: DESIGN_CIRCLE.id,
    team: teamOf(DESIGN_CIRCLE),
    matchSource: "similar",
    matchFacts: { nameScore: 0.67, sharedMembers: 3, memberOverlap: 0.75 },
  }),
  group("group-news", { name: "Announcements", kind: "posts" }),
  group("group-customers", {
    name: "Customers",
    matchFacts: { passedOver: { teamId: "cteamx", reason: "postsOnly", name: "Customers" } },
  }),
];

const CHANNELS: readonly CircleDraftChannel[] = [
  channel("general", { groupId: "group-general", isGeneral: true }),
  channel("eng", { groupId: "group-eng" }),
  channel("leads", { groupId: "group-eng", isPrivate: true, kindSource: "fallback" }),
  channel("design", { groupId: "group-design", kindSource: "model" }),
  channel("announcements", {
    groupId: "group-news",
    proposedKind: "posts",
    kindSource: "metadata",
  }),
  channel("sales", { groupId: "group-customers" }),
];

const SOURCE: CirclesDraftSource = {
  groups: GROUPS,
  channels: CHANNELS,
  windowDays: 90,
  chat: true,
};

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

const circleOf = (draft: CirclesDraft, key: string): DraftCircle =>
  Option.getOrThrow(
    Option.fromNullable(draft.overview.circles.find((circle) => circle.key === key)),
  );

const confirmedGroup = (draft: CirclesDraft, key: string) =>
  draft.overview.confirmation.groups.find(({ groupId }) => groupId === key);

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
});

describe("chat circles in the import draft", () => {
  it("seeds each circle with its proposed type and says why", () => {
    const draft = mount(SOURCE);

    expect(shownKind(circleOf(draft, "group-eng"))).toBe("chat");
    expect(kindReason(circleOf(draft, "group-eng"))).toEqual(
      Option.some("People talk back and forth in #eng."),
    );
    expect(shownKind(circleOf(draft, "group-news"))).toBe("posts");
    expect(kindReason(circleOf(draft, "group-news"))).toEqual(
      Option.some("Only some people can post in #announcements."),
    );
    expect(kindHint(circleOf(draft, "group-news"), "slack")).toBe(
      "Each message starts a conversation, with its replies under it.",
    );
    expect(shownKind(circleOf(draft, "group-general"))).toBe("posts");
  });

  it("carries a changed type into the confirmation and says the admin changed it", () => {
    const draft = mount(SOURCE);

    expect(draft.setKind("group-eng", "posts")).toBe(true);
    expect(draft.setKind("group-eng", "posts")).toBe(false);
    expect(kindReason(circleOf(draft, "group-eng"))).toEqual(Option.some("You changed this."));
    expect(kindHint(circleOf(draft, "group-eng"), "slack")).toBe(
      "Threads become conversations. Everything else stays readable in the Slack archive.",
    );
    expect(confirmedGroup(draft, "group-eng")).toMatchObject({
      kind: "posts",
      target: { _tag: "create" },
    });
    expect(confirmedGroup(draft, "group-news")).toMatchObject({ kind: "posts" });
    expect(draft.undo()).toBe(true);
    expect(confirmedGroup(draft, "group-eng")).toMatchObject({ kind: "chat" });
  });

  it("proposes the matching circle and can fall back to a new one", () => {
    const draft = mount(SOURCE);
    const matched = circleOf(draft, "group-design");

    expect(matched).toMatchObject({
      existingTeamId: DESIGN_CIRCLE.id,
      name: "Design",
      emoji: "🎨",
      kind: "chat",
    });
    expect(destinationNotes(matched, Option.some(DESIGN_CIRCLE))).toEqual([
      "Design has a similar name and many of the same people.",
      "History slots in by date. Nobody gets notified and nothing shows as unread.",
    ]);
    expect(confirmedGroup(draft, "group-design")).toMatchObject({
      name: "Design",
      target: { _tag: "existing", teamId: DESIGN_CIRCLE.id },
    });
    expect(confirmedGroup(draft, "group-design")).not.toHaveProperty("kind");
    expect(draft.setDestination("group-design", Option.none())).toBe(true);
    expect(circleOf(draft, "group-design")).toMatchObject({
      existingTeamId: null,
      name: "Design team",
      emoji: "💬",
    });
    expect(confirmedGroup(draft, "group-design")).toMatchObject({
      name: "Design team",
      kind: "chat",
      target: { _tag: "create", slug: "design-team" },
    });
    expect(draft.setKind("group-design", "posts")).toBe(true);
  });

  it("lets the admin pick another circle and keeps that circle's type and privacy", () => {
    const draft = mount(SOURCE);

    expect(draft.setDestination("group-eng", Option.some(LEADERSHIP_CIRCLE))).toBe(true);

    const moved = circleOf(draft, "group-eng");

    expect(moved).toMatchObject({
      existingTeamId: LEADERSHIP_CIRCLE.id,
      name: "Leadership",
      visibility: "private",
      kind: "chat",
    });
    expect(draft.setKind("group-eng", "posts")).toBe(false);
    expect(destinationNotes(moved, Option.some(LEADERSHIP_CIRCLE))).toEqual([
      "History slots in by date. Nobody gets notified and nothing shows as unread.",
      "Everyone in Leadership will see the history of #leads.",
      "Leadership stays private. Only its members see this history.",
    ]);
    expect(kindReason(moved)).toEqual(
      Option.some("Leadership already works this way. The import doesn't change it."),
    );
    expect(draft.overview.valid).toBe(true);
  });

  it("explains a conversations-only circle the admin is not in", () => {
    const draft = mount(SOURCE);

    draft.setDestination("group-customers", Option.some(NOTES_CIRCLE));

    expect(destinationNotes(circleOf(draft, "group-customers"), Option.some(NOTES_CIRCLE))).toEqual(
      [
        "Release notes is conversations only, so threads become conversations and everything else stays in the archive.",
        "You're not in Release notes. The import won't add you.",
      ],
    );
  });

  it("says why a same-named circle was not chosen", () => {
    const draft = mount(SOURCE);

    expect(destinationNotes(circleOf(draft, "group-customers"), Option.none())).toEqual([
      "Customers has the same name, but it's conversations only. This starts as a new chat circle.",
    ]);
  });

  it("never offers or accepts a public circle for a private channel", () => {
    const draft = mount(SOURCE);
    const existing = [DESIGN_CIRCLE, LEADERSHIP_CIRCLE, NOTES_CIRCLE];

    expect(pickableCircles(circleOf(draft, "group-eng"), existing)).toEqual([LEADERSHIP_CIRCLE]);
    expect(pickableCircles(circleOf(draft, "group-customers"), existing)).toEqual(existing);

    draft.setDestination("group-eng", Option.some(DESIGN_CIRCLE));

    expect(circleOf(draft, "group-eng").visibility).toBe("public");
    expect(draft.overview.valid).toBe(false);
    expect(createBlockers(draft.overview, SOURCE_COPY.slack)).toEqual([
      "A private channel is going into Design, which is public. Move it or pick another circle.",
    ]);
  });

  it("keeps every chat field out of an archive-mode confirmation", () => {
    const draft = mount({ ...SOURCE, chat: false });

    expect(circleOf(draft, "group-design")).toMatchObject({
      existingTeamId: null,
      name: "Design team",
      kind: null,
      notes: null,
    });
    expect(draft.overview.confirmation.groups.filter((confirmed) => "kind" in confirmed)).toEqual(
      [],
    );
    expect(confirmedGroup(draft, "group-design")).toMatchObject({ target: { _tag: "create" } });
  });
});

describe("existingCirclesOf", () => {
  const membership = (circle: ExistingCircle, overrides = {}) => ({
    joinedAt: circle.joined ? 1 : null,
    team: { ...teamOf(circle), slug: circle.name.toLowerCase(), external: false, ...overrides },
  });

  it("lists the admin's circles by name, without General or shared circles", () => {
    expect(
      existingCirclesOf({
        memberships: [
          membership(LEADERSHIP_CIRCLE),
          membership(DESIGN_CIRCLE),
          membership({ ...DESIGN_CIRCLE, id: "cgeneral", name: "General" }, { slug: "general" }),
          membership({ ...DESIGN_CIRCLE, id: "cshared", name: "Acme" }, { external: true }),
          { joinedAt: 1, team: null },
        ],
        groups: [],
      }),
    ).toEqual([DESIGN_CIRCLE, LEADERSHIP_CIRCLE]);
  });

  it("adds a proposed circle the admin is not in, marked as not joined", () => {
    expect(
      existingCirclesOf({
        memberships: [membership(DESIGN_CIRCLE)],
        groups: [
          { isGeneral: false, team: teamOf(NOTES_CIRCLE) },
          { isGeneral: false, team: teamOf(DESIGN_CIRCLE) },
          { isGeneral: true, team: { ...teamOf(DESIGN_CIRCLE), id: "cgeneral", name: "General" } },
        ],
      }),
    ).toEqual([DESIGN_CIRCLE, { ...NOTES_CIRCLE, joined: false }]);
  });
});
