import { describe, expect, it } from "@effect/vitest";
import { HashSet, Option } from "effect";
import {
  ACTION_MATCH_BOOST,
  actionBoostOf,
  OBJECT_WORD_BOOST,
  queryActionOf,
  queryObjectWords,
  stemWord,
  toolActionOf,
  toolActionWords,
} from "./searchAction";

const composioHit = (slug: string, toolkit: string) => ({
  slug,
  source: "composio" as const,
  toolkit,
  toolkitName: toolkit,
});

describe("query actions", () => {
  it.each([
    ["search Granola meeting notes by attendee", "search"],
    ["Find recent meeting notes", "search"],
    ["read a linked Granola meeting note", "read"],
    ["list Sentry organizations and projects", "list"],
    ["Append a heading to a Notion page", "create"],
    ["please run a HogQL query", "run"],
  ])("reads the leading verb of %s", (useCase, action) => {
    expect(queryActionOf(useCase)).toEqual(Option.some(action));
  });

  it("ignores a verb that does not lead the use case", () => {
    expect(queryActionOf("meeting notes from last week that I want to search")).toEqual(
      Option.none(),
    );
  });
});

describe("tool actions", () => {
  it("reads the verb after the toolkit prefix of a Composio slug", () => {
    expect(toolActionWords(composioHit("CUSTOM_AXIOM_LIST_DATASETS", "custom_axiom"))).toEqual([
      "list",
      "datasets",
    ]);
    expect(toolActionOf(composioHit("GRANOLA_MCP_QUERY_GRANOLA_MEETINGS", "granola_mcp"))).toEqual(
      Option.some("search"),
    );
  });

  it("splits an MCP tool name written in camel case", () => {
    expect(
      toolActionWords({
        slug: "mcp_atlassian__addCommentToJiraIssue",
        source: "mcp",
        toolkit: "atlassian",
        toolkitName: "Atlassian",
      }),
    ).toEqual(["add", "comment", "to", "jira", "issue"]);
  });
});

describe("object words", () => {
  it("collects the object phrase after the verb, skipping the toolkit and filler words", () => {
    expect(
      queryObjectWords({
        useCase: "search Gmail for emails from the vendor about renewals",
        excluded: HashSet.make("gmail"),
      }),
    ).toEqual(HashSet.make("email"));
    expect(
      queryObjectWords({
        useCase: "list Sentry organizations and projects",
        excluded: HashSet.make("sentry"),
      }),
    ).toEqual(HashSet.make("organization"));
  });

  it("stems plurals", () => {
    expect([
      stemWord("issues"),
      stemWord("boxes"),
      stemWord("entries"),
      stemWord("access"),
    ]).toEqual(["issue", "box", "entry", "access"]);
  });
});

describe("actionBoostOf", () => {
  it("prefers the sibling whose verb matches the request", () => {
    const useCase = "search Granola meeting notes by attendee";

    expect(
      actionBoostOf({
        useCase,
        hit: composioHit("GRANOLA_MCP_QUERY_GRANOLA_MEETINGS", "granola_mcp"),
      }),
    ).toBeCloseTo(ACTION_MATCH_BOOST + OBJECT_WORD_BOOST);
    expect(
      actionBoostOf({ useCase, hit: composioHit("GRANOLA_MCP_LIST_MEETINGS", "granola_mcp") }),
    ).toBeCloseTo(OBJECT_WORD_BOOST);
  });

  it("rewards the tool named after the requested object", () => {
    const useCase = "search Gmail for emails from the vendor";

    expect(actionBoostOf({ useCase, hit: composioHit("GMAIL_FETCH_EMAILS", "gmail") })).toBeCloseTo(
      OBJECT_WORD_BOOST,
    );
    expect(
      actionBoostOf({ useCase, hit: composioHit("GMAIL_SEARCH_PEOPLE", "gmail") }),
    ).toBeCloseTo(ACTION_MATCH_BOOST);
  });

  it("adds nothing without a leading verb", () => {
    expect(
      actionBoostOf({
        useCase: "who is in the design channel",
        hit: composioHit("SLACK_LIST_ALL_CHANNELS", "slack"),
      }),
    ).toBe(0);
  });
});
