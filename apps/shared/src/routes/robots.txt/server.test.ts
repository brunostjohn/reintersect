import type { RequestHandler } from "./$types";
import { describe, expect, it } from "vitest";
import { GET, prerender } from "./+server";

type RequestEvent = Parameters<RequestHandler>[0];

const robots = async () => {
  const response = await GET({} as RequestEvent);
  const text = await response.text();

  return {
    response,
    groups: text
      .trim()
      .split("\n\n")
      .map((group) => group.split("\n")),
  };
};

describe("robots.txt", () => {
  it("is prerendered as plain text", async () => {
    const { response } = await robots();

    expect(prerender).toBe(true);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });

  it("lets link-preview bots fetch shared calls and error cards only", async () => {
    const { groups } = await robots();

    expect(groups[0]).toEqual([
      "User-agent: Slackbot",
      "User-agent: Slackbot-LinkExpanding",
      "User-agent: Twitterbot",
      "User-agent: facebookexternalhit",
      "User-agent: LinkedInBot",
      "User-agent: Discordbot",
      "User-agent: WhatsApp",
      "User-agent: TelegramBot",
      "Allow: /call/",
      "Allow: /og/",
      "Disallow: /",
    ]);
  });

  it("blocks AI crawlers everywhere", async () => {
    const { groups } = await robots();
    const [, crawlers] = groups;

    expect(crawlers).toEqual(
      expect.arrayContaining([
        "User-agent: GPTBot",
        "User-agent: ClaudeBot",
        "User-agent: CCBot",
        "User-agent: Google-Extended",
        "User-agent: PerplexityBot",
      ]),
    );
    expect(crawlers.at(-1)).toBe("Disallow: /");
    expect(crawlers.filter((line) => line.startsWith("Allow"))).toEqual([]);
  });

  it("disallows every other robot and signals no search or AI use", async () => {
    const { groups } = await robots();

    expect(groups).toHaveLength(3);
    expect(groups[2]).toEqual([
      "User-agent: *",
      "Disallow: /",
      "Content-Signal: search=no, ai-input=no, ai-train=no",
    ]);
  });
});
