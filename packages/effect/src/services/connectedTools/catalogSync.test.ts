import type { CatalogTool } from "./catalogComposio";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, Order, Record, Ref } from "effect";
import { RedisTestLayer } from "#testFixtures/redis";
import { ConnectorCatalogComposio } from "./catalogComposio";
import { composioToolDocument } from "./catalogDocuments";
import { ConnectorCatalogFetchError } from "./catalogErrors";
import { syncComposioToolCatalog } from "./catalogSync";
import { catalogTool, makeConnectorToolsIndex } from "./catalogTesting";

interface CatalogState {
  readonly toolkits: Record.ReadonlyRecord<string, ReadonlyArray<CatalogTool> | "fail">;
}

const PAGE_SIZE = 2;

const fakeComposio = (state: Ref.Ref<CatalogState>) =>
  Layer.succeed(ConnectorCatalogComposio, {
    listAuthConfigsPage: () =>
      Ref.get(state).pipe(
        Effect.map(({ toolkits }) => ({
          items: Array.map(Record.keys(toolkits), (slug) => ({
            status: "ENABLED" as const,
            toolkit: { slug },
          })),
          next_cursor: null,
        })),
      ),
    listProjectToolkitsPage: () => Effect.succeed({ items: [], next_cursor: null }),
    listToolsPage: ({ toolkit, cursor }: { toolkit: string; cursor: Option.Option<string> }) =>
      Ref.get(state).pipe(
        Effect.flatMap(({ toolkits }) => {
          const tools = toolkits[toolkit] ?? [];
          const offset = Number(Option.getOrElse(cursor, () => "0"));

          return tools === "fail"
            ? Effect.fail(
                new ConnectorCatalogFetchError({ operation: "tools.list", message: "down" }),
              )
            : Effect.succeed({
                items: tools.slice(offset, offset + PAGE_SIZE),
                next_cursor: offset + PAGE_SIZE < tools.length ? String(offset + PAGE_SIZE) : null,
                total_items: tools.length,
              });
        }),
      ),
  } as unknown as ConnectorCatalogComposio);

const linear = (slug: string, version = "20261001_00", deprecated = false) =>
  catalogTool({ slug: `LINEAR_${slug}`, toolkit: "linear", version, deprecated });

const slack = (slug: string) => catalogTool({ slug: `SLACK_${slug}`, toolkit: "slack" });

const web = catalogTool({ slug: "COMPOSIO_SEARCH_WEB", toolkit: "composio_search", noAuth: true });

const setup = (indexed: ReadonlyArray<CatalogTool>, catalog: CatalogState) =>
  Effect.gen(function* () {
    const index = yield* makeConnectorToolsIndex(Array.map(indexed, composioToolDocument));
    const state = yield* Ref.make(catalog);

    const sync = syncComposioToolCatalog({ onlyWhenEmpty: false }).pipe(
      Effect.provide(Layer.merge(index.layer, fakeComposio(state))),
    );
    const slugs = Effect.map(index.documents, (documents) =>
      Array.sort(
        Array.map(documents, (document) => document.slug),
        Order.string,
      ),
    );

    return { index, state, sync, slugs };
  });

describe("syncComposioToolCatalog", () => {
  it.effect("keeps a toolkit untouched when its fetch fails and syncs the others", () =>
    Effect.gen(function* () {
      const { sync, slugs } = yield* setup([linear("A"), linear("B"), slack("ONE")], {
        toolkits: { linear: "fail", slack: [slack("ONE"), slack("TWO")], composio_search: [web] },
      });

      const result = yield* sync;

      expect(yield* slugs).toEqual([
        "COMPOSIO_SEARCH_WEB",
        "LINEAR_A",
        "LINEAR_B",
        "SLACK_ONE",
        "SLACK_TWO",
      ]);
      expect(
        result.skipped
          ? []
          : Array.map(result.toolkits, ({ toolkit, status }) => [toolkit, status]),
      ).toEqual([
        ["linear", "fetch-failed"],
        ["slack", "synced"],
        ["composio_search", "synced"],
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("removes a gone tool, marks a deprecated one and bumps a version across pages", () =>
    Effect.gen(function* () {
      const { sync, index } = yield* setup([linear("A"), linear("B"), linear("C"), linear("D")], {
        toolkits: {
          linear: [linear("A", "20261015_00"), linear("B", "20261001_00", true), linear("D")],
        },
      });

      yield* sync;

      const documents = yield* index.documents;
      const linearDocuments = Array.filter(documents, ({ toolkit }) => toolkit === "linear");

      expect(
        Array.map(linearDocuments, ({ slug, version, deprecated }) => [slug, version, deprecated]),
      ).toEqual([
        ["LINEAR_A", "20261015_00", false],
        ["LINEAR_B", "20261001_00", true],
        ["LINEAR_D", "20261001_00", false],
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("keeps a wiped toolkit until a second sync confirms the same drop", () =>
    Effect.gen(function* () {
      const { sync, slugs } = yield* setup([linear("A"), linear("B"), linear("C")], {
        toolkits: { linear: [] },
      });

      const first = yield* sync;
      const afterFirst = yield* slugs;
      yield* sync;
      const afterSecond = yield* slugs;

      expect(first.skipped ? [] : Array.map(first.toolkits, ({ status }) => status)).toContain(
        "guarded",
      );
      expect(afterFirst).toEqual(["LINEAR_A", "LINEAR_B", "LINEAR_C"]);
      expect(afterSecond).not.toContain("LINEAR_A");
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("deletes a toolkit that left the project only after two syncs agree", () =>
    Effect.gen(function* () {
      const { sync, slugs, state } = yield* setup([linear("A"), slack("ONE")], {
        toolkits: { slack: [slack("ONE")] },
      });

      yield* sync;
      const afterFirst = yield* slugs;
      yield* Ref.set(state, { toolkits: { slack: [slack("ONE")] } });
      yield* sync;
      const afterSecond = yield* slugs;

      expect(afterFirst).toContain("LINEAR_A");
      expect(afterSecond).not.toContain("LINEAR_A");
      expect(afterSecond).toContain("SLACK_ONE");
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("skips the boot sync when the catalog is already indexed", () =>
    Effect.gen(function* () {
      const index = yield* makeConnectorToolsIndex([composioToolDocument(linear("A"))]);
      const state = yield* Ref.make<CatalogState>({ toolkits: { linear: [] } });

      const result = yield* syncComposioToolCatalog({ onlyWhenEmpty: true }).pipe(
        Effect.provide(Layer.merge(index.layer, fakeComposio(state))),
      );

      expect(result.skipped).toBe(true);
      expect(Array.map(yield* index.documents, ({ slug }) => slug)).toEqual(["LINEAR_A"]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
