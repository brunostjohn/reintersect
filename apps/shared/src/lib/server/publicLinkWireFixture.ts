import { Option } from "effect";
import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
import { PUBLIC_STORY_STORY_FIXTURES } from "$lib/publicLinks/publicStoryStoryFixture";
import { FIXTURE_API_ORIGIN } from "./recapWireFixture";

export const PUBLIC_LINK_FIXTURE_TOKENS = {
  post: "publicLinkPost_k2m9x7Q4vB8nR3tW6yZ1cF5hJ0pL",
  decision: "publicLinkDecision_k2m9x7Q4vB8nR3tW6yZ1cF5h",
  chat: "publicLinkChat_k2m9x7Q4vB8nR3tW6yZ1cF5hJ0pL",
  passport: "publicLinkPassport_k2m9x7Q4vB8nR3tW6yZ1cF5h",
  story: "publicLinkStory_k2m9x7Q4vB8nR3tW6yZ1cF5hJ0p",
  missing: "publicLinkMissing_k2m9x7Q4vB8nR3tW6yZ1cF5hJ",
  rateLimited: "publicLinkRateLimited_k2m9x7Q4vB8nR3tW6yZ1c",
  unavailable: "publicLinkUnavailable_k2m9x7Q4vB8nR3tW6yZ1c",
  unreachable: "publicLinkUnreachable_k2m9x7Q4vB8nR3tW6yZ1c",
} as const;

const READY_LINKS = new Map<string, unknown>([
  [PUBLIC_LINK_FIXTURE_TOKENS.post, PUBLIC_LINK_STORY_FIXTURES.post],
  [PUBLIC_LINK_FIXTURE_TOKENS.decision, PUBLIC_LINK_STORY_FIXTURES.decision],
  [PUBLIC_LINK_FIXTURE_TOKENS.chat, PUBLIC_LINK_STORY_FIXTURES.chat],
  [PUBLIC_LINK_FIXTURE_TOKENS.passport, PUBLIC_LINK_STORY_FIXTURES.passport],
  [PUBLIC_LINK_FIXTURE_TOKENS.story, PUBLIC_STORY_STORY_FIXTURES.story],
]);

const PUBLIC_LINK_API_PATH = /^\/public-links\/([^/]+)$/u;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const backendResponse = (token: string) => {
  if (token === PUBLIC_LINK_FIXTURE_TOKENS.rateLimited) {
    return json(429, { _tag: "RateLimitError", message: "Rate limit exceeded" });
  }
  if (token === PUBLIC_LINK_FIXTURE_TOKENS.unavailable) return new Response(null, { status: 503 });

  return Option.match(Option.fromNullable(READY_LINKS.get(token)), {
    onNone: () => json(404, { _tag: "PublicLinkUnavailableError" }),
    onSome: (link) => json(200, link),
  });
};

export const fakeBackendFetch = (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const token = PUBLIC_LINK_API_PATH.exec(url.pathname)?.[1];

  if (!url.href.startsWith(FIXTURE_API_ORIGIN) || token === undefined) {
    return Promise.resolve(new Response(null, { status: 404 }));
  }
  if (token === PUBLIC_LINK_FIXTURE_TOKENS.unreachable) {
    return Promise.reject(new TypeError("fetch failed"));
  }

  return Promise.resolve(backendResponse(token));
};
