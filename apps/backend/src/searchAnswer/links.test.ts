import type { MultiSearchParams } from "meilisearch";
import { describe, expect, it } from "@effect/vitest";
import { MeilisearchService } from "@reintersect/effect/services/meilisearch";
import { type Context, Effect, Layer } from "effect";
import { searchLinks } from "#searchAnswer/links";

const access = { circleIds: ["team_1"], memberId: "member_1", orgId: "org_1" };

const hit = {
  connectorResourceId: "resource_1",
  webPageId: "page_1",
  url: "https://svelte.dev/blog/runes",
  host: "svelte.dev",
  title: "Introducing runes",
  siteName: "Svelte",
  description: "Rethinking rethinking reactivity",
  excerpt: "Runes are symbols that influence the compiler.",
  _formatted: { description: "…rethinking reactivity" },
};

const withHits = (hits: ReadonlyArray<unknown>, sent: MultiSearchParams[] = []) =>
  Layer.succeed(MeilisearchService, {
    multiSearch: (params: MultiSearchParams) => {
      sent.push(params);

      return Effect.succeed({ results: [{ hits }] });
    },
  } as unknown as Context.Tag.Service<typeof MeilisearchService>);

describe("searchLinks", () => {
  it.effect("searches the links index inside the member's readership", () =>
    Effect.gen(function* () {
      const sent: MultiSearchParams[] = [];

      yield* searchLinks({ access, keywordOnly: true, limit: 4, query: "runes" }).pipe(
        Effect.provide(withHits([], sent)),
      );

      expect(sent).toStrictEqual([
        {
          queries: [
            {
              indexUid: "links",
              q: "runes",
              filter: 'orgId = "org_1" AND (memberIds = "member_1" OR circleIds IN ["team_1"])',
              limit: 4,
              attributesToCrop: ["description", "excerpt"],
              cropLength: 40,
            },
          ],
        },
      ]);
    }),
  );

  it.effect("keeps each readable link once with its cropped snippet", () =>
    Effect.gen(function* () {
      const links = yield* searchLinks({
        access,
        keywordOnly: false,
        limit: 4,
        query: "runes",
      }).pipe(
        Effect.provide(
          withHits([
            hit,
            hit,
            { id: "agent_message_1", text: "Not a link" },
            {
              ...hit,
              connectorResourceId: "resource_2",
              title: "",
              siteName: "",
              description: "",
              _formatted: undefined,
            },
          ]),
        ),
      );

      expect(links).toStrictEqual([
        {
          connectorResourceId: "resource_1",
          siteName: "Svelte",
          snippet: "…rethinking reactivity",
          title: "Introducing runes",
          url: "https://svelte.dev/blog/runes",
          webPageId: "page_1",
        },
        {
          connectorResourceId: "resource_2",
          siteName: "svelte.dev",
          snippet: "Runes are symbols that influence the compiler.",
          title: "svelte.dev",
          url: "https://svelte.dev/blog/runes",
          webPageId: "page_1",
        },
      ]);
    }),
  );
});
