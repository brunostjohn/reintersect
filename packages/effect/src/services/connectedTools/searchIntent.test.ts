import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { hintedToolkits, namesToolkit, webPinOf } from "./searchIntent";

const pinOf = (useCase: string) =>
  Option.map(webPinOf(useCase), ({ intent, slugs }) => [intent, slugs[0]]);

describe("webPinOf", () => {
  it.each([
    ["web search for current information", "web", "COMPOSIO_SEARCH_WEB"],
    ["web search for current information about Slack API terms", "web", "COMPOSIO_SEARCH_WEB"],
    ["fetch the contents of a web page URL", "fetch", "COMPOSIO_SEARCH_FETCH_URL_CONTENT"],
    [
      "fetch and read the current public content of a website landing page",
      "fetch",
      "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
    ],
    ["search the web for recent news about product launches", "news", "COMPOSIO_SEARCH_WEB"],
    ["web image search for a photo of a cat", "image", "COMPOSIO_SEARCH_IMAGE"],
  ])("pins %s", (useCase, intent, first) => {
    expect(pinOf(useCase)).toEqual(Option.some([intent, first]));
  });

  it.each([
    "search Linear issues by text query",
    "get a Linear issue by identifier with description and comments",
    "list recent Granola meeting notes",
    "search Sentry recent production errors",
    "search flights one-way",
    "read the text content of a Google Docs document by document id",
  ])("leaves app intent alone: %s", (useCase) => {
    expect(webPinOf(useCase)).toEqual(Option.none());
  });

  it("knows when the query asks for the web itself", () => {
    expect(Option.map(webPinOf("web search about Slack"), ({ explicit }) => explicit)).toEqual(
      Option.some(true),
    );
    expect(
      Option.map(webPinOf("fetch the Granola meeting notes URL"), ({ explicit }) => explicit),
    ).toEqual(Option.some(false));
  });
});

describe("toolkit names", () => {
  it("matches a toolkit named in the query, ignoring generic slug words", () => {
    expect(
      namesToolkit({ text: "list Granola notes", toolkit: "granola_mcp", name: Option.none() }),
    ).toBe(true);
    expect(
      namesToolkit({
        text: "add a Google Calendar event",
        toolkit: "googlecalendar",
        name: Option.none(),
      }),
    ).toBe(true);
    expect(
      namesToolkit({ text: "list mcp servers", toolkit: "granola_mcp", name: Option.none() }),
    ).toBe(false);
  });

  it("does not read the verb search as naming the web search toolkit", () => {
    const webSearch = { toolkit: "composio_search", name: Option.some("Web search") };

    expect(namesToolkit({ text: "search Linear issues by text", ...webSearch })).toBe(false);
    expect(namesToolkit({ text: "search the web for pricing", ...webSearch })).toBe(true);
  });

  it("reads toolkit hints agents put in known_fields", () => {
    expect(hintedToolkits("toolkit: custom_axiom, dataset: logs")).toEqual(["custom_axiom"]);
  });
});
