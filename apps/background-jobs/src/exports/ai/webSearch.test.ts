import { describe, expect, it } from "vitest";
import {
  AGENT_CITED_URL_LIMIT,
  agentCitedUrls,
  WEB_SEARCH_SOURCE_LIMIT,
  webSearchCallSources,
  webSearchSourcesOf,
} from "./webSearch";

interface Call {
  slug: string;
  query?: string;
  response?: unknown;
}

const executePart = (calls: ReadonlyArray<Call>, state = "output-available") => ({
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
      results: calls.map(({ slug, response }, index) => ({
        tool_slug: slug,
        index,
        error: null,
        response,
      })),
      total_count: calls.length,
      success_count: calls.length,
      error_count: 0,
    },
  },
});

const webResponse = (citations: { url: string; title?: string; publishedDate?: string }[]) => ({
  successful: true,
  data: { answer: "Here you go.", citations: citations.map((c, id) => ({ id: `${id}`, ...c })) },
});

const newsResponse = (links: { link: string; title?: string; published_at?: string }[]) => ({
  successful: true,
  data: { has_results: true, news_results: links },
});

const text = (value: string) => ({ type: "text", text: value });

describe("webSearchSourcesOf", () => {
  it("reads citations and news links with their hostnames", () => {
    expect(
      webSearchSourcesOf(
        newsResponse([
          { link: "https://www.reuters.com/b", title: "Reuters", published_at: "2026-05-02" },
        ]),
      ),
    ).toStrictEqual([
      {
        hostname: "www.reuters.com",
        url: "https://www.reuters.com/b",
        title: "Reuters",
        publishedDate: "2026-05-02",
      },
    ]);
  });

  it("drops urls that do not parse and responses that do not decode", () => {
    expect(webSearchSourcesOf(webResponse([{ url: "not a url" }]))).toStrictEqual([]);
    expect(webSearchSourcesOf({ successful: false, data: { message: "rate limited" } })).toEqual(
      [],
    );
  });
});

describe("webSearchCallSources", () => {
  it("keeps web search calls with their queries and dedupes hostnames within a call", () => {
    const calls = webSearchCallSources(
      executePart([
        { slug: "LINEAR_LIST_ISSUES", response: webResponse([{ url: "https://linear.app/x" }]) },
        {
          slug: "COMPOSIO_SEARCH_WEB",
          query: "ai sdk",
          response: webResponse([
            { url: "https://vercel.com/blog/ai-sdk-6" },
            { url: "https://vercel.com/blog/ai-sdk-7" },
          ]),
        },
      ]),
    );

    expect(calls).toStrictEqual([
      {
        index: 1,
        toolSlug: "COMPOSIO_SEARCH_WEB",
        query: "ai sdk",
        sources: [
          {
            hostname: "vercel.com",
            url: "https://vercel.com/blog/ai-sdk-6",
            title: undefined,
            publishedDate: undefined,
          },
        ],
      },
    ]);
  });

  it("skips the tool search meta tool, undecodable results and unfinished parts", () => {
    const toolSearch = { slug: "COMPOSIO_SEARCH_TOOLS", response: webResponse([]) };
    const failed = {
      slug: "COMPOSIO_SEARCH_WEB",
      response: { successful: false, error: "429", data: { status_code: 429 } },
    };
    const finished = { slug: "COMPOSIO_SEARCH_WEB", response: webResponse([]) };

    expect(webSearchCallSources(executePart([toolSearch, failed]))).toStrictEqual([]);
    expect(webSearchCallSources(executePart([finished], "input-available"))).toStrictEqual([]);
    expect(webSearchCallSources(text('<Cite url="https://a.com" />'))).toStrictEqual([]);
  });
});

describe("agentCitedUrls", () => {
  it("collects cite tags first, enriched from search results, then the visible sources", () => {
    const cited = agentCitedUrls([
      executePart([
        {
          slug: "COMPOSIO_SEARCH_WEB",
          query: "anthropic",
          response: webResponse([
            { url: "https://fortune.com/a", title: "Fortune", publishedDate: "2026-06-01" },
            { url: "https://fortune.com/b" },
            { url: "https://www.reuters.com/c", title: "Reuters" },
          ]),
        },
      ]),
      text(
        "Anthropic filed. <Cite url=\"https://fortune.com/a?utm_source=x\" /> More <Cite url='https://example.com/post'/>",
      ),
    ]);

    expect(cited).toStrictEqual([
      {
        url: "https://fortune.com/a?utm_source=x",
        title: "Fortune",
        publishedDate: "2026-06-01",
        form: "cite",
      },
      { url: "https://example.com/post", form: "cite" },
      {
        url: "https://www.reuters.com/c",
        title: "Reuters",
        publishedDate: undefined,
        form: "search_source",
      },
    ]);
  });

  it("takes only the visible sources of each call", () => {
    const hosts = ["a.com", "b.com", "c.com", "d.com", "e.com"];
    const cited = agentCitedUrls([
      executePart([
        {
          slug: "COMPOSIO_SEARCH_WEB",
          response: webResponse(hosts.map((host) => ({ url: `https://${host}/` }))),
        },
      ]),
    ]);

    expect(cited.map(({ url }) => url)).toStrictEqual(
      hosts.slice(0, WEB_SEARCH_SOURCE_LIMIT).map((host) => `https://${host}/`),
    );
  });

  it("caps the collection at twenty", () => {
    const tags = Array.from(
      { length: AGENT_CITED_URL_LIMIT + 5 },
      (_, index) => `<Cite url="https://example.com/${index}" />`,
    );
    const cited = agentCitedUrls([text(tags.join(" "))]);

    expect(cited).toHaveLength(AGENT_CITED_URL_LIMIT);
    expect(cited.at(-1)?.url).toBe(`https://example.com/${AGENT_CITED_URL_LIMIT - 1}`);
  });

  it("ignores parts that are neither text nor a finished web search", () => {
    expect(
      agentCitedUrls([
        { type: "reasoning", text: '<Cite url="https://a.com" />' },
        { type: "step-start" },
        null,
      ]),
    ).toStrictEqual([]);
  });
});
