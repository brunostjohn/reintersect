import { Array, Option, pipe } from "effect";
import { describe, expect, it } from "vitest";
import { searchFakeSlackMessages } from "./search";
import { FAKE_SLACK_CHANNELS, FAKE_SLACK_USERS, seedFakeSlackMessages } from "./workspace";

const NOW_SECONDS = 1_790_000_000;

const DAY_SECONDS = 86_400;

const WINDOW_START = new Date((NOW_SECONDS - 90 * DAY_SECONDS) * 1000).toISOString().slice(0, 10);

const MESSAGES = seedFakeSlackMessages(NOW_SECONDS);

const search = (params: Record<string, string>) =>
  searchFakeSlackMessages({ params: new Map(Object.entries(params)), messages: MESSAGES });

const page = (params: Record<string, string>) => {
  const result = search(params);

  if (!result.ok) throw new Error(result.error);

  return result;
};

type SearchPage = ReturnType<typeof page>;

const sweep = (cursor: string, seen: ReadonlyArray<SearchPage>): ReadonlyArray<SearchPage> => {
  const next = page({
    query: `after:${WINDOW_START}`,
    sort: "timestamp",
    sort_dir: "desc",
    count: "100",
    cursor,
  });
  const pages = [...seen, next];

  return next.response_metadata.next_cursor === ""
    ? pages
    : sweep(next.response_metadata.next_cursor, pages);
};

const channelEvidence = (name: string) => {
  const {
    messages: { matches },
  } = page({ query: `in:#${name} after:${WINDOW_START}`, count: "100" });
  const botIds = pipe(
    FAKE_SLACK_USERS,
    Array.filter((user) => user.is_bot),
    Array.map(({ id }) => id),
  );
  const bots = Array.filter(
    matches,
    (match) =>
      match.subtype === "bot_message" ||
      match.bot_id !== undefined ||
      match.user === "" ||
      Array.contains(botIds, match.user),
  );
  const humanAuthors = pipe(
    Array.difference(matches, bots),
    Array.map(({ user }) => user),
    Array.dedupe,
  );

  return { sampled: matches.length, bots: bots.length, humanAuthors: humanAuthors.length };
};

const membersOf = (name: string) =>
  pipe(
    Array.findFirst(FAKE_SLACK_CHANNELS, (channel) => channel.name === name),
    Option.map(({ members }) => members),
    Option.getOrElse(Array.empty<string>),
  );

const humanMembers = (name: string) =>
  Array.filter(membersOf(name), (id) =>
    Array.some(FAKE_SLACK_USERS, (user) => user.id === id && !user.is_bot),
  );

describe("fake Slack search.messages", () => {
  it("pages a workspace-wide window newest first until the cursor runs out", () => {
    const pages = sweep("*", []);
    const matches = Array.flatMap(pages, ({ messages }) => messages.matches);
    const timestamps = Array.map(matches, ({ ts }) => ts);
    const inWindow = Array.filter(
      MESSAGES,
      ({ ts }) => Number.parseInt(ts, 10) >= Date.parse(`${WINDOW_START}T00:00:00Z`) / 1000,
    );

    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0]?.messages.total).toBe(inWindow.length);
    expect(Array.dedupe(timestamps)).toHaveLength(inWindow.length);
    expect(timestamps).toEqual([...timestamps].sort().reverse());
    expect(Array.some(matches, ({ channel }) => channel.name === "book-club")).toBe(false);
  });

  it("filters by channel and date and pages without a cursor", () => {
    const general = page({ query: `in:#general after:${WINDOW_START}`, count: "1" });
    const longAgo = page({ query: "in:#book-club after:2020-01-01", count: "1" });
    const quiet = page({ query: `in:#book-club after:${WINDOW_START}`, count: "1" });

    expect(general.messages.total).toBe(240);
    expect(general.messages.matches).toHaveLength(1);
    expect(general.response_metadata.next_cursor).toBe("");
    expect(longAgo.messages.total).toBe(4);
    expect(quiet.messages.total).toBe(0);
  });

  it("rejects a cursor it never issued", () => {
    expect(search({ query: "after:2020-01-01", cursor: "bogus" })).toEqual({
      ok: false,
      error: "invalid_cursor",
    });
  });

  it("seeds a webhook feed, an app feed, a people channel with alerts and an inactive channel", () => {
    const deploys = channelEvidence("deploys");
    const github = channelEvidence("github");
    const incidents = channelEvidence("incidents");
    const githubBot = FAKE_SLACK_USERS.find(({ id }) => id === "U_GITHUB");

    expect(deploys).toEqual({ sampled: 12, bots: 12, humanAuthors: 0 });
    expect(humanMembers("deploys").length).toBeLessThanOrEqual(1);
    expect(membersOf("deploys")).toEqual(humanMembers("deploys"));
    expect(github.bots / github.sampled).toBeGreaterThanOrEqual(0.8);
    expect(github.humanAuthors).toBeLessThanOrEqual(1);
    expect(membersOf("github")).toContain("U_GITHUB");
    expect(githubBot).toMatchObject({ is_bot: true, profile: { bot_id: "B_GITHUB" } });
    expect(incidents.humanAuthors).toBeGreaterThanOrEqual(3);
    expect(incidents.bots / incidents.sampled).toBeLessThan(0.8);
    expect(humanMembers("book-club").length).toBeGreaterThanOrEqual(2);
    expect(channelEvidence("book-club").sampled).toBe(0);
  });
});
