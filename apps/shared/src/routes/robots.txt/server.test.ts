import type { RequestHandler } from "./$types";
import { Array, Option, Order, pipe } from "effect";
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

const ruleMatches = (path: string, rulePath: string) =>
  new RegExp(
    `^${rulePath
      .split("*")
      .map((part) => part.replaceAll(/[.?+^$|()[\]{}\\]/gu, "\\$&"))
      .join(".*")}`,
    "u",
  ).test(path);

const BY_LONGEST_PATH = Order.mapInput(
  Order.reverse(Order.number),
  (rule: { readonly path: string }) => rule.path.length,
);

const crawlable = (rules: ReadonlyArray<string>, path: string) =>
  pipe(
    rules,
    Array.filterMap((line) => Option.fromNullable(/^(Allow|Disallow): (\S+)$/u.exec(line))),
    Array.map(([, verb, rulePath = ""]) => ({ allow: verb === "Allow", path: rulePath })),
    Array.filter((rule) => ruleMatches(path, rule.path)),
    Array.sort(BY_LONGEST_PATH),
    Array.head,
    Option.match({ onNone: () => true, onSome: (rule) => rule.allow }),
  );

describe("robots.txt", () => {
  it("is prerendered as plain text", async () => {
    const { response } = await robots();

    expect(prerender).toBe(true);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });

  it("lets link-preview bots fetch shared calls, Connect views and error cards only", async () => {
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
      "Allow: /connect/",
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

  it("lets every other robot reach only Connect views, where the noindex header keeps them out of search", async () => {
    const { groups } = await robots();

    expect(groups).toHaveLength(3);
    expect(groups[2]).toEqual([
      "User-agent: *",
      "Allow: /connect/",
      "Disallow: /call/",
      "Disallow: /rsvp/",
      "Disallow: /connect/*/call/",
      "Disallow: /",
      "Content-Signal: search=no, ai-input=no, ai-train=no",
    ]);
  });

  it.each([
    ["/connect/conn_1/key_1", true],
    ["/connect/conn_1/key_1/c/post_1", true],
    ["/connect/join/invite_1", true],
    ["/connect/conn_1/key_1/c/post_1/call/call_1", false],
    ["/call/rcp4k2m9x7shared", false],
    ["/rsvp/rsvp_token_1", false],
  ])("lets every other robot crawl %s: %s", async (path, allowed) => {
    const { groups } = await robots();

    expect(crawlable(groups[2] ?? [], path)).toBe(allowed);
  });
});
