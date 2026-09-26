import type { ToolMetadataEntry } from "$lib/components/agents/parts/activity";
import { describe, expect, it } from "vitest";
import {
  getWebSearchCalls,
  getWebSearchCitations,
  WEB_SEARCH_SOURCE_LIMIT,
} from "$lib/components/agents/parts/webSearchSources";

const SEARCH = { toolkitSlug: "composio_search", name: "Composio Search" };
const LINEAR = { toolkitSlug: "linear", name: "Linear" };

interface Call {
  slug: string;
  query?: string;
  response?: unknown;
  omitResult?: boolean;
}

const entriesFor = (calls: Call[]): ToolMetadataEntry[] =>
  calls.map(({ slug }) => ({
    toolSlug: slug,
    metadata: slug.startsWith("COMPOSIO_SEARCH") ? SEARCH : LINEAR,
  }));

const part = (state: string, calls: Call[]) =>
  ({
    type: "tool-ExecuteConnectorTools",
    state,
    toolCallId: "multi-1",
    input: {
      tools: calls.map(({ slug, query }) => ({
        tool_slug: slug,
        arguments: query === undefined ? {} : { query },
      })),
    },
    output: {
      successful: true,
      error: null,
      data: {
        results: calls.flatMap(({ slug, response, omitResult }, index) =>
          omitResult ? [] : [{ tool_slug: slug, index, error: null, response }],
        ),
        total_count: calls.length,
        success_count: calls.length,
        error_count: 0,
      },
    },
  }) as unknown as Parameters<typeof getWebSearchCalls>[0];

const callsOf = (state: string, calls: Call[]) =>
  getWebSearchCalls(part(state, calls), entriesFor(calls));

const webResponse = (citations: { url: string; title?: string; publishedDate?: string }[]) => ({
  successful: true,
  data: { answer: "Here you go.", citations: citations.map((c, id) => ({ id: `${id}`, ...c })) },
});

const newsResponse = (links: { link: string; title?: string; published_at?: string }[]) => ({
  successful: true,
  data: { has_results: true, query: "vercel ai sdk", news_results: links, total_results: 2 },
});

const imageResponse = (links: { link: string; title?: string }[]) => ({
  successful: true,
  data: { images_results: links.map((link, position) => ({ ...link, position })) },
});

const fetchResponse = (results: { url: string; title?: string }[]) => ({
  successful: true,
  data: { requestId: "r1", statuses: [], results: results.map((r, id) => ({ id: `${id}`, ...r })) },
});

describe("getWebSearchCalls", () => {
  it("pairs each call with its own query and its own sources", () => {
    expect(
      callsOf("output-available", [
        {
          slug: "COMPOSIO_SEARCH_WEB",
          query: "anthropic valuation",
          response: webResponse([
            { url: "https://fortune.com/a", title: "Fortune", publishedDate: "2026-06-01" },
          ]),
        },
        {
          slug: "COMPOSIO_SEARCH_NEWS",
          query: "vercel ai sdk",
          response: newsResponse([
            { link: "https://www.reuters.com/b", title: "Reuters", published_at: "2026-05-02" },
          ]),
        },
      ]),
    ).toStrictEqual([
      {
        index: 0,
        toolSlug: "COMPOSIO_SEARCH_WEB",
        query: "anthropic valuation",
        sources: [
          {
            hostname: "fortune.com",
            url: "https://fortune.com/a",
            title: "Fortune",
            publishedDate: "2026-06-01",
          },
        ],
      },
      {
        index: 1,
        toolSlug: "COMPOSIO_SEARCH_NEWS",
        query: "vercel ai sdk",
        sources: [
          {
            hostname: "www.reuters.com",
            url: "https://www.reuters.com/b",
            title: "Reuters",
            publishedDate: "2026-05-02",
          },
        ],
      },
    ]);
  });

  it("keeps the input index so a call still matches its result when others are skipped", () => {
    const calls = callsOf("output-available", [
      { slug: "LINEAR_LIST_ISSUES" },
      {
        slug: "COMPOSIO_SEARCH_IMAGE",
        query: "svelte logo",
        response: imageResponse([{ link: "https://svelte.dev/logo" }]),
      },
    ]);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.index).toBe(1);
    expect(calls[0]?.sources.map(({ hostname }) => hostname)).toStrictEqual(["svelte.dev"]);
  });

  it("reports a fetch-url call with no query", () => {
    const calls = callsOf("output-available", [
      {
        slug: "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
        response: fetchResponse([{ url: "https://vercel.com/blog/ai-sdk-7" }]),
      },
    ]);

    expect(calls[0]?.query).toBeUndefined();
    expect(calls[0]?.sources.map(({ hostname }) => hostname)).toStrictEqual(["vercel.com"]);
  });

  it("dedupes hostnames within a call but not across calls", () => {
    const calls = callsOf("output-available", [
      {
        slug: "COMPOSIO_SEARCH_WEB",
        query: "one",
        response: webResponse([
          { url: "https://vercel.com/blog/ai-sdk-6" },
          { url: "https://vercel.com/blog/ai-sdk-7" },
        ]),
      },
      {
        slug: "COMPOSIO_SEARCH_WEB",
        query: "two",
        response: webResponse([{ url: "https://vercel.com/changelog" }]),
      },
    ]);

    expect(calls.map(({ sources }) => sources.map(({ url }) => url))).toStrictEqual([
      ["https://vercel.com/blog/ai-sdk-6"],
      ["https://vercel.com/changelog"],
    ]);
  });

  it("yields an empty source list for a missing, failed, or undecodable result", () => {
    const calls = callsOf("output-available", [
      { slug: "COMPOSIO_SEARCH_WEB", query: "missing", omitResult: true },
      {
        slug: "COMPOSIO_SEARCH_WEB",
        query: "failed",
        response: {
          successful: false,
          error: "429",
          data: { message: "rate limited", status_code: 429 },
        },
      },
      {
        slug: "COMPOSIO_SEARCH_WEB",
        query: "unparseable",
        response: webResponse([{ url: "not a url" }]),
      },
    ]);

    expect(calls.map(({ sources }) => sources)).toStrictEqual([[], [], []]);
  });

  it("reports the queries before the output lands and nothing while the input streams", () => {
    expect(
      callsOf("input-available", [{ slug: "COMPOSIO_SEARCH_WEB", query: "in flight" }]),
    ).toStrictEqual([
      { index: 0, toolSlug: "COMPOSIO_SEARCH_WEB", query: "in flight", sources: [] },
    ]);
    expect(callsOf("input-streaming", [{ slug: "COMPOSIO_SEARCH_WEB", query: "x" }])).toStrictEqual(
      [],
    );
  });

  it("keeps a search-tagged call empty when the worker does not read its slug as web search", () => {
    const calls = getWebSearchCalls(
      part("output-available", [
        {
          slug: "COMPOSIO_SEARCH_TOOLS",
          query: "find a tool",
          response: webResponse([{ url: "https://composio.dev/tools" }]),
        },
      ]),
      [{ toolSlug: "COMPOSIO_SEARCH_TOOLS", metadata: SEARCH }],
    );

    expect(calls).toStrictEqual([
      { index: 0, toolSlug: "COMPOSIO_SEARCH_TOOLS", query: "find a tool", sources: [] },
    ]);
  });

  it("ignores calls from toolkits that are not web search", () => {
    expect(
      callsOf("output-available", [
        { slug: "LINEAR_LIST_ISSUES", response: webResponse([{ url: "https://linear.app/x" }]) },
      ]),
    ).toStrictEqual([]);
  });
});

describe("getWebSearchCitations", () => {
  it("indexes every url in the part, ungated by toolkit metadata and undeduped by host", () => {
    const citationPart = part("output-available", [
      {
        slug: "COMPOSIO_SEARCH_WEB",
        query: "one",
        response: webResponse([{ url: "https://vercel.com/a" }]),
      },
      {
        slug: "COMPOSIO_SEARCH_WEB",
        query: "two",
        response: webResponse([
          { url: "https://vercel.com/a", title: "Same page" },
          { url: "https://vercel.com/b", title: "Other page on the same host" },
        ]),
      },
    ]);

    expect(getWebSearchCitations(citationPart).map(({ url, title }) => [url, title])).toStrictEqual(
      [
        ["https://vercel.com/a", undefined],
        ["https://vercel.com/b", "Other page on the same host"],
      ],
    );
  });

  it("returns nothing before the output lands", () => {
    expect(
      getWebSearchCitations(
        part("input-available", [
          {
            slug: "COMPOSIO_SEARCH_WEB",
            query: "x",
            response: webResponse([{ url: "https://a.com" }]),
          },
        ]),
      ),
    ).toStrictEqual([]);
  });

  it("caps the visible pills at three", () => {
    expect(WEB_SEARCH_SOURCE_LIMIT).toBe(3);
  });
});
