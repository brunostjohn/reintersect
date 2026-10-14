import { queries } from "@reintersect/zero";
import { beforeEach, expect, test, vi } from "vitest";
import { useCircleAboutPrefetch } from "./useCircleAboutPrefetch.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const mocks = vi.hoisted(() => ({
  prefetches: [] as Array<() => { queries: unknown; ttl?: unknown }>,
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown; ttl?: unknown }) => {
    mocks.prefetches.push(getOptions);
    return {};
  },
}));

const identity = (query: unknown) => {
  const { query: named, args } = query as NamedQuery;

  return `${named.queryName}:${JSON.stringify(args)}`;
};

const warmed = () =>
  mocks.prefetches.flatMap((getOptions) => {
    const { queries: query } = getOptions();

    return query === undefined ? [] : [identity(query)];
  });

beforeEach(() => {
  mocks.prefetches.length = 0;
});

test("warms nothing until the About trigger shows intent", () => {
  useCircleAboutPrefetch(() => ({ bookmarks: undefined, ttl: "2m" }));

  expect(warmed()).toEqual([]);
});

test("warms nothing when no bookmark binds a web record", () => {
  useCircleAboutPrefetch(() => ({
    bookmarks: [{ href: null }, { href: "mailto:someone@example.com" }],
    ttl: "2m",
  }));

  expect(warmed()).toEqual([]);
});

test("warms the bookmark favicons the About panel reads with the same refs", () => {
  useCircleAboutPrefetch(() => ({
    bookmarks: [
      { href: "https://Example.com/docs#intro" },
      { href: null },
      { href: "https://example.com/docs#top" },
      { href: "https://example.org/roadmap" },
    ],
    ttl: "2m",
  }));

  expect(warmed()).toEqual([
    identity(
      queries.connectorResources.byRefs({
        provider: "Web",
        externalRefs: ["web:https://example.com/docs", "web:https://example.org/roadmap"],
      }),
    ),
  ]);
});

test("keeps the intent TTL", () => {
  useCircleAboutPrefetch(() => ({
    bookmarks: [{ href: "https://example.com/docs" }],
    ttl: "2m",
  }));

  expect(mocks.prefetches.map((getOptions) => getOptions().ttl)).toEqual(["2m"]);
});
