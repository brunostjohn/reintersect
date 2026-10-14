import type { ChannelKindInput, ChannelShape } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { decideChannelKind, hasAnnouncementName, readShape, resolveChannelKind } from "./decide.ts";

const shape = (fields: Partial<ChannelShape> = {}): ChannelShape => ({
  sampledMessages: 80,
  topLevelMessages: 40,
  topLevelAuthors: 8,
  topAuthorsShare: 0.5,
  people: 12,
  replyOnlyPeople: 4,
  exchangeShare: 0.3,
  medianTopLevelChars: 60,
  threadReplies: 40,
  ...fields,
});

const BROADCAST = shape({
  topLevelAuthors: 2,
  topAuthorsShare: 1,
  people: 20,
  replyOnlyPeople: 18,
  exchangeShare: 0.02,
  medianTopLevelChars: 420,
});

const CHATTY = shape({ exchangeShare: 0.7 });

const channel = (fields: Partial<ChannelKindInput> = {}): ChannelKindInput => ({
  name: "engineering",
  providerKind: "text",
  memberCount: 30,
  postingRestricted: null,
  shape: null,
  ...fields,
});

describe("decideChannelKind: what the source says outright", () => {
  it.each([
    ["forum", "posts"],
    ["media", "posts"],
    ["announcement", "posts"],
    ["voice", "chat"],
    ["stage", "chat"],
    ["privateThread", "chat"],
  ] as const)(
    "a Discord %s channel is %s whatever its history looks like",
    (providerKind, kind) => {
      expect(
        decideChannelKind(channel({ providerKind, shape: CHATTY, name: "news" })),
      ).toStrictEqual({ _tag: "Decided", kind, source: "provider" });
    },
  );
});

describe("decideChannelKind: metadata", () => {
  it("makes a channel only admins can post in conversations only, before reading its history", () => {
    expect(decideChannelKind(channel({ postingRestricted: true, shape: CHATTY }))).toStrictEqual({
      _tag: "Decided",
      kind: "posts",
      source: "metadata",
    });
  });

  it("reads nothing into open posting", () => {
    expect(decideChannelKind(channel({ postingRestricted: false }))).toStrictEqual({
      _tag: "Decided",
      kind: "chat",
      source: "fallback",
    });
  });
});

describe("readShape", () => {
  it.each([
    ["a few posters, a wide audience that only replies", BROADCAST, 40, "posts"],
    ["people answering each other", CHATTY, 40, "chat"],
    [
      "many voices with no dominant poster",
      shape({ topLevelAuthors: 9, topAuthorsShare: 0.45, exchangeShare: 0.1 }),
      40,
      "chat",
    ],
    ["too few top-level messages", { ...BROADCAST, topLevelMessages: 11 }, 40, "unclear"],
    [
      "three people who post slowly and have no audience",
      shape({
        topLevelAuthors: 3,
        topAuthorsShare: 1,
        people: 3,
        replyOnlyPeople: 0,
        exchangeShare: 0.1,
      }),
      3,
      "unclear",
    ],
    [
      "few posters but the others post at the top level too",
      { ...BROADCAST, topAuthorsShare: 0.86, topLevelAuthors: 9, replyOnlyPeople: 4 },
      40,
      "unclear",
    ],
    [
      "few posters with a little back and forth",
      { ...BROADCAST, exchangeShare: 0.3 },
      40,
      "unclear",
    ],
    [
      "half announcements, half chat",
      shape({ topLevelAuthors: 5, topAuthorsShare: 0.7, exchangeShare: 0.3 }),
      40,
      "unclear",
    ],
  ] as const)("%s reads as %s", (_, sample, memberCount, verdict) => {
    expect(readShape({ shape: sample, memberCount })).toBe(verdict);
  });

  it("uses the people seen in the sample as the audience when the member count is unknown", () => {
    expect(readShape({ shape: BROADCAST, memberCount: null })).toBe("posts");
    expect(
      readShape({ shape: { ...BROADCAST, people: 5, replyOnlyPeople: 3 }, memberCount: null }),
    ).toBe("unclear");
  });
});

describe("decideChannelKind: history shape", () => {
  it("decides conversations only from a broadcast shape", () => {
    expect(decideChannelKind(channel({ shape: BROADCAST }))).toStrictEqual({
      _tag: "Decided",
      kind: "posts",
      source: "shape",
    });
  });

  it("keeps a chatty channel chat even when it is called announcements", () => {
    expect(decideChannelKind(channel({ name: "announcements", shape: CHATTY }))).toStrictEqual({
      _tag: "Decided",
      kind: "chat",
      source: "shape",
    });
  });
});

describe("hasAnnouncementName", () => {
  it.each([
    "announcements",
    "announce",
    "company-announcements",
    "#news",
    "eng_news",
    "changelog",
    "releases",
    "release-notes",
    "product.updates",
    "status-updates",
    "newsletter",
  ])("reads %s as an announcement name", (name) => {
    expect(hasAnnouncementName(name)).toBe(true);
  });

  it.each([
    "engineering",
    "release-planning",
    "updates-from-the-road",
    "newsroom-chat-archive",
    "renewals",
    "general",
  ])("does not read %s as one", (name) => {
    expect(hasAnnouncementName(name)).toBe(false);
  });
});

describe("decideChannelKind: the name as a weak signal", () => {
  it("decides conversations only on the name when there is no history to read", () => {
    expect(decideChannelKind(channel({ name: "announcements" }))).toStrictEqual({
      _tag: "Decided",
      kind: "posts",
      source: "name",
    });
  });

  it("decides on the name when the history is thin and few people post", () => {
    expect(
      decideChannelKind(
        channel({ name: "news", shape: shape({ topLevelMessages: 5, topLevelAuthors: 2 }) }),
      ),
    ).toStrictEqual({ _tag: "Decided", kind: "posts", source: "name" });
  });

  it("asks instead of trusting the name when many people post at the top level", () => {
    expect(
      decideChannelKind(
        channel({
          name: "updates",
          shape: shape({ topLevelAuthors: 6, topAuthorsShare: 0.7, exchangeShare: 0.3 }),
        }),
      ),
    ).toStrictEqual({ _tag: "Undecided", nameHint: true });
  });
});

describe("decideChannelKind: when to ask the model", () => {
  it("asks about a half and half channel with enough history", () => {
    expect(
      decideChannelKind(
        channel({ shape: shape({ topLevelAuthors: 5, topAuthorsShare: 0.7, exchangeShare: 0.3 }) }),
      ),
    ).toStrictEqual({ _tag: "Undecided", nameHint: false });
  });

  it("does not ask about a channel with no evidence at all", () => {
    expect(decideChannelKind(channel())).toStrictEqual({
      _tag: "Decided",
      kind: "chat",
      source: "fallback",
    });
  });

  it("does not ask about a thin history with an ordinary name", () => {
    expect(decideChannelKind(channel({ shape: shape({ topLevelMessages: 4 }) }))).toStrictEqual({
      _tag: "Decided",
      kind: "chat",
      source: "fallback",
    });
  });
});

describe("resolveChannelKind", () => {
  it("keeps a decided verdict whatever the model said", () => {
    const verdict = decideChannelKind(channel({ shape: CHATTY }));

    expect(resolveChannelKind(verdict, Option.some("posts"))).toStrictEqual(verdict);
  });

  it("takes the model's answer for an undecided channel", () => {
    expect(
      resolveChannelKind({ _tag: "Undecided", nameHint: true }, Option.some("posts")),
    ).toStrictEqual({ _tag: "Decided", kind: "posts", source: "model" });
  });

  it("falls back to chat when the model did not answer", () => {
    expect(resolveChannelKind({ _tag: "Undecided", nameHint: true }, Option.none())).toStrictEqual({
      _tag: "Decided",
      kind: "chat",
      source: "fallback",
    });
  });
});
