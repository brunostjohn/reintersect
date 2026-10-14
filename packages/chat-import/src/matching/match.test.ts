import type { MatchChannel, MatchCircle, MatchGroup } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { nameTokens, planCircleMatches } from "./match.ts";

const circle = (
  fields: Partial<MatchCircle> & Pick<MatchCircle, "teamId" | "name">,
): MatchCircle => ({
  slug: fields.name.toLowerCase().replace(/\s+/gu, "-"),
  description: "",
  kind: "chat",
  visibility: "public",
  memberIds: [],
  connectedChannelIds: [],
  previousImportChannelIds: [],
  createdAtMs: 0,
  ...fields,
});

const channel = (
  fields: Partial<MatchChannel> & Pick<MatchChannel, "sourceChannelId" | "name">,
): MatchChannel => ({ purpose: "", isPrivate: false, memberIds: [], ...fields });

const group = (
  key: string,
  name: string,
  channels: Array.NonEmptyReadonlyArray<MatchChannel>,
  kind: MatchGroup["kind"] = "chat",
): MatchGroup => ({ key, name, kind, channels });

const summary = (groups: ReadonlyArray<MatchGroup>, circles: ReadonlyArray<MatchCircle>) =>
  Array.map(planCircleMatches({ groups, circles }), (planned) => ({
    origins: planned.originKeys,
    split: planned.split,
    channels: planned.channelIds,
    target: Option.getOrNull(Option.map(planned.match, ({ teamId }) => teamId)),
    source: Option.getOrNull(Option.map(planned.match, ({ source }) => source)),
    passedOver: Option.getOrNull(planned.passedOver),
  }));

const ENGINEERING = circle({ teamId: "t-eng", name: "Engineering" });

describe("nameTokens", () => {
  it("reads a channel name and a circle name the same way", () => {
    expect(nameTokens("#eng")).toStrictEqual(nameTokens("Engineering"));
    expect(nameTokens("customer-success")).toStrictEqual(nameTokens("Customer Success"));
    expect(nameTokens("team-design")).toStrictEqual(nameTokens("Design"));
  });
});

describe("planCircleMatches: no existing circle", () => {
  it("leaves every group alone when nothing matches", () => {
    expect(
      summary(
        [group("g1", "Payments", [channel({ sourceChannelId: "C1", name: "payments" })])],
        [ENGINEERING],
      ),
    ).toStrictEqual([
      {
        origins: ["g1"],
        split: false,
        channels: ["C1"],
        target: null,
        source: null,
        passedOver: null,
      },
    ]);
  });
});

describe("planCircleMatches: name", () => {
  it("sends #engineering into the existing Engineering circle", () => {
    expect(
      summary(
        [group("g1", "Engineering", [channel({ sourceChannelId: "C1", name: "engineering" })])],
        [ENGINEERING],
      ),
    ).toMatchObject([{ channels: ["C1"], target: "t-eng", source: "name" }]);
  });

  it("matches a single channel on its own name when the group was named something else", () => {
    expect(
      summary(
        [group("g1", "Builders", [channel({ sourceChannelId: "C1", name: "eng" })])],
        [ENGINEERING],
      ),
    ).toMatchObject([{ target: "t-eng", source: "name" }]);
  });

  it("matches on the slug when the circle was renamed", () => {
    expect(
      summary(
        [group("g1", "Design", [channel({ sourceChannelId: "C1", name: "design" })])],
        [circle({ teamId: "t-design", name: "Studio", slug: "design" })],
      ),
    ).toMatchObject([{ target: "t-design", source: "name" }]);
  });

  it("sends a whole multi-channel group into the circle its name matches", () => {
    expect(
      summary(
        [
          group("g1", "Engineering", [
            channel({ sourceChannelId: "C1", name: "eng-frontend" }),
            channel({ sourceChannelId: "C2", name: "eng-backend" }),
          ]),
        ],
        [ENGINEERING],
      ),
    ).toMatchObject([{ channels: ["C1", "C2"], target: "t-eng", source: "name", split: false }]);
  });

  it("splits one channel out of a group when only that channel has a circle of its own", () => {
    expect(
      summary(
        [
          group("g1", "Product", [
            channel({ sourceChannelId: "C1", name: "roadmap" }),
            channel({ sourceChannelId: "C2", name: "design" }),
          ]),
        ],
        [circle({ teamId: "t-design", name: "Design" })],
      ),
    ).toStrictEqual([
      {
        origins: ["g1"],
        split: false,
        channels: ["C1"],
        target: null,
        source: null,
        passedOver: null,
      },
      {
        origins: ["g1"],
        split: true,
        channels: ["C2"],
        target: "t-design",
        source: "name",
        passedOver: null,
      },
    ]);
  });

  it("prefers the older circle when two carry the same name", () => {
    expect(
      summary(
        [group("g1", "Design", [channel({ sourceChannelId: "C1", name: "design" })])],
        [
          circle({ teamId: "t-new", name: "Design", createdAtMs: 200 }),
          circle({ teamId: "t-old", name: "Design", createdAtMs: 100 }),
        ],
      ),
    ).toMatchObject([{ target: "t-old" }]);
  });
});

describe("planCircleMatches: similar names need shared people", () => {
  const DESIGN_SYSTEM = circle({
    teamId: "t-ds",
    name: "Design system team",
    memberIds: ["m1", "m2", "m3", "m4"],
  });
  const channels = (memberIds: ReadonlyArray<string>) =>
    [
      channel({ sourceChannelId: "C1", name: "ds-tokens", memberIds }),
      channel({ sourceChannelId: "C2", name: "ds-components", memberIds }),
    ] as const;

  it("matches when the names are close and the people overlap", () => {
    expect(
      summary([group("g1", "Design system", channels(["m1", "m2", "m9"]))], [DESIGN_SYSTEM]),
    ).toMatchObject([{ target: "t-ds", source: "similar" }]);
  });

  it("does not match when nobody is shared", () => {
    expect(
      summary([group("g1", "Design system", channels(["m7", "m8", "m9"]))], [DESIGN_SYSTEM]),
    ).toMatchObject([{ target: null }]);
  });

  it("matches on the name alone when the people are unknown", () => {
    expect(summary([group("g1", "Design system", channels([]))], [DESIGN_SYSTEM])).toMatchObject([
      { target: "t-ds", source: "similar" },
    ]);
  });

  it("reports how many people are shared", () => {
    const [planned] = planCircleMatches({
      groups: [group("g1", "Design system", channels(["m1", "m2", "m9"]))],
      circles: [DESIGN_SYSTEM],
    });

    expect(
      Option.getOrThrow(Option.fromNullable(planned).pipe(Option.flatMap(({ match }) => match))),
    ).toMatchObject({ sharedMembers: 2, memberOverlap: 2 / 3 });
  });
});

describe("planCircleMatches: Connect and earlier imports", () => {
  it("prefers the circle already connected to this channel over a circle with the same name", () => {
    expect(
      summary(
        [group("g1", "Support", [channel({ sourceChannelId: "C1", name: "support" })])],
        [
          circle({ teamId: "t-name", name: "Support" }),
          circle({ teamId: "t-connected", name: "Customers", connectedChannelIds: ["C1"] }),
        ],
      ),
    ).toMatchObject([{ target: "t-connected", source: "connected" }]);
  });

  it("sends a channel back where an earlier import of the same workspace put it", () => {
    expect(
      summary(
        [group("g1", "Growth", [channel({ sourceChannelId: "C1", name: "growth" })])],
        [circle({ teamId: "t-marketing", name: "Marketing", previousImportChannelIds: ["C1"] })],
      ),
    ).toMatchObject([{ target: "t-marketing", source: "previousImport" }]);
  });

  it("keeps a group together when an earlier import put every channel in the same circle", () => {
    expect(
      summary(
        [
          group("g1", "Revenue", [
            channel({ sourceChannelId: "C1", name: "sales" }),
            channel({ sourceChannelId: "C2", name: "deals" }),
          ]),
        ],
        [
          circle({
            teamId: "t-sales",
            name: "Go to market",
            previousImportChannelIds: ["C1", "C2"],
          }),
        ],
      ),
    ).toStrictEqual([
      {
        origins: ["g1"],
        split: false,
        channels: ["C1", "C2"],
        target: "t-sales",
        source: "previousImport",
        passedOver: null,
      },
    ]);
  });
});

describe("planCircleMatches: two channels, one circle", () => {
  it("merges two groups that match the same circle into one", () => {
    expect(
      summary(
        [
          group("g1", "Engineering", [channel({ sourceChannelId: "C1", name: "engineering" })]),
          group("g2", "Payments", [channel({ sourceChannelId: "C3", name: "payments" })]),
          group("g3", "Eng", [channel({ sourceChannelId: "C2", name: "eng" })]),
        ],
        [ENGINEERING],
      ),
    ).toStrictEqual([
      {
        origins: ["g1", "g3"],
        split: false,
        channels: ["C1", "C2"],
        target: "t-eng",
        source: "name",
        passedOver: null,
      },
      {
        origins: ["g2"],
        split: false,
        channels: ["C3"],
        target: null,
        source: null,
        passedOver: null,
      },
    ]);
  });
});

describe("planCircleMatches: circles that must not be used", () => {
  it("never puts a chat channel into a conversations-only circle and says which circle it passed over", () => {
    expect(
      summary(
        [group("g1", "Engineering", [channel({ sourceChannelId: "C1", name: "engineering" })])],
        [{ ...ENGINEERING, kind: "posts" }],
      ),
    ).toStrictEqual([
      {
        origins: ["g1"],
        split: false,
        channels: ["C1"],
        target: null,
        source: null,
        passedOver: { teamId: "t-eng", reason: "postsOnly" },
      },
    ]);
  });

  it("lets a conversation-like channel go into an existing chat circle", () => {
    expect(
      summary(
        [
          group(
            "g1",
            "Announcements",
            [channel({ sourceChannelId: "C1", name: "announcements" })],
            "posts",
          ),
        ],
        [circle({ teamId: "t-ann", name: "Announcements", kind: "chat" })],
      ),
    ).toMatchObject([{ target: "t-ann", source: "name" }]);
  });

  it("never widens a private channel into a public circle", () => {
    expect(
      summary(
        [
          group("g1", "Leadership", [
            channel({ sourceChannelId: "C1", name: "leadership", isPrivate: true }),
          ]),
        ],
        [circle({ teamId: "t-lead", name: "Leadership", visibility: "public" })],
      ),
    ).toMatchObject([{ target: null, passedOver: { teamId: "t-lead", reason: "wouldWiden" } }]);
  });

  it("lets a public channel go into a private circle, which stays private", () => {
    expect(
      summary(
        [group("g1", "Leadership", [channel({ sourceChannelId: "C1", name: "leadership" })])],
        [circle({ teamId: "t-lead", name: "Leadership", visibility: "private" })],
      ),
    ).toMatchObject([{ target: "t-lead", passedOver: null }]);
  });

  it("falls back to a weaker usable match and reports nothing passed over", () => {
    expect(
      summary(
        [group("g1", "Engineering", [channel({ sourceChannelId: "C1", name: "engineering" })])],
        [
          { ...ENGINEERING, kind: "posts", connectedChannelIds: ["C1"] },
          circle({ teamId: "t-eng-chat", name: "Engineering" }),
        ],
      ),
    ).toMatchObject([{ target: "t-eng-chat", source: "name", passedOver: null }]);
  });
});
